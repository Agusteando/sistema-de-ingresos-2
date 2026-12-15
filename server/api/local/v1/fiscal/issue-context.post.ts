import { listCfdiInvoices } from '../../../../utils/cfdi-proxy'
import { getCfdiCompanyData } from '../../../../utils/fiscal-company-data'
import { readLocalCentralBody, requireLocalCentralCampus } from '../../../../utils/local-central-api'
import { fiscalContextAtCentral } from '../../../../utils/local-fiscal-issue.mjs'

export default defineEventHandler(async (event) => {
  const campus = await requireLocalCentralCampus(event)
  const body = await readLocalCentralBody(event)
  return { data: await fiscalContextAtCentral(body, campus, getCfdiCompanyData,
    taxId => listCfdiInvoices({ tax_id: taxId, page: 1, limit: 100, sort_by: 'created_at', sort_dir: 'desc' },
      undefined, { skipCampusEnrichment: true })) }
})
