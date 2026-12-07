import { stations } from '../../utils/stations-store.mjs'
import { requireStationAdmin, assertStationOrigin, stationString } from '../../utils/stations-http'

export default defineEventHandler(async event => {
  await requireStationAdmin(event)
  assertStationOrigin(event)
  const query = getQuery(event)
  const id = stationString(query.id)
  if (query.action === 'invite') return stations.invite(id)
  if (query.action === 'capture') {
    if (query.id !== undefined && !id) throw createError({ statusCode: 400, message: 'Estación no válida.' })
    return { requested: stations.request(id || undefined) }
  }
  throw createError({ statusCode: 400, message: 'Acción no válida.' })
})
