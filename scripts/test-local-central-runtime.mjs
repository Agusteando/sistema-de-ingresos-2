import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { createServer as createHttpServer, request as httpRequest } from 'node:http'
import { createServer as createHttpsServer } from 'node:https'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import bcrypt from 'bcryptjs'
import { resolve } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import { test } from 'node:test'
import mysql from 'mysql2'
import mysqlPromise from 'mysql2/promise'

const campusToken = 'a'.repeat(43)
const campusTokenDigest = createHash('sha256').update(campusToken).digest('hex')
const localManagerToken = 'test-local-manager-token-000000000000'
const path = '/api/local/v1'
const headers = { Authorization: 'Bearer ' + campusToken, 'X-Aurora-Local-Campus': 'PT' }
const pendingRecargoToken = '151e8e7a-f536-4c9b-acad-b2a399fc181f'

const startMysqlFixture = async (context) => {
  const fixture = mysql.createServer()
  const sockets = new Set()
  const statements = []
  let connectionId = 0
  const concept = { id: '17', concepto: 'Colegiatura', costo: '500.00', ciclo: '2026', eventual: '0' }
  const account = { id: '1', username: 'fixture', password: bcrypt.hashSync('local-test-password', 4), plantel: 'PT', role: 'ROLE_CTRL' }
  const withdrawn = new Set(['PT001', 'PT009', 'SM001'])
  let localStatus = 'Baja'
  const globalPolicy = { concepto_id: '0', activo: '1', es_servicio: '0', porcentaje: '10', dia_limite: '12', version: '2', updated_at: null, updated_by: null }
  let company = { matricula: 'PT001', factura_con: 'IEDIS', tax_id: 'XAXX010101000', legal_name: 'Fixture', nivelEducativo: 'Primaria' }
  const columns = {
    matricula: ['matricula', 'plantel', 'nombres', 'foto', 'baja', 'motivo_baja', 'updated_at', 'nombre_padre_completo', 'nombre_madre_completo'],
    config_school_cycles: ['cycle_name', 'is_current'],
    config_enrollment_mappings: ['id', 'cycle_name', 'plantel', 'concepto_id', 'concepto_nombre'],
    conceptos: ['id', 'concepto', 'costo', 'ciclo', 'eventual']
  }
  const students = [
    { matricula: 'PT001', plantel: 'PT', nombres: 'Ana' },
    { matricula: 'SM001', plantel: 'SM', nombres: 'Beto' }
  ]
  const familyRows = [
    { matricula: 'PT001', nombre_padre_completo: 'José Fixture', nombre_madre_completo: 'María Fixture' },
    { matricula: 'PT002', nombre_padre_completo: 'Jose  fixture', nombre_madre_completo: 'Maria Fixture' },
    { matricula: 'SM001', nombre_padre_completo: 'José Fixture', nombre_madre_completo: 'María Fixture' },
    { matricula: 'PT003', nombre_padre_completo: 'José Fixture', nombre_madre_completo: 'Otra Persona' }
  ]

  fixture.on('connection', (connection) => {
    sockets.add(connection.stream)
    connection.stream.once('close', () => sockets.delete(connection.stream))
    connection.on('error', () => {})
    connection.serverHandshake({
      protocolVersion: 10, serverVersion: '8.0.0-fixture', connectionId: ++connectionId,
      statusFlags: 2, characterSet: 45, capabilityFlags: 0x8fff,
      authCallback(_client, done) {
        done()
        connection.sequenceId = 0
      }
    })
    const respond = (sql) => {
      statements.push(sql)
      const send = (rows, names) => connection.writeTextResult(rows, names.map((name) => ({
        name, orgName: name, catalog: 'def', schema: 'fixture', table: '', orgTable: '',
        columnType: mysql.Types.VAR_STRING, characterSet: 45, columnLength: 255, flags: 0, decimals: 0
      })))

      if (/^(?:START TRANSACTION|COMMIT|ROLLBACK)$/i.test(sql)) return connection.writeOk({ affectedRows: 0 })
      if (/^SELECT DATE_FORMAT\(CURRENT_TIMESTAMP\(6\)/i.test(sql)) return send([{ recordedAt: '2026-12-03 18:00:00.000000' }], ['recordedAt'])
      if (/^INSERT INTO control_escolar_audit_events/i.test(sql)) {
        assert.match(sql, /aurora_local_restore_reconcile/)
        assert.match(sql, /transactional/)
        return connection.writeOk({ affectedRows: 1, insertId: 1 })
      }

      if (/SELECT 1 AS ok/i.test(sql)) {
        return send([{ ok: '1', databaseName: 'fixture', serverTime: '2026-12-03' }], ['ok', 'databaseName', 'serverTime'])
      }
      if (/SELECT 1\b/i.test(sql)) return send([{ ok: '1' }], ['ok'])
      if (/SELECT COUNT\(\*\) AS total\s+FROM conceptos/i.test(sql)) return send([{ total: '0' }], ['total'])
      if (/FROM config_school_cycles/i.test(sql)) {
        return send([{ cycle_name: '2026', is_current: '1' }], ['cycle_name', 'is_current'])
      }
      const table = sql.match(/^SHOW COLUMNS FROM `([a-z_]+)`/i)?.[1]
      if (table && Object.hasOwn(columns, table)) return send(columns[table].map(Field => ({ Field })), ['Field'])
      if (/SHOW TABLES LIKE 'concepto_media'/i.test(sql)) return send([], ['table_name'])
      const stockTable = sql.match(/^SHOW TABLES LIKE '(concepto_stock_(?:settings|balances|movements))'/i)?.[1]
      if (stockTable) return send([{ table_name: stockTable }], ['table_name'])
      if (/^SHOW TABLES LIKE /i.test(sql)) return send([], ['table_name'])
      const checkedColumn = sql.match(/^SHOW COLUMNS FROM \w+ LIKE '([\w]+)'/i)?.[1]
      if (checkedColumn) return send([{ Field: checkedColumn }], ['Field'])
      if (/FROM config_enrollment_mappings/i.test(sql)) {
        const mapping = { id: '1', cycle_name: '2026', plantel: 'PT', concepto_id: '17', concepto_nombre: 'Colegiatura' }
        return send([mapping], Object.keys(mapping))
      }
      if (/SELECT id, eventual FROM conceptos/i.test(sql)) return send([concept], ['id', 'eventual'])
      if (/FROM conceptos/i.test(sql)) return send([concept], Object.keys(concept))
      if (/SELECT DISTINCT matricula, factura_con/i.test(sql)) {
        return send([
          { matricula: 'PT001', factura_con: 'IEDIS' },
          { matricula: 'SM001', factura_con: 'IEDIS' },
          { matricula: 'CM001', factura_con: 'IECS' }
        ], ['matricula', 'factura_con'])
      }
      if (/FROM company_data/i.test(sql)) {
        assert.match(sql, /WHERE matricula = 'PT001'/)
        return send([company], Object.keys(company))
      }
      if (/INSERT INTO company_data/i.test(sql)) {
        assert.match(sql, /VALUES \('PT001', 'Nuevo Receptor', 'XAXX010101000'/)
        company = { ...company, legal_name: 'Nuevo Receptor' }
        return connection.writeOk({ affectedRows: 1 })
      }
      if (/UPDATE company_data/i.test(sql)) {
        assert.match(sql, /WHERE matricula = 'PT001'/)
        if (/nivelEducativo\s*=\s*''/i.test(sql)) {
          return connection.writeError({ code: 1265, message: "Data truncated for column 'nivelEducativo' at row 1" })
        }
        assert.doesNotMatch(sql, /factura_con|nivelEducativo/)
        company = { ...company, tax_id: '', legal_name: '' }
        return connection.writeOk({ affectedRows: 1 })
      }
      if (/^UPDATE concepto_recargo_config/i.test(sql)) {
        assert.match(sql, /WHERE concepto_id = 0 AND version = 2 AND NOT \(activo <=> 0\)/)
        if (globalPolicy.version !== '2') return connection.writeOk({ affectedRows: 0 })
        globalPolicy.activo = '0'
        globalPolicy.version = '3'
        globalPolicy.updated_by = 'local-operator@example.test'
        return connection.writeOk({ affectedRows: 1 })
      }
      if (/FROM concepto_recargo_config/i.test(sql)) {
        const policy = sql.includes('concepto_id = 0') ? globalPolicy : { ...globalPolicy, concepto_id: '17' }
        return send([policy], Object.keys(policy))
      }
      if (/FROM concepto_stock_settings s/i.test(sql)) {
        assert.match(sql, /s.plantel = 'PT'/)
        const row = { concepto_id: '17', plantel: 'PT', stock_enabled: '1', allow_negative: '0',
          on_hand: '9', reserved: '3', reorder_point: '2' }
        return send([row], Object.keys(row))
      }
      if (/FROM concepto_stock_movements/i.test(sql)) {
        assert.match(sql, /plantel = 'PT'/)
        assert.match(sql, /concepto_id = 17/)
        assert.match(sql, /ORDER BY id DESC\s+LIMIT (?:20|80)\b/)
        const row = { id: '24', concepto_id: '17', plantel: 'PT', movement_type: 'payment_consume', quantity_delta: '-1' }
        return send([row], Object.keys(row))
      }
      if (/SELECT \* FROM users WHERE username = 'fixture'/i.test(sql)) return send([account], Object.keys(account))
      const selected = sql.match(/FROM matricula WHERE UPPER\(TRIM\(matricula\)\) = '(PT001|PT009|SM001)'/i)?.[1]
      if (selected) {
        const state = { matricula: selected, plantel: selected.slice(0, 2), baja: withdrawn.has(selected) ? '1' : '0',
          motivo_baja: 'Traslado', revision_at: '2026-12-02T17:00:00.000Z' }
        return send([state], Object.keys(state))
      }
      if (/UPDATE matricula SET baja = 0/i.test(sql)) {
        const key = sql.match(/UPPER\(TRIM\(matricula\)\) = '(PT001|PT009)' AND plantel = 'PT' AND baja = '1'/)?.[1]
        assert.ok(key)
        assert.match(sql, /updated_at.*<=>/)
        assert.equal(withdrawn.delete(key), true)
        return connection.writeOk({ affectedRows: 1 })
      }
      if (/OCTET_LENGTH\(`foto`\)/i.test(sql) && /AS foto\s+FROM/i.test(sql)) {
        assert.match(sql, /AND UPPER\(TRIM\(plantel\)\) IN \('PT'\)/)
        return send(sql.includes("'PT001'") ? [{ foto: 'portrait.jpg' }] : [], ['foto'])
      }
      if (/^SELECT `matricula`, `nombre_padre_completo`, `nombre_madre_completo` FROM `matricula`$/i.test(sql)) {
        return send(familyRows, Object.keys(familyRows[0]))
      }
      if (/SELECT matricula\s+FROM base\s+WHERE matricula = 'PT001'/i.test(sql)) {
        return send([{ matricula: 'PT001' }], ['matricula'])
      }
      if (/SELECT (?:matricula, plantel, estatus|matricula, estatus|estatus, plantel)\s+FROM base/i.test(sql)) {
        const base = { matricula: 'PT001', estatus: localStatus, plantel: 'PT' }
        return send(sql.includes("'PT001'") ? [base] : [], Object.keys(base))
      }
      if (/^UPDATE base SET estatus = 'Activo' WHERE matricula = 'PT001' AND estatus = 'Baja' AND plantel IN \('PT'\)/i.test(sql)) {
        localStatus = 'Activo'
        return connection.writeOk({ affectedRows: 1 })
      }
      if (/SELECT matricula, nombreCompleto, plantel, nivel, grado, grupo, ciclo\s+FROM base/i.test(sql)) {
        assert.match(sql, /IN \('PT002'(?:,'SM001')?\) AND estatus = 'Activo'/)
        const sibling = { matricula: 'PT002', nombreCompleto: 'Familia Fixture', plantel: 'PT', nivel: 'PRIMARIA', grado: '3', grupo: 'A', ciclo: '2026' }
        return send([sibling], Object.keys(sibling))
      }
      if (/FROM `matricula`/i.test(sql)) {
        const [matriculas, campusScope] = sql.split('AND UPPER(TRIM(plantel)) IN')
        return send(students.filter((student) =>
          matriculas.includes("'" + student.matricula + "'") &&
          (!campusScope || campusScope.includes("'" + student.plantel + "'"))
        ), ['matricula', 'plantel', 'nombres'])
      }
      if (/^\s*(?:CREATE|ALTER)\b/i.test(sql)) return connection.writeOk({ affectedRows: 0 })
      return connection.writeError({ code: 1146, message: 'Unimplemented fixture table' })
    }
    connection.on('query', (sql) => {
      try {
        respond(sql)
      } finally {
        // MySQL starts a new packet sequence for each command.
        connection.sequenceId = 0
      }
    })
  })
  fixture.listen(0, '127.0.0.1')
  await once(fixture._server, 'listening')
  context.after(async () => {
    for (const socket of sockets) socket.destroy()
    await new Promise((done) => fixture.close(done))
  })
  return { port: fixture._server.address().port, statements, getLocalStatus: () => localStatus }
}

const startAurora = async (context, environment) => {
  const portReservation = createServer().listen(0, '127.0.0.1')
  await once(portReservation, 'listening')
  const { port } = portReservation.address()
  await new Promise((done) => portReservation.close(done))
  const origin = 'http://127.0.0.1:' + port

  const child = spawn(process.execPath, [resolve('.output/server/index.mjs')], {
    env: {
      ...process.env,
      NODE_ENV: 'test', NITRO_HOST: '127.0.0.1', NITRO_PORT: String(port),
      AURORA_EXTERNAL_SNAPSHOT_REFRESH_ENABLED: 'false', AURORA_TALLERES_SNAPSHOT_REFRESH_ENABLED: 'false',
      LOCAL_SYSTEM_AUTO_UPDATE: 'false', ...environment
    },
    stdio: ['ignore', 'pipe', 'pipe']
  })
  let logs = ''
  child.stdout.on('data', (chunk) => { logs += chunk })
  child.stderr.on('data', (chunk) => { logs += chunk })
  context.after(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      const exited = once(child, 'exit')
      child.kill()
      await exited
    }
  })
  const deadline = Date.now() + 20_000
  while (Date.now() < deadline && child.exitCode === null) {
    const response = await fetch(origin + '/api/connectivity/ping', { signal: AbortSignal.timeout(500) }).catch(() => null)
    if (response?.ok) return origin
    await pause(100)
  }
  assert.fail('The built Aurora server did not start.\n' + logs)
}

const post = (origin, endpoint, payload, requestHeaders = headers) => fetch(origin + path + endpoint, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...requestHeaders },
  body: JSON.stringify(payload)
})

const startHttpsFixture = async (context, upstream) => {
  const directory = mkdtempSync(resolve(tmpdir(), 'aurora-local-https-'))
  context.after(() => rmSync(directory, { recursive: true, force: true }))
  const cert = resolve(directory, 'cert.pem')
  const key = resolve(directory, 'key.pem')
  execFileSync('openssl', [
    'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
    '-keyout', key, '-out', cert, '-subj', '/CN=127.0.0.1',
    '-addext', 'subjectAltName=IP:127.0.0.1'
  ], { stdio: 'ignore' })

  let online = true
  const requests = []
  const proxy = createHttpsServer({ key: readFileSync(key), cert: readFileSync(cert) }, (req, res) => {
    requests.push(req.url)
    if (!online) {
      res.writeHead(503).end()
      return
    }
    const destination = httpRequest(new URL(req.url, upstream), { method: req.method, headers: req.headers }, response => {
      res.writeHead(response.statusCode, response.headers)
      response.pipe(res)
    })
    destination.on('error', () => res.writeHead(502).end())
    req.pipe(destination)
  })
  proxy.listen(0, '127.0.0.1')
  await once(proxy, 'listening')
  context.after(() => new Promise(resolveClose => proxy.close(resolveClose)))
  return {
    url: 'https://127.0.0.1:' + proxy.address().port, cert, requests,
    setOnline: value => { online = value }
  }
}

const startRelayFixture = async (context, getLocalStatus = () => 'Activo', getStockReceipt = () => null) => {
  const calls = []
  const server = createHttpServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const input = JSON.parse(Buffer.concat(chunks).toString())
    calls.push({ path: req.url, input })
    const pending = /FROM concepto_recargo_config/i.test(input.sql)
    const receipt = /FROM referenciasdepago WHERE folio = /i.test(input.sql) ? getStockReceipt(input.params[0]) : null
    const rows = req.url !== '/agents/PT/query' ? [] : receipt ? [receipt] : pending
      ? (input.params[0] === 0 && input.params[1] === pendingRecargoToken
          ? [{ activo: 0, es_servicio: 0, sync_expected_version: 2, updated_by: 'local-operator@example.test' }]
          : [])
      : ['PT001', 'PT002', 'PT003'].filter(matricula => input.params.includes(matricula))
        .map(matricula => ({ matricula, estatus: getLocalStatus(), plantel: 'PT' }))
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ ok: true, result: rows }))
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  context.after(() => new Promise(resolveClose => server.close(resolveClose)))
  return { url: 'http://127.0.0.1:' + server.address().port, calls }
}

test('built Aurora enforces the campus scope, input size and endpoint boundaries', async (context) => {
  const fixture = await startMysqlFixture(context)
  const relay = await startRelayFixture(context)
  const origin = await startAurora(context, {
    DB_TRANSPORT: 'bridge',
    NUXT_DB_TRANSPORT: 'bridge',
    NUXT_DB_BRIDGE_URL: relay.url,
    LOCAL_SYSTEM_MODE: 'false',
    AURORA_LOCAL_API_CAMPUS_TOKEN_HASHES: JSON.stringify({ PT: campusTokenDigest }),
    CONTROL_ESCOLAR_MYSQL_HOST: '127.0.0.1',
    CONTROL_ESCOLAR_MYSQL_PORT: String(fixture.port),
    CONTROL_ESCOLAR_MYSQL_USER: 'fixture',
    CONTROL_ESCOLAR_MYSQL_DATABASE: 'fixture'
  })

  const cycles = await fetch(origin + path + '/school-cycles', { headers })
  assert.equal(cycles.status, 200, await cycles.clone().text() + JSON.stringify(fixture.statements))
  assert.equal(cycles.headers.get('cache-control'), 'private, no-store')
  assert.deepEqual(await cycles.json(), { data: [{ cycle_name: '2026', is_current: '1' }] })

  const concepts = await fetch(origin + path + '/concepts', { headers })
  assert.equal(concepts.status, 200)
  const catalogItem = (await concepts.json()).data[0]
  assert.equal(catalogItem.concepto, 'Colegiatura')
  assert.equal(catalogItem.eventual, 0)

  const config = await fetch(origin + path + '/concept-configuration', { headers })
  assert.equal(config.status, 200)
  const { mappings } = (await config.json()).data
  assert.equal(mappings[0].concepto_id, 17)
  assert.equal(mappings[0].enrollment_type, 'regular')

  const search = await post(origin, '/concepts/search', { ciclo: '2026', search: 'Colegiatura' })
  assert.equal(search.status, 200)
  assert.equal((await search.json()).data[0].concepto, 'Colegiatura')
  assert.ok(fixture.statements.some(sql => sql.includes("concepto LIKE '%Colegiatura%'")))

  const financial = await post(origin, '/concepts/financial', { ciclo: '2026', ids: [17] })
  assert.equal(financial.status, 200)
  assert.deepEqual((await financial.json()).data[0], {
    id: 17, concepto: 'Colegiatura', costo: 500, ciclo: '2026', plantel: '', eventual: false, plazo: '1', source: 'central'
  })

  const centralHealth = await fetch(origin + path + '/health', { headers })
  assert.equal(centralHealth.status, 200)
  assert.equal(Number((await centralHealth.json()).data[0].ok), 1)

  const stockPayment = await fetch(origin + path + '/stock/payment', { headers })
  assert.equal(stockPayment.status, 200)
  assert.deepEqual((await stockPayment.json()).data, { version: 1, ready: true })
  assert.equal((await fetch(origin + path + '/stock/payment')).status, 401)
  assert.equal((await post(origin, '/stock/payment', { action: 'reserve', plantel: 'SM', conceptoId: 17 })).status, 403)
  assert.equal((await post(origin, '/stock/payment', { action: 'restock', plantel: 'PT', conceptoId: 17 })).status, 400)
  const stock = await post(origin, '/stock/snapshots', { ids: [17], plantel: 'PT' })
  assert.equal(stock.status, 200)
  assert.equal((await stock.json()).data[0].available, 6)
  assert.equal((await post(origin, '/stock/snapshots', { ids: [17], plantel: 'SM' })).status, 403)
  const moves = await post(origin, '/stock/movements', { conceptoId: 17, limit: 20 })
  assert.equal(moves.status, 200, await moves.clone().text())
  assert.deepEqual((await moves.json()).data, [
    { id: '24', concepto_id: '17', plantel: 'PT', movement_type: 'payment_consume', quantity_delta: '-1' }
  ])
  assert.equal((await post(origin, '/stock/movements', { plantel: 'SM' })).status, 403)
  assert.equal((await post(origin, '/stock/movements', { conceptoId: -1 })).status, 400)
  assert.equal((await post(origin, '/stock/movements', { limit: 301 })).status, 400)
  assert.equal(fixture.statements.filter(sql => /FROM concepto_stock_movements/i.test(sql)).length, 1)
  const policy = await post(origin, '/recargos/policies', { ids: [17] })
  assert.equal(policy.status, 200)
  assert.equal((await policy.json()).data[0].version, 2)
  const global = await fetch(origin + path + '/recargos/global', { headers })
  assert.equal(global.status, 200)
  assert.equal((await global.json()).data.conceptoId, 0)

  const restore = { matricula: 'PT001', plantel: 'PT', requestedAt: '2026-12-03T18:00:00.000Z' }
  const foreignRestore = await post(origin, '/students/restore-reconciliation', { ...restore, plantel: 'SM' })
  assert.equal(foreignRestore.status, 403)
  assert.equal(relay.calls.length, 0)
  const noLocalEvidence = await post(origin, '/students/restore-reconciliation', { ...restore, matricula: 'SM001' })
  assert.equal(noLocalEvidence.status, 200)
  assert.deepEqual(await noLocalEvidence.json(), { data: 'local-status-conflict' })
  const apply = await post(origin, '/students/restore-reconciliation', restore)
  assert.equal(apply.status, 200, await apply.clone().text())
  assert.deepEqual(await apply.json(), { data: 'central-reconciled' })
  const replay = await post(origin, '/students/restore-reconciliation', restore)
  assert.equal(replay.status, 200)
  assert.deepEqual(await replay.json(), { data: 'already-active' })
  assert.equal(fixture.statements.filter(sql => /UPDATE matricula SET baja = 0/i.test(sql)).length, 1)
  assert.equal(fixture.statements.filter(sql => /^INSERT INTO control_escolar_audit_events/i.test(sql)).length, 1)
  assert.equal((await (await post(origin, '/students/restore-reconciliation', { ...restore, matricula: 'PT009', centralOnly: true })).json()).data, 'central-reconciled')
  assert.equal((await (await post(origin, '/students/restore-reconciliation', { ...restore, matricula: 'SM001', centralOnly: true })).json()).data, 'central-scope-conflict')
  assert.ok(relay.calls.every(call => call.path === '/agents/PT/query' && /^SELECT /.test(call.input.sql)))

  const pending = { conceptoId: 0, token: pendingRecargoToken }
  assert.equal((await post(origin, '/recargos/reconcile', { ...pending, activo: true })).status, 400)
  assert.equal((await post(origin, '/recargos/reconcile', { ...pending, conceptoId: 19 })).status, 409)
  const recargoApplied = await post(origin, '/recargos/reconcile', pending)
  assert.equal(recargoApplied.status, 200, await recargoApplied.clone().text())
  assert.deepEqual((await recargoApplied.json()).data, {
    conceptoId: 0, activo: false, esServicio: false, porcentaje: 10, diaLimite: 12, version: 3,
    updatedAt: null, updatedBy: 'local-operator@example.test', source: 'central', pendingSync: false
  })
  const recargoReplay = await post(origin, '/recargos/reconcile', pending)
  assert.equal(recargoReplay.status, 200)
  assert.equal((await recargoReplay.json()).data.version, 3)

  const profile = await post(origin, '/fiscal/profile', { matricula: 'PT001' })
  assert.equal(profile.status, 200)
  assert.equal((await profile.json()).data.legal_name, 'Fixture')

  const companyData = {
    legal_name: 'Nuevo Receptor', tax_id: 'xaxx010101000', email: 'fixture@example.com',
    tax_system: '616', zip: '50000', nombreCompleto: 'Ana', CURP: 'Fixture',
    nivelEducativo: 'Primaria', autRVOE: 'Fixture'
  }
  assert.equal((await post(origin, '/fiscal/profile', { matricula: 'SM001' })).status, 404)
  assert.equal((await post(origin, '/fiscal/save', { matricula: 'SM001', facturaCon: 'IEDIS', companyData })).status, 404)
  assert.equal((await post(origin, '/fiscal/reset', { matricula: 'SM001', confirmed: true })).status, 404)
  assert.equal((await post(origin, '/fiscal/reset', { matricula: 'PT001' })).status, 400)
  const issuer = await post(origin, '/fiscal/issuer-candidates', { taxId: 'XAXX010101000' })
  assert.equal(issuer.status, 200)
  assert.deepEqual(await issuer.json(), { data: [{ account: 'IEDIS', uniqueMatricula: '' }] })
  const saved = await post(origin, '/fiscal/save', { matricula: 'PT001', facturaCon: 'IEDIS', companyData })
  assert.equal(saved.status, 200, await saved.clone().text())
  assert.deepEqual(await saved.json(), { data: true })
  assert.equal((await post(origin, '/fiscal/reset', { matricula: 'PT001', confirmed: true })).status, 200)
  const cleared = await (await post(origin, '/fiscal/profile', { matricula: 'PT001' })).json()
  assert.equal(cleared.data.tax_id, '')
  assert.equal(cleared.data.factura_con, 'IEDIS')
  assert.equal(cleared.data.nivelEducativo, 'Primaria')
  assert.equal(fixture.statements.filter(sql => /UPDATE company_data/i.test(sql)).length, 1)

  const batch = await post(origin, '/students/overlays', { matriculas: ['PT001', 'SM001'], plantel: 'SM' })
  assert.equal(batch.status, 200)
  const { data } = await batch.json()
  assert.deepEqual(data.map((row) => row.student.matricula), ['PT001'])
  assert.equal(data[0].raw, undefined)
  assert.ok(fixture.statements.some((sql) => /AND UPPER\(TRIM\(plantel\)\) IN \('PT'\)/i.test(sql)))

  const photo = await post(origin, '/students/photo', { matricula: 'PT001' })
  assert.equal(photo.status, 200)
  assert.deepEqual(await photo.json(), { data: 'portrait.jpg' })
  assert.deepEqual(await (await post(origin, '/students/photo', { matricula: 'SM001' })).json(), { data: null })

  const single = await post(origin, '/students/overlay', { matricula: 'SM001' })
  assert.equal(single.status, 200)
  assert.deepEqual(await single.json(), { data: null })

  const family = await post(origin, '/students/financial-siblings', { matricula: 'pt001' })
  assert.equal(family.status, 200, await family.clone().text())
  assert.deepEqual(await family.json(), { data: {
    matriculas: ['PT002'], source: 'control-escolar-parent-names',
    match: { fatherName: 'José Fixture', motherName: 'María Fixture', normalizedFatherName: 'jose fixture', normalizedMotherName: 'maria fixture' }
  } })
  assert.equal((await post(origin, '/students/financial-siblings', { matricula: 'SM001' })).status, 404)
  assert.equal((await post(origin, '/students/financial-siblings', { matricula: ' ' })).status, 400)
  assert.equal(fixture.statements.filter(sql => /^SELECT `matricula`, `nombre_padre_completo`/i.test(sql)).length, 1)

  const mismatched = await post(origin, '/students/overlay', { matricula: 'PT001' }, { ...headers, 'X-Aurora-Local-Campus': 'SM' })
  assert.equal(mismatched.status, 401)
  const noMachineCredentials = await fetch(origin + path + '/health')
  assert.equal(noMachineCredentials.status, 401)
  const tooLarge = await post(origin, '/students/overlay', { matricula: 'a'.repeat(65 * 1024) })
  assert.equal(tooLarge.status, 413)
  const unsupported = await post(origin, '/query', { sql: 'SELECT 1' })
  assert.equal(unsupported.ok, false)
})

test('built Aurora Local cold-starts without central MySQL or HTTPS', async (context) => {
  const fixture = await startMysqlFixture(context)
  const origin = await startAurora(context, {
    DB_TRANSPORT: 'direct',
    NUXT_DB_TRANSPORT: 'direct',
    NUXT_MYSQL_HOST: '127.0.0.1',
    NUXT_MYSQL_PORT: String(fixture.port),
    NUXT_MYSQL_USER: 'fixture',
    NUXT_MYSQL_DATABASE: 'fixture',
    LOCAL_SYSTEM_MODE: 'true',
    LOCAL_SYSTEM_PLANTEL: 'PT',
    LOCAL_SYSTEM_MANAGER_TOKEN: localManagerToken,
    LOCAL_SYSTEM_CENTRAL_TRANSPORT: 'https',
    LOCAL_SYSTEM_CLOUD_URL: 'https://127.0.0.1:1',
    LOCAL_SYSTEM_CENTRAL_API_TOKEN: campusToken,
    CONTROL_ESCOLAR_MYSQL_HOST: '127.0.0.1',
    CONTROL_ESCOLAR_MYSQL_PORT: '1',
    AURORA_LOCAL_API_CAMPUS_TOKEN_HASHES: JSON.stringify({ PT: campusTokenDigest })
  })

  const login = await fetch(origin + '/api/auth/local-login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'fixture', password: 'local-test-password' })
  })
  assert.equal(login.status, 200, await login.clone().text())
  assert.deepEqual(await login.json(), { success: true, redirectTo: '/' })
  assert.ok(login.headers.getSetCookie().some(cookie => cookie.startsWith('auth_session_token=')))

  const legacyProbe = await fetch(origin + '/api/system/health', {
    headers: { 'x-local-system-token': localManagerToken }
  })
  assert.equal(legacyProbe.status, 200, await legacyProbe.clone().text() + JSON.stringify(fixture.statements))
  const legacyHealth = await legacyProbe.json()
  assert.equal(legacyHealth.ok, true)
  assert.equal(legacyHealth.mysql.ok, true)
  assert.equal(legacyHealth.central.checked, true)
  assert.equal(legacyHealth.central.ok, false)

  const modernProbe = await fetch(origin + '/api/system/health?central=0', {
    headers: { 'x-local-system-token': localManagerToken }
  })
  assert.equal(modernProbe.status, 200)
  assert.equal((await modernProbe.json()).central.checked, false)
  assert.equal((await fetch(origin + path + '/health', { headers })).status, 404)
})

test('compiled Aurora Local reaches Central over verified HTTPS and recovers after an outage', async (context) => {
  const centralDatabase = await startMysqlFixture(context)
  const localDatabase = await startMysqlFixture(context)
  const relay = await startRelayFixture(context, localDatabase.getLocalStatus)
  const localRoot = mkdtempSync(resolve(tmpdir(), 'aurora-restore-local-'))
  context.after(() => rmSync(localRoot, { recursive: true, force: true }))
  const centralOrigin = await startAurora(context, {
    DB_TRANSPORT: 'bridge',
    NUXT_DB_TRANSPORT: 'bridge',
    NUXT_DB_BRIDGE_URL: relay.url,
    LOCAL_SYSTEM_MODE: 'false',
    AURORA_LOCAL_API_CAMPUS_TOKEN_HASHES: JSON.stringify({ PT: campusTokenDigest }),
    CONTROL_ESCOLAR_MYSQL_HOST: '127.0.0.1',
    CONTROL_ESCOLAR_MYSQL_PORT: String(centralDatabase.port),
    CONTROL_ESCOLAR_MYSQL_USER: 'fixture',
    CONTROL_ESCOLAR_MYSQL_DATABASE: 'fixture'
  })
  const tls = await startHttpsFixture(context, centralOrigin)
  const localEnvironment = {
    DB_TRANSPORT: 'direct',
    NUXT_DB_TRANSPORT: 'direct',
    NUXT_MYSQL_HOST: '127.0.0.1',
    NUXT_MYSQL_PORT: String(localDatabase.port),
    NUXT_MYSQL_USER: 'fixture',
    NUXT_MYSQL_DATABASE: 'fixture',
    LOCAL_SYSTEM_MODE: 'true',
    LOCAL_SYSTEM_ROOT: localRoot,
    LOCAL_SYSTEM_PLANTEL: 'PT',
    LOCAL_SYSTEM_MANAGER_TOKEN: localManagerToken,
    LOCAL_SYSTEM_CENTRAL_TRANSPORT: 'https',
    LOCAL_SYSTEM_CLOUD_URL: tls.url,
    LOCAL_SYSTEM_CENTRAL_API_TOKEN: campusToken,
    NODE_EXTRA_CA_CERTS: tls.cert,
    CONTROL_ESCOLAR_MYSQL_HOST: '127.0.0.1',
    CONTROL_ESCOLAR_MYSQL_PORT: '1'
  }
  const localOrigin = await startAurora(context, localEnvironment)
  const probe = async () => {
    const response = await fetch(localOrigin + '/api/system/health', {
      headers: { 'x-local-system-token': localManagerToken }
    })
    assert.equal(response.status, 200)
    const result = await response.json()
    assert.equal(result.mysql.ok, true)
    return result.central.ok
  }

  assert.equal(await probe(), true)
  assert.ok(tls.requests.includes(path + '/health'))

  const login = async (origin) => {
    const response = await fetch(origin + '/api/auth/local-login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'fixture', password: 'local-test-password' })
    })
    assert.equal(response.status, 200, await response.clone().text())
    return response.headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
  }
  const cookie = await login(localOrigin)
  const restoreStudent = async (matricula, search = '') => {
    const response = await fetch(`${localOrigin}/api/students/${matricula}/restore${search}`, { method: 'POST', headers: { cookie } })
    assert.equal(response.status, 200, await response.clone().text())
    return response.json()
  }
  const controlOnly = await restoreStudent('PT009', '?source=control-escolar&agentId=PT')
  assert.equal(controlOnly.restoredBase, false)
  assert.equal(controlOnly.restoredCentral, true)
  const stockMovements = async () => {
    const response = await fetch(localOrigin + '/api/conceptos-stock?plantel=PT&conceptoId=17&movements=true', { headers: { cookie } })
    assert.equal(response.status, 200, await response.clone().text())
    const { movements } = await response.json()
    assert.deepEqual(movements.movements.map(row => row.id), ['24'])
    return movements.source
  }
  assert.equal(await stockMovements(), 'central')
  assert.ok(tls.requests.includes(path + '/stock/movements'))

  const siblings = async (origin = localOrigin, session = cookie) => {
    const response = await fetch(origin + '/api/students/PT001/siblings?ciclo=2026', { headers: { cookie: session } })
    assert.equal(response.status, 200, await response.clone().text())
    return response.json()
  }
  const onlineFamily = await siblings()
  assert.deepEqual(onlineFamily.siblings.map(row => row.matricula), ['PT002'])
  assert.ok(tls.requests.includes(path + '/students/financial-siblings'))
  assert.ok(localDatabase.statements.some(sql => /IN \('PT002'\) AND estatus = 'Activo'/i.test(sql)))
  const legacy = await startAurora(context, {
    ...localEnvironment,
    LOCAL_SYSTEM_CENTRAL_TRANSPORT: 'legacy',
    CONTROL_ESCOLAR_MYSQL_PORT: String(centralDatabase.port),
    CONTROL_ESCOLAR_MYSQL_USER: 'fixture',
    CONTROL_ESCOLAR_MYSQL_DATABASE: 'fixture'
  })
  assert.deepEqual(await siblings(legacy, await login(legacy)), onlineFamily)

  tls.setOnline(false)
  assert.equal(await probe(), false)
  assert.equal(await stockMovements(), 'bridge')
  assert.deepEqual(await siblings(), { siblings: [], source: 'control-escolar-unavailable', familyKey: null, match: null })
  assert.equal(localDatabase.statements.filter(sql => /FROM concepto_stock_movements/i.test(sql)).length, 1)
  const offlineRestore = await restoreStudent('PT001')
  assert.equal(offlineRestore.restoredBase, true)
  assert.equal(offlineRestore.pendingCentral, true)
  assert.equal(localDatabase.getLocalStatus(), 'Activo')

  const requestCount = tls.requests.length
  tls.setOnline(true)
  assert.equal(await probe(), false)
  assert.equal(tls.requests.length, requestCount)

  const deadline = Date.now() + 17_000
  let centralReady = false
  while (!centralReady && Date.now() < deadline) {
    await pause(250)
    centralReady = await probe()
  }
  assert.equal(centralReady, true)
  assert.equal(await stockMovements(), 'central')
  assert.deepEqual((await siblings()).siblings.map(row => row.matricula), ['PT002'])
  const onlineRestore = await restoreStudent('PT001')
  assert.equal(onlineRestore.restoredCentral, true)
  assert.equal(onlineRestore.pendingCentral, false)
  assert.equal(localDatabase.statements.filter(sql => /^UPDATE base SET estatus = 'Activo'/i.test(sql)).length, 1)
  assert.equal(centralDatabase.statements.filter(sql => /^UPDATE matricula SET baja = 0/i.test(sql) && sql.includes("'PT001'")).length, 1)
})

test('compiled HTTPS payment stock verifies the campus receipt and applies each MySQL movement once', async context => {
  const port = Number(process.env.AURORA_STOCK_TEST_MYSQL_PORT)
  if (!port) return context.skip('MySQL service is provided by the Aurora HTTPS workflow')
  const dbEnv = {
    CONTROL_ESCOLAR_MYSQL_HOST: '127.0.0.1',
    CONTROL_ESCOLAR_MYSQL_PORT: String(port),
    CONTROL_ESCOLAR_MYSQL_USER: 'aurora_contract',
    CONTROL_ESCOLAR_MYSQL_PASSWORD: 'aurora-contract-fixture',
    CONTROL_ESCOLAR_MYSQL_DATABASE: 'aurora_stock_contract'
  }
  const pool = mysqlPromise.createPool({
    host: dbEnv.CONTROL_ESCOLAR_MYSQL_HOST, port, user: dbEnv.CONTROL_ESCOLAR_MYSQL_USER,
    password: dbEnv.CONTROL_ESCOLAR_MYSQL_PASSWORD, database: dbEnv.CONTROL_ESCOLAR_MYSQL_DATABASE
  })
  context.after(() => pool.end())
  const conceptoId = 31
  await pool.query("INSERT INTO concepto_stock_settings (concepto_id, plantel, stock_enabled) VALUES (?, 'PT', 1)", [conceptoId])
  await pool.query("INSERT INTO concepto_stock_balances (concepto_id, plantel, on_hand) VALUES (?, 'PT', 1)", [conceptoId])
  const total = async () => (await pool.query("SELECT on_hand FROM concepto_stock_balances WHERE concepto_id = ? AND plantel = 'PT'", [conceptoId]))[0][0].on_hand
  const folio = 701
  let receipt = null
  const relay = await startRelayFixture(context, () => 'Activo', id => id === folio ? receipt : null)
  const central = await startAurora(context, {
    DB_TRANSPORT: 'bridge', NUXT_DB_TRANSPORT: 'bridge', NUXT_DB_BRIDGE_URL: relay.url,
    LOCAL_SYSTEM_MODE: 'false',
    AURORA_LOCAL_API_CAMPUS_TOKEN_HASHES: JSON.stringify({ PT: campusTokenDigest }),
    ...dbEnv
  })
  const tls = await startHttpsFixture(context, central)
  // Exercise actual TLS with the fixture CA, without changing the trust policy
  // of the test process or the environment of the compiled server.
  const { request } = await import('node:https')
  const call = (payload) => new Promise((resolveResponse, reject) => {
    const req = request(tls.url + path + '/stock/payment', {
      ca: readFileSync(tls.cert),
      method: payload ? 'POST' : 'GET',
      headers: { ...headers, ...(payload ? { 'Content-Type': 'application/json' } : {}) },
    }, async (response) => {
      try {
        const chunks = []
        for await (const chunk of response) chunks.push(chunk)
        resolveResponse({ status: response.statusCode, ...JSON.parse(Buffer.concat(chunks)) })
      } catch (error) {
        reject(error)
      }
    })
    req.on('error', reject)
    req.end(payload ? JSON.stringify(payload) : undefined)
  })

  assert.deepEqual(await call(), { status: 200, data: { version: 1, ready: true } })
  const reserve = { action: 'reserve', plantel: 'PT', conceptoId, key: 'payment:compiled', matricula: 'PT001', documento: 45 }
  const initial = await call(reserve)
  assert.equal(initial.status, 200, JSON.stringify(initial))
  const movementId = initial.data.movement_id
  assert.ok(movementId)
  assert.equal((await call(reserve)).data.movement_id, movementId)
  assert.equal(await total(), 0)

  const finalize = { action: 'finalize', plantel: 'PT', conceptoId, key: reserve.key, folio, movementId }
  assert.equal((await call(finalize)).status, 409)
  receipt = {
    folio, documento: 45, matricula: 'PT001', estatus: 'Vigente', stock_controlled: 1, stock_source: 'central',
    stock_quantity: 1, stock_movement_id: movementId, stock_concepto_id: conceptoId, stock_plantel: 'PT'
  }
  const finalized = await call(finalize)
  assert.equal(finalized.status, 200, JSON.stringify(finalized))
  assert.equal((await call({ action: 'release', plantel: 'PT', conceptoId, key: reserve.key })).status, 409)

  const cancel = { action: 'cancel', plantel: 'PT', conceptoId, folio, movementId }
  assert.equal((await call(cancel)).status, 409)
  receipt = { ...receipt, estatus: 'Cancelada' }
  const canceled = await call(cancel)
  assert.equal(canceled.status, 200, JSON.stringify(canceled))
  assert.equal((await call(cancel)).status, 200)
  assert.equal(await total(), 1)
  assert.ok(relay.calls.every(call => call.path === '/agents/PT/query' && /^\s*SELECT /.test(call.input.sql)))
})
