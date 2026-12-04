import { createHash } from 'node:crypto'
import { isConceptosPlantel } from '../../../../../utils/constants'
import { readLocalCentralBody, requireLocalCentralCampus } from '../../../../utils/local-central-api'
import { localCentralMatricula, localCentralStudentPlanteles } from '../../../../utils/local-central-students'
import { runRawSqlStatement, runWithBridgeAgentId, getDbTransport } from '../../../../utils/db'
import { reserveCentralPaymentStock, releaseCentralPaymentStock, finalizeCentralPaymentStock, cancelCentralPaymentStock, type StockReservation } from '../../../../utils/conceptos-stock'

const invalid = () => createError({ statusCode: 400, message: 'Operación de stock inválida.' })
const conflict = () => createError({ statusCode: 409, message: 'El comprobante no coincide con el movimiento de stock.' })
const maxSqlInt = 2_147_483_647
const positive = (value: unknown, maximum: number) => {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0 || value > maximum) throw invalid()
  return value
}

type StockReceipt = {
  folio: number; documento: number; matricula: string; estatus: string; stock_controlled: number; stock_source: string;
  stock_quantity: number; stock_movement_id: number; stock_concepto_id: number; stock_plantel: string;
}

const readReceipt = async (campus: string, folio: number, plantel: string, conceptoId: number, movementId: number) => {
  if (getDbTransport() !== 'bridge') throw createError({ statusCode: 503, message: 'Bridge de plantel no disponible.' })
  const [receipt] = await runWithBridgeAgentId(campus, () => runRawSqlStatement<StockReceipt[]>(`
    SELECT folio, documento, matricula, estatus, stock_controlled, stock_source,
      stock_quantity, stock_movement_id, stock_concepto_id, stock_plantel
    FROM referenciasdepago WHERE folio = ? LIMIT 1
  `, [folio]))
  if (!receipt || receipt.stock_source !== 'central' || Number(receipt.stock_controlled) !== 1 ||
      Number(receipt.stock_concepto_id) !== conceptoId || receipt.stock_plantel !== plantel ||
      Number(receipt.stock_movement_id) !== movementId) throw conflict()
  return receipt
}

export default defineEventHandler(async (event) => {
  const campus = await requireLocalCentralCampus(event)
  const body = await readLocalCentralBody(event)
  const { action, key } = body
  if (action !== 'reserve' && action !== 'release' && action !== 'finalize' && action !== 'cancel') throw invalid()
  const plantel = typeof body.plantel === 'string' ? body.plantel.trim().toUpperCase() : ''
  if (!localCentralStudentPlanteles(campus).includes(plantel)) throw createError({ statusCode: 403, message: 'Plantel no autorizado.' })
  if (!isConceptosPlantel(plantel)) throw invalid()
  const conceptoId = positive(body.conceptoId, maxSqlInt)
  if (action === 'cancel') {
    const folio = positive(body.folio, maxSqlInt)
    const movementId = positive(body.movementId, Number.MAX_SAFE_INTEGER)
    const receipt = await readReceipt(campus, folio, plantel, conceptoId, movementId)
    if (!['cancelada', 'cancelado'].includes(receipt.estatus?.trim().toLowerCase())) throw conflict()
    const quantity = positive(Number(receipt.stock_quantity), maxSqlInt)
    return { data: await cancelCentralPaymentStock(receipt, conceptoId, plantel, quantity) }
  }

  if (typeof key !== 'string' || !/^payment:[A-Za-z0-9:_-]{1,152}$/.test(key)) throw invalid()
  const digest = createHash('sha256').update(key).digest('hex')
  const centralKey = `aurora-local:${campus}:${digest}`
  if (action === 'reserve') {
    const matricula = localCentralMatricula(body.matricula)
    const documento = positive(body.documento, maxSqlInt)
    const reservation = await reserveCentralPaymentStock({
      conceptoId, plantel, quantity: 1, matricula, documento, idempotencyKey: centralKey,
      note: typeof body.note === 'string' ? body.note.slice(0, 255) : null,
      userEmail: typeof body.userEmail === 'string' ? body.userEmail.slice(0, 255) : null,
    })
    return { data: reservation.controlled ? { ...reservation, idempotency_key: key } : reservation }
  }
  const reservation: StockReservation = {
    controlled: true, source: 'central', concepto_id: conceptoId, plantel, quantity: 1, idempotency_key: centralKey,
  }
  if (action === 'release') {
    await releaseCentralPaymentStock(reservation)
  } else {
    const folio = positive(body.folio, maxSqlInt)
    const movementId = positive(body.movementId, Number.MAX_SAFE_INTEGER)
    const receipt = await readReceipt(campus, folio, plantel, conceptoId, movementId)
    if (Number(receipt.stock_quantity) !== 1) throw conflict()
    await finalizeCentralPaymentStock({ ...reservation, movement_id: movementId }, folio)
  }
  return { data: { settled: true } }
})
