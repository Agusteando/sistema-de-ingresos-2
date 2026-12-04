import { requestLocalCentralApi } from './local-central-api'
import { centralRestoreIsComplete, centralRestoreRequiresReview, type StudentRestoreOutcome } from './local-central-restore'
import { queueInteractiveStudentRestore, clearQueuedStudentRestore, holdQueuedStudentRestore } from './local-student-restore-outbox'
import { restoreStudentActiveStatus, StudentRestoreError, type StudentRestoreQuery } from './student-status-restore'

export async function restoreStudentThroughHttps({ matricula, planteles, agentId, actor, requestId, fromControlEscolar, queryBase }: {
  matricula: string; planteles: string[] | null; agentId: string; actor: string; requestId?: string;
  fromControlEscolar: boolean; queryBase: StudentRestoreQuery
}) {
  if (!matricula) throw new StudentRestoreError(400, 'Matrícula requerida.')
  if (!planteles?.length) throw new StudentRestoreError(403, 'Selecciona un plantel autorizado.')

  const rows = await queryBase(`SELECT matricula, plantel, estatus FROM base WHERE matricula = ?
    AND plantel IN (${planteles.map(() => '?').join(',')}) LIMIT 2`, [matricula, ...planteles])
  if (rows.length > 1 || (rows[0] && !String(rows[0].estatus || '').trim())) {
    throw new StudentRestoreError(409, 'El alumno no tiene un estatus local verificable.')
  }

  const local = rows[0]
  if (!local) {
    if (!fromControlEscolar) throw new StudentRestoreError(404, 'Alumno no encontrado en el plantel seleccionado.')
    const outcome = await requestLocalCentralApi<StudentRestoreOutcome>('restoreReconciliation', {
      matricula, plantel: agentId, reportedActor: actor, requestId, centralOnly: true, requestedAt: new Date().toISOString(),
    })
    if (outcome === 'central-missing') throw new StudentRestoreError(404, 'Alumno no encontrado en el plantel seleccionado.')
    if (outcome === 'central-scope-conflict') throw new StudentRestoreError(403, 'El alumno no pertenece al plantel autorizado.')
    if (!centralRestoreIsComplete(outcome)) throw new StudentRestoreError(409, 'La baja cambió durante la operación. Actualiza la ficha.')
    return { success: true, alreadyActive: outcome === 'already-active', estatus: 'Activo', restoredBase: false, restoredCentral: outcome === 'central-reconciled' }
  }

  const pending = await queueInteractiveStudentRestore({ matricula: local.matricula, plantel: local.plantel, actor, requestId })
  const clear = () => clearQueuedStudentRestore(pending.matricula, pending.plantel, pending.queueId).catch(error =>
    console.warn('[students.restore] outbox-cleanup-failed', { requestId, message: String(error?.message || error) }))

  let localResult
  try {
    localResult = await restoreStudentActiveStatus(pending.matricula, [pending.plantel], queryBase)
  } catch (error) {
    if (error instanceof StudentRestoreError) await clear()
    // With an uncertain MySQL response, the reconciler rechecks the actual base row.
    throw error
  }

  let outcome: StudentRestoreOutcome | undefined
  try {
    outcome = await requestLocalCentralApi<StudentRestoreOutcome>('restoreReconciliation', {
      matricula: pending.matricula, plantel: pending.plantel, requestedAt: pending.requestedAt, reportedActor: actor, requestId,
    })
    if (centralRestoreIsComplete(outcome)) await clear()
    if (centralRestoreRequiresReview(outcome)) await holdQueuedStudentRestore(pending.queueId, outcome)
  } catch (error: any) {
    console.warn('[students.restore] central-restore-pending', { requestId, matricula: pending.matricula, plantel: pending.plantel, code: error?.code })
  }
  const restoredCentral = outcome === 'central-reconciled'
  const pendingCentral = !outcome || !centralRestoreIsComplete(outcome)
  const review = outcome && centralRestoreRequiresReview(outcome)
  return {
    success: true, estatus: 'Activo', restoredBase: !localResult.alreadyActive, restoredCentral, pendingCentral,
    alreadyActive: localResult.alreadyActive && !restoredCentral && !pendingCentral,
    ...(pendingCentral ? { message: review
      ? 'El alumno está activo en el plantel. La baja en Control Escolar requiere revisión.'
      : 'El alumno está activo en el plantel. La confirmación de Control Escolar sigue pendiente.' } : {}),
  }
}
