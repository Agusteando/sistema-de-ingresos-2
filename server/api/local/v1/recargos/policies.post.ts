import { readCentralRecargoPolicies } from '../../../../utils/recargo-config'
import { readLocalCentralBody, requireLocalCentralCampus } from '../../../../utils/local-central-api'

export default defineEventHandler(async (event) => {
  await requireLocalCentralCampus(event)
  const { ids } = await readLocalCentralBody(event)
  if (!Array.isArray(ids) || ids.length > 5000 || ids.some(id => !Number.isSafeInteger(id) || id <= 0)) {
    throw createError({ statusCode: 400, message: 'Conceptos inválidos.' })
  }
  const policies = await readCentralRecargoPolicies(ids)
  return { data: Array.from(policies.values()) }
})
