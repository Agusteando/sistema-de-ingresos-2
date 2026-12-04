import { fetchCentralMatriculaOverlay } from '../../../../utils/central-matricula-overlay'
import { readLocalCentralBody, requireLocalCentralCampus } from '../../../../utils/local-central-api'
import { localCentralMatricula, localCentralStudentPlanteles } from '../../../../utils/local-central-students'

export default defineEventHandler(async (event) => {
  const campus = await requireLocalCentralCampus(event)
  const { matricula } = await readLocalCentralBody(event)
  return { data: await fetchCentralMatriculaOverlay(localCentralMatricula(matricula), localCentralStudentPlanteles(campus)) }
})
