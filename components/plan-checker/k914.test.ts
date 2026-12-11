import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { candidates, main } from './plancheck.ts';

// K914: the kit map. Under kit.rules >= 3 the plan carries the kit librarian's answer for every game sheet line that is in the game;
// an "in the kit" or "partly" answer is an order some batch's Must use line carries, and a core action also has an Adoption line.
const pyScript = fileURLToPath(new URL('./plancheck.py', import.meta.url));
const python = candidates(process.env, process.platform).find(([exe = 'python', ...args]) => {
  const r = spawnSync(exe, [...args, '--version'], { encoding: 'utf-8' });
  return r.status === 0 && /^Python 3\./.test(`${r.stdout}${r.stderr}`.trim());
});
if (python === undefined) throw new Error('Python 3 is required for plancheck tests');
const [pyExe, ...pyLead] = python as [string, ...string[]];
const made: string[] = [];
afterAll(() => {
  for (const d of made) rmSync(d, { recursive: true, force: true });
});
const SHEET = JSON.parse(readFileSync(pyScript, 'utf-8').match(/^SHEET_QUESTIONS = (\[[\s\S]*?\]\])/m)![1]!) as [string, string][];
const label = (id: string): string => SHEET.find(([k]) => k === id)![1];
const FIXED = ['free actions available now', 'once-per limits', 'what counts as a visit or a target', 'modified costs', 'opponent gains', 'lasting effects', 'triggers and their order', 'final scoring', 'hidden information'];

const KIT_MAP = `| Kit map | Answer | Order | Brings | Core action | Checked |
|---|---|---|---|---|---|
| ${label('player')} | in the kit | \`engine-core:createGame\` | turn order, snapshots and replay tests | start a game | v0.361.1 |
| ${label('run-out')} | gap | build-own: Stock owner | - | - | v0.361.1 |
| ${label('cards')} | in the kit | \`card-harness:cardCase\` | a generated test per card clause | - | v0.361.1 |
| ${label('content')} | partly: the game adds its own fields | \`card-language:cardPack\` | pack validation with typed errors | - | librarian not asked |
`;
const BATCH_C01 = `#### Batch C01 — First

**Phases, in order:** E1.
Must use: card-harness:cardCase, engine-core:createGame, card-language:cardPack
Adoption: engine-core:createGame | start a game | a new game has one hero | tests/adoption/c01-start.test.ts
`;
const FIT = `| row | verdict |\n|---|---|\n| Stock owner | game code |\n| ${label('content')} | partly: re-checked against the catalogue, the pack covers it |\n`;

function plan(kitMap = KIT_MAP, c01 = BATCH_C01): string {
  const sheet = SHEET.map(([id, l]) =>
    id === 'player' ? `| ${l} | One hero | \`engine-core\` |`
      : id === 'run-out' ? `| ${l} | Coins | build-own: Stock owner |`
        : id === 'cards' || id === 'content' ? `| ${l} | Cards drive actions | \`card-language\` |`
          : `| ${l} | not in this game | |`).join('\n');
  const shared = ['| Coins `{coin}` (IX-01) | What can run out | cards | `stock.ts`: `writeCoin`; `readCoin` | E1 | C02 | none | Stock owner | `tests/stock.test.ts` | `owners.json` `coins` |',
    ...FIXED.map((n) => `| ${n} | — | — | not in this game: nothing in this fixture modifies that value | — | — | — | — | — | — |`)].join('\n');
  return `# Demo Game Plan

## 3. Rules specification

- **RULE-01** Draw a card.

### 4.11 Reuse map

**Kit pin:** \`kit/\`, tag v0.361.1.

| Layer | Kind | Source |
|---|---|---|
| Kernel | Pull | \`engine-core\` |
| Cards | Pull | \`card-language\` (\`cardPack\`), \`card-harness\` (\`cardCase\`) |

| Game sheet line | Answer | Kit part or build-own row |
|---|---|---|
${sheet}

${kitMap}
| What the game builds | Words searched in the kit | Nearest kit part | Verdict | Register id or refusal |
|---|---|---|---|---|
| Stock owner | "coin stock"; "resource cap" | \`engine-core\` | game code | This fixture tracks coins in its own module; steward not asked |
| Game verbs: none | 1 clauses, 1 covered | - | - | - |

### 4.14 Shared rules

| Quantity (codes) | Game sheet line | Source kinds | Owner module: write; read | Owner phase | First user | Kit part | Build-own row | Combination test | Bypass test |
|---|---|---|---|---|---|---|---|---|---|
${shared}

### 5.14 Modifier order

| Quantity | Applied | Kit function | AR |
|---|---|---|---|
| Gain | add | \`engine-core\` | AR-001 |

## 10.4 Scenario catalogue

| ID | Rules | Expected |
|---|---|---|
| SC-01 | RULE-01 | Resolve first batch. |
| SC-02 | RULE-01 | Resolve second batch. |

## 11. Implementation phases

### 11.2 Shared preamble

Send changed flows through e2e and heavy run. Check ar-map.md.
Coins: \`stock.ts\`: \`writeCoin\`; \`readCoin\`.

#### Phase E1 — First

SC-01. \`stock.ts\` with \`writeCoin\` and \`readCoin\`; \`tests/stock.test.ts\`; \`owners.json\` \`coins\`.

#### Phase E2 — Second

SC-02. Build llm-playtester. Run cards:whole-game.

### 11.4 Session plan

| Batch | Phases | Model | Confidence | Worker | Touches | Gate | Owner | Clauses | Patterns | Depends on |
|---|---|---|---|---|---|---|---|---|---|---|
| C01 | E1 | strong | 90% | agent | src/a.ts | check | architect | 1 | P-01 | — |
| C02 | E2 | fast | 85% | agent | src/b.ts | full | architect | 0 | — | C01 |

${c01}
#### Batch C02 — Second

**Phases, in order:** E2.
Must use: none

## 12. Card-language test programme

Each test uses cardCase and interaction.

| Family | Full resolve | Poor setup |
|---|---|---|
| Action | one per clause | expectNotOffered |

### 12.1 Screen-text scan

Scan text.

## 13. Definition of Done

expectNotOffered; default-off; LLM playtest; cards:check; cards:screen; cards:whole-game.

## 14. Layers

Unit, e2e, LLM playtest.
`;
}

function repo(rules: number | null, fit = FIT): { planFile: string; kitDir: string; write: (text: string) => string } {
  const root = mkdtempSync(join(tmpdir(), 'k914-'));
  made.push(root);
  const docs = join(root, 'docs'), kitDir = join(root, 'kit-checkout');
  mkdirSync(join(docs, 'cards'), { recursive: true });
  mkdirSync(join(docs, 'plan-review'), { recursive: true });
  mkdirSync(join(kitDir, 'docs'), { recursive: true });
  writeFileSync(join(kitDir, 'docs', 'PLAN.md'), '| # | Batch | Size | State |\n|---|---|---|---|\n');
  writeFileSync(join(kitDir, 'kit.mjs'), '');
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'demo-fixture', scripts: {}, ...(rules === null ? {} : { kit: { rules } }) }));
  writeFileSync(join(docs, 'cards', 'catalogue.json'), JSON.stringify({ summary: { clauses: 1 }, patterns: [{ id: 'P-01' }], clauses: [{ id: 'c1#1', family: 'Action', text: 'Gain 1 {coin}.' }], interactions: [{ id: 'IX-01', quantity: 'Coins', clauses: ['c1#1'] }] }));
  writeFileSync(join(docs, 'plan-review', 'kit-fit.md'), fit);
  const components = Object.fromEntries(['engine-core', 'card-language', 'card-harness'].map((c) => [c, { files: {} }]));
  for (const c of Object.keys(components)) {
    mkdirSync(join(root, 'kit', c), { recursive: true });
    writeFileSync(join(root, 'kit', c, 'component.json'), JSON.stringify({ name: c }));
    mkdirSync(join(kitDir, 'components', c), { recursive: true });
    writeFileSync(join(kitDir, 'components', c, 'README.md'), c);
  }
  for (const args of [['init'], ['add', '-A'], ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-m', 'v0.361.1'], ['tag', 'v0.361.1']]) {
    const r = spawnSync('git', ['-C', kitDir, ...args], { encoding: 'utf-8' });
    expect(r.status, r.stderr).toBe(0);
  }
  writeFileSync(join(root, 'kit', 'kit.lock.json'), JSON.stringify({ ref: 'v0.361.1', commit: '0000000', components }));
  const planFile = join(docs, 'BUILD_PLAN.md');
  return { planFile, kitDir, write: (text) => { writeFileSync(planFile, text); return planFile; } };
}

function run(target: string, ...args: string[]): { status: number | null; out: string } {
  const r = spawnSync(pyExe, [...pyLead, '-B', '-X', 'utf8', pyScript, target, ...args], { encoding: 'utf-8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1', PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' } });
  return { status: r.status, out: r.stdout + r.stderr };
}
const NO_MAP = "kit: the reuse map has no kit map table (a header cell names 'Kit map')";

describe('K914 plan-checker kit map (required under kit.rules >= 3)', () => {
  it('passes a complete kit map and fails a plan without one', () => {
    const { planFile, kitDir, write } = repo(3);
    write(plan());
    const ok = run(planFile, '--kit', kitDir);
    expect(ok.status, ok.out).toBe(0);
    expect(ok.out).not.toContain('kit map');
    expect(main(['--plan', planFile, '--kit', kitDir])).toBe(0);

    write(plan(''));
    const none = run(planFile, '--kit', kitDir);
    expect(none.status).toBe(1);
    expect(none.out).toContain(NO_MAP);
    expect(main(['--plan', planFile, '--kit', kitDir])).toBe(1);
    const noted = run(planFile, '--kit', kitDir, '--kit-optional');
    expect(noted.status, noted.out).toBe(0);
    expect(noted.out).toContain('NOTE ' + NO_MAP);
  });

  it('fails a game sheet line with no answer row, and a row with no usable answer', () => {
    const { planFile, kitDir, write } = repo(3);
    const cases: [string, string, string][] = [
      [`| ${label('cards')} | in the kit | \`card-harness:cardCase\` | a generated test per card clause | - | v0.361.1 |\n`, '', `kit: kit map: no row for the game sheet line '${label('cards')}'`],
      ['| in the kit | `card-harness:cardCase` |', '| probably | `card-harness:cardCase` |', `kit: kit map: row '${label('cards')}' has no answer (the cell starts with in the kit, partly or gap)`],
      ['| in the kit | `card-harness:cardCase` |', '| in the kit | the card harness |', `kit: kit map: row '${label('cards')}' is 'in the kit' but names no order (\`part:export\` in backticks)`],
      ['a generated test per card clause', 'tests', `kit: kit map: row '${label('cards')}' does not say what the part brings`],
      ['| gap | build-own: Stock owner |', '| gap | we write it |', `kit: kit map: row '${label('run-out')}' is a gap but names no build-own row`],
      ['a generated test per card clause | - | v0.361.1 |', 'a generated test per card clause | - | yes |', `kit: kit map: row '${label('cards')}' names no kit tag it was checked at (vX.Y.Z), and does not say 'librarian not asked'`],
    ];
    for (const [from, to, problem] of cases) {
      expect(KIT_MAP, from).toContain(from);
      write(plan(KIT_MAP.replace(from, to)));
      const r = run(planFile, '--kit', kitDir);
      expect(r.status, problem).toBe(1);
      expect(r.out).toContain(problem);
    }
  });

  it("fails an unresolved 'librarian not asked', resolved only by a kit-fit line with the re-checked answer", () => {
    const { planFile, kitDir, write } = repo(3, '| row | verdict |\n|---|---|\n| Stock owner | game code |\n');
    write(plan());
    const r = run(planFile, '--kit', kitDir);
    expect(r.status).toBe(1);
    expect(r.out).toContain(`kit: kit map: row '${label('content')}' says 'librarian not asked' and the kit-fit review has no line that names the row with its re-checked answer (in the kit, partly or gap)`);
  });

  it('fails an order no Must use line carries, a core action with no Adoption line, and a malformed or unordered Adoption line', () => {
    const { planFile, kitDir, write } = repo(3);
    const cases: [string, string, string][] = [
      ['Must use: card-harness:cardCase, engine-core:createGame, card-language:cardPack', 'Must use: engine-core:createGame, card-language:cardPack', "kit: kit map: row 'Cards as data': `card-harness:cardCase` is in no batch's Must use line"],
      ['Adoption: engine-core:createGame | start a game | a new game has one hero | tests/adoption/c01-start.test.ts\n', '', "kit: kit map: row 'Who the player controls' names a core action, and no batch block has an 'Adoption: <part>:<export> | <action> | <expected result> | <test file>' line for its order"],
      ['a new game has one hero | tests/adoption/c01-start.test.ts', 'a new game has one hero | src/start.ts', "is not 'Adoption: <part>:<export> | <action> | <expected result> | tests/<file>.test.ts'"],
      ['Must use: card-harness:cardCase, engine-core:createGame, card-language:cardPack\n', 'Must use: card-harness:cardCase, card-language:cardPack\n', 'kit: adoption line for engine-core:createGame: the Must use line of its batch block does not order that export'],
    ];
    for (const [from, to, problem] of cases) {
      expect(BATCH_C01, from).toContain(from);
      write(plan(KIT_MAP, BATCH_C01.replace(from, to)));
      const r = run(planFile, '--kit', kitDir);
      expect(r.status, problem).toBe(1);
      expect(r.out).toContain(problem);
    }
    // the whole part ordered (part:*) carries each of its exports
    write(plan(KIT_MAP, BATCH_C01.replace('card-harness:cardCase, engine-core:createGame', 'card-harness:*, engine-core:*')));
    const star = run(planFile, '--kit', kitDir);
    expect(star.status, star.out).toBe(0);
  });

  it('stays silent below kit.rules 3 when the plan has no kit map, and checks a kit map that is there', () => {
    for (const rules of [2, null]) {
      const { planFile, kitDir, write } = repo(rules);
      write(plan(''));
      const r = run(planFile, '--kit', kitDir);
      expect(r.status, r.out).toBe(0);
      expect(r.out).not.toContain('kit map');
      write(plan(KIT_MAP.replace('| in the kit | `card-harness:cardCase` |', '| probably | `card-harness:cardCase` |')));
      const bad = run(planFile, '--kit', kitDir);
      expect(bad.status).toBe(1);
      expect(bad.out).toContain('has no answer (the cell starts with in the kit, partly or gap)');
    }
  });
});
