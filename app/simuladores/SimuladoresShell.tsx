'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type { ReactNode } from 'react'

export default function SimuladoresShell({ children }: { children: ReactNode }) {
  const router = useRouter()

  async function sair() {
    await fetch('/api/simuladores/logout', { method: 'POST' })
    router.replace('/simuladores')
    router.refresh()
  }

  return (
    <div style={{ minHeight: '100svh', background: '#f5f7fb' }}>
      <header style={{ position: 'sticky', top: 0, zIndex: 30, background: '#fff', borderBottom: '1px solid #e5e7eb', boxShadow: '0 2px 10px rgba(20,28,50,.05)' }}>
        <div style={{ width: 'min(100% - 2rem, 1200px)', minHeight: 68, margin: '0 auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '.75rem' }}>
          <Link href="/simuladores" style={{ textDecoration: 'none', color: '#b5122b', fontWeight: 800, fontSize: '1.1rem' }}>TreinExpresso · Simuladores</Link>
          <button type="button" className="btn-ghost" onClick={() => void sair()}>Sair</button>
        </div>
      </header>
      <div style={{ width: 'min(100% - 1rem, 1200px)', margin: '0 auto', padding: '1rem 0 2rem' }}>{children}</div>
    </div>
  )
}
