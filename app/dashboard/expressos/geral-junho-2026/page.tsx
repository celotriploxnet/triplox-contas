import { permanentRedirect } from 'next/navigation'

export default function GeralAntigoRedirect() {
  permanentRedirect('/dashboard/expressos/geralatual')
}
