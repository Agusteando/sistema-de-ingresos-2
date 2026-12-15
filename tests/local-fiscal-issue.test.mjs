import assert from 'node:assert/strict'
import test from 'node:test'
import { createLocalCentralClient } from '../server/utils/local-central-contract.mjs'
import { issueFromLocal, issueAtCentral, fiscalContextFromLocal, fiscalContextAtCentral } from '../server/utils/local-fiscal-issue.mjs'

const body = () => ({ companyData: { legal_name: 'TEST' }, invoiceData: { customer: { matricula: 'CM001' }, facturaCon: 'IEDIS' }, localTracking: { folios: [1] } })
const options = { origin: 'https://aurora.casitaiedis.edu.mx', campus: 'CM', token: 'a'.repeat(43) }
const failure = (statusCode, data) => Object.assign(new Error('failure'), { statusCode, data })

test('local validates membership before dispatch; preserves issuer hints and strips tracking', async () => {
  const steps = []
  const result = await issueFromLocal(body(), 'CM', async matricula => { steps.push(matricula); return true },
    async (operation, payload) => {
      steps.push(operation)
      assert.equal(payload.campus, 'CM')
      assert.equal(payload.invoice.invoiceData.facturaCon, 'IEDIS')
      assert.equal(payload.invoice.localTracking, undefined)
      return { ok: true, response: { success: true, invoice_id: 'id' } }
    })
  assert.deepEqual(steps, ['CM001', 'fiscalIssue'])
  assert.equal(result.invoice_id, 'id')
})

test('no membership, malformed payload or wrong authenticated campus never stamps', async () => {
  let calls = 0
  const send = async () => { calls++; throw new Error('unexpected') }
  await assert.rejects(issueFromLocal(body(), 'CM', async () => false, send), e => e.statusCode === 404)
  await assert.rejects(issueFromLocal({ invoiceData: {} }, 'CM', async () => true, send), e => e.statusCode === 400)
  await assert.rejects(issueAtCentral({ campus: 'PT', invoice: body() }, 'CM', send), e => e.statusCode === 403)
  assert.equal(calls, 0)
})

test('central invokes native issuer exactly once and returns original provider response', async () => {
  const response = { success: true, invoice_id: 'id', facturaCon: 'IECS', factura: { id: 'id' } }
  let calls = 0
  const result = await issueAtCentral({ campus: 'CM', invoice: body() }, 'CM', async invoice => {
    calls++
    assert.equal(invoice.invoiceData.customer.matricula, 'CM001')
    assert.equal(invoice.localTracking, undefined)
    return response
  })
  assert.equal(calls, 1)
  assert.deepEqual(result, { ok: true, response })
})

test('provider validation survives gateway; ambiguous 5xx is never replayed', async () => {
  for (const status of [400, 500, 504]) {
    let calls = 0
    const result = await issueAtCentral({ campus: 'CM', invoice: body() }, 'CM', async () => {
      calls++
      throw failure(status, { providerStatus: status, providerMessage: 'SAT validation', providerCode: 'validation_error' })
    })
    await assert.rejects(issueFromLocal(body(), 'CM', async () => true, async () => result), e => {
      assert.equal(e.statusCode, status)
      assert.equal(e.data.mutationUncertain, status >= 500)
      if (status === 400) assert.equal(e.data.providerMessage, 'SAT validation')
      return true
    })
    assert.equal(calls, 1)
  }
})

test('gateway request uses dedicated deadline, does not replay, and does not poison ordinary offline transport', async () => {
  const calls = []
  const client = createLocalCentralClient({ ...options, timeoutMs: 1, fetchRequest: async (url, init) => {
    calls.push(url.pathname)
    if (url.pathname.endsWith('/issue')) {
      await new Promise(resolve => setTimeout(resolve, 10))
      assert.equal(init.signal.aborted, false)
      throw new Error('connection lost')
    }
    return Response.json({ data: true })
  } })
  await assert.rejects(client('fiscalIssue', { campus: 'CM', invoice: body() }), e => e.data.mutationUncertain === true)
  assert.equal(await client('health'), true)
  assert.deepEqual(calls, ['/api/local/v1/fiscal/issue', '/api/local/v1/health'])
})

test('invalid or lost gateway response is uncertain; credentials fail before dispatch', async () => {
  for (const response of [() => Response.json({}, { status: 502 }), () => Response.json({}), () => Response.json({ data: null })]) {
    let calls = 0
    const client = createLocalCentralClient({ ...options, fetchRequest: async () => { calls++; return response() } })
    await assert.rejects(issueFromLocal(body(), 'CM', async () => true, (op, payload) => client(op, payload)), e => e.data.mutationUncertain === true)
    assert.equal(calls, 1)
  }
  const client = createLocalCentralClient({ ...options, token: '', fetchRequest: async () => { throw new Error('must not dispatch') } })
  await assert.rejects(client('fiscalIssue', {}), e => e.code === 'CENTRAL_API_CONFIGURATION' && !e.data?.mutationUncertain)
})

test('missing invoice identity from a successful provider response is uncertain', async () => {
  const result = await issueAtCentral({ campus: 'CM', invoice: body() }, 'CM', async () => ({ success: true }))
  await assert.rejects(issueFromLocal(body(), 'CM', async () => true, async () => result), e => e.data.mutationUncertain === true)
})

test('prefill and recovery are scoped and use central profile rather than client-supplied RFC', async () => {
  let lookups = 0
  let providerCalls = 0
  const profile = { success: true, data: { tax_id: 'XAXX010101000', factura_con: 'IECS' } }
  const gateway = (operation, payload) => {
    assert.equal(operation, 'fiscalIssueContext')
    return fiscalContextAtCentral(payload, 'CM', async matricula => {
      assert.equal(matricula, 'CM001')
      lookups++
      return profile
    }, async taxId => {
      assert.equal(taxId, profile.data.tax_id)
      providerCalls++
      return { success: true, invoices: [{ invoice_id: 'id' }] }
    })
  }
  assert.deepEqual(await fiscalContextFromLocal('profile', 'CM001', 'CM', async () => true, gateway), profile)
  const result = await fiscalContextFromLocal('recovery', 'CM001', 'CM', async () => true, gateway)
  assert.equal(result.invoices[0].invoice_id, 'id')
  await assert.rejects(fiscalContextFromLocal('recovery', 'PT001', 'CM', async () => false, gateway), e => e.statusCode === 404)
  await assert.rejects(fiscalContextAtCentral({ campus: 'PT', matricula: 'PT001', kind: 'profile' }, 'CM', () => { throw new Error('unexpected') }), e => e.statusCode === 403)
  assert.equal(lookups, 2)
  assert.equal(providerCalls, 1)
})

test('recovery transport ignores short offline timeout but never poisons ordinary requests', async () => {
  const client = createLocalCentralClient({ ...options, timeoutMs: 1, fetchRequest: async (url, init) => {
    if (url.pathname.endsWith('/issue-context')) {
      await new Promise(resolve => setTimeout(resolve, 10))
      assert.equal(init.signal.aborted, false)
      return Response.json({}, { status: 503 })
    }
    return Response.json({ data: true })
  } })
  await assert.rejects(client('fiscalIssueContext', {}), e => e.statusCode === 503 && !e.data?.mutationUncertain)
  assert.equal(await client('health'), true)
})

test('malformed recovery response is not treated as an empty successful search', async () => {
  for (const response of [null, {}, { success: false, invoices: [] }, { success: true }]) {
    await assert.rejects(fiscalContextFromLocal('recovery', 'CM001', 'CM', async () => true, async () => response), e => e.statusCode === 502)
  }
})
