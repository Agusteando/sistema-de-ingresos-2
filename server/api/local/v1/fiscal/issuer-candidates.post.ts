import { findFiscalIssuerCandidates, normalizeTaxId } from '../../../../utils/fiscal-company-data'
import { readLocalCentralBody, requireLocalCentralCampus } from '../../../../utils/local-central-api'
import { findCampusFinancialMatriculas } from '../../../../utils/local-central-financial-scope'

export default defineEventHandler(async (event) => {
  const campus = await requireLocalCentralCampus(event)
  const input = await readLocalCentralBody(event)
  const taxId = typeof input.taxId === 'string' ? normalizeTaxId(input.taxId) : ''
  if (!taxId || taxId.length > 32) throw createError({ statusCode: 400, message: 'RFC no válido.' })
  return { data: await findFiscalIssuerCandidates(taxId, matriculas => findCampusFinancialMatriculas(campus, matriculas)) }
})
