import { readCentralSchoolCycleRows } from '../../../utils/school-cycle'
import { requireLocalCentralCampus } from '../../../utils/local-central-api'

export default defineEventHandler(async (event) => {
  await requireLocalCentralCampus(event)
  return { data: await readCentralSchoolCycleRows() }
})
