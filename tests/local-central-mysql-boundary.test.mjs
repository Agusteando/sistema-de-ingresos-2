import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { assertCloudCentralMysql } from '../server/utils/central-mysql-boundary.mjs'
import { createLocalCentralClient, localCentralPaths } from '../server/utils/local-central-contract.mjs'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')

test('central SQL capability is denied locally before the pool or cache', () => {
  assert.throws(() => assertCloudCentralMysql(true), { code: 'LOCAL_CENTRAL_MYSQL_DISABLED', statusCode: 503 })
  assert.doesNotThrow(() => assertCloudCentralMysql(false))
  const source = read('../server/utils/control-escolar-central.ts')
  assert.match(source, /getControlEscolarCentralDb = \(\) => \{\s*assertCloudCentralMysql\(isLocalSystemRuntime\(\)\)\s*if \(!controlEscolarPool\)/)
  assert.match(source, /getCentralTableColumns = async \(tableName: string\) => \{\s*assertCloudCentralMysql\(isLocalSystemRuntime\(\)\)/)
  assert.match(read('../server/utils/local-central-api.ts'), /usesLocalCentralApi = \(\) => isLocalSystemRuntime\(\)/)
  assert.doesNotMatch(read('../server/api/system/health.get.ts'), /controlEscolarCentralQuery/)
  assert.doesNotMatch(read('../server/api/auth/local-handoff.get.ts'), /findExternalAuthUserByEmail/)
})

test('handoff uses the named authenticated HTTPS contract', async () => {
  const client = createLocalCentralClient({
    origin: 'https://central.example', campus: 'CT', token: 'a'.repeat(43),
    fetchRequest: async (url, options) => {
      assert.equal(url.pathname, localCentralPaths.handoffUser)
      assert.equal(options.headers['X-Aurora-Local-Campus'], 'CT')
      assert.deepEqual(JSON.parse(options.body), { email: 'user@example.test' })
      return Response.json({ data: { role: 'ROLE_ADMON', plantel: 'CT' } })
    }
  })
  assert.deepEqual(await client('handoffUser', { email: 'user@example.test' }), { role: 'ROLE_ADMON', plantel: 'CT' })
  const handler = read('../server/api/local/v1/auth/handoff-user.post.ts')
  assert.match(handler, /requireLocalCentralCampus\(event\)/)
  assert.match(handler, /!isSuperAdminRole\(user.role\) && !parsePlanteles\(user.plantel\).includes\(campus\)/)
})
