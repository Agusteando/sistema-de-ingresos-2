import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { createHash } from 'node:crypto'

const grantPattern = /^br1_[A-Za-z0-9_-]{43}$/
const validCampus = value => typeof value === 'string' && /^[A-Z0-9_-]{1,40}$/.test(value) && value !== 'GLOBAL'
export const readMachineGrant = async (campus, root = process.env.LOCAL_SYSTEM_ROOT || (process.platform === 'win32' ? 'C:\\Server\\sistema-rapido' : '/var/lib/aurora-local')) => {
  if (!validCampus(campus)) return ''
  try {
    const raw = await readFile(path.join(root, 'state', 'aurora-machine-grant.json'), 'utf8')
    if (raw.length > 512) return ''
    const record = JSON.parse(raw)
    return record.campus === campus && grantPattern.test(record.token || '') ? record.token : ''
  } catch { return '' }
}

// Reuse the existing authenticated relay; never forward the bearer or log it.
export const verifyBridgeMachineGrant = async ({ campus, authorization, relayUrl, clientToken, fetchRequest = fetch }) => {
  if (!validCampus(campus) || !clientToken) return null
  const token = /^Bearer (br1_[A-Za-z0-9_-]{43})$/i.exec(authorization || '')?.[1]
  if (!token) return null
  try {
    const url = new URL(String(relayUrl || '').replace(/\/+$/, '') + '/internal/aurora-machine/verify')
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null
    const response = await fetchRequest(url, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(1500),
      headers: { Authorization: 'Bearer ' + clientToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({ campus, digest: createHash('sha256').update(token).digest('hex') })
    })
    if (response.status >= 500 || response.status === 404) throw Object.assign(new Error('Bridge unavailable'), { statusCode: 503 })
    if (!response.ok) return null
    const result = await response.json()
    return result.ok === true && result.campus === campus ? campus : null
  } catch { throw Object.assign(new Error('Aurora Central no está disponible.'), { statusCode: 503 }) }
}
