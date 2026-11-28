// Theme sanitising and theme codes: untrusted input must never break the app.
import { test } from 'node:test'
import assert from 'node:assert/strict'

;(globalThis as Record<string, unknown>).btoa ??= (s: string) => Buffer.from(s, 'binary').toString('base64')
;(globalThis as Record<string, unknown>).atob ??= (s: string) => Buffer.from(s, 'base64').toString('binary')

const { PRESETS, SKINS, sanitize, encode, decode, mix, luminance, withSkin } = await import('../src/theme.ts')
const { sunAt } = await import('../src/light.ts')

test('every preset survives sanitize unchanged', () => {
  for (const p of PRESETS) assert.deepEqual(sanitize(p), p)
})

test('theme code round-trips every preset', () => {
  for (const p of PRESETS) assert.deepEqual(decode(encode(p)), p)
})

test('bad fields fall back per field, good ones are kept', () => {
  const t = sanitize({ body: '#123456', accent: 'red', rpm: 99, motion: 9, finish: 'lava', ticks: 'yes', lightAngle: 900, shadow: -2, placement: 'side', keySize: 'xl' })
  assert.equal(t.body, '#123456')
  assert.equal(t.accent, PRESETS[0].accent)
  assert.equal(t.rpm, PRESETS[0].rpm)
  assert.equal(t.motion, 1.5)
  assert.equal(t.finish, PRESETS[0].finish)
  assert.equal(t.ticks, PRESETS[0].ticks)
  assert.equal(t.lightAngle, 359)
  assert.equal(t.shadow, 0)
  assert.equal(t.placement, PRESETS[0].placement)
  assert.equal(t.keySize, PRESETS[0].keySize)
})

test('garbage codes are rejected, not thrown', () => {
  for (const c of ['', 'hello', 'AKV1.', 'AKV1.!!!', 'AKV1.' + 'A'.repeat(7000), 'AKV1.bm90IGpzb24', 'SPN1.e30']) assert.equal(decode(c), null)
})

test('script-like strings cannot reach colour fields', () => {
  const t = sanitize({ body: '#fff;background:url(x)', name: '<img onerror=1>'.repeat(5) })
  assert.equal(t.body, PRESETS[0].body)
  assert.ok(t.name.length <= 24)
})

test('every crate skin applies cleanly and keeps the rest of the theme', () => {
  for (const s of SKINS) {
    const t = withSkin(PRESETS[1], s.id)
    assert.equal(t.skin, s.id)
    assert.equal(t.record, s.record)
    assert.equal(t.finish, s.finish)
    assert.equal(t.body, PRESETS[1].body)
  }
})

test('sun light moves across the day and sits higher at noon', () => {
  const at = (h: number) => sunAt(new Date(2026, 5, 1, h, 0))
  assert.ok(at(8).az < at(17).az, 'sun travels from one side to the other')
  assert.ok(at(12).elev > at(8).elev && at(12).elev > at(17).elev, 'noon is highest')
  assert.ok(at(23).elev > 0.5, 'night uses a lamp overhead')
})

test('colour helpers behave', () => {
  assert.equal(mix('#000000', '#ffffff', 0.5), '#808080')
  assert.ok(luminance('#ffffff') > luminance('#777777'))
  assert.ok(luminance('#777777') > luminance('#000000'))
})
