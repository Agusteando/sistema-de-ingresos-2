import { createHash, randomUUID } from 'node:crypto'
import * as fs from 'node:fs/promises'
import path from 'node:path'
import { createError } from 'h3'
import { requestLocalCentralApi } from './local-central-api'
import { centralApiErrorCode } from './local-central-contract.mjs'
import type { StockReservation } from './conceptos-stock'

type StockScope = { plantel: string; conceptoId: number }
type ReservationKey = StockScope & { key: string }
type Reserve = ReservationKey & { action: 'reserve'; matricula: string; documento: number; userEmail?: string; note?: string }
export type StockSettlement =
  | (ReservationKey & { action: 'release' })
  | (ReservationKey & { action: 'finalize'; folio: number; movementId: number })
  | (StockScope & { action: 'cancel'; folio: number; movementId: number })

const directory = () => path.join(
  process.env.LOCAL_SYSTEM_ROOT || (process.platform === 'win32' ? 'C:\\Server\\sistema-rapido' : '/var/lib/aurora-local'),
  'state', 'payment-stock'
)

const fileFor = (input: StockSettlement) => {
  const reference = 'key' in input ? input.key : String(input.folio)
  const digest = createHash('sha256').update(JSON.stringify([input.action, input.plantel, input.conceptoId, reference])).digest('hex')
  return path.join(directory(), digest + '.json')
}

const persist = async (input: StockSettlement) => {
  const file = fileFor(input)
  const temporary = file + '.' + randomUUID() + '.tmp'
  await fs.mkdir(directory(), { recursive: true })
  try {
    await fs.writeFile(temporary, JSON.stringify(input), { mode: 0o600, flag: 'wx', flush: true })
    await fs.rename(temporary, file)
  } finally {
    await fs.rm(temporary, { force: true })
  }
  return file
}

export const reservePaymentStockOverHttps = async (input: Reserve): Promise<StockReservation | null> => {
  try {
    const capability = await requestLocalCentralApi<{ version: number; ready: boolean }>('stockPayment')
    if (capability?.version !== 1 || capability.ready !== true) return null
  } catch (error: any) {
    if (error?.code === centralApiErrorCode.unavailable || error?.code === centralApiErrorCode.configuration ||
        (error?.code === centralApiErrorCode.rejected && [404, 405].includes(error.statusCode))) return null
    throw error
  }

  try {
    const result = await requestLocalCentralApi<StockReservation>('stockPayment', input)
    if (result?.source !== 'central' || result.concepto_id !== input.conceptoId || result.plantel !== input.plantel ||
        (result.controlled !== true && result.controlled !== false) ||
        (result.controlled && (!result.movement_id || result.quantity !== 1 || result.idempotency_key !== input.key))) {
      throw new Error('Respuesta de reserva inválida.')
    }
    return result
  } catch (error: any) {
    if (error?.code === centralApiErrorCode.rejected && error.statusCode >= 400 && error.statusCode < 500) throw error
    await persist({ action: 'release', plantel: input.plantel, conceptoId: input.conceptoId, key: input.key })
    console.warn('[AuroraLocalPaymentStock] reservation-response-uncertain', input.plantel, input.conceptoId)
    throw createError({ statusCode: 503, message: 'No se confirmó la reserva de stock. Vuelve a intentar el cobro.', cause: error })
  }
}

export const settlePaymentStockOverHttps = async (input: StockSettlement) => {
  const file = await persist(input)
  await requestLocalCentralApi('stockPayment', input)
  await fs.rm(file, { force: true })
}

export const drainPaymentStockSettlements = async (refreshMirror?: (plantel: string, conceptoId: number) => void) => {
  let names: string[]
  try {
    names = await fs.readdir(directory())
  } catch (error: any) {
    if (error?.code === 'ENOENT') return
    throw error
  }

  for (const name of names.filter(name => /^[a-f0-9]{64}\.json$/.test(name)).slice(0, 100)) {
    const file = path.join(directory(), name)
    let entry: StockSettlement
    try {
      entry = JSON.parse(await fs.readFile(file, 'utf8'))
    } catch (error: any) {
      if (error?.code !== 'ENOENT') console.error('[AuroraLocalPaymentStock] unreadable-entry', name, error)
      continue
    }
    try {
      await requestLocalCentralApi('stockPayment', entry)
      await fs.rm(file, { force: true })
      if (entry.action !== 'release') refreshMirror?.(entry.plantel, entry.conceptoId)
    } catch (error: any) {
      if (error?.code === centralApiErrorCode.unavailable || error?.statusCode === 401) return
      if (![400, 403, 409].includes(error?.statusCode)) continue
      await fs.rename(file, file + '.review').catch((cause: any) => { if (cause?.code !== 'ENOENT') throw cause })
      console.error('[AuroraLocalPaymentStock] settlement-requires-review', name, entry.action, error.statusCode)
    }
  }
}
