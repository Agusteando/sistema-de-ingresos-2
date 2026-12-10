import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { test } from 'node:test'

// Exercise the actual helpers without loading Nuxt, schema initialization or a live pool.
const source = readFileSync(new URL('../server/utils/db.ts', import.meta.url), 'utf8')
const start = source.indexOf('const rollbackDirectTransaction =')
const second = source.indexOf('export const executeTransaction =', start)
assert.ok(start >= 0 && second > start)
const next = source.indexOf('\nexport ', second + 1)
const code = stripTypeScriptTypes(source.slice(start, next < 0 ? undefined : next).replaceAll('export const ', 'const '))
const load = new Function('getTransport', 'ensureSchema', 'getDb', `${code}\nreturn { executeStatementTransaction, executeTransaction }`)

for (const helper of ['executeStatementTransaction', 'executeTransaction']) {
  for (const failAt of ['begin', 'work', 'commit', 'none']) {
    test(`${helper}: ${failAt === 'none' ? 'success' : `${failAt} failure`} releases exactly once`, async () => {
      const calls = []
      const failure = new Error(`injected ${failAt} failure`)
      const step = async (name) => {
        calls.push(name)
        if (name === failAt) throw failure
      }
      const connection = {
        beginTransaction: () => step('begin'),
        query: async () => { await step('work'); return [['result']] },
        commit: () => step('commit'),
        rollback: () => step('rollback'),
        release: () => calls.push('release')
      }
      const helpers = load(() => 'direct', async () => {}, () => ({ getConnection: async () => connection }))
      const run = () => helper === 'executeStatementTransaction'
        ? helpers[helper]([{ sql: 'SELECT 1' }])
        : helpers[helper](async (conn) => { assert.equal(conn, connection); await step('work'); return 'result' })
      if (failAt === 'none') {
        assert.deepEqual(await run(), helper === 'executeStatementTransaction' ? [['result']] : 'result')
      } else {
        await assert.rejects(run(), (error) => error === failure)
      }
      const expected = {
        begin: ['begin', 'release'],
        work: ['begin', 'work', 'rollback', 'release'],
        commit: ['begin', 'work', 'commit', 'rollback', 'release'],
        none: ['begin', 'work', 'commit', 'release']
      }
      assert.deepEqual(calls, expected[failAt])
    })
  }
}

for (const helper of ['executeStatementTransaction', 'executeTransaction']) {
  for (const failAt of ['work', 'commit']) {
    test(`${helper}: rollback rejection after ${failAt} preserves original error and discards session`, async () => {
      const calls = []
      const failure = Object.assign(new Error(`injected ${failAt} failure`), { code: 'ORIGINAL' })
      const rollbackFailure = Object.assign(new Error('injected rollback failure'), { code: 'ROLLBACK_FAILED' })
      const step = async (name) => {
        calls.push(name)
        if (name === failAt) throw failure
        if (name === 'rollback') throw rollbackFailure
      }
      const connection = {
        beginTransaction: () => step('begin'),
        query: async () => { await step('work'); return [['result']] },
        commit: () => step('commit'),
        rollback: () => step('rollback'),
        release: () => calls.push('release'),
        destroy: () => calls.push('destroy')
      }
      const helpers = load(() => 'direct', async () => {}, () => ({ getConnection: async () => connection }))
      const run = () => helper === 'executeStatementTransaction'
        ? helpers[helper]([{ sql: 'SELECT 1' }])
        : helpers[helper](async () => { await step('work'); return 'result' })
      await assert.rejects(run(), (error) => error === failure)
      assert.deepEqual(calls, failAt === 'work'
        ? ['begin', 'work', 'rollback', 'destroy']
        : ['begin', 'work', 'commit', 'rollback', 'destroy'])
    })
  }
}
