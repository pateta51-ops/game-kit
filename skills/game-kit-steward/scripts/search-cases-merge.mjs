// Run inside a merge with a conflict in docs/search-cases.json (cwd = worktree root).
// Writes the union of both sides by q (main's answer first); then, for each q whose answer fails
// `node kit.mjs search --check`, takes the other side's answer, and verifies the final result passes.
// Fails loudly (exit 1) if either side cannot be read or parsed, or if the final JSON/check fails.
import { execSync as x } from 'node:child_process'
import fs from 'node:fs'

const p = 'docs/search-cases.json'

function readSide(stage, label) {
  let raw
  try {
    raw = x(`git show :${stage}:${p}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  } catch (e) {
    throw new Error(`cannot read ${label} (:${stage}:${p}): ${String(e.stderr || e.message).trim()}`, { cause: e })
  }
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch (e) {
    throw new Error(`invalid JSON in ${label} (:${stage}:${p}): ${e.message}`, { cause: e })
  }
  if (!Array.isArray(parsed)) throw new Error(`${label} (:${stage}:${p}) must be a JSON array`)
  return parsed
}

// Safe JSON formatter: uses JSON.stringify on keys and values individually so strings containing `":` are never corrupted.
export function formatCase(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return JSON.stringify(obj)
  const parts = Object.entries(obj).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`)
  return `{ ${parts.join(', ')} }`
}

export function serializeCases(list) {
  const out = '[\n' + list.map((c) => '  ' + formatCase(c)).join(',\n') + '\n]\n'
  // Round-trip verify valid JSON before writing
  JSON.parse(out)
  return out
}

function main() {
  const ours = readSide(2, 'ours')
  const theirs = readSide(3, 'theirs')
  const key = (c) => String(c.q || '').toLowerCase().trim()
  const m = new Map()
  for (const c of [...ours, ...theirs]) m.set(key(c), c)
  const write = () => fs.writeFileSync(p, serializeCases([...m.values()]), 'utf8')
  write()

  const runCheck = () => {
    try {
      x('node kit.mjs search --check', { encoding: 'utf8', stdio: 'pipe' })
      return { ok: true, out: '' }
    } catch (e) {
      return { ok: false, out: String(e.stdout || '') + String(e.stderr || '') }
    }
  }

  const first = runCheck()
  if (!first.ok) {
    const o = new Map(ours.map((c) => [key(c), c]))
    const t = new Map(theirs.map((c) => [key(c), c]))
    let changed = false
    for (const [, q] of first.out.matchAll(/^search "(.+)": want /gm)) {
      const k = key({ q }), cur = m.get(k), alt = cur === t.get(k) ? o.get(k) : t.get(k)
      if (alt && cur && alt.first !== cur.first) { m.set(k, alt); changed = true }
    }
    if (changed) write()
    const second = runCheck()
    if (!second.ok) {
      console.error('search-cases-merge: merged docs/search-cases.json still fails `node kit.mjs search --check`:\n' + second.out.trim())
      process.exit(1)
    }
  }
}

import { pathToFileURL } from 'node:url'
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { main() } catch (e) { console.error('search-cases-merge: ' + e.message); process.exit(1) }
}
