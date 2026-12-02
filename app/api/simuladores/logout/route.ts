import { NextResponse } from 'next/server'
import { SIMULADORES_COOKIE, SIMULADORES_COOKIE_PATH } from '@/lib/simuladores-session'

export async function POST() {
  const response = NextResponse.json({ ok: true })
  response.cookies.set(SIMULADORES_COOKIE, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: SIMULADORES_COOKIE_PATH,
    maxAge: 0,
  })
  response.headers.set('Cache-Control', 'no-store')
  return response
}
