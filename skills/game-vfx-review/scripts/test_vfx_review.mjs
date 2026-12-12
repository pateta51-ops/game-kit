import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { validateSpecBatch } from './record.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vfx-test-'))
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }))

test('record.mjs rejects missing and duplicate spec ids up front and flags bad specs without crashing batch', () => {
  const layout = path.join(tmp, 'table.layout.json')
  fs.writeFileSync(layout, JSON.stringify({ w: 1920, h: 1080, zones: { hand: [0, 800, 400, 200], board: [400, 100, 800, 600] } }))
  const s1 = path.join(tmp, 'a.json')
  const s2 = path.join(tmp, 'b.json')
  const sNoId = path.join(tmp, 'noid.json')
  fs.writeFileSync(s1, JSON.stringify({ id: 'V1', name: 'Play', intent: 'show', trigger: 'play', frequency: 'often', end: 'done', actors: [{ id: 'c', at: 'hand' }], steps: [{ t: 0, dur: 200, actor: 'c', do: 'move', to: 'board', note: 'moves' }] }))
  fs.writeFileSync(s2, JSON.stringify({ id: 'V1', name: 'Dup', steps: [{ t: 0, dur: 100, actor: 'c', do: 'glow', note: 'dup' }] }))
  fs.writeFileSync(sNoId, JSON.stringify({ name: 'Missing id', steps: [] }))

  const dupRes = validateSpecBatch([s1, s2], layout)
  assert.ok(dupRes.fatal.some((m) => /duplicate spec id "V1"/.test(m)))

  const noIdRes = validateSpecBatch([sNoId], layout)
  assert.ok(noIdRes.fatal.some((m) => /missing required "id"/.test(m)))

  // Good + empty-steps bad spec: bad spec carries errors without crashing validation of good spec
  const sEmpty = path.join(tmp, 'empty.json')
  fs.writeFileSync(sEmpty, JSON.stringify({ id: 'V2', name: 'Empty', steps: [] }))
  const mixed = validateSpecBatch([s1, sEmpty], layout, new Set(['pulse-ring']))
  assert.equal(mixed.fatal.length, 0)
  assert.equal(mixed.parsed[0].errors.length, 0)
  assert.ok(mixed.parsed[1].errors.some((e) => /no steps/.test(e)))

  // Kit-derived kind when every step verb is in locked kit
  const sKit = path.join(tmp, 'kit.json')
  fs.writeFileSync(sKit, JSON.stringify({ id: 'V3', name: 'KitGlow', intent: 'g', trigger: 't', frequency: 'often', end: 'e', actors: [{ id: 'c', at: 'hand' }], steps: [{ t: 0, dur: 200, actor: 'c', do: 'pulse-ring', note: 'kit pulse' }] }))
  const kitRes = validateSpecBatch([sKit], layout, new Set(['pulse-ring']))
  assert.equal(kitRes.parsed[0].derivedKind, 'kit')
  assert.equal(kitRes.parsed[0].warn.length, 0)
})

test('storyboard.html uses valid glow boxShadow without leading "none," and uses textContent (no innerHTML)', () => {
  const html = fs.readFileSync(path.join(here, 'storyboard.html'), 'utf8')
  assert.doesNotMatch(html, /innerHTML\s*=/, 'storyboard must not assign innerHTML for captions')
  assert.match(html, /function boxShadowFor\(/, 'uses clean boxShadowFor helper')
  assert.doesNotMatch(html, /'none'\)\s*\+\s*\(a\.glow/, 'no invalid "none, 0 0 ..." concatenation')
  assert.match(html, /s\.to \?\? 1\.3/, 'preserves scale to 0 instead of falsy || 1.3')
})
