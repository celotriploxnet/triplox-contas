'use client'

import { useCallback, useEffect, useMemo, useState, type ChangeEvent } from 'react'
import Link from 'next/link'
import { onAuthStateChanged } from 'firebase/auth'
import { getBytes, ref, uploadBytes } from 'firebase/storage'
import { auth, storage } from '@/lib/firebase'
import {
  CHECKIN_BASE_PATH,
  currentMonthLabel,
  formatCheckinDate,
  getRecentCheckins,
  normalizeCheckinKey,
  parseCheckinWorkbook,
  previousTwoMonths,
  type CheckinPorLoja,
} from '@/lib/checkin-recentes'

const ADMIN_EMAIL = 'marcelo@treinexpresso.com.br'
const OSM_ATTRIBUTION = '© OpenStreetMap contributors'
const TILE_SIZE = 256
const MAP_ZOOM = 6

function tilePosition(latitude: number, longitude: number, zoom: number) {
  const scale = 2 ** zoom
  const x = ((longitude + 180) / 360) * scale
  const latRad = (latitude * Math.PI) / 180
  const y = ((1 - Math.asinh(Math.tan(latRad)) / Math.PI) / 2) * scale
  return { x, y, tileX: Math.floor(x), tileY: Math.floor(y) }
}

function BahiaCheckinMap({ stores }: { stores: CheckinPorLoja[] }) {
  const located = stores.filter((item) => item.latitude !== null && item.longitude !== null)
  const map = useMemo(() => {
    if (!located.length) return null
    const positions = located.map((store) => ({
      store,
      ...tilePosition(store.latitude as number, store.longitude as number, MAP_ZOOM),
    }))
    const minX = Math.min(...positions.map((p) => p.tileX))
    const maxX = Math.max(...positions.map((p) => p.tileX))
    const minY = Math.min(...positions.map((p) => p.tileY))
    const maxY = Math.max(...positions.map((p) => p.tileY))
    const width = (maxX - minX + 1) * TILE_SIZE
    const height = (maxY - minY + 1) * TILE_SIZE
    return {
      width,
      height,
      tiles: Array.from({ length: maxY - minY + 1 }, (_, row) =>
        Array.from({ length: maxX - minX + 1 }, (_, col) => ({ x: minX + col, y: minY + row }))
      ).flat(),
      markers: positions.map(({ store, x, y }) => ({
        store,
        left: x * TILE_SIZE - minX * TILE_SIZE,
        top: y * TILE_SIZE - minY * TILE_SIZE,
      })),
    }
  }, [located])

  if (!map) return <div className="card-soft" style={{ padding: '1.25rem' }}>Nenhum registro desses meses tem coordenadas para exibir no mapa.</div>

  return (
    <div>
      <div style={{ overflowX: 'auto', borderRadius: 16, border: '1px solid #dce2ea', background: '#e7edf0' }}>
        <div style={{ position: 'relative', width: map.width, height: map.height, minWidth: '100%' }}>
          {map.tiles.map((tile) => (
            <img
              key={`${tile.x}-${tile.y}`}
              src={`https://tile.openstreetmap.org/${MAP_ZOOM}/${tile.x}/${tile.y}.png`}
              alt=""
              loading="lazy"
              style={{ position: 'absolute', left: (tile.x - Math.min(...map.tiles.map((item) => item.x))) * TILE_SIZE, top: (tile.y - Math.min(...map.tiles.map((item) => item.y))) * TILE_SIZE, width: TILE_SIZE, height: TILE_SIZE }}
            />
          ))}
          {map.markers.map(({ store, left, top }) => (
            <a
              key={store.chave}
              href={`#loja-${store.chave}`}
              title={`${store.nome || 'Expresso'} • Chave Loja ${store.chave}${store.municipio ? ` • ${store.municipio}` : ''}`}
              style={{ position: 'absolute', left, top, transform: 'translate(-50%, -50%)', zIndex: 2, width: 18, height: 18, borderRadius: '50%', background: '#c8102e', border: '3px solid #fff', boxShadow: '0 1px 5px #333', display: 'block' }}
            />
          ))}
        </div>
      </div>
      <div style={{ textAlign: 'right', color: '#667085', fontSize: '.75rem', padding: '.35rem .2rem' }}>
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" style={{ color: 'inherit' }}>{OSM_ATTRIBUTION}</a>
      </div>
    </div>
  )
}

export default function CheckinUltimosMesesPage() {
  const [isAdmin, setIsAdmin] = useState(false)
  const [authenticated, setAuthenticated] = useState(false)
  const [records, setRecords] = useState<ReturnType<typeof parseCheckinWorkbook>>([])
  const [busy, setBusy] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [baseMissing, setBaseMissing] = useState(false)

  const loadBase = useCallback(async () => {
    setBusy(true)
    setError('')
    try {
      const bytes = new Uint8Array(await getBytes(ref(storage, CHECKIN_BASE_PATH)))
      setRecords(parseCheckinWorkbook(bytes))
      setBaseMissing(false)
    } catch (cause: any) {
      if (cause?.code === 'storage/object-not-found') {
        setBaseMissing(true)
        setRecords([])
      } else {
        console.error('Falha ao carregar a base de check-in:', cause)
        setError('Não consegui carregar a base de check-ins. Verifique as permissões do Firebase Storage.')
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
    const chave = new URLSearchParams(window.location.search).get('chave')
    if (chave) setSearch(normalizeCheckinKey(chave))
  }, [])

  const summary = useMemo(() => getRecentCheckins(records), [records])
  const matchingVisits = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('pt-BR')
    if (!term) return summary.visits
    return summary.visits.filter((item) => [item.nomeUsuarioMultiplicador, item.nome, item.chave, item.agencia, item.municipio, item.tipoAcao, item.campanha, item.dataVisita, item.dataVisitaOriginal, item.pergunta1, item.resposta1]
      .some((value) => value.toLocaleLowerCase('pt-BR').includes(term)))
  }, [summary.visits, search])
  const months = previousTwoMonths()

  useEffect(() => {
    if (busy || !search) return
    const chave = normalizeCheckinKey(search)
    if (!chave) return
    const timer = window.setTimeout(() => {
      document.getElementById(`loja-${chave}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 100)
    return () => window.clearTimeout(timer)
  }, [busy, search, matchingVisits])

  async function handleUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    setUploading(true)
    setError('')
    try {
      const bytes = new Uint8Array(await file.arrayBuffer())
      const parsed = parseCheckinWorkbook(bytes)
      if (!parsed.length) throw new Error('Não encontrei registros com Chave Loja e data de check-in na primeira aba.')
      await uploadBytes(ref(storage, CHECKIN_BASE_PATH), bytes, {
        contentType: file.type || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      })
      setRecords(parsed)
      setBaseMissing(false)
    } catch (cause: any) {
      console.error('Falha ao enviar a planilha de check-in:', cause)
      setError(cause?.message || 'Não consegui enviar a planilha. Confira o arquivo e as permissões de envio.')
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
        <span className="pill" style={{ display: 'table', marginTop: '.75rem' }}>Check-in</span>
        <h1 className="h1" style={{ marginTop: '.65rem' }}>🗺️ Check-ins dos últimos 2 meses</h1>
        <p className="p-muted" style={{ maxWidth: 850 }}>
          Consulta por <strong>Chave Loja</strong>. A cada mês, a página considera automaticamente os dois meses completos anteriores; em {currentMonthLabel()}, confira os registros de {months[0].label} e {months[1].label} antes de programar novas visitas.
        </p>
      </div>

      <div className="card" style={{ display: 'grid', gap: '.75rem', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
        <div className="card-soft"><strong>{summary.stores.length}</strong><div className="p-muted">Expressos únicos nos últimos 2 meses</div></div>
        <div className="card-soft"><strong>{summary.visits.length}</strong><div className="p-muted">Registros de check-in no período</div></div>
        <div className="card-soft"><strong>{summary.stores.filter((item) => item.latitude !== null && item.longitude !== null).length}</strong><div className="p-muted">Expressos com localização no mapa</div></div>
      </div>

      <div className="card" style={{ display: 'grid', gap: '.8rem', background: '#fff9e8', border: '1px solid #f3d47b' }}>
        <strong>⚠️ Antes de fazer um check-in</strong>
        <span>Pesquise a Chave Loja e confirme se o Expresso já recebeu visita em {months[0].label} ou {months[1].label}. Enquanto estiver no período de bloqueio, não faça um novo check-in.</span>
        {isAdmin && (
          <label style={{ justifySelf: 'start', borderRadius: 10, padding: '.7rem 1rem', color: '#fff', background: '#a40f29', fontWeight: 800, cursor: uploading ? 'wait' : 'pointer' }}>
            {uploading ? 'Enviando planilha…' : baseMissing ? 'Carregar planilha de check-ins' : 'Atualizar base de check-ins'}
            <input type="file" accept=".xlsx,.xls" onChange={handleUpload} disabled={uploading} style={{ display: 'none' }} />
          </label>
        )}
        {isAdmin && <span className="p-muted">Envie a planilha consolidada; os registros antigos podem permanecer nela. A tela seleciona os dois meses anteriores automaticamente.</span>}
      </div>

      {error && <div className="card" role="alert" style={{ color: '#a40f29' }}>{error}</div>}
      {baseMissing && <div className="card">A base ainda não foi carregada. {isAdmin ? 'Use o botão acima para enviar a planilha.' : 'Peça ao administrador para carregar a planilha.'}</div>}

      {!baseMissing && <>
        <div className="card" style={{ display: 'grid', gap: '.8rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <div><h2 style={{ margin: 0 }}>Mapa dos Expressos visitados</h2><span className="p-muted">Cada ponto corresponde a uma Chave Loja com coordenadas na planilha.</span></div>
            <span className="pill">{summary.stores.filter((item) => item.latitude !== null && item.longitude !== null).length} pontos</span>
          </div>
          {busy ? <p>Carregando base…</p> : <BahiaCheckinMap stores={summary.stores} />}
        </div>

        <div className="card" style={{ display: 'grid', gap: '.8rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'end', gap: '.8rem', flexWrap: 'wrap' }}>
            <div><h2 style={{ margin: 0 }}>Detalhes dos check-ins</h2><span className="p-muted">{matchingVisits.length} registros; o mapa e a busca relacionam os dados pela Chave Loja.</span></div>
            <input aria-label="Buscar Expressos por chave, nome, agência ou cidade" placeholder="Buscar por Chave Loja, nome, agência ou cidade" value={search} onChange={(event) => setSearch(event.target.value)} style={{ minWidth: 'min(100%, 310px)', padding: '.7rem .8rem', border: '1px solid #cbd1da', borderRadius: 10 }} />
          </div>
          {busy ? <p>Carregando lista…</p> : matchingVisits.length ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(270px, 1fr))', gap: '.7rem' }}>
              {matchingVisits.map((item, index) => (
                <article id={matchingVisits.findIndex((other) => other.chave === item.chave) === index ? `loja-${item.chave}` : undefined} key={`${item.chave}-${item.dataISO}-${index}`} className="card-soft" style={{ display: 'grid', gap: '.4rem', scrollMarginTop: 20 }}>
                  <div><span className="p-muted">Nome do usuário multiplicador</span><div><b>{item.nomeUsuarioMultiplicador || '—'}</b></div></div>
                  <div><span className="p-muted">Chave Loja</span><div><b>{item.chave}</b></div></div>
                  <div><span className="p-muted">Nome da loja</span><div>{item.nome || '—'}</div></div>
                  <div><span className="p-muted">Agência</span><div>{item.agencia || '—'}</div></div>
                  <div><span className="p-muted">Cidade</span><div>{item.municipio || '—'}</div></div>
                  <div><span className="p-muted">Tipo de ação</span><div>{item.tipoAcao || '—'}</div></div>
                  <div><span className="p-muted">Nome da campanha</span><div>{item.campanha || '—'}</div></div>
                  <div><span className="p-muted">Data da visita</span><div>{item.dataVisita || '—'}</div></div>
                  <div><span className="p-muted">Data da visita original</span><div>{item.dataVisitaOriginal || '—'}</div></div>
                  <div><span className="p-muted">Data da visita realizada</span><div>{formatCheckinDate(item.dataISO)}</div></div>
                  <div><span className="p-muted">Pergunta 1</span><div>{item.pergunta1 || '—'}</div></div>
                  <div><span className="p-muted">Resposta 1</span><div>{item.resposta1 || '—'}</div></div>
                </article>
              ))}
            </div>
          ) : <div className="card-soft">Nenhum Expresso encontrado nesse período ou nessa busca.</div>}
        </div>
      </>}
    </section>
  )
}
