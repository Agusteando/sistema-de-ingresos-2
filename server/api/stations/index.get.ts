import { stations } from '../../utils/stations-store.mjs'
import { requireStationAdmin } from '../../utils/stations-http'

export default defineEventHandler(async event => {
  await requireStationAdmin(event)
  return { stations: stations.list() }
})
