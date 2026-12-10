import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

const source = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const helperPath = '../server/utils/financial-enrollment-evidence-sql.ts'
const loadHelper = async () => import('data:text/javascript;base64,' + Buffer.from(
  ts.transpileModule(source(helperPath), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
).toString('base64'))

// Anonymized fixture shapes from the 21 reported production candidates. No student
// identifiers or payment references. The final row represents the unchanged change period.
const observed = [
  [2,820,2,0,820,0], [2,560,2,0,560,0], [2,560,2,0,560,0],
  [2,560,2,0,560,0], [2,560,2,0,560,0], [2,560,2,0,560,0],
  [2,560,2,0,560,0], [2,820,4,1804,2460,1640], [2,560,4,616,1680,1120],
  [2,560,4,616,1680,1120], [2,930,3,465,1860,930], [2,960,3,480,1920,960],
  [2,560,2,0,560,0], [2,560,2,0,560,0], [2,1120,2,0,1120,0],
  [2,280,3,280,560,280], [2,186,3,186,372,186], [3,820,4,820,7380,7380,'cambio'],
  [3,930,3,0,1860,0], [3,1120,3,0,2240,0], [3,600,4,300,1800,600]
]

const localUrl = process.env.MYSQL_TEST_URL
test('AUR-02: real MySQL charge/evidence parity for 21 observed cases and legacy controls', { skip: !localUrl }, async () => {
  const url = new URL(localUrl)
  assert.ok(['127.0.0.1','localhost','::1','[::1]'].includes(url.hostname), 'Use a local isolated fixture database only')
  const { createConnection } = await import('mysql2/promise')
  const db = await createConnection(localUrl)
  const schema = 'aur02_fixture_' + process.pid + '_' + Date.now()
  const { financialDocumentMonthPredicate, financialEnrollmentEvidenceJoins } = await loadHelper()
  try {
    await db.query('CREATE DATABASE ' + schema)
    await db.query('USE ' + schema)
    await db.query('CREATE TABLE base (matricula VARCHAR(40) PRIMARY KEY)')
    await db.query("CREATE TABLE documentos (documento INT PRIMARY KEY, matricula VARCHAR(40), ciclo VARCHAR(20), estatus VARCHAR(20), plazo VARCHAR(80), meses VARCHAR(20), eventual VARCHAR(20), concepto INT, conceptoNombre VARCHAR(80), montoFinal DECIMAL(15,2), beca DECIMAL(10,2), costo DECIMAL(15,2))")
    await db.query("CREATE TABLE documento_concepto_periodos (id INT AUTO_INCREMENT PRIMARY KEY, documento INT, estatus VARCHAR(20), start_mes INT, end_mes INT NULL, accion VARCHAR(20), concepto_id INT, conceptoNombre VARCHAR(80), montoFinal DECIMAL(15,2), costo DECIMAL(15,2))")
    await db.query("CREATE TABLE referenciasdepago (documento INT, matricula VARCHAR(40), ciclo VARCHAR(20), estatus VARCHAR(20), mes VARCHAR(20), monto DECIMAL(15,2), concepto INT, conceptoNombre VARCHAR(80))")
    const expected = new Map()
    const seed = async (id, {plazo, meses, eventual='0', amount, cancellation, action='cancelacion', paid=0, old, next, paymentMonth='2', previous=false, ids}) => {
      const matricula = 'fixture-' + id
      await db.query('INSERT INTO base VALUES (?)',[matricula])
      await db.query('INSERT INTO documentos VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [id,matricula,previous?'2025':'2026','Activo',plazo,meses,eventual,10,'Original',amount,0,amount])
      if (cancellation) await db.query("INSERT INTO documento_concepto_periodos (documento,estatus,start_mes,end_mes,accion,concepto_id,conceptoNombre,montoFinal,costo) VALUES (?, 'Activo', ?, NULL, ?, ?, ?, ?, ?)", [id,cancellation,action,action==='cambio'?20:10,action==='cambio'?'Cambio':'Original',amount,amount])
      if (paid) await db.query("INSERT INTO referenciasdepago VALUES (?, ?, '2026', 'Vigente', ?, ?, 10, 'Original')", [id,matricula,paymentMonth,paid])
      expected.set(matricula,{old,next,paid,ids:ids??(next===0?null:'10'),previous})
    }
    for (let i=0;i<observed.length;i++) {
      const [start,amount,cancellation,paid,old,next,action] = observed[i]
      await seed(i+1,{plazo:Array.from({length:12-start},(_,n)=>start+n).join(','),meses:String(12-start),amount,cancellation,action,paid,old,next,paymentMonth:String(start),ids:action==='cambio'?'10|20':undefined})
    }
    // Valid sparse and ordinary schedules, ambiguous and malformed formats,
    // eventual flags, missing plazo, and count disagreement: preserve fallback.
    const controls = [
      {plazo:'1,2,3',meses:'3',amount:100,cancellation:3,old:200,next:200},
      {plazo:'2,3,4',meses:'3',amount:100,old:300,next:300},
      {plazo:'2,4,6',meses:'3',amount:100,cancellation:4,old:300,next:100},
      {plazo:'4',meses:'1',amount:100,cancellation:4,old:100,next:100},
      {plazo:'[2,3,4]',meses:'3',amount:100,cancellation:2,old:100,next:100},
      {plazo:'2,2,4',meses:'3',amount:100,cancellation:2,old:100,next:100},
      {plazo:'4,2,3',meses:'3',amount:100,cancellation:2,old:100,next:100},
      {plazo:'2,3,13',meses:'3',amount:100,cancellation:2,old:100,next:100},
      {plazo:'2,3,4',meses:'2',amount:100,cancellation:2,old:100,next:100},
      {plazo:'2,3,4',meses:'3',eventual:'1',amount:100,cancellation:2,old:100,next:100},
      {plazo:'2,3,4',meses:'3',eventual:'on',amount:100,cancellation:2,old:100,next:100},
      {plazo:'',meses:'3',amount:100,cancellation:2,old:100,next:100},
      {plazo:null,meses:'3',amount:100,cancellation:2,old:100,next:100},
      {plazo:'2,3,4',meses:'3',amount:100,cancellation:2,old:0,next:0,previous:true},
      {plazo:'3,4',meses:'2',amount:100,cancellation:4,action:'cambio',old:200,next:200,ids:'10|20'}
    ]
    for (let i=0;i<controls.length;i++) await seed(100+i,controls[i])
    const params = ['2026','2026','2025','2025']
    const detailed = financialEnrollmentEvidenceJoins('A')
    const idOnly = financialEnrollmentEvidenceJoins('b',false)
    const [rows] = await db.query("SELECT A.matricula, IFNULL(FCharged.saldo,0) AS cargos, IFNULL(FPaid.pagosTotal,0) AS pagos, FCharged.conceptoIdsCargados AS ids, FPrevCharged.conceptoIdsCargadosPrevios AS prev FROM base A " + detailed, params)
    const [idRows] = await db.query("SELECT b.matricula, FCharged.conceptoIdsCargados AS ids, FPrevCharged.conceptoIdsCargadosPrevios AS prev FROM base b " + idOnly, params)
    const ids = value => value == null ? null : String(value).split('|').sort().join('|')
    const byId = new Map(idRows.map(r=>[r.matricula,r]))
    assert.equal(rows.length,expected.size)
    for (const row of rows) {
      const exp = expected.get(row.matricula)
      assert.equal(Number(row.cargos),exp.next,row.matricula+' charge')
      assert.equal(Number(row.pagos),exp.paid,row.matricula+' payments')
      assert.equal(ids(row.ids),exp.ids,row.matricula+' concepts')
      assert.equal(ids(byId.get(row.matricula).ids),exp.ids,row.matricula+' ID-only parity')
      assert.equal(ids(row.prev),exp.previous?'10':null,row.matricula+' previous-cycle evidence')
      assert.equal(ids(byId.get(row.matricula).prev),ids(row.prev))
    }
    // Execute the original predicate too, checking the independent baseline
    // supplied by the read-only production comparison and every fallback.
    const legacy = detailed.replace('M ON '+financialDocumentMonthPredicate,
      "M ON M.mes <= GREATEST(1, CAST(IFNULL(NULLIF(D.meses, ''), '1') AS UNSIGNED))")
    assert.notEqual(legacy,detailed)
    const [before] = await db.query("SELECT A.matricula, IFNULL(FCharged.saldo,0) AS cargos, IFNULL(FPaid.pagosTotal,0) AS pagos FROM base A " + legacy, params)
    for (const row of before) {
      const exp = expected.get(row.matricula)
      assert.equal(Number(row.cargos), exp.old, row.matricula+' original charge')
      assert.equal(Number(row.pagos), exp.paid, row.matricula+' original payments')
    }
    const observedRows = rows.filter(r=>Number(r.matricula.split('-').at(-1))<=21)
    const changes = observedRows.filter(r=>Number(r.cargos)!==expected.get(r.matricula).old)
    assert.equal(changes.length,20)
    assert.equal(changes.reduce((sum,r)=>sum+expected.get(r.matricula).old-Number(r.cargos),0),16016)
    assert.equal(observedRows.filter(r=>Number(r.cargos)===0).length,12)
    console.log('AUR02: 21 anonymized observed shapes, 20 differences, 16016 gross reduction; 15 compatibility controls; detailed and ID-only evidence match')
  } finally {
    await db.query('DROP DATABASE IF EXISTS ' + schema)
    await db.end()
  }
})

test('both students routes use the identical guarded month predicate', async () => {
  const { financialDocumentMonthPredicate, financialEnrollmentEvidenceJoins } = await loadHelper()
  const legacyRoute = source('../server/api/students/index.ts')
  assert.match(legacyRoute,/import \{ financialDocumentMonthPredicate \} from ['"]\.\.\/\.\.\/utils\/financial-enrollment-evidence-sql['"]/)
  assert.ok(legacyRoute.includes('M ON ${financialDocumentMonthPredicate}'))
  assert.ok(financialEnrollmentEvidenceJoins('A').includes('M ON '+financialDocumentMonthPredicate))
  assert.ok(financialEnrollmentEvidenceJoins('b',false).includes('M ON '+financialDocumentMonthPredicate))
})
