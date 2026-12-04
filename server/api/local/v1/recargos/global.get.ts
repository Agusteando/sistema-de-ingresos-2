import { readCentralGlobalRecargoPolicy } from '../../../../utils/recargo-config'
import { requireLocalCentralCampus } from '../../../../utils/local-central-api'

export default defineEventHandler(async (event) => {
  requireLocalCentralCampus(event)
  return { data: await readCentralGlobalRecargoPolicy() }
})
