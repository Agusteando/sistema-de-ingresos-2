import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createAccountCentralReadGate } from '../server/utils/account-central-read.mjs'

test('account central read preserves healthy response, bounds hanging reads and outstanding work', async () => {
  let now = 0
  const timers = new Map()
  let seq = 0
  const run = createAccountCentralReadGate({
    now: () => now, maxInFlight: 1,
    schedule: fn => { timers.set(++seq, fn); return seq },
    cancel: id => timers.delete(id),
  })
  assert.equal(await run('concepts', () => 42), 42)
  let resolve
  const pending = run('concepts', () => new Promise(r => { resolve = r }))
  await Promise.resolve()
  await assert.rejects(run('concepts', () => assert.fail('must not start')), { code: 'ACCOUNT_CENTRAL_READ_DEFERRED' })
  for (const callback of timers.values()) callback()
  await assert.rejects(pending, { code: 'ACCOUNT_CENTRAL_READ_TIMEOUT' })
  await assert.rejects(run('concepts', () => assert.fail('cooldown')), { code: 'ACCOUNT_CENTRAL_READ_DEFERRED' })
  now = 16000
  await assert.rejects(run('concepts', () => assert.fail('still outstanding')), { code: 'ACCOUNT_CENTRAL_READ_DEFERRED' })
  resolve(1)
  await Promise.resolve()
  await Promise.resolve()
  assert.equal(await run('concepts', () => 99), 99)
  assert.equal(await run('stock', () => 7), 7)
})

test('interactive account budget does not opt payment/audit calculations into the fallback', () => {
  const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
  const debts = read('../server/api/students/[matricula]/debts.get.ts')
  const concepts = read('../server/utils/financial-concept.ts')
  const stock = read('../server/utils/conceptos-stock.ts')
  const ui = read('../components/StudentDetails.vue')
  assert.match(debts, /loadStudentDebts\(event, \{ accountRead: true \}\)/)
  assert.match(debts, /accountRead: overrides\.accountRead/)
  assert.match(concepts, /options\.accountRead\s*\? await runAccountCentralRead\('concepts'/)
  assert.match(stock, /options\.accountRead\s*\? await runAccountCentralRead\('stock'/)
  assert.match(ui, /showAccountLoadFailure/)
  assert.match(ui, /retry: 0,\s*timeout: 60000/)
})
