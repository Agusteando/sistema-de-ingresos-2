import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'

const source = await readFile(new URL('../server/api/resetCompanyData.post.ts', import.meta.url), 'utf8')
const companyData = await readFile(new URL('../server/utils/fiscal-company-data.ts', import.meta.url), 'utf8')
const resetSource = companyData.slice(companyData.indexOf('export async function resetSavedFiscalCompany'))
const resetFunction = ts.transpileModule(resetSource.replace('export async function', 'async function'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
}).outputText
const modal = await readFile(new URL('../components/InvoiceModal.vue', import.meta.url), 'utf8')

function harness({ missing = false, fail = false, https = false } = {}) {
  const calls = []
  const handler = vm.runInNewContext(resetFunction + '\n' + source.replace(/^import .*$/gm, '').replace('export default defineEventHandler', 'defineEventHandler'), {
    defineEventHandler: fn => fn,
    runWithBridgeAgentId: async (_id, fn) => fn(),
    query: async (sql, params) => {
      calls.push({ kind: 'local', sql, params })
      return missing ? [] : [{ matricula: 'CM001' }]
    },
    usesLocalCentralApi: () => https,
    requestLocalCentralApi: async (operation, payload) => {
      calls.push({ kind: 'https', operation, payload })
      if (fail) throw new Error('HTTPS unavailable')
      return true
    },
    queryCompanyData: async (sql, params) => {
      calls.push({ kind: 'central', sql, params })
      if (/nivelEducativo\s*=\s*''/.test(sql)) {
        throw Object.assign(new Error("Data truncated for column 'nivelEducativo' at row 1"), { code: 'WARN_DATA_TRUNCATED' })
      }
      if (fail) throw new Error('DB unavailable')
      return { affectedRows: 1 }
    },
    plantelCandidatesForProjectedScope: () => ['CM', 'PREEM'],
    readBody: async event => event.body,
    createError: value => Object.assign(new Error(value.message), value),
    console: { info() {}, error() {} },
  })
  const request = (body = { matricula: 'CM001', confirmed: true }, user = { hasFinancialAccess: true, active_plantel: 'PREEM', email: 'test' }) =>
    handler({ body, context: { user, auroraRequestId: 'test-ref' } })
  return { request, calls }
}

test('reset writes only the exact scoped central profile and retains issuer', async () => {
  const h = harness()
  assert.equal((await h.request()).success, true)
  assert.equal(h.calls.length, 2)
  assert.match(h.calls[0].sql, /plantel IN \(\?,\?\)/)
  assert.deepEqual(Array.from(h.calls[0].params), ['CM001', 'CM', 'PREEM'])
  const write = h.calls[1]
  assert.equal(write.kind, 'central')
  assert.match(write.sql, /UPDATE company_data/)
  for (const field of ['legal_name', 'tax_id', 'email', 'zip', 'tax_system', 'nombreAlumno', 'CURP', 'autRVOE']) {
    assert.ok(write.sql.includes(field + " = ''"))
  }
  assert.doesNotMatch(write.sql, /nivelEducativo|factura_con|DELETE|referenciasdepago|facturas/)
  assert.match(write.sql, /WHERE matricula = \?/)
  assert.deepEqual(Array.from(write.params), ['CM001'])
})

test('rejects missing confirmation and unauthorized requests before any database call', async () => {
  const h = harness()
  await assert.rejects(h.request({ matricula: 'CM001' }), { statusCode: 400 })
  await assert.rejects(h.request(undefined, { hasFinancialAccess: false }), { statusCode: 403 })
  assert.equal(h.calls.length, 0)
})

test('rejects a student outside the active campus without touching central data', async () => {
  const h = harness({ missing: true })
  await assert.rejects(h.request(), { statusCode: 404 })
  assert.equal(h.calls.length, 1)
})

test('central write failure is reported with a trace and never reports success', async () => {
  const h = harness({ fail: true })
  await assert.rejects(h.request(), error => error.statusCode === 503 && error.data.requestId === 'test-ref')
  assert.equal(h.calls.length, 2)
})

test('HTTPS reset starts only after local ownership and never retries a failed write', async () => {
  const h = harness({ https: true, fail: true })
  await assert.rejects(h.request(), error => error.statusCode === 503 && error.data.requestId === 'test-ref')
  assert.deepEqual(h.calls.map(call => call.kind), ['local', 'https'])
  assert.equal(h.calls[1].operation, 'fiscalReset')
  assert.equal(h.calls[1].payload.confirmed, true)

  const unauthorized = harness({ https: true, missing: true })
  await assert.rejects(unauthorized.request(), { statusCode: 404 })
  assert.deepEqual(unauthorized.calls.map(call => call.kind), ['local'])
})

function modalHarness({ step = 2, fail = false } = {}) {
  const ref = value => ({ value })
  const form = ref({ tax_id: 'OLD', payment_form: '03', invoiceDate: '2026-11-30' })
  const resetStep = ref(step), resettingCompany = ref(false), hasSavedCompany = ref(true), resetError = ref('')
  const calls = []
  const start = modal.indexOf('const resetCompanyData = async () => {')
  const end = modal.indexOf('\nconst buildPayload', start)
  assert.ok(start >= 0 && end > start)
  const reset = vm.runInNewContext(modal.slice(start, end) + '\nresetCompanyData', {
    resetStep, resettingCompany, hasSavedCompany, resetError, form,
    loading: ref(false), legacyContext: ref({ matricula: 'CM001' }), submissionError: ref(null),
    INVOICE_BASE_API_URL: '/api',
    defaultFiscalForm: () => ({ tax_id: '', legal_name: '' }),
    show() {}, console: { error() {} },
    $fetch: async (url, options) => {
      calls.push({ url, options })
      if (fail) throw new Error('network')
      return { success: true }
    },
  })
  return { reset, form, calls, resetStep, resettingCompany, hasSavedCompany, resetError }
}

test('first confirmation never sends the mutation; second confirmation resets only after success', async () => {
  const h = modalHarness({ step: 1 })
  await h.reset()
  assert.equal(h.calls.length, 0)
  h.resetStep.value = 2
  await Promise.all([h.reset(), h.reset()])
  assert.equal(h.calls.length, 1)
  assert.equal(h.calls[0].url, '/api/resetCompanyData')
  assert.equal(h.calls[0].options.body.confirmed, true)
  assert.equal(h.calls[0].options.retry, 0)
  assert.equal(h.form.value.tax_id, '')
  assert.equal(h.form.value.payment_form, '03')
  assert.equal(h.form.value.invoiceDate, '2026-11-30')
  assert.equal(h.hasSavedCompany.value, false)
  assert.equal(h.resetStep.value, 0)
})

test('failed reset preserves form and allows retry', async () => {
  const h = modalHarness({ fail: true })
  await h.reset()
  assert.equal(h.form.value.tax_id, 'OLD')
  assert.equal(h.hasSavedCompany.value, true)
  assert.equal(h.resetStep.value, 2)
  assert.equal(h.resettingCompany.value, false)
  assert.ok(h.resetError.value)
})


test('reopening a reset profile ignores the retained educational level but still detects partial receiver data', () => {
  const predicate = modal.match(/hasSavedCompany\.value = (\[.*?\]\.some\(key => Boolean\(normalizeText\(res\.data\[key\]\)\)\))/)?.[1]
  assert.ok(predicate)
  const saved = data => vm.runInNewContext(predicate, { res: { data }, normalizeText: value => String(value ?? '').trim() })
  const cleared = { matricula: 'PT001', factura_con: 'IEDIS', nivelEducativo: 'Primaria' }
  assert.equal(saved(cleared), false)
  assert.equal(saved({ ...cleared, email: 'saved@example.test' }), true)
  assert.equal(saved({ ...cleared, tax_id: 'XAXX010101000' }), true)
})
