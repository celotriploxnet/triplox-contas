import * as XLSX from 'xlsx'

export const CHECKIN_BASE_PATH = 'base-lojas/checkins-expressos.xlsx'

export type CheckinRegistro = {
  nomeUsuarioMultiplicador: string
  chave: string
  nome: string
  agencia: string
  municipio: string
  tipoAcao: string
  dataVisita: string
  dataVisitaOriginal: string
  pergunta1: string
  resposta1: string
  dataISO: string
  latitude: number | null
  longitude: number | null
  campanha: string
}

export type CheckinPorLoja = {
  nomeUsuarioMultiplicador: string
  chave: string
  nome: string
  agencia: string
  municipio: string
  tipoAcao: string
  nomeCampanha: string
  dataVisita: string
  dataVisitaOriginal: string
  dataVisitaRealizada: string
  pergunta1: string
  resposta1: string
  dataMaisRecente: string
  meses: string[]
  latitude: number | null
  longitude: number | null
  campanha: string
  totalRegistros: number
}

export function normalizeCheckinKey(value: unknown) {
  return String(value ?? '').replace(/\D/g, '').replace(/^0+(?=\d)/, '')
}

function normalizedHeader(value: unknown) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toLowerCase()
}

function field(row: Record<string, unknown>, ...names: string[]) {
  const wanted = new Set(names.map(normalizedHeader))
  for (const [key, value] of Object.entries(row)) {
    if (wanted.has(normalizedHeader(key)) && value !== null && value !== undefined && String(value).trim() !== '') return value
  }
  return ''
}

function parseDate(value: unknown) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    const parsed = XLSX.SSF.parse_date_code(value)
    if (parsed) return `${String(parsed.y).padStart(4, '0')}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`
  }
  const text = String(value ?? '').trim()
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`
  const br = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/)
  if (br) return `${br[3]}-${br[2].padStart(2, '0')}-${br[1].padStart(2, '0')}`
  return ''
}

function displayDate(value: unknown) {
  const parsed = parseDate(value)
  if (parsed) return formatCheckinDate(parsed)
  return String(value ?? '').trim()
}

function parseCoordinate(value: unknown, max: number) {
  if (value === null || value === undefined || String(value).trim() === '') return null
  const number = typeof value === 'number' ? value : Number(String(value).trim().replace(',', '.'))
  if (!Number.isFinite(number) || Math.abs(number) > max) return null
  return number
}

export function parseCheckinWorkbook(bytes: Uint8Array): CheckinRegistro[] {
  const workbook = XLSX.read(bytes, { type: 'array', cellDates: true })
  const sheet = workbook.Sheets[workbook.SheetNames[0]]
  if (!sheet) throw new Error('A planilha não contém uma aba com dados.')
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '', raw: true })
  const records: CheckinRegistro[] = []
  for (const row of rows) {
    const chave = normalizeCheckinKey(field(row, 'chave_loja', 'chave loja'))
    const dataISO = parseDate(field(row, 'data_visita_realizada', 'data_visita', 'data visita realizada'))
    if (!chave || !dataISO) continue
    records.push({
      nomeUsuarioMultiplicador: String(field(row, 'nome_usuario_multiplicador')).trim(),
      chave,
      nome: String(field(row, 'nome_loja', 'nome loja')).trim(),
      agencia: String(field(row, 'agencia', 'agência')).trim(),
      municipio: String(field(row, 'cidadde', 'cidade', 'municipio', 'município')).trim(),
      tipoAcao: String(field(row, 'tipo_acao')).trim(),
      dataVisita: displayDate(field(row, 'data_visita')),
      dataVisitaOriginal: displayDate(field(row, 'data_visita_original')),
      pergunta1: String(field(row, 'pergunta_1')).trim(),
      resposta1: String(field(row, 'resposta_1')).trim(),
      dataISO,
      latitude: parseCoordinate(field(row, 'latitude'), 90),
      longitude: parseCoordinate(field(row, 'longitude'), 180),
      campanha: String(field(row, 'nome_campanha', 'campanha')).trim(),
    })
  }
  return records
}

export function previousTwoMonths(date = new Date()) {
  return [2, 1].map((offset) => {
    const value = new Date(date.getFullYear(), date.getMonth() - offset, 1)
    const key = `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}`
    const label = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(value)
    return { key, label }
  })
}

export function currentMonthLabel(date = new Date()) {
  return new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(date)
}

export function currentMonthKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

export function getRecentCheckins(records: CheckinRegistro[], date = new Date()) {
  const monthRefs = previousTwoMonths(date)
  const includedMonths = new Set(monthRefs.map((month) => month.key))
  const recent = records.filter((record) => includedMonths.has(record.dataISO.slice(0, 7)))
  const grouped = new Map<string, CheckinPorLoja>()

  for (const record of recent) {
    const monthKey = record.dataISO.slice(0, 7)
    const existing = grouped.get(record.chave)
    if (!existing) {
      grouped.set(record.chave, {
        nomeUsuarioMultiplicador: record.nomeUsuarioMultiplicador,
        chave: record.chave,
        nome: record.nome,
        agencia: record.agencia,
        municipio: record.municipio,
        tipoAcao: record.tipoAcao,
        nomeCampanha: record.campanha,
        dataVisita: record.dataVisita,
        dataVisitaOriginal: record.dataVisitaOriginal,
        dataVisitaRealizada: formatCheckinDate(record.dataISO),
        pergunta1: record.pergunta1,
        resposta1: record.resposta1,
        dataMaisRecente: record.dataISO,
        meses: [monthKey],
        latitude: record.latitude,
        longitude: record.longitude,
        campanha: record.campanha,
        totalRegistros: 1,
      })
      continue
    }
    existing.totalRegistros += 1
    if (!existing.meses.includes(monthKey)) existing.meses.push(monthKey)
    if (record.dataISO > existing.dataMaisRecente) {
      existing.dataMaisRecente = record.dataISO
      existing.nomeUsuarioMultiplicador = record.nomeUsuarioMultiplicador || existing.nomeUsuarioMultiplicador
      existing.nome = record.nome || existing.nome
      existing.agencia = record.agencia || existing.agencia
      existing.municipio = record.municipio || existing.municipio
      existing.tipoAcao = record.tipoAcao || existing.tipoAcao
      existing.dataVisita = record.dataVisita || existing.dataVisita
      existing.dataVisitaOriginal = record.dataVisitaOriginal || existing.dataVisitaOriginal
      existing.dataVisitaRealizada = formatCheckinDate(record.dataISO)
      existing.pergunta1 = record.pergunta1 || existing.pergunta1
      existing.resposta1 = record.resposta1 || existing.resposta1
      existing.campanha = record.campanha || existing.campanha
      existing.nomeCampanha = record.campanha || existing.nomeCampanha
    }
    if (record.latitude !== null && record.longitude !== null &&
      (existing.latitude === null || existing.longitude === null || record.dataISO >= existing.dataMaisRecente)) {
      existing.latitude = record.latitude
      existing.longitude = record.longitude
    }
  }

  for (const item of grouped.values()) {
    item.meses.sort()
  }

  return {
    months: monthRefs,
    visits: recent,
    stores: [...grouped.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
    byKey: grouped,
  }
}

export function formatCheckinDate(value: string) {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value
}

export function monthLabelFromKey(value: string) {
  const [year, month] = value.split('-').map(Number)
  if (!year || !month) return value
  return new Intl.DateTimeFormat('pt-BR', { month: 'long' }).format(new Date(year, month - 1, 1))
}
