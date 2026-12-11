// Plain-node worker commands, no install and no tsx: node kit.mjs worktree|finish|teardown (also: node scripts/agent.mjs <cmd> ...).
//   worktree --branch <b> [--repo .] [--dir d] [--base origin/main] [--shared <dir with node_modules>] [--no-fetch]   new worktree + node_modules link
//   worktree --here [--branch <b>] [--shared d]   for a worker already inside a worktree: link node_modules from the main checkout (or --shared); --branch also switches to a new branch
//   finish [--repo .] [--check "npm run check"] [--install "npm ci"] [--tail 15] [--comment] [--detach] | finish --orders-only | finish --result   clone + install + check in WSL (bash on Linux); prints PASS <sha> or FAIL <sha>; refuses (exit 3) while the queue holds `finish <branch>`; a line a minute while it waits and runs; --detach returns at once, --result reads the stored outcome (exit 4 while running) (K572); the WSL run writes a start marker first: if it is not there after 45 s finish exits 6 with `the run did not start` and the command to run by hand (K644); with --check the line is check passed|failed <sha> (check: <command>), never PASS, so it cannot pass for the gate (K416)
//   finish also reads the PR body (gh pr view, or --body <file>) and fails before any run unless every file added under src/ since the merge base with main (not tests, *.d.ts, or package.json kit.builtNew.ignore globs) is named in a "Built new" section, one line each: - <file or folder> | search: <words>; <other words> | nearest: <kit part or none> | why: <reason> (K684; not with --check; renames are not new; a folder line covers files only two levels below src/; no merge base fails). K688: each line's two searches run again with the game's kit/kit.mjs search, and when a search's first 3 lines name parts and none is the line's nearest it fails (check: search finds <part>); kit.builtNew.ignore entries are { glob, why } (no bare string, no empty why, no glob covering most of src/ such as src/** or src/**/*.ts, at most 10); a new top-level export or top-level setTimeout/setInterval/createMachine added to a changed src/ file needs a line naming <file>#<export> or the file (renames, edits and newly exported old names do not count). K698: also (not with --check) every added or changed line, since the merge base, of docs/experience/**, docs/BUILD_PLAN.md, docs/handoff/** (plus package.json kit.claimDocs globs) that claims the kit lacks something (CLAIM_WORDS: kit gap, not in the kit, Built new, new effect, game-own, kit ships no, not covered by the kit ..., or a Gap: label;; headings skipped) needs search: <words>; <other words>; each phrasing runs with kit/kit.mjs search and effects, and when the first 3 lines name a part (after "not in the kit by that name" only the guesses sharing a word) the line needs nearest: <that part> and a why of six words or more (check: search finds <part>); a K<n> on a claim line whose row is done in kit/plan or the sibling game-kit/docs/plan fails (the kit row is done: pull it). K712: also (not with --check) the PR body is read when the branch changes anything; with no PR body (no PR yet) it fails (no PR body: open the draft PR first); a "Must use: <part>:<export>, ..." line is an order (K715: a bare <part> with no :<export> fails; <part>:* for a part used whole; K717: a testOnly part counts imports from tests/ too): each export must be imported (a value import; import type and inline type names do not count; comments and strings are stripped first) under src/ (tests skipped) from kit/<part>/ (or kit/components/<part>/), else FAIL naming the part; K830: "Waived: <part>:<export> | architect | <why>" clears that ordered export, an unordered export is a problem, and <part> or <part>:* waives the whole part; every line of the "Kit gap" section (from a Kit gap(s) heading or label, whose text after the colon is a line too, to the next heading, bold label, or non-list paragraph after a blank line; none is empty) needs readme: "<quoted README line>" and tried: <command or test> -> <result>, and a Kit gap line naming a Must use part fails; K785: the orders are also read from the game's build plan as committed on the merge base with main: the branch names the batch (batch/<id>-..., codex/<id>-..., claude/<id>-...), every docs/BUILD_PLAN*.md is searched for a heading "Batch <id>" (any level, any case; the block ends at the next heading of the same or a higher level; fenced code skipped), and its one "Must use: <part>:<export>, ..." or "Must use: none" line is merged with the PR body's orders (same import and Waived rules; two lines in a block or an entry not <part>:<export> / <part>:* is a problem naming the line); none counts only as the whole value; with package.json kit.rules >= 2 (read on the merge base; the working tree only when package.json is not there) a plan-order problem is a FAIL naming the plan file and batch, below that (or absent) it prints as warning: lines and never fails; with kit.rules >= 2, a branch that names no batch while a plan block holds a Must use line, or no merge base, prints one warning: line that the plan's orders were not checked; ORDERS n/m (parts imported or waived of those listed, then the missing ones) prints on PASS and FAIL (ORDERS 0/0 with no Must use line); e2e is decided from the changed paths: any change matching the default UI paths or package.json kit.e2eRoots appends the e2e command (package.json kit.e2e, else npm run e2e, else npm run test:e2e and test:e2e:phone) to the gate check and prints E2E: runs (<command> (<where it came from>)); with no such command, or one made only of shell no-ops (true, :, echo, exit 0, empty, also through npm run), it fails
//   teardown --worktree <dir> [--repo .] [--force]
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const git = (cwd, args) => execFileSync('git', ['-c', 'safe.directory=*', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 28 }).trim()
export function parse(args, bools = []) {
  const f = {}
  for (let i = 0; i < args.length; i++) {
    const n = args[i].replace(/^--/, '')
    if (!args[i].startsWith('--')) return null
    if (bools.includes(n)) f[n] = true
    else if (args[i + 1] === undefined) return null
    else f[n] = args[++i]
  }
  return f
}
export const toWsl = (p) => { const m = /^([A-Za-z]):[\\/](.*)$/.exec(p); return m ? `/mnt/${m[1].toLowerCase()}/${m[2].replace(/\\/g, '/')}` : p.replace(/\\/g, '/') }
const q = (s) => `'${s.replace(/'/g, `'\\''`)}'`
export const script = (src, branch, id, install, check) => {
  const d = `"$HOME/tmp/${id}"`
  return `d=${d}; rm -rf "$d"; mkdir -p "$HOME/tmp"; git -c safe.directory='*' clone -q --depth 20 --branch ${q(branch)} ${q('file://' + src)} "$d" && cd "$d" && mkdir -p "$d-tmp" && export TMPDIR="$d-tmp" && { ${install}; } </dev/null && { H=$(command -v heavy || { [ -x "$HOME/.local/bin/heavy" ] && echo "$HOME/.local/bin/heavy"; }); if [ -n "$H" ]; then "$H" run --label ${q('finish ' + branch)} -- bash -c ${q(check)}; else ${check}; fi; } </dev/null; rc=$?; cd "$HOME"; rm -rf "$d" "$d-tmp"; exit $rc`
}
export const mainOf = (repo) => path.dirname(path.resolve(repo, git(repo, ['rev-parse', '--git-common-dir'])))
const link = (wt, target) => {
  const l = path.join(wt, 'node_modules')
  if (fs.existsSync(l)) return 'node_modules already there'
  fs.symlinkSync(target, l, process.platform === 'win32' ? 'junction' : 'dir')
  const ex = path.resolve(wt, git(wt, ['rev-parse', '--git-path', 'info/exclude']))
  const old = fs.existsSync(ex) ? fs.readFileSync(ex, 'utf8') : ''
  if (!/^\/?node_modules\/?$/m.test(old)) fs.appendFileSync(ex, (old === '' || old.endsWith('\n') ? '' : '\n') + 'node_modules\n')
  return `node_modules -> ${target}`
}
const find = (dirs) => dirs.filter(Boolean).map((d) => path.join(d, 'node_modules')).find((p) => fs.existsSync(p))
const none = (repo) => `NO node_modules to link: ${path.basename(repo)} has none. Run \`npm ci\` in the main checkout, or pass --shared <base with node_modules> (WSL: ~/codex/<key>-base).`

export function worktree(args, io) {
  const f = parse(args, ['here', 'no-fetch'])
  if (!f || (!f.here && !f.branch)) { io.err('usage: worktree --branch <name> [--repo .] [--dir d] [--base origin/main] [--shared d] [--no-fetch] | worktree --here [--branch <name>] [--shared d]'); return 2 }
  const repo = path.resolve(f.repo ?? '.')
  const base = f.base ?? 'origin/main'
  let dir = repo
  try {
    if (!f['no-fetch']) git(repo, ['fetch', '-q', base.split('/')[0]])
    if (f.here) { if (f.branch) git(repo, ['switch', '-c', f.branch, base]) }
    else { dir = path.resolve(repo, f.dir ?? path.join('.claude', 'worktrees', f.branch.replace(/[\\/]/g, '-'))); git(repo, ['worktree', 'add', '-q', '-b', f.branch, dir, base]) }
    const mods = find([f.here ? mainOf(repo) : repo, f.shared])
    io.out(`worktree ${dir}${f.branch ? ` (${f.branch} from ${base})` : ''}; ` + (mods ? link(dir, path.resolve(mods)) : none(repo)))
    return 0
  } catch (e) { io.err('git failed: ' + String(e.message).split('\n')[0]); return 2 }
}

export function teardown(args, io) {
  const f = parse(args, ['force'])
  if (!f?.worktree) { io.err('usage: teardown --worktree <dir> [--repo .] [--force]'); return 2 }
  const dir = path.resolve(f.worktree)
  try {
    let cut = false
    const l = path.join(dir, 'node_modules')
    let st = null
    try { st = fs.lstatSync(l) } catch { /* no node_modules */ }
    if (st?.isSymbolicLink()) { try { fs.unlinkSync(l) } catch { fs.rmdirSync(l) } cut = true }
    git(path.resolve(f.repo ?? '.'), ['worktree', 'remove', ...(f.force ? ['--force'] : []), dir])
    io.out(`removed ${dir}${cut ? ' (node_modules link cut, target kept)' : ''}`)
    return 0
  } catch (e) { io.err('git failed: ' + String(e.message).split('\n')[0]); return 2 }
}

const real = (cmd, args, input) => { const r = spawnSync(cmd, args, { input, encoding: 'utf8', maxBuffer: 1 << 28 }); return { status: r.status, error: r.error, output: `${r.stdout ?? ''}${r.stderr ?? ''}` } }
export const realBg = {
  start(cmd, args, _dir, env, sp = spawn) { const c = sp(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true, env: { ...process.env, ...env } }); c.on('error', () => {}); c.unref() },
  sleep: (ms) => { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms) },
  now: () => Date.now(),
  home: os.homedir(),
}
// K644: WSL tears down a `setsid nohup ... &` child when wsl.exe exits at once, so the launch stays until the run writes `started` (<= 20 s); Git Bash must not rewrite the /mnt paths
export const launch = (win, dir) => {
  const W = (p) => q(win ? toWsl(p) : p)
  const bgc = `setsid nohup bash ${W(path.join(dir, 'run.sh'))} > /dev/null 2>&1 < /dev/null & i=0; while [ ! -e ${W(path.join(dir, 'started'))} ] && [ $i -lt 100 ]; do sleep 0.2; i=$((i+1)); done`
  return { cmd: win ? 'wsl' : 'bash', args: win ? ['-e', 'bash', '-c', bgc] : ['-c', bgc], env: { MSYS_NO_PATHCONV: '1', MSYS2_ARG_CONV_EXCL: '*' } }
}
export const byHand = (win, dir) => win ? `wsl -e bash -c "bash ${q(toWsl(path.join(dir, 'run.sh')))}"` : `bash ${q(path.join(dir, 'run.sh'))}`
const HQ = `H=$(command -v heavy || { [ -x "$HOME/.local/bin/heavy" ] && echo "$HOME/.local/bin/heavy"; }); [ -n "$H" ] || exit 9; "$H" status`
const mmss = (ms) => `${String(Math.floor(ms / 60000)).padStart(2, '0')}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`
// K572: the queue's job labelled `finish <branch>`; null when the queue is not reachable or not installed; {down} when WSL/bash cannot start
export function queueJob(exec, win, label) {
  const r = win ? exec('wsl', ['-e', 'bash', '-s'], HQ) : exec('bash', ['-s'], HQ)
  if (r.status === null || r.error) return { down: true, error: r.error }
  try {
    const o = r.output, s = JSON.parse(o.slice(o.indexOf('{'), o.lastIndexOf('}') + 1)), w = s.waiting ?? []
    const j = (s.running ?? []).find((l) => l.label === label)
    if (j) return { job: j, state: 'running', ms: j.runningMs ?? 0 }
    const k = w.find((l) => l.label === label)
    if (k) return { job: k, state: 'waiting', ms: k.waitedMs ?? 0, ahead: w.filter((x) => x !== k && ((x.priority === 'high' && k.priority !== 'high') || (x.priority === k.priority && x.queuedAt < k.queuedAt))).length }
    return {}
  } catch { return null }
}
const life = (branch, qj, since, now) => `finish ${branch}: ${qj?.state === 'waiting' ? `queued, ${qj.ahead} ahead` : qj?.state === 'running' ? `running, ${mmss(qj.ms)}` : `started, ${mmss(now - since)} (cloning or installing)`}`
const stateDir = (home, repo, branch) => { const m = mainOf(repo); return path.join(home, '.game-kit', 'finish', `${path.basename(m)}-${createHash('sha1').update(m).digest('hex').slice(0, 8)}`, branch.replace(/[^\w.-]/g, '-')) }
const report = (m, status, output, io) => {
  const ok = status === 0
  const line = m.check ? `check ${ok ? 'passed' : 'failed'} ${m.sha} (check: ${m.check.replace(/\s+/g, ' ')})` : `${ok ? 'PASS' : 'FAIL'} ${m.sha}`
  io.out(`${line} (${m.branch}; check ${ok ? 'passed' : 'exit ' + status}, clone removed)${m.orders ?? ''}\n${output.split('\n').filter((l) => l.trim()).slice(-Number(m.tail ?? 15)).join('\n')}`)
  return line
}
const comment = (repo, branch, line, io) => { try { execFileSync('gh', ['pr', 'comment', branch, '--body', line], { cwd: repo, stdio: 'pipe' }) } catch { io.err('warning: could not comment on the PR (gh missing or no PR yet)') } }
// K572: a run in progress = meta without rc, and a heartbeat (written every 20 s by run.sh) or its start less than 120 s ago; older = dead
const DEAD = 120000
const lastSign = (dir) => { try { const m = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8')); if (fs.existsSync(path.join(dir, 'rc'))) return null; let hb = 0; try { hb = Number(fs.readFileSync(path.join(dir, 'hb'), 'utf8').trim()) * 1000 || 0 } catch { /* no heartbeat yet */ } return Math.max(m.started ?? 0, hb) } catch { return null } }
const stored = (dir, m, io, repo, f) => {
  let tested = ''
  try { tested = fs.readFileSync(path.join(dir, 'sha'), 'utf8').trim() } catch { /* clone failed before writing it */ }
  if (tested && tested !== m.sha) { io.err(`STALE: the stored result is for ${tested}, not the recorded head ${m.sha} (an older run wrote it); run finish again`); return 5 }
  const rc = Number(fs.readFileSync(path.join(dir, 'rc'), 'utf8').trim())
  const line = report(m, rc, fs.existsSync(path.join(dir, 'out.log')) ? fs.readFileSync(path.join(dir, 'out.log'), 'utf8') : '', io)
  if (f.comment) comment(repo, m.branch, line, io)
  return rc === 0 ? 0 : 1
}
// K684: files added under src/ since the merge base with main must each be named in the PR body's "Built new" section
export const BUILT_NEW_LINE = '- <file or folder> | search: <words>; <other words> | nearest: <kit part or none> | why: <reason it could not do it>'
const globRe = (g) => new RegExp('^' + g.split(/(\*\*\/?|\*|\?)/).map((t) => t === '**/' ? '(.*/)?' : t === '**' ? '.*' : t === '*' ? '[^/]*' : t === '?' ? '[^/]' : t.replace(/[.+^${}()|[\]\\]/g, '\\$&')).join('') + '$')
// K688: kit.builtNew.ignore entries are { glob, why }; at most 10; none may cover all of src/
export function builtNewIgnore(repo) {
  let ign = []
  try { ign = JSON.parse(fs.readFileSync(path.join(repo, 'package.json'), 'utf8')).kit?.builtNew?.ignore ?? [] } catch { /* no package.json */ }
  if (!Array.isArray(ign)) return { globs: [], probs: ['kit.builtNew.ignore: must be a list of { "glob": ..., "why": ... }'] }
  const probs = ign.length > 10 ? [`kit.builtNew.ignore: ${ign.length} entries, at most 10`] : [], globs = []
  for (const e of ign) {
    if (typeof e?.glob !== 'string' || !e.glob.trim()) { probs.push(`kit.builtNew.ignore: ${JSON.stringify(e)} needs { "glob": ..., "why": ... }`); continue }
    if (typeof e.why !== 'string' || !e.why.trim()) { probs.push(`kit.builtNew.ignore: ${e.glob} needs a non-empty why`); continue }
    if (['ts', 'tsx', 'js', 'jsx', 'mjs', 'zz'].some((x) => [`src/q9.${x}`, `src/q9/q9.${x}`].some((y) => globRe(e.glob).test(y)))) { probs.push(`kit.builtNew.ignore: ${e.glob} covers most of src/ (any folder, or all code files); name a narrower glob`); continue }
    globs.push(e.glob)
  }
  return { globs, probs }
}
const skip = (f, ign) => /\.(test|spec)\.[^/]+$/.test(f) || /(^|\/)(tests?|__tests__)\//.test(f.slice(4)) || f.endsWith('.d.ts') || ign.some((g) => globRe(g).test(f))
const mergeBase = (repo) => { for (const r of ['origin/main', 'main']) { try { return git(repo, ['merge-base', 'HEAD', r]) } catch { /* try the next */ } } return '' }
export function newSrcFiles(repo, ign = builtNewIgnore(repo).globs) {
  const base = mergeBase(repo)
  if (!base) return null
  return git(repo, ['diff', '--name-only', '--diff-filter=A', '-M', base, 'HEAD', '--', 'src']).split('\n').filter(Boolean).filter((f) => !skip(f, ign))
}
// K688: in a changed file under src/, a new top-level export (function, class, const, let, var) or a new top-level setTimeout/setInterval/createMachine; edits, renames and newly exported old names do not count
export const TIMERS = ['setTimeout', 'setInterval', 'createMachine']
const DECL = /^(?:export\s+)?(?:default\s+)?(?:declare\s+)?(?:abstract\s+)?(?:async\s+)?(?:function\*?|class|const\s+enum|enum|const|let|var)\s+(\w+)/
const declNames = (l) => { const m = l.match(DECL); if (m) return [m[1]]; const d = l.match(/^(?:export\s+)?(?:const|let|var)\s+[{[]([^}\]]*)/); if (d) return d[1].split(',').map((x) => x.split('=')[0].split(':').pop().replace('...', '').trim()).filter((x) => /^\w+$/.test(x)); return /^export\s+default\b/.test(l) ? ['default'] : [] }
export function newExports(repo, ign = builtNewIgnore(repo).globs) {
  const base = mergeBase(repo)
  if (!base) return null
  const out = []
  for (const f of git(repo, ['diff', '--name-only', '--diff-filter=M', base, 'HEAD', '--', 'src']).split('\n').filter(Boolean)) {
    if (skip(f, ign) || !/\.[mc]?[jt]sx?$/.test(f)) continue
    const d = git(repo, ['diff', '-U0', base, 'HEAD', '--', f]).split('\n').filter((l) => !/^(\+\+\+|---) /.test(l))
    const add = d.filter((l) => l[0] === '+').map((l) => l.slice(1)), del = d.filter((l) => l[0] === '-').map((l) => l.slice(1))
    const names = (ls, ex) => ls.flatMap((l) => (ex && !/^export\s/.test(l)) ? [] : declNames(l))
    const was = new Set(names(del, false)), now = new Set(names(add, false))
    let fresh = names(add, true).filter((n) => !was.has(n))
    // a rename pairs only a removed export with an added one
    fresh = fresh.slice(names(del, true).filter((n) => !now.has(n)).length)
    for (const n of new Set(fresh)) out.push(f + '#' + n)
    const top = (ls, t) => ls.filter((l) => { const i = l.search(new RegExp('\\b' + t + '\\(')); return /^\S/.test(l) && i >= 0 && !/=>|\bfunction\b|\)\s*\{/.test(l.slice(0, i)) }).length
    for (const t of TIMERS) if (top(add, t) > top(del, t)) out.push(f + '#' + t)
  }
  return out
}
// K688: the part a search line names, or null for a candidate, a "not in the kit" mechanic or another line
export function searchPart(l0) {
  if (!l0 || /^candidate K\d+/.test(l0)) return null
  if (l0.startsWith('mechanic: ')) { const a = l0.split(' -> ').slice(1).join(' -> '); return a.startsWith('not in the kit') ? null : (a.match(/`([^`]+)`/) ?? [])[1] ?? null }
  return (l0.match(/\(`([^`]+)`\)/) ?? l0.match(/^([a-z0-9][\w./-]*)(?=: | \(was )/) ?? [])[1] ?? null
}
// K688: the parts the first 3 lines of a search name; none for a miss
export const searchParts = (o) => o.includes('not in the kit by that name') ? [] : o.split(/\r?\n/).filter(Boolean).slice(0, 3).map(searchPart).filter(Boolean)
// K698: many searches at once, 12 in parallel, in one helper process: keys are "<cmd>\t<words>"
const MANY = `const { spawn } = require('node:child_process'); const [k, ...keys] = JSON.parse(require('node:fs').readFileSync(0, 'utf8')); const out = {}; let i = 0, live = 0
const next = () => { if (i >= keys.length) { if (!live) process.stdout.write(JSON.stringify(out)); return } const key = keys[i++], [cmd, q] = key.split('\\t'); live++; let o = ''; const c = spawn(process.execPath, [k, cmd, ...q.split(/\\s+/)], { stdio: ['ignore', 'pipe', 'ignore'] }); c.stdout.on('data', (d) => { o += d }); c.on('close', () => { out[key] = o; live--; next() }) }
for (let j = 0; j < 12; j++) next(); if (!keys.length) process.stdout.write('{}')`
const kitSearch = (repo, k = path.join(repo, 'kit', 'kit.mjs')) => {
  if (!fs.existsSync(k)) return undefined
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-search-')), env = { ...process.env, HOME: home, USERPROFILE: home, KIT_NO_MISS_LOG: '1' }
  const one = (q, cmd = 'search') => spawnSync(process.execPath, [k, cmd, ...q.split(/\s+/)], { cwd: repo, encoding: 'utf8', env }).stdout ?? ''
  one.many = (keys) => { try { return new Map(Object.entries(JSON.parse(spawnSync(process.execPath, ['-e', MANY], { cwd: repo, encoding: 'utf8', env, input: JSON.stringify([k, ...keys]), maxBuffer: 1 << 28 }).stdout))) } catch { return new Map() } }
  return one
}
export function builtNew(files, body, search) {
  const lines = body.split(/\r?\n/), at = lines.findIndex((l) => /^\s*(#{1,6}\s*)?\**\s*built new\s*:?\s*\**\s*:?\s*$/i.test(l))
  const sec = []
  if (at >= 0) for (const l of lines.slice(at + 1)) { if (/^\s*#{1,6}\s/.test(l)) break; if (/^\s*[-*]\s/.test(l)) sec.push(l.trim()) }
  const bad = [], named = []
  for (const l of sec) {
    const c = l.replace(/^[-*]\s*/, '').split('|').map((x) => x.trim()), get = (k) => (c.find((x) => x.toLowerCase().startsWith(k + ':')) ?? '').slice(k.length + 1).trim()
    const f = c[0].replace(/`/g, '').replace(/^\.\//, '').replace(/\/$/, ''), ph = get('search').split(';').map((x) => x.trim()).filter(Boolean)
    const why = [ph.length < 2 && 'two search phrasings separated by ;', !get('nearest') && 'nearest: <kit part or none>', !get('why') && 'why: <reason>', !f && 'the file or folder first'].filter(Boolean)
    if (why.length) { bad.push(`malformed: ${l} (needs ${why.join(', ')})`); continue }
    named.push(f)
    // K688: each phrasing is searched again; when its first 3 lines name parts, one must be the line's nearest
    const near = (get('nearest').replace(/`/g, '').match(/[\w./-]+/g) ?? []).filter((t) => t !== 'none')
    if (search) for (const p of ph) { const ps = searchParts(search(p)), part = ps[0]; if (part && !ps.some((q) => near.some((t) => t === q || q.startsWith(t + '/') || t.startsWith(q + '/')))) bad.push(`check: search finds ${part} for "${p}" (line ${f}, nearest: ${get('nearest')}); use ${part}, or name it as nearest with a why`) }
  }
  const full = named.map((n) => n === 'src' || n.startsWith('src/') ? n : 'src/' + n)
  for (const n of full) if (n.split('/').length < 3 && !n.includes('#') && !files.some((x) => x === n || x.startsWith(n + '#'))) bad.push(`too broad: ${n}/ (name a file, or a folder at least two levels below src/, such as src/ui/motion/)`)
  const missing = files.filter((x) => { const [file, name] = x.split('#'); return !full.some((n) => x === n || (name && n === file) || (name && TIMERS.includes(name) && n.startsWith(file + '#')) || (n.split('/').length >= 3 && x.startsWith(n + '/'))) })
  return [...(at < 0 ? ['no "Built new" section in the PR body'] : []), ...bad, ...missing.map((x) => 'missing: ' + x + (x.includes('#') ? ' (new in a changed file; name <file>#<export> or the file)' : ''))]
}
// K698: role documents where the build-own decision is made; a claim that the kit lacks something must carry two searches
export const CLAIM_DOCS = ['docs/experience/**', 'docs/BUILD_PLAN.md', 'docs/handoff/**']
// plain claim words; "kit gap", "Gap:", "Built new", "new effect" and "game-own" have their own rules in isClaim
export const CLAIM_WORDS = ['not in the kit', 'the kit lacks', 'kit has no', 'build our own', 'missing from the kit', 'kit does not have', "kit doesn't have", 'no kit part', 'build it ourselves', 'kit ships no', 'not covered by the kit']
export function claimDocs(repo) {
  let x = []
  try { x = JSON.parse(fs.readFileSync(path.join(repo, 'package.json'), 'utf8')).kit?.claimDocs ?? [] } catch { /* no package.json */ }
  if (!Array.isArray(x) || x.some((g) => typeof g !== 'string' || !g.trim())) return { globs: CLAIM_DOCS, probs: ['kit.claimDocs: must be a list of glob strings (added to ' + CLAIM_DOCS.join(', ') + ')'] }
  return { globs: [...CLAIM_DOCS, ...x], probs: [] }
}
// every line of a document: { n, text, code (inside a fenced block), built (a list item under a "Built new" heading) }
export function docLines(t) {
  let code = false, built = false
  return t.split(/\r?\n/).map((text, i) => {
    const fence = /^\s*(```|~~~)/.test(text)
    if (fence) code = !code
    if (!code && /^\s*#{1,6}\s/.test(text)) built = /^\s*#{1,6}\s*\**\s*built new\b/i.test(text)
    return { n: i + 1, text, code: code || fence, built: built && /^\s*[-*+]\s/.test(text) }
  })
}
// the changed or added lines of the claim documents since the merge base: [{ file, n, text, code, built }]; null without a merge base
export function claimLines(repo, globs = claimDocs(repo).globs) {
  const base = mergeBase(repo)
  if (!base) return null
  const out = []
  for (const f of git(repo, ['diff', '--name-only', '--diff-filter=AMR', base, 'HEAD']).split('\n').filter(Boolean)) {
    if (!globs.some((g) => globRe(g).test(f))) continue
    const ch = new Set()
    let n = 0
    for (const l of git(repo, ['diff', '-U0', base, 'HEAD', '--', f]).split('\n')) {
      const h = l.match(/^@@ -\S+ \+(\d+)/)
      if (h) { n = Number(h[1]); continue }
      if (l.startsWith('+') && !l.startsWith('+++ ')) ch.add(n++)
    }
    for (const l of docLines(git(repo, ['show', 'HEAD:' + f]))) if (ch.has(l.n)) out.push({ file: f, ...l })
  }
  return out
}
const DONE = /\b(closed|done|fixed|resolved|pulled|merged|shipped|landed)\b/i
const LACKS = /not in the kit|kit (lacks|has no|does not have|doesn't have|ships no)|missing from the kit|no kit (part|effect)|not covered by the kit/i
// a line that claims the kit lacks something; code, quotes, checked items and headings never do (string, or a docLines entry)
export function isClaim(l) {
  const { text, code, built } = typeof l === 'string' ? { text: l } : l
  if (code || built) return !code
  if (/^\s*(#|>)/.test(text) || /^\s*[-*+]\s+\[[xX]\]/.test(text)) return false
  const t = text.replace(/`[^`]*`/g, ' '), s = t.replace(/[*_]/g, '').toLowerCase()
  if (/^\s*([-+]\s+|\d+\.\s+)?gap\s*:(?!\s*\d)/.test(s)) return true
  if (/^\s*([-+]\s+|\d+\.\s+)?built new\s*:/.test(s)) return true
  const kg = s.indexOf('kit gap')
  if (kg >= 0 && !DONE.test(s.slice(kg))) return true
  if (/game-own/.test(s) && /\b(because|instead) of the kit\b|\binstead of the kit\b/.test(s)) return true
  return CLAIM_WORDS.some((w) => s.includes(w)) || (/new effect/.test(s) && LACKS.test(s))
}
// the parts the first 3 lines name; after "not in the kit by that name" the 3 guesses count only when they share a word with the phrasing
export function claimParts(o, p) {
  const L = o.split(/\r?\n/).filter(Boolean).filter((l) => !/^(not in the kit by that name|not built yet)$/.test(l)).slice(0, 3)
  const ws = p.toLowerCase().split(/\W+/).filter((w) => w.length > 3)
  return L.filter((l) => !o.includes('not in the kit by that name') || ws.some((w) => l.toLowerCase().includes(w))).map(searchPart).filter(Boolean)
}
const doneRow = (dirs, id) => { for (const d of dirs) { try { return /^state:\s*done/im.test(fs.readFileSync(path.join(d, id + '.md'), 'utf8').split(/^---\s*$/m)[1] ?? '') } catch { /* not in this folder */ } } return false }
export const planDirs = (repo) => { let m = repo; try { m = mainOf(repo) } catch { /* not a git repo */ } return [path.join(repo, 'kit', 'plan'), path.join(path.dirname(m), 'game-kit', 'docs', 'plan')].filter((d) => fs.existsSync(d)) }
export function claims(lines, search, dirs = []) {
  const bad = [], todo = []
  for (const l of lines) {
    if (!isClaim(l)) continue
    const c = l.text.split('|').map((x) => x.trim().replace(/^[-*]\s*/, '')), get = (k) => (c.find((x) => x.toLowerCase().startsWith(k + ':')) ?? '').slice(k.length + 1).trim()
    todo.push({ ...l, get, ph: get('search').split(';').map((x) => x.trim()).filter(Boolean) })
  }
  // each distinct phrasing runs once per command, all of them in one batch when the search can
  const keys = [...new Set(todo.flatMap((t) => t.ph.length < 2 ? [] : t.ph.flatMap((p) => ['search', 'effects'].map((cmd) => cmd + '\t' + p))))]
  const got = search?.many ? search.many(keys) : new Map()
  const out = (p, cmd) => { const k = cmd + '\t' + p; if (!got.has(k)) got.set(k, search(p, cmd)); return got.get(k) }
  for (const { file, n, text, get, ph } of todo) {
    const at = `${file}:${n}: ${text.trim().slice(0, 160)}`
    for (const id of new Set(text.match(/\bK\d+\b/g) ?? [])) if (doneRow(dirs, id)) bad.push(`${at}\n  the kit row is done: pull it (${id})`)
    if (ph.length < 2) { bad.push(`${at}\n  a claim needs search: <words>; <other words> (two phrasings run with kit/kit.mjs search and effects)`); continue }
    const near = (get('nearest').replace(/`/g, '').match(/[\w./-]+/g) ?? []).filter((t) => t !== 'none'), why = get('why').split(/\s+/).filter(Boolean).length
    const key = (p) => [...new Set(p.toLowerCase().split(/\W+/).filter(Boolean))].sort().join(' '), b0 = bad.length
    if (new Set(ph.map(key)).size < ph.length) bad.push(`${at}\n  the two phrasings are the same words: search again in other words`)
    if (search) for (const p of ph) for (const cmd of ['search', 'effects']) {
      const ps = claimParts(out(p, cmd), p)
      if (!ps.length) continue
      const hit = ps.some((q) => near.some((t) => t === q || q.startsWith(t + '/') || t.startsWith(q + '/')))
      if (!hit || why < 6) bad.push(`${at}\n  check: search finds ${ps[0]} (${cmd} "${p}"); use it, or write nearest: ${ps[0]} | why: <reason of six words or more>`)
    }
    if (why < 6 && bad.length === b0) bad.push(`${at}\n  why: needs a reason of six words or more`)
  }
  return bad
}
// K712: the kit imports under src/ (tests and *.d.ts skipped): Map part -> Set of names ('default', '*' for a namespace, export * or import())
const KIT_SPEC = /^kit\/(?:components\/)?([\w-]+)(?:\/|$)/
// K712 review: a type-only import or name is not a use
const clauseNames = (c) => {
  if (/^\s*type\s/.test(c)) return []
  const out = [], b = c.match(/\{([^}]*)\}/), rest = c.replace(/\{[^}]*\}/, '')
  if (b) for (const x of b[1].split(',')) { if (/^\s*type\s/.test(x)) continue; const n = x.trim().split(/\s+as\s+/)[0].trim(); if (/^\w+$/.test(n)) out.push(n) }
  if (/\*\s*as\s+\w+/.test(rest)) out.push('*')
  if (/^\s*\w+\s*(,|$)/.test(rest)) out.push('default')
  return out
}
// K712 review: comments dropped, each string literal replaced by §<n>§ so only real import statements match
const lex = (t) => {
  const strs = []
  let o = '', i = 0
  while (i < t.length) {
    const c = t[i], d = t[i + 1]
    if (c === '/' && d === '/') { while (i < t.length && t[i] !== '\n') i++; continue }
    if (c === '/' && d === '*') { const e = t.indexOf('*/', i + 2); i = e < 0 ? t.length : e + 2; o += ' '; continue }
    if (c === '"' || c === "'" || c === '`') { let j = i + 1; while (j < t.length && t[j] !== c && (c === '`' || t[j] !== '\n')) j += t[j] === '\\' ? 2 : 1; strs.push(t.slice(i + 1, j)); o += `§${strs.length - 1}§`; i = j + 1; continue }
    o += c; i++
  }
  return { o, strs }
}
export function kitImports(files) {
  const m = new Map()
  for (const [file, src] of files) {
    const { o: t, strs } = lex(src)
    const add = (n, names) => { const spec = strs[Number(n)], p = ((spec.startsWith('.') ? path.posix.join(path.posix.dirname(file), spec) : spec).match(KIT_SPEC) ?? [])[1]; if (!p || !names.length) return; if (!m.has(p)) m.set(p, new Set()); for (const x of names) m.get(p).add(x) }
    for (const x of t.matchAll(/\bimport\s+([^§;]*?)\s*from\s*§(\d+)§/g)) add(x[2], clauseNames(x[1]))
    for (const x of t.matchAll(/\bexport\s+(type\s+)?\{([^}]*)\}\s*from\s*§(\d+)§/g)) add(x[3], x[1] ? [] : clauseNames('{' + x[2] + '}'))
    for (const x of t.matchAll(/\bexport\s*\*\s*(?:as\s+\w+\s*)?from\s*§(\d+)§/g)) add(x[1], ['*'])
    for (const x of t.matchAll(/\bimport\(\s*§(\d+)§\s*\)/g)) add(x[1], ['*'])
  }
  return m
}
export function srcImports(repo, tests = false) {
  const files = [], walk = (d) => { let es; try { es = fs.readdirSync(path.join(repo, d), { withFileTypes: true }) } catch { return } for (const e of es) { const r = d + '/' + e.name; if (e.isDirectory()) { if (e.name !== 'node_modules') walk(r) } else if (/\.[mc]?[jt]sx?$/.test(r) && (tests || !skip(r, []))) files.push([r, fs.readFileSync(path.join(repo, r), 'utf8')]) } }
  walk('src')
  if (tests) for (const d of ['tests', 'test', 'e2e']) walk(d)
  return kitImports(files)
}
// K914: the kit imports of the files the branch itself changed, read as srcImports reads them
export function ownImports(repo, changed, tests = false) {
  const files = []
  for (const r of changed) {
    if (!/\.[mc]?[jt]sx?$/.test(r) || !(r.startsWith('src/') ? tests || !skip(r, []) : tests && /^(tests|test|e2e)\//.test(r))) continue
    try { files.push([r, fs.readFileSync(path.join(repo, r), 'utf8')]) } catch { /* deleted on the branch */ }
  }
  return kitImports(files)
}
// K717: a part whose component.json says testOnly (card-harness, test-setup) is ordered for tests: its imports count from src/ and tests/, test files included (a re-export through a local file counts)
export function testParts(repo) {
  const out = new Set()
  for (const d of ['kit', 'kit/components']) { let es; try { es = fs.readdirSync(path.join(repo, d)) } catch { continue } for (const n of es) { try { if (JSON.parse(fs.readFileSync(path.join(repo, d, n, 'component.json'), 'utf8')).testOnly === true) out.add(n) } catch { /* not a part */ } } }
  return out
}
// K712: "Must use: <part>:<export>, ..." lines are orders (K715: a bare <part> is refused; <part>:* for a part used whole); K830: "Waived: <part>:<export> | architect | <why>" clears that ordered export, an unordered export is a problem, and <part> or <part>:* waives the whole part; K912: under kit.rules >= 3, waivers must be committed on main (docs/waivers.json or the batch's committed block); "Kit gap" lines need readme: "<line>" and tried: <case> -> <result>
const lineOf = (l, k) => (l.match(new RegExp('^\\s*(?:[-*]\\s*)?\\**\\s*' + k + '\\s*\\**\\s*:\\s*\\**\\s*(.*)$', 'i')) ?? [])[1]
const names = (s, p) => new RegExp('(^|[^\\w-])' + p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '([^\\w-]|$)', 'i').test(s)
const hasCommittedWaiver = (target, committed) => {
  if (committed.has(target)) return true
  const at = target.indexOf(':')
  const part = at < 0 ? target : target.slice(0, at)
  return committed.has(part) || committed.has(part + ':*')
}
export function orders(body, imps, timps = imps, tparts = new Set(), planEntries, allowedWaivers, own) {
  const lines = body.split(/\r?\n/), want = new Map(), waived = new Set(), probs = []
  for (const l of lines) {
    const mu = lineOf(l, 'must use')
    if (mu !== undefined) for (const e of mu.replace(/`|\*\*/g, '').split(',').map((x) => x.trim()).filter(Boolean)) { const [p, x] = e.split(':').map((y) => y.trim()); if (!x) probs.push(`must use entry "${p}" names no export: write ${p}:<export> (a bare part passes on any import from it, so a skipped export goes unseen), or ${p}:* when the part is used whole`); if (!want.has(p)) want.set(p, new Set()); if (x) want.get(p).add(x) }
    const w = lineOf(l, 'waived')
    if (w !== undefined) {
      const [p, who, why] = w.replace(/`/g, '').split('|').map((y) => y.trim())
      if (who?.toLowerCase() !== 'architect' || !why || !p) probs.push(`waiver not valid: ${l.trim()} (only "Waived: ${p.includes(':') ? '<part>:<export>' : '<part>'} | architect | <why>" clears a Must use ${p.includes(':') ? 'export' : 'part'})`)
      else if (allowedWaivers && !hasCommittedWaiver(p, allowedWaivers)) probs.push(`waiver for ${p} is not committed on main (docs/waivers.json or committed batch block); a worker PR body cannot self-waive Must use orders`)
      else waived.add(p)
    }
  }
  for (const target of waived) {
    const at = target.indexOf(':')
    if (at < 0) continue
    const part = target.slice(0, at), name = target.slice(at + 1)
    if (name !== '*' && !want.get(part)?.has(name) && !planEntries?.has(target)) probs.push(`waiver names ${target}, which no Must use line orders`)
  }
  const isWaived = (p, x) => waived.has(p) || waived.has(p + ':*') || (x && waived.has(p + ':' + x)) || Boolean(allowedWaivers && (allowedWaivers.has(p) || allowedWaivers.has(p + ':*') || (x && allowedWaivers.has(p + ':' + x))))
  const missing = []
  for (const [p, xs] of want) {
    if (isWaived(p)) continue
    const got = (tparts.has(p) ? timps : imps).get(p), lack = [...xs].filter((x) => x !== '*' && !isWaived(p, x) && !got?.has(x) && !got?.has('*'))
    if (lack.length || (!got && (!xs.size || xs.has('*')))) { missing.push({ part: p, exports: lack }); continue }
    // K914: own holds the imports of the files the branch changed; an ordered export imported only in other files is an earlier batch's use, not this one's
    const mine = own && (tparts.has(p) ? own.timps : own.imps).get(p), far = own ? [...xs].filter((x) => !isWaived(p, x) && !(x === '*' ? mine : mine?.has(x) || mine?.has('*'))) : []
    if (far.length) missing.push({ part: p, exports: far.filter((x) => x !== '*'), far: true })
  }
  for (const m of missing) {
    const scoped = m.exports.length && (m.far || [...waived].some((w) => w.startsWith(m.part + ':')))
    const target = scoped ? m.part + ':' + m.exports[0] : m.part
    const under = tparts.has(m.part) ? 'src/ or tests/' : 'src/'
    probs.push(`must use: ${m.part}${m.exports.length ? ' (' + m.exports.join(', ') + ')' : ''} is ${m.far ? `imported under ${under}, but in no file this branch changed; the batch itself builds with it (import it in a file the batch touches)` : `not imported under ${under} from kit/${m.part}/; use it`}, or the architect writes Waived: ${target} | architect | <why>`)
  }
  // K712 review: the section starts at a "Kit gap(s)" heading or label (text after its colon is a line of it) and ends at a heading, a bold label, or a non-list paragraph after a blank line
  let gap = false, seen = false, blank = false
  const check = (l) => {
    const t = l.trim().replace(/^([-*+]|\d+[.)])\s*/, '')
    seen = true
    if (!t || /^(none|n\/a)\.?$/i.test(t)) return
    const need = [!/readme:\s*["“][^"”]+["”]/i.test(t) && 'readme: "<the README line it rests on>"', !/tried:\s*\S.*->\s*\S/i.test(t) && 'tried: <command or test> -> <result>'].filter(Boolean)
    if (need.length) probs.push(`kit gap line without proof: ${t.slice(0, 120)} (needs ${need.join(' and ')})`)
    for (const p of want.keys()) if (names(t, p)) probs.push(`kit gap line for a Must use part ${p}: ${t.slice(0, 120)} (an ordered part is built, not skipped)`)
  }
  for (const l of lines) {
    const kg = l.match(/^\s*(?:#{1,6}\s+)?\**\s*kit gaps?\b(.*)$/i)
    if (kg) { gap = true; seen = false; blank = false; const c = kg[1].indexOf(':'); if (c >= 0) { const r = kg[1].slice(c + 1).replace(/^[\s*]+/, ''); if (r) check(r) } continue }
    if (!gap) continue
    const list = /^\s*([-*+]|\d+[.)])\s/.test(l)
    if (/^\s*#{1,6}\s/.test(l) || (!list && /^\s*\*\*[^*]+\*\*/.test(l))) { gap = false; continue }
    if (!l.trim()) { if (seen) blank = true; continue }
    if (blank && !list) { gap = false; continue }
    blank = false
    check(l)
  }
  const n = want.size - missing.length
  return { line: `ORDERS ${n}/${want.size}${missing.length ? ' missing: ' + missing.map((m) => m.part + (m.exports.length ? ' (' + m.exports.join(', ') + ')' : '')).join(', ') : ''}`, probs }
}
// K785 & K912: the batch's Must use line in the build plan as committed on the merge base (docs/BUILD_PLAN*.md, plus docs/plan/index.md and docs/plan/batches/*.md under kit.rules >= 3); the batch id comes from the branch (batch|codex|claude|antigravity|gemini|fix/<id>-...); null when there is no id, no plan or no block
const BATCH_BRANCH = /^(?:batch|codex|claude|antigravity|gemini|fix)\/([A-Za-z0-9.]+)(?:-|$)/
function planFiles(repo, base, includeModular = true) {
  const files = []
  try { for (const f of git(repo, ['ls-tree', '--name-only', base, 'docs/']).split('\n')) if (/^docs\/BUILD_PLAN[^/]*\.md$/.test(f)) files.push(f) } catch { /* no docs */ }
  if (includeModular) {
    try { for (const f of git(repo, ['ls-tree', '--name-only', base, 'docs/plan/index.md']).split('\n')) if (f === 'docs/plan/index.md') files.push(f) } catch { /* no modular index */ }
    try { for (const f of git(repo, ['ls-tree', '--name-only', base, 'docs/plan/batches/']).split('\n')) if (/^docs\/plan\/batches\/[^/]+\.md$/.test(f)) files.push(f) } catch { /* no modular batches */ }
  }
  return files
}
export function committedWaivers(repo, base, batchId) {
  const out = new Set()
  if (!base) return out
  try {
    const raw = JSON.parse(git(repo, ['show', `${base}:docs/waivers.json`]))
    const list = Array.isArray(raw) ? raw : Array.isArray(raw?.waivers) ? raw.waivers : []
    for (const e of list) {
      const target = typeof e?.target === 'string' ? e.target.trim() : ''
      const by = typeof e?.by === 'string' ? e.by.trim().toLowerCase() : ''
      const why = typeof e?.why === 'string' ? e.why.trim() : ''
      if (!target || (by !== 'architect' && by !== 'planner') || !why) continue
      if (e.batch !== undefined && e.batch !== null && e.batch !== '') {
        if (typeof e.batch !== 'string' || !batchId || e.batch.trim().toLowerCase() !== batchId.toLowerCase()) continue
      }
      out.add(target)
    }
  } catch { /* no docs/waivers.json on base */ }
  if (batchId) {
    const head = new RegExp('^(#{1,6})\\s+Batch\\s+' + batchId.replace(/\./g, '\\.') + '(?!\\w|\\.\\w)', 'i')
    for (const file of planFiles(repo, base, true)) {
      let lvl = 0, fence = false
      for (const l of git(repo, ['show', `${base}:${file}`]).split(/\r?\n/)) {
        if (/^\s*(```|~~~)/.test(l)) { fence = !fence; continue }
        if (fence) continue
        const h = l.match(/^(#{1,6})\s/)
        if (h) { const m = l.match(head); if (m) lvl = m[1].length; else if (h[1].length <= lvl) lvl = 0; continue }
        const w = lvl ? lineOf(l, 'waived') : undefined
        if (w === undefined) continue
        const [p, who, why] = w.replace(/`/g, '').split('|').map((y) => y.trim())
        const by = who?.toLowerCase()
        if (p && (by === 'architect' || by === 'planner') && why) out.add(p)
      }
    }
  }
  return out
}
function planOrders(repo, branch, base, includeModular = true) {
  const id = (branch.match(BATCH_BRANCH) ?? [])[1]
  if (!base) return { skip: 'no merge base with origin/main or main, so the committed plan cannot be read' }
  const files = planFiles(repo, base, includeModular)
  const head = new RegExp('^(#{1,6})\\s+Batch\\s+' + (id ? id.replace(/\./g, '\\.') + '(?!\\w|\\.\\w)' : '\\S'), 'i'), anyHead = /^(#{1,6})\s+Batch\s+\S/i, where = [], probs = []
  const entries = new Set(), adopt = []
  let anyMustUseFile = ''
  for (const file of files) {
    let lvl = 0, anyLvl = 0, fence = false, seen = false
    const at = `${file}, Batch ${id}`
    for (const l of git(repo, ['show', `${base}:${file}`]).split(/\r?\n/)) {
      if (/^\s*(```|~~~)/.test(l)) { fence = !fence; continue }
      if (fence) continue
      const h = l.match(/^(#{1,6})\s/)
      if (h) {
        const m = l.match(head), am = l.match(anyHead)
        if (m) { lvl = m[1].length; seen = false; if (!where.includes(at)) where.push(at) } else if (h[1].length <= lvl) lvl = 0
        if (am) anyLvl = am[1].length; else if (h[1].length <= anyLvl) anyLvl = 0
        continue
      }
      // K914: "Adoption: <part>:<export> | <action> | <expected result> | <test file>" in the batch's block; a line without | is prose
      const ad = lvl ? lineOf(l, 'adoption') : undefined
      if (ad?.includes('|')) { adopt.push({ at, cells: ad.replace(/`|\*\*/g, '').split('|').map((y) => y.trim()) }); continue }
      const mu = (lvl || anyLvl) ? lineOf(l, 'must use') : undefined
      if (mu === undefined) continue
      if (!anyMustUseFile) anyMustUseFile = file
      if (!id) return { skip: `the branch ${branch} names no batch (batch/<id>-..., codex/<id>-..., claude/<id>-..., antigravity/<id>-..., gemini/<id>-... or fix/<id>-...; id of letters, digits and dots), and ${file} holds Must use lines` }
      if (!lvl) continue
      if (seen) { probs.push(`plan ${at}: two Must use lines in one batch block (one line per batch): ${l.trim()}`); continue }
      seen = true
      const es = mu.replace(/`|\*\*/g, '').split(',').map((x) => x.trim()).filter(Boolean)
      if (es.length === 1 && /^none$/i.test(es[0])) continue
      const bad = es.filter((e) => !/^[\w-]+:(\*|[\w$]+)$/.test(e))
      if (bad.length || !es.length) probs.push(`plan ${at}: Must use entry ${bad.map((e) => JSON.stringify(e)).join(', ') || '(none)'} is not <part>:<export> or <part>:* (or the whole line "Must use: none"): ${l.trim()}`)
      for (const e of es) if (!bad.includes(e)) entries.add(e)
    }
  }
  if (where.length) return { where: where.join('; '), entries, probs, adopt }
  if (id && anyMustUseFile) return { skip: `branch ${branch} names batch "${id}", which has no matching Batch block in ${anyMustUseFile}`, unmatched: true }
  return null
}
// K914: each adoption row of the batch names a verifyAdoption test (kit/check-runner/adoption.ts) written before dispatch by someone other than the worker and committed on main as <test file>.pending; the batch renames it to <test file> without a change, and finish runs it after the check
export function adoptionTests(repo, base, po) {
  const probs = [], files = [], show = (ref) => { try { return git(repo, ['show', ref]) } catch { return null } }
  for (const { at, cells: [target = '', action, expected, file = ''] } of po.adopt) {
    const row = `plan ${at}: adoption row ${target || '(no export)'}`, [p, x] = target.split(':')
    if (!/^[\w-]+:[\w$]+$/.test(target) || !action || !expected || !/^tests\/[\w./-]+\.test\.tsx?$/.test(file) || file.includes('..')) { probs.push(`${row} is not "Adoption: <part>:<export> | <action> | <expected result> | tests/<file>.test.ts"`); continue }
    if (!po.entries.has(target) && !po.entries.has(p + ':*')) { probs.push(`${row} names an export the batch's Must use line does not order`); continue }
    const was = show(`${base}:${file}.pending`) ?? show(`${base}:${file}`), now = show(`HEAD:${file}`)
    if (was === null) probs.push(`${row}: ${file}.pending is not committed on main; the adoption test is written before dispatch, by someone other than the worker`)
    else if (now === null) probs.push(`${row}: ${file} is missing; rename ${file}.pending to it without a change`)
    else if (now !== was) probs.push(`${row}: ${file} differs from the copy committed on main; a batch never edits its own adoption test`)
    else if (!/\bverifyAdoption\s*\(/.test(now) || !new RegExp(`['"\`]${x.replace(/\$/g, '\\$')}['"\`]`).test(now)) probs.push(`${row}: ${file} does not call verifyAdoption and name the export '${x}' in quotes`)
    else if (!files.includes(file)) files.push(file)
  }
  return { probs, files }
}
export const E2E_PATHS = ['src/ui/**', 'src/main.tsx', 'index.html', 'src/screen/**', 'src/app/**']
export function e2eNeeded(paths, roots = []) {
  const patterns = E2E_PATHS.concat(roots.map((root) => root + '/**')).map(globRe)
  return paths.filter((file) => patterns.some((pattern) => pattern.test(file)))
}
function e2eLayout(repo) {
  let cfg
  try { cfg = JSON.parse(fs.readFileSync(path.join(repo, 'package.json'), 'utf8')).kit } catch { /* no package.json */ }
  const roots = cfg?.e2eRoots
  if (roots === undefined) return []
  if (!Array.isArray(roots) || roots.some((root) => typeof root !== 'string' ||
    root.split('/').some((segment) => !segment.trim() || segment === '.' || segment === '..' || /[\\:*?]/.test(segment)))) return null
  return roots
}
export function e2eCommand(repo) {
  let pk = {}
  try { pk = JSON.parse(fs.readFileSync(path.join(repo, 'package.json'), 'utf8')) } catch { /* no package.json */ }
  const s = pk.scripts ?? {}
  // K712 review: a command made only of shell no-ops (true, :, echo, exit 0, empty), directly or through npm run, runs no e2e suite
  const noop = (c, d = 0) => String(c).split(/&&|\|\||;/).map((x) => x.trim()).every((x) => { const r = x.match(/^npm run (\S+)$/); return r && d < 5 ? s[r[1]] !== undefined && noop(s[r[1]], d + 1) : /^(true|:|echo\b.*|exit\s+0|)$/.test(x) })
  // the command, or an npm script it runs, must name playwright or an e2e script
  // per segment of && || ;, with a # comment cut off; echo, printf and other no-ops never count
  const e2e = (c, d = 0) => String(c).split(/&&|\|\||;/).map((x) => x.replace(/(^|\s)#.*$/, '').trim()).some((x) => {
    if (/^(echo|printf|true|:|exit)\b/.test(x)) return false
    const r = x.match(/^npm run (\S+)/)
    return r ? /\be2e\b/.test(r[1]) || (d < 5 && s[r[1]] !== undefined && e2e(s[r[1]], d + 1)) : /playwright|\be2e\b/.test(x)
  })
  const got = (cmd, from) => noop(cmd) ? { cmd: null, why: `${from} ${JSON.stringify(cmd)} is a no-op (true, :, echo, exit 0 or empty); it must run the game's e2e suites` } : !e2e(cmd) ? { cmd: null, why: `${from} ${JSON.stringify(cmd)} runs no e2e suite (no playwright and no e2e script in it or the npm scripts it runs)` } : { cmd, from }
  if (pk.kit?.e2e !== undefined) return got(pk.kit.e2e, 'package.json kit.e2e')
  const names = s.e2e !== undefined ? ['e2e'] : ['test:e2e', 'test:e2e:phone'].filter((n) => s[n] !== undefined)
  if (!names.length) return { cmd: null, why: 'package.json has no kit.e2e command and no e2e or test:e2e script' }
  return got(names.map((n) => 'npm run ' + n).join(' && '), 'package.json scripts ' + names.join(', '))
}
export function finish(args, io, exec = real, win = process.platform === 'win32', bg = exec === real ? realBg : null) {
  const f = parse(args, ['comment', 'detach', 'result', 'orders-only'])
  if (!f || (f['orders-only'] && f.check)) { io.err('usage: finish [--repo <worktree>] [--check "npm run check"] [--install "npm ci"] [--tail 15] [--comment] [--detach] [--body <PR body file>] | finish --orders-only [--repo <worktree>] [--body <PR body file>] | finish --result [--repo <worktree>] [--comment]'); return 2 }
  const repo = path.resolve(f.repo ?? '.')
  if (!win) {
    let gf = ''
    try { gf = fs.readFileSync(path.join(repo, '.git'), 'utf8') } catch { /* a real .git folder */ }
    if (/^gitdir:\s*[A-Za-z]:[/\\]/m.test(gf)) { io.err('REFUSED: this is a Windows worktree (its .git file holds a Windows path); run `node kit.mjs finish` from Windows node in the worktree'); return 2 }
  }
  if (f.result) {
    const branch = git(repo, ['rev-parse', '--abbrev-ref', 'HEAD']), dir = stateDir((bg ?? realBg).home, repo, branch)
    if (!fs.existsSync(path.join(dir, 'meta.json'))) { io.err(`no finish run stored for ${branch} (${dir})`); return 2 }
    const m = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8'))
    if (!fs.existsSync(path.join(dir, 'rc'))) { io.err(`${life(branch, queueJob(exec, win, m.label), m.started, (bg ?? realBg).now())}; result: ${dir}`); return 4 }
    return stored(dir, m, io, repo, f)
  }
  const dirty = git(repo, ['status', '--porcelain']).split('\n').filter(Boolean)
  if (dirty.length) { io.err(`REFUSED: ${dirty.length} uncommitted change(s); commit first:\n${dirty.slice(0, 10).join('\n')}`); return 1 }
  const branch = git(repo, ['rev-parse', '--abbrev-ref', 'HEAD'])
  if (branch === 'HEAD') { io.err('REFUSED: detached HEAD; switch to the batch branch first'); return 1 }
  const sha = git(repo, ['rev-parse', 'HEAD'])
  let O = '', check = f.check ?? 'npm run check'
  if (!f.check) {
    // K712: the PR body is read once when the branch changes anything; orders, kit gap proof and e2e from the changed paths
    const base = mergeBase(repo), changed = base ? git(repo, ['diff', '--name-only', '--no-renames', '-z', base, 'HEAD']).split('\0').filter(Boolean) : []
    const ig = builtNewIgnore(repo)
    if (ig.probs.length) { io.out(`FAIL ${sha} (${branch}; Built new: package.json kit.builtNew.ignore is not valid; nothing was run)\n${ig.probs.join('\n')}\neach entry: { "glob": "src/data/*.json", "why": "<reason>" }${O}`); return 1 }
    let body = null, bodyErr = ''
    if (changed.length || f.body) {
      if (f.body) { try { body = fs.readFileSync(path.resolve(f.body), 'utf8') } catch { bodyErr = `cannot read --body ${f.body}` } }
      else { const r = exec('gh', ['pr', 'view', branch, '--json', 'body', '-q', '.body'], ''); if (r.status === 0) body = r.output; else bodyErr = 'no PR body: open the draft PR first (or pass --body <file> with the PR body)' }
      // K712 review: without the body the Must use orders cannot be read
      if (body === null) { io.out(`FAIL ${sha} (${branch}; ${bodyErr}; the Must use orders and the Built new and Kit gap sections are read from it; nothing was run)`); return 1 }
    }
    // K785: kit.rules from package.json on the merge base (a branch cannot lower it); the working tree only when it is not there
    let rules = 1
    const pkg = () => { try { if (base) return git(repo, ['show', `${base}:package.json`]) } catch { /* not on the base */ } return fs.readFileSync(path.join(repo, 'package.json'), 'utf8') }
    try { rules = Number(JSON.parse(pkg()).kit?.rules ?? 1) } catch { /* no package.json */ }
    const tp = testParts(repo), si = srcImports(repo), ti = tp.size ? srcImports(repo, true) : undefined, po = planOrders(repo, branch, base, rules >= 3)
    const batchId = (branch.match(BATCH_BRANCH) ?? [])[1] ?? ''
    const cw = rules >= 3 ? committedWaivers(repo, base, batchId) : undefined
    // K914: under kit.rules >= 3 the plan's orders are met in the batch's own changed files (a fix/<id> branch leans on the landed batch)
    const own = rules >= 3 && po?.entries && !branch.startsWith('fix/') ? { imps: ownImports(repo, changed), timps: tp.size ? ownImports(repo, changed, true) : undefined } : undefined
    if (own) own.timps ??= own.imps
    let ord = orders(body ?? '', si, ti, tp, po?.entries, cw), warn = ''
    if (po?.skip) {
      if (rules >= 3 && changed.some((p) => /^(?:src|tests|content|scripts)\//.test(p))) {
        ord.probs.push(`the build plan's Must use orders were not checked: ${po.skip} (kit.rules >= 3 requires a batch branch for code changes)`)
      } else if (rules >= 3 || (!po.unmatched && rules >= 2)) warn = `\nwarning: the build plan's Must use orders were not checked: ${po.skip}`
    } else if (po) {
      // K785: plan orders are merged with the PR body's; a plan-order problem fails with package.json kit.rules >= 2, below that it is a warning
      const all = orders('Must use: ' + [...po.entries].join(', ') + '\n' + (body ?? ''), si, ti, tp, undefined, cw, own), pp = [...po.probs, ...all.probs.filter((p) => !ord.probs.includes(p)).map((p) => `${p} (ordered by the plan: ${po.where})`)]
      if (rules >= 2) ord = { line: all.line, probs: [...ord.probs, ...pp] }
      else warn = pp.map((p) => '\nwarning: ' + p).join('')
    }
    O = '\n' + ord.line + warn
    if (ord.probs.length) { io.out(`FAIL ${sha} (${branch}; orders: a Must use part is not imported or waived, or a Kit gap line lacks its proof; nothing was run)\n${ord.probs.join('\n')}${O}`); return 1 }
    const ad = rules >= 3 && po?.adopt?.length ? adoptionTests(repo, base, po) : null
    if (ad?.probs.length) { io.out(`FAIL ${sha} (${branch}; adoption: an adoption row of the batch lacks its unchanged verifyAdoption test; nothing was run)\n${ad.probs.join('\n')}${O}`); return 1 }
    if (ad?.files.length) { check = `${check} && npx vitest run ${ad.files.join(' ')}`; O += `\nADOPTION: runs ${ad.files.length} test${ad.files.length > 1 ? 's' : ''} (${ad.files.join(', ')})` }
    const roots = e2eLayout(repo)
    if (roots === null) { io.out(`FAIL ${sha} (${branch}; package.json kit.e2eRoots must be an array of repository-relative directory names with slash separators; nothing was run)${O}`); return 1 }
    const e2 = e2eNeeded(changed, roots)
    if (e2.length) {
      const c = e2eCommand(repo)
      if (!c.cmd) { io.out(`FAIL ${sha} (${branch}; e2e: ${e2.length} changed UI path(s) (first ${e2[0]}), so e2e must run, but ${c.why}; nothing was run)${O}`); return 1 }
      check = `${check} && ${c.cmd}`
      O += `\nE2E: runs (${e2.length} changed UI path(s), first ${e2[0]}): ${c.cmd} (${c.from})`
    }
    const nf = newSrcFiles(repo, ig.globs), ne = nf && newExports(repo, ig.globs)
    if (nf === null) { io.out(`FAIL ${sha} (${branch}; Built new: no merge base with origin/main or main, so the new files under src/ cannot be listed; fetch origin main or base the branch on main; nothing was run)${O}`); return 1 }
    const files = [...nf, ...ne]
    if (files.length) {
      const probs = body === null ? [bodyErr || 'no PR body: open the draft PR first (or pass --body <file> with the PR body)'] : builtNew(files, body, kitSearch(repo))
      if (probs.length) { io.out(`FAIL ${sha} (${branch}; Built new: ${nf.length} new file(s) and ${ne.length} new export(s) or timer(s) in changed files under src/ not all listed, or a search finds a kit part; nothing was run)\n${probs.join('\n')}\nexpected under a "## Built new" heading, one line per new file, folder or <file>#<export>:\n${BUILT_NEW_LINE}${O}`); return 1 }
    }
  }
  if (!f.check) {
    // K698: claim lines in the role documents
    const cd = claimDocs(repo), cl = cd.probs.length ? [] : claimLines(repo, cd.globs) ?? []
    const probs = cd.probs.length ? cd.probs : cl.some((l) => isClaim(l)) ? claims(cl, kitSearch(repo), planDirs(repo)) : []
    if (probs.length) { io.out(`FAIL ${sha} (${branch}; kit claims: a line in ${cd.globs.join(', ')} says the kit lacks something; nothing was run)\n${probs.join('\n')}\neach claim line carries: search: <words>; <other words> | nearest: <kit part or none> | why: <reason of six words or more>${O}`); return 1 }
  }
  // K914: the orders checks alone, for a re-run at a PR head; the line is never PASS <sha>, so it cannot pass for the gate
  if (f['orders-only']) { io.out(`orders passed ${sha} (${branch}; nothing was run)${O}`); return 0 }
  const label = 'finish ' + branch
  const unavailable = (e) => { io.out(`FAIL ${sha} (${branch}; could not run the check: ${win ? 'WSL is unavailable' : 'bash is unavailable'}${e ? ' - ' + e.message : ''}; the check never runs on local Windows)${O}`); return 1 }
  const q0 = queueJob(exec, win, label)
  if (q0?.down) return unavailable(q0.error)
  if (q0?.job) { io.err(`REFUSED: the queue already holds job ${q0.job.id} "${label}", ${q0.state} for ${mmss(q0.ms)}; wait for it (node kit.mjs finish --result reads a --detach run)`); return 3 }
  const common = path.resolve(repo, git(repo, ['rev-parse', '--git-common-dir']))
  const sh = script(win ? toWsl(common) : common, branch, `finish-${branch.replace(/[^\w.-]/g, '-')}-${Date.now()}`, f.install ?? 'npm ci', check)
  const m = { sha, branch, check: f.check, tail: f.tail, label, orders: O }
  if (!bg) {
    const r = win ? exec('wsl', ['-e', 'bash', '-s'], sh) : exec('bash', ['-s'], sh)
    if (r.status === null || r.error) return unavailable(r.error)
    const line = report(m, r.status, r.output, io)
    if (f.comment) comment(repo, branch, line, io)
    return r.status === 0 ? 0 : 1
  }
  const dir = stateDir(bg.home, repo, branch), W = (p) => q(win ? toWsl(p) : p), rc = path.join(dir, 'rc'), seen = lastSign(dir)
  if (seen !== null && bg.now() - seen < DEAD) { io.err(`REFUSED: a finish run for ${branch} is in progress (last sign ${Math.round((bg.now() - seen) / 1000)} s ago, ${dir}); read it with node kit.mjs finish --result`); return 3 }
  fs.rmSync(dir, { recursive: true, force: true })
  fs.mkdirSync(dir, { recursive: true })
  m.started = bg.now()
  fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify(m))
  fs.writeFileSync(path.join(dir, 'in.sh'), sh.replace('cd "$d" && ', `cd "$d" && git rev-parse HEAD > ${W(path.join(dir, 'sha'))} && `))
  fs.writeFileSync(path.join(dir, 'run.sh'), `date +%s > ${W(path.join(dir, 'started'))}; ( while :; do date +%s > ${W(path.join(dir, 'hb'))}; sleep 20; done ) & h=$!; bash ${W(path.join(dir, 'in.sh'))} > ${W(path.join(dir, 'out.log'))} 2>&1; r=$?; kill $h; echo $r > ${W(rc + '.tmp')}; mv ${W(rc + '.tmp')} ${W(rc)}\n`)
  const l = launch(win, dir)
  bg.start(l.cmd, l.args, dir, l.env)
  const t0 = bg.now()
  while (!fs.existsSync(path.join(dir, 'started'))) {
    if (bg.now() - t0 >= 45000) {
      fs.rmSync(path.join(dir, 'meta.json'), { force: true })
      io.err(`finish ${branch}: the run did not start (no start marker after 45 s); run it by hand: ${byHand(win, dir)}`)
      return 6
    }
    bg.sleep(500)
  }
  if (f.detach) { io.out(`started ${label} in the background; result file: ${dir}; read it with: node kit.mjs finish --result`); return 0 }
  let last = m.started
  while (!fs.existsSync(rc)) { bg.sleep(2000); const now = bg.now(); if (now - last >= 60000) { last = now; io.err(life(branch, queueJob(exec, win, label), m.started, now)) } }
  return stored(dir, m, io, repo, f)
}

// K698: node kit.mjs claims <file> [--repo <game repo>] [--before <old file>]: the claim rules of finish on one file as it is on disk; with --before only its new or changed lines
const EACH = 'each claim line carries: search: <words>; <other words> | nearest: <kit part or none> | why: <reason of six words or more>'
export function claimsCmd(args, io, fallback = 'C:/projects/game-kit/kit.mjs') {
  const file = args[0], f = file && !file.startsWith('--') ? parse(args.slice(1)) : null
  if (!f || Object.keys(f).some((k) => !['repo', 'before'].includes(k))) { io.err('usage: claims <file> [--repo <game repo>] [--before <old file>]'); return 2 }
  try {
    let t
    try { t = fs.readFileSync(path.resolve(file), 'utf8') } catch { io.err('cannot read ' + file); return 2 }
    const isRepo = (d) => { try { return git(d, ['rev-parse', '--show-toplevel']) } catch { return '' } }
    const repo = path.resolve((f.repo && isRepo(path.resolve(f.repo))) || isRepo(path.dirname(path.resolve(file))) || path.dirname(path.resolve(file)))
    const rel = path.relative(repo, path.resolve(file)).replace(/\\/g, '/')
    let lines = docLines(t).map((l) => ({ file: rel, ...l }))
    if (f.before) {
      let old = null
      try { old = fs.readFileSync(path.resolve(f.before), 'utf8') } catch { /* a new file: every line is new */ }
      if (old !== null) {
        const seen = new Map()
        for (const l of old.split(/\r?\n/)) seen.set(l.trim(), (seen.get(l.trim()) ?? 0) + 1)
        lines = lines.filter((l) => { const c = seen.get(l.text.trim()) ?? 0; if (c) seen.set(l.text.trim(), c - 1); return !c })
      }
    }
    const k = [path.join(repo, 'kit', 'kit.mjs'), fallback].find((p) => p && fs.existsSync(p))
    const bad = claims(lines, k && kitSearch(repo, k), planDirs(repo))
    if (bad.length) { io.out(bad.join('\n') + '\n' + EACH); return 1 }
    io.out('claims ok: ' + rel)
    return 0
  } catch (e) { io.err('claims: ' + String(e?.message ?? e).split('\n')[0]); return 2 }
}
const cmds = { worktree, finish, teardown, claims: claimsCmd }
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) process.exitCode = cmds[process.argv[2]]?.(process.argv.slice(3), { out: (l) => console.log(l), err: (l) => console.error(l) }) ?? 2
