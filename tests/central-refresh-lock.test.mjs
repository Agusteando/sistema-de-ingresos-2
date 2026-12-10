import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { withRefreshLock } from '../server/utils/central-refresh-lock.mjs'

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
test('busy pool waits beyond the former acquisition deadline and completes', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const m = mock()
  let resolve
  const pending = new Promise(yes => { resolve = yes })
  let state = 'waiting'
  const operation = withRefreshLock({ getConnection: () => pending }, 'name', 0, async acquired => {
    assert.equal(acquired, true)
    return 'ok'
  }).then(value => { state = value }, error => { state = error })
  try {
    await Promise.resolve()
    t.mock.timers.tick(30_000)
    for (let i = 0; i < 10; i++) await Promise.resolve()
    assert.equal(state, 'waiting')
    assert.deepEqual(m.calls, [])
  } finally {
    resolve(m.connection)
    await operation
  }
  assert.equal(state, 'ok')
  assert.equal(m.calls.at(-1), 'release')
})

test('actual acquisition failure is preserved', async () => {
  const error = Error('connection refused')
  await assert.rejects(withRefreshLock({ getConnection: async () => { throw error } }, 'name', 0, async () => {
    assert.fail('unexpected callback')
  }), e => e === error)
})

test('three refresh paths use dedicated pool and regular connection helper remains', () => {
  const read = file => readFileSync(new URL('../server/utils/' + file, import.meta.url), 'utf8')
  const central = read('control-escolar-central.ts')
  assert.match(central, /waitForConnections: true,[\s\S]*?queueLimit: 0/)
  assert.match(central, /refreshLockPool = mysql\.createPool\(\{[\s\S]*?queueLimit: 0\s*\}\)/)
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


// Optional real-MySQL verification against an isolated local fixture only.
test('real MySQL: 40 queued refreshes wait for capacity and use the separate one-slot query pool', { skip: !process.env.MYSQL_TEST_URL, timeout: 45_000 }, async () => {
  const url = new URL(process.env.MYSQL_TEST_URL)
  assert.ok(['127.0.0.1', 'localhost', '::1', '[::1]'].includes(url.hostname), 'Use an isolated local fixture')
  const { createPool } = await import('mysql2/promise')
  const options = {
    host: url.hostname.replace(/^\[|\]$/g, ''), port: Number(url.port || 3306),
    user: decodeURIComponent(url.username), password: decodeURIComponent(url.password),
    database: url.pathname.slice(1) || 'mysql',
    connectionLimit: 1, waitForConnections: true, queueLimit: 0
  }
  const locks = createPool(options)
  const data = createPool(options)
  let holder
  let pending = []
  try {
    holder = await locks.getConnection()
    let settled = 0
    pending = Array.from({ length: 40 }, (_, i) =>
      withRefreshLock(locks, 'aur04_fixture_' + process.pid, 0, async acquired => {
        assert.equal(acquired, true)
        const [rows] = await data.query('SELECT 1 AS ok')
        assert.equal(rows[0].ok, 1)
        return i
      }).then(value => { settled++; return { value } }, error => { settled++; return { error } })
    )
    await new Promise(resolve => setTimeout(resolve, 11_000))
    assert.equal(settled, 0, 'queued requests must not fail during legitimate work')
    holder.release()
    holder = undefined
    const outcomes = await Promise.all(pending)
    assert.deepEqual(outcomes, Array.from({ length: 40 }, (_, value) => ({ value })))
    const [rows] = await data.query('SELECT IS_FREE_LOCK(?) AS free', ['aur04_fixture_' + process.pid])
    assert.equal(Number(rows[0].free), 1)
  } finally {
    if (holder) holder.release()
    await Promise.allSettled(pending)
    await Promise.all([locks.end(), data.end()])
  }
})
