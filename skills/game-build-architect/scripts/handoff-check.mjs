#!/usr/bin/env node
// Is a role's handoff file there, short enough, and at least as new as the role's own work?
// A session that runs on through compaction resumes from this file, so it is checked at every start and after every
// compaction. Read-only: it changes nothing.
// Usage: node handoff-check.mjs --role <dossier|arbiter|planner|director|architect> [--repo .] [--ref HEAD] [--strict]
// Prints "handoff ok ...", or one line per problem: HANDOFF MISSING, HANDOFF NAME, HANDOFF TOO LONG, HANDOFF STALE,
// HANDOFF UNCOMMITTED, HANDOFF UNPUSHED. Then the role's open messages in the queue, and the answers to its own questions
// that came after the handoff was last written, if any.
// Exit 0; with --strict, exit 1 when a problem was printed.
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { inbox, answers } from './ipc.mjs'

// file: the handoff the role's start list reads. maxLines: its cap (null: the skill sets none).
// work: the role's own paths; a commit there after the handoff was last written makes the handoff stale.
// The architect's work is every merged pull request, so its entry has no paths.
export const HANDOFFS = {
  dossier: { file: 'dossier/handoff.md', maxLines: 60, work: ['dossier'] },
  arbiter: { file: 'docs/rules-arbiter/handoff.md', maxLines: null, work: ['docs/rules-arbiter'] },
  planner: { file: 'docs/handoff/planner.md', maxLines: 60, work: ['docs/BUILD_PLAN.md', 'docs/plan', 'docs/cards/batches.md'] },
  director: { file: 'docs/experience/handoff.md', maxLines: 60, work: ['docs/experience'] },
  architect: { file: 'docs/SESSION_HANDOFF.md', maxLines: 60, work: null },
}

const MERGED_PR_RE = /\(#\d+\)\s*$|^Merge pull request #\d+/

function git(repo, args) {
  const r = spawnSync('git', ['-C', repo, ...args], { encoding: 'utf8', windowsHide: true })
  return r.status === 0 ? r.stdout.trim() : null
}

// The name the file really has on disk: a handoff saved as HANDOFF.md opens on Windows and is missing everywhere else.
function nameOnDisk(root, rel) {
  const dir = path.join(root, path.dirname(rel))
  const want = path.basename(rel)
  let entries
  try { entries = fs.readdirSync(dir) } catch { return null }
  if (entries.includes(want)) return rel
  const other = entries.find((e) => e.toLowerCase() === want.toLowerCase())
  return other ? path.posix.join(path.posix.dirname(rel), other) : null
}

export function checkHandoff({ repo = '.', role, ref = 'HEAD' }) {
  const spec = HANDOFFS[role]
  if (!spec) throw new Error(`unknown role "${role}" (expected: ${Object.keys(HANDOFFS).join(', ')})`)
  const root = path.resolve(repo)
  // answersSince: replies to this role's own questions that came after the handoff was last written (all of them when it is missing)
  const out = { role, file: spec.file, problems: [], lines: 0, lastWritten: null, stale: [], inboxOpen: inbox({ repo: root, role }).length, answersSince: answers({ repo: root, role }).length }

  const actual = nameOnDisk(root, spec.file)
  if (!actual) {
    out.problems.push(`HANDOFF MISSING: ${spec.file} does not exist. Write it now: where the work stands, what is open with whom, what a successor must not repeat.`)
    return out
  }
  if (actual !== spec.file) out.problems.push(`HANDOFF NAME: found ${actual}; the start list reads ${spec.file}. Rename it (git mv).`)

  const abs = path.join(root, actual)
  out.lines = fs.readFileSync(abs, 'utf8').replace(/\s+$/, '').split(/\r?\n/).length
  if (spec.maxLines && out.lines > spec.maxLines) out.problems.push(`HANDOFF TOO LONG: ${out.lines} lines (${spec.maxLines} at most). Rewrite it; history lives in git.`)

  if (git(root, ['rev-parse', '--git-dir']) === null) return out // not a git checkout: nothing to compare with
  const last = git(root, ['log', '-1', '--format=%H %ct', ref, '--', actual])
  const [lastSha, lastCt] = last ? last.split(' ') : [null, null]
  const dirty = Boolean(git(root, ['status', '--porcelain', '--', actual]))
  // A rewrite that is not committed, or not on the ref yet, still counts as "written": only later work makes it stale.
  let editedAt = 0
  if (dirty) {
    editedAt = Math.floor(fs.statSync(abs).mtimeMs / 1000)
    out.problems.push(`HANDOFF UNCOMMITTED: ${actual} has edits that are not committed. Commit and push it, or a successor on another checkout reads the old one.`)
  } else if (ref !== 'HEAD') {
    const local = git(root, ['log', '-1', '--format=%H %ct', 'HEAD', '--', actual])
    const [localSha, localCt] = local ? local.split(' ') : [null, null]
    if (localSha && localSha !== lastSha && git(root, ['merge-base', '--is-ancestor', localSha, ref]) === null) {
      editedAt = Number(localCt)
      out.problems.push(`HANDOFF UNPUSHED: the newest ${actual} is committed here but is not on ${ref} yet. Push it, or a successor on another checkout reads the old one.`)
    }
  }
  if (!lastSha && !editedAt) editedAt = Math.floor(fs.statSync(abs).mtimeMs / 1000) // kept out of git: go by its time on disk
  const writtenAt = new Date(Math.max(Number(lastCt) || 0, editedAt) * 1000).toISOString()
  out.lastWritten = writtenAt.slice(0, 10)
  out.answersSince = answers({ repo: root, role, since: writtenAt }).length

  const range = lastSha ? [`${lastSha}..${ref}`] : ['-50', ref]
  const paths = spec.work ? ['--', ...spec.work, `:(exclude)${actual}`] : []
  const log = git(root, ['log', '--first-parent', '--format=%ct%x09%h%x09%s', ...range, ...paths]) || ''
  out.stale = log.split('\n').filter(Boolean).map((l) => { const [ct, sha, subject] = l.split('\t'); return { ct: Number(ct), sha, subject } })
    .filter((c) => (spec.work ? true : MERGED_PR_RE.test(c.subject)))
    .filter((c) => c.ct > editedAt)
  if (out.stale.length) {
    const what = spec.work ? `commit(s) to ${spec.work.join(', ')}` : 'merged pull request(s)'
    const shown = out.stale.slice(0, 5).map((c) => `${c.sha} ${c.subject.slice(0, 60)}`).join('; ')
    const where = ref === 'HEAD' ? '' : ` on ${ref}`
    out.problems.push(`HANDOFF STALE: ${out.stale.length} ${what} after it was last written${where} (${shown}${out.stale.length > 5 ? '; ...' : ''}). Rewrite it from the files, not from memory.`)
  }
  return out
}

export function handoffLines(result) {
  const lines = [...result.problems]
  if (!lines.length) lines.push(`handoff ok (${result.file}, ${result.lines} lines, last written ${result.lastWritten ?? 'unknown'})`)
  return lines
}

function main() {
  const args = process.argv.slice(2)
  const flag = (n, def) => { const i = args.indexOf(n); return i >= 0 ? (args[i + 1] ?? def) : def }
  const role = flag('--role')
  if (!role) { console.error('usage: handoff-check.mjs --role <dossier|arbiter|planner|director|architect> [--repo .] [--ref HEAD] [--strict]'); process.exit(2) }
  const result = checkHandoff({ repo: flag('--repo', '.'), role, ref: flag('--ref', 'HEAD') })
  console.log(`== handoff (${role})`)
  for (const l of handoffLines(result)) console.log(l)
  if (result.inboxOpen) console.log(`== queue: ${result.inboxOpen} open message(s) to ${role}`)
  if (result.answersSince) console.log(`== queue: ${result.answersSince} answer(s) to ${role}'s own questions since the handoff was written (read them: ipc.mjs answers ${role})`)
  if (args.includes('--strict') && result.problems.length) process.exitCode = 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { main() } catch (e) { console.error('handoff-check: ' + e.message); process.exit(2) }
}
