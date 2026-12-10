import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { stripTypeScriptTypes } from 'node:module'
import { test } from 'node:test'
import { DatabaseSync } from 'node:sqlite'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const source = read('../server/api/payments/pay.post.ts')
const start = source.indexOf('    const mesNumber = toMesNumber(mes)')
const end = source.indexOf('    const storedPaymentConcept =', start)
assert.ok(start >= 0 && end > start)
const block = source.slice(start, end)
const lookupSql = block.match(/query<any\[\]>\(`([\s\S]*?)`\s*,/)?.[1]
assert.ok(lookupSql)

const monthSource = read('../shared/utils/documentMonths.ts')
const parseDocumentMonths = new Function(stripTypeScriptTypes(monthSource.slice(
  monthSource.indexOf('const normalizeMonthNumbers'),
  monthSource.indexOf('export const documentMonthsFromStart')
).replace('export const', 'const')) + ';return parseDocumentMonths')()
const toMesNumber = new Function(stripTypeScriptTypes(source.slice(
  source.indexOf('const toMesNumber ='), source.indexOf('const normalizePaymentDate')
)) + ';return toMesNumber')()
const truthyFlag = new Function(stripTypeScriptTypes(source.match(/^const truthyFlag = .*$/m)[0]) + ';return truthyFlag')()
const lookup = new Function('query', 'toMesNumber', 'truthyFlag', 'parseDocumentMonths', 'createError',
  'documento', 'matricula', 'cicloKey', 'mes',
  'return (async()=>{' + block.replaceAll('query<any[]>', 'query') + 'return {doc,period};})()')
const invoke = (query, documento, matricula, ciclo, mes) => lookup(query, toMesNumber, truthyFlag,
  parseDocumentMonths, options => Object.assign(new Error(options.message), options),
  documento, matricula, ciclo, mes)

// Baseline SQL from the two original reads; compare fields, types, nulls and
// selected period exactly, not just count or aggregate.
const originalDocument = `SELECT documento, matricula, costo, montoFinal, meses, plazo, beca, ciclo, concepto, conceptoNombre, eventual, estatus
  FROM documentos WHERE documento = ? AND matricula = ? AND ciclo = ? AND estatus = 'Activo' LIMIT 1`
const originalPeriod = `SELECT id, documento, start_mes, end_mes, concepto_id, conceptoNombre, costo, montoFinal, accion, estatus
  FROM documento_concepto_periodos WHERE documento = ? AND estatus = 'Activo'
    AND start_mes <= ? AND (end_mes IS NULL OR end_mes >= ?)
  ORDER BY start_mes DESC, id DESC LIMIT 1`
const documentDdl = `CREATE TABLE documentos (documento INT PRIMARY KEY, matricula VARCHAR(64), costo DECIMAL(65,2),
  montoFinal DECIMAL(65,2), meses VARCHAR(20), plazo VARCHAR(100), beca VARCHAR(255), ciclo VARCHAR(20),
  concepto INT, conceptoNombre VARCHAR(255), eventual INT, estatus VARCHAR(30))`
const periodDdl = `CREATE TABLE documento_concepto_periodos (id INT PRIMARY KEY, documento INT NOT NULL, start_mes INT NOT NULL,
  end_mes INT, concepto_id INT, conceptoNombre VARCHAR(255), costo DECIMAL(65,2), montoFinal DECIMAL(65,2),
  accion VARCHAR(30), estatus VARCHAR(30))`
const documents = [
  [11, 'PT1', 1200, null, '12', '12', '0', '2026', 9, 'Base', 0, 'Activo'],
  [12, 'PT1', 0, 0, '1', '1', '0', '2026', 9, 'Eventual', 1, 'Activo'],
  [13, 'PT2', 100, null, '12', '12', '0', '2026', 9, 'Other student', 0, 'Activo'],
  [14, 'PT1', 100, null, '12', '12', '0', '2025', 9, 'Other cycle', 0, 'Activo'],
  [15, 'PT1', 100, null, '12', '12', '0', '2026', 9, 'Inactive', 0, 'Cancelado'],
  [16, 'PT1', 100, null, '12', '12', '0', '2026', 9, 'No periods', 0, 'Activo'],
  [18, 'PT1', 100, null, '3', '[1,3]', '0', '2026', 9, 'JSON months', 0, 'Activo']
]
const periods = [
  [1,11,2,null,10,'Open',100,null,'cambio','Activo'],
  [2,11,3,5,11,'Tie low',200,0,'cambio','Activo'],
  [3,11,3,5,null,null,null,null,'cancelacion','Activo'],
  [4,11,3,5,12,'Inactive',300,300,'cambio','Inactivo'],
  [5,11,7,7,13,'One month',400,0,'cambio','Activo'],
  [6,12,1,null,14,'Eventual',null,null,'cambio','Activo'],
  [7,13,1,null,15,'Other',null,null,'cambio','Activo'],
  [8,11,9,12,0,'Zero',0,0,'cambio','Activo']
]
const seed = async query => {
  for (const row of documents) await query('INSERT INTO documentos VALUES (?,?,?,?,?,?,?,?,?,?,?,?)', row)
  for (const row of periods) await query('INSERT INTO documento_concepto_periodos VALUES (?,?,?,?,?,?,?,?,?,?)', row)
}
const plain = value => value == null ? value : { ...value }
const parity = async query => {
  let combinations = 0
  for (let documento = 11; documento <= 17; documento++) {
    for (const matricula of ['PT1','PT2']) for (const ciclo of ['2026','2025']) for (let month = 1; month <= 12; month++) {
      const [doc] = await query(originalDocument, [documento, matricula, ciclo])
      const [period] = doc ? await query(originalPeriod, [documento, month, month]) : []
      let calls = 0
      const run = () => invoke(async (sql, params) => {
        calls++
        assert.equal(sql, lookupSql)
        assert.deepEqual(params, [documento, month, month, documento, matricula, ciclo])
        return await query(sql, params)
      }, documento, matricula, ciclo, String(month))
      if (!doc) await assert.rejects(run(), {statusCode:409,message:'El pago contiene un documento que no existe para este alumno.'})
      else {
        const actual = await run()
        assert.deepEqual(plain(actual.doc), plain(doc))
        assert.deepEqual(plain(actual.period), plain(period))
      }
      assert.equal(calls, 1)
      combinations++
    }
  }
  assert.equal(combinations, 336)
}
const sqliteQuery = db => async (sql, params = []) => {
  const stmt = db.prepare(sql)
  return /^\s*SELECT/i.test(sql) ? stmt.all(...params) : stmt.run(...params)
}

test('one read per document/period; original payment protections stay downstream', () => {
  assert.equal((block.match(/await query<any\[\]>/g) || []).length, 1)
  assert.match(lookupSql, /ORDER BY candidate\.start_mes DESC, candidate\.id DESC\s+LIMIT 1/)
  assert.ok(source.indexOf('const storedPaymentConcept =') < source.indexOf('const pagosDelMes ='))
  assert.match(source, /SELECT documento FROM documentos WHERE documento = \? FOR UPDATE/)
  assert.match(source, /INTO @aurora_payment_balance_ok/)
  assert.match(source, /WHERE exact_attempt\.folio IS NULL AND mismatched_attempt\.folio IS NULL/)
  assert.match(source, /results = await executeStatementTransaction<any>\(statements\)/)
})

test('SQLite fixture: 336 baseline SQL comparisons, error precedence, raw month normalization, nulls', async () => {
  const db = new DatabaseSync(':memory:')
  try {
    db.exec(documentDdl)
    db.exec(periodDdl)
    db.exec('CREATE INDEX idx_documento_periodo ON documento_concepto_periodos(documento,start_mes,end_mes,estatus)')
    const query = sqliteQuery(db)
    await seed(query)
    await parity(query)
    await assert.rejects(invoke(query, 18, 'PT1', '2026', '2'), {statusCode:409,message:'El pago apunta a un mes que no pertenece a este documento.'})
    assert.equal((await invoke(query, 12, 'PT1', '2026', 'ev')).period.id, 6)
    assert.equal((await invoke(query, 11, 'PT1', '2026', '03')).period.accion, 'cancelacion')
    assert.equal((await invoke(query, 11, 'PT1', '2026', '01')).period, undefined)
    assert.equal((await invoke(query, 11, 'PT1', '2026', '7')).period.montoFinal, 0)
    const failure = new Error('Bridge read failed')
    await assert.rejects(invoke(async () => { throw failure }, 11, 'PT1', '2026', '2'), e => e === failure)
  } finally { db.close() }
})

// Only use an isolated test MySQL server. This creates and drops a temporary
// schema, never reads or mutates actual student/payment tables.
test('MySQL: exact result parity on DECIMAL and real period schema', {skip: !process.env.MYSQL_TEST_URL}, async () => {
  const mysql = (await import('mysql2/promise')).default
  const pool = mysql.createPool(process.env.MYSQL_TEST_URL)
  const schema = 'aur13_' + randomUUID().replaceAll('-', '')
  let created = false
  let conn
  try {
    await pool.query('CREATE DATABASE ' + schema)
    created = true
    conn = await pool.getConnection()
    await conn.query('USE ' + schema)
    await conn.query(documentDdl + ' ENGINE=InnoDB')
    const ddl = read('../server/utils/db.ts').match(/CREATE TABLE IF NOT EXISTS documento_concepto_periodos \([\s\S]*?\) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;/)?.[0]
    assert.ok(ddl)
    await conn.query(ddl)
    const query = async (sql, params = []) => {
      const sqlWithColumns = sql.startsWith('INSERT INTO documento_concepto_periodos VALUES')
        ? sql.replace('periodos VALUES','periodos (id,documento,start_mes,end_mes,concepto_id,conceptoNombre,costo,montoFinal,accion,estatus) VALUES')
        : sql
      return (await conn.query(sqlWithColumns, params))[0]
    }
    await seed(query)
    await parity(query)
  } finally {
    conn?.release()
    try { if (created) await pool.query('DROP DATABASE ' + schema) } finally { await pool.end() }
  }
})
