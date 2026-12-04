import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import vm from 'node:vm'
import mysql from 'mysql2/promise'
import ts from 'typescript'
import { reconcileStudentRestore } from '../server/utils/local-central-restore.ts'

test('MySQL keeps withdrawal restoration and audit evidence in one transaction', async context => {
  const port = Number(process.env.AURORA_STOCK_TEST_MYSQL_PORT)
  if (!port) return context.skip('MySQL is provided by the Aurora HTTPS workflow')
  const pool = mysql.createPool({
    host: '127.0.0.1', port, user: 'aurora_contract', password: 'aurora-contract-fixture', database: 'aurora_stock_contract'
  })
  context.after(() => pool.end())
  await pool.query(`CREATE TABLE matricula (
    matricula VARCHAR(64) PRIMARY KEY, plantel VARCHAR(16), baja INT, motivo_baja VARCHAR(80), updated_at DATETIME
  ) ENGINE=InnoDB`)
  await pool.query("INSERT INTO matricula VALUES ('PT001', 'PT', 1, 'Traslado', '2026-12-02 00:00:00')")
  const source = await readFile(new URL('../server/utils/student-restore-reconciliation.ts', import.meta.url), 'utf8')
  const code = ts.transpileModule(source.replace(/^import .*\n/gm, '').replace(/^export /gm, ''), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText
  const restore = vm.runInNewContext(code + '\nreconcileExistingCentralRestore', {
    reconcileStudentRestore, plantelCandidatesForProjectedScope: () => ['PT'],
    getCentralTableColumns: () => new Set(['matricula', 'plantel', 'baja', 'motivo_baja', 'updated_at']),
    async withControlEscolarCentralConnection(callback) {
      const conn = await pool.getConnection()
      try { return await callback(conn) } finally { conn.release() }
    }
  })
  const intent = { matricula: 'PT001', plantel: 'PT', requestedAt: '2026-12-03T18:00:00.000Z' }
  const evidence = { machineCampus: 'PT', reportedActor: 'fixture@example.test', requestId: 'fixture-restore', centralOnly: false }
  const read = async () => (await pool.query('SELECT baja, motivo_baja FROM matricula'))[0][0]

  await assert.rejects(restore(intent, ['PT'], evidence), { code: 'ER_NO_SUCH_TABLE' })
  assert.deepEqual(await read(), { baja: 1, motivo_baja: 'Traslado' })

  await pool.query(`CREATE TABLE control_escolar_audit_events (
    id INT PRIMARY KEY AUTO_INCREMENT, event_type VARCHAR(32), plantel VARCHAR(16), ciclo VARCHAR(16), matricula VARCHAR(64),
    actor_email VARCHAR(255), actor_name VARCHAR(255), actor_role VARCHAR(32), summary VARCHAR(80),
    source_base VARCHAR(80), source_flow VARCHAR(80), payload JSON
  ) ENGINE=InnoDB`)
  assert.equal(await restore(intent, ['PT'], evidence), 'central-reconciled')
  assert.equal(await restore(intent, ['PT'], evidence), 'already-active')
  assert.deepEqual(await read(), { baja: 0, motivo_baja: null })
  const [audit] = await pool.query('SELECT actor_email, payload FROM control_escolar_audit_events')
  assert.equal(audit.length, 1)
  assert.equal(audit[0].actor_email, evidence.reportedActor)
  assert.equal(audit[0].payload.evidence, 'transactional')
  assert.equal(audit[0].payload.requestId, 'fixture-restore')
})
