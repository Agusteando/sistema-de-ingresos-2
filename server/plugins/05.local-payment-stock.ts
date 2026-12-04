import { getDbTransport } from '../utils/db'
import { schedulePaymentStockMirrorRefresh } from '../utils/conceptos-stock'
import { usesLocalCentralApi } from '../utils/local-central-api'
import { drainPaymentStockSettlements } from '../utils/local-central-payment-stock'

export default defineNitroPlugin(nitro => {
  if (!usesLocalCentralApi() || getDbTransport() !== 'direct') return
  let active = false
  const timer = setInterval(async () => {
    if (active) return
    active = true
    try {
      await drainPaymentStockSettlements(schedulePaymentStockMirrorRefresh)
    } catch (error) {
      console.error('[AuroraLocalPaymentStock] settlement-retry-failed', error)
    } finally {
      active = false
    }
  }, 30_000)
  timer.unref()
  nitro.hooks.hook('close', () => clearInterval(timer))
})
