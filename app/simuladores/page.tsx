import Link from 'next/link'
import LoginForm from './LoginForm'
import SimuladoresShell from './SimuladoresShell'
import { hasSimulatorSession } from '@/lib/simuladores-session'

export const dynamic = 'force-dynamic'
export const metadata = { robots: { index: false, follow: false } }

export default async function SimuladoresPage() {
  if (!await hasSimulatorSession()) return <LoginForm />

  return (
    <SimuladoresShell>
      <section style={{ display: 'grid', gap: '1rem', padding: 'clamp(.5rem, 2vw, 1rem)' }}>
        <div>
          <span className="pill">Área de treinamento</span>
          <h1 className="h1" style={{ margin: '.6rem 0 .3rem' }}>Escolha um simulador</h1>
          <p className="p-muted" style={{ margin: 0 }}>Acesso externo separado do restante do portal.</p>
        </div>
        <div role="note" className="card-soft" style={{ display: 'flex', alignItems: 'flex-start', gap: '.75rem', padding: '1rem 1.15rem', border: '1px solid rgba(52,37,155,.18)', background: 'rgba(52,37,155,.05)' }}>
          <span aria-hidden="true" style={{ fontSize: '1.2rem' }}>ℹ️</span>
          <p style={{ margin: 0, color: '#35334a', lineHeight: 1.55 }}>
            <strong>Versão exclusiva para uso em treinamento.</strong> As telas são demonstrativas e podem ser alteradas conforme as atualizações do sistema original.
          </p>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))', gap: '1rem' }}>
          <Link href="/simuladores/abertura-conta" className="card" style={{ display: 'grid', gap: '.55rem', padding: '1.5rem', textDecoration: 'none', color: 'inherit', borderTop: '4px solid #e30613' }}>
            <span aria-hidden="true" style={{ fontSize: '2rem' }}>🏦</span>
            <strong style={{ fontSize: '1.2rem' }}>Abertura de conta</strong>
            <span className="p-muted" style={{ margin: 0 }}>Percorra as etapas de demonstração da abertura de conta.</span>
            <span style={{ color: '#b5122b', fontWeight: 700 }}>Abrir simulador</span>
          </Link>
          <Link href="/simuladores/consignado-inss" className="card" style={{ display: 'grid', gap: '.55rem', padding: '1.5rem', textDecoration: 'none', color: 'inherit', borderTop: '4px solid #34259b' }}>
            <span aria-hidden="true" style={{ fontSize: '2rem' }}>📄</span>
            <strong style={{ fontSize: '1.2rem' }}>Consignado INSS</strong>
            <span className="p-muted" style={{ margin: 0 }}>Veja as etapas de orientação, simulação e confirmação.</span>
            <span style={{ color: '#34259b', fontWeight: 700 }}>Abrir simulador</span>
          </Link>
        </div>
        <footer style={{ padding: '1.25rem .25rem .5rem', textAlign: 'center', color: '#667085', fontSize: '.85rem' }}>
          Sistema desenvolvido por Marcelo Sant&apos;Anna
        </footer>
      </section>
    </SimuladoresShell>
  )
}
