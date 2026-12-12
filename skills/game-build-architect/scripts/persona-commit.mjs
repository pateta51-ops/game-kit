#!/usr/bin/env node
// Atomic, locked, role-scoped commit & push helper for long-lived personas sharing a game repository.
// Eliminates bare `git pull` FETCH_HEAD races and cross-persona accidental pushes.
// Usage: node persona-commit.mjs --role <arbiter|planner|director|architect|dossier|kit-librarian> --message "<msg>" [--push] [--repo .] <file...>
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

export const ROLE_OWNERSHIP = {
  arbiter: [/^docs\/rules-arbiter\//, /^docs\/ipc\//],
  planner: [
    /^docs\/BUILD_PLAN\.md$/,
    /^docs\/plan\//,
    /^docs\/waivers\.json$/,
    /^docs\/handoff\/planner/,
    /^docs\/decisions\//,
    /^docs\/cards\/batches\.md$/,
    /^scripts\/testing\/inventory-/,
    /^scripts\/traceability-pending\//,
    /^docs\/ipc\//,
  ],
  director: [/^docs\/experience\//, /^docs\/ipc\//],
  architect: [
    /^docs\/SESSION_HANDOFF\.md$/,
    /^docs\/PROGRESS\.md$/,
    /^docs\/waivers\.json$/,
    /^docs\/handoff\//,
    /^docs\/decisions\//,
    /^docs\/ipc\//,
  ],
  dossier: [/^dossier\//, /^docs\/ipc\//],
  // The kit librarian reads and answers only: its answer log and the queue are all it commits in a game.
  'kit-librarian': [/^docs\/kit-librarian\//, /^docs\/ipc\//],
}

const slash = (p) => p.replace(/\\/g, '/')

function git(repo, args) {
  const r = spawnSync('git', ['-C', repo, ...args], { encoding: 'utf8', windowsHide: true })
  if (r.error) throw r.error
  return r
}

function mustGit(repo, args) {
  const r = git(repo, args)
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${(r.stderr || r.stdout).trim()}`)
  return r.stdout.trim()
}

export function checkOwnedPaths(role, relPaths) {
  const patterns = ROLE_OWNERSHIP[role]
  if (!patterns) throw new Error(`unknown persona role "${role}" (expected: ${Object.keys(ROLE_OWNERSHIP).join(', ')})`)
  const bad = relPaths.filter((p) => !patterns.some((re) => re.test(slash(p))))
  if (bad.length) throw new Error(`role "${role}" does not own path(s): ${bad.join(', ')}`)
}

const STATE_ONLY_RE = /^(?:docs\/SESSION_HANDOFF\.md|docs\/PROGRESS\.md|docs\/handoff\/|docs\/ipc\/|docs\/kit-librarian\/)/

export function isStateOnlyPaths(relPaths) {
  return relPaths.length > 0 && relPaths.every((p) => STATE_ONLY_RE.test(slash(p)))
}

export function personaCommit({ repo = '.', role, message, files, push = false, skipCi = 'auto' }) {
  const root = path.resolve(repo)
  if (!message || !message.trim()) throw new Error('commit message is required')
  if (!files || !files.length) throw new Error('at least one file path is required')

  const rels = files.map((f) => {
    const abs = path.isAbsolute(f) ? f : path.resolve(root, f)
    const r = slash(path.relative(root, abs))
    if (r.startsWith('..')) throw new Error(`path outside repo: ${f}`)
    return r
  })
  checkOwnedPaths(role, rels)

  const shouldSkipCi = skipCi === true || (skipCi === 'auto' && isStateOnlyPaths(rels))
  const finalMessage = shouldSkipCi && !/\[skip ci\]/i.test(message) ? `${message.trim()} [skip ci]` : message.trim()

  const gitDir = mustGit(root, ['rev-parse', '--absolute-git-dir'])
  const lockDir = path.join(gitDir, 'persona-commit.lock')
  let locked = false
  for (let i = 0; i < 30; i++) {
    try {
      fs.mkdirSync(lockDir)
      fs.writeFileSync(path.join(lockDir, 'owner'), `${role} pid=${process.pid} ${new Date().toISOString()}\n`)
      locked = true
      break
    } catch {
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500)
    }
  }
  if (!locked) throw new Error(`could not acquire persona-commit lock at ${lockDir}`)

  try {
    const branch = mustGit(root, ['branch', '--show-current'])
    if (branch !== 'main') throw new Error(`main checkout is on "${branch}", not "main"; refusing persona commit`)

    const preStaged = mustGit(root, ['diff', '--cached', '--name-only']).split('\n').filter(Boolean)
    if (preStaged.length) throw new Error(`index already has staged files (${preStaged.join(', ')}); refusing to mix commits`)

    const hasOrigin = git(root, ['remote', 'get-url', 'origin']).status === 0
    if (hasOrigin) {
      mustGit(root, ['fetch', '-q', 'origin', 'main'])
      const ahead = Number(mustGit(root, ['rev-list', '--count', 'origin/main..HEAD']) || '0')
      if (ahead > 0) {
        const log = mustGit(root, ['log', '--oneline', 'origin/main..HEAD'])
        throw new Error(`local main already has ${ahead} unpushed commit(s) before ours:\n${log}\nStop so we never push another persona's commit.`)
      }
      mustGit(root, ['merge', '-q', '--ff-only', 'origin/main'])
    }

    mustGit(root, ['add', '--', ...rels])
    const staged = mustGit(root, ['diff', '--cached', '--name-only']).split('\n').filter(Boolean)
    if (!staged.length) return { committed: false, reason: 'nothing changed in specified paths' }
    checkOwnedPaths(role, staged)

    mustGit(root, ['commit', '-q', '-m', finalMessage])
    const sha = mustGit(root, ['rev-parse', '--short', 'HEAD'])

    if (push && hasOrigin) {
      const aheadAfter = Number(mustGit(root, ['rev-list', '--count', 'origin/main..HEAD']) || '0')
      if (aheadAfter !== 1) throw new Error(`expected exactly 1 commit ahead of origin/main before push, found ${aheadAfter}`)
      mustGit(root, ['push', '-q', 'origin', 'main'])
    }
    return { committed: true, sha, staged, message: finalMessage, pushed: Boolean(push && hasOrigin) }
  } finally {
    try { fs.rmSync(lockDir, { recursive: true, force: true }) } catch { /* ignore */ }
  }
}

function main() {
  const args = process.argv.slice(2)
  let role = '', message = '', repo = '.', push = false, skipCi = 'auto'
  const files = []
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--role') role = args[++i]
    else if (args[i] === '--message' || args[i] === '-m') message = args[++i]
    else if (args[i] === '--repo') repo = args[++i]
    else if (args[i] === '--push') push = true
    else if (args[i] === '--skip-ci') skipCi = true
    else if (args[i] === '--no-skip-ci') skipCi = false
    else files.push(args[i])
  }
  if (!role || !message || !files.length) {
    console.error('usage: persona-commit.mjs --role <role> --message "<msg>" [--push] [--skip-ci|--no-skip-ci] [--repo .] <file...>')
    process.exit(2)
  }
  const res = personaCommit({ repo, role, message, files, push, skipCi })
  if (!res.committed) { console.log(`NOOP: ${res.reason}`); return }
  console.log(`COMMITTED ${res.sha} (${role}, ${res.staged.length} file(s))${res.pushed ? ' PUSHED' : ''}`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { main() } catch (e) { console.error('persona-commit: ' + e.message); process.exit(1) }
}
