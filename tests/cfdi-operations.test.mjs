import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import vm from 'node:vm'
import test from 'node:test'
import ts from 'typescript'
import { issueAtCentral } from '../server/utils/local-fiscal-issue.mjs'

// Exercise the actual adapters with isolated DB/provider doubles; never use
// credentials, the production database, or a live stamping endpoint.
const root = resolve('server/utils')
async function harness(overrides = {}) {
  const calls = []
  const env = Object.fromEntries(['IEDIS', 'IECS', 'SILVIA'].map(a => [`FACTURAPI_LIVE_KEY_${a}`, `test-${a}`]))
  const db = {
    executeStatementTransaction: async () => { throw new Error('Unexpected transaction') },
    query: async (sql, params) => {
      calls.push({ kind: 'local', sql, params })
      assert.ok(!sql.includes('company_data'), 'Fiscal profiles must never use the campus DB')
      return []
    },
    ...overrides.db,
  }
  const context = vm.createContext({
    Buffer, URLSearchParams, AbortController, Headers, Response,
    setTimeout: overrides.setTimeout || setTimeout, clearTimeout,
    process: { env }, console: { warn() {}, error() {} },
    createError: value => Object.assign(new Error(value.message), value),
    getQuery: event => event.query || {},
    readBody: async event => event.body,
    setHeader: (event, key, value) => { (event.headers ||= {})[key] = value },
    fetch: async (url, options) => {
      calls.push({ kind: 'provider', url, options })
      if (overrides.fetch) return overrides.fetch(url, options)
      if (url.includes('series-group')) return Response.json([{ series: 'CM' }])
      return Response.json({ id: 'invoice-1', series: 'CM', folio_number: 10 })
    },
    $fetch: async (url, options) => {
      calls.push({ kind: 'legacy', url, options })
      if (overrides.legacy) return overrides.legacy(url, options)
      return { success: true, invoice_id: 'legacy-1' }
    },
  })
  const modules = new Map()
  const transportModule = new vm.SyntheticModule(['usesLocalCentralApi', 'requestLocalCentralApi'], function () {
    this.setExport('usesLocalCentralApi', () => Boolean(overrides.https))
    this.setExport('requestLocalCentralApi', async (operation, payload) => {
      calls.push({ kind: 'https', operation, payload })
      return overrides.https(operation, payload)
    })
  }, { context })
  const dbModule = new vm.SyntheticModule(Object.keys(db), function () {
    for (const [name, value] of Object.entries(db)) this.setExport(name, value)
  }, { context })
  const centralModule = new vm.SyntheticModule(['controlEscolarCentralQuery'], function () {
    this.setExport('controlEscolarCentralQuery', async (sql, params) => {
      calls.push({ kind: 'central', sql, params })
      assert.ok(!/\b(?:CREATE|ALTER|DROP)\b/i.test(sql), 'No schema changes are allowed')
      assert.ok(!sql.includes('FROM facturas'), 'Campus index cannot be joined on central DB')
      return overrides.central ? overrides.central(sql, params) : []
    })
  }, { context })
  async function load(path) {
    if (modules.has(path)) return modules.get(path)
    const source = await readFile(path, 'utf8')
    const js = ts.transpileModule(source, { compilerOptions: {
      target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext,
    } }).outputText
    const module = new vm.SourceTextModule(js, { context, identifier: path })
    modules.set(path, module)
    await module.link((specifier, parent) => specifier === './db'
      ? dbModule : specifier === './control-escolar-central'
        ? centralModule : specifier === './local-central-api'
          ? transportModule : load(resolve(dirname(parent.identifier), `${specifier}.ts`)))
    return module
  }
  const module = await load(resolve(root, 'cfdi-compat.ts'))
  await module.evaluate()
  return {
    calls, env,
    request: (path, body, query = {}, method = body ? 'POST' : 'GET') =>
      module.namespace.proxyCfdiCompatEvent({ node: { req: { method } }, body, query }, path),
    nativeIssue: async body => {
      const native = await load(resolve(root, 'cfdi-proxy.ts'))
      return native.namespace.proxyCfdiEvent({ node: { req: { method: 'POST' } } }, 'saveCompanyAndGenerate', { body })
    },
    nativeRecovery: async taxId => {
      const native = await load(resolve(root, 'cfdi-proxy.ts'))
      return native.namespace.listCfdiInvoices({ tax_id: taxId }, undefined, { skipCampusEnrichment: true })
    },
    studentSync: async matricula => {
      const studentModule = await load(resolve(root, 'student-invoices.ts'))
      await studentModule.evaluate()
      return studentModule.namespace.syncStudentInvoices(matricula)
    },
  }
}

const payload = () => ({
  companyData: { legal_name: 'TEST', tax_id: 'XAXX010101000', email: 'test@example.com',
    tax_system: '616', zip: '50000', nombreCompleto: 'TEST STUDENT', CURP: 'TEST',
    nivelEducativo: 'Preescolar', autRVOE: 'TEST' },
  invoiceData: { customer: { matricula: 'CM001', tax_id: ' xaxx010101000 ' },
    items: [{ quantity: 1, product: { description: 'Colegiatura', product_key: '86121501', price: 500 } }], payment_form: '03', use: 'D10', facturaCon: 'IECS' },
})

test('invoice saves fiscal data centrally and is issued directly once without a campus query', async () => {
  const h = await harness()
  const response = await h.request('saveCompanyAndGenerate', payload())
  assert.equal(response.success, true)
  assert.equal(h.calls.filter(c => c.kind === 'local').length, 0)
  const central = h.calls.filter(c => c.kind === 'central')
  assert.equal(central.length, 2)
  assert.match(central[0].sql, /SELECT matricula, tax_id, factura_con/)
  assert.match(central[1].sql, /INSERT INTO company_data/)
  assert.equal(h.calls.filter(c => c.kind === 'legacy').length, 0)
  const invoices = h.calls.filter(c => c.kind === 'provider' && c.url.endsWith('/invoices'))
  assert.equal(invoices.length, 1)
  const sent = JSON.parse(invoices[0].options.body)
  assert.equal(sent.customer.tax_id, 'XAXX010101000')
  assert.equal(sent.series, 'CM')
  assert.equal(sent.customer.matricula, undefined)
  assert.equal(invoices[0].options.headers.Authorization, 'Bearer test-IECS')
})

test('fiscal profile reads only the central source', async () => {
  const h = await harness({ central: async () => [{ tax_id: 'XAXX010101000' }] })
  const response = await h.request('getCompanyData', undefined, { matricula: 'CM001' })
  assert.equal(response.data.tax_id, 'XAXX010101000')
  assert.equal(h.calls.filter(c => c.kind === 'central').length, 1)
  assert.equal(h.calls.filter(c => c.kind === 'local' || c.kind === 'legacy').length, 0)
})

test('absent central profile stays absent without consulting the campus database', async () => {
  const h = await harness()
  assert.equal((await h.request('getCompanyData', undefined, { matricula: 'CM001' })).data, null)
  assert.equal(h.calls.filter(c => c.kind === 'local' || c.kind === 'legacy').length, 0)
})

test('missing key falls back before database work with no automatic retries', async () => {
  const h = await harness()
  delete h.env.FACTURAPI_LIVE_KEY_IECS
  assert.equal((await h.request('saveCompanyAndGenerate', payload())).success, true)
  assert.equal(h.calls.filter(c => ['central', 'local', 'provider'].includes(c.kind)).length, 0)
  const legacy = h.calls.filter(c => c.kind === 'legacy')
  assert.equal(legacy.length, 1)
  assert.equal(legacy[0].options.retry, 0)
  assert.equal(legacy[0].options.timeout, 60_000)
})

for (const failure of ['network', 'timeout', '500', '400']) {
  test(`invoice ${failure} is never retried or sent to legacy`, async () => {
    const h = await harness({ fetch: async url => {
      if (url.includes('series-group')) return Response.json([{ series: 'CM' }])
      if (failure === 'network') throw new TypeError('fetch failed')
      if (failure === 'timeout') throw Object.assign(new Error('aborted'), { name: 'AbortError' })
      return Response.json({ message: 'Provider rejected request' }, { status: Number(failure) })
    } })
    await assert.rejects(h.request('saveCompanyAndGenerate', payload()), error => {
      if (failure === 'network' || failure === 'timeout') assert.match(error.message, /No repitas/)
      return true
    })
    assert.equal(h.calls.filter(c => c.kind === 'provider' && c.url.endsWith('/invoices')).length, 1)
    assert.equal(h.calls.filter(c => c.kind === 'legacy').length, 0)
  })
}

test('saved IECS emitter overrides DM prefix for email operations', async () => {
  const h = await harness({ central: async () => [{ factura_con: 'IECS' }] })
  await h.request('sendInvoiceEmail', { invoice_id: 'invoice-1', matricula: 'DM001' })
  assert.equal(h.calls.find(c => c.kind === 'provider').options.headers.Authorization, 'Bearer test-IECS')
})

test('explicit emitter stays authoritative for requests without matrícula', async () => {
  const h = await harness({ db: { query: async () => { throw new Error('must not query') } } })
  await h.request('sendInvoiceEmail', { invoice_id: 'invoice-1', facturaCon: 'SILVIA' })
  assert.equal(h.calls.find(c => c.kind === 'provider').options.headers.Authorization, 'Bearer test-SILVIA')
})

test('invoice-only lookup separates local invoice index from central fiscal profile', async () => {
  const h = await harness({
    db: { query: async sql => {
      assert.ok(!sql.includes('company_data'))
      return [{ matricula: 'DM001', series: 'CM' }]
    } },
    central: async (_sql, params) => {
      assert.equal(params[0], 'DM001')
      return [{ factura_con: 'IECS' }]
    },
  })
  await h.request('invoices/invoice-1/cancel', { motive: '03' })
  const call = h.calls.find(c => c.kind === 'provider')
  assert.equal(call.options.headers.Authorization, 'Bearer test-IECS')
  assert.equal(call.options.method, 'DELETE')
})

test('RFC listing uses central company_data to select the emitter', async () => {
  const h = await harness({ central: async () => [{ matricula: 'DM001', factura_con: 'IECS' }],
    fetch: async () => Response.json({ data: [] }),
  })
  await h.request('invoices', undefined, { tax_id: 'XAXX010101000' })
  assert.equal(h.calls.filter(c => c.kind === 'provider').length, 1)
  assert.equal(h.calls.find(c => c.kind === 'provider').options.headers.Authorization, 'Bearer test-IECS')
})

test('history refresh reads the central profile and queries the current issuers directly', async () => {
  let started = 0
  let release
  const gate = new Promise(resolve => { release = resolve })
  const h = await harness({
    central: async (sql) => /DISTINCT/.test(sql)
      ? [{ matricula: 'CM001', factura_con: 'IECS' }, { matricula: 'CT001', factura_con: 'IEDIS' }]
      : [{ tax_id: 'XAXX010101000' }],
    fetch: async (url) => {
      assert.ok(url.startsWith('https://www.facturapi.io/v2/invoices?'))
      if (++started === 2) release()
      await gate
      return Response.json({ data: [] })
    },
  })
  const response = await h.studentSync('CM001')
  assert.equal(started, 2)
  assert.equal(response.updated, 0)
  assert.equal(response.warning, '')
  assert.equal(h.calls.filter(c => c.kind === 'legacy').length, 0)
})

test('listing starts independent emitter requests together and preserves sorting', async () => {
  let started = 0
  let release
  const gate = new Promise(resolve => { release = resolve })
  const h = await harness({ fetch: async (_url, options) => {
    const number = ++started
    if (started === 3) release()
    await gate
    return Response.json({ data: [{ id: `invoice-${number}`, created_at: `2026-09-0${number}`,
      customer: { tax_id: 'XAXX010101000' }, series: 'CM', total: 100 }] })
  } })
  const response = await h.request('invoices')
  assert.equal(started, 3)
  assert.deepEqual(Array.from(response.invoices, row => row.id), ['invoice-3', 'invoice-2', 'invoice-1'])
})

test('download timeout covers body consumption after response headers arrive', async () => {
  const h = await harness({
    setTimeout: callback => setTimeout(callback, 15),
    fetch: async (_url, options) => ({ ok: true, headers: new Headers(),
      arrayBuffer: () => new Promise((_resolve, reject) => {
        options.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })))
      }),
    }),
  })
  await assert.rejects(h.request('downloadInvoice/invoice-1/pdf', undefined, { facturaCon: 'IECS' }),
    error => error.statusCode === 504)
  assert.equal(h.calls.filter(c => c.kind === 'legacy').length, 0)
})

test('invoice UI surfaces SAT/provider validation messages and preserves the retry CTA', async () => {
  const source = await readFile(resolve('components/InvoiceModal.vue'), 'utf8')
  assert.match(source, /SAT respondió con el siguiente mensaje:/)
  assert.match(source, /\{\{\s*submissionError\.message\s*\}\}/)
  assert.match(source, /providerResponded:\s*providerStatus\s*>=\s*400\s*&&\s*providerStatus\s*<\s*500/)
  assert.match(source, /Haz click aquí para intentarlo de nuevo/)
})

test('provider validation details remain available to the invoice UI contract', async () => {
  const providerMessage = 'El campo "customer.tax_id" tiene un formato inválido.'
  const h = await harness({
    fetch: async url => {
      if (url.includes('series-group')) return Response.json([{ series: 'CM' }])
      return Response.json({ message: providerMessage, code: 'validation_error', path: 'customer.tax_id' }, { status: 400 })
    },
  })

  const body = payload()
  body.invoiceData.items = [{
    quantity: 1,
    product: { description: 'TEST', product_key: '86121500', price: 1 },
  }]

  await assert.rejects(h.request('saveCompanyAndGenerate', body), error => {
    assert.equal(error.statusCode, 400)
    assert.equal(error.message, providerMessage)
    assert.equal(error.data.providerMessage, providerMessage)
    assert.equal(error.data.providerStatus, 400)
    assert.equal(error.data.providerPath, 'customer.tax_id')
    return true
  })
})


test('HTTPS fiscal profile and save use named operations before provider dispatch', async () => {
  const h = await harness({ https: async operation => operation === 'fiscalProfile' ? { tax_id: 'XAXX010101000' } : true })
  const profile = await h.request('getCompanyData', undefined, { matricula: 'CM001' })
  assert.equal(profile.data.tax_id, 'XAXX010101000')
  const response = await h.request('saveCompanyAndGenerate', payload())
  assert.equal(response.success, true)
  assert.deepEqual(h.calls.filter(c => c.kind === 'https').map(c => c.operation), ['fiscalProfile', 'fiscalProfile', 'fiscalSave'])
  assert.equal(h.calls.filter(c => c.kind === 'central' || c.kind === 'legacy').length, 0)
  assert.equal(h.calls.filter(c => c.kind === 'provider' && c.url.endsWith('/invoices')).length, 1)
})

test('ambiguous HTTPS fiscal write stops before invoicing and is not replayed', async () => {
  const h = await harness({ https: async operation => {
    if (operation === 'fiscalSave') throw new Error('ambiguous fiscal write')
    return null
  } })
  await assert.rejects(h.request('saveCompanyAndGenerate', payload()), /ambiguous fiscal write/)
  assert.deepEqual(h.calls.filter(c => c.kind === 'https').map(c => c.operation), ['fiscalProfile', 'fiscalSave'])
  assert.equal(h.calls.filter(c => c.kind === 'provider' || c.kind === 'central' || c.kind === 'legacy').length, 0)
})

test('fiscal gateway exercises native invoice adapter with saved emitter and no campus DB or legacy call', async () => {
  const h = await harness({ central: async sql => sql.includes('SELECT') ? [{ factura_con: 'IECS' }] : [] })
  const body = payload()
  body.invoiceData.facturaCon = 'IEDIS'
  const result = await issueAtCentral({ campus: 'CM', invoice: body }, 'CM', h.nativeIssue)
  assert.equal(result.ok, true)
  assert.equal(result.response.facturaCon, 'IECS')
  assert.equal(h.calls.filter(c => c.kind === 'central').length, 2)
  const stamps = h.calls.filter(c => c.kind === 'provider' && c.url.endsWith('/invoices'))
  assert.equal(stamps.length, 1)
  assert.equal(stamps[0].options.headers.Authorization, 'Bearer test-IECS')
  assert.equal(h.calls.filter(c => c.kind === 'local' || c.kind === 'legacy').length, 0)
})

test('native recovery does not enrich using campus DB on Central', async () => {
  const h = await harness({ central: async () => [{ matricula: 'CM001', factura_con: 'IECS' }],
    fetch: async () => Response.json({ data: [{ id: 'invoice-1', external_id: 'CM001', customer: { tax_id: 'XAXX010101000' }, series: 'CM' }] }) })
  const result = await h.nativeRecovery('XAXX010101000')
  assert.equal(result.invoices[0].invoice_id, 'invoice-1')
  assert.equal(h.calls.filter(c => c.kind === 'local' || c.kind === 'legacy').length, 0)
})
