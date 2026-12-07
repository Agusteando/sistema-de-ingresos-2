import { getTrustedAuthUser } from './auth-session'

export function stationNoCache(event: any) {
  setHeader(event, 'Cache-Control', 'private, no-store, max-age=0')
  setHeader(event, 'Vary', 'Cookie')
  setHeader(event, 'Referrer-Policy', 'no-referrer')
  setHeader(event, 'X-Content-Type-Options', 'nosniff')
}

export async function requireStationAdmin(event: any) {
  stationNoCache(event)
  const user = await getTrustedAuthUser(event)
  if (!user.isSuperAdmin) throw createError({ statusCode: 403, message: 'Solo superadministración.' })
}

export function assertStationOrigin(event: any) {
  const origin = getHeader(event, 'origin')
  const expected = getRequestURL(event, { xForwardedHost: true, xForwardedProto: true }).origin
  const site = getHeader(event, 'sec-fetch-site')
  if ((site && site !== 'same-origin') || (origin !== expected && !(origin === 'null' && site === 'same-origin'))) {
    throw createError({ statusCode: 403, message: 'Origen no autorizado.' })
  }
}

export function stationString(value: unknown) {
  return typeof value === 'string' ? value : ''
}

export function stationBearer(event: any) {
  const token = /^Bearer ([a-f0-9-]{36})$/i.exec(getHeader(event, 'authorization') || '')?.[1]
  if (!token) throw createError({ statusCode: 401, message: 'Credencial de estación requerida.' })
  return token
}
