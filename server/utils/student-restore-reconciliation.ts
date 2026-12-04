import { controlEscolarCentralQuery, getCentralTableColumns, withControlEscolarCentralConnection } from './control-escolar-central'
import { reconcileStudentRestore, type StudentRestoreIntent } from './local-central-restore'
import { plantelCandidatesForProjectedScope } from '../../shared/utils/grado'

type RestoreAudit = { machineCampus: string; reportedActor: string; requestId: string; centralOnly: boolean }

export async function reconcileExistingCentralRestore(intent: StudentRestoreIntent, machinePlanteles?: string[], audit?: RestoreAudit) {
  const projectedPlanteles = plantelCandidatesForProjectedScope(intent.plantel)
  const allowedPlanteles = audit?.centralOnly ? (machinePlanteles || []) : [...new Set([...projectedPlanteles, ...(machinePlanteles || [])])]
  const { matricula } = intent
  const columns = await getCentralTableColumns('matricula')
  const hasPlantel = columns.has('plantel')
  const details = ['motivo_baja', 'categoria_baja', 'seguimiento_baja'] as const
  const availableDetails = details.filter(column => columns.has(column))
  const revisionColumn = ['updated_at', 'fecha_actualizacion', 'fecha_modificacion'].find(column => columns.has(column))
  const revisionSelect = revisionColumn ? [`\`${revisionColumn}\` AS revision_at`] : []
  const projection = ['matricula', hasPlantel ? 'plantel' : 'NULL AS plantel', 'baja', ...availableDetails, ...revisionSelect].join(', ')

  const apply = (execute: typeof controlEscolarCentralQuery, audited: boolean) => reconcileStudentRestore({
    intent,
    allowedPlanteles,
    allowMissingPlantel: audited && !audit?.centralOnly,
    read: () => execute(`SELECT ${projection} FROM matricula WHERE UPPER(TRIM(matricula)) = ? LIMIT 2${audited ? ' FOR UPDATE' : ''}`, [matricula]),
    compareAndClear: async (previous) => {
      const expectedValues: unknown[] = [matricula]
      const guards = ['UPPER(TRIM(matricula)) = ?']
      if (hasPlantel) {
        guards.push(previous.plantel === null ? 'plantel IS NULL' : 'plantel = ?')
        if (previous.plantel !== null) expectedValues.push(previous.plantel)
      }
      expectedValues.push(previous.baja)
      guards.push('baja = ?')
      for (const column of availableDetails) {
        expectedValues.push(previous[column] ?? null)
        guards.push(`(\`${column}\` <=> ?)`)
      }
      if (revisionColumn) {
        expectedValues.push(previous.revision_at ?? null)
        guards.push(`(\`${revisionColumn}\` <=> ?)`)
      }
      const assignments = ['baja = 0', ...availableDetails.map(column => `\`${column}\` = NULL`)]
      if (audited && columns.has('updated_at')) assignments.push('`updated_at` = CURRENT_TIMESTAMP')
      const result = await execute<{ affectedRows: number }>(
        `UPDATE matricula SET ${assignments.join(', ')} WHERE ${guards.join(' AND ')} LIMIT 1`, expectedValues
      )
      if (result?.affectedRows === 1 && audit) {
        const fieldNames = { motivo_baja: 'motivoBaja', categoria_baja: 'categoriaBaja', seguimiento_baja: 'seguimientoBaja' }
        const changes = [{ field: 'baja', before: String(previous.baja), after: '0' as string | null },
          ...availableDetails.filter(column => previous[column] != null).map(column => ({
            field: fieldNames[column], before: String(previous[column]).slice(0, 500), after: null
          }))]
        const [{ recordedAt }] = await execute<Array<{ recordedAt: string }>>(
          `SELECT DATE_FORMAT(CURRENT_TIMESTAMP(6), '%Y-%m-%d %H:%i:%s.%f') AS recordedAt`
        )
        const flow = 'aurora_local_restore_reconcile'
        const payload = JSON.stringify({ version: 2, evidence: 'transactional', recordedAt, requestId: audit.requestId,
          action: 'restore', origin: flow, operation: flow, changes, fields: changes.map(change => change.field),
          machineCampus: audit.machineCampus, actorSource: 'reported-by-campus', intentAt: intent.requestedAt })
        await execute(`INSERT INTO control_escolar_audit_events
          (event_type, plantel, ciclo, matricula, actor_email, actor_name, actor_role, summary, source_base, source_flow, payload)
          VALUES ('student_update', ?, '', ?, ?, ?, '', ?, 'CONTROL_ESCOLAR_MYSQL.matricula', ?, ?)`,
        [audit.machineCampus, matricula, audit.reportedActor || null, audit.reportedActor || 'Aurora Local', 'Restauró la baja', flow, payload])
      }
      return Number(result?.affectedRows || 0)
    }
  })

  if (!audit) return await apply(controlEscolarCentralQuery, false)
  return await withControlEscolarCentralConnection(async (connection) => {
    await connection.beginTransaction()
    try {
      const outcome = await apply(async <T>(sql: string, params?: any[] | Record<string, any>) =>
        (await connection.query(sql, params as never))[0] as T, true)
      await connection.commit()
      return outcome
    } catch (error) {
      await connection.rollback().catch(() => connection.destroy())
      throw error
    }
  })
}
