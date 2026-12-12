import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { formatCase, serializeCases } from './search-cases-merge.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'steward-test-'))
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }))
const BASH = fs.existsSync('C:/Program Files/Git/bin/bash.exe') ? 'C:/Program Files/Git/bin/bash.exe' : 'bash'

function runGit(cwd, args) {
  const r = spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8' })
  assert.equal(r.status, 0, `git ${args.join(' ')} failed: ${r.stderr}`)
  return r.stdout.trim()
}

test('search-cases-merge serializes queries containing `":` without corruption and rejects unreadable sides', () => {
  const cases = [{ q: 'label": value, "quoted"', first: 'glossary' }]
  const raw = serializeCases(cases)
  const parsed = JSON.parse(raw)
  assert.deepEqual(parsed, cases)
  assert.equal(formatCase(cases[0]), '{ "q": "label\\": value, \\"quoted\\"", "first": "glossary" }')

  // Unreadable side (:2: / :3: absent because no merge conflict) must exit 1 loudly
  const d = path.join(tmp, 'scm-unreadable')
  fs.mkdirSync(path.join(d, 'docs'), { recursive: true })
  runGit(d, ['init', '-q', '-b', 'main'])
  const r = spawnSync(process.execPath, [path.join(here, 'search-cases-merge.mjs')], { cwd: d, encoding: 'utf8' })
  assert.equal(r.status, 1)
  assert.match(r.stderr, /cannot read ours/)
})

test('land-kit.sh enforces HOLDS.json and cancels immediately on cancelled CI releasing its lock', () => {
  const bare = path.join(tmp, 'remote.git')
  fs.mkdirSync(bare, { recursive: true })
  runGit(bare, ['init', '-q', '--bare'])

  const kit = path.join(tmp, 'kit-repo')
  fs.mkdirSync(path.join(kit, 'docs'), { recursive: true })
  fs.mkdirSync(path.join(kit, 'scripts'), { recursive: true })
  fs.mkdirSync(path.join(kit, 'tuners'), { recursive: true })
  fs.mkdirSync(path.join(kit, 'node_modules'), { recursive: true })
  runGit(kit, ['init', '-q', '-b', 'main'])
  runGit(kit, ['config', 'user.email', 'bot@users.noreply.github.com'])
  runGit(kit, ['config', 'user.name', 'bot'])
  fs.writeFileSync(path.join(kit, 'scripts', 'plan.mjs'), '')
  fs.writeFileSync(path.join(kit, 'scripts', 'catalog.mjs'), '')
  fs.writeFileSync(path.join(kit, 'tuners', 'build.mjs'), '')
  fs.writeFileSync(path.join(kit, 'kit.mjs'), `
import fs from 'node:fs'
if (process.argv[2] === 'worktree') fs.mkdirSync('node_modules', { recursive: true })
process.exit(0)
`)
  fs.writeFileSync(path.join(kit, 'README.md'), 'init\n')
  runGit(kit, ['add', '.'])
  runGit(kit, ['commit', '-q', '-m', 'init'])
  runGit(kit, ['remote', 'add', 'origin', bare])
  runGit(kit, ['push', '-q', '-u', 'origin', 'main'])

  // Feature branch
  runGit(kit, ['checkout', '-q', '-b', 'k99-demo'])
  fs.writeFileSync(path.join(kit, 'README.md'), 'change\n')
  runGit(kit, ['add', 'README.md'])
  runGit(kit, ['commit', '-q', '-m', 'k99'])
  const reviewedSha = runGit(kit, ['rev-parse', 'HEAD'])
  runGit(kit, ['push', '-q', '-u', 'origin', 'k99-demo'])
  runGit(kit, ['checkout', '-q', 'main'])

  // Fake gh binary in PATH
  const binDir = path.join(tmp, 'fakebin')
  fs.mkdirSync(binDir, { recursive: true })
  const ghSh = path.join(binDir, 'gh')
  fs.writeFileSync(ghSh, `#!/usr/bin/env bash
if [ "$1" = "api" ]; then echo "private"; exit 0; fi
if [ "$1" = "pr" ] && [ "$2" = "view" ]; then
  if printf '%s' "$*" | grep -q 'commits'; then echo "bot@users.noreply.github.com"; exit 0; fi
  if printf '%s' "$*" | grep -q 'headRefOid' && ! printf '%s' "$*" | grep -q 'isDraft'; then git -C "${kit.replace(/\\/g, '/')}" rev-parse origin/k99-demo; exit 0; fi
  echo "OPEN|false|k99-demo|${reviewedSha}"
  exit 0
fi
if [ "$1" = "pr" ] && [ "$2" = "checks" ]; then echo "cancelled: ci"; exit 0; fi
exit 0
`, { mode: 0o755 })

  const holdsFile = path.join(tmp, 'HOLDS.json')
  fs.writeFileSync(holdsFile, JSON.stringify({ kit: { active: true, date: '2026-12-09', reason: 'test hold', allowedPRs: [] } }))

  const baseEnv = {
    ...process.env,
    PATH: `${binDir}${path.delimiter}${process.env.PATH}`,
    KIT: kit.replace(/\\/g, '/'),
    HOLDS_JSON: holdsFile.replace(/\\/g, '/'),
    LAND_WAIT: '20',
    LAND_POLL: '1',
  }

  // 1. Active hold blocks before acquiring lock
  const heldRes = spawnSync(BASH, [path.join(here, 'land-kit.sh').replace(/\\/g, '/'), '99'], { encoding: 'utf8', env: baseEnv })
  assert.equal(heldRes.status, 1)
  assert.match(heldRes.stdout, /^HOLD #99:/m)

  // 2. With OVERRIDE_HOLD=1 and cancelled CI -> exits 1 immediately with CANCELLED and releases lock!
  const cancelRes = spawnSync(BASH, [path.join(here, 'land-kit.sh').replace(/\\/g, '/'), '99', reviewedSha], {
    encoding: 'utf8',
    env: { ...baseEnv, OVERRIDE_HOLD: '1' },
  })
  assert.equal(cancelRes.status, 1, cancelRes.stdout + cancelRes.stderr)
  assert.match(cancelRes.stdout, /^CANCELLED #99:/m)
  assert.ok(!fs.existsSync(path.join(kit, '.git', 'landing.lock')), 'landing lock must be released on CANCELLED')

  // 3. Branch moving past reviewedSha with an unreviewed commit -> refused cleanly!
  const wt99 = path.join(kit, '.claude', 'worktrees', 'land-99')
  fs.writeFileSync(path.join(wt99, 'README.md'), 'sneaky unreviewed\n')
  runGit(wt99, ['add', 'README.md'])
  runGit(wt99, ['commit', '-q', '-m', 'unreviewed'])
  runGit(wt99, ['push', '-q', 'origin', 'k99-demo'])
  const unrevRes = spawnSync(BASH, [path.join(here, 'land-kit.sh').replace(/\\/g, '/'), '99', reviewedSha], {
    encoding: 'utf8',
    env: { ...baseEnv, OVERRIDE_HOLD: '1' },
  })
  assert.equal(unrevRes.status, 1)
  assert.match(unrevRes.stdout, /moved past reviewed commit/)
  assert.ok(!fs.existsSync(path.join(kit, '.git', 'landing.lock')), 'landing lock must be released on unreviewed commit error')
})

test('tag.sh checks the exact origin/main commit (ignoring dirty working files) and refuses when kit state crashes', () => {
  const bare = path.join(tmp, 'tag-remote.git')
  fs.mkdirSync(bare, { recursive: true })
  runGit(bare, ['init', '-q', '--bare'])

  const kit = path.join(tmp, 'tag-kit')
  fs.mkdirSync(path.join(kit, 'docs'), { recursive: true })
  runGit(kit, ['init', '-q', '-b', 'main'])
  runGit(kit, ['config', 'user.email', 'bot@users.noreply.github.com'])
  runGit(kit, ['config', 'user.name', 'bot'])
  fs.writeFileSync(path.join(kit, 'docs', 'search-cases.json'), '[]\n')
  fs.writeFileSync(path.join(kit, 'kit.mjs'), `
const cmd = process.argv[2]
if (cmd === 'search') process.exit(0)
if (cmd === 'state') { console.error('boom'); process.exit(2) }
process.exit(0)
`)
  runGit(kit, ['add', '.'])
  runGit(kit, ['commit', '-q', '-m', 'v0.1.0'])
  runGit(kit, ['tag', '-a', 'v0.1.0', '-m', 'v0.1.0'])
  fs.writeFileSync(path.join(kit, 'README.md'), 'next\n')
  runGit(kit, ['add', 'README.md'])
  runGit(kit, ['commit', '-q', '-m', 'feat'])
  const head = runGit(kit, ['rev-parse', 'HEAD'])
  runGit(kit, ['remote', 'add', 'origin', bare])
  runGit(kit, ['push', '-q', '--tags', '-u', 'origin', 'main'])

  // Corrupt working-tree kit.mjs so it exits 0 — tag.sh must STILL run the COMMIT's crashing kit.mjs and REFUSE!
  fs.writeFileSync(path.join(kit, 'kit.mjs'), `
import fs from 'node:fs'
if (process.argv[2] === 'worktree') fs.mkdirSync('node_modules', { recursive: true })
process.exit(0)
`)

  const binDir = path.join(tmp, 'tagbin')
  fs.mkdirSync(binDir, { recursive: true })
  fs.writeFileSync(path.join(binDir, 'gh'), `#!/usr/bin/env bash
echo "MERGED|${head}|feat"
`, { mode: 0o755 })

  const holdsFile = path.join(tmp, 'tag-holds.json')
  fs.writeFileSync(holdsFile, JSON.stringify({ kit: { active: false } }))

  const r = spawnSync(BASH, [path.join(here, 'tag.sh').replace(/\\/g, '/'), '5', 'feature'], {
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${binDir}${path.delimiter}${process.env.PATH}`,
      KIT: kit.replace(/\\/g, '/'),
      HOLDS_JSON: holdsFile.replace(/\\/g, '/'),
      DRY: '1',
    },
  })
  assert.equal(r.status, 1, r.stdout + r.stderr)
  assert.match(r.stdout, /REFUSED: node kit\.mjs state crashed on commit/)
})

test('steward.sh lists the open messages to the steward in each game\'s queue (a kit librarian\'s gap note)', () => {
  const kit = path.join(tmp, 'sq-kit'), sk = path.join(tmp, 'sq-skills'), games = path.join(tmp, 'sq-games')
  for (const d of [kit, sk, path.join(games, 'game-a'), path.join(games, 'game-b', 'docs', 'ipc')]) fs.mkdirSync(d, { recursive: true })
  runGit(kit, ['init', '-q', '-b', 'main'])
  const ipc = path.join(here, '..', '..', 'game-build-architect', 'scripts', 'ipc.mjs')
  const send = (args) => { const r = spawnSync('node', [ipc, ...args], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout }
  send(['send', '--from', 'kit-librarian', '--to', 'steward', '--subject', 'gap: dice placed on slots', '--body', 'search: dice slot; die placement | nearest: token-bag | why: no slot grid that holds dice by value', '--repo', path.join(games, 'game-a')])
  const answered = /SENT (\S+)/.exec(send(['send', '--from', 'kit-librarian', '--to', 'steward', '--subject', 'gap: an older one', '--body', 'search: a; b | nearest: none | why: this one was answered a day ago', '--repo', path.join(games, 'game-a')]))[1]
  send(['reply', answered, '--from', 'steward', '--body', 'confirmed', '--repo', path.join(games, 'game-a')])
  send(['send', '--from', 'planner', '--to', 'kit-librarian', '--subject', 'kit map: game b', '--body', 'not for the steward', '--repo', path.join(games, 'game-a')])
  fs.writeFileSync(path.join(games, 'game-b', 'docs', 'ipc', 'queue.jsonl'), '')
  const r = spawnSync(BASH, [path.join(here, 'steward.sh'), kit, sk, games], { encoding: 'utf8', env: { ...process.env, HOLDS_JSON: path.join(sk, 'none.json') } })
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /== open messages to the steward in the games' queues/)
  assert.match(r.stdout, /game-a:\n {2}ipc-\S+ \[open\] from=kit-librarian \([^)]*\): gap: dice placed on slots\n {4}search: dice slot; die placement \| nearest: token-bag \| why: no slot grid that holds dice by value/)
  assert.doesNotMatch(r.stdout, /an older one/)
  assert.doesNotMatch(r.stdout, /not for the steward/)
  assert.doesNotMatch(r.stdout, /game-b:/)
})
