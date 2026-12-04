import { paymentStockCapability } from '../../../../utils/conceptos-stock'
import { requireLocalCentralCampus } from '../../../../utils/local-central-api'

export default defineEventHandler(async (event) => {
  requireLocalCentralCampus(event)
  return { data: await paymentStockCapability() }
})
