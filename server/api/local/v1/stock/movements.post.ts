import { readCentralStockMovements } from '../../../../utils/conceptos-stock'
import { readLocalCentralBody, requireLocalCentralCampus } from '../../../../utils/local-central-api'
import { localCentralStudentPlanteles } from '../../../../utils/local-central-students'

export default defineEventHandler(async (event) => {
  const campus = await requireLocalCentralCampus(event)
  const { plantel: requested, conceptoId = 0, limit = 80 } = await readLocalCentralBody(event)
  const plantel = typeof requested === 'string' && requested.trim() ? requested.trim().toUpperCase() : campus
  if (!localCentralStudentPlanteles(campus).includes(plantel)) {
    throw createError({ statusCode: 403, message: 'Plantel no autorizado.' })
  }
  if (typeof conceptoId !== 'number' || !Number.isSafeInteger(conceptoId) || conceptoId < 0 ||
      typeof limit !== 'number' || !Number.isSafeInteger(limit) || limit < 1 || limit > 300) {
    throw createError({ statusCode: 400, message: 'Filtros de movimientos inválidos.' })
  }
  return { data: await readCentralStockMovements({ plantel, conceptoId, limit }) }
})
