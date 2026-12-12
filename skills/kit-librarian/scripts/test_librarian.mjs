// Run: node --test test_librarian.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const LOG = path.join(here, 'librarian-log.mjs')
const SAMPLE = path.join(here, 'sample-cases.mjs')
const tmp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `kl-${name}-`))
const run = (script, args, cwd) => spawnSync(process.execPath, [script, ...args], { cwd: cwd ?? os.tmpdir(), encoding: 'utf8' })
const git = (cwd, args) => {
  const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...args], { cwd, encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  return r.stdout.trim()
}
const write = (root, files) => {
  for (const [f, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true })
    fs.writeFileSync(path.join(root, f), text)
  }
}
const game = (name, copyTag = 'v0.5.0') => {
  const repo = tmp(name)
  write(repo, { 'package.json': '{"name":"g"}\n', 'kit/kit.lock.json': JSON.stringify({ ref: copyTag, commit: 'abc' }) + '\n' })
  return repo
}
const logFile = (repo) => path.join(repo, 'docs', 'kit-librarian', 'answers.jsonl')
const HAND = ['--mechanic', 'a hand of cards the player holds and plays from', '--answer', 'in the kit', '--order', 'card-hand:CardHand',
  '--brings', 'hand state, size limit, generated zone tests', '--evidence', 'components/card-hand/hand.ts:42: export function CardHand(', '--line', 'Who the player controls', '--core-action', 'play a card']

test('a restarted librarian repeats an earlier answer from the log', () => {
  const repo = game('repeat')
  const add = run(LOG, ['add', '--repo', repo, ...HAND, '--kit-tag', 'v0.5.0', '--asked-by', 'planner'])
  assert.equal(add.status, 0, add.stderr + add.stdout)
  assert.match(add.stdout, /^LOGGED kl-/)
  // a new process, with nothing but the log
  const find = run(LOG, ['find', '--repo', repo, '--mechanic', 'A hand of cards the player holds, and plays from.', '--kit-tag', 'v0.5.0'])
  assert.equal(find.status, 0, find.stderr + find.stdout)
  assert.match(find.stdout, /^REUSE kl-\S+ "a hand of cards the player holds and plays from": in the kit \| order: card-hand:CardHand \| brings: hand state, size limit, generated zone tests/)
  assert.match(find.stdout, /checked: kit v0\.5\.0, copy v0\.5\.0/)
  assert.match(find.stdout, /components\/card-hand\/hand\.ts:42/)
  const list = run(LOG, ['list', '--repo', repo, '--kit-tag', 'v0.5.0'])
  assert.equal(list.status, 0)
  assert.match(list.stdout, /1 answer\(s\): 1 to reuse, 0 to re-check/)
  assert.equal(run(LOG, ['find', '--repo', repo, '--mechanic', 'dice placed on slots', '--kit-tag', 'v0.5.0']).status, 1, 'no answer yet')
})

test('an answer is flagged for a re-check when either kit tag has moved', () => {
  const repo = game('moved')
  assert.equal(run(LOG, ['add', '--repo', repo, ...HAND, '--kit-tag', 'v0.5.0']).status, 0)
  const live = run(LOG, ['find', '--repo', repo, '--mechanic', 'a hand of cards the player holds and plays from', '--kit-tag', 'v0.6.0'])
  assert.equal(live.status, 3, live.stdout)
  assert.match(live.stdout, /^RE-CHECK kl-\S+ .*moved: kit tag v0\.5\.0 -> v0\.6\.0/m)
  // the game pulled a newer kit copy
  fs.writeFileSync(path.join(repo, 'kit/kit.lock.json'), JSON.stringify({ ref: 'v0.5.1' }) + '\n')
  const copy = run(LOG, ['list', '--repo', repo, '--kit-tag', 'v0.5.0'])
  assert.match(copy.stdout, /^RE-CHECK kl-\S+ .*moved: kit copy v0\.5\.0 -> v0\.5\.1/m)
  assert.match(copy.stdout, /1 answer\(s\): 0 to reuse, 1 to re-check/)
  // re-checked and logged again at the new tags: reusable, and the old line is still in the file
  assert.equal(run(LOG, ['add', '--repo', repo, ...HAND, '--kit-tag', 'v0.5.0']).status, 0)
  assert.equal(run(LOG, ['find', '--repo', repo, '--mechanic', 'a hand of cards the player holds and plays from', '--kit-tag', 'v0.5.0']).status, 0)
  const lines = fs.readFileSync(logFile(repo), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
  assert.equal(lines.length, 2)
  assert.equal(lines[1].supersedes, lines[0].id)
  assert.deepEqual([lines[0].copyTag, lines[1].copyTag], ['v0.5.0', 'v0.5.1'])
})

test('with a kit checkout the re-check says whether the ordered part changed between the tags', () => {
  const kit = tmp('kit')
  git(kit, ['init', '-q', '-b', 'main'])
  write(kit, { 'kit.mjs': '//\n', 'components/card-hand/hand.ts': 'export const a = 1\n', 'components/dice-odds/odds.ts': 'export const o = 1\n' })
  git(kit, ['add', '-A']); git(kit, ['commit', '-q', '-m', 'one']); git(kit, ['tag', 'v0.5.0'])
  const repo = game('diff')
  assert.equal(run(LOG, ['add', '--repo', repo, ...HAND, '--kit', kit]).status, 0, 'the kit tag is read from the checkout')
  write(kit, { 'components/dice-odds/odds.ts': 'export const o = 2\n' })
  git(kit, ['add', '-A']); git(kit, ['commit', '-q', '-m', 'two']); git(kit, ['tag', 'v0.6.0'])
  const same = run(LOG, ['list', '--repo', repo, '--kit', kit])
  assert.match(same.stdout, /RE-CHECK .*moved: kit tag v0\.5\.0 -> v0\.6\.0; no ordered part changed between them/)
  write(kit, { 'components/card-hand/hand.ts': 'export const a = 2\n' })
  git(kit, ['add', '-A']); git(kit, ['commit', '-q', '-m', 'three']); git(kit, ['tag', 'v0.7.0'])
  const changed = run(LOG, ['list', '--repo', repo, '--kit', kit])
  assert.match(changed.stdout, /RE-CHECK .*moved: kit tag v0\.5\.0 -> v0\.7\.0; card-hand changed \(1 file\(s\)\)/)
})

test('the log is append-only and lives in the game, never in the kit', () => {
  const repo = game('append')
  assert.equal(run(LOG, ['add', '--repo', repo, ...HAND, '--kit-tag', 'v0.5.0']).status, 0)
  const first = fs.readFileSync(logFile(repo), 'utf8')
  assert.equal(run(LOG, ['add', '--repo', repo, '--mechanic', 'dice placed on slots', '--answer', 'gap', '--proof', 'search: dice slots; place a die | nearest: dice-pool | why: the pool rolls and holds dice but has no slots to place them on', '--kit-tag', 'v0.5.0']).status, 0)
  const second = fs.readFileSync(logFile(repo), 'utf8')
  assert.ok(second.startsWith(first), 'earlier lines are never rewritten')
  const kit = tmp('kitrepo')
  write(kit, { 'kit.mjs': '//\n', 'components/card-hand/README.md': '# x\n' })
  const refused = run(LOG, ['add', '--repo', kit, ...HAND, '--kit-tag', 'v0.5.0'])
  assert.equal(refused.status, 2)
  assert.match(refused.stderr, /game-kit checkout/)
  assert.equal(fs.existsSync(path.join(kit, 'docs')), false)
})

test('an answer is logged only with its proof', () => {
  const repo = game('proof')
  const bad = (args, re) => { const r = run(LOG, ['add', '--repo', repo, '--kit-tag', 'v0.5.0', ...args]); assert.equal(r.status, 2, r.stdout); assert.match(r.stderr, re) }
  bad(['--mechanic', 'a hand', '--answer', 'yes'], /in the kit, partly or gap/)
  bad(['--mechanic', 'a hand', '--answer', 'in the kit', '--brings', 'hand state and tests', '--evidence', 'components/card-hand/hand.ts:42: x'], /--order/)
  bad(['--mechanic', 'a hand', '--answer', 'in the kit', '--order', 'CardHand', '--brings', 'hand state and tests', '--evidence', 'components/card-hand/hand.ts:42: x'], /part:export/)
  bad(['--mechanic', 'a hand', '--answer', 'in the kit', '--order', 'card-hand:CardHand', '--brings', 'state', '--evidence', 'components/card-hand/hand.ts:42: x'], /--brings/)
  bad(['--mechanic', 'a hand', '--answer', 'in the kit', '--order', 'card-hand:CardHand', '--brings', 'hand state and tests', '--evidence', 'the README says so'], /file:line/)
  bad(['--mechanic', 'a hand', '--answer', 'partly', '--order', 'card-hand:CardHand', '--brings', 'hand state and tests', '--evidence', 'components/card-hand/hand.ts:42: x'], /--build/)
  bad(['--mechanic', 'dice on slots', '--answer', 'gap'], /--proof/)
  bad(['--mechanic', 'dice on slots', '--answer', 'gap', '--proof', 'search: dice | nearest: dice-pool | why: no slots'], /search: a; b \| nearest: <part or none> \| why: <six words or more>/)
  bad(['--mechanic', 'a hand', '--answer', 'in the kit', '--order', 'card-hand:CardHand', '--brings', 'hand state and tests', '--evidence', 'components/card-hand/hand.ts:42: x', '--kit-tag', 'latest'], /vX\.Y\.Z/)
  assert.equal(fs.existsSync(logFile(repo)), false, 'a refused answer writes nothing')
})

test('map prints the kit map for the planner and holds back while an answer needs a re-check', () => {
  const repo = game('map')
  assert.equal(run(LOG, ['add', '--repo', repo, ...HAND, '--kit-tag', 'v0.6.0', '--pull', 'v0.6.0']).status, 0)
  assert.equal(run(LOG, ['add', '--repo', repo, '--mechanic', 'dice placed on slots', '--line', 'Dice', '--answer', 'gap', '--proof', 'search: dice slots; place a die | nearest: dice-pool | why: the pool rolls and holds dice but has no slots to place them on', '--kit-tag', 'v0.6.0']).status, 0)
  assert.equal(run(LOG, ['add', '--repo', repo, '--mechanic', 'a market row that refills', '--line', 'Where the opposition comes from', '--answer', 'partly', '--order', 'market-row:refill,market-row:buy', '--brings', 'row state and refill tests', '--build', 'payment by discard', '--evidence', 'components/market-row/row.ts:10: export function refill(', '--kit-tag', 'v0.6.0']).status, 0)
  const map = run(LOG, ['map', '--repo', repo, '--kit-tag', 'v0.6.0'])
  assert.equal(map.status, 0, map.stderr + map.stdout)
  const rows = map.stdout.trim().split('\n')
  assert.equal(rows[0], '| Kit map | Answer | Order | Brings | Core action | Checked |')
  assert.equal(rows[1], '|---|---|---|---|---|---|')
  assert.equal(rows[2], '| Who the player controls: a hand of cards the player holds and plays from | in the kit | `card-hand:CardHand` | hand state, size limit, generated zone tests | play a card | kit v0.6.0; copy v0.5.0; pull v0.6.0 first |')
  assert.equal(rows[3], '| Dice: dice placed on slots | gap (steward not asked) | build-own: dice placed on slots | - | none | kit v0.6.0; copy v0.5.0 |')
  assert.equal(rows[4], '| Where the opposition comes from: a market row that refills | partly: the game builds payment by discard | `market-row:refill`, `market-row:buy` | row state and refill tests | none | kit v0.6.0; copy v0.5.0 |')
  const stale = run(LOG, ['map', '--repo', repo, '--kit-tag', 'v0.7.0'])
  assert.equal(stale.status, 3)
  assert.match(stale.stderr, /3 answer\(s\) need a re-check before the kit map goes out/)
  assert.equal(stale.stdout, '')
})

test('sample-cases draws phrases without their answers and scores the librarian against the key', () => {
  const kit = tmp('cases')
  write(kit, {
    'kit.mjs': '//\n',
    'components/card-hand/README.md': '#\n', 'components/dice-odds/README.md': '#\n', 'components/market-row/README.md': '#\n',
    'docs/search-cases.json': JSON.stringify([
      { q: 'cards held by a player', first: 'card-hand' }, { q: 'chance of a roll', first: 'dice-odds' }, { q: 'buy from a row', first: 'market-row/refill' },
      { q: 'a thing nobody built', first: 'none' }, { q: 'a candidate row', first: 'K123' }, { q: 'glow once', first: 'glow-once' },
    ]),
  })
  const misses = path.join(tmp('miss'), 'search-misses.log')
  fs.writeFileSync(misses, '2026-12-01 tokens on mat\n2026-12-02 camera hold lock pan\n2026-12-02 tokens on mat\n')
  const key = path.join(tmp('key'), 'key.json')
  const draw = run(SAMPLE, ['draw', '--kit', kit, '--n', '3', '--seed', '7', '--misses', misses, '--m', '2', '--key', key])
  assert.equal(draw.status, 0, draw.stderr + draw.stdout)
  const lines = draw.stdout.trim().split('\n')
  assert.equal(lines.filter((l) => /^\d+\. /.test(l)).length, 5, 'three cases and two distinct missed phrases')
  assert.doesNotMatch(draw.stdout, /card-hand|dice-odds|market-row/, 'the expected parts are not printed')
  const k = JSON.parse(fs.readFileSync(key, 'utf8'))
  assert.deepEqual(k.cases.map((c) => c.part).sort(), ['card-hand', 'dice-odds', 'market-row'], 'only cases whose first hit is a part of the kit')
  assert.equal(k.misses.length, 2)
  assert.equal(run(SAMPLE, ['draw', '--kit', kit, '--key', path.join(kit, 'key.json')]).status, 2, 'the key is never written into the kit')
  const answers = path.join(path.dirname(key), 'answers.txt')
  fs.writeFileSync(answers, k.cases.map((c, i) => `${c.n}. ${i === 0 ? 'engine-core' : c.part}`).join('\n') + '\n')
  const score = run(SAMPLE, ['score', '--key', key, '--answers', answers])
  assert.equal(score.status, 1)
  assert.match(score.stdout, /2 of 3 name the expected part/)
  assert.match(score.stdout, new RegExp(`MISS ${k.cases[0].n}\\. .* expected ${k.cases[0].part}, answered engine-core`))
  fs.writeFileSync(answers, k.cases.map((c) => `${c.n}. \`${c.part}:Something\` in the kit`).join('\n') + '\n')
  assert.equal(run(SAMPLE, ['score', '--key', key, '--answers', answers]).status, 0)
})
