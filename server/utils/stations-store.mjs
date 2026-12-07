import { randomUUID } from 'node:crypto'

export const STATION_IDS = Object.freeze(['1083097216','120384636','120386466','130390384','130417416','130417954','130719827','135523553','252642558','300142720','397627326','403253273','479134387','532540857','58100273','93449406','99292676'])
export const MAX_FRAME_BYTES = 1024 * 1024
const LEASE_MS = 25_000
const INVITE_MS = 10 * 60_000
const fail = (statusCode, message) => { throw Object.assign(new Error(message), { statusCode }) }

export function createStationStore({ now = Date.now, newId = randomUUID } = {}) {
  const sessions = new Map()
  const invites = new Map()
  let version = 0
  function checkId(id) {
    if (!STATION_IDS.includes(id)) fail(404, 'Estación desconocida.')
  }
  function active(id) {
    checkId(id)
    const s = sessions.get(id)
    if (s && now() >= s.expiresAt) { sessions.delete(id); return undefined }
    return s
  }
  function owned(id, owner, sessionId) {
    const s = active(id)
    if (!s || s.owner !== owner || s.sessionId !== sessionId) fail(403, 'Sesión de pantalla no activa.')
    return s
  }
  function sweep() {
    for (const id of STATION_IDS) {
      active(id)
      if (invites.get(id)?.expiresAt <= now()) invites.delete(id)
    }
  }
  return {
    sweep,
    invite(id) {
      checkId(id)
      if (active(id)) fail(409, 'La estación ya está compartiendo.')
      const token = newId()
      invites.set(id, { token, expiresAt: now() + INVITE_MS })
      return { token, expiresAt: now() + INVITE_MS }
    },
    redeem(id, token, name) {
      checkId(id)
      const invite = invites.get(id)
      if (!invite || invite.expiresAt <= now() || invite.token !== token) fail(403, 'Invitación no válida o vencida.')
      const result = this.start(id, id, name)
      invites.delete(id)
      return result
    },
    start(id, owner, name) {
      if (active(id)) fail(409, 'La estación ya está compartiendo.')
      const sessionId = newId()
      sessions.set(id, { owner, sessionId, name: String(name || id).trim().slice(0, 80) || id, expiresAt: now() + LEASE_MS, capturedAt: null, requested: 0, ack: 0, frame: null, version: 0 })
      return { sessionId }
    },
    publish(id, owner, sessionId, frame, ack) {
      const s = owned(id, owner, sessionId)
      if (!Buffer.isBuffer(frame)) fail(400, 'Imagen inválida.')
      if (frame.length > MAX_FRAME_BYTES) fail(413, 'Imagen demasiado grande.')
      if (frame.length < 4 || frame[0] !== 255 || frame[1] !== 216 || frame.at(-2) !== 255 || frame.at(-1) !== 217) fail(400, 'Imagen JPEG inválida.')
      if (!Number.isSafeInteger(ack) || ack < s.ack || ack > s.requested) fail(400, 'Confirmación inválida.')
      const time = now()
      if (s.capturedAt !== null && time - s.capturedAt < 1000) fail(429, 'Capturas demasiado frecuentes.')
      s.frame = Buffer.from(frame)
      s.capturedAt = time; s.expiresAt = time + LEASE_MS; s.ack = ack; s.version = ++version
      return { version: s.version }
    },
    poll(id, owner, sessionId) { return { requested: owned(id, owner, sessionId).requested } },
    stop(id, owner, sessionId) { owned(id, owner, sessionId); sessions.delete(id) },
    request(id) {
      let count = 0
      for (const key of id === undefined ? STATION_IDS : [id]) {
        const s = active(key)
        if (s) { s.requested++; count++ }
      }
      return count
    },
    list() {
      return STATION_IDS.map(id => {
        const s = active(id)
        return { id, name: s?.name || id, online: !!s, capturedAt: s?.capturedAt ?? null, version: s?.version || 0, pending: !!s && s.requested > s.ack }
      })
    },
    image(id) {
      const frame = active(id)?.frame
      if (!frame) fail(404, 'No hay una captura activa.')
      return Buffer.from(frame)
    }
  }
}

export const stations = createStationStore()
const expiryTimer = setInterval(() => stations.sweep(), 5_000)
expiryTimer.unref()
