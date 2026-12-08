'use client'

import {
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { useRouter } from 'next/navigation'
import { onAuthStateChanged, type User } from 'firebase/auth'
import { getBytes, getMetadata, ref } from 'firebase/storage'
import {
  collection,
  doc,
  endAt,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAt,
  writeBatch,
} from 'firebase/firestore'
import * as XLSX from 'xlsx'

import { auth, db, storage } from '@/lib/firebase'
import PlanoComercialExpresso from './PlanoComercialExpresso'
import {
  CHECKIN_BASE_PATH,
  currentMonthLabel,
  formatCheckinDate,
  getRecentCheckins,
  parseCheckinWorkbook,
  type CheckinPorLoja,
} from '@/lib/checkin-recentes'
import {
  getOrgaoMunicipalities,
  normalizePublicOrgMunicipality,
  ORGAOS_PUBLICOS_BASE_PATH,
  parseOrgaosPublicosWorkbook,
} from '@/lib/orgaos-publicos'
import {
  calcPontosContasExpressoGeral,
  calcPontosExpressoGeral,
} from '@/lib/pontuacao-junho-2026'

const ADMIN_EMAIL = 'marcelo@treinexpresso.com.br'
const CSV_PATH = 'base-lojas/banco-junho-2026.csv'
const CONSORCIO_PATH = 'consorcio/consorcios-liberados.xlsx'
const EXPRESSOS_COLLECTION = 'expressos_registro_junho_2026'
const EXPRESSOS_COLLECTION_ANTIGA = 'expressos_registro'
const RESUMO_EXPRESSOS_DOC = 'resumo_expressos_junho_2026'
const LIMIT_NO_SEARCH = 10
const IMAGEM_SAQUE_SEM_CARTAO = '/materiais/saque-sem-cartao/guia-saque-sem-cartao.png'

type RowBase = {
  chave: string
  nome: string
  municipio: string
  agencia: string
  pacb: string
  statusAnalise: string
  dtCertificacao: string
  trx: number

  qtdContas: number
  qtdContasComDeposito: number
  qtdContasSemDeposito: number
  qtdCestaServ: number
  qtdSuperProtegido: number
  qtdMobilidade: number
  qtdCartaoEmitido: number
  qtdChesContratado: number
  qtdLimeAbConta: number
  qtdLime: number
  qtdConsignado: number
  qtdCreditoParcelado: number
  qtdMicrosseguro: number
  qtdVivaVida: number
  qtdPlanoOdonto: number
  qtdSegResidencial: number
  qtdSegCartaoDeb: number
  vlrExpSorte: number
  qtdExpSorte?: number
  referencia: string

  uf: string
  dtInstTablet: string
  dtClube: string
  dataUltTransacao: string
  regional: string
  vlrLime: number
  vlrConsignadoTotal: number
  vlrConsignadoInss: number
  vlrConsignadoPub: number
  vlrConsignadoPriv: number
  vlrCreditoParcelado: number
  qtdContasPj: number
  bloqueado: string
  dtBloqueado: string

  responsavel?: string
  telefoneResponsavel?: string
  presenteNaUltimaBase?: boolean

  pontos: number
}

type ResumoExpressos = {
  total: number
  transacional: number
  treinado: number
  semCert: number
  vencida: number
  possivelBloqueado: number
  topExpressosAbaixoMeta?: ExpressoAbaixoMeta[]
}

type ExpressoAbaixoMeta = Pick<RowBase, 'chave' | 'nome' | 'municipio' | 'agencia' | 'pacb' | 'pontos'> & {
  produtos: string[]
}

type CertFilter = 'Todos' | 'NaoCertificado' | 'Certificado' | 'Vencida'
type TrxFilter = 'Todos' | '0' | '1-199' | '200+'

function toStr(v: any) {
  return v === null || v === undefined ? '' : String(v).trim()
}

function normalizeKey(k: string) {
  return k
    .replaceAll('Ã³', 'ó')
    .replaceAll('Ã£', 'ã')
    .replaceAll('Ã§', 'ç')
    .replaceAll('Ãº', 'ú')
    .replaceAll('Ã¡', 'á')
    .replaceAll('Ã©', 'é')
    .replaceAll('Ã­', 'í')
    .replaceAll('Ãª', 'ê')
    .replaceAll('Ã´', 'ô')
    .replaceAll('Â', '')
    .trim()
    .toLowerCase()
}


function compactKey(v: any) {
  return toStr(v)
    .replaceAll('Ã³', 'ó')
    .replaceAll('Ã£', 'ã')
    .replaceAll('Ã§', 'ç')
    .replaceAll('Ãº', 'ú')
    .replaceAll('Ã¡', 'á')
    .replaceAll('Ã©', 'é')
    .replaceAll('Ã­', 'í')
    .replaceAll('Ãª', 'ê')
    .replaceAll('Ã´', 'ô')
    .replaceAll('Â', '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toLowerCase()
}

function getFieldValue(obj: Record<string, any>, ...names: string[]) {
  if (!obj) return ''

  for (const name of names) {
    if (obj[name] !== undefined && obj[name] !== null && toStr(obj[name]) !== '') return obj[name]

    const lowerName = normalizeKey(name)
    if (obj[lowerName] !== undefined && obj[lowerName] !== null && toStr(obj[lowerName]) !== '') {
      return obj[lowerName]
    }
  }

  const wanted = names.map(compactKey)
  for (const [key, value] of Object.entries(obj)) {
    const keyCompact = compactKey(key)
    if (wanted.includes(keyCompact) && value !== undefined && value !== null && toStr(value) !== '') {
      return value
    }
  }

  return ''
}

function getNumberField(obj: Record<string, any>, ...names: string[]) {
  return parseNumber(getFieldValue(obj, ...names))
}

/**
 * Localiza Microsseguro sem depender do cabeçalho ficar 100% idêntico.
 * O XLSX pode acrescentar sufixos como _1 em colunas duplicadas ou manter
 * caracteres invisíveis vindos do CSV. Viva Vida é excluído desta busca.
 */
function getQtdMicrosseguro(obj: Record<string, any>) {
  const valorExato = getFieldValue(
    obj,
    'qtd_microsseguro',
    'QTD_MICROSEGURO',
    'qtd microsseguro',
    'qtdMicrosseguro'
  )

  if (toStr(valorExato) !== '') {
    return Math.max(parseNumber(valorExato), 0)
  }

  for (const [key, value] of Object.entries(obj || {})) {
    const chave = compactKey(key)
    const ehMicrosseguro =
      chave.includes('qtdmicrosseguro') || chave.includes('microsseguro')
    const ehVivaVida = chave.includes('vivavida')

    if (ehMicrosseguro && !ehVivaVida && toStr(value) !== '') {
      return Math.max(parseNumber(value), 0)
    }
  }

  return 0
}

function getQtdVivaVida(obj: Record<string, any>) {
  const valorExato = getFieldValue(
    obj,
    'QTD_MICRO_VIVAVIDA',
    'qtd_micro_vivavida',
    'qtd micro vivavida',
    'qtdMicroVivaVida',
    'qtdVivaVida',
    'viva vida'
  )

  if (toStr(valorExato) !== '') {
    return Math.max(parseNumber(valorExato), 0)
  }

  for (const [key, value] of Object.entries(obj || {})) {
    const chave = compactKey(key)
    if (chave.includes('vivavida') && toStr(value) !== '') {
      return Math.max(parseNumber(value), 0)
    }
  }

  return 0
}

function normalizeText(v: any) {
  return toStr(v)
    .replaceAll('Ã³', 'ó')
    .replaceAll('Ã£', 'ã')
    .replaceAll('Ã§', 'ç')
    .replaceAll('Ãº', 'ú')
    .replaceAll('Ã¡', 'á')
    .replaceAll('Ã©', 'é')
    .replaceAll('Ã­', 'í')
    .replaceAll('Ãª', 'ê')
    .replaceAll('Ã´', 'ô')
    .replaceAll('Â', '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .toUpperCase()
    .trim()
}

function onlyDigits(v: any) {
  return toStr(v).replace(/\D/g, '')
}

function normalizeStoreKey(v: unknown) {
  return toStr(v).replace(/\D/g, '').replace(/^0+(?=\d)/, '')
}

function getFirstKeyContaining(obj: Record<string, any>, ...parts: string[]) {
  const wanted = parts.map((part) => normalizeText(part))

  for (const key of Object.keys(obj)) {
    const normalizedKey = normalizeText(key)
    if (wanted.every((part) => normalizedKey.includes(part))) {
      return obj[key]
    }
  }

  return ''
}

function firstValue(...values: any[]) {
  for (const value of values) {
    const str = toStr(value)
    if (str) return str
  }

  return ''
}

function formatarTelefoneBR(valor: string) {
  const numeros = valor.replace(/\D/g, '').slice(0, 11)

  if (numeros.length <= 2) return numeros

  if (numeros.length <= 7) {
    return numeros.replace(/(\d{2})(\d+)/, '($1) $2')
  }

  return numeros.replace(/(\d{2})(\d{5})(\d{0,4})/, '($1) $2-$3')
}

function safeDocId(value: string) {
  return (
    toStr(value)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\w.-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 120) || 'sem-chave'
  )
}

function getExpressoDocId(r: Pick<RowBase, 'chave'>) {
  return safeDocId(r.chave)
}

function getContatoRegistro(data: any) {
  return {
    responsavel: toStr(
      data?.responsavel ||
        data?.responsavelLoja ||
        data?.responsavel_loja ||
        data?.nomeResponsavel ||
        data?.nome_responsavel
    ).toUpperCase(),
    telefoneResponsavel: formatarTelefoneBR(
      toStr(
        data?.telefoneResponsavel ||
          data?.telefone_responsavel ||
          data?.telefone ||
          data?.celular ||
          data?.whatsapp ||
          data?.contato
      )
    ),
  }
}

function parseNumber(v: any) {
  if (typeof v === 'number') {
    return Number.isFinite(v) ? v : 0
  }

  let s = toStr(v)
    .replace(/R\$/gi, '')
    .replace(/\s/g, '')
    .replace(/[^\d,.-]/g, '')

  if (!s) return 0

  const hasComma = s.includes(',')
  const hasDot = s.includes('.')

  if (hasComma && hasDot) {
    const lastComma = s.lastIndexOf(',')
    const lastDot = s.lastIndexOf('.')

    // Formato BR: 1.234,56
    if (lastComma > lastDot) {
      s = s.replace(/\./g, '').replace(',', '.')
    } else {
      // Formato EUA: 1,234.56
      s = s.replace(/,/g, '')
    }
  } else if (hasComma) {
    // Formato BR sem milhar: 1234,56
    s = s.replace(',', '.')
  } else if (hasDot) {
    const parts = s.split('.')

    // Formato BR com ponto apenas como milhar: 1.234 ou 1.234.567
    const looksLikeThousands =
      parts.length > 1 &&
      parts.slice(1).every((part) => part.length === 3)

    if (looksLikeThousands) {
      s = s.replace(/\./g, '')
    }
    // Senão mantém como decimal: 1234.56
  }

  const n = Number(s)
  return Number.isFinite(n) ? n : 0
}

function buildEmptyRowFromRegistro(data: any): RowBase {
  const agPacb = splitAgPacb(
    firstValue(data.agPacb, data.ag_pacb, data['agencia / pacb'])
  )

  const row: RowBase = {
    chave: firstValue(data.chave, data.chaveLoja, data.chave_loja),
    nome: firstValue(data.nome, data.nomeLoja, data.nome_loja, data.expresso),
    municipio: firstValue(data.municipio, data.cidade),
    agencia: firstValue(data.agencia, agPacb.agencia),
    pacb: firstValue(data.pacb, agPacb.pacb),
    statusAnalise: firstValue(data.statusAnalise, data.status_analise, data.status),
    dtCertificacao: firstValue(data.dtCertificacao, data.dt_certificacao),
    trx: parseNumber(firstValue(data.trx, data.qtd_TrxContabil, data.qtd_trxcontabil)),

    qtdContas: getNumberField(data, 'qtdContas', 'qtd_contas', 'qtd contas'),
    qtdContasComDeposito: getNumberField(data, 'qtdContasComDeposito', 'qtd_contas_com_deposito', 'qtd contas com deposito'),
    qtdContasSemDeposito: getNumberField(data, 'qtdContasSemDeposito', 'qtd_contas_sem_deposito', 'qtd contas sem deposito'),
    qtdCestaServ: getNumberField(data, 'qtdCestaServ', 'qtd_cesta_serv', 'qtd cesta serv'),
    qtdSuperProtegido: getNumberField(data, 'qtdSuperProtegido', 'QTD_SUPER_PROTEGIDO', 'qtd_super_protegido'),
    qtdMobilidade: getNumberField(data, 'qtdMobilidade', 'qtd_mobilidade'),
    qtdCartaoEmitido: getNumberField(data, 'qtdCartaoEmitido', 'QTD_CARTAO_EMITIDO', 'qtd_cartao_emitido'),
    qtdChesContratado: getNumberField(data, 'qtdChesContratado', 'qtd_chesp_contratado'),
    qtdLimeAbConta: getNumberField(data, 'qtdLimeAbConta', 'qtd_lime_ab_conta'),
    qtdLime: getNumberField(data, 'qtdLime', 'qtd_lime'),
    qtdConsignado: getNumberField(data, 'qtdConsignado', 'qtd_consignado'),
    qtdCreditoParcelado: getNumberField(data, 'qtdCreditoParcelado', 'VLR_CREDITO_PARCEL', 'vlr_credito_parcel'),
    qtdMicrosseguro: getQtdMicrosseguro(data),
    qtdVivaVida: getNumberField(data, 'qtdVivaVida', 'QTD_MICRO_VIVAVIDA', 'qtd_micro_vivavida', 'qtd micro vivavida', 'viva vida'),
    qtdPlanoOdonto: getNumberField(data, 'qtdPlanoOdonto', 'QTD_PLANO_ODONTO', 'qtd_plano_odonto'),
    qtdSegResidencial: getNumberField(data, 'qtdSegResidencial', 'QTD_SEG_RESIDENCIAL', 'qtd_seg_residencial'),
    qtdSegCartaoDeb: getNumberField(data, 'qtdSegCartaoDeb', 'QTD_SEG_CARTAO_DEB', 'qtd_seg_cartao_deb'),
    vlrExpSorte: getNumberField(data, 'vlrExpSorte', 'VLR_EXP_SORTE', 'vlr_exp_sorte'),
    qtdExpSorte: getNumberField(data, 'qtdExpSorte', 'qtd_exp_sorte'),
    referencia: toStr(data.referencia),

    uf: toStr(data.uf),
    dtInstTablet: toStr(data.dtInstTablet),
    dtClube: toStr(data.dtClube),
    dataUltTransacao: toStr(data.dataUltTransacao),
    regional: toStr(data.regional),
    vlrLime: getNumberField(data, 'vlrLime', 'vlr_lime'),
    vlrConsignadoTotal: getNumberField(data, 'vlrConsignadoTotal', 'vlr_consignado_total'),
    vlrConsignadoInss: getNumberField(data, 'vlrConsignadoInss', 'vlr_consignado_inss'),
    vlrConsignadoPub: getNumberField(data, 'vlrConsignadoPub', 'vlr_consignado_pub'),
    vlrConsignadoPriv: getNumberField(data, 'vlrConsignadoPriv', 'vlr_consignado_priv'),
    vlrCreditoParcelado: getNumberField(data, 'vlrCreditoParcelado', 'VLR_CREDITO_PARCEL', 'vlr_credito_parcel'),
    qtdContasPj: getNumberField(data, 'qtdContasPj', 'QTD_CONTAS_PJ', 'qtd_contas_pj'),
    bloqueado: toStr(data.bloqueado),
    dtBloqueado: toStr(data.dtBloqueado),

    responsavel: toStr(data.responsavel).toUpperCase(),
    telefoneResponsavel: formatarTelefoneBR(toStr(data.telefoneResponsavel)),

    presenteNaUltimaBase: data.presenteNaUltimaBase === false ? false : true,

    // IMPORTANTE: nunca confiar em pontos antigos salvos no Firestore.
    // A pontuação de Junho/2026 deve ser recalculada sempre pela regra nova.
    pontos: 0,
  }

  row.pontos = calcPontosExpressoGeral({
    qtdContasComDeposito: row.qtdContasComDeposito,
    qtdContasSemDeposito: row.qtdContasSemDeposito,
    qtdCestaServ: row.qtdCestaServ,
    qtdSuperProtegido: row.qtdSuperProtegido,
    vlrLime: row.vlrLime,
    vlrConsignadoTotal: row.vlrConsignadoTotal,
    vlrCreditoParcelado: row.vlrCreditoParcelado,
    qtdMicrosseguro: row.qtdMicrosseguro,
    qtdVivaVida: row.qtdVivaVida,
    qtdPlanoOdonto: row.qtdPlanoOdonto,
    qtdSegCartaoDeb: row.qtdSegCartaoDeb,
    vlrExpSorte: row.vlrExpSorte,
  })

  return row
}

function toUint8(bytes: any): Uint8Array {
  if (bytes instanceof Uint8Array) return bytes
  if (bytes instanceof ArrayBuffer) return new Uint8Array(bytes)
  return new Uint8Array(bytes)
}

function parseCSVText(u8: Uint8Array) {
  return new TextDecoder('utf-8').decode(u8)
}

function splitAgPacb(v: any) {
  const raw = toStr(v)
  if (!raw) return { agencia: '', pacb: '' }
  const parts = raw.split('/')
  const ag = toStr(parts[0])
  const pacb = toStr(parts[1])
  return { agencia: ag, pacb }
}

function normalizeContas(qtdContasRaw: any, qtdContasComDepositoRaw: any) {
  const qtdContas = Math.max(parseNumber(qtdContasRaw), 0)
  const qtdContasComDeposito = Math.max(parseNumber(qtdContasComDepositoRaw), 0)
  const qtdContasComDepositoAjustada = Math.min(
    qtdContasComDeposito,
    qtdContas
  )
  const qtdContasSemDeposito = Math.max(
    qtdContas - qtdContasComDepositoAjustada,
    0
  )

  return {
    qtdContas,
    qtdContasComDeposito: qtdContasComDepositoAjustada,
    qtdContasSemDeposito,
  }
}

function isTreinado(status: string) {
  return toStr(status).toLowerCase().includes('trein')
}

function isTransacional(status: string) {
  return toStr(status).toLowerCase().includes('trans')
}

function parseDateFlexible(v: any): Date | null {
  if (v === null || v === undefined || v === '') return null

  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    return new Date(v.getFullYear(), v.getMonth(), v.getDate())
  }

  if (typeof v === 'number' && Number.isFinite(v) && v > 20000 && v < 90000) {
    const d = XLSX.SSF.parse_date_code(v)
    if (d?.y && d?.m && d?.d) {
      const dt = new Date(d.y, d.m - 1, d.d)
      return Number.isNaN(dt.getTime()) ? null : dt
    }
  }

  const raw = toStr(v)
  if (!raw) return null

  const onlyDate = raw.split(' ')[0]

  const mBR = onlyDate.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
  if (mBR) {
    const dd = Number(mBR[1])
    const mm = Number(mBR[2])
    const yy = Number(mBR[3])

    if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return null

    const dt = new Date(yy, mm - 1, dd)
    return Number.isNaN(dt.getTime()) ? null : dt
  }

  const mISO = onlyDate.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (mISO) {
    const yy = Number(mISO[1])
    const mm = Number(mISO[2])
    const dd = Number(mISO[3])

    if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return null

    const dt = new Date(yy, mm - 1, dd)
    return Number.isNaN(dt.getTime()) ? null : dt
  }

  return null
}

function formatCertificacaoValue(v: any) {
  if (v === null || v === undefined || v === '') return ''

  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    const dd = String(v.getDate()).padStart(2, '0')
    const mm = String(v.getMonth() + 1).padStart(2, '0')
    const yyyy = String(v.getFullYear())
    return `${dd}/${mm}/${yyyy}`
  }

  if (typeof v === 'number' && Number.isFinite(v) && v > 20000 && v < 90000) {
    const d = XLSX.SSF.parse_date_code(v)
    if (d?.y && d?.m && d?.d) {
      const dd = String(d.d).padStart(2, '0')
      const mm = String(d.m).padStart(2, '0')
      const yyyy = String(d.y)
      return `${dd}/${mm}/${yyyy}`
    }
  }

  const raw = toStr(v)
  if (!raw) return ''

  const onlyDate = raw.split(' ')[0]

  const slash = onlyDate.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
  if (slash) {
    const dd = String(Number(slash[1])).padStart(2, '0')
    const mm = String(Number(slash[2])).padStart(2, '0')
    const yyyy = slash[3]
    return `${dd}/${mm}/${yyyy}`
  }

  const iso = onlyDate.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (iso) {
    return `${iso[3]}/${iso[2]}/${iso[1]}`
  }

  return raw
}

function isCertVencida(certDate: Date | null) {
  if (!certDate) return false
  const now = new Date()
  const expiry = new Date(certDate)
  expiry.setFullYear(expiry.getFullYear() + 5)
  return expiry < now
}

function calcularResumoExpressos(rows: RowBase[]): ResumoExpressos {
  const list = rows.map((r) => {
    const certDate = parseDateFlexible(r.dtCertificacao)
    const semCert = !certDate
    const vencida = isCertVencida(certDate)
    return { r, semCert, vencida }
  })

  const topExpressosAbaixoMeta = rows
    .filter((row) => row.presenteNaUltimaBase !== false && row.pontos > 0 && row.pontos < 10)
    .sort((a, b) => b.pontos - a.pontos || normalizeText(a.nome).localeCompare(normalizeText(b.nome), 'pt-BR'))
    .slice(0, 10)
    .map((row) => ({
      chave: row.chave,
      nome: row.nome,
      municipio: row.municipio,
      agencia: row.agencia,
      pacb: row.pacb,
      pontos: row.pontos,
      produtos: [
        row.qtdContasComDeposito > 0 || row.qtdContasSemDeposito > 0 ? 'Contas' : '',
        row.qtdCestaServ > 0 ? 'Cesta de serviços' : '',
        row.qtdSuperProtegido > 0 ? 'Super Protegido' : '',
        row.vlrLime > 0 ? 'Lime' : '',
        row.vlrConsignadoTotal > 0 ? 'Consignado' : '',
        row.vlrCreditoParcelado > 0 ? 'Crédito parcelado' : '',
        row.qtdMicrosseguro > 0 ? 'Microsseguro' : '',
        row.qtdVivaVida > 0 ? 'Viva Vida' : '',
        row.qtdPlanoOdonto > 0 ? 'Plano dental' : '',
        row.qtdSegCartaoDeb > 0 ? 'Seguro cartão' : '',
        row.vlrExpSorte > 0 ? 'Expresso da Sorte' : '',
      ].filter(Boolean),
    }))

  return {
    total: list.length,
    transacional: list.filter((x) => isTransacional(x.r.statusAnalise)).length,
    treinado: list.filter((x) => isTreinado(x.r.statusAnalise)).length,
    semCert: list.filter((x) => x.semCert).length,
    vencida: list.filter((x) => x.vencida).length,
    possivelBloqueado: list.filter((x) => x.r.presenteNaUltimaBase === false)
      .length,
    topExpressosAbaixoMeta,
  }
}

function formatPtBRDate(dt: Date | null) {
  if (!dt) return '—'
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(dt)
}

function formatNum(n: number) {
  if (!Number.isFinite(n)) return '0'
  return String(n)
}

function formatMoeda(n: number) {
  if (!Number.isFinite(n)) return 'R$ 0,00'
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(n)
}

function formatPontos(n: number) {
  if (!Number.isFinite(n)) return '0'
  const rounded = Math.round(n * 10) / 10
  const isInt = Math.abs(rounded - Math.round(rounded)) < 1e-9
  return isInt
    ? String(Math.round(rounded))
    : rounded.toFixed(1).replace('.', ',')
}

function gerarSinalizacoes(r: RowBase, semCert: boolean, vencida: boolean) {
  const sinais: { texto: string; estilo?: CSSProperties }[] = []

  if (semCert) {
    sinais.push({
      texto: '🔴 Sem certificação',
      estilo: {
        background: 'rgba(214,31,44,.10)',
        border: '1px solid rgba(214,31,44,.20)',
        color: 'rgba(214,31,44,.95)',
      },
    })
  }

  if (vencida) {
    sinais.push({
      texto: '🔴 Certificação vencida',
      estilo: {
        background: 'rgba(214,31,44,.10)',
        border: '1px solid rgba(214,31,44,.20)',
        color: 'rgba(214,31,44,.95)',
      },
    })
  }

  if ((r.trx || 0) === 0) {
    sinais.push({
      texto: '🟠 TRX zerada',
      estilo: {
        background: 'rgba(245,158,11,.10)',
        border: '1px solid rgba(245,158,11,.22)',
        color: 'rgba(180,83,9,.98)',
      },
    })
  }

  if ((r.pontos || 0) < 10) {
    sinais.push({
      texto: '🟠 Baixa pontuação',
      estilo: {
        background: 'rgba(245,158,11,.10)',
        border: '1px solid rgba(245,158,11,.22)',
        color: 'rgba(180,83,9,.98)',
      },
    })
  }

  if (!semCert && !vencida && (r.trx || 0) >= 200 && (r.pontos || 0) >= 10) {
    sinais.push({
      texto: '🟢 Expresso saudável',
      estilo: {
        background: 'rgba(34,197,94,.10)',
        border: '1px solid rgba(34,197,94,.20)',
        color: 'rgba(21,128,61,.95)',
      },
    })
  }

  return sinais
}

function acaoRecomendada(r: RowBase, semCert: boolean, vencida: boolean) {
  if (semCert) return 'Regularizar certificação'
  if (vencida) return 'Atualizar certificação'
  if ((r.trx || 0) === 0) return 'Incentivar movimentação'
  if ((r.pontos || 0) < 10) return 'Incentivar produção'
  return 'Acompanhar expresso'
}

function Pill({
  children,
  style,
  title,
}: {
  children: ReactNode
  style?: CSSProperties
  title?: string
}) {
  return (
    <span className="pill" style={style} title={title}>
      {children}
    </span>
  )
}

function LightButton({
  children,
  onClick,
  disabled,
  title,
}: {
  children: ReactNode
  onClick?: () => void
  disabled?: boolean
  title?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      style={{
        borderRadius: 999,
        padding: '.52rem .75rem',
        fontSize: '.85rem',
        fontWeight: 900,
        border: '1px solid rgba(15,15,25,.18)',
        background: 'rgba(255,255,255,.88)',
        color: 'rgba(16,16,24,.92)',
        boxShadow: '0 10px 18px rgba(10,10,20,.06)',
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.65 : 1,
      }}
    >
      {children}
    </button>
  )
}

function buildWhatsAppMessage(args: {
  nome: string
  chave: string
  municipio: string
  agencia: string
  pacb: string
  status: string
  trx: number
  certLabel: string
  certDatePt: string
}) {
  const a = args
  return [
    '📊 *Expresso — Visão Geral*',
    '',
    `🏪 *Nome:* ${a.nome || '—'}`,
    `🔑 *Chave:* ${a.chave || '—'}`,
    `📍 *Município:* ${a.municipio || '—'}`,
    `🏦 *Agência/PACB:* ${a.agencia || '—'} / ${a.pacb || '—'}`,
    '',
    `✅ *Status:* ${a.status || '—'}`,
    `💳 *TRX Contábil:* ${String(a.trx ?? 0)}`,
    `🪪 *Certificação:* ${a.certLabel}`,
    `📅 *dt_certificacao:* ${a.certDatePt || '—'}`,
  ].join('\n')
}

export default function ExpressoGeralPage() {
  const router = useRouter()

  const [user, setUser] = useState<User | null>(null)
  const [checkingAuth, setCheckingAuth] = useState(true)
  const [isAdmin, setIsAdmin] = useState(false)

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState('')
  const [baseAtualizadaEm, setBaseAtualizadaEm] = useState('')

  const [rows, setRows] = useState<RowBase[]>([])
  const [checkinsRecentes, setCheckinsRecentes] = useState<Map<string, CheckinPorLoja>>(new Map())
  const [checkinMonths, setCheckinMonths] = useState<{ key: string; label: string }[]>([])
  const [checkinBaseIndisponivel, setCheckinBaseIndisponivel] = useState(false)
  const [municipiosComConvenioPublico, setMunicipiosComConvenioPublico] = useState<Set<string>>(new Set())
  const [chavesConsorcio, setChavesConsorcio] = useState<Set<string>>(new Set())
  const [allRowsLoaded, setAllRowsLoaded] = useState(false)
  const [resumoExpressos, setResumoExpressos] =
    useState<ResumoExpressos | null>(null)
  const [topExpressosAbaixoMeta, setTopExpressosAbaixoMeta] = useState<ExpressoAbaixoMeta[]>([])
  const [rankingPontosDisponivel, setRankingPontosDisponivel] = useState(false)
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [contatosAbertos, setContatosAbertos] = useState<
    Record<string, boolean>
  >({})

  const [q, setQ] = useState('')
  const [fCert, setFCert] = useState<CertFilter>('Todos')
  const [fTrx, setFTrx] = useState<TrxFilter>('Todos')

  function toggleExpand(key: string) {
    setExpanded((prev) => ({
      ...prev,
      [key]: !prev[key],
    }))
  }

  function toggleContato(key: string) {
    setContatosAbertos((prev) => ({
      ...prev,
      [key]: !prev[key],
    }))
  }

  async function carregarResumoExpressos() {
    try {
      const snap = await getDoc(doc(db, 'config', RESUMO_EXPRESSOS_DOC))
      const data = snap.exists() ? snap.data() as Partial<ResumoExpressos> : null
      let ranking = Array.isArray(data?.topExpressosAbaixoMeta)
        ? data.topExpressosAbaixoMeta as ExpressoAbaixoMeta[]
        : null

      // Gera o ranking uma vez para a base existente e o guarda no resumo,
      // evitando ler todos os Expressos a cada visita dos colaboradores.
      const usuarioAtual = auth.currentUser
      const adminAtual = (usuarioAtual?.email || '').toLowerCase() === ADMIN_EMAIL.toLowerCase()
      if (!ranking && adminAtual) {
        try {
          const registros = await getDocs(collection(db, EXPRESSOS_COLLECTION))
          const todosExpressos = registros.docs.map((docSnap) => buildEmptyRowFromRegistro(docSnap.data()))
          ranking = calcularResumoExpressos(todosExpressos).topExpressosAbaixoMeta || []
          await setDoc(
            doc(db, 'config', RESUMO_EXPRESSOS_DOC),
            { topExpressosAbaixoMeta: ranking },
            { merge: true }
          )
        } catch (rankingError) {
          console.error('Não consegui preparar o ranking de expressos abaixo dos 10 pontos:', rankingError)
        }
      }

      if (data) {
        setResumoExpressos({
          total: Number(data.total || 0),
          transacional: Number(data.transacional || 0),
          treinado: Number(data.treinado || 0),
          semCert: Number(data.semCert || 0),
          vencida: Number(data.vencida || 0),
          possivelBloqueado: Number(data.possivelBloqueado || 0),
          topExpressosAbaixoMeta: ranking || [],
        })
      } else {
        setResumoExpressos(null)
      }
      setTopExpressosAbaixoMeta(ranking || [])
      setRankingPontosDisponivel(ranking !== null)
    } catch (e) {
      console.error('Erro ao carregar resumo dos expressos:', e)
      setResumoExpressos(null)
    }
  }

  async function carregarPrimeirosRegistros() {
    if (!auth.currentUser) {
      setError('Você precisa estar logado.')
      return
    }

    try {
      setLoading(true)
      setError(null)

      const qRegistros = query(
        collection(db, EXPRESSOS_COLLECTION),
        orderBy('nome'),
        limit(LIMIT_NO_SEARCH)
      )

      const snap = await getDocs(qRegistros)
      const primeiros = snap.docs.map((docSnap) =>
        buildEmptyRowFromRegistro(docSnap.data())
      )

      setRows(primeiros)
      setAllRowsLoaded(false)
      setInfo(`Carregando somente ${LIMIT_NO_SEARCH} registros iniciais ✅`)
    } catch (e: any) {
      console.error('Erro ao carregar registros iniciais:', e)
      setError(
        `Falha ao carregar registros (${e?.code || 'sem-code'}): ${
          e?.message || 'erro'
        }`
      )
    } finally {
      setLoading(false)
    }
  }

  async function carregarTodosParaFiltro() {
    if (!auth.currentUser) {
      setError('Você precisa estar logado.')
      return
    }

    if (allRowsLoaded) return

    try {
      setLoading(true)
      setError(null)

      const snap = await getDocs(collection(db, EXPRESSOS_COLLECTION))
      const todos = snap.docs.map((docSnap) =>
        buildEmptyRowFromRegistro(docSnap.data())
      )

      setRows(todos)
      setAllRowsLoaded(true)
      setInfo(`Filtro carregado com ${todos.length} registros ✅`)
    } catch (e: any) {
      console.error('Erro ao carregar todos registros:', e)
      setError(
        `Falha ao carregar filtro (${e?.code || 'sem-code'}): ${
          e?.message || 'erro'
        }`
      )
    } finally {
      setLoading(false)
    }
  }

  async function consultarRegistrosPorTermo(term: string) {
    if (!auth.currentUser) {
      setError('Você precisa estar logado.')
      return
    }

    const termoOriginal = term.trim()

    if (!termoOriginal) {
      await carregarPrimeirosRegistros()
      return
    }

    try {
      setLoading(true)
      setError(null)

      const termoTexto = normalizeText(termoOriginal)
      const termoNumerico = onlyDigits(termoOriginal)

      // Busca geral na coleção de Junho e filtra localmente.
      // Isso permite encontrar QUALQUER PARTE do nome do expresso,
      // município, agência, PACB, agência/PACB e chave loja,
      // sem depender de startAt/endAt do Firestore.
      const snap = await getDocs(collection(db, EXPRESSOS_COLLECTION))

      const resultado = snap.docs
        .map((docSnap) => {
          const row = buildEmptyRowFromRegistro(docSnap.data())
          return {
            row,
            docId: docSnap.id,
          }
        })
        .filter(({ row, docId }) => {
          const textoBusca = normalizeText(
            [
              docId,
              row.nome,
              row.chave,
              row.municipio,
              row.agencia,
              row.pacb,
              `${row.agencia}/${row.pacb}`,
              `${row.agencia} / ${row.pacb}`,
              `${row.agencia} ${row.pacb}`,
              row.statusAnalise,
              row.regional,
              row.uf,
              row.responsavel,
              row.telefoneResponsavel,
            ].join(' ')
          )

          const numerosBusca = onlyDigits(
            [
              docId,
              row.chave,
              row.agencia,
              row.pacb,
              `${row.agencia}${row.pacb}`,
              row.telefoneResponsavel,
            ].join(' ')
          )

          return (
            Boolean(termoTexto && textoBusca.includes(termoTexto)) ||
            Boolean(termoNumerico && numerosBusca.includes(termoNumerico))
          )
        })
        .map(({ row }) => row)

      resultado.sort((a, b) => {
        const nomeA = normalizeText(a.nome)
        const nomeB = normalizeText(b.nome)

        const aComecaNome = nomeA.startsWith(termoTexto) ? 1 : 0
        const bComecaNome = nomeB.startsWith(termoTexto) ? 1 : 0

        if (aComecaNome !== bComecaNome) {
          return bComecaNome - aComecaNome
        }

        return (b.pontos || 0) - (a.pontos || 0)
      })

      setRows(resultado)
      setAllRowsLoaded(true)
      setInfo(
        resultado.length
          ? `Consulta concluída: ${resultado.length} registro(s) encontrado(s) ✅`
          : 'Nenhum expresso encontrado nessa consulta.'
      )
    } catch (e: any) {
      console.error('Erro ao consultar registros:', e)
      setError(
        `Falha ao consultar (${e?.code || 'sem-code'}): ${
          e?.message || 'erro'
        }`
      )
    } finally {
      setLoading(false)
    }
  }

  async function recarregarTela() {
    await carregarResumoExpressos()
    await carregarPrimeirosRegistros()
  }

  async function carregarDataAtualizacaoBase() {
    try {
      const metadata = await getMetadata(ref(storage, CSV_PATH))
      if (!metadata.updated) return

      const data = new Date(metadata.updated)
      if (Number.isNaN(data.getTime())) return

      setBaseAtualizadaEm(
        new Intl.DateTimeFormat('pt-BR', {
          dateStyle: 'short',
          timeStyle: 'short',
        }).format(data)
      )
    } catch (e) {
      // A data é informativa; a página continua funcionando se o usuário
      // não tiver permissão para consultar os metadados do arquivo.
      console.warn('Não foi possível consultar a data da base:', e)
    }
  }

  async function carregarChavesConsorcio() {
    try {
      const bytes = toUint8(await getBytes(ref(storage, CONSORCIO_PATH)))
      const workbook = XLSX.read(bytes, { type: 'array' })
      const sheet = workbook.Sheets[workbook.SheetNames[0]]
      if (!sheet) {
        setChavesConsorcio(new Set())
        return
      }

      const registros = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' })
      const keys = new Set(
        registros
          .map((registro) => {
            const chave = Object.entries(registro).find(([header]) => compactKey(header) === 'chaveloja')?.[1]
            return normalizeStoreKey(chave)
          })
          .filter(Boolean)
      )
      setChavesConsorcio(keys)
    } catch (e) {
      // A página geral continua normal caso a lista de consórcio ainda não
      // esteja disponível ou o usuário não tenha acesso a esse arquivo.
      console.warn('Não foi possível carregar as chaves de consórcio liberado:', e)
      setChavesConsorcio(new Set())
    }
  }

  async function carregarCheckinsRecentes() {
    try {
      const bytes = new Uint8Array(await getBytes(ref(storage, CHECKIN_BASE_PATH)))
      const resultado = getRecentCheckins(parseCheckinWorkbook(bytes))
      setCheckinsRecentes(new Map([...resultado.byKey].map(([key, value]) => [normalizeStoreKey(key), value])))
      setCheckinMonths(resultado.months)
      setCheckinBaseIndisponivel(false)
    } catch (e: any) {
      console.warn('Não foi possível carregar a base recente de check-ins:', e)
      setCheckinsRecentes(new Map())
      setCheckinMonths([])
      setCheckinBaseIndisponivel(true)
    }
  }

  async function carregarMunicipiosComConvenioPublico() {
    try {
      const bytes = new Uint8Array(await getBytes(ref(storage, ORGAOS_PUBLICOS_BASE_PATH)))
      setMunicipiosComConvenioPublico(getOrgaoMunicipalities(parseOrgaosPublicosWorkbook(bytes)))
    } catch (e) {
      console.warn('Não foi possível carregar os municípios com consignado público:', e)
      setMunicipiosComConvenioPublico(new Set())
    }
  }

  async function loadCsv() {
    if (!auth.currentUser) {
      setError('Você precisa estar logado.')
      return
    }

    try {
      setLoading(true)
      setError(null)
      setInfo('')

      await carregarDataAtualizacaoBase()
      const bytesAny = await getBytes(ref(storage, CSV_PATH))
      const text = parseCSVText(toUint8(bytesAny))

      const wb = XLSX.read(text, { type: 'string' })
      const ws = wb.Sheets[wb.SheetNames[0]]
      const raw: Record<string, any>[] = XLSX.utils.sheet_to_json(ws, {
        defval: '',
      })

      const normalized = raw.map((obj) => {
        const out: Record<string, any> = {}
        for (const [k, v] of Object.entries(obj)) out[normalizeKey(k)] = v
        return out
      })

      const mapped: RowBase[] = normalized.map((r) => {
        const chave = toStr(r['chave_loja'] || r['chave loja'] || r['chave'])
        const nome = toStr(r['nome_loja'] || r['nome da loja'] || r['nome'])
        const municipio = toStr(r['municipio'] || r['município'])
        const uf = toStr(r['uf'])
        const dtInstTablet = formatCertificacaoValue(r['dt_inst_tablet'] || r['dt inst tablet'])
        const dtClube = formatCertificacaoValue(r['dt_clube'] || r['dt clube'])
        const dataUltTransacao = formatCertificacaoValue(r['data_ult_transacao'] || r['data ult transacao'])
        const regional = toStr(r['ger_regional'] || r['regional'])

        const agpacb = r['ag_pacb'] || r['agencia/pacb'] || r['agência/pacb']
        const { agencia, pacb } = splitAgPacb(agpacb)

        const statusAnalise = toStr(
          r['status_analise'] || r['status analise'] || r['status']
        )
        const bloqueado = toStr(r['bloqueado'] || r['bloqueado?'])
        const dtBloqueado = formatCertificacaoValue(r['dt_bloqueado'] || r['data bloqueio'] || r['dt bloqueado'])

        const rawCertificacao =
          r['dt_certificacao'] ??
          r['dt certificacao'] ??
          r['certificacao'] ??
          r['certificação'] ??
          ''

        const dtCertificacao = formatCertificacaoValue(rawCertificacao)

        const trx = parseNumber(
          r['qtd_trxcontabil'] ||
            r['qtd_trx_contabil'] ||
            r['qtd trxcontabil'] ||
            r['qtd_trx']
        )

        const {
          qtdContas,
          qtdContasComDeposito,
          qtdContasSemDeposito,
        } = normalizeContas(
          r['qtd_contas'] || r['qtd contas'],
          r['qtd_contas_com_deposito'] || r['qtd contas com deposito']
        )

        const qtdCestaServ = parseNumber(
          r['qtd_cesta_serv'] || r['qtd cesta serv']
        )

        const qtdSuperProtegido = parseNumber(
          r['qtd_super_protegido'] ||
            r['qtd super protegido'] ||
            r['qtd_superprotegido'] ||
            r['super protegido'] ||
            r['qtdsuperprotegido']
        )

        const qtdMobilidade = 0
        const qtdCartaoEmitido = parseNumber(
          r['qtd_cartao_emitido'] || r['qtd cartao emitido']
        )
        const qtdChesContratado = parseNumber(
          r['qtd_chesp_contratado'] || r['qtd chesp contratado']
        )
        const qtdLimeAbConta = parseNumber(
          r['qtd_lime_ab_conta'] || r['qtd lime ab conta']
        )
        const vlrLime = parseNumber(r['vlr_lime'] || r['valor do lime'] || r['valor lime'])
        const vlrConsignadoTotal = parseNumber(
          r['vlr_consignado_total'] || r['valor consignado total'] || r['consignado total']
        )
        const vlrConsignadoInss = parseNumber(
          r['vlr_consignado_inss'] || r['valor consignado inss']
        )
        const vlrConsignadoPub = parseNumber(
          r['vlr_consignado_pub'] || r['valor consignado publico'] || r['valor consignado público']
        )
        const vlrConsignadoPriv = parseNumber(
          r['vlr_consignado_priv'] || r['valor consignado privado']
        )
        const vlrCreditoParcelado = parseNumber(
          r['vlr_credito_parcel'] || r['valor credito parcelado'] || r['valor crédito parcelado']
        )
        const qtdContasPj = parseNumber(r['qtd_contas_pj'] || r['qtd contas pj'])

        // Mantidos zerados apenas para compatibilidade visual/histórica da página antiga.
        const qtdLime = 0
        const qtdConsignado = 0
        const qtdCreditoParcelado = 0

        const qtdMicrosseguro = getQtdMicrosseguro(r)
        const qtdVivaVida = getQtdVivaVida(r)
        const qtdPlanoOdonto = parseNumber(
          r['qtd_plano_odonto'] || r['qtd plano odonto'] || r['odonto']
        )
        const qtdSegResidencial = parseNumber(
          r['qtd_seg_residencial'] || r['qtd seg residencial']
        )

        const qtdSegCartaoDeb = parseNumber(
          r['qtd_seg_cartao_deb'] ||
            r['qtd seg cartao deb'] ||
            r['qtd_seg_cartao'] ||
            r['seg cartao deb'] ||
            r['qtd_seg_cartao_debito']
        )

        const vlrExpSorte = parseNumber(
          r['vlr_exp_sorte'] ||
            r['vlr exp sorte'] ||
            r['valor exp sorte'] ||
            r['vlr_expsorte'] ||
            0
        )

        const qtdExpSorte = parseNumber(
          r['qtd_exp_sorte'] || r['qtd exp sorte']
        )

        const referencia = toStr(
          r['referencia'] ||
            r['referência'] ||
            r['expresso referência?'] ||
            r['expresso referencia?']
        )

        const pontos = calcPontosExpressoGeral({
          qtdContasComDeposito,
          qtdContasSemDeposito,
          qtdCestaServ,
          qtdSuperProtegido,
          vlrLime,
          vlrConsignadoTotal,
          vlrCreditoParcelado,
          qtdMicrosseguro,
          qtdVivaVida,
          qtdPlanoOdonto,
          qtdSegCartaoDeb,
          vlrExpSorte,
        })

        return {
          chave,
          nome,
          municipio,
          agencia,
          pacb,
          statusAnalise,
          dtCertificacao,
          trx,
          qtdContas,
          qtdContasComDeposito,
          qtdContasSemDeposito,
          qtdCestaServ,
          qtdSuperProtegido,
          qtdMobilidade,
          qtdCartaoEmitido,
          qtdChesContratado,
          qtdLimeAbConta,
          qtdLime,
          qtdConsignado,
          qtdCreditoParcelado,
          qtdMicrosseguro,
          qtdVivaVida,
          qtdPlanoOdonto,
          qtdSegResidencial,
          qtdSegCartaoDeb,
          vlrExpSorte,
          qtdExpSorte,
          referencia,
          uf,
          dtInstTablet,
          dtClube,
          dataUltTransacao,
          regional,
          vlrLime,
          vlrConsignadoTotal,
          vlrConsignadoInss,
          vlrConsignadoPub,
          vlrConsignadoPriv,
          vlrCreditoParcelado,
          qtdContasPj,
          bloqueado,
          dtBloqueado,
          pontos,
        }
      })

      let finalRows: RowBase[] = mapped.map((r): RowBase => ({
        ...r,
        responsavel: '',
        telefoneResponsavel: '',
        presenteNaUltimaBase: true,
      }))

      try {
        const registrosRef = collection(db, EXPRESSOS_COLLECTION)
        const registrosAntigosRef = collection(db, EXPRESSOS_COLLECTION_ANTIGA)

        const [snap, snapAntigo] = await Promise.all([
          getDocs(registrosRef),
          getDocs(registrosAntigosRef),
        ])

        const salvos = new Map<string, any>()
        const salvosAntigos = new Map<string, any>()

        snap.forEach((docSnap) => {
          const data = docSnap.data()
          salvos.set(docSnap.id, data)
          const chaveData = safeDocId(toStr(data.chave))
          if (chaveData && chaveData !== 'sem-chave') salvos.set(chaveData, data)
        })

        snapAntigo.forEach((docSnap) => {
          const data = docSnap.data()
          salvosAntigos.set(docSnap.id, data)
          const chaveData = safeDocId(toStr(data.chave))
          if (chaveData && chaveData !== 'sem-chave') salvosAntigos.set(chaveData, data)
        })

        const idsDaBaseAtual = new Set<string>()
        const batch = writeBatch(db)

        finalRows = mapped.map((r): RowBase => {
          const id = getExpressoDocId(r)
          idsDaBaseAtual.add(id)

          const salvoNovo = salvos.get(id) || {}
          const salvoAntigo = salvosAntigos.get(id) || {}
          const contatoNovo = getContatoRegistro(salvoNovo)
          const contatoAntigo = getContatoRegistro(salvoAntigo)

          const rowComRegistro: RowBase = {
            ...r,
            responsavel: contatoNovo.responsavel || contatoAntigo.responsavel || '',
            telefoneResponsavel:
              contatoNovo.telefoneResponsavel || contatoAntigo.telefoneResponsavel || '',
            presenteNaUltimaBase: true,
          }

          batch.set(
            doc(db, EXPRESSOS_COLLECTION, id),
            {
              ...r,
              responsavel: rowComRegistro.responsavel || '',
              telefoneResponsavel: rowComRegistro.telefoneResponsavel || '',
              presenteNaUltimaBase: true,
              atualizadoNaUltimaCargaEm: serverTimestamp(),
            },
            { merge: true }
          )

          return rowComRegistro
        })

        salvos.forEach((data, id) => {
          if (idsDaBaseAtual.has(id)) return

          const rowAntigo = buildEmptyRowFromRegistro(data)
          rowAntigo.presenteNaUltimaBase = false
          finalRows.push(rowAntigo)

          batch.set(
            doc(db, EXPRESSOS_COLLECTION, id),
            {
              presenteNaUltimaBase: false,
              ausenteNaUltimaCargaEm: serverTimestamp(),
            },
            { merge: true }
          )
        })

        const resumoAtualizado = calcularResumoExpressos(finalRows)

        batch.set(
          doc(db, 'config', RESUMO_EXPRESSOS_DOC),
          {
            ...resumoAtualizado,
            atualizadoEm: serverTimestamp(),
          },
          { merge: true }
        )

        await batch.commit()

        setResumoExpressos(resumoAtualizado)
        setTopExpressosAbaixoMeta(resumoAtualizado.topExpressosAbaixoMeta || [])
        setRankingPontosDisponivel(true)
        setRows(finalRows.slice(0, LIMIT_NO_SEARCH))
        setAllRowsLoaded(false)
        setInfo(
          `Base carregada ✅ ${mapped.length} expressos na última base. Teste chave 63321: ${finalRows.find((x) => onlyDigits(x.chave) === '63321')?.qtdMicrosseguro ?? 'não localizada'} microsseguro(s). ${
            finalRows.length - mapped.length
          } preservados do histórico.`
        )
      } catch (firestoreError) {
        console.error('Erro ao sincronizar registro de expressos:', firestoreError)
        setRows(finalRows)
        setAllRowsLoaded(true)
        setInfo('Base carregada ✅ mas o registro permanente não sincronizou agora.')
      }
    } catch (e: any) {
      console.error('loadCsv error:', e)
      setError(
        `Falha ao carregar CSV (${e?.code || 'sem-code'}): ${
          e?.message || 'erro'
        }`
      )
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u)
      setCheckingAuth(false)

      if (!u) {
        setIsAdmin(false)
        router.push('/login')
        return
      }

      setIsAdmin((u.email || '').toLowerCase() === ADMIN_EMAIL.toLowerCase())
      carregarResumoExpressos()
      carregarPrimeirosRegistros()
      carregarDataAtualizacaoBase()
      carregarChavesConsorcio()
      carregarCheckinsRecentes()
      carregarMunicipiosComConvenioPublico()
    })

    return () => unsub()
  }, [router])

  useEffect(() => {
    if (!user) return

    const temFiltro = fCert !== 'Todos' || fTrx !== 'Todos'

    if (temFiltro) {
      carregarTodosParaFiltro()
      return
    }

    const timer = window.setTimeout(() => {
      consultarRegistrosPorTermo(q)
    }, 450)

    return () => window.clearTimeout(timer)
  }, [q, user, fCert, fTrx])

  const computed = useMemo(() => {
    const list = rows.map((r) => {
      const certDate = parseDateFlexible(r.dtCertificacao)
      const semCert = !certDate
      const vencida = isCertVencida(certDate)
      return { r, certDate, semCert, vencida }
    })

    const total = list.length
    const transacional = list.filter((x) =>
      isTransacional(x.r.statusAnalise)
    ).length
    const treinado = list.filter((x) => isTreinado(x.r.statusAnalise)).length
    const semCert = list.filter((x) => x.semCert).length
    const vencida = list.filter((x) => x.vencida).length
    const possivelBloqueado = list.filter(
      (x) => x.r.presenteNaUltimaBase === false
    ).length

    return {
      list,
      total,
      transacional,
      treinado,
      semCert,
      vencida,
      possivelBloqueado,
    }
  }, [rows])

  const stats = resumoExpressos || computed


  const filtered = useMemo(() => {
    const term = normalizeText(q)
    const termDigits = onlyDigits(q)

    let list = computed.list.filter(({ r, semCert, vencida }) => {
      if (fCert !== 'Todos') {
        if (fCert === 'NaoCertificado' && !semCert) return false
        if (fCert === 'Certificado' && semCert) return false
        if (fCert === 'Vencida' && !vencida) return false
      }

      if (fTrx !== 'Todos') {
        const trx = r.trx || 0
        if (fTrx === '0' && trx !== 0) return false
        if (fTrx === '1-199' && !(trx >= 1 && trx <= 199)) return false
        if (fTrx === '200+' && trx < 200) return false
      }

      return true
    })

    if (term || termDigits) {
      list = list.filter(({ r }) => {
        const hay = normalizeText(
          [
            r.nome,
            r.chave,
            r.municipio,
            r.agencia,
            r.pacb,
            `${r.agencia}/${r.pacb}`,
            `${r.agencia} / ${r.pacb}`,
            r.statusAnalise,
            r.regional,
            r.uf,
            r.responsavel,
            r.telefoneResponsavel,
          ].join(' ')
        )

        const hayDigits = onlyDigits(
          [
            r.chave,
            r.agencia,
            r.pacb,
            `${r.agencia}${r.pacb}`,
            r.telefoneResponsavel,
          ].join(' ')
        )

        return (
          Boolean(term && hay.includes(term)) ||
          Boolean(termDigits && hayDigits.includes(termDigits))
        )
      })
    }

    // Ordena Expressos com produção abaixo da meta antes de limitar a prévia.
    list.sort((a, b) => {
      const aPendente = a.r.pontos > 0 && a.r.pontos < 10 ? 1 : 0
      const bPendente = b.r.pontos > 0 && b.r.pontos < 10 ? 1 : 0
      if (aPendente !== bPendente) return bPendente - aPendente
      if (aPendente && bPendente && a.r.pontos !== b.r.pontos) return b.r.pontos - a.r.pontos
      return 0
    })

    if (!term && !termDigits && !allRowsLoaded) list = list.slice(0, LIMIT_NO_SEARCH)

    return list
  }, [computed.list, q, fCert, fTrx, allRowsLoaded])

  async function copyWhatsApp(
    r: RowBase,
    certDate: Date | null,
    semCert: boolean,
    vencida: boolean
  ) {
    try {
      const certLabel = semCert
        ? 'Sem certificação'
        : vencida
          ? 'Certificação vencida'
          : 'Certificado'

      const certDatePt = formatPtBRDate(certDate)

      const msg = buildWhatsAppMessage({
        nome: r.nome,
        chave: r.chave,
        municipio: r.municipio,
        agencia: r.agencia,
        pacb: r.pacb,
        status: r.statusAnalise,
        trx: r.trx || 0,
        certLabel,
        certDatePt,
      })

      await navigator.clipboard.writeText(msg)
      setInfo('Mensagem copiada ✅ (cole no WhatsApp)')
      setError(null)
    } catch (e) {
      console.error(e)
      setError('Não consegui copiar a mensagem.')
    }
  }

  async function copySaqueSemCartaoWhatsApp(r: RowBase) {
    try {
      const msg = `Informamos que o procedimento para emissão do Recibo de Retirada foi atualizado.

O SAQUE SEM CARTÃO será realizado exclusivamente pelo tablet usando a Plataforma Bradesco Expresso. O serviço está liberado para qualquer cliente Bradesco, com ou sem senha, utilizando a funcionalidade SERVIÇOS - SAQUE SEM CARTÃO.

Maiores informações favor entrar em contato com nossa equipe.

Chave Loja: ${r.chave || '-'}
Nome do Expresso: ${r.nome || '-'}`

      await navigator.clipboard.writeText(msg)
      setInfo('Mensagem de Saque sem Cartão copiada ✅ (cole no WhatsApp)')
      setError(null)
    } catch (e) {
      console.error(e)
      setError('Não consegui copiar a mensagem de Saque sem Cartão.')
    }
  }

  async function compartilharSaqueSemCartaoWhatsApp(r: RowBase) {
    const msg = `Informamos que o procedimento para emissão do Recibo de Retirada foi atualizado.\n\nO SAQUE SEM CARTÃO será realizado exclusivamente pelo tablet usando a Plataforma Bradesco Expresso. O serviço está liberado para qualquer cliente Bradesco, com ou sem senha, utilizando a funcionalidade SERVIÇOS - SAQUE SEM CARTÃO.

Maiores informações favor entrar em contato com nossa equipe.\n\nChave Loja: ${r.chave || '-'}\nNome do Expresso: ${r.nome || '-'}`

    try {
      const response = await fetch(IMAGEM_SAQUE_SEM_CARTAO)
      if (!response.ok) throw new Error('Não consegui carregar a arte do comunicado.')
      const blob = await response.blob()
      const file = new File([blob], 'guia-saque-sem-cartao.png', { type: 'image/png' })
      const shareNav = navigator as Navigator & {
        share?: (data: { title?: string; text?: string; files?: File[] }) => Promise<void>
        canShare?: (data: { files?: File[] }) => boolean
      }
      const shareData = { title: 'Saque sem cartão no Bradesco Expresso', text: msg, files: [file] }

      if (shareNav.share && shareNav.canShare?.({ files: [file] })) {
        await shareNav.share(shareData)
        setInfo('Comunicado e imagem enviados para o menu de compartilhamento.')
      } else {
        await navigator.clipboard.writeText(msg)
        const imageUrl = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = imageUrl
        link.download = file.name
        document.body.appendChild(link)
        link.click()
        link.remove()
        window.setTimeout(() => URL.revokeObjectURL(imageUrl), 1000)
        setInfo('Texto copiado e imagem baixada. No WhatsApp, cole o texto e anexe o guia.')
      }
      setError(null)
    } catch (e: any) {
      if (e?.name === 'AbortError') return
      console.error(e)
      setError('Não consegui preparar o compartilhamento. Copie o texto e baixe a imagem separadamente.')
    }
  }

  function irParaReportar(r: RowBase) {
    const params = new URLSearchParams({
      chaveLoja: r.chave || '',
      nomeExpresso: r.nome || '',
      agencia: r.agencia || '',
      pacb: r.pacb || '',
      status: r.statusAnalise || '',
    })

    router.push(`/dashboard/reportar?${params.toString()}`)
  }

  function updateContatoLocal(
    r: RowBase,
    field: 'responsavel' | 'telefoneResponsavel',
    value: string
  ) {
    const id = getExpressoDocId(r)

    const valorFormatado =
      field === 'telefoneResponsavel'
        ? formatarTelefoneBR(value)
        : value.toUpperCase()

    setRows((prev) =>
      prev.map((item) =>
        getExpressoDocId(item) === id
          ? {
              ...item,
              [field]: valorFormatado,
            }
          : item
      )
    )
  }

  async function salvarContatoExpresso(r: RowBase) {
    try {
      if (!auth.currentUser) {
        setError('Você precisa estar logado para salvar o contato.')
        return
      }

      const id = getExpressoDocId(r)

      await setDoc(
        doc(db, EXPRESSOS_COLLECTION, id),
        {
          responsavel: (r.responsavel || '').toUpperCase(),
          telefoneResponsavel: formatarTelefoneBR(r.telefoneResponsavel || ''),
          contatoAtualizadoEm: serverTimestamp(),
        },
        { merge: true }
      )

      setInfo('Contato salvo com sucesso ✅')
      alert('Contato salvo com sucesso!')
      setError(null)
    } catch (e) {
      console.error(e)
      setError('Não consegui salvar o contato agora.')
    }
  }

  function irParaArvoreCronologica(r: RowBase) {
    router.push(`/dashboard/arvorecronologica/${encodeURIComponent(r.chave)}`)
  }

  function irParaConsorcio(r: RowBase) {
    router.push(`/dashboard/expressos/consorcio?chave=${encodeURIComponent(normalizeStoreKey(r.chave))}`)
  }

  function irParaInformacoesGerenciais(r: RowBase) {
    router.push(`/dashboard/expressos/informacoesgerenciais?chave=${encodeURIComponent(normalizeStoreKey(r.chave))}`)
  }

  function irParaPessoaCertificada(r: RowBase) {
    const chave = normalizeStoreKey(r.chave)
    if (!chave) return
    router.push(`/dashboard/expressos/pessoa-certificada?chave=${encodeURIComponent(chave)}`)
  }

  return (
    <section style={{ display: 'grid', gap: '1.25rem' }}>
      <div>
        <span className="pill">Geral 2026</span>
        <h1 className="h1" style={{ marginTop: '.75rem' }}>
          📊 Expresso Geral 2026 (Nova Pontuação)
        </h1>
        <p style={{ margin: '.35rem 0 0', color: 'rgba(16,16,24,.62)', fontSize: '.9rem' }}>
          Base atualizada em: <strong>{baseAtualizadaEm || 'consultando data…'}</strong>
        </p>
      </div>

      <div
        className="card"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '.75rem',
          background: '#fff8e6',
          border: '1px solid #f0d27a',
        }}
      >
        <div style={{ display: 'grid', gap: '.2rem' }}>
          <strong>⚠️ Atenção: check-ins dos últimos 2 meses</strong>
          {checkinBaseIndisponivel ? (
            <span className="p-muted">A lista ainda não foi carregada ou não está disponível.</span>
          ) : (
            <span className="p-muted">
              {checkinsRecentes.size} Expressos já receberam check-in em {checkinMonths.map((month) => month.label).join(' e ') || 'nenhum dos dois meses anteriores'}. Não faça novo check-in nesses Expressos durante {currentMonthLabel()}.
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => router.push('/dashboard/expressos/checkin-ultimos-meses')}
          style={{ border: '1px solid #c8102e', background: '#fff', color: '#a40f29', borderRadius: 999, padding: '.65rem .95rem', fontWeight: 800, cursor: 'pointer' }}
        >
          🗺️ Ver lista e mapa
        </button>
      </div>

      <div
        className="card"
        style={{
          display: 'flex',
          gap: '1rem',
          flexWrap: 'wrap',
          alignItems: 'center',
        }}
      >
        <Pill>Total: {stats.total}</Pill>
        <Pill>Transacional: {stats.transacional}</Pill>
        <Pill>Treinado: {stats.treinado}</Pill>
        <Pill>Sem certificação: {stats.semCert}</Pill>

        <Pill
          style={{
            background: 'rgba(214,31,44,.10)',
            border: '1px solid rgba(214,31,44,.20)',
            color: 'rgba(214,31,44,.95)',
          }}
        >
          Certificação vencida: {stats.vencida}
        </Pill>

        <Pill
          style={{
            background: 'rgba(245,158,11,.14)',
            border: '1px solid rgba(245,158,11,.28)',
            color: 'rgba(146,64,14,.98)',
          }}
        >
          Possível bloqueado: {stats.possivelBloqueado}
        </Pill>

        <button
          type="button"
          onClick={() => router.push('/dashboard/expressos/consorcio')}
          style={{
            border: '1px solid rgba(15,15,25,.18)',
            background: '#fff',
            color: 'rgba(16,16,24,.9)',
            borderRadius: 999,
            padding: '.65rem .95rem',
            fontWeight: 800,
            cursor: 'pointer',
          }}
        >
          Consórcio liberado
        </button>

        <button
          className="btn-primary"
          onClick={isAdmin ? loadCsv : recarregarTela}
          disabled={loading || checkingAuth}
          style={{ marginLeft: 'auto' }}
        >
          {checkingAuth
            ? 'Verificando login...'
            : loading
              ? 'Carregando...'
              : isAdmin
                ? 'Sincronizar CSV'
                : 'Atualizar lista'}
        </button>
      </div>

      <section
        className="card"
        style={{
          display: 'grid',
          gap: '.9rem',
          border: '1px solid rgba(217,119,6,.3)',
          background: 'linear-gradient(135deg, rgba(255,251,235,.98), #fff)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '.7rem' }}>
          <span aria-hidden="true" style={{ fontSize: '1.35rem', lineHeight: 1 }}>⚠️</span>
          <div>
            <strong style={{ color: '#92400e', fontSize: '1rem' }}>
              Fique atento aos Expressos que ainda não completaram os 10 pontos
            </strong>
            <p className="p-muted" style={{ margin: '.25rem 0 0', fontSize: '.84rem' }}>
              Os dez Expressos com produtos e pontuação de 1 a 9 aparecem primeiro, do mais próximo ao objetivo até os demais.
            </p>
          </div>
        </div>

        {topExpressosAbaixoMeta.length > 0 ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 245px), 1fr))', gap: '.65rem' }}>
            {topExpressosAbaixoMeta.map((expresso) => (
              <article
                key={`${expresso.chave}-${expresso.agencia}-${expresso.pacb}`}
                className="card-soft"
                style={{ display: 'grid', gap: '.45rem', alignContent: 'start', background: '#fff', borderColor: 'rgba(217,119,6,.2)' }}
              >
                <strong style={{ overflowWrap: 'anywhere' }}>{expresso.nome}</strong>
                <span className="p-muted" style={{ fontSize: '.8rem' }}>
                  Chave {expresso.chave}{expresso.municipio ? ` • ${expresso.municipio}` : ''}
                </span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.4rem', alignItems: 'center' }}>
                  <Pill style={{ background: 'rgba(245,158,11,.12)', color: '#92400e' }}>
                    {formatPontos(expresso.pontos)} {expresso.pontos === 1 ? 'ponto' : 'pontos'}
                  </Pill>
                  <span style={{ color: '#92400e', fontSize: '.82rem', fontWeight: 800 }}>
                    Faltam {formatPontos(10 - expresso.pontos)} para 10
                  </span>
                </div>
                {expresso.produtos.length > 0 && (
                  <span className="p-muted" style={{ fontSize: '.76rem', lineHeight: 1.4 }}>
                    Produtos: {expresso.produtos.join(' · ')}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setQ(expresso.chave)}
                  style={{ ...priorityButtonStyle, justifySelf: 'start', marginTop: '.1rem' }}
                >
                  Localizar no Expresso Geral
                </button>
              </article>
            ))}
          </div>
        ) : (
          <p className="p-muted" style={{ margin: 0, fontSize: '.84rem' }}>
            {rankingPontosDisponivel
              ? 'Nenhum Expresso com produtos e pontuação entre 1 e 9 nesta base.'
              : 'A lista será calculada quando o administrador sincronizar a base pelo botão acima.'}
          </p>
        )}
      </section>

      <div className="card" style={{ display: 'grid', gap: '1rem' }}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <label>
            <div className="label">Buscar (opcional)</div>
            <input
              className="input"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Nome, chave ou agência..."
            />
            <div className="p-muted" style={{ marginTop: '.35rem', fontSize: 12 }}>
              A página carrega inicialmente só <b>{LIMIT_NO_SEARCH}</b> registros.
            </div>
          </label>


          <label>
            <div className="label">Certificação</div>
            <select
              className="input"
              value={fCert}
              onChange={(e) => setFCert(e.target.value as CertFilter)}
            >
              <option value="Todos">Todos</option>
              <option value="NaoCertificado">Não certificado</option>
              <option value="Certificado">Certificado</option>
              <option value="Vencida">Certificação vencida (5 anos)</option>
            </select>
          </label>

          <label>
            <div className="label">Transações (qtd_TrxContabil)</div>
            <select
              className="input"
              value={fTrx}
              onChange={(e) => setFTrx(e.target.value as TrxFilter)}
            >
              <option value="Todos">Todos</option>
              <option value="0">0</option>
              <option value="1-199">1–199</option>
              <option value="200+">200+</option>
            </select>
          </label>
        </div>

        {info && (
          <div>
            <span className="pill">{info}</span>
          </div>
        )}



        {error && (
          <div className="card-soft" style={{ borderColor: 'rgba(214,31,44,.25)' }}>
            <p
              className="p-muted"
              style={{ color: 'rgba(214,31,44,.95)', fontWeight: 800 }}
            >
              {error}
            </p>
          </div>
        )}
      </div>

      <div
        className="card"
        style={{
          display: 'flex',
          gap: '1rem',
          flexWrap: 'wrap',
          alignItems: 'center',
        }}
      >
        <Pill>Mostrando: {filtered.length}</Pill>
        {q.trim() && (
          <span className="p-muted">
            Busca: <b>{q}</b>
          </span>
        )}
      </div>

      {filtered.length > 0 ? (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
            gap: '1rem',
          }}
        >
          {filtered.map(({ r, certDate, vencida, semCert }) => {
            const pontos = r.pontos || 0
            const pontosOk = pontos >= 10
            const expandKey = `${r.chave}-${r.agencia}-${r.pacb}`
            const aberto = !!expanded[expandKey]
            const contatoAberto = !!contatosAbertos[expandKey]

            const pontosPillStyle: CSSProperties = pontosOk
              ? {
                  background: 'rgba(37,99,235,.12)',
                  border: '1px solid rgba(37,99,235,.25)',
                  color: 'rgba(37,99,235,.98)',
                }
              : {
                  background: 'rgba(214,31,44,.10)',
                  border: '1px solid rgba(214,31,44,.20)',
                  color: 'rgba(214,31,44,.95)',
                }

            const certLabel = semCert
              ? 'Sem certificação'
              : vencida
                ? 'Certificação vencida'
                : 'Certificado'

            const sinais = gerarSinalizacoes(r, semCert, vencida)
            const recomendacao = acaoRecomendada(r, semCert, vencida)

            return (
              <div
                key={`${r.chave}-${r.agencia}-${r.pacb}-${r.nome}`}
                className="card"
                style={{ display: 'grid', gap: '.75rem' }}
              >
                <div
                  className="card-soft"
                  style={{
                    display: 'flex',
                    gap: '.6rem',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '.8rem .95rem',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      gap: '.5rem',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                    }}
                  >
                    <Pill
                      style={
                        certLabel === 'Certificação vencida'
                          ? {
                              background: 'rgba(214,31,44,.10)',
                              border: '1px solid rgba(214,31,44,.20)',
                              color: 'rgba(214,31,44,.95)',
                            }
                          : certLabel === 'Certificado'
                            ? {
                                background: 'rgba(34,197,94,.10)',
                                border: '1px solid rgba(34,197,94,.20)',
                                color: 'rgba(21,128,61,.95)',
                              }
                            : {
                                background: 'rgba(15,15,25,.06)',
                                border: '1px solid rgba(15,15,25,.10)',
                                color: 'rgba(16,16,24,.70)',
                              }
                      }
                    >
                      {certLabel}
                    </Pill>

                    <Pill>TRX: {String(r.trx || 0)}</Pill>

                    <Pill style={pontosPillStyle} title="Ativo se Pontos >= 10">
                      Pontos: {formatPontos(pontos)}
                    </Pill>

                    {checkinsRecentes.has(normalizeStoreKey(r.chave)) && (
                      <button
                        type="button"
                        onClick={() => router.push(`/dashboard/expressos/checkin-ultimos-meses?chave=${encodeURIComponent(normalizeStoreKey(r.chave))}`)}
                        style={{ background: 'rgba(245,158,11,.16)', border: '1px solid rgba(217,119,6,.32)', color: '#92400e', borderRadius: 999, padding: '.35rem .7rem', fontWeight: 800, cursor: 'pointer' }}
                        title={`Ver os dados do check-in dessa Chave Loja, realizado em ${formatCheckinDate(checkinsRecentes.get(normalizeStoreKey(r.chave))!.dataMaisRecente)}. Evitar novo check-in durante ${currentMonthLabel()}.`}
                      >
                        ⛔ Check-in: {checkinsRecentes.get(normalizeStoreKey(r.chave))!.meses.map((key) => checkinMonths.find((month) => month.key === key)?.label.split(' ')[0] || key).join(' e ')}
                      </button>
                    )}



                    {r.presenteNaUltimaBase === false && (
                      <Pill
                        style={{
                          background: 'rgba(245,158,11,.14)',
                          border: '1px solid rgba(245,158,11,.28)',
                          color: 'rgba(146,64,14,.98)',
                        }}
                        title="Esse expresso estava salvo, mas não veio na última base carregada."
                      >
                        EXPRESSO PODE TER SIDO BLOQUEADO
                      </Pill>
                    )}
                  </div>

                  <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
                    <PlanoComercialExpresso
                      registroCollection={EXPRESSOS_COLLECTION}
                      expresso={{
                        chave: r.chave,
                        nome: r.nome,
                        agencia: r.agencia,
                        pacb: r.pacb,
                        municipio: r.municipio,
                      }}
                    />

                    {chavesConsorcio.has(normalizeStoreKey(r.chave)) && (
                      <LightButton
                        onClick={() => irParaConsorcio(r)}
                        title="Consultar dados e orientações de consórcio"
                      >
                        🚗 Consórcio
                      </LightButton>
                    )}

                    <LightButton
                      onClick={() => irParaInformacoesGerenciais(r)}
                      title="Consultar informações gerenciais do Expresso"
                    >
                      📋 Informações
                    </LightButton>

                    <LightButton
                      onClick={() => irParaArvoreCronologica(r)}
                      title="Árvore Cronológica"
                    >
                      🌳 Árvore
                    </LightButton>

                    <LightButton onClick={() => irParaReportar(r)} title="Reportar">
                      📕 Reportar
                    </LightButton>

                    <LightButton
                      onClick={() => toggleContato(expandKey)}
                      title={contatoAberto ? 'Ocultar contato' : 'Ver ou editar contato'}
                    >
                      {contatoAberto ? '☎️ Ocultar contato' : '☎️ Contato'}
                    </LightButton>

                    <LightButton
                      onClick={() => copyWhatsApp(r, certDate, semCert, vencida)}
                      title="Copiar para WhatsApp"
                    >
                      📤 WhatsApp
                    </LightButton>

                    <LightButton
                      onClick={() => toggleExpand(expandKey)}
                      title={aberto ? 'Ocultar produção' : 'Ver produção'}
                    >
                      {aberto ? '📊 Ocultar produção' : '📊 Ver produção'}
                    </LightButton>
                  </div>
                </div>

                <div
                    className="card-soft"
                    style={{
                      padding: '.7rem .9rem',
                      background: 'rgba(34,197,94,.08)',
                      border: '1px solid rgba(34,197,94,.22)',
                    }}
                    title="Comunicado disponível para todos os Expressos."
                  >
                    <div
                      style={{
                        fontWeight: 900,
                        color: 'rgba(21,128,61,.98)',
                        fontSize: '.9rem',
                      }}
                    >
                      💵 Comunicado: saque sem cartão no tablet
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '.75rem',
                        flexWrap: 'wrap',
                        marginTop: '.2rem',
                      }}
                    >
                      <div className="p-muted" style={{ fontSize: 12 }}>
                        Copie e envie as orientações para este Expresso.
                      </div>

                      <LightButton
                        onClick={() => compartilharSaqueSemCartaoWhatsApp(r)}
                        title="Compartilhar o texto e a imagem do guia"
                      >
                        📤 Enviar com imagem
                      </LightButton>

                      <LightButton
                        onClick={() => copySaqueSemCartaoWhatsApp(r)}
                        title="Copiar somente o texto do comunicado"
                      >
                        📋 Copiar texto
                      </LightButton>
                    </div>
                  </div>

                <div>
                  <div className="p-muted" style={{ fontSize: 12 }}>
                    Nome do Expresso
                  </div>
                  <div
                    style={{
                      fontWeight: 900,
                      fontSize: '1.08rem',
                      marginTop: '.15rem',
                    }}
                  >
                    {r.nome || '—'}
                  </div>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
                    gap: '.6rem',
                  }}
                >
                  <div className="card-soft" style={{ padding: '.75rem .9rem' }}>
                    <div className="p-muted" style={{ fontSize: 12 }}>
                      Chave Loja
                    </div>
                    <div style={{ fontWeight: 900 }}>{r.chave || '—'}</div>
                  </div>

                  <div className="card-soft" style={{ padding: '.75rem .9rem' }}>
                    <div className="p-muted" style={{ fontSize: 12 }}>
                      Agência / PACB
                    </div>
                    <div style={{ fontWeight: 900 }}>
                      {r.agencia || '—'} / {r.pacb || '—'}
                    </div>
                  </div>

                  <div className="card-soft" style={{ padding: '.75rem .9rem' }}>
                    <div className="p-muted" style={{ fontSize: 12 }}>
                      Município
                    </div>
                    <div style={{ display: 'grid', justifyItems: 'start', gap: '.35rem', fontWeight: 900 }}>
                      <span>{r.municipio || '—'}</span>
                      {municipiosComConvenioPublico.has(normalizePublicOrgMunicipality(r.municipio)) && (
                        <button
                          type="button"
                          onClick={() => router.push(`/dashboard/expressos/orgaos-publicos?municipio=${encodeURIComponent(r.municipio)}`)}
                          style={{ border: '1px solid rgba(21,128,61,.25)', borderRadius: 999, padding: '.35rem .6rem', color: '#166534', background: 'rgba(34,197,94,.09)', fontSize: '.72rem', fontWeight: 800, cursor: 'pointer', textAlign: 'left' }}
                          title={`Consultar convênios de consignado público em ${r.municipio}`}
                        >
                          ✅ Município com convênio de consignado público
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="card-soft" style={{ padding: '.75rem .9rem' }}>
                    <div className="p-muted" style={{ fontSize: 12 }}>
                      STATUS_ANALISE
                    </div>
                    <div style={{ fontWeight: 900 }}>{r.statusAnalise || '—'}</div>
                  </div>



                  <div className="card-soft" style={{ padding: '.75rem .9rem' }}>
                    <div className="p-muted" style={{ fontSize: 12 }}>
                      dt_certificacao
                    </div>
                    {certDate ? (
                      <button
                        type="button"
                        onClick={() => irParaPessoaCertificada(r)}
                        title={`Consultar pessoa certificada pela chave loja ${r.chave}`}
                        aria-label={`Consultar pessoa certificada do Expresso ${r.nome} pela chave loja ${r.chave}`}
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'flex-start',
                          gap: '.1rem',
                          marginTop: '.2rem',
                          padding: 0,
                          border: 0,
                          background: 'transparent',
                          font: 'inherit',
                          textAlign: 'left',
                          cursor: 'pointer',
                        }}
                      >
                        <span style={{ color: '#166534', fontWeight: 900 }}>{r.dtCertificacao}</span>
                        <span style={{ color: 'rgba(16,16,24,.55)', fontSize: '.72rem', fontWeight: 600 }}>
                          Consultar pessoa certificada →
                        </span>
                      </button>
                    ) : (
                      <div style={{ fontWeight: 900 }}>{r.dtCertificacao || '—'}</div>
                    )}
                  </div>
                </div>

                {contatoAberto && (
                  <div
                    className="card-soft"
                    style={{
                      padding: '.9rem .95rem',
                      display: 'grid',
                      gap: '.75rem',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '.75rem',
                        flexWrap: 'wrap',
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 900 }}>Contato do Expresso</div>
                        <div
                          className="p-muted"
                          style={{ fontSize: 12, marginTop: '.2rem' }}
                        >
                          Consulte ou atualize o responsável e telefone deste ponto.
                        </div>
                      </div>

                      <LightButton
                        onClick={() => salvarContatoExpresso(r)}
                        title="Salvar contato"
                      >
                        💾 Salvar contato
                      </LightButton>
                    </div>

                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                        gap: '.75rem',
                      }}
                    >
                      <label>
                        <div className="label">Pessoa de contato</div>
                        <input
                          className="input"
                          value={r.responsavel || ''}
                          onChange={(e) =>
                            updateContatoLocal(r, 'responsavel', e.target.value)
                          }
                          placeholder="Digite o responsável"
                        />
                      </label>

                      <label>
                        <div className="label">Telefone</div>
                        <input
                          className="input"
                          value={r.telefoneResponsavel || ''}
                          onChange={(e) =>
                            updateContatoLocal(
                              r,
                              'telefoneResponsavel',
                              e.target.value
                            )
                          }
                          placeholder="(00) 00000-0000"
                          maxLength={15}
                          inputMode="numeric"
                        />
                      </label>
                    </div>
                  </div>
                )}

                {sinais.length > 0 && (
                  <div className="card-soft" style={{ padding: '.9rem .95rem' }}>
                    <div
                      className="p-muted"
                      style={{ fontSize: 12, marginBottom: '.45rem' }}
                    >
                      Sinalizações
                    </div>

                    <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
                      {sinais.map((sinal, idx) => (
                        <Pill key={`${expandKey}-sinal-${idx}`} style={sinal.estilo}>
                          {sinal.texto}
                        </Pill>
                      ))}
                    </div>

                    <div style={{ marginTop: '.7rem', fontSize: 14 }}>
                      <b>Ação recomendada:</b> {recomendacao}
                    </div>
                  </div>
                )}

                {aberto && (
                  <div
                    className="card-soft"
                    style={{
                      padding: '.9rem .95rem',
                      display: 'grid',
                      gap: '.55rem',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        gap: '.5rem',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                      }}
                    >
                      <span className="pill">Indicadores</span>
                    </div>

                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                        gap: '.6rem',
                      }}
                    >
                      <Indicador label="Contas abertas (total)" value={formatNum(r.qtdContas)} />
                      <Indicador label="Contas com Depósito" value={formatNum(r.qtdContasComDeposito)} />
                      <Indicador label="Contas sem Depósito" value={formatNum(r.qtdContasSemDeposito)} />
                      <Indicador
                        label="Pontos de Contas (7x com depósito + 3x sem depósito)"
                        value={formatPontos(
                          calcPontosContasExpressoGeral({
                            qtdContasComDeposito: r.qtdContasComDeposito,
                            qtdContasSemDeposito: r.qtdContasSemDeposito,
                          })
                        )}
                      />
                      <Indicador label="Cestas de Serviços" value={formatNum(r.qtdCestaServ)} />
                      <Indicador label="Super Protegido" value={formatNum(r.qtdSuperProtegido)} />
                      <Indicador label="Cartão Emitido" value={formatNum(r.qtdCartaoEmitido)} />
                      <Indicador label="Ches Contratado" value={formatNum(r.qtdChesContratado)} />
                      <Indicador label="Valor do Lime (1 ponto a cada R$ 100)" value={formatMoeda(r.vlrLime)} />
                      <Indicador label="Consignado Total (1 ponto a cada R$ 1.000)" value={formatMoeda(r.vlrConsignadoTotal)} />
                      <Indicador label="Consignado INSS" value={formatMoeda(r.vlrConsignadoInss)} />
                      <Indicador label="Consignado Público" value={formatMoeda(r.vlrConsignadoPub)} />
                      <Indicador label="Consignado Privado" value={formatMoeda(r.vlrConsignadoPriv)} />
                      <Indicador label="Crédito Parcelado (1 ponto a cada R$ 500)" value={formatMoeda(r.vlrCreditoParcelado)} />
                      <Indicador label="Contas PJ" value={formatNum(r.qtdContasPj)} />
                      <Indicador label="Microsseguros" value={formatNum(r.qtdMicrosseguro)} />
                      <Indicador label="Viva Vida" value={formatNum(r.qtdVivaVida)} />
                      <Indicador label="Dental" value={formatNum(r.qtdPlanoOdonto)} />
                      <Indicador label="Residencial" value={formatNum(r.qtdSegResidencial)} />
                      <Indicador label="Seguro Cartão Débito" value={formatNum(r.qtdSegCartaoDeb)} />
                      <Indicador label="Valor Sorte Expressa (1 ponto a cada R$ 50)" value={formatMoeda(r.vlrExpSorte)} />
                      <Indicador label="EXPRESSO REFERÊNCIA?" value={r.referencia || '—'} />
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      ) : (
        <div className="card-soft">
          <p className="p-muted">Nenhum expresso encontrado com os filtros atuais.</p>
        </div>
      )}

      {!checkingAuth && user && (
        <p className="p-muted" style={{ marginTop: '.25rem' }}>
          Logado como: <b>{user.email}</b>
          {isAdmin ? ' (Admin)' : ''}
        </p>
      )}
    </section>
  )
}

function Indicador({ label, value }: { label: string; value: string }) {
  return (
    <div className="card-soft" style={{ padding: '.75rem .9rem' }}>
      <div className="p-muted" style={{ fontSize: 12 }}>
        {label}
      </div>
      <div style={{ fontWeight: 900 }}>{value}</div>
    </div>
  )
}

const priorityButtonStyle = {
  borderRadius: 999,
  padding: '.42rem .68rem',
  border: '1px solid rgba(180,83,9,.24)',
  background: '#fff',
  color: '#92400e',
  fontSize: '.78rem',
  fontWeight: 800,
  cursor: 'pointer',
}
