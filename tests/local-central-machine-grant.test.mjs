import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { readMachineGrant, verifyBridgeMachineGrant } from '../server/utils/local-central-machine-grant.mjs'
test('existing Bridge identity is campus scoped and bearer is not forwarded', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'aurora-grant-'))
  const token = 'br1_' + 'a'.repeat(43)
  try {
    assert.equal(await readMachineGrant('CT', root), '')
    await mkdir(path.join(root, 'state'))
    await writeFile(path.join(root, 'state', 'aurora-machine-grant.json'), JSON.stringify({ campus: 'CT', token }))
    assert.equal(await readMachineGrant('CT', root), token)
    assert.equal(await readMachineGrant('PT', root), '')
    const opts = { campus: 'CT', authorization: 'Bearer ' + token, relayUrl: 'http://relay:8787', clientToken: 'existing-client-token' }
    assert.equal(await verifyBridgeMachineGrant({ ...opts, fetchRequest: async (url, req) => {
      assert.equal(url.pathname, '/internal/aurora-machine/verify')
      assert.equal(req.headers.Authorization, 'Bearer existing-client-token')
      assert.deepEqual(JSON.parse(req.body), { campus: 'CT', digest: createHash('sha256').update(token).digest('hex') })
      assert.doesNotMatch(req.body, new RegExp(token))
      return Response.json({ ok: true, campus: 'CT' })
    } }), 'CT')
    assert.equal(await verifyBridgeMachineGrant({ ...opts, fetchRequest: async () => Response.json({ ok: true, campus: 'PT' }) }), null)
    assert.equal(await verifyBridgeMachineGrant({ ...opts, clientToken: '', fetchRequest: async () => assert.fail('must not call') }), null)
    assert.equal(await verifyBridgeMachineGrant({ ...opts, fetchRequest: async () => new Response(null, { status: 401 }) }), null)
    await assert.rejects(verifyBridgeMachineGrant({ ...opts, fetchRequest: async () => new Response(null, { status: 503 }) }), { statusCode: 503 })
    await assert.rejects(verifyBridgeMachineGrant({ ...opts, fetchRequest: async () => { throw new Error('offline') } }), { statusCode: 503 })
  } finally { await rm(root, { recursive: true, force: true }) }
})
