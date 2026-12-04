import { paymentStockCapability } from '../../../../utils/conceptos-stock'
import { requireLocalCentralCampus } from '../../../../utils/local-central-api'

export default defineEventHandler(async (event) => {
  await requireLocalCentralCampus(event)
  return { data: await paymentStockCapability() }
})
