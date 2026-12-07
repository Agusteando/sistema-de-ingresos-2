import { MAX_FRAME_BYTES, stations } from '../../utils/stations-store.mjs'
import { assertStationOrigin, stationBearer, stationNoCache, stationString } from '../../utils/stations-http'

async function readFrame(event: any) {
  if (getHeader(event, 'content-type') !== 'image/jpeg') throw createError({ statusCode: 415, message: 'Se requiere JPEG.' })
  const length = Number(getHeader(event, 'content-length') || 0)
  if (length > MAX_FRAME_BYTES) throw createError({ statusCode: 413, message: 'Imagen demasiado grande.' })
  const chunks: Buffer[] = []
  let total = 0
  for await (const chunk of event.node.req) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    total += bytes.length
    if (total > MAX_FRAME_BYTES) throw createError({ statusCode: 413, message: 'Imagen demasiado grande.' })
    chunks.push(bytes)
  }
  return Buffer.concat(chunks, total)
}

export default defineEventHandler(async event => {
  stationNoCache(event)
  assertStationOrigin(event)
  const query = getQuery(event)
  const id = stationString(query.id)
  const token = stationBearer(event)
  if (query.action === 'start') return stations.redeem(id, token, stationString(query.name))
  if (query.action === 'poll') return stations.poll(id, id, token)
  if (query.action === 'stop') { stations.stop(id, id, token); return { ok: true } }
  if (query.action === 'frame') {
    // Reject invalid or inactive credentials before reading image bytes.
    stations.poll(id, id, token)
    const ack = stationString(query.ack)
    if (!/^\d+$/.test(ack)) throw createError({ statusCode: 400, message: 'Confirmación no válida.' })
    return stations.publish(id, id, token, await readFrame(event), Number(ack))
  }
  throw createError({ statusCode: 400, message: 'Acción no válida.' })
})
