import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { makeLocalAvatar, localAvatarDataUrl } from '../utils/localAvatar.mjs'

const handlerSource = readFileSync(new URL('../server/api/directory/photo.get.ts', import.meta.url), 'utf8')
const modalSource = readFileSync(new URL('../components/NoAdeudoModal.vue', import.meta.url), 'utf8')

function setup(photo) {
  const headers = {}
  const calls = []
  const handler = new Function(
    'getWorkspaceDirectoryPhoto', 'isCasitaWorkspaceEmail', 'defineEventHandler', 'getQuery',
    'setResponseHeader', 'sendRedirect', 'makeLocalAvatar', 'console',
    handlerSource.replace(/^import .*$/gm, '')
      .replace('event: Parameters<typeof setResponseHeader>[0], label: string', 'event, label')
      .replace('(email: unknown, name: unknown)', '(email, name)')
      .replace('error: any', 'error')
      .replace('export default defineEventHandler', 'return defineEventHandler')
  )(async email => { calls.push(email); return photo(email) },
    email => email.endsWith('@casitaiedis.edu.mx'), fn => fn, event => event.query,
    (_, key, value) => { headers[key] = value },
    (_, url) => { throw new Error('Unexpected redirect: ' + url) },
    makeLocalAvatar, { warn() {} })
  return { handler, headers, calls }
}

test('missing or external email returns private local SVG without a directory lookup', async () => {
  const { handler, headers, calls } = setup(() => { throw new Error('unexpected lookup') })
  for (const email of ['', 'person@example.test']) {
    const svg = await handler({ query: { email, name: 'Ana Pérez' } })
    assert.match(svg, />AP<\/text>/)
    assert.equal(headers['Content-Type'], 'image/svg+xml; charset=utf-8')
    assert.equal(headers['Cache-Control'], 'private, max-age=60')
  }
  assert.deepEqual(calls, [])
})

test('missing Workspace photo falls back locally', async () => {
  const { handler, calls } = setup(() => null)
  assert.match(await handler({ query: { email: 'ANA@casitaiedis.edu.mx', name: 'Ana Pérez' } }), />AP<\/text>/)
  assert.deepEqual(calls, ['ana@casitaiedis.edu.mx'])
})

test('Workspace failure falls back locally', async () => {
  const { handler } = setup(() => { throw new Error('unavailable') })
  assert.match(await handler({ query: { email: 'ana@casitaiedis.edu.mx', name: 'Ana Pérez' } }), />AP<\/text>/)
})

test('real Workspace photo preserves bytes and existing caching', async () => {
  const jpeg = Buffer.from([255, 216, 255])
  const { handler, headers } = setup(() => jpeg)
  assert.equal(await handler({ query: { email: 'ana@casitaiedis.edu.mx' } }), jpeg)
  assert.equal(headers['Content-Type'], 'image/jpeg')
  assert.equal(headers['Cache-Control'], 'public, max-age=86400, stale-while-revalidate=604800')
})

test('initials match SIPAE pattern and escape XML metacharacters', () => {
  assert.match(makeLocalAvatar('Ana María Pérez'), />AP<\/text>/)
  assert.match(makeLocalAvatar('Ángel'), />ÁN<\/text>/)
  assert.match(makeLocalAvatar('< &'), />&lt;&amp;<\/text>/)
  assert.match(makeLocalAvatar(''), />US<\/text>/)
  assert.match(makeLocalAvatar('   '), />U<\/text>/)
})

test('No Adeudo fallback is a local data URL with its existing palette', () => {
  const source = modalSource.match(/const fallbackUserPhoto = \(user\) => \{[\s\S]*?\n\}/)[0]
  const fallback = new Function('localAvatarDataUrl', source + '\nreturn fallbackUserPhoto')(localAvatarDataUrl)
  const url = fallback({ displayName: 'Ana Pérez', email: 'private@example.test' })
  assert.ok(url.startsWith('data:image/svg+xml,'))
  const svg = decodeURIComponent(url.split(',').slice(1).join(','))
  assert.match(svg, />AP<\/text>/)
  assert.ok(svg.includes('#dfe8df') && svg.includes('#2f7d38'))
  assert.ok(!svg.includes('private@example.test') && !svg.includes('Ana Pérez'))
  assert.match(decodeURIComponent(fallback({})), />CE<\/text>/)
})

test('both existing photo priorities remain and no third-party fallback survives', () => {
  assert.ok(modalSource.includes('selectedControlUser.avatar || selectedControlUser.picture || fallbackUserPhoto(selectedControlUser)'))
  assert.ok(modalSource.includes('user.avatar || user.picture || fallbackUserPhoto(user)'))
  for (const source of [handlerSource, modalSource]) assert.ok(!source.includes('ui-avatars.com'))
})
