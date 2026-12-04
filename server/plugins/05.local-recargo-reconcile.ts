import { getDbTransport } from '../utils/db'
import { usesLocalCentralApi } from '../utils/local-central-api'
import { flushPendingRecargoPolicies } from '../utils/recargo-config'

export default defineNitroPlugin((app) => {
  if (!usesLocalCentralApi() || getDbTransport() !== 'direct') return
  let closed = false
  let timer: ReturnType<typeof setTimeout>

  const run = async () => {
    try {
      await flushPendingRecargoPolicies()
    } catch (error) {
      console.warn('[Recargos] No se pudo revisar la cola local.', { message: String((error as Error)?.message || error) })
    } finally {
      if (!closed) {
        timer = setTimeout(run, 60_000)
        timer.unref?.()
      }
    }
  }

  timer = setTimeout(run, 30_000)
  timer.unref?.()
  app.hooks.hook('close', () => {
    closed = true
    clearTimeout(timer)
  })
})
