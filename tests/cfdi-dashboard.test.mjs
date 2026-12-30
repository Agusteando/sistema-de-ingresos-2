import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { createHash } from 'node:crypto'
import ts from 'typescript'
import { buildCfdiReport, cfdiInvoice, cfdiStates, cfdiYear } from '../shared/utils/cfdiDashboard.ts'

const record = (changes = {}) => ({
  issuedAt: '2026-01-31 23:59:59', folio: 'PT123', rfc: 'ABC010203DEF', recipient: 'María López',
  status: 'valid', cancellation: 'none', amount: '0.10', paymentRefs: 'PT-12,PT-13', ...changes,
})
const session = { email: ' Admin@Example.org ', active_plantel: 'PT', hasFinancialAccess: true }
const records = [
  record(),
  record({ folio: 'PT002', amount: '0.20', cancellation: 'rejected' }),
  record({ folio: 'PT003', issuedAt: '2026-02-01 00:00:00', amount: '100.25', cancellation: 'pending' }),
  record({ folio: 'PT004', amount: '12.34', cancellation: 'accepted', rfc: 'DEF010203ABC' }),
  record({ folio: 'PT005', amount: '50.02', status: 'canceled', cancellation: 'pending' }),
  record({ folio: 'PT006', amount: '1.30', status: 'unknown', rfc: '' }),
]
const data = () => ({ year: 2026, email: 'admin@example.org', plantel: 'PT', rows: records.map(cfdiInvoice) })
const filter = { month: 0, status: '', search: '' }

test('Mexico City issue month, integer cents, disjoint cancellation states and distinct RFCs', () => {
  assert.equal(cfdiYear(new Date('2027-01-01T04:59:59Z')), 2026)
  const { months, totals, rows } = buildCfdiReport(data(), filter)
  assert.equal(months.length, 12)
  assert.equal(months[0].count, 5)
  assert.equal(months[1].count, 1)
  assert.equal(months[11].count, 0)
  assert.equal(rows[1].cancellationLabel, 'Rechazada')
  assert.deepEqual(totals, {
    count: 6, total: 164.21, valid: 2, validAmount: 0.3, pending: 1, pendingAmount: 100.25,
    canceled: 2, canceledAmount: 62.36, other: 1, otherAmount: 1.3, recipients: 2,
  })
})

test('one line per CFDI regardless of payment count, accent-insensitive filters include fiscal references', () => {
  const annual = data()
  const report = buildCfdiReport(annual, { month: 1, status: 'valid', search: ' MARIA ' })
  assert.equal(report.totals.count, 2)
  assert.equal(report.months.length, 1)
  assert.equal(report.months[0].total, 0.3)
  assert.equal(report.rows[0].paymentRefs, 'PT-12,PT-13')
  assert.equal(buildCfdiReport(annual, { ...filter, search: 'pt003' }).totals.pending, 1)
  assert.equal(buildCfdiReport(annual, { ...filter, search: 'pt-13' }).totals.count, 6)
  assert.equal(buildCfdiReport(annual, { ...filter, month: 3 }).totals.count, 0)
  assert.equal(annual.rows.length, 6)
  assert.throws(() => cfdiInvoice(record({ amount: null })))
})

function setup({ user = session, bridge = 'PT', rows = records, local = false, fail = false } = {}) {
  const calls = [], headers = {}, logs = []
  const modules = {
    'node:crypto': { createHash },
    '../../../shared/utils/cfdiDashboard': { cfdiYear, cfdiInvoice, cfdiStates, buildCfdiReport },
    '../../utils/db': {
      runWithBridgeAgentId: (id, fn) => { assert.equal(id, bridge); return fn() },
      runRawSqlStatement: (sql, params) => {
        calls.push({ sql, params })
        if (fail) throw Object.assign(new Error('confidential SQL'), { code: 'ER_BAD_FIELD_ERROR' })
        return rows
      },
    },
    '../../utils/local-central-api': { usesLocalCentralApi: () => local },
    '../../utils/local-fiscal-membership': { localFiscalMembership: () => { throw { statusCode: 409 } } },
    '../../utils/cfdi-dashboard-xlsx': { buildCfdiDashboardXlsx: report => report },
  }
  const source = readFileSync(new URL('../server/api/invoices/mine.post.ts', import.meta.url), 'utf8')
  const exports = {}
  runInNewContext(ts.transpile(source, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }), {
    exports, require: name => modules[name], defineEventHandler: fn => fn, readBody: e => e.body,
    createError: o => Object.assign(new Error(o.message), o),
    setResponseHeader: (_, k, v) => { headers[k.toLowerCase()] = v },
    console: { error: (...args) => logs.push(args) },
  })
  const invoke = (body = { year: 2026 }) => exports.default({
    body, context: { user, dbBridgeAgentId: bridge, auroraRequestId: 'ref-1' },
  })
  return { invoke, calls, headers, logs }
}

test('annual read uses signed financial identity and campus only and never selects provider payloads', async () => {
  const s = setup()
  const result = await s.invoke()
  assert.equal(result.rows.length, records.length)
  assert.equal(s.headers['cache-control'], 'private, no-store')
  assert.equal(s.calls.length, 1)
  const { sql, params } = s.calls[0]
  assert.match(sql, /FROM facturas\b/i)
  assert.match(sql, /LOWER\(TRIM\(created_by\)\)/i)
  assert.match(sql, /plantel = \?/i)
  assert.match(sql, /provider_invoice_id/)
  assert.doesNotMatch(sql, /SELECT \*|provider_snapshot|correo|INSERT|UPDATE|DELETE|JOIN/i)
  assert.deepEqual(Array.from(params), ['admin@example.org', 'PT', '2026-01-01', '2027-01-01'])
  assert.equal(result.email, 'admin@example.org')
})

test('no access for other roles, global scope, missing identity or inconsistent local machine', async () => {
  for (const user of [null, { ...session, hasFinancialAccess: false }, { ...session, email: '' },
    { ...session, active_plantel: 'GLOBAL' }, { ...session, active_plantel: 'PM' }]) {
    const s = setup({ user })
    await assert.rejects(s.invoke(), e => e.statusCode === 403)
    assert.equal(s.calls.length, 0)
  }
  const s = setup({ local: true })
  await assert.rejects(s.invoke(), e => e.statusCode === 409)
  assert.equal(s.calls.length, 0)
})

test('malformed filters, owner overrides and forged exports are rejected before reading', async () => {
  const s = setup()
  for (const patch of [{ year: '2026 OR 1' }, { month: 13 }, { status: 'all' }, { email: 'other' },
    { plantel: 'CM' }, { export: true }, { search: 'a'.repeat(101) }, { rows: [] }]) {
    await assert.rejects(s.invoke({ year: 2026, ...patch }), e => e.statusCode === 400)
  }
  assert.equal(s.calls.length, 0)
})

test('export re-reads the same scope, includes every filtered page and rejects a stale view', async () => {
  const rows = Array.from({ length: 30 }, (_, i) => record({ folio: 'A' + i }))
  const s = setup({ rows })
  const { version } = await s.invoke()
  const request = { year: 2026, export: true, version, month: 1, status: 'valid', search: 'a' }
  const book = await s.invoke(request)
  assert.equal(book.totals.count, 30)
  assert.equal(book.rows.length, 30)
  assert.equal(book.totals.total, 3)
  assert.match(s.headers['content-disposition'], /2026-01\.xlsx/)
  rows[0].status = 'canceled'
  await assert.rejects(s.invoke(request), e => e.statusCode === 409)
})

test('failures report a traceable reference instead of a false zero or a leaked database message', async () => {
  const s = setup({ fail: true })
  await assert.rejects(s.invoke(), e => e.statusCode === 503 && e.data.requestId === 'ref-1')
  assert.match(JSON.stringify(s.logs), /ER_BAD_FIELD_ERROR/)
  assert.doesNotMatch(JSON.stringify(s.logs), /confidential SQL|admin@example/)
})

test('ambiguous legacy invoice prefixes need a matching student at the same signed campus', async () => {
  for (const [plantel, legacy] of [['PREEM', 'PR'], ['PREET', 'PR'], ['ISM', 'SM']]) {
    const s = setup({ user: { ...session, active_plantel: plantel }, bridge: plantel })
    await s.invoke()
    const { sql, params } = s.calls[0]
    assert.match(sql, /EXISTS .*?FROM base b\s+WHERE b.matricula = facturas.matricula AND b.plantel = \?/s)
    assert.deepEqual(Array.from(params), ['admin@example.org', plantel, legacy, plantel, '2026-01-01', '2027-01-01'])
  }
})
