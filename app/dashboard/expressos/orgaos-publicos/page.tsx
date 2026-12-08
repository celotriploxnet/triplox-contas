'use client'

import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react'
import Link from 'next/link'
import { onAuthStateChanged } from 'firebase/auth'
import { getBytes, ref, uploadBytes } from 'firebase/storage'
import { auth, storage } from '@/lib/firebase'
import {
  normalizePublicOrgText,
  ORGAOS_PUBLICOS_BASE_PATH,
  parseOrgaosPublicosWorkbook,
  recordHasMunicipality,
  type OrgaoPublicoLiberado,
} from '@/lib/orgaos-publicos'

const ADMIN_EMAIL = 'marcelo@treinexpresso.com.br'
type SearchType = 'convenio' | 'municipio'
type SubmittedSearch = { type: SearchType; value: string } | null

function InfoField({ label, value }: { label: string; value: string }) {
  return (
    <div className="card-soft" style={{ minWidth: 0, padding: '.7rem .8rem', border: '1px solid rgba(15,15,25,.08)' }}>
      <div className="p-muted" style={{ marginBottom: '.15rem', fontSize: '.73rem', fontWeight: 700 }}>{label}</div>
      <div style={{ overflowWrap: 'anywhere', fontWeight: 750 }}>{value || '—'}</div>
    </div>
  )
}

export default function OrgaosPublicosPage() {
  const [authenticated, setAuthenticated] = useState(false)
  const [isAdmin, setIsAdmin] = useState(false)
  const [records, setRecords] = useState<OrgaoPublicoLiberado[]>([])
  const [busy, setBusy] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [baseMissing, setBaseMissing] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [searchType, setSearchType] = useState<SearchType>('convenio')
  const [searchValue, setSearchValue] = useState('')
  const [submitted, setSubmitted] = useState<SubmittedSearch>(null)
  const [searchMessage, setSearchMessage] = useState('')

  const loadBase = useCallback(async () => {
    setBusy(true)
    setLoadError('')
    try {
      const bytes = new Uint8Array(await getBytes(ref(storage, ORGAOS_PUBLICOS_BASE_PATH)))
      const parsed = parseOrgaosPublicosWorkbook(bytes)
      setRecords(parsed)
      setBaseMissing(false)
    } catch (cause: any) {
      if (cause?.code === 'storage/object-not-found') {
        setBaseMissing(true)
        setRecords([])
      } else {
        console.error('Falha ao carregar base de órgãos públicos:', cause)
        setLoadError('Não consegui carregar a base. Verifique as permissões do Firebase Storage.')
      }
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => onAuthStateChanged(auth, (user) => {
    if (!user) {
      window.location.assign('/login')
      return
    }
    setAuthenticated(true)
    setIsAdmin((user.email || '').trim().toLowerCase() === ADMIN_EMAIL)
    void loadBase()
  }), [loadBase])

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const municipio = params.get('municipio')
    if (municipio) {
      setSearchType('municipio')
      setSearchValue(municipio)
      setSubmitted({ type: 'municipio', value: municipio })
    }
  }, [])

  const results = useMemo(() => {
    if (!submitted) return []
    const query = normalizePublicOrgText(submitted.value)
    if (!query) return []
    if (submitted.type === 'convenio') {
      return records.filter((record) => normalizePublicOrgText(record.convenio).includes(query))
    }
    return records.filter((record) => recordHasMunicipality(record, submitted.value))
  }, [records, submitted])

  function pesquisar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = searchValue.trim()
    if (!value) {
      setSubmitted(null)
      setSearchMessage(searchType === 'convenio' ? 'Digite o nome ou parte do nome do convênio.' : 'Digite o município que deseja consultar.')
      return
    }
    setSearchMessage('')
    setSubmitted({ type: searchType, value })
  }

  async function handleUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    setUploading(true)
    setLoadError('')
    try {
      const bytes = new Uint8Array(await file.arrayBuffer())
      const parsed = parseOrgaosPublicosWorkbook(bytes)
      if (!parsed.length) throw new Error('Não encontrei registros de convênios na primeira aba da planilha.')
      await uploadBytes(ref(storage, ORGAOS_PUBLICOS_BASE_PATH), bytes, {
        contentType: file.type || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      })
      setRecords(parsed)
      setBaseMissing(false)
      setSubmitted(null)
      setSearchMessage('Base atualizada. Faça uma pesquisa para consultar os convênios.')
    } catch (cause: any) {
      console.error('Falha ao enviar base de órgãos públicos:', cause)
      setLoadError(cause?.message || 'Não consegui enviar a planilha. Confira o arquivo e as permissões de envio.')
    } finally {
      setUploading(false)
      event.target.value = ''
    }
  }

  if (!authenticated) return <section className="card">Verificando acesso…</section>

  return (
    <section style={{ display: 'grid', gap: '1rem' }}>
      <div>
        <Link href="/dashboard/expressos" className="p-muted">← Relatórios de Expressos</Link>
        <span className="pill" style={{ display: 'table', marginTop: '.75rem' }}>Consignado público · Bahia</span>
        <h1 className="h1" style={{ marginTop: '.65rem' }}>Pesquisa de órgãos conveniados</h1>
        <p className="p-muted" style={{ maxWidth: 850, marginBottom: 0 }}>
          Pesquise pelo nome do convênio para consultar suas modalidades liberadas. A pesquisa também pode ser aberta diretamente pelo município no Expresso Geral.
        </p>
      </div>

      <form onSubmit={pesquisar} className="card" style={{ display: 'grid', gap: '.8rem' }}>
        <label style={{ display: 'grid', gap: '.35rem', fontWeight: 800 }}>
          Pesquisar por
          <select value={searchType} onChange={(event) => setSearchType(event.target.value as SearchType)} style={{ minHeight: 46, padding: '.65rem .8rem', border: '1px solid #cbd1da', borderRadius: 10, background: '#fff' }}>
            <option value="convenio">Convênio</option>
            <option value="municipio">Município</option>
          </select>
        </label>
        <label style={{ display: 'grid', gap: '.35rem', fontWeight: 800 }}>
          {searchType === 'convenio' ? 'Nome do convênio' : 'Município'}
          <input
            value={searchValue}
            onChange={(event) => setSearchValue(event.target.value)}
            placeholder={searchType === 'convenio' ? 'Digite o nome ou parte do convênio' : 'Digite o nome do município'}
            autoComplete="off"
            style={{ minHeight: 48, padding: '.7rem .85rem', border: '1px solid #cbd1da', borderRadius: 10 }}
          />
        </label>
        <div style={{ display: 'flex', gap: '.65rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <button type="submit" className="btn-primary" disabled={busy}>
            {busy ? 'Carregando base…' : searchType === 'convenio' ? 'Pesquisar convênio' : 'Pesquisar município'}
          </button>
          {isAdmin && (
            <label style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '.65rem .95rem', border: '1px solid rgba(15,15,25,.16)', borderRadius: 999, background: '#fff', fontWeight: 800, cursor: uploading ? 'wait' : 'pointer' }}>
              {uploading ? 'Enviando base…' : baseMissing ? 'Carregar planilha' : 'Atualizar base'}
              <input type="file" accept=".xlsx,.xls" onChange={handleUpload} disabled={uploading} style={{ display: 'none' }} />
            </label>
          )}
          {searchMessage && <span className="p-muted" role="status">{searchMessage}</span>}
        </div>
      </form>

      {isAdmin && <p className="p-muted" style={{ margin: 0, fontSize: '.82rem' }}>A planilha é armazenada na base protegida do portal. Somente o administrador pode substituir o arquivo.</p>}
      {loadError && <div className="card" role="alert" style={{ color: '#a40f29' }}>{loadError}</div>}
      {baseMissing && <div className="card-soft" style={{ padding: '1rem' }}>{isAdmin ? 'Carregue a planilha de órgãos liberados para ativar a pesquisa.' : 'A base de órgãos liberados ainda não foi carregada. Peça ao administrador para enviá-la.'}</div>}

      {submitted && !busy && !baseMissing && (
        <div style={{ display: 'grid', gap: '.75rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '.7rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <h2 className="h2">{results.length} modalidade(s) encontrada(s)</h2>
            <span className="p-muted">Busca por {submitted.type === 'convenio' ? 'convênio' : 'município'}: <strong>{submitted.value}</strong></span>
          </div>
          {results.length ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 360px), 1fr))', gap: '.85rem' }}>
              {results.map((record, index) => (
                <article key={`${record.codigoConvenio}-${record.codigoConvenioModalidade}-${record.nomeModalidade}-${index}`} className="card" style={{ display: 'grid', gap: '.75rem', alignContent: 'start' }}>
                  <div style={{ display: 'flex', gap: '.6rem', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
                    <h3 style={{ margin: 0, fontSize: '1.05rem' }}>{record.convenio || 'Convênio sem descrição'}</h3>
                    <span className="pill">{record.nomeModalidade || 'Modalidade não informada'}</span>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 145px), 1fr))', gap: '.5rem' }}>
                    <InfoField label="CÓDIGO DO CONVÊNIO" value={record.codigoConvenio} />
                    <InfoField label="CNPJ" value={record.cnpj} />
                    <InfoField label="FILIAL" value={record.filial} />
                    <InfoField label="DIG" value={record.dig} />
                    <InfoField label="NOME MODALIDADE" value={record.nomeModalidade} />
                    <InfoField label="CÓDIGO DO CONVÊNIO (MODALIDADE)" value={record.codigoConvenioModalidade} />
                    <InfoField label="CONVÊNIO" value={record.convenio} />
                    <InfoField label="MUNICÍPIOS" value={record.municipios} />
                    <InfoField label="ESTADOS" value={record.estados} />
                    <InfoField label="GRUPO" value={record.grupo} />
                    <InfoField label="Mobile" value={record.mobile} />
                    <InfoField label="Folha" value={record.folha} />
                    <InfoField label="MEIO AVERBAÇÃO" value={record.meioAverbacao} />
                    <InfoField label="STATUS EMPF - 24/07" value={record.statusEmpf} />
                    <InfoField label="AVERBADORA - atualizado até 20_07" value={record.averbadOra} />
                    <InfoField label="STATUS HUB" value={record.statusHub} />
                  </div>
                </article>
              ))}
            </div>
          ) : <div className="card-soft" style={{ padding: '1rem' }}>Nenhum convênio encontrado com esse critério.</div>}
        </div>
      )}
    </section>
  )
}
