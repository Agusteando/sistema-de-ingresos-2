import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { acquireRefreshLockConnection, withRefreshLock } from '../server/utils/central-refresh-lock.mjs'

const mock = ({ acquired = 1, released = 1, acquireError, releaseError } = {}) => {
  const calls = []
  const connection = {
    async query(sql, params) {
      calls.push([sql, params])
      if (sql.includes('GET_LOCK')) {
        if (acquireError) throw acquireError
        return [[{ acquired }]]
      }
      if (releaseError) throw releaseError
      return [[{ released }]]
    },
    release() { calls.push('release') },
    destroy() { calls.push('destroy') }
  }
  return { calls, connection, pool: { getConnection: async () => connection } }
}

test('isolated lock pool permits refresh with a single-slot query pool', async () => {
  const lock = mock()
  let busy = false
  const dataPool = { async getConnection() {
    if (busy) throw Error('data pool saturated')
    busy = true
    return { release() { busy = false } }
  } }
  const old = await dataPool.getConnection()
  await assert.rejects(dataPool.getConnection(), /saturated/)
  old.release()
  assert.equal(await withRefreshLock(lock.pool, 'same-lock', 2, async acquired => {
    assert.equal(acquired, true)
    const data = await dataPool.getConnection()
    data.release()
    return 'complete'
  }), 'complete')
  assert.deepEqual(lock.calls, [
    ['SELECT GET_LOCK(?, ?) AS acquired', ['same-lock', 2]],
    ['SELECT RELEASE_LOCK(?) AS released', ['same-lock']],
    'release'
  ])
})
test('busy lock preserves skip result and releases session', async () => {
  const m = mock({ acquired: 0 })
  assert.equal(await withRefreshLock(m.pool, 'busy', 0, async acquired => acquired), false)
  assert.equal(m.calls.length, 2)
  assert.equal(m.calls.at(-1), 'release')
})
test('callback failure releases lock and preserves error', async () => {
  const m = mock()
  const error = Error('refresh failed')
  await assert.rejects(withRefreshLock(m.pool, 'name', 0, async () => { throw error }), e => e === error)
  assert.equal(m.calls.at(-1), 'release')
  assert.match(m.calls[1][0], /RELEASE_LOCK/)
})
test('GET_LOCK failure discards uncertain session without callback', async () => {
  const m = mock({ acquireError: Error('lost reply') })
  await assert.rejects(withRefreshLock(m.pool, 'name', 0, async () => { assert.fail('unexpected callback') }), /lost reply/)
  assert.equal(m.calls.at(-1), 'destroy')
})
test('failed or unconfirmed RELEASE_LOCK discards session, preserves result', async () => {
  for (const options of [{ releaseError: Error('lost reply') }, { released: null }]) {
    const m = mock(options)
    assert.equal(await withRefreshLock(m.pool, 'name', 0, async () => 'ok'), 'ok')
    assert.equal(m.calls.at(-1), 'destroy')
  }
})
test('acquisition timeout returns late session without invoking refresh', async () => {
  const m = mock()
  let resolve
  const pending = new Promise(yes => { resolve = yes })
  await assert.rejects(withRefreshLock({ getConnection: () => pending }, 'name', 0, async () => {
    assert.fail('unexpected callback')
  }, 5), { code: 'CENTRAL_REFRESH_LOCK_POOL_TIMEOUT' })
  resolve(m.connection)
  await new Promise(yes => setTimeout(yes, 0))
  assert.deepEqual(m.calls, ['release'])
})
test('pool rejection is preserved', async () => {
  const error = Error('queue full')
  await assert.rejects(acquireRefreshLockConnection({ getConnection: async () => { throw error } }), e => e === error)
})
test('three refresh paths use dedicated pool and regular connection helper remains', () => {
  const read = file => readFileSync(new URL('../server/utils/' + file, import.meta.url), 'utf8')
  const central = read('control-escolar-central.ts')
  assert.match(central, /withRefreshLock\(refreshLockPool, lockName, waitSeconds, callback\)/)
  assert.match(central, /withControlEscolarCentralConnection[\s\S]*?await getControlEscolarCentralDb\(\)\.getConnection\(\)/)
  for (const [file, args] of [
    ['control-escolar-external-snapshot-refresh.ts', 'REFRESH_LOCK_NAME, 0'],
    ['control-escolar-academic-cache.ts', 'lockKey, LOCK_WAIT_SECONDS'],
    ['talleres-snapshot.ts', 'lockName, 0']
  ]) {
    assert.ok(read(file).includes('withControlEscolarCentralRefreshLock(' + args + ', async (acquired)'))
    assert.ok(!read(file).includes('withControlEscolarCentralConnection'))
  }
})
