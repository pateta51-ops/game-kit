#!/usr/bin/env node
// The kit librarian's answer log. Append-only, in the game's own repository
// (<game>/docs/kit-librarian/answers.jsonl), never in game-kit. Every line carries the two kit tags
// the answer was checked at: the live kit tag and the tag of the game's own kit copy.
//
//   node librarian-log.mjs add  --repo <game> --mechanic "<words>" --answer "in the kit|partly|gap"
//        [--line "<game sheet line>"] [--core-action "<action>"] [--asked-by <role>] [--pull <tag>] [--steward "<its reply>"]
//        in the kit, partly:  --order part:export[,part:export] --brings "<state, invariants, generated tests>"
//                             --evidence "<file:line: the source line>; ..."   (partly also: --build "<what the game still builds>")
//        gap:                 --proof "search: a; b | nearest: <part or none> | why: <six words or more>"
//        tags:                --kit <game-kit checkout> or --kit-tag vX.Y.Z; --copy-tag vX.Y.Z (default: the game's kit/kit.lock.json)
//   node librarian-log.mjs find --repo <game> --mechanic "<words>" [--kit <checkout> | --kit-tag vX.Y.Z] [--copy-tag vX.Y.Z]
//   node librarian-log.mjs list --repo <game> [tags as above]
//   node librarian-log.mjs map  --repo <game> [tags as above]      the kit map table for the planner
//
// find and list print "REUSE ..." for an answer whose two tags still stand and "RE-CHECK ..." when either moved.
// Exit: add 0; find 0 = an answer to reuse, 3 = only answers to re-check, 1 = none; list 0; map 3 while an
// answer needs a re-check; 2 = a call that was refused (nothing is written then).
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

const ANSWERS = ['in the kit', 'partly', 'gap']
const TAG_RE = /^v\d+\.\d+\.\d+$/
const ORDER_RE = /^[a-z0-9-]+:[A-Za-z0-9_$*]+$/
const PROOF_RE = /^search:\s*[^;|]+;\s*[^|]+\|\s*nearest:\s*[^|]+\|\s*why:\s*(.+)$/
const PROOF_SHAPE = 'search: a; b | nearest: <part or none> | why: <six words or more>'

class Refused extends Error {}
const refuse = (msg) => { throw new Refused(msg) }

export const keyOf = (words) => String(words ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
export const logPath = (repo) => path.join(path.resolve(repo), 'docs', 'kit-librarian', 'answers.jsonl')

export function readLog(repo) {
  const p = logPath(repo)
  if (!fs.existsSync(p)) return []
  return fs.readFileSync(p, 'utf8').split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l))
}

// The answer that stands for each mechanic: the newest line per key, in the order the mechanics were first asked.
export function currentAnswers(records) {
  const byKey = new Map()
  for (const r of records) byKey.set(r.key, r)
  return [...byKey.values()]
}

function gitOut(dir, args) {
  const r = spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8' })
  return r.status === 0 ? r.stdout.trim() : null
}

export function tagsNow({ repo, kit, kitTag, copyTag }) {
  let live = kitTag
  if (!live && kit) live = gitOut(kit, ['describe', '--tags', '--abbrev=0'])
  if (!live) refuse('no kit tag: pass --kit <game-kit checkout> (its newest tag is read) or --kit-tag vX.Y.Z')
  if (!TAG_RE.test(live)) refuse(`the kit tag ${JSON.stringify(live)} is not vX.Y.Z`)
  let copy = copyTag
  if (!copy) {
    try { copy = JSON.parse(fs.readFileSync(path.join(repo, 'kit', 'kit.lock.json'), 'utf8')).ref } catch { /* no kit copy yet */ }
  }
  copy = copy || 'none'
  if (copy !== 'none' && !TAG_RE.test(copy)) refuse(`the kit-copy tag ${JSON.stringify(copy)} is not vX.Y.Z (or none)`)
  return { kitTag: live, copyTag: copy }
}

function checkRepo(repo) {
  if (!repo) refuse('--repo <game> is required: the log lives in the game\'s own repository')
  const root = path.resolve(repo)
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) refuse(`--repo ${repo}: no such folder`)
  if (fs.existsSync(path.join(root, 'kit.mjs')) && fs.existsSync(path.join(root, 'components'))) {
    refuse(`${repo} is a game-kit checkout: the log lives in the game's own repository, never in the public kit`)
  }
  return root
}

export function addAnswer(opts) {
  const repo = checkRepo(opts.repo)
  const mechanic = String(opts.mechanic ?? '').replace(/\s+/g, ' ').trim()
  const key = keyOf(mechanic)
  if (!key) refuse('--mechanic "<words>" is required, in game-free words')
  const answer = String(opts.answer ?? '').trim().toLowerCase()
  if (!ANSWERS.includes(answer)) refuse('--answer is one of three: in the kit, partly or gap')
  const order = String(opts.order ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  const rec = { mechanic, key, answer }
  if (answer === 'gap') {
    const proof = String(opts.proof ?? '').trim()
    if (!proof) refuse(`a gap needs --proof "${PROOF_SHAPE}"`)
    const m = PROOF_RE.exec(proof)
    if (!m || m[1].trim().split(/\s+/).length < 6) refuse(`--proof is not "${PROOF_SHAPE}"`)
    rec.proof = proof
  } else {
    if (!order.length) refuse(`an "${answer}" answer needs --order part:export[,part:export]: the exact part and export to order`)
    const bad = order.filter((o) => !ORDER_RE.test(o))
    if (bad.length) refuse(`--order ${bad.join(', ')}: each order is part:export (part:* for every export of the part)`)
    const brings = String(opts.brings ?? '').trim()
    if (brings.split(/\s+/).filter(Boolean).length < 3) refuse('--brings says in three words or more what the part brings: the state it holds, its invariants, its generated tests')
    const evidence = String(opts.evidence ?? '').trim()
    if (!/[\w./-]+\.\w+:\d+/.test(evidence)) refuse('--evidence cites a file:line with the source line (the function body or the manual\'s rule you read), not a title or a search hit')
    const build = String(opts.build ?? '').trim()
    if (answer === 'partly' && !build) refuse('a "partly" answer needs --build "<what the game still builds>"')
    Object.assign(rec, { order, brings, evidence }, build ? { build } : {})
  }
  const tags = tagsNow({ repo, kit: opts.kit, kitTag: opts.kitTag, copyTag: opts.copyTag })
  if (opts.pull && !TAG_RE.test(opts.pull)) refuse(`--pull ${opts.pull}: the kit tag the game must pull first, as vX.Y.Z`)
  const earlier = currentAnswers(readLog(repo)).find((r) => r.key === key)
  const full = {
    id: `kl-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
    at: new Date().toISOString(),
    ...rec,
    ...(opts.line ? { line: String(opts.line).trim() } : {}),
    ...(opts.coreAction ? { coreAction: String(opts.coreAction).trim() } : {}),
    ...(opts.pull ? { pull: opts.pull } : {}),
    ...(opts.steward ? { steward: String(opts.steward).trim() } : {}),
    ...(opts.askedBy ? { askedBy: opts.askedBy } : {}),
    ...tags,
    ...(earlier ? { supersedes: earlier.id } : {}),
  }
  const p = logPath(repo)
  fs.mkdirSync(path.dirname(p), { recursive: true })
  fs.appendFileSync(p, JSON.stringify(full) + '\n', 'utf8')
  return full
}

// Why an answer may not be reused as it stands: a tag it was checked at has moved.
export function movedSince(rec, now, kit) {
  const moves = []
  if (rec.kitTag !== now.kitTag) moves.push(['kit tag', rec.kitTag, now.kitTag])
  if (rec.copyTag !== now.copyTag) moves.push(['kit copy', rec.copyTag, now.copyTag])
  if (!moves.length) return null
  let text = moves.map(([what, a, b]) => `${what} ${a} -> ${b}`).join(', ')
  if (rec.answer === 'gap') return `${text}; a gap is always re-checked, since a new part may fill it`
  if (kit) {
    const changed = new Map()
    let known = true
    for (const [, a, b] of moves) {
      for (const part of new Set(rec.order.map((o) => o.split(':')[0]))) {
        const out = a === 'none' || b === 'none' ? null : gitOut(kit, ['diff', '--name-only', a, b, '--', `components/${part}`])
        if (out === null) { known = false; continue }
        const n = out.split('\n').filter(Boolean).length
        if (n) changed.set(part, Math.max(n, changed.get(part) ?? 0))
      }
    }
    if (changed.size) text += '; ' + [...changed].map(([p, n]) => `${p} changed (${n} file(s))`).join(', ')
    else if (known) text += '; no ordered part changed between them'
  }
  return text
}

const cell = (s) => String(s ?? '').replace(/\|/g, '/').replace(/\s+/g, ' ').trim()

export function describe(rec) {
  const parts = [rec.answer]
  if (rec.order?.length) parts.push(`order: ${rec.order.join(', ')}`)
  if (rec.brings) parts.push(`brings: ${rec.brings}`)
  if (rec.build) parts.push(`build: ${rec.build}`)
  if (rec.proof) parts.push(`proof: ${rec.proof}`)
  if (rec.steward) parts.push(`steward: ${rec.steward}`)
  if (rec.pull) parts.push(`pull first: ${rec.pull}`)
  parts.push(`checked: kit ${rec.kitTag}, copy ${rec.copyTag}`)
  if (rec.evidence) parts.push(`evidence: ${rec.evidence}`)
  return `${rec.id} ${JSON.stringify(rec.mechanic)}: ${parts.join(' | ')}`
}

export function statusLines(records, now, kit) {
  return currentAnswers(records).map((rec) => {
    const moved = movedSince(rec, now, kit)
    return { rec, moved, text: moved ? `RE-CHECK ${describe(rec)} | moved: ${moved}` : `REUSE ${describe(rec)}` }
  })
}

export function kitMap(records) {
  const rows = currentAnswers(records).map((r) => {
    const first = r.line ? `${r.line}: ${r.mechanic}` : r.mechanic
    const answer = r.answer === 'partly' ? `partly: the game builds ${r.build}`
      : r.answer === 'gap' ? `gap (${r.steward ? `steward: ${r.steward}` : 'steward not asked'})` : r.answer
    const order = r.answer === 'gap' ? `build-own: ${r.mechanic}` : r.order.map((o) => `\`${o}\``).join(', ')
    const checked = `kit ${r.kitTag}; copy ${r.copyTag}${r.pull ? `; pull ${r.pull} first` : ''}`
    return `| ${[first, answer, order, r.brings || '-', r.coreAction || 'none', checked].map(cell).join(' | ')} |`
  })
  return ['| Kit map | Answer | Order | Brings | Core action | Checked |', '|---|---|---|---|---|---|', ...rows]
}

function main() {
  const [cmd, ...args] = process.argv.slice(2)
  const flag = (n) => { const i = args.lastIndexOf(n); return i >= 0 ? args[i + 1] : undefined }
  const opts = {
    repo: flag('--repo'), mechanic: flag('--mechanic'), answer: flag('--answer'), order: flag('--order'), brings: flag('--brings'),
    build: flag('--build'), evidence: flag('--evidence'), proof: flag('--proof'), pull: flag('--pull'), steward: flag('--steward'),
    line: flag('--line'), coreAction: flag('--core-action'), askedBy: flag('--asked-by'), kit: flag('--kit'), kitTag: flag('--kit-tag'), copyTag: flag('--copy-tag'),
  }
  try {
    if (cmd === 'add') {
      const rec = addAnswer(opts)
      console.log(`LOGGED ${describe(rec)}`)
      return
    }
    if (cmd === 'find' || cmd === 'list' || cmd === 'map') {
      const repo = checkRepo(opts.repo)
      const now = tagsNow({ repo, kit: opts.kit, kitTag: opts.kitTag, copyTag: opts.copyTag })
      let lines = statusLines(readLog(repo), now, opts.kit)
      if (cmd === 'find') {
        const key = keyOf(opts.mechanic)
        if (!key) refuse('find needs --mechanic "<words>"')
        const words = key.split(' ')
        lines = lines.filter(({ rec }) => rec.key === key || (words.length >= 2 && words.every((w) => rec.key.split(' ').includes(w))))
        if (!lines.length) { console.log(`no answer in the log for ${JSON.stringify(opts.mechanic)}: read, answer, then add it`); process.exit(1) }
        for (const l of lines) console.log(l.text)
        process.exit(lines.some((l) => !l.moved) ? 0 : 3)
      }
      const stale = lines.filter((l) => l.moved)
      if (cmd === 'map') {
        if (stale.length) {
          console.error(`${stale.length} answer(s) need a re-check before the kit map goes out:`)
          for (const l of stale) console.error(l.text)
          process.exit(3)
        }
        console.log(kitMap(readLog(repo)).join('\n'))
        return
      }
      for (const l of lines) console.log(l.text)
      console.log(`${lines.length} answer(s): ${lines.length - stale.length} to reuse, ${stale.length} to re-check (kit ${now.kitTag}, copy ${now.copyTag})`)
      return
    }
    refuse('usage: librarian-log.mjs add|find|list|map --repo <game> ... (see the head of this file)')
  } catch (err) {
    if (!(err instanceof Refused)) throw err
    console.error(`REFUSED: ${err.message}`)
    process.exit(2)
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main()
