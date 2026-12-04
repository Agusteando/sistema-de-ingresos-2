import { readLocalCentralBody, requireLocalCentralCampus } from '../../../../utils/local-central-api'
import { localCentralMatricula, localCentralStudentPlanteles } from '../../../../utils/local-central-students'
import { readStoredStudentPhoto } from '../../../../utils/student-photo-central'

export default defineEventHandler(async (event) => {
  const campus = await requireLocalCentralCampus(event)
  const { matricula } = await readLocalCentralBody(event)
  return { data: await readStoredStudentPhoto(localCentralMatricula(matricula), localCentralStudentPlanteles(campus)) }
})
