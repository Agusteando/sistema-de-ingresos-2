import { persistCompanyData } from '../../../../utils/fiscal-company-data'
import { readLocalCentralBody, requireLocalCentralCampus } from '../../../../utils/local-central-api'
import { requireCampusFinancialMatricula } from '../../../../utils/local-central-financial-scope'
import { localCentralMatricula } from '../../../../utils/local-central-students'

export default defineEventHandler(async (event) => {
  const campus = await requireLocalCentralCampus(event)
  const { matricula: requested, companyData, facturaCon } = await readLocalCentralBody(event)
  const matricula = localCentralMatricula(requested)
  if (!companyData || typeof companyData !== 'object' || Array.isArray(companyData) ||
      typeof facturaCon !== 'string' || !['IEDIS', 'IECS', 'SILVIA'].includes(facturaCon)) {
    throw createError({ statusCode: 400, message: 'Perfil fiscal no válido.' })
  }
  await requireCampusFinancialMatricula(campus, matricula)
  await persistCompanyData({ companyData }, matricula, facturaCon)
  return { data: true }
})
