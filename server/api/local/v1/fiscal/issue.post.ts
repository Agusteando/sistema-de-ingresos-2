import { proxyCfdiEvent } from '../../../../utils/cfdi-proxy'
import { readLocalCentralBody, requireLocalCentralCampus } from '../../../../utils/local-central-api'
import { issueAtCentral } from '../../../../utils/local-fiscal-issue.mjs'

export default defineEventHandler(async (event) => {
  const campus = await requireLocalCentralCampus(event)
  const body = await readLocalCentralBody(event)
  const requestId = event.context.auroraRequestId
  const result = await issueAtCentral(body, campus, invoice =>
    proxyCfdiEvent(event, 'saveCompanyAndGenerate', { body: invoice }),
    diagnostic => console.error('[CFDI] Local fiscal gateway failed', { requestId, campus, ...diagnostic }))
  return { data: result }
})
