import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'

const source = readFileSync(new URL('../server/api/payments/pay.post.ts', import.meta.url), 'utf8')
const readGuard = source.match(/sql: `\s*(SELECT COALESCE\(SUM\(r\.monto\)[\s\S]*?FOR UPDATE)\s*`/)?.[1]
const documentGuard = source.match(/SELECT \?, (\(SELECT documento FROM documentos[^\n]+FOR UPDATE\)), \?, \?,/)?.[1]
const checkArgs = (doc, o = {}) => [o.paid ?? '0.00', o.fee ?? 0, o.positive ?? 0, 'PT1', doc, '2026', o.mes ?? '1', o.normalized ?? o.mes ?? '1']

test('payment INSERT is preceded by a current, scoped balance check in the same transaction', () => {
  assert.ok(readGuard, 'missing locking balance check')
  assert.ok(documentGuard, 'missing document guard')
  assert.match(readGuard, /INTO @aurora_payment_balance_ok/)
  assert.match(readGuard, /r\.recargo = 1/)
  assert.match(readGuard, /r\.monto > 0/)
  assert.match(readGuard, /r\.matricula = \? AND r\.documento = \? AND r\.ciclo = \?/)
  assert.match(readGuard, /r\.estatus = 'Vigente' AND \(r\.mes = \? OR r\.mes = \?\)\s+FOR UPDATE/)
  assert.equal((readGuard.match(/\?/g) || []).length, checkArgs(1).length)
  assert.match(documentGuard, /AND @aurora_payment_balance_ok = 1 FOR UPDATE/)
  assert.ok(source.indexOf('SELECT matricula FROM base WHERE matricula = ? FOR UPDATE') < source.indexOf(readGuard))
  assert.ok(source.indexOf('SELECT documento FROM documentos WHERE documento = ? FOR UPDATE') < source.indexOf(readGuard))
  assert.ok(source.indexOf(readGuard) < source.indexOf(documentGuard))
  assert.match(source, /WHERE exact_attempt\.folio IS NULL AND mismatched_attempt\.folio IS NULL/)
  assert.match(source, /code === 'ER_BAD_NULL_ERROR'/)
})

test('MySQL: independent concurrent attempts, replay, partial payments, scope and batch rollback', { skip: !process.env.MYSQL_TEST_URL }, async t => {
  assert.ok(readGuard && documentGuard)
  const mysql = (await import('mysql2/promise')).default
  const pool = mysql.createPool(process.env.MYSQL_TEST_URL)
  const schema = 'aur01_' + randomUUID().replaceAll('-', '')
  t.after(async () => { try { await pool.query('DROP DATABASE IF EXISTS ' + schema) } finally { await pool.end() } })
  await pool.query('CREATE DATABASE ' + schema)
  const setup = await pool.getConnection()
  try {
    await setup.query('USE ' + schema)
    await setup.query('CREATE TABLE base (matricula VARCHAR(32) PRIMARY KEY) ENGINE=InnoDB')
    await setup.query('CREATE TABLE documentos (documento INT PRIMARY KEY, plazo VARCHAR(20), meses VARCHAR(20), montoFinal DECIMAL(65,2), estatus VARCHAR(20)) ENGINE=InnoDB')
    await setup.query('CREATE TABLE referenciasdepago (folio INT AUTO_INCREMENT PRIMARY KEY, matricula VARCHAR(32), documento INT NOT NULL, mes VARCHAR(20), ciclo VARCHAR(20), monto DECIMAL(65,2), recargo TINYINT, estatus VARCHAR(20), referencia VARCHAR(100), INDEX payment_scope(matricula, documento, ciclo, estatus, mes)) ENGINE=InnoDB')
    await setup.query("INSERT INTO base VALUES ('PT1')")
    await setup.query("INSERT INTO documentos VALUES (1,'1,2','2',1000,'Activo'),(2,'1,2','2',1000,'Activo'),(3,'1,2','2',1000,'Activo'),(4,'1,2','2',1000,'Activo')")
    await setup.query("INSERT INTO referenciasdepago (matricula,documento,mes,ciclo,monto,recargo,estatus,referencia) VALUES ('PT1',4,'1','2026',500,1,'Cancelada','cancelled'),('PT1',4,'2','2026',500,1,'Vigente','other-month'),('PT2',4,'1','2026',500,1,'Vigente','other-student'),('PT1',4,'1','2025',500,1,'Vigente','other-cycle')")
  } finally { setup.release() }
  const tx = async rows => {
    const c = await pool.getConnection()
    try {
      await c.query('USE ' + schema)
      await c.query("SET SESSION sql_mode = 'STRICT_TRANS_TABLES'")
      await c.beginTransaction()
      await c.query('SELECT matricula FROM base WHERE matricula = ? FOR UPDATE', ['PT1'])
      for (const [doc, ref, o = {}] of rows) {
        await c.query('SELECT documento FROM documentos WHERE documento = ? FOR UPDATE', [doc])
        await c.query(readGuard, checkArgs(doc, o))
        await c.query(`INSERT INTO referenciasdepago (matricula,documento,mes,ciclo,monto,recargo,estatus,referencia)
          SELECT ?, ${documentGuard}, ?, ?, ?, ?, 'Vigente', ?
          FROM (SELECT 1 AS marker) payment_guard
          LEFT JOIN referenciasdepago exact_attempt ON exact_attempt.ciclo = ? AND exact_attempt.matricula = ? AND exact_attempt.referencia = ?
          WHERE exact_attempt.folio IS NULL`,
        ['PT1',doc,'1,2','2',1000,o.mes ?? '1','2026',o.amount ?? 1000,o.recargo ?? 0,ref,'2026','PT1',ref])
      }
      await c.commit()
    } catch (e) { await c.rollback(); throw e } finally { c.release() }
  }
  const race = await Promise.allSettled([tx([[1,'first']]), tx([[1,'second']])])
  assert.equal(race.filter(r => r.status === 'fulfilled').length, 1)
  assert.equal(race.find(r => r.status === 'rejected')?.reason.code, 'ER_BAD_NULL_ERROR')
  await tx([[1,race[0].status === 'fulfilled' ? 'first' : 'second']])
  await tx([[2,'partial',{amount: 300,recargo:1}]])
  await assert.rejects(tx([[2,'wrong-fee',{paid:'300.00',positive:1,amount:700}]]), { code:'ER_BAD_NULL_ERROR' })
  await tx([[2,'rest',{paid:'300.00',fee:1,positive:1,amount:700}]])
  await assert.rejects(tx([[3,'batch-valid'],[1,'batch-stale']]), { code:'ER_BAD_NULL_ERROR' })
  await tx([[4,'scope']])
  const [rows] = await pool.query(`SELECT documento, SUM(monto) AS paid, COUNT(*) AS count FROM ${schema}.referenciasdepago WHERE matricula='PT1' AND ciclo='2026' AND mes='1' AND estatus='Vigente' GROUP BY documento ORDER BY documento`)
  assert.deepEqual(rows.map(r => [r.documento, Number(r.paid), Number(r.count)]), [[1,1000,1],[2,1000,2],[4,1000,1]])
})
