import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import {
  centralApiErrorCode, createLocalCentralClient, localCentralPaths, verifyLocalCentralCredential
} from '../server/utils/local-central-contract.mjs'

const ptToken = 'a'.repeat(43)
const smToken = 'b'.repeat(43)
const digest = (token) => createHash('sha256').update(token).digest('hex')
const credentials = JSON.stringify({ PT: digest(ptToken), SM: digest(smToken) })

test('recargo reconciliation forwards a pending reference without accepting policy fields', async () => {
  const pending = { conceptoId: 0, token: '151e8e7a-f536-4c9b-acad-b2a399fc181f' }
  const client = createLocalCentralClient({
    origin: 'https://central.example', campus: 'PT', token: ptToken,
    fetchRequest: async (url, request) => {
      assert.equal(url.pathname, '/api/local/v1/recargos/reconcile')
      assert.deepEqual(JSON.parse(request.body), pending)
      return Response.json({ data: null })
    },
  })
  assert.equal(await client('recargoReconcile', pending), null)
})

test('financial siblings use a named HTTPS operation with one matrícula', async () => {
  const client = createLocalCentralClient({
    origin: 'https://central.example', campus: 'PT', token: ptToken,
    fetchRequest: async (url, request) => {
      assert.equal(url.pathname, '/api/local/v1/students/financial-siblings')
      assert.deepEqual(JSON.parse(request.body), { matricula: 'PT001' })
      return Response.json({ data: { matriculas: ['PT002'] } })
    },
  })
  assert.deepEqual(await client('financialSiblings', { matricula: 'PT001' }), { matriculas: ['PT002'] })
})

test('machine credentials are bound to an individual campus', () => {
  assert.equal(verifyLocalCentralCredential(credentials, 'pt', 'Bearer ' + ptToken), 'PT')
  assert.equal(verifyLocalCentralCredential(credentials, 'SM', 'Bearer ' + smToken), 'SM')
  assert.equal(verifyLocalCentralCredential(credentials, 'SM', 'Bearer ' + ptToken), null)
  assert.equal(verifyLocalCentralCredential(credentials, 'GLOBAL', 'Bearer ' + ptToken), null)
  assert.equal(verifyLocalCentralCredential(credentials, 'constructor', 'Bearer ' + ptToken), null)
  assert.equal(verifyLocalCentralCredential(credentials, 'PT', ptToken), null)
  assert.equal(verifyLocalCentralCredential('', 'PT', 'Bearer ' + ptToken), null)
  assert.equal(verifyLocalCentralCredential('{broken', 'PT', 'Bearer ' + ptToken), null)
  assert.equal(verifyLocalCentralCredential(JSON.stringify({ PT: digest(ptToken), SM: digest(ptToken) }), 'PT', 'Bearer ' + ptToken), null)
})

test('client sends named operations to HTTPS without following redirects or sending SQL', async () => {
  const client = createLocalCentralClient({
    origin: 'https://central.example/',
    campus: 'PT',
    token: ptToken,
    fetchRequest: async (url, request) => {
      assert.equal(url.href, 'https://central.example' + localCentralPaths.studentOverlays)
      assert.equal(request.method, 'POST')
      assert.equal(request.headers.Authorization, 'Bearer ' + ptToken)
      assert.equal(request.headers['X-Aurora-Local-Campus'], 'PT')
      assert.equal(request.redirect, 'error')
      assert.deepEqual(JSON.parse(request.body), { matriculas: ['PT001'] })
      return Response.json({ data: [{ student: { matricula: 'PT001' } }] })
    }
  })
  assert.deepEqual(await client('studentOverlays', { matriculas: ['PT001'] }), [{ student: { matricula: 'PT001' } }])
  await assert.rejects(client('query', { sql: 'SELECT 1' }), { code: centralApiErrorCode.configuration })
})

test('offline failures short-circuit subsequent requests and recover after the retry interval', async () => {
  let now = 0
  let requests = 0
  const client = createLocalCentralClient({
    origin: 'https://central.example',
    campus: 'PT',
    token: ptToken,
    now: () => now,
    fetchRequest: async () => ++requests === 1 ? new Response(null, { status: 503 }) : Response.json({ data: ['ok'] })
  })

  await assert.rejects(client('concepts'), { code: centralApiErrorCode.unavailable })
  await assert.rejects(client('schoolCycles'), { code: centralApiErrorCode.unavailable })
  assert.equal(requests, 1)
  now = 15_001
  assert.deepEqual(await client('concepts'), ['ok'])
  assert.equal(requests, 2)
})

test('forbidden and malformed replies never appear as successful results', async () => {
  const config = { origin: 'https://central.example', campus: 'PT', token: ptToken }
  const forbidden = createLocalCentralClient({ ...config, fetchRequest: async () => new Response(null, { status: 403 }) })
  await assert.rejects(forbidden('schoolCycles'), { code: centralApiErrorCode.rejected, statusCode: 403 })

  const malformed = createLocalCentralClient({ ...config, fetchRequest: async () => Response.json({ ok: true }) })
  await assert.rejects(malformed('schoolCycles'), { code: centralApiErrorCode.invalidResponse })

  const insecure = createLocalCentralClient({ ...config, origin: 'http://central.example' })
  await assert.rejects(insecure('schoolCycles'), { code: centralApiErrorCode.configuration })
})

test('entire HTTP exchange is bounded while the response body stalls', async () => {
  const client = createLocalCentralClient({
    origin: 'https://central.example',
    campus: 'PT',
    token: ptToken,
    timeoutMs: 30,
    fetchRequest: async (_url, { signal }) => new Response(new ReadableStream({
      start(controller) {
        signal.addEventListener('abort', () => controller.error(signal.reason), { once: true })
      }
    }))
  })
  const keepAlive = setTimeout(() => {}, 1000)
  try {
    await assert.rejects(client('schoolCycles'), { code: centralApiErrorCode.unavailable })
  } finally {
    clearTimeout(keepAlive)
  }
})
