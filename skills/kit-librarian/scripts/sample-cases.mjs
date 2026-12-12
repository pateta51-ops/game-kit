#!/usr/bin/env node
// Acceptance sample for a kit librarian: phrases to ask it, with the expected parts kept in a key file.
//   node sample-cases.mjs draw  --kit <game-kit checkout> --key <file outside the kit> [--n 20] [--seed 1] [--misses <search-misses.log>] [--m 10]
//   node sample-cases.mjs score --key <file> --answers <file with one "N. <the librarian's answer>" line per phrase>
// draw prints numbered phrases only: cases from the kit's docs/search-cases.json whose first hit is a part of the kit,
// then the newest distinct phrases of the steward's miss log (those have no expected part: the steward judges them).
// score exits 0 when every case's answer names the expected part, 1 otherwise.
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const fail = (msg) => { console.error(`REFUSED: ${msg}`); process.exit(2) }

function rng(seed) { // mulberry32: the same seed draws the same sample
  let a = seed >>> 0
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

export function draw({ kit, n = 20, seed = 1, misses, m = 10 }) {
  const cases = JSON.parse(fs.readFileSync(path.join(kit, 'docs', 'search-cases.json'), 'utf8'))
  const isPart = (name) => fs.existsSync(path.join(kit, 'components', name))
  const pool = cases.filter((c) => c && typeof c.q === 'string' && typeof c.first === 'string' && /^[a-z0-9-]+(\/|$)/.test(c.first) && isPart(c.first.split('/')[0]))
  const rand = rng(Number(seed) || 1)
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]] }
  const picked = pool.slice(0, Number(n)).map((c, i) => ({ n: i + 1, q: c.q, part: c.first.split('/')[0], first: c.first }))
  let missed = []
  if (misses) {
    const phrases = fs.readFileSync(misses, 'utf8').split(/\r?\n/).map((l) => l.trim().replace(/^\S+\s+/, '')).filter(Boolean)
    missed = [...new Set(phrases.reverse())].slice(0, Number(m)).map((q, i) => ({ n: picked.length + i + 1, q }))
  }
  return { seed: Number(seed) || 1, cases: picked, misses: missed }
}

export function score(key, answersText) {
  const answers = new Map()
  for (const l of answersText.split(/\r?\n/)) { const m = /^\s*(\d+)[.):]\s*(.*)$/.exec(l); if (m) answers.set(Number(m[1]), m[2]) }
  const missesOut = []
  for (const c of key.cases) {
    const text = (answers.get(c.n) ?? '').toLowerCase()
    const named = new RegExp(`(^|[^a-z0-9-])${c.part.replace(/[-]/g, '\\-')}([^a-z0-9-]|$)`).test(text)
    if (!named) missesOut.push(`MISS ${c.n}. ${JSON.stringify(c.q)}: expected ${c.part}, answered ${(/[a-z][a-z0-9-]+/.exec(text) ?? ['nothing'])[0]}`)
  }
  return { missesOut, ok: key.cases.length - missesOut.length, total: key.cases.length }
}

function main() {
  const [cmd, ...args] = process.argv.slice(2)
  const flag = (n) => { const i = args.lastIndexOf(n); return i >= 0 ? args[i + 1] : undefined }
  const keyFile = flag('--key')
  if (!keyFile) fail('--key <file> is required')
  if (cmd === 'draw') {
    const kit = flag('--kit')
    if (!kit || !fs.existsSync(path.join(kit, 'docs', 'search-cases.json'))) fail('--kit <game-kit checkout> with docs/search-cases.json is required')
    const rel = path.relative(path.resolve(kit), path.resolve(keyFile))
    if (!rel.startsWith('..') && !path.isAbsolute(rel)) fail('the key holds the expected parts: write it outside the kit checkout, where the librarian does not read')
    const out = draw({ kit, n: flag('--n') ?? 20, seed: flag('--seed') ?? 1, misses: flag('--misses'), m: flag('--m') ?? 10 })
    fs.mkdirSync(path.dirname(path.resolve(keyFile)), { recursive: true })
    fs.writeFileSync(keyFile, JSON.stringify(out, null, 1) + '\n')
    console.log(`Ask the kit librarian each phrase; it answers with the part and export to order, or "gap". ${out.cases.length} case(s), ${out.misses.length} missed phrase(s).`)
    for (const c of [...out.cases, ...out.misses]) console.log(`${c.n}. ${c.q}`)
    return
  }
  if (cmd === 'score') {
    const answersFile = flag('--answers')
    if (!answersFile || !fs.existsSync(answersFile) || !fs.existsSync(keyFile)) fail('score needs --key <file> and --answers <file>')
    const key = JSON.parse(fs.readFileSync(keyFile, 'utf8'))
    const res = score(key, fs.readFileSync(answersFile, 'utf8'))
    for (const l of res.missesOut) console.log(l)
    console.log(`${res.ok} of ${res.total} name the expected part; ${key.misses.length} missed phrase(s) are for the steward to judge`)
    process.exit(res.missesOut.length ? 1 : 0)
  }
  fail('usage: sample-cases.mjs draw|score ... (see the head of this file)')
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main()
