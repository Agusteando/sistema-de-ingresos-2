import { getDbTransport, runRawSqlStatement, runWithBridgeAgentId } from '../../../../utils/db'
import { readLocalCentralBody, requireLocalCentralCampus } from '../../../../utils/local-central-api'
import { localCentralMatricula, localCentralStudentPlanteles } from '../../../../utils/local-central-students'
import { reconcileExistingCentralRestore } from '../../../../utils/student-restore-reconciliation'
import { plantelCandidatesForProjectedScope } from '../../../../../shared/utils/grado'

export default defineEventHandler(async (event) => {
  const campus = await requireLocalCentralCampus(event)
  if (getDbTransport() !== 'bridge') throw createError({ statusCode: 503, message: 'Bridge de plantel no disponible.' })
  const input = await readLocalCentralBody(event)
  const matricula = localCentralMatricula(input.matricula)
  const plantel = typeof input.plantel === 'string' ? input.plantel.trim().toUpperCase() : ''
  const requestedAt = typeof input.requestedAt === 'string' ? input.requestedAt : ''
  const centralOnly = input.centralOnly === true
  const reportedActor = typeof input.reportedActor === 'string' ? input.reportedActor.trim().slice(0, 255) : ''
  const requestId = typeof input.requestId === 'string' ? input.requestId.trim().slice(0, 120) : ''
  const timestamp = Date.parse(requestedAt)
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(requestedAt) || !Number.isFinite(timestamp) ||
      timestamp > Date.now() + 60_000) {
    throw createError({ statusCode: 400, message: 'Fecha de restauración inválida.' })
  }

  const machinePlanteles = localCentralStudentPlanteles(campus)
  const eligibleIntents = new Set(centralOnly ? machinePlanteles : machinePlanteles.flatMap(code => plantelCandidatesForProjectedScope(code)))
  if (!eligibleIntents.has(plantel)) throw createError({ statusCode: 403, message: 'Plantel no autorizado.' })

  // Authorize projected/legacy plantel codes only with a matching financial
  // record in the authenticated machine's own Bridge database.
  const sql = 'SELECT estatus, plantel FROM base WHERE UPPER(TRIM(matricula)) = ? LIMIT 2'
  const rows = await runWithBridgeAgentId(campus, () =>
    runRawSqlStatement<Array<{ estatus: string; plantel: string }>>(sql, [matricula]))
  const local = rows[0]
  const verified = centralOnly ? rows.length === 0 : rows.length === 1 &&
    String(local?.estatus || '').trim().toLowerCase() === 'activo' && String(local?.plantel || '').trim().toUpperCase() === plantel
  if (!verified) {
    return { data: 'local-status-conflict' }
  }
  return { data: await reconcileExistingCentralRestore({ matricula, plantel, requestedAt }, machinePlanteles,
    { machineCampus: campus, reportedActor, requestId, centralOnly }) }
})
