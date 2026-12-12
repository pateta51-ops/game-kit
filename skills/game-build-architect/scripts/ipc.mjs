#!/usr/bin/env node
// Harness-agnostic structured peer IPC queue stored in <repo>/docs/ipc/queue.jsonl.
// Usage:
//   node ipc.mjs send --from <role> --to <role> --subject "<subj>" --body "<body>" [--refs a,b] [--repo .]
//   node ipc.mjs inbox <role> [--all] [--repo .]
//   node ipc.mjs reply <id> --from <role> --body "<body>" [--repo .]
//   node ipc.mjs answers <role> [--since <ISO time>] [--all] [--repo .]   (the replies to what <role> sent; the last 10 by default)
//   node ipc.mjs status [--repo .]
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const queuePath = (repo) => path.join(path.resolve(repo), 'docs', 'ipc', 'queue.jsonl')

export function readEvents(repo) {
  const p = queuePath(repo)
  if (!fs.existsSync(p)) return []
  return fs.readFileSync(p, 'utf8').split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l))
}

export function foldQueue(events) {
  const items = new Map()
  for (const ev of events) {
    if (ev.kind === 'message') {
      items.set(ev.id, { ...ev, status: 'open', replies: [] })
    } else if (ev.kind === 'reply' && items.has(ev.replyTo)) {
      const target = items.get(ev.replyTo)
      target.status = 'answered'
      target.replies.push({ from: ev.from, body: ev.body, at: ev.at })
    }
  }
  return [...items.values()]
}

export function sendMessage({ repo = '.', from, to, subject, body, refs = [] }) {
  if (!from || !to || !subject || !body) throw new Error('send requires --from, --to, --subject, and --body')
  const p = queuePath(repo)
  fs.mkdirSync(path.dirname(p), { recursive: true })
  const id = `ipc-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`
  const rec = { kind: 'message', id, at: new Date().toISOString(), from, to, subject, body, refs }
  fs.appendFileSync(p, JSON.stringify(rec) + '\n', 'utf8')
  return rec
}

export function replyMessage({ repo = '.', id, from, body }) {
  if (!id || !from || !body) throw new Error('reply requires <id>, --from, and --body')
  const items = foldQueue(readEvents(repo))
  if (!items.some((x) => x.id === id)) throw new Error(`message id not found: ${id}`)
  const rec = { kind: 'reply', replyTo: id, at: new Date().toISOString(), from, body }
  fs.appendFileSync(queuePath(repo), JSON.stringify(rec) + '\n', 'utf8')
  return rec
}

export function inbox({ repo = '.', role, includeAnswered = false }) {
  const all = foldQueue(readEvents(repo)).filter((m) => m.to === role)
  return includeAnswered ? all : all.filter((m) => m.status === 'open')
}

// The asker's side of the queue: the replies to the messages a role sent. An inbox shows only what is addressed to the role,
// so without this an answer given with `reply` could be read only in the queue file itself.
export function answers({ repo = '.', role, since = '' }) {
  const out = []
  for (const m of foldQueue(readEvents(repo))) {
    if (m.from !== role) continue
    for (const r of m.replies) if (!since || r.at > since) out.push({ id: m.id, to: m.to, subject: m.subject, from: r.from, body: r.body, at: r.at })
  }
  return out.sort((x, y) => (x.at < y.at ? -1 : x.at > y.at ? 1 : 0))
}

export function statusSummary(repo = '.') {
  const open = foldQueue(readEvents(repo)).filter((m) => m.status === 'open')
  const counts = {}
  for (const m of open) counts[m.to] = (counts[m.to] || 0) + 1
  return { totalOpen: open.length, byRole: counts }
}

function main() {
  const [cmd, ...args] = process.argv.slice(2)
  const flag = (n, def = '') => {
    const i = args.indexOf(n)
    return i >= 0 ? (args[i + 1] ?? def) : def
  }
  const repo = flag('--repo', '.')
  if (cmd === 'send') {
    const refsRaw = flag('--refs', '')
    const rec = sendMessage({
      repo,
      from: flag('--from'),
      to: flag('--to'),
      subject: flag('--subject'),
      body: flag('--body'),
      refs: refsRaw ? refsRaw.split(',').map((s) => s.trim()).filter(Boolean) : [],
    })
    console.log(`SENT ${rec.id} (${rec.from} -> ${rec.to}): ${rec.subject}`)
    return
  }
  if (cmd === 'reply') {
    const id = args[0]
    const rec = replyMessage({ repo, id, from: flag('--from'), body: flag('--body') })
    console.log(`REPLIED ${rec.replyTo} by ${rec.from}`)
    return
  }
  if (cmd === 'inbox') {
    const role = args[0]
    if (!role) { console.error('usage: ipc.mjs inbox <role> [--all] [--repo .]'); process.exit(2) }
    const list = inbox({ repo, role, includeAnswered: args.includes('--all') })
    if (!list.length) { console.log(`inbox(${role}): empty`); return }
    for (const m of list) {
      console.log(`${m.id} [${m.status}] from=${m.from} (${m.at.slice(0, 16)}): ${m.subject}`)
      console.log(`  ${m.body}`)
      if (m.refs?.length) console.log(`  refs: ${m.refs.join(', ')}`)
    }
    return
  }
  if (cmd === 'answers') {
    const role = args[0]
    if (!role || role.startsWith('--')) { console.error('usage: ipc.mjs answers <role> [--since <ISO time>] [--all] [--repo .]'); process.exit(2) }
    const since = flag('--since')
    const found = answers({ repo, role, since })
    const list = since || args.includes('--all') ? found : found.slice(-10)
    if (!list.length) { console.log(`answers(${role}): none`); return }
    for (const a of list) {
      console.log(`${a.id} answered by ${a.from} (${a.at.slice(0, 16)}): ${a.subject}`)
      console.log(`  ${a.body}`)
    }
    return
  }
  if (cmd === 'status') {
    const s = statusSummary(repo)
    if (!s.totalOpen) { console.log('ipc: 0 open messages'); return }
    console.log(`ipc: ${s.totalOpen} open -> ` + Object.entries(s.byRole).map(([r, c]) => `${r}=${c}`).join(', '))
    return
  }
  console.error('usage: ipc.mjs send|inbox|reply|answers|status ...')
  process.exit(2)
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { main() } catch (e) { console.error('ipc: ' + e.message); process.exit(1) }
}
