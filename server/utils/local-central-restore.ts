export type StudentRestoreIntent = {
  matricula: string
  plantel: string
  requestedAt: string
}

type CentralWithdrawal = {
  plantel: string | null
  baja: number | string | null
  motivo_baja?: string | null
  categoria_baja?: string | null
  seguimiento_baja?: string | null
  revision_at?: Date | string | null
}

export type StudentRestoreOutcome =
  | 'invalid-intent' | 'central-scope-conflict' | 'already-active'
  | 'central-newer-than-intent' | 'central-concurrent-change' | 'central-reconciled' | 'local-status-conflict' | 'central-missing'

export async function reconcileStudentRestore({
  intent,
  allowedPlanteles,
  allowMissingPlantel = false,
  read,
  compareAndClear
}: {
  intent: StudentRestoreIntent
  allowedPlanteles: string[]
  allowMissingPlantel?: boolean
  read: () => Promise<CentralWithdrawal[]>
  compareAndClear: (previous: CentralWithdrawal) => Promise<number>
}): Promise<StudentRestoreOutcome> {
  const timestamp = new Date(intent.requestedAt).getTime()
  if (!Number.isFinite(timestamp)) return 'invalid-intent'
  const rows = await read()
  if (!rows.length) return 'central-missing'
  const central = rows[0]
  const plantel = String(central.plantel || '').trim().toUpperCase()
  if (rows.length !== 1 || (plantel ? !allowedPlanteles.includes(plantel) : !allowMissingPlantel)) {
    return 'central-scope-conflict'
  }
  if (Number(central.baja || 0) === 0) return 'already-active'
  if (central.revision_at && new Date(central.revision_at).getTime() > timestamp) return 'central-newer-than-intent'
  return await compareAndClear(central) === 1 ? 'central-reconciled' : 'central-concurrent-change'
}

export const centralRestoreIsComplete = (outcome: StudentRestoreOutcome) =>
  outcome === 'already-active' || outcome === 'central-reconciled' || outcome === 'central-missing'

export const centralRestoreRequiresReview = (outcome: StudentRestoreOutcome) =>
  outcome === 'central-newer-than-intent' || outcome === 'central-scope-conflict'
