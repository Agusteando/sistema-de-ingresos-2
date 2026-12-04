import { readCentralStockSnapshots } from '../../../../utils/conceptos-stock'
import { readLocalCentralBody, requireLocalCentralCampus } from '../../../../utils/local-central-api'
import { localCentralStudentPlanteles } from '../../../../utils/local-central-students'

export default defineEventHandler(async (event) => {
  const campus = await requireLocalCentralCampus(event)
  const { plantel: requested, ids } = await readLocalCentralBody(event)
  const plantel = typeof requested === 'string' && requested.trim() ? requested.trim().toUpperCase() : campus
  if (!localCentralStudentPlanteles(campus).includes(plantel)) {
    throw createError({ statusCode: 403, message: 'Plantel no autorizado.' })
  }
  if (!Array.isArray(ids) || ids.length > 5000 || ids.some(id => !Number.isSafeInteger(id) || id <= 0)) {
    throw createError({ statusCode: 400, message: 'Conceptos inválidos.' })
  }
  return { data: await readCentralStockSnapshots({ plantel, conceptoIds: ids }) }
})
