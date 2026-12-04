import { requestLocalCentralApi, usesLocalCentralApi } from '../utils/local-central-api'
import { centralRestoreIsComplete, centralRestoreRequiresReview, type StudentRestoreOutcome } from '../utils/local-central-restore'
import { reconcileExistingCentralRestore } from '../utils/student-restore-reconciliation'
import { query, getDbTransport } from '../utils/db'
import { isLocalSystemRuntime } from '../utils/local-system-manager'
import { clearQueuedStudentRestore, holdQueuedStudentRestore, readQueuedStudentRestores, isCentralTransportFailure } from '../utils/local-student-restore-outbox'
import { plantelCandidatesForProjectedScope } from '../../shared/utils/grado'

const key = '__auroraLocalRestoreReconciler'
const globalState = globalThis as typeof globalThis & { [key]?: ReturnType<typeof setTimeout> }

export default defineNitroPlugin((nitroApp) => {
  if (!isLocalSystemRuntime() || getDbTransport() !== 'direct' || globalState[key]) return
  let closed = false
  const run = async () => {
    if (closed) return
    try {
      for (const pending of await readQueuedStudentRestores()) {
        try {
          const local = await query<any[]>(
            'SELECT estatus, plantel FROM base WHERE UPPER(TRIM(matricula)) = ? LIMIT 1', [pending.matricula]
          )
          if (!local[0] || String(local[0].estatus || '').toLowerCase().trim() !== 'activo') {
            // A new local withdrawal supersedes the old offline restoration.
            console.warn('[AuroraLocalRestoreOutbox]', { event: 'local-status-conflict', matricula: pending.matricula, plantel: pending.plantel })
            continue
          }
          const allowed = plantelCandidatesForProjectedScope(pending.plantel)
          if (!allowed.includes(String(local[0].plantel || '').trim().toUpperCase())) continue
          const { matricula, plantel, requestedAt } = pending
          const outcome = usesLocalCentralApi()
            ? await requestLocalCentralApi<StudentRestoreOutcome>('restoreReconciliation', {
                matricula, plantel, requestedAt, reportedActor: pending.actor, requestId: pending.requestId,
              })
            : await reconcileExistingCentralRestore({ matricula, plantel, requestedAt })
          if (centralRestoreIsComplete(outcome)) {
            await clearQueuedStudentRestore(matricula, plantel, pending.queueId)
          } else if (pending.queueId && centralRestoreRequiresReview(outcome)) {
            await holdQueuedStudentRestore(pending.queueId, outcome)
          }
          console.info('[AuroraLocalRestoreOutbox]', { event: outcome, matricula, plantel })
        } catch (error) {
          console.warn('[AuroraLocalRestoreOutbox]', { event: 'retry-pending', matricula: pending.matricula, message: String((error as Error)?.message || error) })
          // Do not retry the rest of the queue against a known disconnected server.
          if (isCentralTransportFailure(error)) break
        }
      }
    } catch (error) { console.error('[AuroraLocalRestoreOutbox]', { event: 'scan-failed', error: String((error as Error)?.message || error) }) }
    finally { if (!closed) { globalState[key] = setTimeout(run, 5 * 60 * 1000); globalState[key]?.unref?.() } }
  }
  globalState[key] = setTimeout(run, 30000)
  globalState[key]?.unref?.()
  nitroApp.hooks.hook('close', () => { closed = true; if (globalState[key]) clearTimeout(globalState[key]); delete globalState[key] })
})
