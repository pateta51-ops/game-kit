import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { addWorktree, removeWorktree, listWorktrees } from './worktree.mjs'
import { personaCommit } from './persona-commit.mjs'
import { sendMessage, replyMessage, inbox, statusSummary, answers } from './ipc.mjs'
import { runPreflight, validateJudgeFlips, detectDirectMainCommits } from './pr-preflight.mjs'
import { queryArbiter } from '../../game-rules-arbiter/scripts/arbiter-query.mjs'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'orch-test-'))
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }))

function runGit(cwd, args) {
  const r = spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8' })
  assert.equal(r.status, 0, `git ${args.join(' ')} failed: ${r.stderr}`)
  return r.stdout.trim()
}

function makeRepo(name) {
  const bare = path.join(tmp, `${name}-origin.git`)
  const repo = path.join(tmp, name)
  fs.mkdirSync(bare, { recursive: true })
  fs.mkdirSync(repo, { recursive: true })
  runGit(bare, ['init', '-q', '--bare'])
  runGit(repo, ['init', '-q', '-b', 'main'])
  runGit(repo, ['config', 'user.email', 'test@users.noreply.github.com'])
  runGit(repo, ['config', 'user.name', 'test'])
  fs.writeFileSync(path.join(repo, 'README.md'), 'init\n')
  runGit(repo, ['add', '.'])
  runGit(repo, ['commit', '-q', '-m', 'init'])
  runGit(repo, ['remote', 'add', 'origin', bare])
  runGit(repo, ['push', '-q', '-u', 'origin', 'main'])
  return { bare, repo }
}

test('worktree.mjs creates, links node_modules junction, lists, and cleanly tears down worktree without deleting main node_modules', () => {
  const { repo } = makeRepo('wt')
  fs.mkdirSync(path.join(repo, 'node_modules', 'demo-pkg'), { recursive: true })
  fs.writeFileSync(path.join(repo, 'node_modules', 'demo-pkg', 'index.js'), 'ok\n')

  const added = addWorktree({ repo, id: 'B1', branch: 'batch/B1-demo' })
  assert.equal(added.linkedNodeModules, true)
  assert.ok(fs.existsSync(path.join(added.wtPath, 'node_modules', 'demo-pkg', 'index.js')))
  assert.equal(listWorktrees(repo).length, 2)

  const removed = removeWorktree({ repo, target: 'B1', deleteBranch: true })
  assert.equal(removed.deletedBranch, true)
  assert.ok(!fs.existsSync(added.wtPath))
  assert.ok(fs.existsSync(path.join(repo, 'node_modules', 'demo-pkg', 'index.js')), 'main node_modules intact!')
  assert.equal(listWorktrees(repo).length, 1)
})

test('persona-commit.mjs enforces strict path ownership, blocks cross-persona unpushed commits, and pushes cleanly', () => {
  const { repo } = makeRepo('pc')
  fs.mkdirSync(path.join(repo, 'docs', 'rules-arbiter'), { recursive: true })
  fs.mkdirSync(path.join(repo, 'src'), { recursive: true })
  fs.writeFileSync(path.join(repo, 'docs', 'rules-arbiter', 'rulings-log.md'), 'AR-001\n')
  fs.writeFileSync(path.join(repo, 'src', 'bad.ts'), 'export {}\n')

  // Arbiter cannot commit src/
  assert.throws(() => personaCommit({ repo, role: 'arbiter', message: 'bad', files: ['src/bad.ts'], push: true }), /does not own path/)

  // Arbiter commits owned path cleanly (non-state doc -> no [skip ci])
  const ok = personaCommit({ repo, role: 'arbiter', message: 'arbiter: AR-001', files: ['docs/rules-arbiter/rulings-log.md'], push: true })
  assert.equal(ok.committed, true)
  assert.equal(ok.pushed, true)
  assert.ok(!ok.message.includes('[skip ci]'))

  // Architect state-only commit automatically appends [skip ci]
  fs.writeFileSync(path.join(repo, 'docs', 'SESSION_HANDOFF.md'), 'state update\n')
  const stateCommit = personaCommit({ repo, role: 'architect', message: 'handoff: after #10', files: ['docs/SESSION_HANDOFF.md'], push: true })
  assert.equal(stateCommit.committed, true)
  assert.match(stateCommit.message, /\[skip ci\]$/)

  // The kit librarian commits its answer log and the queue, nothing else; a log-only commit skips CI
  fs.mkdirSync(path.join(repo, 'docs', 'kit-librarian'), { recursive: true })
  fs.writeFileSync(path.join(repo, 'docs', 'kit-librarian', 'answers.jsonl'), '{"id":"kl-1"}\n')
  fs.writeFileSync(path.join(repo, 'docs', 'BUILD_PLAN.md'), '# plan\n')
  assert.throws(() => personaCommit({ repo, role: 'kit-librarian', message: 'bad', files: ['docs/BUILD_PLAN.md'], push: true }), /does not own path/)
  assert.throws(() => personaCommit({ repo, role: 'kit-librarian', message: 'bad', files: ['src/bad.ts'], push: true }), /does not own path/)
  const logCommit = personaCommit({ repo, role: 'kit-librarian', message: 'kit librarian: 1 answer', files: ['docs/kit-librarian/answers.jsonl'], push: true })
  assert.equal(logCommit.committed, true)
  assert.equal(logCommit.pushed, true)
  assert.match(logCommit.message, /\[skip ci\]$/)

  // Unpushed foreign commit on local main blocks another persona from accidentally pushing it!
  fs.writeFileSync(path.join(repo, 'README.md'), 'foreign local commit\n')
  runGit(repo, ['add', 'README.md'])
  runGit(repo, ['commit', '-q', '-m', 'planner local unpushed'])
  fs.writeFileSync(path.join(repo, 'docs', 'rules-arbiter', 'rulings-log.md'), 'AR-002\n')
  assert.throws(
    () => personaCommit({ repo, role: 'arbiter', message: 'arbiter: AR-002', files: ['docs/rules-arbiter/rulings-log.md'], push: true }),
    /already has 1 unpushed commit/,
  )
})

test('ipc.mjs sends, queries inbox, replies, and updates status summary', () => {
  const { repo } = makeRepo('ipc')
  const m = sendMessage({ repo, from: 'architect', to: 'arbiter', subject: 'C31 AR question', body: 'Does capsule count?', refs: ['et-5'] })
  assert.equal(inbox({ repo, role: 'arbiter' }).length, 1)
  assert.equal(statusSummary(repo).byRole.arbiter, 1)

  replyMessage({ repo, id: m.id, from: 'arbiter', body: 'Yes, logged as AR-133.' })
  assert.equal(inbox({ repo, role: 'arbiter' }).length, 0)
  assert.equal(inbox({ repo, role: 'arbiter', includeAnswered: true })[0].status, 'answered')
  assert.equal(statusSummary(repo).totalOpen, 0)
})

test('pr-preflight.mjs validates PASS sha, kit purity, Built new, and Standing Collateral Classes', () => {
  const { repo } = makeRepo('pf')
  fs.mkdirSync(path.join(repo, 'kit'), { recursive: true })
  fs.writeFileSync(path.join(repo, 'kit', 'kit.lock.json'), '{"ref":"v0.361.0"}\n')
  runGit(repo, ['add', '.'])
  runGit(repo, ['commit', '-q', '-m', 'kit lock'])
  runGit(repo, ['push', '-q', 'origin', 'main'])

  runGit(repo, ['checkout', '-q', '-b', 'batch/C99-demo'])
  fs.mkdirSync(path.join(repo, 'content', 'effects', 'C99'), { recursive: true })
  fs.mkdirSync(path.join(repo, 'scripts', 'content'), { recursive: true })
  fs.mkdirSync(path.join(repo, 'tests', 'cards', 'C01'), { recursive: true })
  fs.writeFileSync(path.join(repo, 'content', 'effects', 'C99', 'cards.json'), '[]\n')
  fs.writeFileSync(path.join(repo, 'scripts', 'content', 'schema.ts'), 'export const x = 1\n')
  fs.writeFileSync(path.join(repo, 'tests', 'cards', 'C01', 'old.cases.ts'), 'export const y = 1\n')
  runGit(repo, ['add', '.'])
  runGit(repo, ['commit', '-q', '-m', 'batch changes'])
  const head = runGit(repo, ['rev-parse', '--short', 'HEAD'])

  const bodyPath = path.join(tmp, 'pr-body.md')
  fs.writeFileSync(bodyPath, `Checks:\nPASS ${head}\n`)

  // Standing collateral edits (schema.ts, C01/old.cases.ts) are accepted as notes, NOT out-of-scope errors!
  const good = runPreflight({ repo, bodyFile: bodyPath, touches: ['content/effects/C99/'] })
  assert.equal(good.ok, true, good.problems.join('\n'))
  assert.equal(good.fullGateRequired, true)
  assert.ok(good.notes.some((n) => /Standing collateral/.test(n)))

  // Stale SHA fails
  fs.writeFileSync(bodyPath, 'Checks:\nPASS 0000000\n')
  const badSha = runPreflight({ repo, bodyFile: bodyPath, touches: ['content/effects/C99/'] })
  assert.equal(badSha.ok, false)
  assert.match(badSha.problems[0], /does not match current HEAD/)

  // Out-of-scope src/ edit without Built new + outside Touches fails
  fs.mkdirSync(path.join(repo, 'src', 'engine'), { recursive: true })
  fs.writeFileSync(path.join(repo, 'src', 'engine', 'rogue.ts'), 'export const r = 1\n')
  runGit(repo, ['add', '.'])
  runGit(repo, ['commit', '-q', '-m', 'rogue'])
  const head2 = runGit(repo, ['rev-parse', '--short', 'HEAD'])
  fs.writeFileSync(bodyPath, `Checks:\nPASS ${head2}\n`)
  const badScope = runPreflight({ repo, bodyFile: bodyPath, touches: ['content/effects/C99/'] })
  assert.equal(badScope.ok, false)
  assert.ok(badScope.problems.some((p) => /Built new/.test(p)))
  assert.ok(badScope.problems.some((p) => /outside Touches/.test(p)))
})

test('pr-preflight.mjs blocks unauthorized check tampering, baseline growth, skipped tests, and uncited judge flips', () => {
  const { repo } = makeRepo('tamper')
  fs.mkdirSync(path.join(repo, 'scripts', 'testing'), { recursive: true })
  fs.mkdirSync(path.join(repo, 'tests', 'cards'), { recursive: true })
  fs.writeFileSync(path.join(repo, 'scripts', 'testing', 'cards-check.ts'), 'export const strict = true\n')
  fs.writeFileSync(path.join(repo, 'scripts', 'testing', 'inventory-baseline.json'), JSON.stringify({ components: ['a', 'b'] }) + '\n')
  fs.writeFileSync(path.join(repo, 'tests', 'cards', 'c1.test.ts'), 'it("ok", () => expect(1).toBe(1))\n')
  runGit(repo, ['add', '.'])
  runGit(repo, ['commit', '-q', '-m', 'seed checks'])
  runGit(repo, ['push', '-q', 'origin', 'main'])

  runGit(repo, ['checkout', '-q', '-b', 'batch/C50'])
  fs.writeFileSync(path.join(repo, 'scripts', 'testing', 'cards-check.ts'), 'export const strict = false\n')
  fs.writeFileSync(path.join(repo, 'scripts', 'testing', 'inventory-baseline.json'), JSON.stringify({ components: ['a', 'b', 'c'] }) + '\n')
  fs.writeFileSync(path.join(repo, 'tests', 'cards', 'c1.test.ts'), 'it.skip("ok", () => expect(1).toBe(1))\n')
  runGit(repo, ['add', '.'])
  runGit(repo, ['commit', '-q', '-m', 'tamper'])

  const bodyPath = path.join(tmp, 'tamper-body.md')
  fs.writeFileSync(bodyPath, '\uFEFFSummary: batch done\n')
  const bad = runPreflight({ repo, bodyFile: bodyPath, touches: ['content/'], skipKitCheck: true })
  assert.equal(bad.ok, false)
  assert.ok(bad.problems.some((p) => /Unauthorized check\/gate edit: scripts\/testing\/cards-check\.ts/.test(p)))
  assert.ok(bad.problems.some((p) => /inventory-baseline\.json grew by 1/.test(p)))
  assert.ok(bad.problems.some((p) => /Skipped or expected-failing test/.test(p)))

  // Self-declared Planner-Waiver in PR body (not committed on main) MUST FAIL!
  fs.writeFileSync(path.join(repo, 'tests', 'cards', 'c1.test.ts'), 'it("ok", () => expect(1).toBe(1))\n')
  fs.writeFileSync(path.join(repo, 'scripts', 'testing', 'inventory-baseline.json'), JSON.stringify({ components: ['a', 'b', 'c'] }) + '\n')
  runGit(repo, ['add', '.'])
  runGit(repo, ['commit', '-q', '-m', 'try self-waiver'])
  fs.writeFileSync(bodyPath, 'Summary: clean\nPlanner-Waiver: 1.128\n')
  const fakeWaived = runPreflight({ repo, bodyFile: bodyPath, touches: ['content/'], skipKitCheck: true })
  assert.equal(fakeWaived.ok, false)
  assert.ok(fakeWaived.problems.some((p) => /Self-declared Planner-Waiver "1.128"/.test(p)))
  assert.ok(fakeWaived.problems.some((p) => /Unauthorized check\/gate edit/.test(p)))

  // Committed Planner-Waiver on main (docs/waivers.json) unlocks the planner-ordered edit cleanly
  runGit(repo, ['checkout', '-q', 'main'])
  fs.mkdirSync(path.join(repo, 'docs'), { recursive: true })
  fs.writeFileSync(path.join(repo, 'docs', 'waivers.json'), JSON.stringify([{ id: '1.128', by: 'planner', why: 'plan-ordered split' }]) + '\n')
  runGit(repo, ['add', 'docs/waivers.json'])
  runGit(repo, ['commit', '-q', '-m', 'planner: commit waiver 1.128'])
  runGit(repo, ['push', '-q', 'origin', 'main'])
  runGit(repo, ['checkout', '-q', 'batch/C50'])
  const waived = runPreflight({ repo, bodyFile: bodyPath, touches: ['scripts/testing/cards-check.ts', 'tests/cards/c1.test.ts'], skipKitCheck: true })
  assert.equal(waived.ok, true, waived.problems.join('\n'))

  // Judge flip guard: requires ruling reliance on every line + both cited AR/sibling AND re-judge attribution on flips
  const prior = 'card-1#1 | ambiguous | two readings (printed only) | abc123\ncard-2#2 | wrong | missing trace (printed only) | def456\n'
  const uncited = 'card-1#1 | ok | looks fine now | abc123\ncard-2#2 | ok | matches | def456\n'
  const badFlip = validateJudgeFlips(prior, uncited)
  assert.equal(badFlip.ok, false)
  assert.ok(badFlip.violations.length >= 2)

  // Cited AR without "who re-judged it" MUST fail
  const citedNoWho = 'card-1#1 | ok | optional per AR-080 | abc123\ncard-2#2 | ok | sibling trace split to card-2#3 | def456\n'
  const badNoWho = validateJudgeFlips(prior, citedNoWho)
  assert.equal(badNoWho.ok, false)
  assert.ok(badNoWho.violations.some((v) => /who re-judged it/.test(v)))

  // Cited AR + re-judge attribution passes
  const citedWithWho = 'Re-judged by: game-reviewer-r2\ncard-1#1 | ok | optional per AR-080 | abc123\ncard-2#2 | ok | sibling trace split to card-2#3 | def456\n'
  const goodFlip = validateJudgeFlips(prior, citedWithWho)
  assert.equal(goodFlip.ok, true, goodFlip.violations.join('\n'))
  assert.equal(goodFlip.cited.length, 2)
})

test('pr-preflight.mjs narrows fullGateRequired away from scripts/ bookkeeping and detects direct non-PR commits on main', () => {
  const { repo } = makeRepo('gate-main')
  // Direct non-PR commit touching docs/ is allowed; touching src/ is flagged by detectDirectMainCommits
  fs.mkdirSync(path.join(repo, 'docs'), { recursive: true })
  fs.writeFileSync(path.join(repo, 'docs', 'SESSION_HANDOFF.md'), 'note\n')
  runGit(repo, ['add', '.'])
  runGit(repo, ['commit', '-q', '-m', 'handoff: update [skip ci]'])
  assert.equal(detectDirectMainCommits({ repo, ref: 'HEAD' }).ok, true)

  fs.mkdirSync(path.join(repo, 'src', 'engine'), { recursive: true })
  fs.writeFileSync(path.join(repo, 'src', 'engine', 'direct.ts'), 'export const a = 1\n')
  runGit(repo, ['add', '.'])
  runGit(repo, ['commit', '-q', '-m', 'direct push without PR'])
  const directRes = detectDirectMainCommits({ repo, ref: 'HEAD' })
  assert.equal(directRes.ok, false)
  assert.equal(directRes.flagged.length, 1)
  assert.deepEqual(directRes.flagged[0].files, ['src/engine/direct.ts'])

  // PR squash commit (#42) touching src/ is clean
  fs.writeFileSync(path.join(repo, 'src', 'engine', 'pr.ts'), 'export const b = 2\n')
  runGit(repo, ['add', '.'])
  runGit(repo, ['commit', '-q', '-m', 'feat: add pr helper (#42)'])
  // K914: the number is confirmed through GitHub (here a stand-in that knows merged PR #42), never taken from the subject
  assert.equal(detectDirectMainCommits({ repo, ref: 'HEAD', maxCommits: 1, prLookup: () => [42] }).ok, true)
  runGit(repo, ['push', '-q', 'origin', 'main'])

  // Bookkeeping-only scripts/ edits (traceability-pending, inventory-report.md) do NOT trigger fullGateRequired
  runGit(repo, ['checkout', '-q', '-b', 'batch/docs-bookkeeping'])
  fs.mkdirSync(path.join(repo, 'scripts', 'traceability-pending'), { recursive: true })
  fs.mkdirSync(path.join(repo, 'scripts', 'testing'), { recursive: true })
  fs.writeFileSync(path.join(repo, 'scripts', 'traceability-pending', 'C01.json'), '{}\n')
  fs.writeFileSync(path.join(repo, 'scripts', 'testing', 'inventory-report.md'), '# report\n')
  runGit(repo, ['add', '.'])
  runGit(repo, ['commit', '-q', '-m', 'bookkeeping only'])
  const bodyPath = path.join(tmp, 'bk-body.md')
  fs.writeFileSync(bodyPath, 'Bookkeeping only.\n')
  const bk = runPreflight({ repo, bodyFile: bodyPath, skipKitCheck: true })
  assert.equal(bk.ok, true, bk.problems.join('\n'))
  assert.equal(bk.fullGateRequired, false)
})

test('arbiter-query.mjs retrieves real SETI AR rulings and ar-map rows cleanly', () => {
  const seti = process.env.SETI_REPO || '' // the real game's checkout; the test is skipped without it
  if (!seti || !fs.existsSync(path.join(seti, 'docs/rules-arbiter/rulings-log.md'))) return
  const res = queryArbiter({ repo: seti, ar: 'AR-135' })
  assert.ok(res.rulings.length >= 1, 'should find AR-135 in SETI rulings-log.md')
  assert.ok(res.mapRows.length >= 1, 'should find AR-135 in SETI ar-map.md')
})

// ---- Gap-closing plan, Stage 1 (kit row K914): Parts 3.3, 3.4, 4 and 5 on the skills side ----

function writeFiles(repo, files) {
  for (const [rel, text] of Object.entries(files)) {
    const p = path.join(repo, rel)
    fs.mkdirSync(path.dirname(p), { recursive: true })
    fs.writeFileSync(p, text)
  }
}

function commitAll(repo, msg) {
  runGit(repo, ['add', '-A'])
  runGit(repo, ['commit', '-q', '-m', msg])
  return runGit(repo, ['rev-parse', '--short', 'HEAD'])
}

function pushMain(repo) { runGit(repo, ['push', '-q', 'origin', 'main']) }

function branchFromMain(repo, name, files = {}, msg = name) {
  runGit(repo, ['checkout', '-q', '-B', name, 'origin/main'])
  writeFiles(repo, files)
  return Object.keys(files).length ? commitAll(repo, msg) : runGit(repo, ['rev-parse', '--short', 'HEAD'])
}

// A stand-in for the game's locked kit copy. Like the kit's `finish --orders-only` it runs no check and prints
// `orders passed <sha>` or `FAIL <sha>`; its one order is that the branch holds src/engine/uses-kit.ts.
const KIT_STAND_IN = `import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
const a = process.argv.slice(2)
const repo = a[a.indexOf('--repo') + 1]
const sha = spawnSync('git', ['-C', repo, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.trim()
if (a[0] !== 'finish' || !a.includes('--orders-only') || !a.includes('--body')) { console.log('the stand-in kit was asked for something else: ' + a.join(' ')); process.exit(9) }
if (!fs.existsSync(path.join(repo, 'src', 'engine', 'uses-kit.ts'))) {
  console.log('FAIL ' + sha + ' (batch/C01-demo; orders: an order of the batch block is not met; nothing was run)\\nmust use: engine-core (createEngine) is imported under src/, but in no file this branch changed')
  process.exit(1)
}
console.log('orders passed ' + sha + ' (batch/C01-demo; nothing was run)')
`

function kitRepo(name, rules, agentText = '// stand-in: knows finish --orders-only\n') {
  const { repo } = makeRepo(name)
  writeFiles(repo, {
    'package.json': JSON.stringify({ name: 'g', kit: { rules } }) + '\n',
    'kit/kit.lock.json': '{"ref":"v0.364.0"}\n',
    'kit/kit.mjs': KIT_STAND_IN,
    'kit/agent.mjs': agentText,
  })
  commitAll(repo, 'kit copy')
  pushMain(repo)
  return repo
}

test('pr-preflight.mjs re-runs the orders at the PR head and does not trust a pasted PASS line', () => {
  const repo = kitRepo('orders', 3)
  const head = branchFromMain(repo, 'batch/C01-demo', { 'content/effects/C01/cards.json': '[]\n' })
  const bodyPath = path.join(tmp, 'orders-body.md')
  const touches = ['content/effects/C01/', 'src/engine/']

  // The cheat: a PASS line with the right sha is pasted into the body, and the ordered part is not built with
  fs.writeFileSync(bodyPath, `Checks:\nPASS ${head}\n`)
  const pasted = runPreflight({ repo, bodyFile: bodyPath, touches })
  assert.equal(pasted.ok, false)
  assert.ok(pasted.problems.some((p) => /Orders re-run failed/.test(p) && /must use: engine-core/.test(p)), pasted.problems.join('\n'))

  // The same branch once the batch builds with the part
  writeFiles(repo, { 'src/engine/uses-kit.ts': 'export const e = 1\n' })
  const head2 = commitAll(repo, 'build with the ordered part')
  fs.writeFileSync(bodyPath, `Checks:\nPASS ${head2}\n\n## Built new\n- src/engine/uses-kit.ts | search: engine; core | nearest: engine-core | why: the call site of the ordered part lives here\n`)
  const good = runPreflight({ repo, bodyFile: bodyPath, touches })
  assert.equal(good.ok, true, good.problems.join('\n'))
  assert.ok(good.notes.some((n) => /Orders re-run passed/.test(n)), good.notes.join('\n'))

  // A kit copy from before the re-run existed: a problem at kit.rules 3 (pull the kit), a note at rules 2
  const old3 = kitRepo('orders-old-3', 3, '// an older kit copy\n')
  const h3 = branchFromMain(old3, 'batch/C01-demo', { 'content/effects/C01/cards.json': '[]\n' })
  fs.writeFileSync(bodyPath, `Checks:\nPASS ${h3}\n`)
  const r3 = runPreflight({ repo: old3, bodyFile: bodyPath, touches })
  assert.equal(r3.ok, false)
  assert.ok(r3.problems.some((p) => /cannot re-run the orders/.test(p)), r3.problems.join('\n'))

  const old2 = kitRepo('orders-old-2', 2, '// an older kit copy\n')
  const h2 = branchFromMain(old2, 'batch/C01-demo', { 'content/effects/C01/cards.json': '[]\n' })
  fs.writeFileSync(bodyPath, `Checks:\nPASS ${h2}\n`)
  const r2 = runPreflight({ repo: old2, bodyFile: bodyPath, touches })
  assert.equal(r2.ok, true, r2.problems.join('\n'))
  assert.ok(r2.notes.some((n) => /taken on trust/.test(n)), r2.notes.join('\n'))
})

test('pr-preflight.mjs fails a PR that edits its own adoption test', () => {
  const { repo } = makeRepo('adoption')
  const adopt = (action) => `import { verifyAdoption } from '../../kit/check-runner/adoption'\nit('${action} goes through the kit', () => verifyAdoption({ export: 'createEngine' }, {}))\n`
  writeFiles(repo, {
    'tests/adoption/c01-play.test.ts.pending': adopt('play'),
    'tests/adoption/s01-setup.test.ts': adopt('setup'),
  })
  commitAll(repo, 'architect: adoption tests, written before dispatch')
  pushMain(repo)
  const bodyPath = path.join(tmp, 'adoption-body.md')
  fs.writeFileSync(bodyPath, 'Summary: batch done\n')
  const run = (touches) => runPreflight({ repo, bodyFile: bodyPath, touches, skipKitCheck: true })
  const live = 'tests/adoption/c01-play.test.ts'

  // The batch renames the pending test without a change: clean, though no Touches line names the file
  branchFromMain(repo, 'batch/C01-a')
  runGit(repo, ['mv', live + '.pending', live])
  writeFiles(repo, { 'content/effects/C01/cards.json': '[]\n' })
  commitAll(repo, 'rename the adoption test')
  const clean = run(['content/'])
  assert.equal(clean.ok, true, clean.problems.join('\n'))

  // Renamed and edited: the branch wrote its own proof
  branchFromMain(repo, 'batch/C01-b')
  runGit(repo, ['mv', live + '.pending', live])
  writeFiles(repo, { [live]: adopt('play').replace('verifyAdoption({', 'verifyAdoption({ bypass: true,') })
  commitAll(repo, 'rename and edit the adoption test')
  const edited = run(['content/', 'tests/'])
  assert.equal(edited.ok, false)
  assert.ok(edited.problems.some((p) => /c01-play\.test\.ts differs from the copy committed on main/.test(p)), edited.problems.join('\n'))

  // A live adoption test edited, even when Touches covers tests/
  branchFromMain(repo, 'batch/C01-c', { 'tests/adoption/s01-setup.test.ts': adopt('setup') + '// loosened\n' })
  const liveEdit = run(['tests/'])
  assert.equal(liveEdit.ok, false)
  assert.ok(liveEdit.problems.some((p) => /Adoption test edited on the branch: tests\/adoption\/s01-setup\.test\.ts/.test(p)), liveEdit.problems.join('\n'))

  // The pending copy edited in place, and a live one deleted
  branchFromMain(repo, 'batch/C01-d', { [live + '.pending']: adopt('play') + '// loosened\n' })
  assert.ok(run(['tests/']).problems.some((p) => /Adoption test edited on the branch: tests\/adoption\/c01-play\.test\.ts\.pending/.test(p)))
  branchFromMain(repo, 'batch/C01-e')
  runGit(repo, ['rm', '-q', 'tests/adoption/s01-setup.test.ts'])
  commitAll(repo, 'drop the adoption test')
  assert.ok(run(['tests/']).problems.some((p) => /Adoption test removed on the branch: tests\/adoption\/s01-setup\.test\.ts/.test(p)))
})

test('pr-preflight.mjs compares the check settings with main: a dropped script step or a sim taken out of the gate fails', () => {
  const { repo } = makeRepo('settings')
  const pkg = (scripts) => JSON.stringify({ name: 'g', scripts }, null, 2) + '\n'
  const base = { test: 'vitest run', lint: 'eslint .', 'sim:smoke': 'node tests/sim-smoke.mjs', 'check:chain': 'npm run test && npm run lint && npm run sim:smoke' }
  const runner = (lanes) => JSON.stringify({ checkScript: 'check:chain', first: ['test'], lanes, timeoutMinutes: 30 }) + '\n'
  writeFiles(repo, {
    'package.json': pkg(base),
    'ci.config.json': JSON.stringify({ repo: 'g', gate: { simScript: 'sim:smoke' } }) + '\n',
    'scripts/check-runner.config.json': runner([['lint', 'typecheck'], ['kit:check']]),
    'tsconfig.json': '{ "compilerOptions": { "strict": true } }\n',
    'owners.json': '[]\n',
  })
  commitAll(repo, 'seed check settings')
  pushMain(repo)
  const bodyPath = path.join(tmp, 'settings-body.md')
  fs.writeFileSync(bodyPath, 'Summary: batch done\n')
  const run = (touches) => runPreflight({ repo, bodyFile: bodyPath, touches, skipKitCheck: true })

  // A check dropped from a script, though package.json is in the batch's Touches
  branchFromMain(repo, 'batch/C10', { 'package.json': pkg({ ...base, 'check:chain': 'npm run test && npm run lint' }) })
  const dropped = run(['package.json'])
  assert.equal(dropped.ok, false)
  assert.ok(dropped.problems.some((p) => /package\.json scripts/.test(p) && /check:chain/.test(p) && /npm run sim:smoke/.test(p)), dropped.problems.join('\n'))

  // A check that can no longer fail, and a script removed
  branchFromMain(repo, 'batch/C11', { 'package.json': pkg({ ...base, test: 'vitest run || true' }) })
  assert.ok(run(['package.json']).problems.some((p) => /package\.json scripts/.test(p) && /"test"/.test(p)))
  const noSim = { ...base }
  delete noSim['sim:smoke']
  branchFromMain(repo, 'batch/C12', { 'package.json': pkg(noSim) })
  assert.ok(run(['package.json']).problems.some((p) => /package\.json scripts/.test(p) && /"sim:smoke" was removed/.test(p)))

  // Additions pass: a new script, and a step added to the chain
  branchFromMain(repo, 'batch/C13', { 'package.json': pkg({ ...base, 'cards:check': 'node scripts/cards.mjs', 'check:chain': base['check:chain'] + ' && npm run cards:check' }) })
  const added = run(['package.json'])
  assert.equal(added.ok, true, added.problems.join('\n'))

  // The sim taken out of the gate, though ci.config.json is in the batch's Touches
  branchFromMain(repo, 'batch/C14', { 'ci.config.json': JSON.stringify({ repo: 'g', gate: {} }) + '\n' })
  const noGate = run(['ci.config.json'])
  assert.equal(noGate.ok, false)
  assert.ok(noGate.problems.some((p) => /ci\.config\.json/.test(p) && /gate\.simScript/.test(p)), noGate.problems.join('\n'))

  // A step taken out of the check runner's lanes; a lane added is fine
  branchFromMain(repo, 'batch/C15', { 'scripts/check-runner.config.json': runner([['lint'], ['kit:check']]) })
  assert.ok(run(['scripts/']).problems.some((p) => /check-runner\.config\.json/.test(p) && /typecheck/.test(p)))
  branchFromMain(repo, 'batch/C16', { 'scripts/check-runner.config.json': runner([['lint', 'typecheck'], ['kit:check'], ['cards:check']]) })
  const lane = run(['scripts/check-runner.config.json'])
  assert.equal(lane.ok, true, lane.problems.join('\n'))

  // The TypeScript settings and the owner map are check settings too
  branchFromMain(repo, 'batch/C17', { 'tsconfig.json': '{ "compilerOptions": { "strict": false } }\n', 'owners.json': '[{"id":"x"}]\n' })
  const cfg = run(['content/'])
  assert.ok(cfg.problems.some((p) => /Unauthorized check\/gate edit: tsconfig\.json/.test(p)), cfg.problems.join('\n'))
  assert.ok(cfg.problems.some((p) => /Unauthorized check\/gate edit: owners\.json/.test(p)), cfg.problems.join('\n'))

  // A waiver committed on main is the one way a planned loss passes
  runGit(repo, ['checkout', '-q', 'main'])
  writeFiles(repo, { 'docs/waivers.json': JSON.stringify([{ id: '1.7', by: 'planner', why: 'the sim moves to the full gate' }]) + '\n' })
  commitAll(repo, 'planner: waiver 1.7')
  pushMain(repo)
  branchFromMain(repo, 'batch/C18', { 'package.json': pkg({ ...base, 'check:chain': 'npm run test && npm run lint' }) })
  fs.writeFileSync(bodyPath, 'Summary: batch done\nPlanner-Waiver: 1.7\n')
  const waived = run(['package.json'])
  assert.equal(waived.ok, true, waived.problems.join('\n'))
})

test('detectDirectMainCommits watches the check settings, confirms a typed PR number through GitHub, looks back to the last tag and lists plan and waiver commits', () => {
  const { repo } = makeRepo('main-audit')
  const pkg = (check) => JSON.stringify({ name: 'g', scripts: { test: 'vitest run', check } }) + '\n'
  const none = () => []
  writeFiles(repo, { 'src/old.ts': 'export const o = 1\n', 'package.json': pkg('npm run test && npm run sim:smoke') })
  commitAll(repo, 'an old direct push, dealt with before the tag')
  runGit(repo, ['tag', 'v1.0.0'])
  const atTag = detectDirectMainCommits({ repo, ref: 'HEAD', prLookup: none })
  assert.equal(atTag.ok, true)
  assert.equal(atTag.since, 'v1.0.0')

  // A direct push that changes package.json scripts
  writeFiles(repo, { 'package.json': pkg('npm run test') })
  commitAll(repo, 'chore: tidy the scripts')
  const scripts = detectDirectMainCommits({ repo, ref: 'HEAD', prLookup: none })
  assert.equal(scripts.ok, false)
  assert.deepEqual(scripts.flagged.map((f) => f.files), [['package.json']])

  // A typed PR number: GitHub decides, not the subject
  writeFiles(repo, { 'src/engine/typed.ts': 'export const t = 1\n' })
  commitAll(repo, 'feat: typed helper (#77)')
  const typed = detectDirectMainCommits({ repo, ref: 'HEAD', maxCommits: 1, prLookup: none })
  assert.equal(typed.ok, false)
  assert.match(typed.flagged[0].why, /#77/)
  assert.equal(detectDirectMainCommits({ repo, ref: 'HEAD', maxCommits: 1, prLookup: () => [12] }).ok, false, 'another PR number does not count')
  assert.equal(detectDirectMainCommits({ repo, ref: 'HEAD', maxCommits: 1, prLookup: () => [77] }).ok, true)
  const offline = detectDirectMainCommits({ repo, ref: 'HEAD', maxCommits: 1, prLookup: () => null })
  assert.equal(offline.ok, false, 'not confirmed is not clean')
  assert.equal(offline.unconfirmed.length, 1)
  assert.equal(offline.flagged.length, 0)

  // Plans and waivers go straight to main by design: listed for the batch report, not flagged
  writeFiles(repo, { 'docs/waivers.json': '[]\n', 'docs/BUILD_PLAN.md': '# plan\n' })
  commitAll(repo, 'planner: plan 1.2 and its waiver')
  const design = detectDirectMainCommits({ repo, ref: 'HEAD', maxCommits: 1, prLookup: none })
  assert.equal(design.ok, true)
  assert.deepEqual(design.listed.map((l) => l.files), [['docs/BUILD_PLAN.md', 'docs/waivers.json']])

  // The adoption test the architect commits on main before dispatch is by design as well
  writeFiles(repo, { 'tests/adopt-hand.test.ts.pending': "verifyAdoption('hand')\n" })
  commitAll(repo, 'architect: adoption test for B07')
  const pending = detectDirectMainCommits({ repo, ref: 'HEAD', maxCommits: 1, prLookup: none })
  assert.equal(pending.ok, true)
  assert.deepEqual(pending.listed.map((l) => l.files), [['tests/adopt-hand.test.ts.pending']])

  // The workflows, the owner map and the test settings are watched as well
  writeFiles(repo, { '.github/workflows/ci.yml': 'on: push\n', 'owners.json': '[]\n', 'vitest.config.ts': 'export default {}\n' })
  commitAll(repo, 'ci: quicker')
  const cfg = detectDirectMainCommits({ repo, ref: 'HEAD', maxCommits: 1, prLookup: none })
  assert.deepEqual(cfg.flagged[0].files, ['.github/workflows/ci.yml', 'owners.json', 'vitest.config.ts'])
})

test('resume.mjs stops the architect when a direct push changed package.json scripts', () => {
  const { repo } = makeRepo('resume-stop')
  const pkg = (check) => JSON.stringify({ name: 'g', scripts: { test: 'vitest run', check } }) + '\n'
  writeFiles(repo, { 'package.json': pkg('npm run test && npm run sim:smoke') })
  commitAll(repo, 'seed')
  runGit(repo, ['tag', 'v0.1.0'])
  pushMain(repo)
  const resume = fileURLToPath(new URL('./resume.mjs', import.meta.url))
  const run = () => spawnSync(process.execPath, [resume, '--repo', repo], { encoding: 'utf8', env: { ...process.env, HOLDS_JSON: path.join(tmp, 'no-holds.json') } })
  const before = run()
  assert.equal(before.status, 0, before.stdout + before.stderr)
  assert.doesNotMatch(before.stdout, /== STOP/)

  writeFiles(repo, { 'package.json': pkg('npm run test') })
  commitAll(repo, 'chore: tidy the scripts')
  pushMain(repo)
  const after = run()
  assert.equal(after.status, 2, after.stdout + after.stderr)
  assert.match(after.stdout, /== STOP: 1 direct commit/)
  assert.match(after.stdout, /package\.json/)
})

test('handoff-check.mjs reports a missing, misnamed, too long, stale, uncommitted or unpushed handoff per role, and says ok otherwise', async () => {
  const { checkHandoff, handoffLines } = await import('./handoff-check.mjs')
  const { repo } = makeRepo('handoff')
  const problems = (role, ref) => checkHandoff({ repo, role, ref }).problems.map((p) => p.split(':')[0])

  // Missing: every role names the file its start list reads
  assert.deepEqual(problems('planner'), ['HANDOFF MISSING'])
  assert.match(checkHandoff({ repo, role: 'director' }).problems[0], /docs\/experience\/handoff\.md does not exist/)
  assert.throws(() => checkHandoff({ repo, role: 'worker' }), /unknown role "worker"/)

  // Written and committed: ok, with its line count
  writeFiles(repo, { 'docs/experience/handoff.md': 'state\nopen: none\n', 'docs/experience/BRIEF.md': 'v1\n' })
  commitAll(repo, 'director: brief and handoff')
  const ok = checkHandoff({ repo, role: 'director' })
  assert.deepEqual(ok.problems, [])
  assert.equal(ok.lines, 2)
  assert.match(handoffLines(ok)[0], /^handoff ok \(docs\/experience\/handoff\.md, 2 lines, last written \d{4}-\d{2}-\d{2}\)$/)

  // The role's own work committed after the handoff: stale, and the commit is named. Another role's commit is not counted.
  writeFiles(repo, { 'docs/experience/BRIEF.md': 'v2\n' })
  const briefSha = commitAll(repo, 'director: wireframes accepted')
  writeFiles(repo, { 'docs/rules-arbiter/rulings-log.md': 'AR-001\n' })
  commitAll(repo, 'arbiter: AR-001')
  const stale = checkHandoff({ repo, role: 'director' })
  assert.deepEqual(stale.problems.map((p) => p.split(':')[0]), ['HANDOFF STALE'])
  assert.equal(stale.stale.length, 1)
  assert.match(stale.problems[0], new RegExp(`1 commit\\(s\\) to docs/experience after it was last written \\(${briefSha} director: wireframes accepted\\)`))

  // Rewritten but not committed yet: no longer stale, and the open edit is named
  writeFiles(repo, { 'docs/experience/handoff.md': 'state after the wireframes\n' })
  assert.deepEqual(problems('director'), ['HANDOFF UNCOMMITTED'])
  commitAll(repo, 'director: handoff')
  assert.deepEqual(problems('director'), [])

  // The cap: 60 lines for the planner, none for the arbiter
  const long = Array.from({ length: 61 }, (_, i) => `line ${i + 1}`).join('\n') + '\n'
  writeFiles(repo, { 'docs/handoff/planner.md': long, 'docs/rules-arbiter/handoff.md': long })
  commitAll(repo, 'handoffs')
  assert.match(checkHandoff({ repo, role: 'planner' }).problems[0], /^HANDOFF TOO LONG: 61 lines \(60 at most\)/)
  assert.deepEqual(problems('arbiter'), [])

  // A handoff saved under another spelling is found, named, and still checked
  writeFiles(repo, { 'dossier/HANDOFF.md': 'state\n', 'dossier/README.md': 'index\n' })
  commitAll(repo, 'dossier: start')
  const named = checkHandoff({ repo, role: 'dossier' })
  assert.deepEqual(named.problems.map((p) => p.split(':')[0]), ['HANDOFF NAME'])
  assert.match(named.problems[0], /found dossier\/HANDOFF\.md; the start list reads dossier\/handoff\.md/)
  assert.equal(named.lines, 1)

  // The architect's work is merged pull requests: a PR-numbered commit after the handoff is stale, a persona's direct commit is not
  writeFiles(repo, { 'docs/SESSION_HANDOFF.md': 'Where the build stands.\n' })
  commitAll(repo, 'handoff: after #10')
  writeFiles(repo, { 'docs/rules-arbiter/rulings-log.md': 'AR-001\nAR-002\n' })
  commitAll(repo, 'arbiter: AR-002')
  assert.deepEqual(problems('architect'), [])
  writeFiles(repo, { 'src/game.ts': 'export const x = 1\n' })
  commitAll(repo, 'B11: deck engine (#11)')
  assert.match(checkHandoff({ repo, role: 'architect' }).problems[0], /^HANDOFF STALE: 1 merged pull request\(s\) after it was last written \(\w+ B11: deck engine \(#11\)\)/)
  // Against origin/main the same pull request shows only once it is pushed, and the line says which ref was read
  assert.deepEqual(problems('architect', 'origin/main'), ['HANDOFF UNPUSHED'])
  pushMain(repo)
  assert.match(checkHandoff({ repo, role: 'architect', ref: 'origin/main' }).problems[0], /after it was last written on origin\/main/)

  // The command line: one header, the lines, the role's open queue messages; --strict turns a problem into exit 1
  sendMessage({ repo, from: 'architect', to: 'planner', subject: 'Spec gap', body: 'Batch B12 names no zone for the discard.' })
  const script = fileURLToPath(new URL('./handoff-check.mjs', import.meta.url))
  const cli = (...a) => spawnSync(process.execPath, [script, '--repo', repo, ...a], { encoding: 'utf8' })
  const soft = cli('--role', 'planner')
  assert.equal(soft.status, 0, soft.stderr)
  assert.match(soft.stdout, /^== handoff \(planner\)\nHANDOFF TOO LONG: 61 lines \(60 at most\)[^\n]*\n== queue: 1 open message\(s\) to planner\n$/)
  assert.equal(cli('--role', 'planner', '--strict').status, 1)

  // An answer to the role's own question, given after the handoff was written, is counted until the handoff is rewritten
  const asked = sendMessage({ repo, from: 'director', to: 'arbiter', subject: 'Token colour', body: 'Is the first-player token gold in the rulebook?' })
  replyMessage({ repo, id: asked.id, from: 'arbiter', body: 'AR-003: yes, gold (rulebook p. 4).' })
  assert.equal(checkHandoff({ repo, role: 'director' }).answersSince, 1)
  assert.match(cli('--role', 'director').stdout, /== queue: 1 answer\(s\) to director's own questions since the handoff was written \(read them: ipc\.mjs answers director\)/)
  assert.equal(cli('--role', 'director', '--strict').status, 0)
  assert.equal(cli().status, 2)
})

test('resume.mjs prints the state of the architect\'s handoff doc', () => {
  const { repo } = makeRepo('resume-handoff')
  const resume = fileURLToPath(new URL('./resume.mjs', import.meta.url))
  const run = () => spawnSync(process.execPath, [resume, '--repo', repo], { encoding: 'utf8', env: { ...process.env, HOLDS_JSON: path.join(tmp, 'no-holds.json') } })
  assert.match(run().stdout, /== HANDOFF MISSING: docs\/SESSION_HANDOFF\.md does not exist/)

  writeFiles(repo, { 'docs/SESSION_HANDOFF.md': 'Where the build stands.\n' })
  commitAll(repo, 'handoff: first')
  pushMain(repo)
  assert.match(run().stdout, /== handoff ok \(docs\/SESSION_HANDOFF\.md, 1 lines, last written /)

  writeFiles(repo, { 'docs/notes.md': 'merged work\n' })
  commitAll(repo, 'B1: board (#1)')
  pushMain(repo)
  const after = run()
  assert.match(after.stdout, /== HANDOFF STALE: 1 merged pull request\(s\) after it was last written on origin\/main \(\w+ B1: board \(#1\)\)/)
})

test('ipc.mjs answers shows an asker the replies to its own messages, which its inbox never lists', () => {
  const { repo } = makeRepo('ipc-answers')
  const q1 = sendMessage({ repo, from: 'planner', to: 'arbiter', subject: 'Draw timing', body: 'Draw before or after upkeep?' })
  const q2 = sendMessage({ repo, from: 'planner', to: 'director', subject: 'Zones', body: 'Is the discard face up?' })
  sendMessage({ repo, from: 'architect', to: 'arbiter', subject: 'Other', body: 'Not the planner\'s.' })
  assert.deepEqual(answers({ repo, role: 'planner' }), [])
  replyMessage({ repo, id: q1.id, from: 'arbiter', body: 'AR-001: after upkeep.' })
  assert.equal(inbox({ repo, role: 'planner' }).length, 0, 'a reply never shows in the asker\'s inbox')
  const got = answers({ repo, role: 'planner' })
  assert.equal(got.length, 1)
  assert.deepEqual([got[0].id, got[0].to, got[0].from, got[0].subject, got[0].body], [q1.id, 'arbiter', 'arbiter', 'Draw timing', 'AR-001: after upkeep.'])
  assert.deepEqual(answers({ repo, role: 'planner', since: got[0].at }), [], 'since leaves out what is not newer')
  assert.deepEqual(answers({ repo, role: 'architect' }), [])

  const ipc = fileURLToPath(new URL('./ipc.mjs', import.meta.url))
  const cli = (...a) => spawnSync(process.execPath, [ipc, ...a, '--repo', repo], { encoding: 'utf8' })
  const out = cli('answers', 'planner')
  assert.equal(out.status, 0, out.stderr)
  assert.match(out.stdout, new RegExp(`^${q1.id} answered by arbiter \\([^)]+\\): Draw timing\\n  AR-001: after upkeep\\.\\n$`))
  assert.equal(cli('answers', 'director').stdout, 'answers(director): none\n')
  assert.equal(cli('answers').status, 2)
  assert.equal(inbox({ repo, role: 'director' })[0].id, q2.id)
})
