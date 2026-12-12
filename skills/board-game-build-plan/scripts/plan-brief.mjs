#!/usr/bin/env node
// Generates a verified, packet-backed worker brief skeleton from docs/plan/ or docs/BUILD_PLAN.md,
// injecting exact Must use: orders, resolved effective AR rulings (via arbiter-query.mjs),
// and the Standing Collateral Classes contract.
// Usage:
//   node plan-brief.mjs --batch <id> [--repo .] [--plan docs/plan/index.md] [--out docs/briefs/<id>.md] [--no-packet]
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { loadRulings, resolveEffective } from '../../game-rules-arbiter/scripts/arbiter-query.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const MASTER_PLANCHECK = path.join(HERE, 'plancheck.py')

export function buildBrief({ repo = '.', batch, planPath = '', packet = true }) {
  const root = path.resolve(repo)
  if (!batch) throw new Error('--batch <id> is required')

  let plan = planPath ? path.resolve(root, planPath) : ''
  if (!plan) {
    const modular = path.join(root, 'docs', 'plan', 'index.md')
    const mono = path.join(root, 'docs', 'BUILD_PLAN.md')
    plan = fs.existsSync(modular) ? modular : mono
  }
  if (!fs.existsSync(plan)) throw new Error(`plan file not found: ${plan}`)

  const checker = fs.existsSync(path.join(root, 'kit', 'plan-checker', 'plancheck.py')) && !plan.includes(`${path.sep}plan${path.sep}`)
    ? path.join(root, 'kit', 'plan-checker', 'plancheck.py')
    : MASTER_PLANCHECK

  const pyArgs = ['-B', checker, plan, '--batch', batch]
  if (packet) pyArgs.push('--packet')
  const r = spawnSync('python', pyArgs, { cwd: root, encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } })
  let extracted = r.stdout || ''
  if (r.status !== 0 && packet) {
    // Graceful fallback if plan uses legacy headings without packet anchors
    const r2 = spawnSync('python', ['-B', checker, plan, '--batch', batch], { cwd: root, encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } })
    if (r2.status !== 0) throw new Error(`plancheck --batch ${batch} failed: ${(r2.stderr || r2.stdout).trim()}`)
    extracted = r2.stdout || ''
  } else if (r.status !== 0) {
    throw new Error(`plancheck --batch ${batch} failed: ${(r.stderr || r.stdout).trim()}`)
  }

  // Pull exact Must use: line from extracted batch text
  const mustLine = extracted.split(/\r?\n/).find((l) => /^\s*Must use\s*:/i.test(l))?.trim() || 'Must use: none'

  // Resolve effective AR rulings for every AR-### cited in this batch!
  const citedArs = [...new Set([...extracted.matchAll(/\bAR-\d{2,4}\b/g)].map((m) => m[0]))].sort()
  const { records: rulings } = loadRulings(root)
  const resolvedLines = []
  if (rulings.length && citedArs.length) {
    for (const ar of citedArs) {
      const eff = resolveEffective(rulings, ar)
      if (!eff.record) continue
      const chain = eff.wasSuperseded ? ` (SUPERSEDED -> use ${eff.effectiveId})` : ''
      const firstLine = (eff.record.ruling || eff.record.title).split(/\r?\n/).find((l) => l.trim()) || ''
      resolvedLines.push(`- **${ar}${chain}** [${eff.record.status}]: ${firstLine.slice(0, 180)}`)
      for (const a of eff.amendments) {
        resolvedLines.push(`  - *Amendment ${a.id}:* ${a.title}`)
      }
    }
  }

  const sections = [
    `# Worker Brief — Batch ${batch}`,
    '',
    mustLine,
    `Second-opinion / advisor gate: run \`brief-check.py ${batch} <this-file>\` before dispatch.`,
    '',
    '## Execution Rules',
    '- Isolate edits in a worktree (`worktree.mjs add`). Run Python with `python -B`.',
    '- Standing Collateral Classes apply when disclosed in PR body (additive schema/vocab, same-card earlier test updates, assertion-preserving test isolation, owner reroute swaps).',
    '- Keep PR body concise (`<= 6 KB`) and run `pr-preflight.mjs` before reporting.',
    '- Write tests against public engine API (`src/engine/api`), never record expected outputs from engine runs.',
    '',
  ]
  if (resolvedLines.length) {
    sections.push('## Effective AR Rulings (auto-resolved)', ...resolvedLines, '')
  }
  sections.push('## Extracted Batch Contract', '', extracted.trim(), '')

  return { batch, plan, mustLine, citedArs, markdown: sections.join('\n') }
}

function main() {
  const args = process.argv.slice(2)
  const flag = (n, def = '') => { const i = args.indexOf(n); return i >= 0 ? (args[i + 1] ?? def) : def }
  const res = buildBrief({
    repo: flag('--repo', '.'),
    batch: flag('--batch'),
    planPath: flag('--plan', ''),
    packet: !args.includes('--no-packet'),
  })
  const out = flag('--out', '')
  if (out) {
    const dest = path.resolve(flag('--repo', '.'), out)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.writeFileSync(dest, res.markdown, 'utf8')
    console.log(`WROTE BRIEF ${res.batch} -> ${dest} (${res.citedArs.length} AR(s) resolved)`)
  } else {
    process.stdout.write(res.markdown)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { main() } catch (e) { console.error('plan-brief: ' + e.message); process.exit(1) }
}
