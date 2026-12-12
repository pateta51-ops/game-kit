import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { validateDag, syncPlan } from './plan-sync.mjs'
import { buildBrief } from './plan-brief.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const PLANCHECK = path.join(HERE, 'plancheck.py')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'planner-tools-'))
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }))

test('plancheck.py supports modular docs/plan/index.md + batches.json + batches/*.md dual-mode extraction', () => {
  const repo = path.join(tmp, 'mod-game')
  const planDir = path.join(repo, 'docs', 'plan')
  const batchesDir = path.join(planDir, 'batches')
  fs.mkdirSync(batchesDir, { recursive: true })
  fs.writeFileSync(path.join(planDir, 'index.md'), [
    '# Demo Game Build Plan',
    '## 0. How to use',
    'Shared preamble.',
    '## 3. Rules specification',
    'AR-002 applies to card-1#1.',
    '## 11. Implementation phases, prompts and Session plan',
    '### 11.1 Phases',
    '#### Phase E1 — First cards',
    'Phase E1 deliverables.',
    '### 11.4 Session plan',
    '<!-- include-batches -->',
    '## 12. Sources',
    'Done.',
  ].join('\n') + '\n')
  fs.writeFileSync(path.join(planDir, 'batches.json'), JSON.stringify({
    batches: [{ id: 'C01', phase: 'E1', worker: 'strong', mustUse: ['card-harness:cardCase'], ars: ['AR-002'], clauses: ['card-1#1'] }],
  }, null, 2))
  fs.writeFileSync(path.join(batchesDir, 'C01.md'), [
    '#### Batch C01 — First cards',
    '**Phases, in order:** E1. **Confidence:** 85%.',
    'Must use: card-harness:cardCase',
    '**Touches:** `content/effects/C01/`',
    '**Oracle cases:** card-1#1 grants 2 credits (AR-002).',
  ].join('\n') + '\n')

  const r = spawnSync('python', ['-B', PLANCHECK, planDir, '--batch', 'C01'], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr + r.stdout)
  assert.match(r.stdout, /#### Batch C01 — First cards/)
  assert.match(r.stdout, /Must use: card-harness:cardCase/)
})

test('plan-sync.mjs catches DAG cycles, superseded ARs, duplicate clauses, missing early audit, and syncs fragments cleanly', () => {
  const rulings = [
    { id: 'AR-001', status: 'SUPERSEDED', superseded_by: 'AR-002', title: 'Old', ruling: 'Old' },
    { id: 'AR-002', status: 'SETTLED-OFFICIAL', supersedes: ['AR-001'], title: 'New', ruling: 'New' },
  ]
  const badDag = {
    batches: [
      { id: 'C01', kind: 'card', dependsOn: ['C02'], ars: ['AR-001'], clauses: ['c1#1'] },
      { id: 'C02', kind: 'card', dependsOn: ['C01'], ars: ['AR-002'], clauses: ['c1#1'] },
      { id: 'C03', kind: 'card', dependsOn: [], ars: [], clauses: ['c3#1'] },
      { id: 'C04', kind: 'card', dependsOn: [], ars: [], clauses: ['c4#1'] },
    ],
  }
  const bad = validateDag(badDag, rulings, { components: ['blocker:x'] })
  assert.equal(bad.ok, false)
  assert.ok(bad.errors.some((e) => /DAG cycle/.test(e)))
  assert.ok(bad.errors.some((e) => /superseded AR-001.*AR-002/.test(e)))
  assert.ok(bad.errors.some((e) => /assigned to multiple batches/.test(e)))
  assert.ok(bad.warnings.some((w) => /early shared-rules audit/.test(w)))
  assert.ok(bad.warnings.some((w) => /excuses 1 component entries/.test(w)))

  // Clean repo sync + drift check
  const repo = path.join(tmp, 'sync-game')
  fs.mkdirSync(path.join(repo, 'docs', 'plan'), { recursive: true })
  fs.mkdirSync(path.join(repo, 'docs', 'rules-arbiter'), { recursive: true })
  fs.writeFileSync(path.join(repo, 'docs', 'rules-arbiter', 'rulings.jsonl'), rulings.map((r) => JSON.stringify(r)).join('\n') + '\n')
  fs.writeFileSync(path.join(repo, 'docs', 'plan', 'batches.json'), JSON.stringify({
    batches: [
      { id: 'C01', phase: 'E1', lane: 'A', worker: 'strong', dependsOn: [], mustUse: ['card-harness:cardCase'], ars: ['AR-002'], clauses: ['c1#1'] },
      { id: 'S-AUDIT', kind: 'shared-rules-audit', phase: 'A1', worker: 'strong', dependsOn: ['C01'], mustUse: ['none'] },
    ],
  }, null, 2))

  const before = syncPlan({ repo, check: true })
  assert.equal(before.ok, false)
  assert.ok(before.drifted.includes('docs/cards/batches.md'))
  assert.ok(before.drifted.includes('scripts/traceability-pending/C01.json'))

  const applied = syncPlan({ repo, apply: true })
  assert.equal(applied.ok, true, applied.errors.join('\n'))
  assert.equal(applied.written.length, 2)

  const after = syncPlan({ repo, check: true })
  assert.equal(after.ok, true)
  assert.equal(after.drifted.length, 0)
})

test('plan-brief.mjs builds a brief from modular plan and auto-resolves effective AR supersessions', () => {
  const repo = path.join(tmp, 'brief-game')
  fs.mkdirSync(path.join(repo, 'docs', 'plan', 'batches'), { recursive: true })
  fs.mkdirSync(path.join(repo, 'docs', 'rules-arbiter'), { recursive: true })
  fs.writeFileSync(path.join(repo, 'docs', 'rules-arbiter', 'rulings.jsonl'), [
    JSON.stringify({ id: 'AR-001', status: 'SUPERSEDED', superseded_by: 'AR-002', title: 'Old', ruling: 'Old' }),
    JSON.stringify({ id: 'AR-002', status: 'SETTLED-OFFICIAL', supersedes: ['AR-001'], title: 'Active rule', ruling: 'Grant 3 credits.' }),
  ].join('\n') + '\n')
  fs.writeFileSync(path.join(repo, 'docs', 'plan', 'index.md'), '# Plan\n## 11. Plan\n<!-- include-batches -->\n')
  fs.writeFileSync(path.join(repo, 'docs', 'plan', 'batches', 'C01.md'), '#### Batch C01 — Cards\nMust use: card-harness:cardCase\nUses AR-001.\n')

  const b = buildBrief({ repo, batch: 'C01', packet: false })
  assert.equal(b.mustLine, 'Must use: card-harness:cardCase')
  assert.match(b.markdown, /AR-001 \(SUPERSEDED -> use AR-002\)/)
  assert.match(b.markdown, /Grant 3 credits/)
})
