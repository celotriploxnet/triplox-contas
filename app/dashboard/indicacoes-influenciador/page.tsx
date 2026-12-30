'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { onAuthStateChanged, type User } from 'firebase/auth'
import { collection, getDocs, orderBy, query, type Timestamp } from 'firebase/firestore'
import * as XLSX from 'xlsx'
import { auth, db } from '@/lib/firebase'

const ADMIN_EMAIL = 'marcelo@treinexpresso.com.br'
type Indicacao = {
  id: string
  chaveLoja: string
  razaoSocial: string
  instagram: string
  telefone: string
  email: string
  possuiCnae: string
  criadoEm?: Timestamp | Date | null
}

function formatDate(value?: Indicacao['criadoEm']) {
  if (!value) return ''
  const date = value instanceof Date ? value : value.toDate()
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Bahia' }).format(date)
}

export default function IndicacoesInfluenciadorAdminPage() {
  const router = useRouter()
  const [user, setUser] = useState<User | null>(null)
  const [items, setItems] = useState<Indicacao[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => onAuthStateChanged(auth, (current) => {
    setUser(current)
    if (!current) router.replace('/login')
  }), [router])

  useEffect(() => {
    if (!user) return
    if (user.email?.trim().toLowerCase() !== ADMIN_EMAIL) {
      setError('Esta área é restrita ao administrador.')
      setLoading(false)
      return
    }
    let active = true
    getDocs(query(collection(db, 'indicacoes_modo_influenciador'), orderBy('criadoEm', 'desc')))
      .then((snapshot) => {
        if (active) setItems(snapshot.docs.map((doc) => ({ id: doc.id, ...(doc.data() as Omit<Indicacao, 'id'>) })))
      })
      .catch((cause) => {
        console.error('Falha ao carregar indicações:', cause)
        if (active) setError('Não foi possível carregar as indicações. Confira as regras do Firestore.')
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [user])

  const rows = useMemo(() => items.map((item) => ({
    'Chave Loja': item.chaveLoja,
    'Razão Social': item.razaoSocial,
    'Instagram @': item.instagram,
    Telefone: item.telefone,
    'E-mail': item.email,
    'Cliente possui CNAE 6619-3/02?': item.possuiCnae,
    'Enviado em': formatDate(item.criadoEm),
  })), [items])

  function exportExcel() {
    const sheet = XLSX.utils.json_to_sheet(rows)
    sheet['!cols'] = [{ wch: 16 }, { wch: 36 }, { wch: 24 }, { wch: 20 }, { wch: 34 }, { wch: 30 }, { wch: 20 }]
    const book = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(book, sheet, 'Indicações')
    XLSX.writeFile(book, 'indicacoes-modo-influenciador.xlsx')
  }

  if (loading) return <main className="page-modern"><section className="card">Carregando indicações…</section></main>

  return (
    <main className="page-modern" style={{ paddingBottom: 40 }}>
      <section className="hero-modern" style={{ padding: 'clamp(24px,4vw,42px)', marginBottom: 20 }}>
        <span style={{ fontSize: 13, fontWeight: 800, letterSpacing: '.08em', textTransform: 'uppercase' }}>Campanha até 30/12/2026</span>
        <h1 style={{ margin: '8px 0' }}>Indicações — Modo Influenciador Digital</h1>
        <p style={{ margin: 0 }}>Acessos recebidos: <strong>{items.length}</strong></p>
      </section>

      <section className="card" style={{ padding: 'clamp(16px,3vw,28px)' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
          <h2 style={{ margin: 0 }}>Indicações recebidas</h2>
          <button className="btn-primary" type="button" onClick={exportExcel} disabled={!items.length}>Baixar planilha Excel</button>
        </div>
        {error && <p role="alert" style={{ color: '#a20e3b' }}>{error}</p>}
        {!error && !items.length && <p style={{ color: '#596273' }}>Ainda não há indicações enviadas.</p>}
        {!!items.length && <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 860 }}>
            <thead><tr>{['Chave Loja', 'Razão Social', 'Instagram @', 'Telefone', 'E-mail', 'CNAE', 'Enviado em'].map((label) => <th key={label} style={{ textAlign: 'left', padding: '11px 10px', borderBottom: '2px solid #e7e9ef', whiteSpace: 'nowrap' }}>{label}</th>)}</tr></thead>
            <tbody>{items.map((item) => <tr key={item.id}>
              {[item.chaveLoja, item.razaoSocial, item.instagram, item.telefone, item.email, item.possuiCnae, formatDate(item.criadoEm)].map((value, index) => <td key={index} style={{ padding: '12px 10px', borderBottom: '1px solid #eceef3', verticalAlign: 'top' }}>{value || '—'}</td>)}
            </tr>)}</tbody>
          </table>
        </div>}
      </section>
    </main>
  )
}
