import { runWithBridgeAgentId, query } from '../../utils/db'
import { automaticSchoolCycleKey, normalizeCicloKey } from '../../../shared/utils/ciclo'
import { isInProjectedPlantelScopeForCiclo, plantelCandidatesForProjectedScope } from '../../../shared/utils/grado'

export default defineEventHandler(async (event) => runWithBridgeAgentId(event.context.dbBridgeAgentId, async () => {
  const { ciclo = automaticSchoolCycleKey() } = getQuery(event)
  const cicloKey = normalizeCicloKey(ciclo)
  const user = event.context.user
  let ingresosWhere = "r.ciclo = ? AND r.estatus = 'Vigente' AND COALESCE(r.depurado, 0) = 0 AND MONTH(r.fecha) = MONTH(CURRENT_DATE())"
  const paramArr: any[] = [cicloKey]

  const isScopedToActivePlantel = user.active_plantel !== 'GLOBAL'

  if (isScopedToActivePlantel) {
    const plantelCandidates = plantelCandidatesForProjectedScope(user.active_plantel)
    const placeholders = plantelCandidates.map(() => '?').join(',')
    ingresosWhere += ` AND COALESCE(A.plantel, r.plantel) IN (${placeholders})`
    paramArr.push(...plantelCandidates)
  }

  const ingresosRows = await query<any[]>(`
    SELECT r.monto, A.grado as gradoBase, A.ciclo as cicloBase, A.nivel as nivelBase, COALESCE(A.plantel, r.plantel) as plantel
    FROM referenciasdepago r
    LEFT JOIN base A ON A.matricula = r.matricula
    WHERE ${ingresosWhere}
  `, paramArr)
  const ingresosMes = ingresosRows
    .filter(row => isInProjectedPlantelScopeForCiclo(row.gradoBase, row.plantel, row.cicloBase, cicloKey, row.nivelBase, isScopedToActivePlantel ? user.active_plantel : 'GLOBAL'))
    .reduce((sum, row) => sum + Number(row.monto || 0), 0)

  // Enrollment KPIs are derived from the loaded student roster in the UI.
  return { ingresosMes }
}))
