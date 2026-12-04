import { fetchCentralMatriculaOverlays } from '../../../../utils/central-matricula-overlay'
import { readLocalCentralBody, requireLocalCentralCampus } from '../../../../utils/local-central-api'
import { localCentralMatricula, localCentralStudentPlanteles } from '../../../../utils/local-central-students'

export default defineEventHandler(async (event) => {
  const campus = await requireLocalCentralCampus(event)
  const { matriculas } = await readLocalCentralBody(event)
  if (!Array.isArray(matriculas) || matriculas.length > 500) {
    throw createError({ statusCode: 400, message: 'El lote de matrículas no es válido.' })
  }
  const overlays = await fetchCentralMatriculaOverlays(matriculas.map(localCentralMatricula), localCentralStudentPlanteles(campus))
  return { data: Array.from(overlays.values()) }
})
