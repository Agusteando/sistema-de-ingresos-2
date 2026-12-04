import { readCentralFinancialConcepts } from '../../../../utils/financial-concept'
import { readLocalCentralBody, requireLocalCentralCampus } from '../../../../utils/local-central-api'

export default defineEventHandler(async (event) => {
  await requireLocalCentralCampus(event)
  const { ciclo, ids } = await readLocalCentralBody(event)
  if (typeof ciclo !== 'string' || ciclo.length > 64 || !Array.isArray(ids) ||
      ids.length > 500 || ids.some(id => !Number.isSafeInteger(id) || id <= 0)) {
    throw createError({ statusCode: 400, message: 'Conceptos o ciclo inválidos.' })
  }
  const concepts = await readCentralFinancialConcepts(ids, ciclo)
  return { data: Array.from(concepts.values()) }
})
