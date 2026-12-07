import test from 'node:test'
import assert from 'node:assert/strict'
import { createStationStore, STATION_IDS, MAX_FRAME_BYTES } from '../server/utils/stations-store.mjs'

const make = () => {
  let now = 1_000, n = 0
  const store = createStationStore({ now: () => now, newId: () => `session-${++n}` })
  return { store, advance: ms => { now += ms } }
}
const id = '1083097216', owner = 'station@example.org'
const jpeg = Buffer.from([255, 216, 255, 224, 0, 2, 255, 217])
const status = code => error => error.statusCode === code

test('only the 17 fixed stations are visible and eligible', () => {
  const { store } = make()
  assert.equal(STATION_IDS.length, 17)
  assert.equal(store.list().length, 17)
  assert.throws(() => store.start('459173674', owner, 'Outside fleet'), status(404))
})
test('publication is tied to the active owner and session; no takeover', () => {
  const { store } = make()
  const { sessionId } = store.start(id, owner, 'PC A')
  assert.throws(() => store.start(id, 'other@example.org', 'PC B'), status(409))
  assert.throws(() => store.publish(id, 'other@example.org', sessionId, jpeg, 0), status(403))
  assert.throws(() => store.publish(id, owner, 'wrong', jpeg, 0), status(403))
  store.publish(id, owner, sessionId, jpeg, 0)
  assert.deepEqual(store.image(id), jpeg)
  assert.equal(store.list().find(s => s.id === id).name, 'PC A')
  assert.ok(!JSON.stringify(store.list()).includes(sessionId))
})
test('requests are capture-only and acknowledged by new frames', () => {
  const { store, advance } = make()
  const { sessionId } = store.start(id, owner, 'PC A')
  assert.equal(store.request(), 1)
  assert.equal(store.poll(id, owner, sessionId).requested, 1)
  assert.equal(store.list().find(s => s.id === id).pending, true)
  store.publish(id, owner, sessionId, jpeg, 1)
  assert.equal(store.list().find(s => s.id === id).pending, false)
  const prev = store.list().find(s => s.id === id).version
  advance(2000)
  store.publish(id, owner, sessionId, jpeg, 1)
  assert.notEqual(store.list().find(s => s.id === id).version, prev)
  assert.equal(store.request('120384636'), 0)
})
test('invalid, oversized and excessive frames are rejected', () => {
  const { store } = make()
  const { sessionId } = store.start(id, owner, 'PC A')
  assert.throws(() => store.publish(id, owner, sessionId, Buffer.from('not an image'), 0), status(400))
  assert.throws(() => store.publish(id, owner, sessionId, Buffer.alloc(MAX_FRAME_BYTES + 1), 0), status(413))
  store.publish(id, owner, sessionId, jpeg, 0)
  assert.throws(() => store.publish(id, owner, sessionId, jpeg, 0), status(429))
})
test('stop and expired sharing remove the latest image and cannot be restarted remotely', () => {
  const { store, advance } = make()
  let { sessionId } = store.start(id, owner, 'PC A')
  store.publish(id, owner, sessionId, jpeg, 0)
  store.stop(id, owner, sessionId)
  assert.throws(() => store.image(id), status(404))
  assert.equal(store.request(id), 0)
  assert.throws(() => store.poll(id, owner, sessionId), status(403))
  sessionId = store.start(id, owner, 'PC A').sessionId
  store.publish(id, owner, sessionId, jpeg, 0)
  advance(25001)
  assert.equal(store.list().find(s => s.id === id).online, false)
  assert.throws(() => store.image(id), status(404))
  assert.throws(() => store.publish(id, owner, sessionId, jpeg, 0), status(403))
})

test('station invitations are scoped, single-use and expire', () => {
  const { store, advance } = make()
  const { token } = store.invite(id)
  assert.throws(() => store.redeem('120384636', token, 'Other'), status(403))
  assert.throws(() => store.redeem(id, 'wrong', 'PC'), status(403))
  const { sessionId } = store.redeem(id, token, 'PC')
  store.stop(id, id, sessionId)
  assert.throws(() => store.redeem(id, token, 'PC'), status(403))
  const second = store.invite(id).token
  advance(600001)
  assert.throws(() => store.redeem(id, second, 'PC'), status(403))
})
test('a failed or expired station never interrupts other stations', () => {
  const { store, advance } = make()
  const other = '120384636'
  const a = store.redeem(id, store.invite(id).token, 'A').sessionId
  const b = store.redeem(other, store.invite(other).token, 'B').sessionId
  store.publish(id, id, a, jpeg, 0)
  advance(24000)
  store.publish(other, other, b, jpeg, 0)
  advance(1001)
  assert.equal(store.request(), 1)
  assert.throws(() => store.image(id), status(404))
  assert.deepEqual(store.image(other), jpeg)
  assert.equal(store.poll(other, other, b).requested, 1)
})
