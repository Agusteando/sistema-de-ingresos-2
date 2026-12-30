import { createHash } from 'node:crypto'
import { buildCfdiReport, cfdiInvoice, cfdiStates, cfdiYear, type CfdiFilters } from '../../../shared/utils/cfdiDashboard'
import { runRawSqlStatement, runWithBridgeAgentId } from '../../utils/db'
import { usesLocalCentralApi } from '../../utils/local-central-api'
import { localFiscalMembership } from '../../utils/local-fiscal-membership'
import { buildCfdiDashboardXlsx } from '../../utils/cfdi-dashboard-xlsx'

const requestFields = new Set(['year', 'month', 'status', 'search', 'export', 'version'])

function parseRequest(body: any) {
  const { year, month = 0, status = '', search = '', export: exporting = false, version } = body ?? {}
  if (!body || Object.keys(body).some(key => !requestFields.has(key))
    || !Number.isInteger(year) || year < 2011 || year > cfdiYear()
    || !Number.isInteger(month) || month < 0 || month > 12
    || typeof status !== 'string' || (status && !Object.hasOwn(cfdiStates, status))
    || typeof search !== 'string' || search.length > 100 || typeof exporting !== 'boolean'
    || (exporting && (typeof version !== 'string' || !/^[a-f0-9]{64}$/.test(version)))) {
    throw createError({ statusCode: 400, message: 'Revisa el periodo y los filtros del reporte.' })
  }
  const filters: CfdiFilters = { month, status: status as CfdiFilters['status'], search }
  return { year, filters, exporting, version }
}

// A local DATETIME is already Mexico City time. Format before crossing the bridge
// to preserve the original issue month, irrespective of the browser's time zone.
const annualSql = (legacy: boolean) => `SELECT DATE_FORMAT(COALESCE(issued_at, fecha), '%Y-%m-%d %H:%i:%s') AS issuedAt,
    DATE_FORMAT(last_synced_at, '%Y-%m-%d %H:%i:%s') AS syncedAt,
    folio, series, folio_number AS folioNumber, uuid, matricula, ciclo AS cycle,
    rfc, razonSocial AS recipient, usoCfdi, payment_form AS paymentForm,
    folios AS paymentRefs, total AS amount, status, cancellation_status AS cancellation
  FROM facturas
  WHERE CAST(LOWER(TRIM(created_by)) AS BINARY) = CAST(? AS BINARY)
    AND ${legacy ? `(plantel = ? OR (plantel = ? AND EXISTS (SELECT 1 FROM base b
      WHERE b.matricula = facturas.matricula AND b.plantel = ?)))` : 'plantel = ?'}
    AND NULLIF(TRIM(provider_invoice_id), '') IS NOT NULL
    AND COALESCE(issued_at, fecha) >= ? AND COALESCE(issued_at, fecha) < ?
  ORDER BY COALESCE(issued_at, fecha) DESC, id DESC`

export default defineEventHandler(async event => {
  setResponseHeader(event, 'Cache-Control', 'private, no-store')
  const { user, dbBridgeAgentId, auroraRequestId: requestId } = event.context
  const email = String(user?.email || '').trim().toLowerCase()
  const plantel = user?.active_plantel
  if (!user?.hasFinancialAccess || !email || !plantel || plantel === 'GLOBAL' || dbBridgeAgentId !== plantel) {
    throw createError({ statusCode: 403, message: 'Elige un plantel con acceso financiero.' })
  }
  if (usesLocalCentralApi()) localFiscalMembership(event)
  const { year, filters, exporting, version } = parseRequest(await readBody(event))
  try {
    // The original receipt parser can shorten PREEM/PREET to PR and ISM to SM.
    // Never infer campus from the prefix alone or consult another bridge.
    const legacy = plantel === 'PREEM' || plantel === 'PREET' ? 'PR' : plantel === 'ISM' ? 'SM' : ''
    const scope = legacy ? [plantel, legacy, plantel] : [plantel]
    const records = await runWithBridgeAgentId(plantel, () =>
      runRawSqlStatement<Record<string, unknown>[]>(annualSql(Boolean(legacy)),
        [email, ...scope, year + '-01-01', (year + 1) + '-01-01']))
    const data = { email, plantel, year, rows: records.map(cfdiInvoice) }
    // Re-read on export. A change of session, new invoice or cancellation must
    // never silently produce a workbook that differs from the visible figures.
    const current = createHash('sha256').update(JSON.stringify(data)).digest('hex')
    if (!exporting) return { ...data, version: current }
    if (version !== current) {
      throw createError({ statusCode: 409, message: 'Los datos cambiaron. Actualiza el panel antes de exportar.' })
    }
    const workbook = buildCfdiDashboardXlsx(buildCfdiReport(data, filters))
    const period = filters.month ? year + '-' + String(filters.month).padStart(2, '0') : year
    setResponseHeader(event, 'Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    setResponseHeader(event, 'Content-Disposition', `attachment; filename="Mis-CFDI-${plantel}-${period}.xlsx"`)
    return workbook
  } catch (error: any) {
    if (error?.statusCode === 409) throw error
    console.error('[Mis CFDI]', { requestId, plantel, year, exporting, code: error?.code || 'CFDI_REPORT_FAILED' })
    throw createError({
      statusCode: 503, message: 'No se pudo preparar el reporte de CFDI.', data: { requestId },
    })
  }
})
