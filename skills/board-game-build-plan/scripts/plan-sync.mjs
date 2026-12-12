#!/usr/bin/env node
// Deterministic planner DAG validator & coupled-metadata synchronizer.
// Reads docs/plan/batches.json (+ arbiter rulings) and validates/synchronizes:
//   - Batch DAG (no cycles, no dangling dependsOn, no duplicate clause assignments)
//   - Active AR bindings (rejects superseded/unknown AR IDs via arbiter-query.mjs)
//   - Early shared-rules audit placement (warns if >3 card batches exist without an early audit)
//   - Component-blocker closure check against scripts/testing/inventory-baseline.json
//   - Synchronized generation of scripts/traceability-pending/<batch>.json & docs/cards/batches.md
// Usage:
//   node plan-sync.mjs [--repo .] [--apply | --check]
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { loadRulings, resolveEffective } from '../../game-rules-arbiter/scripts/arbiter-query.mjs'

const stripBom = (s) => (s || '').replace(/^\uFEFF/, '')
const normAr = (id) => {
  const m = /^AR-(\d+)$/i.exec(String(id || '').trim())
  return m ? `AR-${m[1].padStart(3, '0')}` : String(id || '').trim().toUpperCase()
}

export function validateDag(dag, rulings = [], baseline = null) {
  const errors = []
  const warnings = []
  const batches = Array.isArray(dag?.batches) ? dag.batches : []
  const byId = new Map()
  const clauseOwner = new Map()

  for (const b of batches) {
    if (!b?.id) { errors.push('batch entry missing id'); continue }
    if (byId.has(b.id)) errors.push(`duplicate batch id: ${b.id}`)
    byId.set(b.id, b)
  }

  // Dependency existence + DFS cycle detection
  const state = new Map() // 0/undef=unvisited, 1=visiting, 2=done
  const dfs = (id, stack) => {
    state.set(id, 1)
    const b = byId.get(id)
    for (const dep of b?.dependsOn || []) {
      if (!byId.has(dep)) {
        errors.push(`batch ${id}: dependsOn unknown batch "${dep}"`)
        continue
      }
      if (state.get(dep) === 1) {
        errors.push(`batch DAG cycle: ${[...stack, dep].join(' -> ')}`)
      } else if (!state.get(dep)) {
        dfs(dep, [...stack, dep])
      }
    }
    state.set(id, 2)
  }
  for (const b of batches) {
    if (b?.id && !state.get(b.id)) dfs(b.id, [b.id])
  }

  // Clause uniqueness + AR validity + superseded-AR guard
  const arSet = new Set(rulings.map((r) => r.id))
  for (const b of batches) {
    for (const cl of b.clauses || []) {
      if (clauseOwner.has(cl)) {
        errors.push(`clause "${cl}" assigned to multiple batches: ${clauseOwner.get(cl)} and ${b.id}`)
      }
      clauseOwner.set(cl, b.id)
    }
    if (rulings.length) {
      for (const rawAr of b.ars || []) {
        const ar = normAr(rawAr)
        if (!arSet.has(ar)) {
          errors.push(`batch ${b.id}: cites unknown ${ar}`)
          continue
        }
        const eff = resolveEffective(rulings, ar)
        if (eff.wasSuperseded) {
          errors.push(`batch ${b.id}: cites superseded ${ar} (must use effective ${eff.effectiveId})`)
        }
      }
    }
  }

  // Early shared-rules audit check (SETI lesson: audit after first 2-3 card batches, not 12th)
  const cardBatches = batches.filter((b) => b.kind === 'card' || /^C\d/i.test(String(b.id || '')))
  if (cardBatches.length >= 4) {
    const firstCardIdx = batches.indexOf(cardBatches[0])
    const fourthCardIdx = batches.indexOf(cardBatches[3])
    const hasEarlyAudit = batches.slice(firstCardIdx, fourthCardIdx + 1).some(
      (b) => b.kind === 'shared-rules-audit' || /shared[- ]rules|audit/i.test(`${b.id} ${b.title || ''}`),
    )
    if (!hasEarlyAudit) {
      warnings.push('No early shared-rules audit batch scheduled within the first 3 card batches (SETI lesson: audit after C02/C03, not C12).')
    }
  }

  // Component-blocker closure check against inventory-baseline.json
  const compCount = Array.isArray(baseline?.components) ? baseline.components.length : 0
  if (compCount > 0) {
    const hasCloser = batches.some((b) => b.closesBaselineComponents === true || /component.*blocker|baseline.*clos/i.test(`${b.title || ''} ${b.phase || ''}`))
    if (!hasCloser) {
      warnings.push(`inventory-baseline.json excuses ${compCount} component entries with no assigned closure batch in batches.json before Release.`)
    }
  }

  return { ok: errors.length === 0, errors, warnings, batchCount: batches.length }
}

export function renderBatchesTable(dag) {
  const lines = [
    '# Card & Build Batches',
    '',
    '> Generated from `docs/plan/batches.json` by `plan-sync.mjs`. Edit `batches.json`, not this file.',
    '',
    '| Batch | Phase | Lane | Worker | Depends on | Must use | ARs | Clauses |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
  ]
  for (const b of dag.batches || []) {
    const deps = (b.dependsOn || []).join(', ') || '-'
    const must = Array.isArray(b.mustUse) ? (b.mustUse.join(', ') || 'none') : (b.mustUse || 'none')
    const ars = (b.ars || []).join(', ') || '-'
    const cls = (b.clauses || []).length ? `${b.clauses.length}` : '-'
    lines.push(`| ${b.id} | ${b.phase || '-'} | ${b.lane || '-'} | ${b.worker || 'strong'} | ${deps} | ${must} | ${ars} | ${cls} |`)
  }
  lines.push('')
  return lines.join('\n')
}

export function syncPlan({ repo = '.', apply = false, check = false }) {
  const root = path.resolve(repo)
  const dagPath = path.join(root, 'docs', 'plan', 'batches.json')
  if (!fs.existsSync(dagPath)) {
    return { ok: false, errors: [`missing ${dagPath}`], warnings: [], drifted: [], written: [] }
  }
  const dag = JSON.parse(stripBom(fs.readFileSync(dagPath, 'utf8')))
  const { records: rulings } = loadRulings(root)
  const basePath = path.join(root, 'scripts', 'testing', 'inventory-baseline.json')
  const baseline = fs.existsSync(basePath) ? JSON.parse(stripBom(fs.readFileSync(basePath, 'utf8'))) : null

  const val = validateDag(dag, rulings, baseline)
  const drifted = []
  const written = []

  // Desired synchronized artifacts
  const desired = new Map()
  desired.set(path.join(root, 'docs', 'cards', 'batches.md'), renderBatchesTable(dag))
  for (const b of dag.batches || []) {
    if (b.status === 'done') continue
    if ((b.ars && b.ars.length) || (b.clauses && b.clauses.length)) {
      const frag = {
        batch: b.id,
        ars: (b.ars || []).map(normAr),
        clauses: b.clauses || [],
      }
      desired.set(path.join(root, 'scripts', 'traceability-pending', `${b.id}.json`), JSON.stringify(frag, null, 2) + '\n')
    }
  }

  for (const [dest, content] of desired.entries()) {
    const cur = fs.existsSync(dest) ? fs.readFileSync(dest, 'utf8').replace(/\r\n/g, '\n') : null
    if (cur !== content) {
      if (apply) {
        fs.mkdirSync(path.dirname(dest), { recursive: true })
        fs.writeFileSync(dest, content, 'utf8')
        written.push(path.relative(root, dest).replace(/\\/g, '/'))
      } else if (check) {
        drifted.push(path.relative(root, dest).replace(/\\/g, '/'))
      }
    }
  }

  const ok = val.ok && (!check || drifted.length === 0)
  return { ok, errors: val.errors, warnings: val.warnings, drifted, written, batchCount: val.batchCount }
}

function main() {
  const args = process.argv.slice(2)
  const flag = (n, def = '') => { const i = args.indexOf(n); return i >= 0 ? (args[i + 1] ?? def) : def }
  const repo = flag('--repo', '.')
  const apply = args.includes('--apply')
  const check = args.includes('--check')
  const res = syncPlan({ repo, apply, check })
  for (const w of res.warnings) console.log('WARNING: ' + w)
  for (const e of res.errors) console.log('ERROR: ' + e)
  for (const d of res.drifted) console.log('DRIFT: ' + d)
  for (const w of res.written) console.log('WROTE: ' + w)
  console.log(`PLAN SYNC ${res.ok ? 'PASS' : 'FAIL'} (${res.batchCount || 0} batches, ${res.errors.length} error(s), ${res.drifted.length} drift)`)
  process.exit(res.ok ? 0 : 1)
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { main() } catch (e) { console.error('plan-sync: ' + e.message); process.exit(1) }
}
