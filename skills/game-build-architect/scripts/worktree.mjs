#!/usr/bin/env node
// Cross-platform git worktree manager for game & kit workers (handles Windows NTFS junctions safely).
// Usage:
//   node worktree.mjs add <id> <branch> [--base origin/main] [--dir .worktrees] [--repo .]
//   node worktree.mjs remove <id-or-path> [--delete-branch] [--repo .]
//   node worktree.mjs list [--repo .]
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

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

function opt(args, name, def = undefined) {
  for (let i = 0; i < args.length; i++) {
    if (args[i] === name) return args[i + 1]
    if (args[i].startsWith(name + '=')) return args[i].slice(name.length + 1)
  }
  return def
}

export function linkDir(src, dst) {
  if (!fs.existsSync(src) || fs.existsSync(dst)) return false
  if (process.platform === 'win32') {
    const r = spawnSync('cmd', ['/c', 'mklink', '/J', path.resolve(dst), path.resolve(src)], { encoding: 'utf8', windowsHide: true })
    if (r.status !== 0) throw new Error(`mklink /J failed: ${(r.stderr || r.stdout).trim()}`)
    return true
  }
  fs.symlinkSync(path.resolve(src), path.resolve(dst), 'dir')
  return true
}

export function unlinkJunctionOrSymlink(p) {
  if (!fs.existsSync(p)) return false
  const st = fs.lstatSync(p)
  if (st.isSymbolicLink()) {
    if (process.platform === 'win32') {
      const r = spawnSync('cmd', ['/c', 'rmdir', path.resolve(p)], { encoding: 'utf8', windowsHide: true })
      if (r.status === 0) return true
    }
    fs.unlinkSync(p)
    return true
  }
  return false
}

export function addWorktree({ repo, id, branch, base = 'origin/main', dir = '.worktrees' }) {
  const root = path.resolve(repo)
  const wtPath = path.resolve(root, dir, id)
  fs.mkdirSync(path.dirname(wtPath), { recursive: true })
  const existsLocal = git(root, ['rev-parse', '-q', '--verify', `refs/heads/${branch}`]).status === 0
  if (existsLocal) {
    mustGit(root, ['worktree', 'add', wtPath, branch])
  } else {
    const baseRef = git(root, ['rev-parse', '-q', '--verify', base]).status === 0 ? base : 'HEAD'
    mustGit(root, ['worktree', 'add', '-b', branch, wtPath, baseRef])
  }
  const linked = linkDir(path.join(root, 'node_modules'), path.join(wtPath, 'node_modules'))
  return { wtPath, branch, linkedNodeModules: linked }
}

export function removeWorktree({ repo, target, deleteBranch = false }) {
  const root = path.resolve(repo)
  const candidates = [
    path.resolve(root, target),
    path.resolve(root, '.worktrees', target),
    path.resolve(root, '.claude', 'worktrees', target),
  ]
  const wtPath = candidates.find((p) => fs.existsSync(p))
  if (!wtPath) throw new Error(`worktree not found for "${target}"`)
  const branch = git(wtPath, ['branch', '--show-current']).stdout.trim()
  unlinkJunctionOrSymlink(path.join(wtPath, 'node_modules'))
  git(root, ['worktree', 'unlock', wtPath])
  mustGit(root, ['worktree', 'remove', '--force', wtPath])
  let deletedBranch = false
  if (deleteBranch && branch && branch !== 'main') {
    const del = git(root, ['branch', '-D', branch])
    deletedBranch = del.status === 0
  }
  return { wtPath, branch, deletedBranch }
}

export function listWorktrees(repo) {
  const root = path.resolve(repo)
  const raw = mustGit(root, ['worktree', 'list', '--porcelain'])
  const blocks = raw.split(/\r?\n\r?\n/).filter(Boolean)
  return blocks.map((b) => {
    const wt = /^worktree (.+)$/m.exec(b)?.[1]?.trim()
    const br = /^branch refs\/heads\/(.+)$/m.exec(b)?.[1]?.trim() || 'detached'
    const exists = Boolean(wt && fs.existsSync(wt))
    const dirty = exists ? git(wt, ['status', '--porcelain']).stdout.split('\n').filter((l) => l && !/^\?\? node_modules\/?$/.test(l)).length : -1
    const hasNm = exists && fs.existsSync(path.join(wt, 'node_modules'))
    return { path: wt, branch: br, exists, dirty, hasNodeModules: hasNm }
  })
}

function main() {
  const [cmd, ...rest] = process.argv.slice(2)
  const repo = opt(rest, '--repo', '.')
  if (cmd === 'add') {
    const pos = rest.filter((x, i) => !x.startsWith('--') && (i === 0 || !['--base', '--dir', '--repo'].includes(rest[i - 1])))
    if (pos.length < 2) { console.error('usage: worktree.mjs add <id> <branch> [--base origin/main] [--dir .worktrees] [--repo .]'); process.exit(2) }
    const res = addWorktree({ repo, id: pos[0], branch: pos[1], base: opt(rest, '--base', 'origin/main'), dir: opt(rest, '--dir', '.worktrees') })
    console.log(`ADDED ${res.wtPath} (${res.branch}) node_modules=${res.linkedNodeModules ? 'linked' : 'skipped'}`)
    return
  }
  if (cmd === 'remove') {
    const pos = rest.filter((x, i) => !x.startsWith('--') && (i === 0 || rest[i - 1] !== '--repo'))
    if (pos.length < 1) { console.error('usage: worktree.mjs remove <id-or-path> [--delete-branch] [--repo .]'); process.exit(2) }
    const res = removeWorktree({ repo, target: pos[0], deleteBranch: rest.includes('--delete-branch') })
    console.log(`REMOVED ${res.wtPath} (${res.branch || 'detached'})${res.deletedBranch ? ' [branch deleted]' : ''}`)
    return
  }
  if (cmd === 'list') {
    for (const w of listWorktrees(repo)) {
      console.log(`${w.branch} | ${w.path} | dirty=${w.dirty} | node_modules=${w.hasNodeModules ? 'yes' : 'no'}`)
    }
    return
  }
  console.error('usage: worktree.mjs add|remove|list ...')
  process.exit(2)
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { main() } catch (e) { console.error('worktree: ' + e.message); process.exit(1) }
}
