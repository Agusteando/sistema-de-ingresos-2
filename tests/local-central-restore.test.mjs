import assert from 'node:assert/strict'
import { test } from 'node:test'
import { reconcileStudentRestore } from '../server/utils/local-central-restore.ts'

const intent = { matricula: 'PT001', plantel: 'PT', requestedAt: '2026-12-03T18:00:00.000Z' }
const current = { plantel: 'PT', baja: 1, motivo_baja: 'Traslado', revision_at: '2026-12-03T17:59:59.000Z' }
const reconcile = (options) => reconcileStudentRestore({
  intent,
  allowedPlanteles: ['PT'],
  read: async () => [current],
  compareAndClear: async () => 1,
  ...options
})

test('a timeout followed by replay preserves the committed restoration', async () => {
  const rows = [{ ...current }]
  let mutations = 0
  const config = {
    read: async () => rows,
    compareAndClear: async (previous) => {
      assert.equal(previous.baja, 1)
      mutations += 1
      rows[0].baja = 0
      throw new Error('response lost')
    }
  }
  await assert.rejects(reconcile(config), /response lost/)
  assert.equal(await reconcile(config), 'already-active')
  assert.equal(mutations, 1)
})

test('a newer withdrawal, ambiguous scope, and a different campus cannot be restored', async () => {
  const compareAndClear = () => assert.fail('No central write was authorized')
  assert.equal(await reconcile({ read: async () => [{ ...current, revision_at: '2026-12-03T18:00:01.000Z' }], compareAndClear }), 'central-newer-than-intent')
  assert.equal(await reconcile({ read: async () => [{ ...current, plantel: 'SM' }], compareAndClear }), 'central-scope-conflict')
  assert.equal(await reconcile({ read: async () => [current, current], compareAndClear }), 'central-scope-conflict')
  assert.equal(await reconcile({ read: async () => [], compareAndClear }), 'central-missing')
  assert.equal(await reconcile({ intent: { ...intent, requestedAt: 'invalid' }, compareAndClear }), 'invalid-intent')
})

test('a missing central campus requires independently verified campus base evidence', async () => {
  const read = async () => [{ ...current, plantel: null }]
  assert.equal(await reconcile({ read }), 'central-scope-conflict')
  assert.equal(await reconcile({ read, allowMissingPlantel: true }), 'central-reconciled')
  assert.equal(await reconcile({ read: async () => [{ ...current, plantel: 'SM' }], allowMissingPlantel: true }), 'central-scope-conflict')
})

test('a concurrent withdrawal leaves the restoration pending', async () => {
  assert.equal(await reconcile({ compareAndClear: async () => 0 }), 'central-concurrent-change')
  assert.equal(await reconcile(), 'central-reconciled')
})
