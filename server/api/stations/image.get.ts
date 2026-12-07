import { stations } from '../../utils/stations-store.mjs'
import { requireStationAdmin, stationString } from '../../utils/stations-http'

export default defineEventHandler(async event => {
  await requireStationAdmin(event)
  const frame = stations.image(stationString(getQuery(event).id))
  setHeader(event, 'Content-Type', 'image/jpeg')
  return frame
})
