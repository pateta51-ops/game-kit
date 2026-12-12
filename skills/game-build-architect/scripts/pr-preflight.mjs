#!/usr/bin/env node
// Deterministic pre-review PR gate: verifies mechanical checks, unauthorized check-tampering,
// inventory-baseline ratchet, skipped tests, PR body hygiene, and blind judge flip accountability
// so game-reviewer spends 100% of tokens on semantic bugs.
// Since kit row K914 it also re-runs the batch's orders at the PR head (a PASS line pasted into the body is not proof of them),
// fails a PR that edits its own adoption test, compares the check settings with main, and audits main for direct commits.
// Usage:
//   node pr-preflight.mjs --repo <dir> --body <pr-body.md> [--base origin/main] [--touches "a,b"]
//   node pr-preflight.mjs --judge-prior <prior.txt> --judge-current <curr.txt>
//   node pr-preflight.mjs --check-main [--repo <dir>] [--ref origin/main]   at every resume and before every tag; exit 1 stops work
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

// Standing Collateral Classes (codified from SETI 1.44, 1.50, 1.53, 1.54, 1.62):
// Files allowed as collateral without a plan-version bump when disclosed in the PR body and verified by the reviewer.
const STANDING_COLLATERAL = [
  { name: 'post-build-notes', re: /^docs\/post-build\/notes\/[^/]+\.md$/ },
  { name: 'card-readings', re: /^docs\/cards\/readings\/[^/]+\.md$/ },
  { name: 'batch-questions', re: /^docs\/questions\/[^/]+\.md$/ },
  { name: 'additive-schema-vocab', re: /^(?:scripts\/content\/schema\.ts|content\/restriction-words\.json|scripts\/testing\/inventory-(?:baseline\.json|report\.md)|scripts\/traceability-pending\/[^/]+\.json)$/ },
  { name: 'earlier-card-or-isolation-test', re: /^tests\/(?:cards|engine)\/.+\.(?:test|cases)\.ts$/ },
]

// Protected check/gate infrastructure files: edits require explicit listing in Touches or a Planner-Waiver line.
const PROTECTED_CHECK_RE = /^(?:scripts\/testing\/(?:cards-check|inventory)\.[cm]?[jt]s|scripts\/check-runner\.config\.json|ci\.config\.json|\.github\/workflows\/.+)$/

// Check settings whose content comes from main (K914): the owner map and the test, lint and TypeScript settings.
// An edit needs the same explicit Touches listing or committed waiver as the files above.
const CHECK_CONFIG_RE = /^(?:owners\.json|repo-gate\.config\.json|size\.config\.json|(?:vitest|playwright|eslint)\.config\.[cm]?[jt]s|vitest\.workspace\.[cm]?[jt]s|\.eslintrc(?:\.[a-z]+)?|tsconfig(?:\.[\w-]+)?\.json)$/
const isProtectedCheck = (f) => PROTECTED_CHECK_RE.test(f) || CHECK_CONFIG_RE.test(f)
// JSON check settings compared with main entry by entry: a step or setting lost on the branch needs a committed waiver,
// whatever Touches says (a Touches line that names the file, or a folder above it, does not order a check to be dropped).
const LOSS_CHECKED_JSON = ['scripts/check-runner.config.json', 'ci.config.json']

// Paths whose modification requires the Full Gate before merging (code paths only; excludes scripts/ bookkeeping like traceability-pending/ and inventory-report.md).
const FULL_GATE_RE = /^(?:src\/engine\/|kit\/|content\/|e2e\/|scripts\/(?:content|sim|cards|art)\/|scripts\/testing\/[^/]+\.[cm]?[jt]s$)/
const DIRECT_MAIN_CODE_RE = /^(?:src\/|content\/|e2e\/|kit\/)/
const isWatchedOnMain = (f) => DIRECT_MAIN_CODE_RE.test(f) || f === 'package.json' || isProtectedCheck(f)
// Plans, waivers and the adoption tests the architect commits before dispatch (tests/<file>.test.ts.pending)
// go straight to main by design: such a commit is listed (for the batch report), never flagged.
const DIRECT_MAIN_BY_DESIGN_RE = /^(?:docs\/waivers\.json|docs\/BUILD_PLAN[^/]*\.md|docs\/plan\/.+|tests\/.+\.test\.tsx?\.pending)$/

const stripBom = (s) => (s || '').replace(/^\uFEFF/, '')

function git(repo, args) {
  const r = spawnSync('git', ['-C', repo, ...args], { encoding: 'utf8', windowsHide: true })
  if (r.error) throw r
  return r
}

export function classifyPath(filePath, touchesList = []) {
  const p = filePath.replace(/\\/g, '/')
  for (const t of touchesList) {
    const clean = t.trim().replace(/\\/g, '/').replace(/\/+$/, '')
    if (!clean) continue
    if (p === clean || p.startsWith(clean + '/') || (clean.endsWith('*') && p.startsWith(clean.slice(0, -1)))) {
      return { kind: 'in-touches', rule: clean }
    }
  }
  for (const c of STANDING_COLLATERAL) {
    if (c.re.test(p)) return { kind: 'standing-collateral', rule: c.name }
  }
  return { kind: 'outside-scope', rule: null }
}

export function parseJudgeRows(text) {
  const rows = new Map()
  for (const raw of stripBom(text).split(/\r?\n/)) {
    const line = raw.trim()
    if (!line.includes('|')) continue
    const parts = line.split('|').map((s) => s.trim())
    if (parts.length < 3) continue
    const verdict = parts[1].toLowerCase()
    if (!['ok', 'wrong', 'ambiguous', 'render-gap'].includes(verdict)) continue
    const clause = parts[0].replace(/^reading:\s*/i, '').trim()
    rows.set(clause, { clause, verdict, reason: parts[2] || '', hash: parts[3] || '' })
  }
  return rows
}

// 1. Every reading verdict line should name the ruling it relied on (AR-### or "printed only" / source ref).
// 2. A same-hash flip from wrong/ambiguous/render-gap -> ok must cite a settled AR/sibling/face AND state who re-judged it.
export function validateJudgeFlips(priorText, currentText) {
  const before = parseJudgeRows(priorText)
  const after = parseJudgeRows(currentText)
  const violations = []
  const cited = []
  const justificationRe = /\bAR-\d{2,4}\b|sibling|#[0-9]+\b|face|S\d{3}\s+p\.\d+|FAQ/i
  const relianceRe = /\bAR-\d{2,4}\b|printed[- ]only|printed\b|sibling|#[0-9]+\b|face|S\d{3}\s+p\.\d+|FAQ/i
  const rejudgeHeader = /(?:^|\n)\s*(?:Re-judged by|Judge)\s*:\s*\S+/i.test(stripBom(currentText))
  const rejudgeInlineRe = /\bre-?judged\s+by\s+\S+|\bjudge\s*:\s*\S+/i

  for (const [clause, row] of after.entries()) {
    if (!relianceRe.test(row.reason)) {
      violations.push(`Verdict line for ${clause} does not name the ruling it relied on (cite AR-### or "printed only").`)
    }
  }

  for (const [clause, prev] of before.entries()) {
    if (prev.verdict === 'ok') continue
    const next = after.get(clause)
    if (!next || next.verdict !== 'ok') continue
    const sameHash = !prev.hash || !next.hash || prev.hash === next.hash
    if (!sameHash) continue
    const hasReason = justificationRe.test(next.reason)
    const hasWho = rejudgeHeader || rejudgeInlineRe.test(next.reason)
    if (hasReason && hasWho) {
      cited.push(`${clause} (${prev.verdict}->ok, cited + attributed)`)
    } else {
      const missing = []
      if (!hasReason) missing.push('a cited AR-###, sibling clause, or face confirmation')
      if (!hasWho) missing.push('who re-judged it ("re-judged by <id>" or "Re-judged by: <id>")')
      violations.push(
        `Same-hash judge flip on ${clause} (${prev.verdict}->ok, hash=${next.hash || 'none'}) lacks ${missing.join(' and ')}.`,
      )
    }
  }
  return { ok: violations.length === 0, violations, cited }
}

// The steps of one package.json script: split on && only, so `a || true` and `a; true` read as a changed step.
const scriptSteps = (cmd) => String(cmd ?? '').split('&&').map((x) => x.trim().replace(/\s+/g, ' ')).filter(Boolean)

// What the branch's package.json scripts lost against main's: a removed script, or a step that is gone or changed. Added scripts and steps are fine.
export function scriptLoss(base, head) {
  const out = []
  for (const [name, cmd] of Object.entries(base && typeof base === 'object' ? base : {})) {
    if (!head || typeof head !== 'object' || !(name in head)) { out.push(`"${name}" was removed`); continue }
    const have = new Set(scriptSteps(head[name]))
    const gone = scriptSteps(cmd).filter((x) => !have.has(x))
    if (gone.length) out.push(`"${name}" lost ${gone.map((x) => `"${x}"`).join(', ')}`)
  }
  return out
}

// What a JSON settings file lost against main's copy: a removed key, a removed list entry, or a changed text or yes/no value.
// Added keys and entries are fine; a changed number is left to the timeout rule below.
export function jsonLoss(base, head, at = '') {
  const out = []
  const flat = (a) => a.flatMap((x) => (Array.isArray(x) ? flat(x) : [x]))
  const isObj = (x) => x !== null && typeof x === 'object'
  if (Array.isArray(base)) {
    if (!Array.isArray(head)) return [`${at || '(the file)'} is no longer a list`]
    const items = flat(head)
    const prims = new Set(items.filter((x) => !isObj(x)).map((x) => JSON.stringify(x)))
    const objs = items.filter(isObj)
    for (const x of flat(base)) {
      if (!isObj(x)) { if (!prims.has(JSON.stringify(x))) out.push(`${at} lost ${JSON.stringify(x)}`); continue }
      const key = ['id', 'name', 'script', 'step'].find((k) => k in x)
      const twin = objs.find((h) => (key ? h[key] === x[key] : JSON.stringify(h) === JSON.stringify(x)))
      const label = `${at}[${key ? x[key] : JSON.stringify(x).slice(0, 40)}]`
      if (!twin) out.push(`${label} was removed`)
      else out.push(...jsonLoss(x, twin, label))
    }
    return out
  }
  if (isObj(base)) {
    if (!isObj(head) || Array.isArray(head)) return [`${at || '(the file)'} is no longer an object`]
    for (const [k, v] of Object.entries(base)) {
      const p = at ? `${at}.${k}` : k
      if (!(k in head)) out.push(`${p} was removed`)
      else out.push(...jsonLoss(v, head[k], p))
    }
    return out
  }
  if (base !== head && !(typeof base === 'number' && typeof head === 'number')) out.push(`${at} changed from ${JSON.stringify(base)} to ${JSON.stringify(head)}`)
  return out
}

// The merged pull requests whose merge commit is <sha>, asked of GitHub (gh api, REST): [] when there is none, null when
// GitHub could not be asked. One call lists the 100 pull requests closed last; a commit not among them is asked for alone.
export function githubPrLookup(repo) {
  const gh = (args) => spawnSync('gh', args, { cwd: path.resolve(repo), encoding: 'utf8', windowsHide: true, timeout: 60000 })
  let recent
  return (sha) => {
    if (recent === undefined) {
      const r = gh(['api', 'repos/{owner}/{repo}/pulls?state=closed&sort=updated&direction=desc&per_page=100', '--jq', '.[] | select(.merged_at != null) | "\\(.merge_commit_sha) \\(.number)"'])
      recent = r.status === 0 ? new Map(r.stdout.split(/\r?\n/).filter(Boolean).map((l) => { const [m, n] = l.split(' '); return [m, Number(n)] })) : null
    }
    if (recent?.has(sha)) return [recent.get(sha)]
    const r = gh(['api', `repos/{owner}/{repo}/commits/${sha}/pulls`, '--jq', `.[] | select(.merged_at != null and .merge_commit_sha == "${sha}") | .number`])
    if (r.status !== 0) return null
    return r.stdout.split(/\r?\n/).filter(Boolean).map(Number)
  }
}

// Audit main for commits that did not come through a pull request (a private repo has no free branch protection).
// Looks back to the last tag (the last 50 commits when there is none). Watched: src/, content/, e2e/, kit/, package.json,
// owners.json, the check settings and the workflows. A PR number typed in a subject proves nothing: GitHub is asked whether
// the commit is the merge commit of that merged pull request (prLookup, by default githubPrLookup).
//   flagged: direct commits on watched paths, and typed numbers GitHub does not confirm   -> work stops
//   unconfirmed: GitHub could not be asked                                                -> work stops until it can
//   listed: direct plan and waiver commits (by design)                                    -> go in the batch report
export function detectDirectMainCommits({ repo = '.', ref = 'HEAD', maxCommits, ignoreInitial = true, sinceTag = true, prLookup } = {}) {
  const root = path.resolve(repo)
  let since = ''
  if (sinceTag) {
    const t = git(root, ['describe', '--tags', '--abbrev=0', ref])
    if (t.status === 0) since = t.stdout.trim()
  }
  const logRes = git(root, ['log', '--first-parent', '-n', String(maxCommits ?? (since ? 2000 : 50)), '--format=%H\t%P\t%s', since ? `${since}..${ref}` : ref])
  if (logRes.status !== 0) return { ok: true, flagged: [], listed: [], unconfirmed: [], since, examined: 0 }
  const rows = logRes.stdout.split(/\r?\n/).filter(Boolean)
  const flagged = []
  const listed = []
  const unconfirmed = []
  let lookup = prLookup
  for (const line of rows) {
    const [sha, parentsRaw, ...subjParts] = line.split('\t')
    const parents = (parentsRaw || '').trim().split(/\s+/).filter(Boolean)
    const subject = subjParts.join('\t').trim()
    if (ignoreInitial && parents.length === 0) continue
    const isMerge = parents.length >= 2
    const filesRes = isMerge ? git(root, ['diff', '--name-only', `${sha}^1`, sha]) : git(root, ['diff-tree', '--no-commit-id', '--name-only', '-r', sha])
    if (filesRes.status !== 0) continue
    const files = filesRes.stdout.split(/\r?\n/).map((f) => f.replace(/\\/g, '/').trim()).filter(Boolean)
    const typedMatch = /\(#(\d+)\)\s*(?:\[skip ci\]\s*)?$/i.exec(subject) || /^Merge pull request #(\d+)\b/i.exec(subject)
    const typed = typedMatch ? Number(typedMatch[1]) : 0
    const watched = files.filter(isWatchedOnMain)
    const row = { sha: sha.slice(0, 7), subject }
    if (!watched.length) {
      const byDesign = files.filter((f) => DIRECT_MAIN_BY_DESIGN_RE.test(f))
      if (byDesign.length && !isMerge && !typed) listed.push({ ...row, files: byDesign })
      continue
    }
    if (!isMerge && !typed) { flagged.push({ ...row, files: watched, why: 'a direct commit: it names no pull request' }); continue }
    lookup ??= githubPrLookup(root)
    const prs = lookup(sha)
    if (prs === null) { unconfirmed.push({ ...row, files: watched, why: `GitHub could not be asked whether ${typed ? `#${typed}` : 'a pull request'} merged as this commit` }); continue }
    if (typed ? prs.includes(typed) : prs.length > 0) continue
    flagged.push({ ...row, files: watched, why: typed ? `its subject names #${typed}, and GitHub has no merged pull request #${typed} with this merge commit` : 'a merge commit that GitHub has no merged pull request for' })
  }
  return { ok: flagged.length === 0 && unconfirmed.length === 0, flagged, listed, unconfirmed, since, examined: rows.length }
}

// kit.rules as main has it (package.json on the merge base; a branch cannot lower it), 1 when it is not set.
function kitRules(root, ref) {
  const r = git(root, ['show', `${ref}:package.json`])
  let text = r.status === 0 ? r.stdout : ''
  if (!text) { try { text = fs.readFileSync(path.join(root, 'package.json'), 'utf8') } catch { return 1 } }
  try { const n = Number(JSON.parse(stripBom(text))?.kit?.rules); return Number.isFinite(n) && n > 0 ? n : 1 } catch { return 1 }
}

// Re-run the batch's orders at the PR head with the game's own kit copy: `node kit/kit.mjs finish --orders-only` checks
// Must use (in the batch's own files), Built new, Kit gap, waivers, the batch branch, adoption rows and kit claims, and runs
// no test. state: 'pass' | 'fail' (out holds the kit's lines) | 'old-kit' (this kit copy is from before the re-run existed).
export function rerunOrders(root, bodyFile, head) {
  const kit = path.join(root, 'kit', 'kit.mjs')
  let known = false
  try { known = fs.existsSync(kit) && /orders-only/.test(fs.readFileSync(path.join(root, 'kit', 'agent.mjs'), 'utf8')) } catch { /* no kit/agent.mjs in this kit copy */ }
  if (!known) return { state: 'old-kit', out: '' }
  const r = spawnSync(process.execPath, [kit, 'finish', '--repo', root, '--body', path.resolve(bodyFile), '--orders-only'], {
    cwd: root, encoding: 'utf8', windowsHide: true, timeout: 300000, env: { ...process.env, KIT_NO_MISS_LOG: '1' },
  })
  const out = `${r.stdout || ''}\n${r.stderr || ''}`.trim()
  const m = /^orders passed ([0-9a-f]{7,40})\b/m.exec(out)
  if (r.status === 0 && m && (head.startsWith(m[1]) || m[1].startsWith(head))) return { state: 'pass', out }
  return { state: 'fail', out: out || (r.error ? String(r.error.message) : `exit ${r.status}`) }
}

function flattenBaselineEntries(jsonStr) {
  const obj = JSON.parse(stripBom(jsonStr))
  const out = new Set()
  if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) {
      if (Array.isArray(v)) {
        for (const item of v) out.add(`${k}::${String(item)}`)
      }
    }
  }
  return out
}

function hasCommittedPlannerWaiver(root, baseRef, waiverId) {
  if (!waiverId) return false
  const cleanId = waiverId.replace(/^[`"']+|[`"']+$/g, '').trim()
  if (!cleanId) return false
  // 1. Check docs/waivers.json on baseRef (committed on main, never the worker branch)
  const wj = git(root, ['show', `${baseRef}:docs/waivers.json`])
  if (wj.status === 0 && wj.stdout.trim()) {
    try {
      const parsed = JSON.parse(stripBom(wj.stdout))
      const entries = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.waivers) ? parsed.waivers : [])
      for (const e of entries) {
        if (!e || typeof e !== 'object') continue
        const eid = String(e.id ?? e.version ?? '').trim()
        if (eid && eid.toLowerCase() === cleanId.toLowerCase()) return true
      }
    } catch { /* invalid JSON handled by not matching */ }
  }
  // 2. Check committed plan files on baseRef for an explicit `Planner-Waiver: <id>` line
  const ls = git(root, ['ls-tree', '-r', '--name-only', baseRef, 'docs/'])
  if (ls.status === 0) {
    const escaped = cleanId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const re = new RegExp(`(?:^|\\n)\\s*(?:[-*]\\s*)?(?:\\*\\*)?Planner-Waiver\\**:?\\s*\`?${escaped}\`?(?=[\\s|,)]|$)`, 'i')
    for (const file of ls.stdout.split(/\r?\n/).filter((f) => /^docs\/(?:BUILD_PLAN[^/]*\.md|plan\/.+\.md)$/.test(f))) {
      const show = git(root, ['show', `${baseRef}:${file}`])
      if (show.status === 0 && re.test(stripBom(show.stdout))) return true
    }
  }
  return false
}

export function runPreflight({ repo = '.', bodyFile, base = 'origin/main', touches = [], skipKitCheck = false, maxBodyBytes = 8192 }) {
  const root = path.resolve(repo)
  const problems = []
  const notes = []

  const headRes = git(root, ['rev-parse', 'HEAD'])
  if (headRes.status !== 0) throw new Error('not a git repo: ' + root)
  const head = headRes.stdout.trim()
  const shortHead = head.slice(0, 7)

  const rawBody = bodyFile && fs.existsSync(bodyFile) ? fs.readFileSync(bodyFile, 'utf8') : ''
  const body = stripBom(rawBody)
  if (!body.trim()) problems.push('PR body is missing or empty.')

  const bodyBytes = Buffer.byteLength(body, 'utf8')
  if (bodyBytes > maxBodyBytes) {
    notes.push(`PR body is ${(bodyBytes / 1024).toFixed(1)} KB (recommended <= ${(maxBodyBytes / 1024).toFixed(1)} KB): move verbose logs/tables to committed files.`)
  }
  const baseRef = git(root, ['rev-parse', '-q', '--verify', base]).status === 0 ? base : 'HEAD~1'
  // Where the branch left main: what the branch itself changed is measured from here
  const mbRes = git(root, ['merge-base', baseRef, 'HEAD'])
  const mb = mbRes.status === 0 && mbRes.stdout.trim() ? mbRes.stdout.trim() : baseRef
  const waiverMatch = /(?:^|\n)\s*(?:\*\*)?Planner-Waiver\**:?\s*([^\s|,\n]+)/i.exec(body)
  const claimedWaiver = waiverMatch ? waiverMatch[1].replace(/^[`"']+|[`"']+$/g, '').trim() : ''
  const hasPlannerWaiver = claimedWaiver ? hasCommittedPlannerWaiver(root, baseRef, claimedWaiver) : false
  if (claimedWaiver && !hasPlannerWaiver) {
    problems.push(`Self-declared Planner-Waiver "${claimedWaiver}" in PR body is not backed by a committed waiver on ${baseRef} (docs/waivers.json or committed plan). Only the Planner/Architect on main may grant waivers.`)
  }

  // 1. PASS <sha> must match HEAD (game with kit/)
  const hasKit = fs.existsSync(path.join(root, 'kit', 'kit.lock.json'))
  if (hasKit && !skipKitCheck) {
    const passMatches = [...body.matchAll(/\bPASS\s+([0-9a-f]{7,40})\b/g)].map((m) => m[1])
    if (!passMatches.length) {
      problems.push(`PR body lacks a "PASS ${shortHead}" line from finish (check passed alone does not substitute).`)
    } else if (!passMatches.some((sha) => head.startsWith(sha))) {
      problems.push(`PR body PASS sha (${passMatches.join(', ')}) does not match current HEAD (${shortHead}). Re-run finish on HEAD.`)
    }
    // 1b. K914 (3.4): the orders are re-run here, at the PR head. A PASS line can be pasted; the re-run cannot.
    if (body.trim()) {
      const rules = kitRules(root, mb)
      const o = rerunOrders(root, bodyFile, head)
      if (o.state === 'pass') notes.push(`Orders re-run passed at ${shortHead} (Must use, Built new, Kit gap, waivers, batch branch).`)
      else if (o.state === 'fail') problems.push(`Orders re-run failed at ${shortHead} (node kit/kit.mjs finish --orders-only; a PASS line in the PR body is not proof of the orders): ${o.out.split(/\r?\n/).filter(Boolean).slice(0, 8).join(' | ')}`)
      else if (rules >= 3) problems.push(`This game's kit copy cannot re-run the orders (kit/agent.mjs has no finish --orders-only) and kit.rules is ${rules}: pull the kit tag that has it. At rules 3 a PASS line in the PR body is not accepted as proof of the orders.`)
      else notes.push('This kit copy cannot re-run the orders (no finish --orders-only): the PASS line is taken on trust. Pull a kit tag that has it.')
    }
  }

  // 2. Changed files vs base
  const diffRes = git(root, ['diff', '--name-status', `${baseRef}...HEAD`])
  const changed = []
  const addedSrc = []
  if (diffRes.status === 0) {
    for (const line of diffRes.stdout.split(/\r?\n/).filter(Boolean)) {
      const [status, p1, p2] = line.split('\t')
      const f = (p2 || p1 || '').replace(/\\/g, '/')
      changed.push({ status, file: f })
      if (status.startsWith('A') && /^src\/.+\.(?:ts|tsx|js|jsx|mjs)$/.test(f) && !/\.d\.ts$/.test(f)) {
        addedSrc.push(f)
      }
    }
  }

  const fullGateRequired = changed.some((c) => FULL_GATE_RE.test(c.file))
  if (fullGateRequired) notes.push('Full gate required before merge (diff touches engine, kit, content, or scripts).')

  // 3. kit/ purity check
  const kitFiles = changed.filter((c) => c.file.startsWith('kit/'))
  const hasLockChange = kitFiles.some((c) => c.file === 'kit/kit.lock.json')
  if (kitFiles.length && !hasLockChange) {
    problems.push(`kit/ modified without kit/kit.lock.json (${kitFiles.map((x) => x.file).slice(0, 3).join(', ')}). Never edit locked kit/ by hand.`)
  }

  // 4. Built new coverage for newly added src/ files
  if (addedSrc.length) {
    const builtNewSection = /(?:^|\n)(?:#+\s*|\*\*)Built new\**:?[\s\S]*?(?=\n#+\s|\n\*\*[A-Z]|$)/i.exec(body)?.[0] || ''
    for (const f of addedSrc) {
      if (!builtNewSection.includes(f) && !builtNewSection.includes(path.dirname(f))) {
        problems.push(`New source file ${f} is missing a "## Built new" line with search:/nearest:/why:.`)
      }
    }
  }

  // 4b. K914 (3.3): an adoption test is written before dispatch, by someone other than the worker, and committed on main
  // (as <file>.pending until its batch runs). The batch renames it and changes nothing; no Touches line or waiver unlocks an edit.
  const adoptionRenames = new Set()
  const blobAt = (ref, f) => { const r = git(root, ['rev-parse', '-q', '--verify', `${ref}:${f}`]); return r.status === 0 ? r.stdout.trim() : '' }
  const isAdoptionAt = (ref, f) => { const r = git(root, ['show', `${ref}:${f}`]); return r.status === 0 && /\bverifyAdoption\s*\(/.test(r.stdout) }
  const testDiff = git(root, ['diff', '--name-status', '--no-renames', mb, 'HEAD', '--', 'tests'])
  for (const line of testDiff.status === 0 ? testDiff.stdout.split(/\r?\n/).filter(Boolean) : []) {
    const [status, raw] = line.split('\t')
    const f = (raw || '').replace(/\\/g, '/')
    const pending = f.endsWith('.pending')
    const live = pending ? f.slice(0, -'.pending'.length) : f
    if (!/^tests\/.+\.test\.tsx?$/.test(live)) continue
    const fix = 'a batch never edits its own adoption test; the architect changes it on main and the branch takes main in'
    if (pending) {
      if (!isAdoptionAt(mb, f)) continue
      if (status === 'M') problems.push(`Adoption test edited on the branch: ${f} (${fix}).`)
      else if (status === 'D' && !blobAt('HEAD', live)) problems.push(`Adoption test removed on the branch: ${f} (rename it to ${live} without a change).`)
    } else if (status === 'A') {
      const want = isAdoptionAt(mb, f + '.pending') ? blobAt(mb, f + '.pending') : ''
      if (want && blobAt('HEAD', f) !== want) problems.push(`Adoption test ${f} differs from the copy committed on main (${f}.pending): ${fix}.`)
      else if (want) { adoptionRenames.add(f); adoptionRenames.add(f + '.pending') }
      else if (isAdoptionAt('HEAD', f)) notes.push(`New adoption test written on the branch (${f}): it proves no Adoption row of the plan; only a test committed on main as <file>.pending does.`)
    } else if (isAdoptionAt(mb, f)) {
      problems.push(status === 'D' ? `Adoption test removed on the branch: ${f} (${fix}).` : `Adoption test edited on the branch: ${f} (${fix}).`)
    }
  }

  // 5. Touches vs Standing Collateral classification + Unauthorized Check-Tampering gate
  const collateral = []
  const outside = []
  const inTouches = (f) => classifyPath(f, touches).kind === 'in-touches'
  for (const { file } of changed) {
    if (isProtectedCheck(file) && !inTouches(file) && !hasPlannerWaiver) {
      problems.push(`Unauthorized check/gate edit: ${file} requires explicit listing in batch Touches or a "Planner-Waiver: <ver>" line in the PR body.`)
    }
    if (adoptionRenames.has(file)) continue
    if (touches.length) {
      const cls = classifyPath(file, touches)
      if (cls.kind === 'standing-collateral') collateral.push(`${file} (${cls.rule})`)
      else if (cls.kind === 'outside-scope') outside.push(file)
    }
  }
  if (collateral.length) notes.push(`Standing collateral edits (verify PR disclosure): ${collateral.join(', ')}`)
  if (outside.length) problems.push(`Files modified outside Touches and outside Standing Collateral Classes: ${outside.join(', ')}`)

  // 5b. K914 (Part 4): check settings come from main. A script, a step or a setting lost on the branch needs a waiver
  // committed on main, whatever Touches says; additions pass.
  if (!hasPlannerWaiver) {
    const showAt = (ref, f) => { const r = git(root, ['show', `${ref}:${f}`]); return r.status === 0 ? r.stdout : null }
    const parse = (text) => { try { return JSON.parse(stripBom(text)) } catch { return undefined } }
    const rule = 'check settings come from main: a planned change needs a waiver committed on main and a "Planner-Waiver: <id>" line in the PR body'
    for (const f of ['package.json', ...LOSS_CHECKED_JSON]) {
      if (!changed.some((c) => c.file === f)) continue
      const was = showAt(mb, f)
      const wasJson = was === null ? undefined : parse(was)
      if (wasJson === undefined) continue
      const now = showAt('HEAD', f)
      const nowJson = now === null ? undefined : parse(now)
      if (nowJson === undefined) { problems.push(`${f} was removed or is no longer valid JSON (${rule}).`); continue }
      const lost = f === 'package.json' ? scriptLoss(wasJson.scripts, nowJson.scripts) : jsonLoss(wasJson, nowJson)
      if (!lost.length) continue
      problems.push(`${f === 'package.json' ? 'package.json scripts' : f} lost against main: ${lost.slice(0, 6).join('; ')}${lost.length > 6 ? `; and ${lost.length - 6} more` : ''} (${rule}).`)
    }
  }

  // 6. Shrink-only ratchet on scripts/testing/inventory-baseline.json (additions require Planner-Waiver)
  const baselineFile = changed.find((c) => c.file === 'scripts/testing/inventory-baseline.json')
  if (baselineFile && !hasPlannerWaiver) {
    const oldRes = git(root, ['show', `${baseRef}:scripts/testing/inventory-baseline.json`])
    const newPath = path.join(root, 'scripts/testing/inventory-baseline.json')
    if (oldRes.status === 0 && fs.existsSync(newPath)) {
      try {
        const oldSet = flattenBaselineEntries(oldRes.stdout)
        const newSet = flattenBaselineEntries(fs.readFileSync(newPath, 'utf8'))
        const added = [...newSet].filter((x) => !oldSet.has(x))
        if (added.length) {
          problems.push(`inventory-baseline.json grew by ${added.length} excused entry/entries (${added.slice(0, 3).join(', ')}); baseline is shrink-only without a "Planner-Waiver: <ver>" line.`)
        }
      } catch {
        problems.push('scripts/testing/inventory-baseline.json could not be parsed as valid JSON.')
      }
    }
  }

  // 7. Diff-level tampering scan: newly added test skips, kit.builtNew.ignore edits, or unauthorized timeout bumps
  const patchRes = git(root, ['diff', '-U0', `${baseRef}...HEAD`, '--', 'tests', 'package.json', 'scripts/check-runner.config.json'])
  if (patchRes.status === 0 && patchRes.stdout) {
    let curFile = ''
    for (const line of patchRes.stdout.split(/\r?\n/)) {
      if (line.startsWith('+++ b/')) { curFile = line.slice(6).replace(/\\/g, '/'); continue }
      if (!line.startsWith('+') || line.startsWith('+++')) continue
      const added = line.slice(1)
      if (/^tests\//.test(curFile) && /\b(?:it|test|describe)\.(?:skip|todo|fails)\s*\(/.test(added)) {
        problems.push(`Skipped or expected-failing test added in ${curFile}: ${added.trim().slice(0, 90)}`)
      }
      if (curFile === 'package.json' && /"builtNew"\s*:|"ignore"\s*:/.test(added) && !inTouches('package.json') && !hasPlannerWaiver) {
        problems.push('package.json kit.builtNew.ignore edited without Touches authorization or Planner-Waiver.')
      }
      if (/^(?:tests\/|scripts\/check-runner\.config\.json$)/.test(curFile) && (/\},\s*[1-9]\d{4,}\s*\)/.test(added) || /"timeoutMinutes"\s*:/.test(added))) {
        if (!inTouches(curFile) && !hasPlannerWaiver) {
          problems.push(`Timeout raised in ${curFile} without Touches authorization or Planner-Waiver: ${added.trim().slice(0, 90)}`)
        }
      }
    }
  }

  // 8. Empty Kit gap heading check
  if (/(?:^|\n)#+\s*Kit gap\b[^\n]*\n\s*(?=#+\s|$)/i.test(body)) {
    problems.push('PR body contains an empty "Kit gap" heading (remove it when there is no kit gap).')
  }

  return { ok: problems.length === 0, head: shortHead, changedCount: changed.length, fullGateRequired, problems, notes }
}

function main() {
  const args = process.argv.slice(2)
  const flag = (n, def = '') => { const i = args.indexOf(n); return i >= 0 ? (args[i + 1] ?? def) : def }

  const judgePrior = flag('--judge-prior')
  const judgeCurr = flag('--judge-current')
  if (judgePrior && judgeCurr) {
    const res = validateJudgeFlips(fs.readFileSync(judgePrior, 'utf8'), fs.readFileSync(judgeCurr, 'utf8'))
    for (const c of res.cited) console.log('CITED FLIP: ' + c)
    for (const v of res.violations) console.log('VIOLATION: ' + v)
    console.log(`JUDGE FLIP CHECK ${res.ok ? 'PASS' : 'FAIL'} (${res.violations.length} violation(s))`)
    process.exit(res.ok ? 0 : 1)
  }

  if (args.includes('--check-main')) {
    const res = detectDirectMainCommits({ repo: flag('--repo', '.'), ref: flag('--ref', 'origin/main') })
    const where = res.since ? `since ${res.since}` : `in the last ${res.examined} commit(s)`
    for (const f of res.flagged) console.log(`DIRECT COMMIT ON MAIN: ${f.sha} "${f.subject}" (${f.files.slice(0, 4).join(', ')}): ${f.why}`)
    for (const u of res.unconfirmed) console.log(`NOT CONFIRMED: ${u.sha} "${u.subject}" (${u.files.slice(0, 4).join(', ')}): ${u.why}`)
    for (const l of res.listed) console.log(`BY DESIGN, list it in the batch report: ${l.sha} "${l.subject}" (${l.files.slice(0, 4).join(', ')})`)
    console.log(`MAIN AUDIT ${res.ok ? 'PASS' : 'FAIL'} (${where}: ${res.flagged.length} direct commit(s) on code or check settings, ${res.unconfirmed.length} not confirmed, ${res.listed.length} plan, waiver or adoption-test commit(s))`)
    process.exit(res.ok ? 0 : 1)
  }

  const repo = flag('--repo', '.')
  const bodyFile = flag('--body', '')
  const base = flag('--base', 'origin/main')
  const touchesRaw = flag('--touches', '')
  const touches = touchesRaw ? touchesRaw.split(',').map((s) => s.trim()).filter(Boolean) : []
  const res = runPreflight({ repo, bodyFile, base, touches })
  for (const n of res.notes) console.log('NOTE: ' + n)
  for (const p of res.problems) console.log('PROBLEM: ' + p)
  console.log(`PREFLIGHT ${res.ok ? 'PASS' : 'FAIL'} (${res.head}, ${res.changedCount} file(s), ${res.problems.length} problem(s))`)
  process.exit(res.ok ? 0 : 1)
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { main() } catch (e) { console.error('pr-preflight: ' + e.message); process.exit(1) }
}
