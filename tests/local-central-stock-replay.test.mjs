import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'
import mysql from 'mysql2/promise'
import ts from 'typescript'

const source = await readFile(new URL('../server/utils/conceptos-stock.ts', import.meta.url), 'utf8')
const exports = ['reserveStockForPayment', 'releaseStockReservation', 'restoreStockForCanceledPayment', 'reserveCentralPaymentStock', 'releaseCentralPaymentStock']
const compiled = ts.transpileModule(source.replace(/^import .*$/gm, '').replace(/^export /gm, ''), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext }
}).outputText + `\n({ ${exports.join(', ')} })`

const payment = { conceptoId: 17, plantel: 'PT', quantity: 1, idempotencyKey: 'payment:example', matricula: 'PT001', documento: 45 }
const canceled = { stock_controlled: 1, stock_concepto_id: 17, stock_quantity: 1, stock_plantel: 'PT', folio: 99, matricula: 'PT001', documento: 45 }

const loadStock = (getConnection, showTable = () => [{}]) => vm.runInNewContext(compiled, {
  getControlEscolarCentralDb: () => ({ getConnection }),
  usesLocalCentralApi: () => false,
  controlEscolarCentralQuery: async (sql, params) => {
    if (sql.startsWith('SHOW TABLES LIKE')) return showTable(params)
    throw new Error('Stock snapshot sync omitted in the transaction fixture')
  },
  query: async () => { throw new Error('The pending operation must not run against the campus mirror') },
  isConceptosPlantel: plantel => ['PT', 'SM'].includes(plantel),
  createError: value => Object.assign(new Error(value.message), value),
  console: { warn() {}, error() {} }
})

function harness(onHand = 1, loseCommitReply = false) {
  let nextId = 1
  let snapshot
  const movements = new Map()
  const writes = []
  const transaction = {
    beginTransaction: async () => { snapshot = { onHand, movements: new Map(movements) } },
    commit: async () => {
      snapshot = null
      if (loseCommitReply) {
        loseCommitReply = false
        throw new Error('Commit reply lost')
      }
    },
    rollback: async () => {
      if (!snapshot) return
      onHand = snapshot.onHand
      movements.clear()
      for (const [key, value] of snapshot.movements) movements.set(key, value)
    },
    release: () => {},
    query: async (raw, params) => {
      const sql = raw.replace(/\s+/g, ' ').trim()
      if (sql.includes('FROM concepto_stock_settings')) return [[{ stock_enabled: 1, allow_negative: 0 }]]
      if (/^INSERT (?:IGNORE )?INTO concepto_stock_balances/.test(sql)) return [{}]
      if (sql.includes('FROM concepto_stock_balances')) return [[{ on_hand: onHand, reserved: 0 }]]
      if (sql.includes('FROM concepto_stock_movements')) return [[movements.get(params[0])].filter(Boolean)]
      if (sql.startsWith('UPDATE concepto_stock_balances SET last_movement_id')) return [{}]
      if (sql.startsWith('UPDATE concepto_stock_balances SET on_hand')) {
        writes.push(params[0])
        onHand = params[0]
        return [{}]
      }
      if (sql.includes('INTO concepto_stock_movements')) {
        const [concepto_id, plantel, delta] = params
        const quantity_delta = sql.includes("'payment_release', 0") ? 0 : delta
        const movement_type = ['payment_consume', 'payment_release', 'payment_cancel_restore'].find(type => sql.includes(`'${type}'`))
        const idempotency_key = movement_type === 'payment_release' ? params.at(-1) : params.at(-2)
        const previous = movements.get(idempotency_key)
        if (previous) {
          if (sql.includes('ON DUPLICATE KEY') || sql.startsWith('INSERT IGNORE')) return [{ insertId: previous.id }]
          throw Object.assign(new Error('Duplicate movement'), { code: 'ER_DUP_ENTRY' })
        }
        const [documento, matricula] = movement_type === 'payment_consume' ? params.slice(6, 8) : []
        const record = { id: nextId++, concepto_id, plantel, quantity_delta, movement_type, idempotency_key, documento, matricula }
        movements.set(idempotency_key, record)
        return [{ insertId: record.id }]
      }
      throw new Error('Unexpected transaction query: ' + sql)
    }
  }
  const api = loadStock(async () => transaction)
  return { ...api, balance: () => onHand, movements, writes }
}

test('offline checkout never treats a failed campus stock lookup as uncontrolled stock', async () => {
  let externalQueries = 0
  const api = vm.runInNewContext(compiled, {
    usesLocalCentralApi: () => true,
    reservePaymentStockOverHttps: async () => null,
    getControlEscolarCentralDb: () => { externalQueries++; throw new Error('The external SQL port is closed') },
    query: async () => { throw new Error('The campus stock schema could not be read') },
    isConceptosPlantel: () => true,
    createError: value => Object.assign(new Error(value.message), value),
  })
  await assert.rejects(api.reserveStockForPayment(payment), { statusCode: 503 })
  assert.equal(externalQueries, 0)
})

test('a reservation replay returns the same movement after the original consumed the last unit', async () => {
  const stock = harness()
  const first = await stock.reserveStockForPayment(payment)
  assert.equal(stock.balance(), 0)
  assert.equal((await stock.reserveStockForPayment(payment)).movement_id, first.movement_id)
  assert.deepEqual(stock.writes, [0])
  assert.equal(stock.movements.size, 1)
})

test('reusing a reservation key for another campus or quantity is rejected without changing stock', async () => {
  const stock = harness(12)
  await stock.reserveStockForPayment(payment)
  await assert.rejects(stock.reserveStockForPayment({ ...payment, plantel: 'SM' }), { statusCode: 409 })
  await assert.rejects(stock.reserveStockForPayment({ ...payment, quantity: 2 }), { statusCode: 409 })
  await assert.rejects(stock.reserveStockForPayment({ ...payment, documento: 99 }), { statusCode: 409 })
  assert.deepEqual(stock.writes, [11])
  assert.equal(stock.movements.size, 1)
})

test('repeated release restores the unit only once', async () => {
  const stock = harness()
  const reserved = await stock.reserveStockForPayment(payment)
  await stock.releaseStockReservation(reserved)
  await stock.releaseStockReservation(reserved)
  await assert.rejects(stock.reserveStockForPayment(payment), { statusCode: 409 })
  assert.equal(stock.balance(), 1)
  assert.deepEqual(stock.writes, [0, 1])
  assert.equal(stock.movements.size, 2)
})

test('an early compensation blocks a delayed reservation without increasing stock', async () => {
  const stock = harness(1)
  const key = 'aurora-local:PT:test'
  const pending = { controlled: true, source: 'central', concepto_id: 17, plantel: 'PT', quantity: 1, idempotency_key: key }
  await stock.releaseCentralPaymentStock(pending)
  await stock.releaseCentralPaymentStock(pending)
  await assert.rejects(stock.reserveCentralPaymentStock({ ...payment, idempotencyKey: key }), { statusCode: 409 })
  assert.equal(stock.balance(), 1)
  assert.deepEqual(stock.writes, [])
  assert.equal(stock.movements.size, 1)
})

test('repeated cancellation restores the unit only once', async () => {
  const stock = harness(0)
  await stock.restoreStockForCanceledPayment(canceled, { email: 'fixture@example.test' })
  await stock.restoreStockForCanceledPayment(canceled, { email: 'fixture@example.test' })
  assert.equal(stock.balance(), 1)
  assert.deepEqual(stock.writes, [1])
  assert.equal(stock.movements.size, 1)
})

test('a lost commit acknowledgement does not send the reservation or cancellation to the campus mirror', async () => {
  const uncertain = error => error.statusCode === 503 && error.data?.code === 'STOCK_CENTRAL_COMMIT_UNCERTAIN'
  const reservation = harness(1, true)
  await assert.rejects(reservation.reserveStockForPayment(payment), uncertain)
  assert.equal((await reservation.reserveStockForPayment(payment)).movement_id, 1)
  assert.deepEqual(reservation.writes, [0])

  const cancellation = harness(0, true)
  await assert.rejects(cancellation.restoreStockForCanceledPayment(canceled, {}), uncertain)
  assert.equal((await cancellation.restoreStockForCanceledPayment(canceled, {})).restored, true)
  assert.deepEqual(cancellation.writes, [1])
})

test('MySQL serializes concurrent stock requests and preserves their movement references', async context => {
  const port = Number(process.env.AURORA_STOCK_TEST_MYSQL_PORT)
  if (!port) return context.skip('MySQL service is provided by the Aurora HTTPS workflow')
  const pool = mysql.createPool({
    host: '127.0.0.1', port, user: 'aurora_contract', password: 'aurora-contract-fixture', database: 'aurora_stock_contract'
  })
  context.after(() => pool.end())
  const schema = await readFile(new URL('../server/utils/db.ts', import.meta.url), 'utf8')
  for (const table of ['concepto_stock_settings', 'concepto_stock_balances', 'concepto_stock_movements']) {
    const ddl = schema.match(new RegExp(`CREATE TABLE IF NOT EXISTS ${table} \\([\\s\\S]+?\\) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`))?.[0]
    assert.ok(ddl, `Missing application DDL for ${table}`)
    await pool.query(ddl)
  }
  await pool.query("INSERT INTO concepto_stock_settings (concepto_id, plantel, stock_enabled) VALUES (17, 'PT', 1)")
  await pool.query("INSERT INTO concepto_stock_balances (concepto_id, plantel, on_hand) VALUES (17, 'PT', 1)")
  const stock = loadStock(() => pool.getConnection())
  const total = async () => (await pool.query("SELECT on_hand FROM concepto_stock_balances WHERE concepto_id = 17 AND plantel = 'PT'"))[0][0].on_hand

  await context.test('replays reserve and release once per key', async () => {
    const [first, replay] = await Promise.all([stock.reserveStockForPayment(payment), stock.reserveStockForPayment(payment)])
    assert.equal(first.movement_id, replay.movement_id)
    assert.equal(await total(), 0)
    await Promise.all([stock.releaseStockReservation(first), stock.releaseStockReservation(first)])
    assert.equal(await total(), 1)
  })

  await context.test('admits only one buyer of the last unit', async () => {
    const buyers = await Promise.allSettled([stock.reserveStockForPayment({ ...payment, idempotencyKey: 'payment:a' }),
      stock.reserveStockForPayment({ ...payment, idempotencyKey: 'payment:b' })])
    assert.deepEqual(buyers.map(buyer => buyer.status).sort(), ['fulfilled', 'rejected'])
    assert.equal(buyers.find(buyer => buyer.status === 'rejected').reason.statusCode, 409)
    assert.equal(await total(), 0)
  })
  await context.test('replays a cancellation once without upgrading a shared balance lock', async () => {
    await Promise.all([stock.restoreStockForCanceledPayment(canceled, {}), stock.restoreStockForCanceledPayment(canceled, {})])
    assert.equal(await total(), 1)
  })
  await context.test('a compensation can arrive before the original HTTPS reservation', async () => {
    const key = 'aurora-local:PT:late-reservation'
    const pending = { controlled: true, source: 'central', concepto_id: 17, plantel: 'PT', quantity: 1, idempotency_key: key }
    await stock.releaseCentralPaymentStock(pending)
    await stock.releaseCentralPaymentStock(pending)
    await assert.rejects(stock.reserveCentralPaymentStock({ ...payment, idempotencyKey: key }), { statusCode: 409 })
    assert.equal(await total(), 1)
  })
  const [movements] = await pool.query('SELECT COUNT(*) AS total FROM concepto_stock_movements')
  assert.equal(movements[0].total, 5)
})
