import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { candidates, main } from './plancheck.ts';

const pyScript = fileURLToPath(new URL('./plancheck.py', import.meta.url));
const python = candidates(process.env, process.platform).find(([exe = 'python', ...args]) => {
  const r = spawnSync(exe, [...args, '--version'], { encoding: 'utf-8' });
  return r.status === 0 && /^Python 3\./.test(`${r.stdout}${r.stderr}`.trim());
});
if (python === undefined) throw new Error('Python 3 is required for plancheck tests');
const [pyExe, ...pyLead] = python as [string, ...string[]];

const made: string[] = [];
const tmp = (prefix: string): string => {
  const d = mkdtempSync(join(tmpdir(), prefix));
  made.push(d);
  return d;
};
afterAll(() => {
  for (const d of made) rmSync(d, { recursive: true, force: true });
});

const SHEET_QUESTIONS = JSON.parse(
  readFileSync(pyScript, 'utf-8').match(/^SHEET_QUESTIONS = (\[[\s\S]*?\]\])/m)![1]!,
) as [string, string][];

const SHARED_FIXED = [
  'free actions available now',
  'once-per limits',
  'what counts as a visit or a target',
  'modified costs',
  'opponent gains',
  'lasting effects',
  'triggers and their order',
  'final scoring',
  'hidden information',
];

function sheetRows(): string {
  return SHEET_QUESTIONS.map(([id, label]) => {
    if (id === 'player') return `| ${label} | One hero | \`engine-core\` |`;
    if (id === 'run-out') return `| ${label} | Coins | build-own: Stock owner |`;
    if (id === 'cards') return `| ${label} | Cards drive actions | \`card-language\` |`;
    if (id === 'content') return `| ${label} | Pack validates cards | \`card-language\` |`;
    return `| ${label} | not in this game | |`;
  }).join('\n');
}

function sharedRows(): string {
  const active =
    '| Coins `{coin}` (IX-01) | What can run out | cards | `stock.ts`: `writeCoin`; `readCoin` | E1 | C02 | none | Stock owner | `tests/stock.test.ts` | `owners.json` `coins` |';
  const absent = SHARED_FIXED.map(
    (name) =>
      `| ${name} | — | — | not in this game: nothing in this fixture modifies that value | — | — | — | — | — | — |`,
  ).join('\n');
  return `${active}\n${absent}`;
}

function buildIndexMarkdown(options: {
  workerC01?: string;
  workerC02?: string;
  workerZ01?: string;
  extraWorkers?: { batch: string; phase: string; worker: string }[];
  includeMarker?: boolean;
  includeSection12?: boolean;
  inlineBatch?: string;
} = {}): string {
  const w1 = options.workerC01 ?? 'Antigravity';
  const w2 = options.workerC02 ?? 'Gemini';
  const w3 = options.workerZ01 ?? 'agent';
  const includeMarker = options.includeMarker ?? true;
  const includeSection12 = options.includeSection12 ?? true;
  const extra = options.extraWorkers ?? [];

  const extraScenarios = extra.map((e, i) => `| SC-9${i} | RULE-01 | Extra batch ${e.batch}. |`).join('\n');
  const extraPhases = extra.map((e, i) => `#### Phase ${e.phase} — Extra\n\nSC-9${i}.\n`).join('\n');
  const extraRows = extra
    .map((e) => `| ${e.batch} | ${e.phase} | fast | 85% | ${e.worker} | src/extra.ts | check | architect | 0 | — | C02 |`)
    .join('\n');
  const extraBlocks = extra
    .map((e) => `#### Batch ${e.batch} — Extra\n\n**Phases, in order:** ${e.phase}.\nMust use: none\n`)
    .join('\n');

  const section12 = includeSection12
    ? `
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
`
    : '';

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
${sheetRows()}

| What the game builds | Words searched in the kit | Nearest kit part | Verdict | Register id or refusal |
|---|---|---|---|---|
| Stock owner | "coin stock"; "resource cap" | \`engine-core\` | game code | This fixture tracks coins in its own module; steward not asked |
| Game verbs: none | 1 clauses, 1 covered | - | - | - |

### 4.14 Shared rules

| Quantity (codes) | Game sheet line | Source kinds | Owner module: write; read | Owner phase | First user | Kit part | Build-own row | Combination test | Bypass test |
|---|---|---|---|---|---|---|---|---|---|
${sharedRows()}

### 5.14 Modifier order

| Quantity | Applied | Kit function | AR |
|---|---|---|---|
| Gain | add | \`engine-core\` | AR-001 |

## 10.4 Scenario catalogue

| ID | Rules | Expected |
|---|---|---|
| SC-01 | RULE-01 | Resolve first batch. |
| SC-02 | RULE-01 | Resolve second batch. |
| SC-03 | RULE-01 | Resolve third batch. |
${extraScenarios}

## 11. Implementation phases

### 11.2 Shared preamble

Send changed flows through e2e and heavy run. Check ar-map.md.
Coins: \`stock.ts\`: \`writeCoin\`; \`readCoin\`.

#### Phase E1 — First

SC-01. \`stock.ts\` with \`writeCoin\` and \`readCoin\`; \`tests/stock.test.ts\`; \`owners.json\` \`coins\`.

#### Phase E2 — Second

SC-02. Build llm-playtester.

#### Phase E3 — Third

SC-03. Run cards:whole-game.

${extraPhases}

### 11.4 Session plan

| Batch | Phases | Model | Confidence | Worker | Touches | Gate | Owner | Clauses | Patterns | Depends on |
|---|---|---|---|---|---|---|---|---|---|---|
| C01 | E1 | strong | 90% | ${w1} | src/a.ts | check | architect | 1 | P-01 | — |
| C02 | E2 | fast | 85% | ${w2} | src/b.ts | full | architect | 0 | — | C01 |
| Z01 | E3 | fast | 85% | ${w3} | src/c.ts | check | architect | 0 | — | C02 |
${extraRows}

${includeMarker ? '<!-- include-batches -->' : ''}
${options.inlineBatch ?? ''}
${extraBlocks}
${section12}`;
}

function createRepoWithSupport(prefix: string): { root: string; docsDir: string; kitDir: string } {
  const root = tmp(prefix);
  const docsDir = join(root, 'docs');
  const kitDir = join(root, 'kit-checkout');
  mkdirSync(join(docsDir, 'cards'), { recursive: true });
  mkdirSync(join(docsDir, 'plan-review'), { recursive: true });
  mkdirSync(join(kitDir, 'docs'), { recursive: true });
  writeFileSync(join(kitDir, 'docs', 'PLAN.md'), '| # | Batch | Size | State |\n|---|---|---|---|\n');
  writeFileSync(join(kitDir, 'kit.mjs'), '');

  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'demo-fixture', scripts: {} }));
  writeFileSync(
    join(docsDir, 'cards', 'catalogue.json'),
    JSON.stringify({
      summary: { clauses: 1 },
      patterns: [{ id: 'P-01' }],
      clauses: [{ id: 'c1#1', family: 'Action', text: 'Gain 1 {coin}.' }],
      interactions: [{ id: 'IX-01', quantity: 'Coins', clauses: ['c1#1'] }],
    }),
  );
  writeFileSync(
    join(docsDir, 'plan-review', 'kit-fit.md'),
    '| row | verdict |\n|---|---|\n| Stock owner | game code |\n',
  );
  for (const comp of ['engine-core', 'card-language', 'card-harness']) {
    mkdirSync(join(root, 'kit', comp), { recursive: true });
    writeFileSync(join(root, 'kit', comp, 'component.json'), JSON.stringify({ name: comp }));
    mkdirSync(join(kitDir, 'components', comp), { recursive: true });
    writeFileSync(join(kitDir, 'components', comp, 'README.md'), comp);
  }
  const git = (...args: string[]): void => {
    const r = spawnSync('git', ['-C', kitDir, ...args], { encoding: 'utf-8' });
    expect(r.status, r.stderr).toBe(0);
  };
  git('init');
  git('add', '-A');
  git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-m', 'v0.361.1');
  git('tag', 'v0.361.1');
  writeFileSync(
    join(root, 'kit', 'kit.lock.json'),
    JSON.stringify({
      ref: 'v0.361.1',
      commit: '0000000',
      components: {
        'engine-core': { files: {} },
        'card-language': { files: {} },
        'card-harness': { files: {} },
      },
    }),
  );
  return { root, docsDir, kitDir };
}

function runPy(target: string, ...args: string[]): { status: number | null; stdout: string; stderr: string } {
  const r = spawnSync(pyExe, [...pyLead, '-B', '-X', 'utf8', pyScript, target, ...args], {
    encoding: 'utf-8',
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1', PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
  });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

describe('K911 plan-checker Worker column & modular docs/plan/ support', () => {
  it('accepts Antigravity, Gemini, strong, fast, and agent in §11.4 Worker cell (exit 0) and rejects unknown (exit 1)', () => {
    const { docsDir, kitDir } = createRepoWithSupport('k911-worker-');
    const validPlan = join(docsDir, 'BUILD_PLAN.md');
    writeFileSync(
      validPlan,
      buildIndexMarkdown({
        workerC01: 'Antigravity',
        workerC02: 'Gemini',
        workerZ01: 'strong',
        extraWorkers: [
          { batch: 'B4', phase: 'E4', worker: 'fast' },
          { batch: 'B5', phase: 'E5', worker: 'agent' },
        ],
        inlineBatch: [
          '#### Batch C01 — First\n\n**Phases, in order:** E1.\nMust use: card-harness:cardCase\n',
          '#### Batch C02 — Second\n\n**Phases, in order:** E2.\nMust use: none\n',
          '#### Batch Z01 — Third\n\n**Phases, in order:** E3.\nMust use: none\n',
        ].join('\n'),
      }),
    );

    const passRes = runPy(validPlan, '--kit', kitDir);
    expect(passRes.status, passRes.stdout + passRes.stderr).toBe(0);
    expect(passRes.stdout).toContain('OK');
    expect(main(['--plan', validPlan, '--kit', kitDir])).toBe(0);

    const badPlan = join(docsDir, 'BAD_PLAN.md');
    writeFileSync(badPlan, readFileSync(validPlan, 'utf-8').replace('| Antigravity |', '| unknown |'));
    const failRes = runPy(badPlan, '--kit', kitDir);
    expect(failRes.status).toBe(1);
    expect(failRes.stdout).toContain("C01: 'worker' cell is empty or not understood");
    expect(main(['--plan', badPlan, '--kit', kitDir])).toBe(1);

    const emptyWorker = join(docsDir, 'EMPTY_WORKER.md');
    writeFileSync(emptyWorker, readFileSync(validPlan, 'utf-8').replace('| Antigravity |', '|  |'));
    const emptyRes = runPy(emptyWorker, '--kit', kitDir);
    expect(emptyRes.status).toBe(1);
    expect(emptyRes.stdout).toContain("C01: 'worker' cell is empty or not understood");
  });

  it('loads modular docs/plan/ (index.md + batches.json + batches/*.md) in batches.json order for full check, --batch, --packet, and --owners', () => {
    const { docsDir, kitDir } = createRepoWithSupport('k911-modular-');
    const planDir = join(docsDir, 'plan');
    const batchesDir = join(planDir, 'batches');
    mkdirSync(batchesDir, { recursive: true });

    writeFileSync(join(planDir, 'index.md'), buildIndexMarkdown());
    writeFileSync(
      join(planDir, 'batches.json'),
      JSON.stringify({ batches: [{ id: 'C02' }, { id: 'C01' }] }, null, 2),
    );
    writeFileSync(
      join(batchesDir, 'C01.md'),
      '#### Batch C01 — First cards\n\n**Phases, in order:** E1. **Confidence:** 90%.\n**Read first:** §3\nMust use: card-harness:cardCase\n',
    );
    writeFileSync(
      join(batchesDir, 'C02.md'),
      '#### Batch C02 — Second cards\n\n**Phases, in order:** E2. **Confidence:** 85%.\nMust use: none\n',
    );
    writeFileSync(
      join(batchesDir, 'Z01.md'),
      '#### Batch Z01 — Unlisted alphabetical\n\n**Phases, in order:** E3. **Confidence:** 85%.\nMust use: none\n',
    );

    const fullRes = runPy(planDir, '--kit', kitDir);
    expect(fullRes.status, fullRes.stdout + fullRes.stderr).toBe(0);
    expect(fullRes.stdout).toContain('OK');
    expect(main(['--plan', planDir, '--kit', kitDir])).toBe(0);
    expect(runPy(planDir).status).toBe(0);

    const sec114 = runPy(planDir, '--section', '11.4');
    expect(sec114.status, sec114.stderr).toBe(0);
    const posC02 = sec114.stdout.indexOf('#### Batch C02 — Second cards');
    const posC01 = sec114.stdout.indexOf('#### Batch C01 — First cards');
    const posZ01 = sec114.stdout.indexOf('#### Batch Z01 — Unlisted alphabetical');
    expect(posC02).toBeGreaterThan(-1);
    expect(posC01).toBeGreaterThan(posC02);
    expect(posZ01).toBeGreaterThan(posC01);

    const batchRes = runPy(planDir, '--batch', 'C01');
    expect(batchRes.status, batchRes.stderr).toBe(0);
    expect(batchRes.stdout).toContain('#### Batch C01 — First cards');
    expect(batchRes.stdout).toContain('Must use: card-harness:cardCase');
    expect(batchRes.stdout).toContain('§3: lines');

    const packetRes = runPy(planDir, '--batch', 'C01', '--packet');
    expect(packetRes.status, packetRes.stderr).toBe(0);
    expect(packetRes.stdout).toContain('Explicit references: complete');
    expect(packetRes.stdout).toContain('#### Batch C01 — First cards');
    expect(packetRes.stdout).toContain('- **RULE-01** Draw a card.');

    const ownersRes = runPy(planDir, '--owners');
    expect(ownersRes.status, ownersRes.stderr).toBe(0);
    expect(ownersRes.stdout).toContain('Coins: `stock.ts`: `writeCoin`; `readCoin`');

    const badWorker = join(docsDir, 'plan-bad-worker');
    const badBatches = join(badWorker, 'batches');
    mkdirSync(badBatches, { recursive: true });
    writeFileSync(join(badWorker, 'index.md'), buildIndexMarkdown({ workerC01: 'invalid-worker' }));
    writeFileSync(join(badBatches, 'C01.md'), '#### Batch C01\n\n**Phases, in order:** E1.\nMust use: card-harness:cardCase\n');
    writeFileSync(join(badBatches, 'C02.md'), '#### Batch C02\n\n**Phases, in order:** E2.\nMust use: none\n');
    writeFileSync(join(badBatches, 'Z01.md'), '#### Batch Z01\n\n**Phases, in order:** E3.\nMust use: none\n');
    const badWorkerRes = runPy(badWorker, '--kit', kitDir);
    expect(badWorkerRes.status).toBe(1);
    expect(badWorkerRes.stdout).toContain("C01: 'worker' cell is empty or not understood");
  });

  it('handles inline precedence, fallback splice positions, BUILD_PLAN.md directory resolution, sibling plan/batches, and no hardcoded local paths', () => {
    const { docsDir, kitDir } = createRepoWithSupport('k911-fallbacks-');
    const planDir = join(docsDir, 'plan');
    const batchesDir = join(planDir, 'batches');
    mkdirSync(batchesDir, { recursive: true });

    // Inline C01 overrides batches/C01.md; no <!-- include-batches --> splices before ## 12.
    writeFileSync(
      join(planDir, 'BUILD_PLAN.md'),
      buildIndexMarkdown({
        includeMarker: false,
        inlineBatch: '#### Batch C01 — Inline wins\n\n**Phases, in order:** E1.\nMust use: card-harness:cardCase\n',
      }),
    );
    writeFileSync(join(batchesDir, 'C01.md'), '#### Batch C01 — Duplicate from file\n\nSHOULD_NOT_APPEAR\n');
    writeFileSync(join(batchesDir, 'C02.md'), '#### Batch C02 — Before 12\n\n**Phases, in order:** E2.\nMust use: none\n');
    writeFileSync(join(batchesDir, 'Z01.md'), '#### Batch Z01 — Before 12\n\n**Phases, in order:** E3.\nMust use: none\n');

    const fullRes = runPy(planDir, '--kit', kitDir);
    expect(fullRes.status, fullRes.stdout + fullRes.stderr).toBe(0);
    const c01Res = runPy(planDir, '--batch', 'C01');
    expect(c01Res.status).toBe(0);
    expect(c01Res.stdout).toContain('#### Batch C01 — Inline wins');
    expect(c01Res.stdout).not.toContain('SHOULD_NOT_APPEAR');

    const sec114 = runPy(planDir, '--section', '11.4');
    expect(sec114.status).toBe(0);
    expect(sec114.stdout).toContain('#### Batch C02 — Before 12');

    // Sibling <base.parent>/plan/batches loaded when passing docs/BUILD_PLAN.md without ## 12. (EOF splice)
    const docPlan = join(docsDir, 'BUILD_PLAN.md');
    writeFileSync(
      docPlan,
      buildIndexMarkdown({
        includeMarker: false,
        includeSection12: false,
        inlineBatch: '#### Batch C01 — Inline\n\n**Phases, in order:** E1.\nMust use: card-harness:cardCase\n',
      }),
    );
    const eofRes = runPy(docPlan, '--batch', 'C02');
    expect(eofRes.status, eofRes.stderr).toBe(0);
    expect(eofRes.stdout).toContain('#### Batch C02 — Before 12');

    const pyText = readFileSync(pyScript, 'utf-8');
    expect(pyText).not.toMatch(/[A-Z]:[/\\]projects/i);
  });

  it('invalidates --packet-check when a modular batch file changes with identical byte length', () => {
    const { root, docsDir } = createRepoWithSupport('k911-packet-check-');
    const planDir = join(docsDir, 'plan');
    const batchesDir = join(planDir, 'batches');
    mkdirSync(batchesDir, { recursive: true });

    writeFileSync(join(planDir, 'index.md'), buildIndexMarkdown());
    writeFileSync(join(planDir, 'batches.json'), JSON.stringify({ batches: [{ id: 'C01' }] }));
    const c01Path = join(batchesDir, 'C01.md');
    writeFileSync(
      c01Path,
      '#### Batch C01 — First cards\n\n**Phases, in order:** E1. **Confidence:** 90%.\n**Read first:** §3\n**Touches:** `src/alpha.ts`\nMust use: card-harness:cardCase\n',
    );
    writeFileSync(join(batchesDir, 'C02.md'), '#### Batch C02\n\n**Phases, in order:** E2.\nMust use: none\n');
    writeFileSync(join(batchesDir, 'Z01.md'), '#### Batch Z01\n\n**Phases, in order:** E3.\nMust use: none\n');

    const manifestRes = runPy(planDir, '--batch', 'C01', '--packet-manifest');
    expect(manifestRes.status, manifestRes.stderr + manifestRes.stdout).toBe(0);
    const manifestPath = join(root, 'packet-manifest.json');
    writeFileSync(manifestPath, manifestRes.stdout);

    const freshCheck = runPy(planDir, '--batch', 'C01', '--packet-check', manifestPath);
    expect(freshCheck.status, freshCheck.stderr + freshCheck.stdout).toBe(0);

    // Same-byte-length edit to batches/C01.md ('alpha' -> 'bravo') must fail --packet-check (exit 1)
    writeFileSync(c01Path, readFileSync(c01Path, 'utf-8').replace('alpha', 'bravo'));
    const staleCheck = runPy(planDir, '--batch', 'C01', '--packet-check', manifestPath);
    expect(staleCheck.status).toBe(1);
    expect(staleCheck.stdout).toMatch(/stale/i);
  });

  it('fails --packet with exit 1 when an unclosed code fence appears inside a modular batch file', () => {
    const { docsDir } = createRepoWithSupport('k911-unclosed-fence-');
    const planDir = join(docsDir, 'plan');
    const batchesDir = join(planDir, 'batches');
    mkdirSync(batchesDir, { recursive: true });

    writeFileSync(join(planDir, 'index.md'), buildIndexMarkdown());
    writeFileSync(join(planDir, 'batches.json'), JSON.stringify({ batches: [{ id: 'C01' }] }));
    writeFileSync(
      join(batchesDir, 'C01.md'),
      '#### Batch C01 — First cards\n\n**Phases, in order:** E1. **Confidence:** 90%.\n**Read first:** §3\nMust use: card-harness:cardCase\n\n```ts\nconst broken = 1;\n',
    );
    writeFileSync(join(batchesDir, 'C02.md'), '#### Batch C02\n\n**Phases, in order:** E2.\nMust use: none\n');
    writeFileSync(join(batchesDir, 'Z01.md'), '#### Batch Z01\n\n**Phases, in order:** E3.\nMust use: none\n');

    const unclosedPacket = runPy(planDir, '--batch', 'C01', '--packet');
    expect(unclosedPacket.status).toBe(1);
    expect(unclosedPacket.stdout).toContain('unclosed code fence');
    expect(unclosedPacket.stdout).toContain('Explicit references: INCOMPLETE');
  });

  it('emits PROBLEM and exits 1 without traceback when given a directory missing index.md and BUILD_PLAN.md', () => {
    const { docsDir } = createRepoWithSupport('k911-empty-dir-');
    const emptyDir = join(docsDir, 'empty-plan');
    mkdirSync(emptyDir, { recursive: true });
    writeFileSync(join(emptyDir, 'notes.md'), 'Not an index.\n');

    for (const extra of [[], ['--owners'], ['--batch', 'C01']] as const) {
      const r = runPy(emptyDir, ...extra);
      expect(r.status).toBe(1);
      expect(r.stdout).toContain('PROBLEM');
      expect(`${r.stdout}${r.stderr}`).not.toContain('Traceback');
    }
    expect(main(['--plan', emptyDir])).toBe(1);
  });
});
