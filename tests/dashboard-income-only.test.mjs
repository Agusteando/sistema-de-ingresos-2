import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createContext, runInContext } from 'node:vm'
import ts from 'typescript'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const route = read('../server/api/dashboard/kpis.get.ts')
const helpers = ['../shared/utils/ciclo.ts','../shared/utils/grado.ts']
  .map(path => read(path).replace(/^import .*$/gm, '').replace(/\bexport\s+/g,'')).join('\n')
const load = (sqlQuery, params, plantel, calls) => {
  const context = createContext({
    defineEventHandler: handler => handler,
    getQuery: () => params,
    runWithBridgeAgentId: async (agent, callback) => {
      assert.equal(agent, 'fixture-agent')
      return callback()
    },
    query: async (sql, args) => { calls.push({sql,args:Array.from(args)}); return sqlQuery(sql,args) },
    // Old handler's unused paths are represented for the red regression.
    parseEnrollmentConceptIds: () => [],
    previousCicloKey: () => '2025',
    getHistoricalEnrollmentConceptEvidence: async () => new Map(),
    resolveTipoIngreso: () => ({value:'externo'})
  })
  const input = helpers + '\n' + route.replace(/^import .*$/gm,'').replace('export default','globalThis.handler =')
  runInContext(ts.transpile(input,{target:ts.ScriptTarget.ES2022}),context)
  return () => context.handler({context:{dbBridgeAgentId:'fixture-agent',user:{active_plantel:plantel}}})
}

test('dashboard runs only the existing income query; legacy query parameters remain harmless', async () => {
  const calls=[]
  const result = await load(async (sql) => sql.includes('SELECT r.monto') ? [
    {monto:'100.50',gradoBase:'primero',cicloBase:'2026',nivelBase:'Primaria',plantel:'PT'},
    {monto:'25',gradoBase:'segundo',cicloBase:'2026',nivelBase:'Primaria',plantel:'PT'},
    {monto:'900',gradoBase:'sexto',cicloBase:'2025',nivelBase:'Primaria',plantel:'PT'},
  ] : [], {ciclo:'2026-2027',concepts:'10,20',tipoConcepts:'20'}, 'PT', calls)()
  assert.equal(calls.length,1,'unused enrollment and concept queries must not run')
  assert.equal(result.ingresosMes,125.5)
  assert.deepEqual(Object.keys(result),['ingresosMes'])
  assert.deepEqual(calls[0].args,['2026','PT','ST','PREET','CT'])
  assert.match(calls[0].sql,/r\.estatus = 'Vigente' AND COALESCE\(r\.depurado, 0\) = 0 AND MONTH\(r\.fecha\) = MONTH\(CURRENT_DATE\(\)\)/)
  assert.match(calls[0].sql,/LEFT JOIN base A ON A\.matricula = r\.matricula/)
  assert.match(calls[0].sql,/COALESCE\(A\.plantel, r\.plantel\) IN \(\?,\?,\?,\?\)/)
})

test('dashboard consumer reads income; enrollment cards and filters use student roster', () => {
  const page = read('../pages/index.vue')
  const start = page.indexOf("const res = await $fetch('/api/dashboard/kpis'")
  assert.ok(start>=0)
  const consumer = page.slice(start,page.indexOf('} catch',start))
  assert.match(consumer,/res\?\.ingresosMes/)
  assert.doesNotMatch(consumer,/res\??\.(totalAlumnos|internos|externos|conceptosActivos)/)
  assert.match(page,/const kpiCounts = computed\(\(\) => \{[\s\S]*?students\.value\.forEach\(s => \{[\s\S]*?if \(isEnrolled\(s\)\)/)
  assert.match(page,/if \(activeFilter\.value === 'internos'\) return isEnrolled\(student\) && resolveStudentTipoIngreso\(student\)\.value === 'interno'/)
})

test('empty income and real database failures preserve original behavior', async () => {
  const calls=[]
  const result=await load(async()=>[],{ciclo:'2026'},'GLOBAL',calls)()
  assert.equal(result.ingresosMes,0)
  assert.equal(calls.length,1)
  assert.deepEqual(calls[0].args,['2026'])
  assert.doesNotMatch(calls[0].sql,/COALESCE\(A\.plantel, r\.plantel\) IN/)
  const failure=Error('database unavailable')
  await assert.rejects(load(async()=>{throw failure},{ciclo:'2026'},'GLOBAL',[])(),e=>e===failure)
})

test('real MySQL: monthly income retains cycle, vigente, depurado, month and projected campus semantics', {skip:!process.env.MYSQL_TEST_URL}, async () => {
  const url = new URL(process.env.MYSQL_TEST_URL)
  assert.ok(['127.0.0.1','localhost','::1','[::1]'].includes(url.hostname),'Use an isolated local fixture')
  const {createConnection}=await import('mysql2/promise')
  const db=await createConnection(process.env.MYSQL_TEST_URL)
  const schema='aur05_fixture_'+process.pid+'_'+Date.now()
  try {
    await db.query('CREATE DATABASE '+schema)
    await db.query('USE '+schema)
    await db.query('CREATE TABLE base (matricula VARCHAR(40) PRIMARY KEY, grado VARCHAR(20), ciclo VARCHAR(10), nivel VARCHAR(20), plantel VARCHAR(10))')
    await db.query('CREATE TABLE referenciasdepago (matricula VARCHAR(40), monto DECIMAL(15,2), ciclo VARCHAR(10), estatus VARCHAR(20), depurado INT NULL, fecha DATE, plantel VARCHAR(10))')
    await db.query("INSERT INTO base VALUES ('pt','primero','2026','Primaria','PT'),('promoted','sexto','2025','Primaria','PT'),('st','primero','2026','Secundaria','ST'),('pm','segundo','2026','Primaria','PM'),('future','primero','2027','Primaria','PT'),('graduate','tercero','2025','Secundaria','ST')")
    for(const [matricula,amount,cycle,status,depurado,date,plantel] of [
      ['pt',100,'2026','Vigente',0,'CURRENT_DATE()','PT'],
      ['pt',25,'2026','Vigente',null,'CURRENT_DATE()','PT'],
      ['pt',7,'2026','Vigente',0,'DATE_SUB(CURRENT_DATE(), INTERVAL 1 YEAR)','PT'],
      ['missing',12,'2026','Vigente',0,'CURRENT_DATE()','PT'],
      ['promoted',200,'2026','Vigente',0,'CURRENT_DATE()','PT'],
      ['st',80,'2026','Vigente',0,'CURRENT_DATE()','ST'],
      ['pm',50,'2026','Vigente',0,'CURRENT_DATE()','PM'],
      ['future',400,'2026','Vigente',0,'CURRENT_DATE()','PT'],
      ['graduate',500,'2026','Vigente',0,'CURRENT_DATE()','ST'],
      ['pt',1000,'2025','Vigente',0,'CURRENT_DATE()','PT'],
      ['pt',1000,'2026','Cancelado',0,'CURRENT_DATE()','PT'],
      ['pt',1000,'2026','Vigente',1,'CURRENT_DATE()','PT'],
      ['pt',1000,'2026','Vigente',0,'DATE_SUB(CURRENT_DATE(), INTERVAL 1 MONTH)','PT']
    ]) await db.query('INSERT INTO referenciasdepago VALUES (?,?,?,?,?,'+date+',?)',[matricula,amount,cycle,status,depurado,plantel])
    for(const [plantel,expected] of [['PT',144],['ST',280],['PM',50],['GLOBAL',474]]){
      const calls=[]
      const result=await load(async(sql,args)=>(await db.query(sql,args))[0],{ciclo:'2026'},plantel,calls)()
      assert.equal(result.ingresosMes,expected,plantel)
      assert.equal(calls.length,1,plantel)
    }
  }finally{
    await db.query('DROP DATABASE IF EXISTS '+schema)
    await db.end()
  }
})
