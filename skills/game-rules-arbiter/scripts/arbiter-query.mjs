#!/usr/bin/env node
// Structured query, supersession-chain resolver, conflict finder, ar-delta emitter, and Markdown compiler
// for rules arbiters, planners, and blind reading judges.
// Supports both canonical `docs/rules-arbiter/rulings.jsonl` (+ `ar-map.json`) and legacy `rulings-log.md` (+ `ar-map.md`).
// Usage:
//   node arbiter-query.mjs --ar AR-131 [--repo .]
//   node arbiter-query.mjs --effective AR-054,AR-122 [--repo .]
//   node arbiter-query.mjs --related "anomaly trigger order" [--repo .]
//   node arbiter-query.mjs --delta AR-131 [--repo .]
//   node arbiter-query.mjs --card sa-20 [--repo .]
//   node arbiter-query.mjs --pattern P-19 [--repo .]
//   node arbiter-query.mjs --compile [--repo .]
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const stripBom = (s) => (s || '').replace(/^\uFEFF/, '')
const normAr = (id) => {
  const m = /^AR-(\d+)$/i.exec(String(id || '').trim())
  return m ? `AR-${m[1].padStart(3, '0')}` : String(id || '').trim().toUpperCase()
}

export function parseRulingsMarkdown(text) {
  const lines = stripBom(text).split(/\r?\n/)
  const out = []
  const strayNotes = new Map() // arId -> string[]
  let cur = null
  let inOtherSection = false
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const m = /^#{2,4}\s+(AR-\d+)\b(.*)$/.exec(line)
    if (m) {
      if (cur) out.push(finalizeMdRuling(cur))
      cur = { id: normAr(m[1]), title: m[2].replace(/^[\s·:\-—]+/, '').trim(), startLine: i + 1, endLine: i + 1, lines: [line] }
      inOtherSection = false
    } else if (/^##\s+/.test(line)) {
      if (cur) { out.push(finalizeMdRuling(cur)); cur = null }
      inOtherSection = true
    } else if (cur) {
      cur.lines.push(line)
      cur.endLine = i + 1
    } else if (inOtherSection) {
      const bm = /^\s*[-*]\s+\*\*(AR-\d+)(?:[^*]*)\*\*:?\s*(.+)$/.exec(line)
      if (bm) {
        const id = normAr(bm[1])
        if (!strayNotes.has(id)) strayNotes.set(id, [])
        strayNotes.get(id).push(`rulings-log.md:${i + 1}: ${bm[2].trim()}`)
      }
    }
  }
  if (cur) out.push(finalizeMdRuling(cur))
  for (const r of out) {
    if (strayNotes.has(r.id)) r.notes.push(...strayNotes.get(r.id))
  }
  return out
}

function finalizeMdRuling(r) {
  const body = r.lines.join('\n')
  const headAndTop = r.lines.slice(0, 6).join('\n')
  const supersedes = [...new Set([...headAndTop.matchAll(/\bsupersedes?\s+(AR-\d+)/gi)].map((m) => normAr(m[1])))]
  const amends = [...new Set([...headAndTop.matchAll(/\bamends?\s+(AR-\d+)/gi)].map((m) => normAr(m[1])))]
  const supByMatch = /\bsuperseded\s+by\s+(AR-\d+)/i.exec(body)
  const statusMatch = /\b(OWNER-DECISION|SETTLED-OFFICIAL|SETTLED-DERIVED|ARBITER-INTERPRETATION|PROVISIONAL|SUPERSEDED)\b/.exec(body)
  const commitMatch = /\bsource_commit\s*:\s*([0-9a-f]{7,40})\b/i.exec(body)
  return {
    id: r.id,
    title: r.title,
    status: statusMatch ? statusMatch[1] : supByMatch ? 'SUPERSEDED' : 'ACTIVE',
    supersedes,
    superseded_by: supByMatch ? normAr(supByMatch[1]) : null,
    amends,
    notes: [],
    checked_sources: [],
    source_commit: commitMatch ? commitMatch[1] : null,
    ruling: r.lines.slice(1).join('\n').trim(),
    location: `rulings-log.md:${r.startLine}-${r.endLine}`,
    rawLines: r.lines,
  }
}

export function loadRulings(repo = '.') {
  const arbDir = path.join(path.resolve(repo), 'docs', 'rules-arbiter')
  const jsonlPath = path.join(arbDir, 'rulings.jsonl')
  if (fs.existsSync(jsonlPath)) {
    const records = []
    const lines = stripBom(fs.readFileSync(jsonlPath, 'utf8')).split(/\r?\n/)
    lines.forEach((line, idx) => {
      const trimmed = line.trim()
      if (!trimmed) return
      const obj = JSON.parse(trimmed)
      records.push({
        id: normAr(obj.id),
        title: String(obj.title || ''),
        status: String(obj.status || 'ARBITER-INTERPRETATION'),
        supersedes: (obj.supersedes || []).map(normAr),
        superseded_by: obj.superseded_by ? normAr(obj.superseded_by) : null,
        amends: (obj.amends || []).map(normAr),
        cards: obj.cards || [],
        patterns: obj.patterns || [],
        checked_sources: obj.checked_sources || [],
        source_commit: obj.source_commit || null,
        ruling: String(obj.ruling || ''),
        notes: obj.notes || [],
        oracle_cases: obj.oracle_cases || [],
        location: `rulings.jsonl:${idx + 1}`,
      })
    })
    return { format: 'jsonl', records }
  }
  const logPath = path.join(arbDir, 'rulings-log.md')
  if (fs.existsSync(logPath)) {
    return { format: 'markdown', records: parseRulingsMarkdown(fs.readFileSync(logPath, 'utf8')) }
  }
  return { format: 'none', records: [] }
}

// Build reverse maps: who supersedes whom, and who amends whom.
export function buildRulingGraph(records) {
  const byId = new Map()
  const supersededBy = new Map()
  const amendedBy = new Map()
  for (const r of records) byId.set(r.id, r)
  for (const r of records) {
    if (r.superseded_by) supersededBy.set(r.id, r.superseded_by)
    for (const oldId of r.supersedes || []) {
      supersededBy.set(oldId, r.id)
    }
    for (const baseId of r.amends || []) {
      if (!amendedBy.has(baseId)) amendedBy.set(baseId, [])
      amendedBy.get(baseId).push(r.id)
    }
  }
  return { byId, supersededBy, amendedBy }
}

// Follow multi-hop supersession chains (e.g. AR-054 -> AR-056 -> AR-058) and gather all active amendments.
export function resolveEffective(records, arId) {
  const start = normAr(arId)
  const { byId, supersededBy, amendedBy } = buildRulingGraph(records)
  const chain = [start]
  const seen = new Set([start])
  let cur = start
  let cycle = false
  while (supersededBy.has(cur)) {
    const next = supersededBy.get(cur)
    if (seen.has(next)) { cycle = true; break }
    seen.add(next)
    chain.push(next)
    cur = next
  }
  const effective = byId.get(cur) || null
  const amendments = (amendedBy.get(cur) || []).map((id) => byId.get(id)).filter(Boolean)
  const notes = effective?.notes || []
  return {
    requested: start,
    effectiveId: cur,
    wasSuperseded: chain.length > 1,
    chain,
    cycle,
    record: effective,
    amendments,
    notes,
  }
}

export function findRelated(records, queryText, limit = 10) {
  const tokens = [...new Set(String(queryText || '').toLowerCase().split(/[^a-z0-9#.-]+/).filter((t) => t.length >= 3))]
  if (!tokens.length) return []
  const scored = []
  for (const r of records) {
    const hay = `${r.id} ${r.title} ${r.ruling} ${(r.cards || []).join(' ')} ${(r.patterns || []).join(' ')} ${(r.notes || []).map((n) => typeof n === 'string' ? n : n.text || '').join(' ')}`.toLowerCase()
    let hits = 0
    const matched = []
    for (const tok of tokens) {
      if (hay.includes(tok)) { hits++; matched.push(tok) }
    }
    if (hits > 0) scored.push({ record: r, hits, matched })
  }
  scored.sort((a, b) => b.hits - a.hits || a.record.id.localeCompare(b.record.id))
  return scored.slice(0, limit)
}

export function emitDelta(repo, arId) {
  const { records } = loadRulings(repo)
  const eff = resolveEffective(records, arId)
  if (!eff.record) throw new Error(`AR not found: ${arId}`)
  const r = eff.record
  const mapRows = queryArbiter({ repo, ar: r.id }).mapRows
  const summary = r.ruling.split(/\r?\n/).find((l) => l.trim()) || r.title
  const sources = (r.checked_sources || []).join(', ') || r.location
  return {
    id: r.id,
    effectiveId: eff.effectiveId,
    status: r.status,
    supersedes: r.supersedes || [],
    amends: r.amends || [],
    source_commit: r.source_commit,
    section3Row: `| ${r.id} | ${r.status} | ${r.title}: ${summary.slice(0, 180)} | ${sources} |`,
    traceabilityPending: {
      ar: r.id,
      status: r.status,
      supersedes: r.supersedes || [],
      cards: r.cards || [],
      patterns: r.patterns || [],
    },
    impactedMapRows: mapRows,
    oracle_cases: r.oracle_cases || [],
  }
}

export function compileRulingsMarkdown(records) {
  const { supersededBy, amendedBy } = buildRulingGraph(records)
  const out = [
    '# Rules Arbiter — Rulings Log',
    '',
    '> Generated from `docs/rules-arbiter/rulings.jsonl` by `arbiter-query.mjs --compile`. Edit `rulings.jsonl`, not this file.',
    '',
  ]
  for (const r of records) {
    const sup = supersededBy.get(r.id) || r.superseded_by
    const ams = amendedBy.get(r.id) || []
    const tag = sup ? ` [SUPERSEDED by ${sup}]` : ams.length ? ` [AMENDED by ${ams.join(', ')}]` : ''
    out.push(`## ${r.id} · ${r.title}${tag}`)
    out.push(`- **Status:** \`${r.status}\`${r.source_commit ? ` · **source_commit:** \`${r.source_commit}\`` : ''}`)
    if (r.supersedes?.length) out.push(`- **Supersedes:** ${r.supersedes.join(', ')}`)
    if (sup) out.push(`- **Superseded by:** ${sup} *(do not use this entry as current authority)*`)
    if (r.amends?.length) out.push(`- **Amends:** ${r.amends.join(', ')}`)
    if (ams.length) out.push(`- **Amended by:** ${ams.join(', ')}`)
    if (r.checked_sources?.length) out.push(`- **Checked primary sources:** ${r.checked_sources.join('; ')}`)
    if (r.cards?.length) out.push(`- **Cards:** ${r.cards.join(', ')}`)
    if (r.patterns?.length) out.push(`- **Patterns:** ${r.patterns.join(', ')}`)
    out.push('')
    out.push(r.ruling)
    if (r.notes?.length) {
      out.push('')
      for (let i = 0; i < r.notes.length; i++) {
        const n = r.notes[i]
        const text = typeof n === 'string' ? n : `${n.date ? `(${n.date}) ` : ''}${n.text || ''}`
        out.push(`- **Note ${i + 1}:** ${text}`)
      }
    }
    if (r.oracle_cases?.length) {
      out.push('')
      out.push('**Oracle cases:**')
      for (const oc of r.oracle_cases) out.push(`- ${typeof oc === 'string' ? oc : JSON.stringify(oc)}`)
    }
    out.push('')
  }
  return out.join('\n')
}

export function queryArbiter({ repo = '.', ar = '', card = '', pattern = '', search = '' }) {
  const root = path.resolve(repo)
  const arbDir = path.join(root, 'docs', 'rules-arbiter')
  const results = { rulings: [], mapRows: [], conflicts: [], cards: [] }

  const { records } = loadRulings(root)
  if (records.length) {
    const q = (ar || card || pattern || search).toLowerCase()
    const arNorm = ar ? normAr(ar) : ''
    for (const r of records) {
      const body = `${r.id} ${r.title}\n${r.ruling}\n${(r.cards || []).join(' ')} ${(r.patterns || []).join(' ')}`
      const match = ar
        ? r.id === arNorm || new RegExp(`\\b${ar.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(body)
        : body.toLowerCase().includes(q)
      if (match) {
        const excerpt = r.rawLines
          ? r.rawLines.slice(0, ar ? 40 : 8).join('\n')
          : `${r.id} [${r.status}] ${r.title}\n${r.ruling.split(/\r?\n/).slice(0, ar ? 30 : 6).join('\n')}`
        results.rulings.push({
          id: r.id,
          title: r.title,
          status: r.status,
          lines: r.location,
          excerpt,
        })
      }
    }
  }

  const mapJson = path.join(arbDir, 'ar-map.json')
  const mapMd = path.join(arbDir, 'ar-map.md')
  const needle = (pattern || ar || card || search).toLowerCase()
  if (needle && fs.existsSync(mapJson)) {
    const data = JSON.parse(stripBom(fs.readFileSync(mapJson, 'utf8')))
    for (const [sec, items] of Object.entries({ patterns: data.patterns || [], oneOffs: data.oneOffs || [] })) {
      for (const item of items) {
        const s = JSON.stringify(item)
        if (s.toLowerCase().includes(needle)) results.mapRows.push(`ar-map.json (${sec}): ${s.slice(0, 220)}`)
      }
    }
  } else if (needle && fs.existsSync(mapMd)) {
    const lines = stripBom(fs.readFileSync(mapMd, 'utf8')).split(/\r?\n/)
    lines.forEach((l, idx) => {
      if (l.toLowerCase().includes(needle)) results.mapRows.push(`ar-map.md:${idx + 1}: ${l.slice(0, 220)}`)
    })
  }

  const confPath = path.join(arbDir, 'conflicts-positions.md')
  if (needle && fs.existsSync(confPath)) {
    const lines = stripBom(fs.readFileSync(confPath, 'utf8')).split(/\r?\n/)
    lines.forEach((l, idx) => {
      if (l.toLowerCase().includes(needle)) results.conflicts.push(`conflicts-positions.md:${idx + 1}: ${l.slice(0, 220)}`)
    })
  }

  const cardsDir = path.join(root, 'dossier', 'cards')
  if ((card || search) && fs.existsSync(cardsDir)) {
    const cNeedle = (card || search).toLowerCase()
    for (const f of fs.readdirSync(cardsDir).filter((x) => x.endsWith('.csv'))) {
      const lines = stripBom(fs.readFileSync(path.join(cardsDir, f), 'utf8')).split(/\r?\n/)
      lines.forEach((l, idx) => {
        if (idx > 0 && l.toLowerCase().includes(cNeedle)) {
          results.cards.push(`dossier/cards/${f}:${idx + 1}: ${l.slice(0, 220)}`)
        }
      })
    }
  }

  return results
}

function main() {
  const args = process.argv.slice(2)
  const flag = (n, def = '') => { const i = args.indexOf(n); return i >= 0 ? (args[i + 1] ?? def) : def }
  const repo = flag('--repo', '.')

  if (args.includes('--compile')) {
    const { format, records } = loadRulings(repo)
    if (format !== 'jsonl') { console.error('arbiter-query --compile requires docs/rules-arbiter/rulings.jsonl'); process.exit(2) }
    const md = compileRulingsMarkdown(records)
    const outPath = path.join(path.resolve(repo), 'docs', 'rules-arbiter', 'rulings-log.md')
    fs.writeFileSync(outPath, md, 'utf8')
    console.log(`COMPILED ${records.length} ruling(s) -> ${outPath}`)
    return
  }

  const effArg = flag('--effective')
  if (effArg) {
    const { records } = loadRulings(repo)
    const ids = effArg.split(',').map((s) => s.trim()).filter(Boolean)
    for (const id of ids) {
      const e = resolveEffective(records, id)
      const chainStr = e.wasSuperseded ? ` (chain: ${e.chain.join(' -> ')})` : ''
      console.log(`=== EFFECTIVE ${e.requested} => ${e.effectiveId}${chainStr} ===`)
      if (!e.record) { console.log('  NOT FOUND\n'); continue }
      console.log(`[${e.record.location}] ${e.record.id} [${e.record.status}] ${e.record.title}`)
      console.log((e.record.rawLines ? e.record.rawLines.slice(1, 35).join('\n') : e.record.ruling).trim())
      for (const a of e.amendments) {
        console.log(`\n  [AMENDMENT ${a.id} (${a.location})] ${a.title}`)
        console.log('  ' + (a.ruling || '').split(/\r?\n/).slice(0, 12).join('\n  '))
      }
      console.log('')
    }
    return
  }

  const relArg = flag('--related')
  if (relArg) {
    const { records } = loadRulings(repo)
    const hits = findRelated(records, relArg)
    console.log(`== related ARs for "${relArg}" (${hits.length})`)
    for (const h of hits) {
      console.log(`  [${h.hits} hit(s): ${h.matched.join(',')}] ${h.record.id} (${h.record.status}) ${h.record.title}`)
    }
    return
  }

  const deltaArg = flag('--delta')
  if (deltaArg) {
    const d = emitDelta(repo, deltaArg)
    console.log(JSON.stringify(d, null, 2))
    return
  }

  const q = { repo, ar: flag('--ar'), card: flag('--card'), pattern: flag('--pattern'), search: flag('--search') }
  if (!q.ar && !q.card && !q.pattern && !q.search) {
    console.error('usage: arbiter-query.mjs (--ar AR-### | --effective AR-1,AR-2 | --related <words> | --delta AR-### | --card <id> | --pattern P-## | --search <text> | --compile) [--repo .]')
    process.exit(2)
  }
  const res = queryArbiter(q)
  console.log(`== rulings (${res.rulings.length})`)
  for (const r of res.rulings.slice(0, 12)) console.log(`[${r.lines}] ${r.id} ${r.title}\n${r.excerpt}\n`)
  console.log(`== ar-map rows (${res.mapRows.length})`)
  for (const r of res.mapRows.slice(0, 20)) console.log('  ' + r)
  console.log(`== conflicts (${res.conflicts.length})`)
  for (const r of res.conflicts.slice(0, 10)) console.log('  ' + r)
  if (q.card || q.search) {
    console.log(`== dossier card rows (${res.cards.length})`)
    for (const r of res.cards.slice(0, 15)) console.log('  ' + r)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { main() } catch (e) { console.error('arbiter-query: ' + e.message); process.exit(1) }
}
