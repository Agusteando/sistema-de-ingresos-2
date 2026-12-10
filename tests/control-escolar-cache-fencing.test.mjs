import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createContext,runInContext} from 'node:vm'
import crypto from 'node:crypto'
import ts from 'typescript'
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8')
const source=read('../server/utils/control-escolar-cache.ts')
const ddl=read('../database/control-escolar-cache-schema.sql').split(/;\s*/).filter(s=>/CREATE TABLE/.test(s))
const scope={cicloKey:'2026',previousCiclo:'2025',enrollmentConceptIds:['10']}
const row=id=>({matricula:id,plantel:'PT',operatorEnrollmentState:'inscrito'})
const url=process.env.MYSQL_TEST_URL
function gate(){
  let open,entered
  const reached=new Promise(r=>{entered=r}), wait=new Promise(r=>{open=r})
  return {reached,open,hold:async()=>{entered();await wait}}
}
async function fixture(fn){
  const parsed=new URL(url);assert.ok(['localhost','127.0.0.1','::1','[::1]'].includes(parsed.hostname))
  const {createConnection,createPool}=await import('mysql2/promise')
  const admin=await createConnection(url)
  const schema='aur09_'+crypto.randomBytes(6).toString('hex')
  await admin.query('CREATE DATABASE '+schema)
  const pool=createPool({host:parsed.hostname,port:Number(parsed.port),user:decodeURIComponent(parsed.username),password:decodeURIComponent(parsed.password),database:schema,connectionLimit:6})
  try{
    for(const sql of ddl)await pool.query(sql)
    const query=async(sql,params=[]) => (await pool.query(sql,params))[0]
    const worker=({afterQuery,failTransaction}={})=>{
      const context=createContext({crypto,console,normalizePlantel:v=>String(v).trim().toUpperCase(),parseEnrollmentConceptIds:v=>Array.isArray(v)?v.map(String):[],createError:o=>Object.assign(new Error(o.message),o),
        controlEscolarCentralQuery:async(sql,params)=>{const result=await query(sql,params);return afterQuery?await afterQuery(sql,params,result):result},
        getControlEscolarCentralDb:()=>({getConnection:async()=>{
          const c=await pool.getConnection()
          return {beginTransaction:()=>c.beginTransaction(),commit:()=>c.commit(),rollback:()=>c.rollback(),release:()=>c.release(),query:async(sql,params)=>{
            if(failTransaction&&failTransaction(sql))throw Error('fixture transaction failure')
            return c.query(sql,params)
          }}
        }})
      })
      runInContext(ts.transpile(source.replace(/^import .*$/gm,'').replace(/\bexport\s+/g,'')+'\nglobalThis.api={maybeRefreshVerifiedControlEscolarScopeCache,fetchVerifiedControlEscolarScopeRows}',{target:ts.ScriptTarget.ES2022}),context)
      return context.api
    }
    const expire=()=>query("UPDATE control_base_sources SET refresh_started_at=DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 11 MINUTE) WHERE source_id='PT:MAIN'")
    const active=()=>query("SELECT matricula FROM control_base_scope_cache WHERE source_id='PT:MAIN' ORDER BY matricula")
    const owner=async()=>(await query("SELECT refresh_token,refresh_status FROM control_base_sources WHERE source_id='PT:MAIN'"))[0]
    const validation=async()=>(await query("SELECT validation_status,cache_row_count FROM control_base_scope_validation WHERE source_id='PT:MAIN'"))[0]
    await fn({query,worker,expire,active,owner,validation})
  }finally{await pool.end();await admin.query('DROP DATABASE '+schema);await admin.end()}
}
const opts={skip:!url,timeout:30000}
test('expired worker cannot promote over successor or delete its staging',opts,async()=>fixture(async({worker,expire,active,owner,query,validation})=>{
  const seed=worker();await seed.maybeRefreshVerifiedControlEscolarScopeCache('PT',scope,[row('seed')])
  const oldGate=gate(),newGate=gate()
  const old=worker({afterQuery:async(sql,p,result)=>{if(sql.includes('SELECT base_payload'))await oldGate.hold();return result}})
  const next=worker({afterQuery:async(sql,p,result)=>{if(sql.includes('SELECT base_payload'))await newGate.hold();return result}})
  const oldRun=old.maybeRefreshVerifiedControlEscolarScopeCache('PT',scope,[row('old')])
  await oldGate.reached
  let nextRun
  try{
    const busy=await seed.maybeRefreshVerifiedControlEscolarScopeCache('PT',scope,[row('busy')])
    assert.equal(busy.reason,'refresh_already_running')
    await expire()
    nextRun=next.maybeRefreshVerifiedControlEscolarScopeCache('PT',scope,[row('new1'),row('new2')])
    await newGate.reached
    const nextOwner=await owner()
    oldGate.open()
    const result=await oldRun
    assert.equal(result.reason,'refresh_ownership_lost')
    assert.deepEqual(await owner(),nextOwner)
    assert.deepEqual((await active()).map(x=>x.matricula),['seed'])
    assert.equal((await query("SELECT COUNT(*) n FROM control_base_scope_cache_stage WHERE refresh_token=?",[nextOwner.refresh_token]))[0].n,2)
    assert.equal((await validation()).cache_row_count,1)
    newGate.open()
    assert.equal((await nextRun).success,true)
    assert.deepEqual((await active()).map(x=>x.matricula),['new1','new2'])
    assert.equal((await validation()).cache_row_count,2)
  }finally{oldGate.open();newGate.open();await Promise.allSettled([oldRun,nextRun])}
}))
test('expired validation failure cannot invalidate a newer verified cache',opts,async()=>fixture(async({worker,expire,active,validation,owner})=>{
  const g=gate()
  const old=worker({afterQuery:async(sql,p,result)=>{if(sql.includes('SELECT base_payload')){await g.hold();return []}return result}})
  const pending=old.maybeRefreshVerifiedControlEscolarScopeCache('PT',scope,[row('old')])
  // Attach rejection handler before releasing the paused worker.
  const outcome=pending.then(value=>({value}),error=>({error}))
  await g.reached
  try{
    await expire()
    await worker().maybeRefreshVerifiedControlEscolarScopeCache('PT',scope,[row('new')])
    g.open()
    const result=await outcome
    assert.equal(result.value?.reason,'refresh_ownership_lost')
    assert.deepEqual((await active()).map(x=>x.matricula),['new'])
    assert.equal((await validation()).validation_status,'pass')
    assert.equal((await owner()).refresh_status,'idle')
  }finally{g.open();await outcome}
}))
test('promotion and successful validation commit together; failure keeps previous snapshot',opts,async()=>fixture(async({worker,active,validation,owner})=>{
  await worker().maybeRefreshVerifiedControlEscolarScopeCache('PT',scope,[row('seed')])
  const failed=worker({failTransaction:sql=>sql.includes('INSERT INTO control_base_scope_validation')})
  await assert.rejects(failed.maybeRefreshVerifiedControlEscolarScopeCache('PT',scope,[row('new1'),row('new2')]),/fixture transaction failure/)
  assert.deepEqual((await active()).map(x=>x.matricula),['seed'])
  assert.equal((await validation()).cache_row_count,1)
  assert.equal((await owner()).refresh_status,'idle')
  const ok=await worker().maybeRefreshVerifiedControlEscolarScopeCache('PT',scope,[row('new1'),row('new2')])
  assert.equal(ok.updatedRows,2)
  assert.deepEqual((await active()).map(x=>x.matricula),['new1','new2'])
  assert.equal((await validation()).cache_row_count,2)
}))
test('expired but still owning worker may finish; no new deadline',opts,async()=>fixture(async({worker,expire,active})=>{
  const w=worker({afterQuery:async(sql,p,result)=>{if(sql.includes('SELECT base_payload'))await expire();return result}})
  const result=await w.maybeRefreshVerifiedControlEscolarScopeCache('PT',scope,[row('old')])
  assert.equal(result.updatedRows,1)
  assert.deepEqual((await active()).map(x=>x.matricula),['old'])
}))
test('current owner validation failure retains existing failure contract and cleans own staging',opts,async()=>fixture(async({worker,query,validation,owner})=>{
  const w=worker({afterQuery:async(sql,p,result)=>sql.includes('SELECT base_payload')?[]:result})
  await assert.rejects(w.maybeRefreshVerifiedControlEscolarScopeCache('PT',scope,[row('old')]),/Cache validation failed/)
  assert.equal((await validation()).validation_status,'fail')
  assert.equal((await owner()).refresh_status,'idle')
  assert.equal((await query('SELECT COUNT(*) n FROM control_base_scope_cache_stage'))[0].n,0)
}))
test('obsolete worker failure cleans only its own staging across different scopes',opts,async()=>fixture(async({worker,expire,active,owner,query})=>{
  const oldGate=gate(),newGate=gate()
  const old=worker({afterQuery:async(sql,p,result)=>{if(sql.includes('SELECT base_payload')){await oldGate.hold();throw Error('old query failure')}return result}})
  const successor=worker({afterQuery:async(sql,p,result)=>{if(sql.includes('SELECT base_payload'))await newGate.hold();return result}})
  const oldRun=old.maybeRefreshVerifiedControlEscolarScopeCache('PT',scope,[row('old')]).then(value=>({value}),error=>({error}))
  await oldGate.reached
  let newRun
  try{
    await expire()
    newRun=successor.maybeRefreshVerifiedControlEscolarScopeCache('PT',{...scope,cicloKey:'2027',previousCiclo:'2026'},[row('new')])
    await newGate.reached
    const nextOwner=await owner()
    oldGate.open()
    assert.equal((await oldRun).error.message,'old query failure')
    assert.deepEqual(await owner(),nextOwner)
    assert.equal((await query("SELECT COUNT(*) n FROM control_base_scope_cache_stage WHERE refresh_token=?",[nextOwner.refresh_token]))[0].n,1)
    newGate.open()
    assert.equal((await newRun).success,true)
    assert.deepEqual((await active()).map(x=>x.matricula),['new'])
  }finally{oldGate.open();newGate.open();await Promise.allSettled([oldRun,newRun])}
}))
test('missing staged rows cannot replace an existing verified snapshot',opts,async()=>fixture(async({worker,query,active,validation})=>{
  await worker().maybeRefreshVerifiedControlEscolarScopeCache('PT',scope,[row('seed')])
  const w=worker({afterQuery:async(sql,p,result)=>{
    if(sql.includes('SELECT base_payload'))await query("DELETE FROM control_base_scope_cache_stage WHERE source_id=? AND refresh_token=?",[p[0],p[2]])
    return result
  }})
  await assert.rejects(w.maybeRefreshVerifiedControlEscolarScopeCache('PT',scope,[row('new')]),/Cache promotion row count changed/)
  assert.deepEqual((await active()).map(x=>x.matricula),['seed'])
  assert.equal((await validation()).cache_row_count,1)
}))
