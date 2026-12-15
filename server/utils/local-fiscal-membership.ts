import { getDbTransport, runRawSqlStatement } from './db'
import { assertLocalSystemPlantelEligibility } from './local-system-eligibility'

export function localFiscalMembership(event: any) {
  if (!event.context.user?.hasFinancialAccess) throw createError({ statusCode: 403 })
  const { localPlantel } = assertLocalSystemPlantelEligibility(event)
  if (getDbTransport() !== 'direct') throw createError({ statusCode: 503, message: 'Base local no disponible.' })
  return {
    campus: localPlantel,
    containsStudent: async (matricula: string) => {
      const rows = await runRawSqlStatement<Array<{ matricula: string }>>(
        'SELECT matricula FROM base WHERE UPPER(TRIM(matricula)) = ? LIMIT 1', [matricula])
      return rows.length > 0
    }
  }
}
