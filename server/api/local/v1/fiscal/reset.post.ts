import { resetSavedFiscalCompany } from '../../../../utils/fiscal-company-data'
import { readLocalCentralBody, requireLocalCentralCampus } from '../../../../utils/local-central-api'
import { requireCampusFinancialMatricula } from '../../../../utils/local-central-financial-scope'
import { localCentralMatricula } from '../../../../utils/local-central-students'

export default defineEventHandler(async (event) => {
  const campus = await requireLocalCentralCampus(event)
  const input = await readLocalCentralBody(event)
  if (input.confirmed !== true) throw createError({ statusCode: 400, message: 'Confirmación requerida.' })
  const matricula = localCentralMatricula(input.matricula)
  await requireCampusFinancialMatricula(campus, matricula)
  await resetSavedFiscalCompany(matricula)
  return { data: true }
})
