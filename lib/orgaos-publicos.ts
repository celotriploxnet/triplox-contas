import * as XLSX from 'xlsx'

export const ORGAOS_PUBLICOS_BASE_PATH = 'base-lojas/orgaos-publicos-liberados-bahia.xlsx'

export type OrgaoPublicoLiberado = {
  codigoConvenio: string
  cnpj: string
  filial: string
  dig: string
  nomeModalidade: string
  codigoConvenioModalidade: string
  convenio: string
  municipios: string
  estados: string
  grupo: string
  mobile: string
  folha: string
  meioAverbacao: string
  statusEmpf: string
  averbadOra: string
  statusHub: string
}

export function normalizePublicOrgText(value: unknown) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleUpperCase('pt-BR')
}

export function normalizePublicOrgMunicipality(value: unknown) {
  return normalizePublicOrgText(value)
}

function normalizedHeader(value: unknown) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toLowerCase()
}

function cell(row: Record<string, unknown>, ...headers: string[]) {
  const names = new Set(headers.map(normalizedHeader))
  const entry = Object.entries(row).find(([header]) => names.has(normalizedHeader(header)))
  const value = entry?.[1]
  if (value === null || value === undefined) return ''
  if (typeof value === 'number' && Number.isInteger(value)) return String(value)
  return String(value).trim()
}

function splitMunicipalities(value: string) {
  return value.split(/[;|\n]+/).map((name) => name.trim()).filter(Boolean)
}

export function parseOrgaosPublicosWorkbook(bytes: Uint8Array): OrgaoPublicoLiberado[] {
  const workbook = XLSX.read(bytes, { type: 'array', cellDates: true })
  const sheet = workbook.Sheets[workbook.SheetNames[0]]
  if (!sheet) throw new Error('A planilha não contém uma aba com dados.')
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '', raw: false })
  return rows.map((row) => ({
    codigoConvenio: cell(row, 'CÓDIGO DO CONVÊNIO'),
    cnpj: cell(row, 'CNPJ'),
    filial: cell(row, 'FILIAL'),
    dig: cell(row, 'DIG'),
    nomeModalidade: cell(row, 'NOME MODALIDADE'),
    codigoConvenioModalidade: cell(row, 'CÓDIGO DO CONVÊNIO_1'),
    convenio: cell(row, 'CONVÊNIO'),
    municipios: cell(row, 'MUNICÍPIOS'),
    estados: cell(row, 'ESTADOS'),
    grupo: cell(row, 'GRUPO'),
    mobile: cell(row, 'Mobile'),
    folha: cell(row, 'Folha'),
    meioAverbacao: cell(row, 'MEIO AVERBAÇÃO'),
    statusEmpf: cell(row, 'STATUS EMPF - 24/07'),
    averbadOra: cell(row, 'AVERBADORA - atualizado até 20_07'),
    statusHub: cell(row, 'STATUS HUB'),
  })).filter((row) => row.convenio || row.codigoConvenio || row.codigoConvenioModalidade)
}

export function getOrgaoMunicipalities(records: OrgaoPublicoLiberado[]) {
  return new Set(records.flatMap((record) => splitMunicipalities(record.municipios).map(normalizePublicOrgMunicipality)).filter(Boolean))
}

export function recordHasMunicipality(record: OrgaoPublicoLiberado, municipality: unknown) {
  const target = normalizePublicOrgMunicipality(municipality)
  if (!target) return false
  return splitMunicipalities(record.municipios).some((name) => normalizePublicOrgMunicipality(name) === target)
}
