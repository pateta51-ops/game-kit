#!/usr/bin/env node
// Cross-platform architect resume status script (replaces Git Bash vs WSL friction of resume.sh).
// Reports: branch guard, active holds, IPC inbox, the handoff doc's state (missing, too long, or older than a merged PR),
// open PRs, recently merged PRs, worktrees, landings, heavy queue, and kit pin.
// It also audits main back to the last tag (pr-preflight.mjs detectDirectMainCommits): a direct commit on code or check
// settings, or a typed PR number GitHub does not confirm, prints "== STOP" and the script exits 2. Nothing is dispatched or
// tagged until the owner has decided on each such commit.
// Usage: node resume.mjs [--repo .] [--kit <kit checkout>]   (the kit checkout defaults to C:/projects/game-kit)
// Holds are read from HOLDS_JSON, or from HOLDS.json in the skill masters folder named by SKILLS_MASTERS; with neither, a WARNING line says so.
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { listWorktrees } from './worktree.mjs'
import { statusSummary } from './ipc.mjs'
import { detectDirectMainCommits } from './pr-preflight.mjs'
import { checkHandoff, handoffLines } from './handoff-check.mjs'

function cmd(bin, args, cwd) {
  return spawnSync(bin, args, { cwd, encoding: 'utf8', windowsHide: true, env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } })
}

function main() {
  const args = process.argv.slice(2)
  const flag = (n, def) => { const i = args.indexOf(n); return i >= 0 ? (args[i + 1] ?? def) : def }
  const repo = path.resolve(flag('--repo', '.'))
  const kit = flag('--kit', 'C:/projects/game-kit')
  const holdsPath = process.env.HOLDS_JSON || (process.env.SKILLS_MASTERS ? path.join(process.env.SKILLS_MASTERS, 'HOLDS.json') : '')
  if (!holdsPath) console.log('== WARNING: holds not checked: set HOLDS_JSON to the holds file, or SKILLS_MASTERS to the skill masters folder')

  const branch = cmd('git', ['branch', '--show-current'], repo).stdout.trim()
  if (branch !== 'main') console.log(`== MAIN OFF main: checkout is on "${branch}". Fix this first.`)

  const fetchRes = cmd('git', ['fetch', '-q', '--prune', 'origin'], repo)
  if (fetchRes.status !== 0) console.log(`== WARNING: git fetch origin failed (${(fetchRes.stderr || '').trim().split('\n')[0]})`)

  if (holdsPath && fs.existsSync(holdsPath)) {
    try {
      const h = JSON.parse(fs.readFileSync(holdsPath, 'utf8'))
      if (h.kit?.active) console.log(`== ACTIVE KIT HOLD (${h.kit.date || 'undated'}): ${h.kit.reason}`)
    } catch { /* ignore */ }
  }

  const ipc = statusSummary(repo)
  console.log(`== ipc queue: ${ipc.totalOpen} open` + (ipc.totalOpen ? ' (' + Object.entries(ipc.byRole).map(([r, c]) => `${r}=${c}`).join(', ') + ')' : ''))

  const mainRef = cmd('git', ['rev-parse', '-q', '--verify', 'origin/main'], repo).status === 0 ? 'origin/main' : 'HEAD'
  for (const l of handoffLines(checkHandoff({ repo, role: 'architect', ref: mainRef }))) console.log(`== ${l}`)

  const gitDir = cmd('git', ['rev-parse', '--absolute-git-dir'], repo).stdout.trim()
  const pidFile = path.join(gitDir, 'checkpoint-loop.pid')
  let watchdog = 'WATCHDOG OFF'
  if (fs.existsSync(pidFile)) {
    const pid = Number(fs.readFileSync(pidFile, 'utf8').trim())
    try { process.kill(pid, 0); watchdog = `watchdog running (pid ${pid})` } catch { /* stale pid */ }
  }
  console.log(`== ${watchdog}`)

  console.log('== open PRs')
  const prs = cmd('gh', ['pr', 'list', '--json', 'number,isDraft,headRefName,headRefOid,title', '-q', '.[]|"#\\(.number) \\(if .isDraft then "draft" else "ready" end) \\(.headRefName) \\(.headRefOid[:7]) \\(.title[:60])"'], repo)
  if (prs.stdout.trim()) console.log(prs.stdout.trim())
  else console.log('  (none)')

  console.log('== worktrees')
  for (const w of listWorktrees(repo).slice(1)) {
    console.log(`  ${w.branch} | ${w.path} | dirty=${w.dirty} | node_modules=${w.hasNodeModules ? 'linked' : 'MISSING'}`)
  }

  const landDir = path.join(gitDir, 'landing')
  if (fs.existsSync(landDir)) {
    const now = Math.floor(Date.now() / 1000)
    const files = fs.readdirSync(landDir)
    if (files.length) {
      console.log('== landings out')
      for (const f of files) {
        const exp = Number(fs.readFileSync(path.join(landDir, f), 'utf8').trim())
        console.log(`  ${exp < now ? 'OVERDUE' : 'waiting'} #${f}`)
      }
    }
  }

  const auditRef = mainRef
  const directMain = detectDirectMainCommits({ repo, ref: auditRef })
  const where = directMain.since ? `since ${directMain.since}` : `in the last ${directMain.examined} commit(s)`
  const rowsOf = (list) => list.slice(0, 8).map((c) => `  ${c.sha} ${c.subject} [${c.files.slice(0, 3).join(', ')}]${c.why ? ` (${c.why})` : ''}`).join('\n')
  if (directMain.listed.length) {
    console.log(`== ${directMain.listed.length} plan, waiver or adoption-test commit(s) made straight on main ${where} (by design; list each in the batch report):`)
    console.log(rowsOf(directMain.listed))
  }
  if (directMain.flagged.length) {
    console.log(`== STOP: ${directMain.flagged.length} direct commit(s) on main ${where} touch code or check settings (src, content, e2e, kit, package.json, owners.json, check settings, workflows). Dispatch nothing and tag nothing until the owner has decided on each:`)
    console.log(rowsOf(directMain.flagged))
  }
  if (directMain.unconfirmed.length) {
    console.log(`== STOP: ${directMain.unconfirmed.length} commit(s) on main ${where} name a pull request that GitHub could not confirm (gh did not answer). Fix gh, then run resume again:`)
    console.log(rowsOf(directMain.unconfirmed))
  }
  if (!directMain.ok) process.exitCode = 2

  const lockFile = path.join(repo, 'kit', 'kit.lock.json')
  if (fs.existsSync(lockFile)) {
    const ref = JSON.parse(fs.readFileSync(lockFile, 'utf8')).ref
    let latest = ''
    if (fs.existsSync(path.join(kit, '.git'))) {
      latest = cmd('git', ['tag', '--sort=-v:refname'], kit).stdout.split('\n')[0]?.trim() || ''
    }
    console.log(`== game-kit: pinned ${ref}${latest ? ` (latest ${latest})` : ''}`)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { main() } catch (e) { console.error('resume: ' + e.message); process.exit(1) }
}
