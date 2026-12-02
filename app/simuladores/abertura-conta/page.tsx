import { redirect } from 'next/navigation'
import SimuladorAberturaConta from '@/app/dashboard/simulador/abertura-conta/page'
import SimuladoresShell from '../SimuladoresShell'
import { hasSimulatorSession } from '@/lib/simuladores-session'

export const dynamic = 'force-dynamic'
export const metadata = { robots: { index: false, follow: false } }

export default async function AberturaContaExternaPage() {
  if (!await hasSimulatorSession()) redirect('/simuladores')
  return <SimuladoresShell><SimuladorAberturaConta /></SimuladoresShell>
}
