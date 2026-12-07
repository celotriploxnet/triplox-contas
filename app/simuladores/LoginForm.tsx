'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'

export default function LoginForm() {
  const router = useRouter()
  const [login, setLogin] = useState('simulador')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function entrar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setLoading(true)
    try {
      const response = await fetch('/api/simuladores/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ login, password }),
        cache: 'no-store',
      })
      const result = await response.json() as { error?: string }
      if (!response.ok) throw new Error(result.error || 'Não consegui entrar na área de simuladores.')
      router.replace('/simuladores')
      router.refresh()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não consegui entrar. Tente novamente.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main style={{ minHeight: '100svh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '1.25rem', background: 'radial-gradient(circle at top right, #fee2e2, transparent 38%), #f5f7fb' }}>
      <section className="card" style={{ width: 'min(100%, 440px)', padding: 'clamp(1.35rem, 5vw, 2.25rem)', display: 'grid', gap: '1.1rem', borderRadius: 24, boxShadow: '0 24px 70px rgba(20, 28, 50, .12)' }}>
        <div style={{ display: 'grid', gap: '.4rem' }}>
          <span className="pill" style={{ justifySelf: 'start' }}>Área externa · Acesso restrito</span>
          <h1 className="h1" style={{ margin: 0 }}>Simuladores TreinExpresso</h1>
          <p className="p-muted" style={{ margin: 0 }}>Entre para acessar os simuladores de abertura de conta e consignado INSS.</p>
        </div>
        <form onSubmit={entrar} style={{ display: 'grid', gap: '.9rem' }}>
          <label style={{ display: 'grid', gap: '.35rem', fontWeight: 600 }}>
            Login
            <input className="input" autoComplete="username" value={login} onChange={(event) => setLogin(event.target.value)} required />
          </label>
          <label style={{ display: 'grid', gap: '.35rem', fontWeight: 600 }}>
            Senha
            <input className="input" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
          </label>
          {error && <p role="alert" style={{ margin: 0, color: '#b42318', fontWeight: 600 }}>{error}</p>}
          <button className="btn-primary" type="submit" disabled={loading} style={{ minHeight: 48, opacity: loading ? .7 : 1 }}>
            {loading ? 'Entrando…' : 'Entrar nos simuladores'}
          </button>
        </form>
        <p className="p-muted" style={{ margin: 0, fontSize: '.85rem' }}>Esta área dá acesso apenas aos materiais de simulação.</p>
      </section>
      <footer style={{ width: '100%', marginTop: 'auto', paddingTop: '1.5rem', textAlign: 'center', color: '#667085', fontSize: '.85rem' }}>
        Sistema desenvolvido por Marcelo Sant&apos;Anna
      </footer>
    </main>
  )
}
