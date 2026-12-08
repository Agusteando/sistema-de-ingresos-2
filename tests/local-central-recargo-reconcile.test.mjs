import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import vm from 'node:vm'
import mysql from 'mysql2/promise'
import ts from 'typescript'

const source = await readFile(new URL('../server/utils/recargo-config.ts', import.meta.url), 'utf8')
const compiled = ts.transpileModule(source.replace(/^import .*\n/gm, '').replace(/^export /gm, ''), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext }
}).outputText + '\n({ reconcileCentralRecargoPolicy, setGlobalRecargoRemovalOverride, markRecargoConceptAsService, loadRecargoPolicies })'

const loadPolicies = (dependencies) => vm.runInNewContext(compiled, {
  randomUUID, setTimeout, clearTimeout, usesLocalCentralApi: () => true,
  createError: data => Object.assign(new Error(data.message), data),
  console: { warn() {}, info() {} }, ...dependencies
})

test('a Cloud account mirrors its recargo policies in one Bridge query', async () => {
  const writes = []
  const { loadRecargoPolicies } = loadPolicies({
    usesLocalCentralApi: () => false,
    requestLocalCentralApi: () => assert.fail('Cloud must use the central database'),
    async controlEscolarCentralQuery(sql) {
      if (sql.includes('FROM conceptos')) return [{ id: 7 }, { id: 8, eventual: 'yes' }]
      return [
        { concepto_id: 7, activo: 1, porcentaje: 13.5, dia_limite: 16, version: 9 },
        { concepto_id: 8, activo: 1, porcentaje: 11, dia_limite: 17, version: 4 },
      ]
    },
    async query(sql, params) {
      if (sql.startsWith('INSERT')) writes.push({ sql, params: Array.from(params) })
      return []
    }
  })

  const policies = await loadRecargoPolicies([7, 8, 7])
  assert.equal(policies.get(7).porcentaje, 13.5)
  assert.equal(policies.get(7).diaLimite, 16)
  assert.equal(policies.get(8).activo, false)
  assert.equal(writes.length, 1)
  assert.deepEqual(writes[0].params.slice(0, 6), [7, 1, 0, 13.5, 16, 9])
  assert.deepEqual(writes[0].params.slice(9, 15), [8, 0, 0, 11, 17, 4])
  assert.equal((writes[0].sql.match(/\?/g) || []).length, writes[0].params.length)
})

test('batch mirroring still preserves pending and newer Aurora Local policies', async () => {
  const writes = []
  const central = [7, 8].map(conceptoId => ({
    conceptoId, activo: true, esServicio: false, porcentaje: 10,
    diaLimite: 12, version: 2, updatedAt: null, updatedBy: null
  }))
  const { loadRecargoPolicies } = loadPolicies({
    async requestLocalCentralApi(operation) {
      assert.equal(operation, 'recargoPolicies')
      return central
    },
    async query(sql) {
      if (sql.startsWith('INSERT')) {
        writes.push(sql)
        return []
      }
      if (sql.includes('WHERE pending_sync = 1') || sql.includes('FROM conceptos')) return []
      return [
        { concepto_id: 7, activo: 0, version: 3, pending_sync: 1 },
        { concepto_id: 8, activo: 0, version: 5 },
      ]
    }
  })

  const policies = await loadRecargoPolicies([7, 8])
  assert.equal(policies.get(7).pendingSync, true)
  assert.equal(policies.get(8).version, 5)
  assert.equal(writes.length, 1)
  assert.match(writes[0], /activo = IF\(pending_sync = 1 OR version > VALUES\(version\), activo, VALUES\(activo\)\)/)
})

test('a Cloud account can respond while its Bridge mirror is still waiting', { timeout: 3000 }, async () => {
  const deferred = []
  const reads = []
  let mirrorSql = ''
  let mirrorRun
  let finishMirror
  const waiting = new Promise(resolve => { finishMirror = resolve })
  const { loadRecargoPolicies } = loadPolicies({
    usesLocalCentralApi: () => false,
    async controlEscolarCentralQuery(sql) {
      return sql.includes('FROM conceptos') ? [{ id: 7 }] : [
        { concepto_id: 7, activo: 1, porcentaje: 13.5, dia_limite: 16, version: 9 },
      ]
    },
    async query(sql) {
      if (sql.startsWith('INSERT')) {
        mirrorSql = sql
        await waiting
      } else {
        reads.push(sql)
      }
      return []
    }
  })

  const response = loadRecargoPolicies([7], { deferMirror: work => deferred.push(work) })
  try {
    const policies = await Promise.race([response, new Promise(resolve => setImmediate(() => resolve(null)))])
    assert.ok(policies, 'A blocked mirror must not hold the account response')
    assert.equal(policies.get(7).porcentaje, 13.5)
    assert.equal(policies.get(7).source, 'central')
    assert.equal(reads.length, 1)
    assert.match(reads[0], /WHERE pending_sync = 1/)
    assert.equal(deferred.length, 1)
    assert.equal(mirrorSql, '')
    mirrorRun = deferred[0]()
    assert.match(mirrorSql, /IF\(pending_sync = 1 OR version > VALUES\(version\)/)
  } finally {
    finishMirror()
    await response
    await mirrorRun
  }
})

test('a Cloud account still reads the Bridge when central policies are unavailable', async () => {
  const { loadRecargoPolicies } = loadPolicies({
    usesLocalCentralApi: () => false,
    async controlEscolarCentralQuery() { throw new Error('Central unavailable') },
    async query(sql) {
      if (sql.includes('WHERE pending_sync = 1')) return []
      if (sql.includes('FROM conceptos')) return [{ id: 7 }]
      return [{ concepto_id: 7, activo: 1, porcentaje: 12, dia_limite: 18, version: 4 }]
    }
  })

  const policies = await loadRecargoPolicies([7], { deferMirror: () => assert.fail('No central policy to mirror') })
  assert.equal(policies.get(7).source, 'bridge')
  assert.equal(policies.get(7).porcentaje, 12)
  assert.equal(policies.get(7).diaLimite, 18)
})

test('an offline global edit is durable and the HTTPS request never asserts actor or policy values', async () => {
  let row
  const order = []
  const api = loadPolicies({
    controlEscolarCentralQuery: () => assert.fail('HTTPS mode attempted remote SQL'),
    async requestLocalCentralApi(operation, body) {
      order.push(operation)
      if (operation === 'recargoGlobal') return { version: 7 }
      assert.deepEqual({ ...body }, { conceptoId: 0, token: row.token })
      throw new Error('HTTPS disappeared after local write')
    },
    async query(sql, args) {
      if (sql.startsWith('INSERT')) {
        order.push('local-write')
        assert.equal(args[7], 7)
        assert.equal(args[8], 7)
        row = { concepto_id: 0, activo: args[1], pending_sync: 1, token: args[6], updated_by: args[5] }
        return { affectedRows: 1 }
      }
      return [row]
    }
  })
  const saved = await api.setGlobalRecargoRemovalOverride({ enabled: true, updatedBy: 'fixture@example.test' })
  assert.deepEqual(order, ['recargoGlobal', 'local-write', 'recargoReconcile'])
  assert.equal(saved.allowRemovalAnyTime, true)
  assert.equal(saved.pendingSync, true)
})

test('an acknowledgement only clears its own local edition', async () => {
  let newToken
  let latest
  const api = loadPolicies({
    controlEscolarCentralQuery: () => assert.fail('HTTPS mode attempted remote SQL'),
    async requestLocalCentralApi(operation, request) {
      assert.equal(operation, 'recargoReconcile')
      assert.equal(request.token, newToken)
      newToken = randomUUID()
      return { conceptoId: 17, activo: true, esServicio: true, porcentaje: 10, diaLimite: 12, version: 4, source: 'central' }
    },
    async query(sql, args) {
      if (sql.startsWith('INSERT')) {
        newToken = args[6]
        latest = { concepto_id: 17, activo: 1, es_servicio: 1, pending_sync: 1, version: 5 }
        return { affectedRows: 1 }
      }
      if (sql.startsWith('UPDATE')) {
        assert.match(sql, /WHERE concepto_id = \? AND pending_sync = 1 AND sync_token = \?/)
        assert.notEqual(args.at(-1), newToken)
        return { affectedRows: 0 }
      }
      return [latest]
    }
  })
  const saved = await api.markRecargoConceptAsService({ conceptoId: 17 })
  assert.equal(saved.pendingSync, true)
  assert.equal(saved.version, 5)
})

test('MySQL keeps newer recargo versions and existing percentages intact', async context => {
  const port = Number(process.env.AURORA_STOCK_TEST_MYSQL_PORT)
  if (!port) return context.skip('MySQL is provided by the Aurora HTTPS workflow')
  const pool = mysql.createPool({
    host: '127.0.0.1', port, user: 'aurora_contract', password: 'aurora-contract-fixture', database: 'aurora_stock_contract'
  })
  context.after(() => pool.end())
  const schema = await readFile(new URL('../server/utils/db.ts', import.meta.url), 'utf8')
  const ddl = schema.match(/CREATE TABLE IF NOT EXISTS concepto_recargo_config \([\s\S]+?\) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;/)?.[0]
  assert.ok(ddl)
  await pool.query(ddl)
  await pool.query('CREATE TABLE conceptos (id INT PRIMARY KEY, eventual VARCHAR(16) NULL)')
  await pool.query("INSERT INTO conceptos VALUES (17, '0'), (19, 'yes')")
  await pool.query('INSERT INTO concepto_recargo_config (concepto_id, activo, porcentaje, dia_limite, version) VALUES (0, 0, 10, 12, 7), (17, 1, 13.5, 16, 9)')
  const { reconcileCentralRecargoPolicy: reconcile } = loadPolicies({
    controlEscolarCentralQuery: async (sql, args) => (await pool.query(sql, args))[0]
  })

  const global = { id: 0, active: true, service: false, expectedVersion: 7, actor: 'fixture@example.test' }
  const first = await reconcile(global)
  assert.equal(first.version, 8)
  assert.equal((await reconcile(global)).version, 8)
  await assert.rejects(reconcile({ ...global, active: false }), { statusCode: 409 })
  assert.equal((await reconcile({ ...global, active: false, expectedVersion: 8 })).version, 9)
  await assert.rejects(reconcile(global), { statusCode: 409 })

  const service = { ...global, id: 17, service: true, expectedVersion: null }
  const saved = await reconcile(service)
  assert.equal(saved.version, 10)
  assert.equal(saved.porcentaje, 13.5)
  assert.equal(saved.diaLimite, 16)
  assert.equal((await reconcile({ ...service, service: false })).esServicio, true)
  assert.equal((await reconcile(service)).version, 10)
  await assert.rejects(reconcile({ ...service, id: 19 }), { statusCode: 409 })
})
