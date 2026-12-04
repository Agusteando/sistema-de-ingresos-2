import { fiscalProfileForMatricula, getCfdiCompanyData } from '../../../../utils/fiscal-company-data'
import { readLocalCentralBody, requireLocalCentralCampus } from '../../../../utils/local-central-api'
import { requireCampusFinancialMatricula } from '../../../../utils/local-central-financial-scope'
import { localCentralMatricula } from '../../../../utils/local-central-students'

export default defineEventHandler(async (event) => {
  const campus = await requireLocalCentralCampus(event)
  const input = await readLocalCentralBody(event)
  const matricula = localCentralMatricula(input.matricula)
  await requireCampusFinancialMatricula(campus, matricula)
  const data = input.identityOnly === true ? await fiscalProfileForMatricula(matricula) : (await getCfdiCompanyData(matricula)).data
  return { data }
})
