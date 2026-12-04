import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import * as fs from 'node:fs/promises'
import path from 'node:path'
import test from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import { centralApiErrorCode } from '../server/utils/local-central-contract.mjs'

const load = async (root, request) => {
  const source = await readFile(new URL('../server/utils/local-central-payment-stock.ts', import.meta.url), 'utf8')
  const compiled = ts.transpileModule(source.replace(/^import .*$/gm, '').replace(/^export /gm, ''), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext }
  }).outputText
  return vm.runInNewContext(compiled + '\n({ reservePaymentStockOverHttps, settlePaymentStockOverHttps, drainPaymentStockSettlements })', {
    centralApiErrorCode, createHash, randomUUID, fs, path,
    requestLocalCentralApi: request, process: { env: { LOCAL_SYSTEM_ROOT: root } },
    createError: value => Object.assign(new Error(value.message), value),
    console: { warn() {}, error() {} }
  })
}

const down = () => Object.assign(new Error('Network test'), { code: centralApiErrorCode.unavailable })
const rejected = statusCode => Object.assign(new Error('Endpoint test'), { statusCode, code: centralApiErrorCode.rejected })
const reservation = { action: 'reserve', conceptoId: 17, plantel: 'PT', key: 'payment:123', matricula: 'P123', documento: 456 }
const ready = { version: 1, ready: true }
const fixture = async (context, request) => {
  const root = await mkdtemp(join(tmpdir(), 'aurora-stock-'))
  context.after(() => rm(root, { force: true, recursive: true }))
  return { root, api: await load(root, request) }
}

test('a known offline or old Central endpoint permits the existing campus fallback before sending a mutation', async context => {
  for (const stop of [down(), rejected(404), rejected(405)]) {
    let read = 0
    const { api } = await fixture(context, async (name, payload) => {
      assert.equal(name, 'stockPayment')
      assert.equal(payload, undefined)
      read++
      throw stop
    })
    assert.equal(await api.reservePaymentStockOverHttps(reservation), null)
    assert.equal(read, 1)
  }
})

test('a reservation with a lost reply queues compensation across restart and never triggers offline debit', async context => {
  let sent = 0
  const { api, root } = await fixture(context, async (_, payload) => {
    if (!payload) return ready
    assert.equal(payload.action, 'reserve')
    sent++
    throw down()
  })
  await assert.rejects(api.reservePaymentStockOverHttps(reservation), { statusCode: 503 })
  assert.equal(sent, 1)
  const released = []
  const restarted = await load(root, async (_, payload) => released.push(payload))
  await restarted.drainPaymentStockSettlements()
  await restarted.drainPaymentStockSettlements()
  assert.equal(released.length, 1)
  assert.equal(released[0].action, 'release')
  assert.equal(released[0].key, reservation.key)
})

test('a rejected campus or exhausted balance cannot trigger an offline debit', async context => {
  for (const status of [403, 409]) {
    const { api } = await fixture(context, async (_, payload) => {
      if (!payload) return ready
      throw rejected(status)
    })
    await assert.rejects(api.reservePaymentStockOverHttps(reservation), { statusCode: status })
    await api.drainPaymentStockSettlements()
  }
})

test('a cancellation during outage is retried without applying a second movement to the mirror', async context => {
  const cancel = { action: 'cancel', plantel: 'PT', conceptoId: 17, folio: 55, movementId: 92 }
  const { api, root } = await fixture(context, async () => { throw down() })
  await assert.rejects(api.settlePaymentStockOverHttps(cancel))
  const retried = []
  const restarted = await load(root, async (_, payload) => retried.push(payload))
  await restarted.drainPaymentStockSettlements()
  assert.deepEqual(JSON.parse(JSON.stringify(retried)), [cancel])
})
