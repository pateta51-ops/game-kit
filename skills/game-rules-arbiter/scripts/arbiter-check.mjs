#!/usr/bin/env node
// Deterministic arbiter structural linter:
//   1. Ruling integrity on docs/rules-arbiter/rulings.jsonl (no duplicate AR IDs, valid status, non-empty text, valid source_commit).
//   2. Supersession graph integrity (no cycles, no dangling targets, superseded ARs marked SUPERSEDED).
//   3. Generic ar-map.json schema & linter (lifts fixed_values pattern: validates patterns, oneOffs, fixed,
//      excuses, subgroups, active non-superseded AR references, optional clause catalogue coverage) + --compile-map.
// Usage:
//   node arbiter-check.mjs [--repo .] [--compile-map] [--catalogue docs/cards/catalogue.md]
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { loadRulings, buildRulingGraph, resolveEffective } from './arbiter-query.mjs'

const VALID_STATUSES = new Set([
  'OWNER-DECISION',
  'SETTLED-OFFICIAL',
  'SETTLED-DERIVED',
  'ARBITER-INTERPRETATION',
  'PROVISIONAL',
  'SUPERSEDED',
])

const stripBom = (s) => (s || '').replace(/^\uFEFF/, '')
const normAr = (id) => {
  const m = /^AR-(\d+)$/i.exec(String(id || '').trim())
  return m ? `AR-${m[1].padStart(3, '0')}` : String(id || '').trim().toUpperCase()
}

export function checkRulings(records, format = 'jsonl') {
  const errors = []
  const warnings = []
  const seenIds = new Set()
  const { byId, supersededBy } = buildRulingGraph(records)

  for (const r of records) {
    if (seenIds.has(r.id)) errors.push(`duplicate ruling id: ${r.id} (${r.location})`)
    seenIds.add(r.id)

    if (format === 'jsonl') {
      if (!VALID_STATUSES.has(r.status)) {
        errors.push(`${r.id}: invalid status "${r.status}"`)
      }
      if (!r.ruling || !r.ruling.trim()) {
        errors.push(`${r.id}: empty ruling text`)
      }
      if (!r.source_commit || !/^[0-9a-f]{7,40}$/i.test(r.source_commit)) {
        errors.push(`${r.id}: missing or invalid source_commit SHA`)
      }
    }

    // Supersession graph integrity
    for (const oldId of r.supersedes || []) {
      const target = byId.get(oldId)
      if (!target) {
        errors.push(`${r.id}: supersedes unknown ${oldId}`)
      } else if (format === 'jsonl' && target.status !== 'SUPERSEDED') {
        errors.push(`${oldId}: superseded by ${r.id} but status is "${target.status}" instead of "SUPERSEDED"`)
      }
    }
    if (r.superseded_by && !byId.has(r.superseded_by)) {
      errors.push(`${r.id}: superseded_by points to unknown ${r.superseded_by}`)
    }
    const eff = resolveEffective(records, r.id)
    if (eff.cycle) errors.push(`${r.id}: supersession cycle detected (${eff.chain.join(' -> ')})`)
    if (format === 'jsonl' && r.status === 'SUPERSEDED' && !supersededBy.has(r.id) && !r.superseded_by) {
      errors.push(`${r.id}: marked SUPERSEDED with no successor`)
    }
  }

  return { ok: errors.length === 0, errors, warnings, count: records.length }
}

export function checkArMap(mapData, records, knownClauses = null) {
  const errors = []
  const warnings = []
  const { byId, supersededBy } = buildRulingGraph(records)

  const checkArRef = (arId, where) => {
    const id = normAr(arId)
    if (!byId.has(id)) {
      errors.push(`${where}: cites unknown ${id}`)
      return
    }
    const sup = supersededBy.get(id) || byId.get(id).superseded_by
    if (sup) {
      const eff = resolveEffective(records, id)
      errors.push(`${where}: cites superseded ${id} (effective ruling is ${eff.effectiveId})`)
    }
  }

  const patternIds = new Set()
  for (const p of mapData.patterns || []) {
    if (!p.id) { errors.push('patterns entry missing id'); continue }
    if (patternIds.has(p.id)) errors.push(`duplicate pattern id: ${p.id}`)
    patternIds.add(p.id)
    for (const ar of p.ars || []) checkArRef(ar, `pattern ${p.id}`)
  }

  const oneOffIds = new Set()
  for (const o of mapData.oneOffs || []) {
    if (!o.clause) { errors.push('oneOffs entry missing clause'); continue }
    if (oneOffIds.has(o.clause)) errors.push(`duplicate oneOff clause: ${o.clause}`)
    oneOffIds.add(o.clause)
    if (knownClauses && !knownClauses.has(o.clause)) warnings.push(`oneOff ${o.clause}: not found in catalogue`)
    for (const ar of o.ars || []) checkArRef(ar, `oneOff ${o.clause}`)
  }

  // Generic fixed_values schema (lifted from SETI docs/rules-arbiter/scripts/fixed_values.py)
  const fixed = mapData.fixed || {}
  for (const [pid, fields] of Object.entries(fixed)) {
    if (patternIds.size && !patternIds.has(pid)) warnings.push(`fixed[${pid}]: pattern not declared in patterns[]`)
    if (!Array.isArray(fields) || !fields.length) errors.push(`fixed[${pid}]: must be a non-empty array of field names`)
  }

  const excuses = mapData.excuses || {}
  for (const [clause, fieldMap] of Object.entries(excuses)) {
    if (knownClauses && !knownClauses.has(clause)) warnings.push(`excuses[${clause}]: clause not found in catalogue`)
    if (!fieldMap || typeof fieldMap !== 'object' || Array.isArray(fieldMap)) {
      errors.push(`excuses[${clause}]: must map fieldName -> AR-###[]`)
      continue
    }
    for (const [field, ars] of Object.entries(fieldMap)) {
      if (!Array.isArray(ars) || !ars.length) {
        errors.push(`excuses[${clause}].${field}: must cite at least one AR`)
        continue
      }
      for (const ar of ars) checkArRef(ar, `excuses[${clause}].${field}`)
    }
  }

  const subgroups = mapData.subgroups || {}
  for (const [sg, spec] of Object.entries(subgroups)) {
    if (spec?.parent && patternIds.size && !patternIds.has(spec.parent)) {
      errors.push(`subgroups[${sg}]: unknown parent pattern ${spec.parent}`)
    }
    for (const ar of spec?.ars || []) checkArRef(ar, `subgroups[${sg}]`)
  }

  return { ok: errors.length === 0, errors, warnings }
}

export function compileArMapMarkdown(mapData) {
  const out = [
    '# Rules Arbiter — AR Map',
    '',
    '> Generated from `docs/rules-arbiter/ar-map.json` by `arbiter-check.mjs --compile-map`. Edit `ar-map.json`, not this file.',
    '',
    '## Patterns',
    '| Pattern | ARs | Summary | Fixed fields |',
    '| --- | --- | --- | --- |',
  ]
  const fixed = mapData.fixed || {}
  for (const p of [...(mapData.patterns || [])].sort((a, b) => String(a.id).localeCompare(String(b.id)))) {
    const flds = (fixed[p.id] || []).join(', ') || '-'
    out.push(`| ${p.id} | ${(p.ars || []).join(', ')} | ${p.summary || ''} | ${flds} |`)
  }
  out.push('', '## One-offs', '| Clause | ARs | Summary |', '| --- | --- | --- |')
  for (const o of [...(mapData.oneOffs || [])].sort((a, b) => String(a.clause).localeCompare(String(b.clause)))) {
    out.push(`| ${o.clause} | ${(o.ars || []).join(', ')} | ${o.summary || ''} |`)
  }
  const excEntries = Object.entries(mapData.excuses || {}).sort(([a], [b]) => a.localeCompare(b))
  if (excEntries.length) {
    out.push('', '## Excused unprinted fields', '| Clause | Field | ARs |', '| --- | --- | --- |')
    for (const [clause, fMap] of excEntries) {
      for (const [field, ars] of Object.entries(fMap)) {
        out.push(`| ${clause} | ${field} | ${ars.join(', ')} |`)
      }
    }
  }
  out.push('')
  return out.join('\n')
}

export function runArbiterCheck({ repo = '.', compileMap = false, cataloguePath = '' }) {
  const root = path.resolve(repo)
  const arbDir = path.join(root, 'docs', 'rules-arbiter')
  const { format, records } = loadRulings(root)
  const errors = []
  const warnings = []

  if (format === 'none') {
    errors.push('No docs/rules-arbiter/rulings.jsonl or rulings-log.md found.')
    return { ok: false, errors, warnings }
  }

  const rRes = checkRulings(records, format)
  errors.push(...rRes.errors)
  warnings.push(...rRes.warnings)

  let knownClauses = null
  const catFile = cataloguePath ? path.resolve(root, cataloguePath) : path.join(root, 'docs', 'cards', 'catalogue.md')
  if (fs.existsSync(catFile)) {
    const catText = stripBom(fs.readFileSync(catFile, 'utf8'))
    const ids = [...catText.matchAll(/\b([a-z0-9][a-z0-9-]*#\d+)\b/g)].map((m) => m[1])
    if (ids.length) knownClauses = new Set(ids)
  }

  const mapJsonPath = path.join(arbDir, 'ar-map.json')
  if (fs.existsSync(mapJsonPath)) {
    const mapData = JSON.parse(stripBom(fs.readFileSync(mapJsonPath, 'utf8')))
    const mRes = checkArMap(mapData, records, knownClauses)
    errors.push(...mRes.errors)
    warnings.push(...mRes.warnings)
    if (compileMap && mRes.ok) {
      fs.writeFileSync(path.join(arbDir, 'ar-map.md'), compileArMapMarkdown(mapData), 'utf8')
    }
  } else if (fs.existsSync(path.join(arbDir, 'ar-map.md'))) {
    // Legacy ar-map.md sanity check: warn on review-appendix clutter or superseded AR citations
    const md = stripBom(fs.readFileSync(path.join(arbDir, 'ar-map.md'), 'utf8'))
    const reviewSecs = [...md.matchAll(/^##\s+.*(?:Codex|review|Correction)/gim)]
    if (reviewSecs.length >= 3) {
      warnings.push(`legacy ar-map.md has ${reviewSecs.length} appended review/correction sections; migrate to canonical ar-map.json`)
    }
  }

  return { ok: errors.length === 0, format, rulingsCount: records.length, errors, warnings }
}

function main() {
  const args = process.argv.slice(2)
  const flag = (n, def = '') => { const i = args.indexOf(n); return i >= 0 ? (args[i + 1] ?? def) : def }
  const res = runArbiterCheck({
    repo: flag('--repo', '.'),
    compileMap: args.includes('--compile-map'),
    cataloguePath: flag('--catalogue', ''),
  })
  for (const w of res.warnings) console.log('WARNING: ' + w)
  for (const e of res.errors) console.log('ERROR: ' + e)
  console.log(`ARBITER CHECK ${res.ok ? 'PASS' : 'FAIL'} (${res.format}, ${res.rulingsCount || 0} rulings, ${res.errors.length} error(s), ${res.warnings.length} warning(s))`)
  process.exit(res.ok ? 0 : 1)
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { main() } catch (e) { console.error('arbiter-check: ' + e.message); process.exit(1) }
}
