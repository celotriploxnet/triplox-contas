import { createHmac, timingSafeEqual } from 'node:crypto'
import { cookies } from 'next/headers'

export const SIMULADORES_COOKIE = 'treinexpresso_simuladores'
export const SIMULADORES_COOKIE_PATH = '/simuladores'
export const SIMULADORES_SESSION_SECONDS = 8 * 60 * 60

function sessionSecret() {
  return process.env.SIMULADORES_SESSION_SECRET || ''
}

export function simulatorCredentialsConfigured() {
  return Boolean(process.env.SIMULADORES_PASSWORD && sessionSecret())
}

export function simulatorCredentialsMatch(login: unknown, password: unknown) {
  const submittedLogin = typeof login === 'string' ? login.trim() : ''
  const submittedPassword = typeof password === 'string' ? password : ''
  const expectedPassword = process.env.SIMULADORES_PASSWORD || ''
  if (!expectedPassword || !sessionSecret()) return false

  const suppliedDigest = createHmac('sha256', sessionSecret()).update(submittedPassword).digest()
  const expectedDigest = createHmac('sha256', sessionSecret()).update(expectedPassword).digest()
  const passwordMatches = timingSafeEqual(suppliedDigest, expectedDigest) && submittedPassword === expectedPassword
  return submittedLogin === 'simulador' && passwordMatches
}

export function createSimulatorSession() {
  const expiresAt = Date.now() + SIMULADORES_SESSION_SECONDS * 1000
  const payload = String(expiresAt)
  const signature = createHmac('sha256', sessionSecret()).update(payload).digest('base64url')
  return `${payload}.${signature}`
}

export function verifySimulatorSession(value: string | undefined) {
  if (!value || !sessionSecret()) return false
  const separator = value.indexOf('.')
  if (separator < 1) return false
  const payload = value.slice(0, separator)
  const signature = value.slice(separator + 1)
  const expiresAt = Number(payload)
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= Date.now()) return false

  const expected = createHmac('sha256', sessionSecret()).update(payload).digest('base64url')
  const actualBytes = Buffer.from(signature)
  const expectedBytes = Buffer.from(expected)
  return actualBytes.length === expectedBytes.length && timingSafeEqual(actualBytes, expectedBytes)
}

export async function hasSimulatorSession() {
  const cookieStore = await cookies()
  return verifySimulatorSession(cookieStore.get(SIMULADORES_COOKIE)?.value)
}
