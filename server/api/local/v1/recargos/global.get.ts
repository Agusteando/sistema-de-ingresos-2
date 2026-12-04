import { readCentralGlobalRecargoPolicy } from '../../../../utils/recargo-config'
import { requireLocalCentralCampus } from '../../../../utils/local-central-api'

export default defineEventHandler(async (event) => {
  await requireLocalCentralCampus(event)
  return { data: await readCentralGlobalRecargoPolicy() }
})
