import { readCentralConceptosForCycle } from '../../../../utils/conceptos-search'
import { readLocalCentralBody, requireLocalCentralCampus } from '../../../../utils/local-central-api'

export default defineEventHandler(async (event) => {
  await requireLocalCentralCampus(event)
  const { ciclo, search } = await readLocalCentralBody(event)
  if (typeof ciclo !== 'string' || ciclo.length > 64 || typeof search !== 'string' || search.length > 255) {
    throw createError({ statusCode: 400, message: 'Ciclo o búsqueda inválidos.' })
  }
  return { data: await readCentralConceptosForCycle(ciclo, search) }
})
