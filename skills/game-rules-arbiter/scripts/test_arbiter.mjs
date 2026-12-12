import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { loadRulings, resolveEffective, findRelated, emitDelta, compileRulingsMarkdown } from './arbiter-query.mjs'
import { checkRulings, checkArMap, compileArMapMarkdown, runArbiterCheck } from './arbiter-check.mjs'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'arbiter-test-'))
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }))

test('rulings.jsonl supports multi-hop --effective supersession, amendments, --related, --delta, and --compile', () => {
  const repo = path.join(tmp, 'game1')
  const arbDir = path.join(repo, 'docs', 'rules-arbiter')
  fs.mkdirSync(arbDir, { recursive: true })
  const rows = [
    {
      id: 'AR-054', title: 'Next anomaly', status: 'SUPERSEDED', superseded_by: 'AR-056',
      source_commit: 'aaaa111', checked_sources: ['dossier/rules/rulebook.md'],
      ruling: 'Old reading 1.', cards: ['et-14'],
    },
    {
      id: 'AR-056', title: 'Next anomaly v2', status: 'SUPERSEDED', supersedes: ['AR-054'], superseded_by: 'AR-058',
      source_commit: 'aaaa222', checked_sources: ['dossier/art/game/et-14-a.jpg'],
      ruling: 'Old reading 2.', cards: ['et-14'],
    },
    {
      id: 'AR-058', title: 'Next anomaly final', status: 'SETTLED-OFFICIAL', supersedes: ['AR-056'],
      source_commit: 'aaaa333', checked_sources: ['dossier/art/game/et-14-a.jpg', 'dossier/faq/faq.md'],
      ruling: 'Clockwise next untriggered anomaly sector.', cards: ['et-14', 'et-17'],
      oracle_cases: ['et-14 picks clockwise next anomaly'],
    },
    {
      id: 'AR-064', title: 'Anomaly edge amendment', status: 'ARBITER-INTERPRETATION', amends: ['AR-058'],
      source_commit: 'aaaa444', checked_sources: ['dossier/components/board.csv'],
      ruling: 'Skip already-triggered anomalies when scanning clockwise.', cards: ['et-17'],
    },
  ]
  fs.writeFileSync(path.join(arbDir, 'rulings.jsonl'), rows.map((r) => JSON.stringify(r)).join('\n') + '\n')

  const { format, records } = loadRulings(repo)
  assert.equal(format, 'jsonl')
  const eff = resolveEffective(records, 'AR-054')
  assert.equal(eff.effectiveId, 'AR-058')
  assert.equal(eff.wasSuperseded, true)
  assert.deepEqual(eff.chain, ['AR-054', 'AR-056', 'AR-058'])
  assert.equal(eff.amendments.length, 1)
  assert.equal(eff.amendments[0].id, 'AR-064')

  const rel = findRelated(records, 'clockwise anomaly')
  assert.ok(rel.length >= 2)
  assert.equal(rel[0].record.id, 'AR-058')

  const delta = emitDelta(repo, 'AR-054')
  assert.equal(delta.effectiveId, 'AR-058')
  assert.match(delta.section3Row, /^\| AR-058 \| SETTLED-OFFICIAL \|/)
  assert.deepEqual(delta.oracle_cases, ['et-14 picks clockwise next anomaly'])

  const md = compileRulingsMarkdown(records)
  assert.match(md, /## AR-054 .*\[SUPERSEDED by AR-056\]/)
  assert.match(md, /## AR-058 .*\[AMENDED by AR-064\]/)
})

test('arbiter-check.mjs enforces structural ruling integrity (duplicates, supersession graph) and ar-map.json active-AR/excuse rules', () => {
  const repo = path.join(tmp, 'game2')
  const arbDir = path.join(repo, 'docs', 'rules-arbiter')
  fs.mkdirSync(arbDir, { recursive: true })

  // Duplicate AR ID and dangling supersession MUST fail structural integrity
  const badRows = [
    { id: 'AR-001', title: 'First', status: 'ARBITER-INTERPRETATION', source_commit: '1234567', ruling: 'Rule A.' },
    { id: 'AR-001', title: 'Dup', status: 'ARBITER-INTERPRETATION', source_commit: '1234568', supersedes: ['AR-999'], ruling: 'Rule B.' },
  ]
  const badRes = checkRulings(badRows, 'jsonl')
  assert.equal(badRes.ok, false)
  assert.ok(badRes.errors.some((e) => /duplicate ruling id: AR-001/.test(e)))
  assert.ok(badRes.errors.some((e) => /supersedes unknown AR-999/.test(e)))

  // Clean rulings + ar-map referencing superseded AR MUST fail
  const goodRows = [
    {
      id: 'AR-001', title: 'Old', status: 'SUPERSEDED', superseded_by: 'AR-002',
      source_commit: '1234567', checked_sources: ['dossier/art/game/c1-a.jpg'],
      ruling: 'Old.',
    },
    {
      id: 'AR-002', title: 'New', status: 'SETTLED-OFFICIAL', supersedes: ['AR-001'],
      source_commit: '1234568', checked_sources: ['dossier/art/game/c1-a.jpg', 'dossier/faq/official.md'],
      ruling: 'New active rule.',
    },
  ]
  assert.equal(checkRulings(goodRows, 'jsonl').ok, true)

  const badMap = {
    patterns: [{ id: 'P-01', ars: ['AR-001'], summary: 'Stale ref' }],
    oneOffs: [],
    fixed: { 'P-01': ['amount'] },
    excuses: { 'card-1#1': { optional: ['AR-999'] } },
  }
  const mBad = checkArMap(badMap, goodRows)
  assert.equal(mBad.ok, false)
  assert.ok(mBad.errors.some((e) => /superseded AR-001.*AR-002/.test(e)))
  assert.ok(mBad.errors.some((e) => /unknown AR-999/.test(e)))

  const goodMap = {
    patterns: [{ id: 'P-01', ars: ['AR-002'], summary: 'Active ref' }],
    oneOffs: [{ clause: 'card-1#1', ars: ['AR-002'], summary: 'One-off' }],
    fixed: { 'P-01': ['amount'] },
    excuses: { 'card-1#1': { optional: ['AR-002'] } },
  }
  fs.writeFileSync(path.join(arbDir, 'rulings.jsonl'), goodRows.map((r) => JSON.stringify(r)).join('\n') + '\n')
  fs.writeFileSync(path.join(arbDir, 'ar-map.json'), JSON.stringify(goodMap, null, 2))
  const full = runArbiterCheck({ repo, compileMap: true })
  assert.equal(full.ok, true, full.errors.join('\n'))
  assert.match(compileArMapMarkdown(goodMap), /\| P-01 \| AR-002 \|/)
  assert.ok(fs.existsSync(path.join(arbDir, 'ar-map.md')))
})

test('retrospective real-SETI test: --effective resolves AR-047 -> AR-056 -> AR-058, AR-122 -> AR-131, and inline amendment notes', () => {
  const seti = process.env.SETI_REPO || '' // the real game's checkout; the test is skipped without it
  if (!seti || !fs.existsSync(path.join(seti, 'docs/rules-arbiter/rulings-log.md'))) return
  const { records } = loadRulings(seti)
  const e47 = resolveEffective(records, 'AR-047')
  assert.equal(e47.effectiveId, 'AR-058', `expected AR-058, got chain ${e47.chain.join(' -> ')}`)
  assert.deepEqual(e47.chain, ['AR-047', 'AR-056', 'AR-058'])
  const e122 = resolveEffective(records, 'AR-122')
  assert.equal(e122.effectiveId, 'AR-131', `expected AR-131, got chain ${e122.chain.join(' -> ')}`)
  const e07 = resolveEffective(records, 'AR-007')
  assert.ok(e07.notes.length >= 1, 'should attach stray Codex amendment notes to AR-007')
  const chk = runArbiterCheck({ repo: seti })
  assert.ok(chk.errors.some((e) => /duplicate ruling id: AR-130/.test(e)), 'should catch SETI duplicate ## AR-130 heading')
  assert.ok(chk.warnings.some((w) => /review\/correction sections/.test(w)), 'should flag legacy SETI ar-map.md appendix clutter')
})
