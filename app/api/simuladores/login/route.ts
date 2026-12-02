import { NextResponse } from 'next/server'
import {
  createSimulatorSession,
  SIMULADORES_COOKIE,
  SIMULADORES_COOKIE_PATH,
  SIMULADORES_SESSION_SECONDS,
  simulatorCredentialsConfigured,
  simulatorCredentialsMatch,
} from '@/lib/simuladores-session'

export const runtime = 'nodejs'

export async function POST(request: Request) {
  if (!simulatorCredentialsConfigured()) {
    return NextResponse.json({ error: 'A área de simuladores ainda não foi configurada.' }, { status: 503 })
  }

  let body: { login?: unknown; password?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Informe o usuário e a senha.' }, { status: 400 })
  }

  if (!simulatorCredentialsMatch(body.login, body.password)) {
    return NextResponse.json({ error: 'Usuário ou senha incorretos.' }, { status: 401 })
  }

  const response = NextResponse.json({ ok: true })
  response.cookies.set(SIMULADORES_COOKIE, createSimulatorSession(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: SIMULADORES_COOKIE_PATH,
    maxAge: SIMULADORES_SESSION_SECONDS,
  })
  response.headers.set('Cache-Control', 'no-store')
  return response
}
