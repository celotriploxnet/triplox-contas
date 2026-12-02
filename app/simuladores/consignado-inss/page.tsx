import { redirect } from 'next/navigation'
import SimuladorConsignadoINSS from '@/app/dashboard/simulador/consignado-inss/page'
import SimuladoresShell from '../SimuladoresShell'
import { hasSimulatorSession } from '@/lib/simuladores-session'

export const dynamic = 'force-dynamic'
export const metadata = { robots: { index: false, follow: false } }

export default async function ConsignadoINSSExternoPage() {
  if (!await hasSimulatorSession()) redirect('/simuladores')
  return <SimuladoresShell><SimuladorConsignadoINSS /></SimuladoresShell>
}
