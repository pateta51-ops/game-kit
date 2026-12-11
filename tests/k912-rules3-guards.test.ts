import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { verifyAdoption, type AdoptionObligation } from '../components/check-runner/adoption.ts';
import { finish, type Exec } from '../scripts/agent.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
let tmp: string;
let kitSrc: string;
let seq = 0;

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], {
    cwd,
    encoding: 'utf8',
  });

const put = (file: string, content: unknown) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content, null, 2));
};

const lanes = (...names: string[]) => ({ checkScript: 'check:chain', first: ['test'], lanes: [names] });

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-k912-'));
  kitSrc = path.join(tmp, 'kit-src');
  fs.mkdirSync(kitSrc, { recursive: true });
  git(kitSrc, 'init', '-q');
  git(kitSrc, 'config', 'core.autocrlf', 'false');
  fs.copyFileSync(path.join(ROOT, 'kit.mjs'), path.join(kitSrc, 'kit.mjs'));
  put(path.join(kitSrc, 'components/engine-core/component.json'), {
    name: 'engine-core',
    bypass: [{ id: 'raw-rng', match: 'Math\\.random\\(', hook: 'use ctx.rng' }],
  });
  put(path.join(kitSrc, 'components/plan-checker/component.json'), { name: 'plan-checker' });
  put(path.join(kitSrc, 'components/sim-pool/component.json'), { name: 'sim-pool' });
  put(path.join(kitSrc, 'components/ci-templates/component.json'), { name: 'ci-templates' });
  git(kitSrc, 'add', '-A');
  git(kitSrc, 'commit', '-qm', 'v1');
  git(kitSrc, 'tag', '-a', 'v1', '-m', 'v1');
});

afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

function kitCheck(
  pulled: string[],
  mainFiles: Record<string, unknown>,
  branchFiles?: Record<string, unknown>,
) {
  const dir = path.join(tmp, 'chk-' + String(++seq));
  fs.mkdirSync(dir, { recursive: true });
  const pull = spawnSync('node', [path.join(kitSrc, 'kit.mjs'), 'pull', kitSrc, 'v1', ...pulled], {
    cwd: dir,
    encoding: 'utf8',
  });
  expect(pull.status, pull.stderr).toBe(0);
  for (const [f, c] of Object.entries(mainFiles)) put(path.join(dir, f), c);
  if (branchFiles !== undefined) {
    git(dir, 'init', '-q', '-b', 'main');
    git(dir, 'add', '-A');
    git(dir, 'commit', '-qm', 'main');
    git(dir, 'switch', '-qc', 'work');
    for (const [f, c] of Object.entries(branchFiles)) {
      if (c === null) fs.rmSync(path.join(dir, f), { force: true });
      else put(path.join(dir, f), c);
    }
  }
  return spawnSync('node', [path.join(dir, 'kit/kit.mjs'), 'check'], { cwd: dir, encoding: 'utf8' });
}

function makeFinishRepo(
  branch: string,
  mainFiles: Record<string, unknown>,
  branchFiles: Record<string, unknown>,
): string {
  const id = 'fin-' + String(++seq);
  const bare = path.join(tmp, `${id}.git`);
  const repo = path.join(tmp, id);
  git(tmp, 'init', '-q', '--bare', '-b', 'main', bare);
  git(tmp, 'clone', '-q', bare, repo);
  for (const [f, c] of Object.entries(mainFiles)) put(path.join(repo, f), c);
  git(repo, 'add', '-A');
  git(repo, 'commit', '-qm', 'init');
  git(repo, 'push', '-q', 'origin', 'HEAD:main');
  git(repo, 'switch', '-qc', branch);
  for (const [f, c] of Object.entries(branchFiles)) put(path.join(repo, f), c);
  git(repo, 'add', '-A');
  git(repo, 'commit', '-qm', 'work');
  return repo;
}

function runFinish(repo: string, body = '', status = 0, flags: string[] = []) {
  const out: string[] = [];
  const sent: string[] = [];
  const io = { out: (l: string) => void out.push(l), err: (l: string) => void out.push(l) };
  const bf = path.join(tmp, `${path.basename(repo)}-body-${String(++seq)}.md`);
  fs.writeFileSync(bf, body);
  const exec: Exec = (c, _a, input) => (c === 'gh' ? { status: 1, output: '' } : (sent.push(input), { status, output: 'ok' }));
  const rc = finish(['--repo', repo, '--body', bf, ...flags], io, exec, false);
  return { rc, text: out.join('\n'), ran: sent.some((s) => s.includes('npm run check')), sent: sent.join('\n') };
}

const OWNER_FILE = 'src/engine/stock.ts';
const OWNER_RULE = {
  id: 'stock',
  owner: [OWNER_FILE],
  match: String.raw`state\.stock \+=`,
  hook: 'use grantStock in src/engine/stock.ts',
};
const PLAN_SINGLE = '# Plan\n\n## Batch B2: hand\n\nMust use: card-zoom:transcribe, card-hand:*\n';
const HAND_ONLY = "import { CardHand } from '../../kit/card-hand/ui'\nCardHand;\n";
const BOTH_IMPORTS = "import { transcribe } from '../../kit/card-zoom/index'\nimport { CardHand } from '../../kit/card-hand/ui'\ntranscribe; CardHand;\n";

describe('K912: kit.rules >= 3 enforcement guards (backwards-compatible with <= 2)', () => {
  describe('Guard A: no --links-optional / --shared-optional + modular plan detection', () => {
    it('fails under kit.rules 3 when plancheck passes --links-optional or --shared-optional (direct or via wrapper script)', () => {
      const linksOpt = kitCheck(['plan-checker'], {
        'docs/BUILD_PLAN.md': '# Plan\n',
        'package.json': {
          kit: { rules: 3 },
          scripts: { plancheck: 'python kit/plan-checker/plancheck.py docs/BUILD_PLAN.md --links-optional' },
        },
        'scripts/check-runner.config.json': lanes('plancheck'),
      });
      expect(linksOpt.status).toBe(1);
      expect(linksOpt.stderr).toContain(
        'plancheck script passes --links-optional or --shared-optional (disables shared-rules and interaction checks): remove the legacy flag',
      );

      const sharedOptModular = kitCheck(['plan-checker'], {
        'docs/plan/batches.json': '[]',
        'tools/plan.mjs': "spawnSync('python', ['kit/plan-checker/plancheck.py', 'docs/plan', '--shared-optional'])\n",
        'package.json': {
          kit: { rules: 3 },
          scripts: { plancheck: 'node tools/plan.mjs' },
        },
        'scripts/check-runner.config.json': lanes('plancheck'),
      });
      expect(sharedOptModular.status).toBe(1);
      expect(sharedOptModular.stderr).toContain('plancheck script passes --links-optional or --shared-optional');

      const modularMissing = kitCheck(['plan-checker'], {
        'docs/plan/index.md': '# Index\n',
        'package.json': { kit: { rules: 3 }, scripts: { test: 'vitest run' } },
        'scripts/check-runner.config.json': lanes('test'),
      });
      expect(modularMissing.status).toBe(1);
      expect(modularMissing.stderr).toContain('kit/plan-checker is pulled and docs/plan/index.md exists');
    });

    it('warns and exits 0 under kit.rules 2; passes cleanly under kit.rules 3 without legacy flags', () => {
      const warn = kitCheck(['plan-checker'], {
        'docs/BUILD_PLAN.md': '# Plan\n',
        'package.json': {
          kit: { rules: 2 },
          scripts: { plancheck: 'python kit/plan-checker/plancheck.py docs/BUILD_PLAN.md --links-optional' },
        },
        'scripts/check-runner.config.json': lanes('plancheck'),
      });
      expect(warn.status).toBe(0);
      expect(warn.stderr).toContain('warning: plancheck script passes --links-optional or --shared-optional');

      const clean = kitCheck(['plan-checker'], {
        'docs/plan/batches.json': '[]',
        'package.json': {
          kit: { rules: 3 },
          scripts: { plancheck: 'python kit/plan-checker/plancheck.py docs/plan' },
        },
        'scripts/check-runner.config.json': lanes('plancheck'),
      });
      expect(clean.status).toBe(0);
      expect(clean.stderr).toBe('');

      const unrelatedScript = kitCheck(['plan-checker'], {
        'docs/BUILD_PLAN.md': '# Plan\n',
        'package.json': {
          kit: { rules: 3 },
          scripts: {
            plancheck: 'python kit/plan-checker/plancheck.py docs/BUILD_PLAN.md',
            other: 'node tools/other.mjs --links-optional',
          },
        },
        'scripts/check-runner.config.json': lanes('plancheck', 'other'),
      });
      expect(unrelatedScript.status).toBe(0);
      expect(unrelatedScript.stderr).toBe('');

      const forwardedFlag = kitCheck(['plan-checker'], {
        'docs/BUILD_PLAN.md': '# Plan\n',
        'package.json': {
          kit: { rules: 3 },
          scripts: {
            plancheck: 'python kit/plan-checker/plancheck.py docs/BUILD_PLAN.md',
            check: 'npm run plancheck -- --links-optional',
          },
        },
        'scripts/check-runner.config.json': lanes('check'),
      });
      expect(forwardedFlag.status).toBe(1);
      expect(forwardedFlag.stderr).toContain('plancheck script passes --links-optional or --shared-optional');

      const rules2Modular = kitCheck(['plan-checker'], {
        'docs/plan/index.md': '# Index\n',
        'package.json': { kit: { rules: 2 }, scripts: { test: 'vitest run' } },
        'scripts/check-runner.config.json': lanes('test'),
      });
      expect(rules2Modular.status).toBe(0);
      expect(rules2Modular.stderr).toBe('');
    });
  });

  describe('Guard B: owners.json cannot be weakened on a branch under kit.rules >= 3', () => {
    const baseMain = {
      'package.json': { kit: { rules: 3 } },
      [OWNER_FILE]: 'export const stock = 0;\n',
      'src/engine/extra.ts': 'export const extra = 0;\n',
      'owners.json': JSON.stringify([OWNER_RULE]),
    };

    it('fails when owners.json is removed, an entry is removed, match/flags changed, or owner paths widened', () => {
      const removedFile = kitCheck(['engine-core'], baseMain, { 'owners.json': null });
      expect(removedFile.status).toBe(1);
      expect(removedFile.stderr).toContain('owners.json was removed on this branch: restore it');

      const removedEntry = kitCheck(['engine-core'], baseMain, { 'owners.json': '[]' });
      expect(removedEntry.status).toBe(1);
      expect(removedEntry.stderr).toContain('owners.json entry "stock" was removed on this branch');

      const changedMatch = kitCheck(['engine-core'], baseMain, {
        'owners.json': JSON.stringify([{ ...OWNER_RULE, match: 'never_matches' }]),
      });
      expect(changedMatch.status).toBe(1);
      expect(changedMatch.stderr).toContain('owners.json entry "stock" changed match or flags on this branch');

      const changedFlags = kitCheck(['engine-core'], baseMain, {
        'owners.json': JSON.stringify([{ ...OWNER_RULE, flags: 'i' }]),
      });
      expect(changedFlags.status).toBe(1);
      expect(changedFlags.stderr).toContain('owners.json entry "stock" changed match or flags on this branch');

      const widenedFile = kitCheck(['engine-core'], baseMain, {
        'owners.json': JSON.stringify([{ ...OWNER_RULE, owner: [OWNER_FILE, 'src/engine/extra.ts'] }]),
      });
      expect(widenedFile.status).toBe(1);
      expect(widenedFile.stderr).toContain('owners.json entry "stock" widened owner paths on this branch');

      const widenedFolder = kitCheck(['engine-core'], baseMain, {
        'owners.json': JSON.stringify([{ ...OWNER_RULE, owner: ['src/engine/'] }]),
      });
      expect(widenedFolder.status).toBe(1);
      expect(widenedFolder.stderr).toContain('owners.json entry "stock" widened owner paths on this branch');
    });

    it('passes when adding a new entry or narrowing owners; remains unconstrained under kit.rules 2', () => {
      const tightened = kitCheck(
        ['engine-core'],
        {
          ...baseMain,
          'owners.json': JSON.stringify([{ ...OWNER_RULE, owner: [OWNER_FILE, 'src/engine/extra.ts'] }]),
        },
        {
          'owners.json': JSON.stringify([
            OWNER_RULE,
            { id: 'extra', owner: ['src/engine/extra.ts'], match: 'state\\.extra \\+=', hook: 'use setExtra' },
          ]),
        },
      );
      expect(tightened.status).toBe(0);
      expect(tightened.stderr).toBe('');

      const rules2 = kitCheck(
        ['engine-core'],
        { ...baseMain, 'package.json': { kit: { rules: 2 } } },
        { 'owners.json': '[]' },
      );
      expect(rules2.status).toBe(0);
      expect(rules2.stderr).toBe('');

      const narrowedFolderToFile = kitCheck(
        ['engine-core'],
        {
          ...baseMain,
          'src/engine/sub/nested.ts': 'export const n = 0;\n',
          'owners.json': JSON.stringify([{ ...OWNER_RULE, owner: ['src/engine/'] }]),
        },
        {
          'owners.json': JSON.stringify([{ ...OWNER_RULE, owner: [OWNER_FILE, 'src/engine/sub/'] }]),
        },
      );
      expect(narrowedFolderToFile.status).toBe(0);
      expect(narrowedFolderToFile.stderr).toBe('');

      const siblingDirRejected = kitCheck(
        ['engine-core'],
        {
          ...baseMain,
          'src/engine-extra/stock.ts': 'export const s = 0;\n',
          'owners.json': JSON.stringify([{ ...OWNER_RULE, owner: ['src/engine/'] }]),
        },
        {
          'owners.json': JSON.stringify([{ ...OWNER_RULE, owner: ['src/engine-extra/stock.ts'] }]),
        },
      );
      expect(siblingDirRejected.status).toBe(1);
      expect(siblingDirRejected.stderr).toContain('owners.json entry "stock" widened owner paths on this branch');
    });
  });

  describe('Guard C: kit-allow ceiling and anti-raise under kit.rules >= 3', () => {
    const allowedSrc = {
      [OWNER_FILE]: 'export const s = 0;\n',
      'owners.json': JSON.stringify([OWNER_RULE]),
      'src/turn.ts': 'state.stock += 1; // kit-allow stock: init\n',
    };

    it('fails when kit-allow count exceeds default cap (0) or when maxKitAllows is raised on branch', () => {
      const overDefault = kitCheck(['engine-core'], {
        'package.json': { kit: { rules: 3 } },
        ...allowedSrc,
      });
      expect(overDefault.status).toBe(1);
      expect(overDefault.stderr).toContain('src/ has 1 kit-allow bypass(es), exceeding kit.maxKitAllows (0): src/turn.ts:1 stock');

      const compBypass = kitCheck(['engine-core'], {
        'package.json': { kit: { rules: 3 } },
        'src/roll.ts': "import { rng } from '../kit/engine-core/index';\nexport const r = () => Math.random(); // kit-allow raw-rng: test\n",
      });
      expect(compBypass.status).toBe(1);
      expect(compBypass.stderr).toContain('src/ has 1 kit-allow bypass(es), exceeding kit.maxKitAllows (0): src/roll.ts:2 raw-rng');

      const raised = kitCheck(
        ['engine-core'],
        { 'package.json': { kit: { rules: 3, maxKitAllows: 1 } }, ...allowedSrc },
        {
          'package.json': { kit: { rules: 3, maxKitAllows: 2 } },
          'src/turn.ts': 'state.stock += 1; // kit-allow stock: init\nstate.stock += 2; // kit-allow stock: second\n',
        },
      );
      expect(raised.status).toBe(1);
      expect(raised.stderr).toContain('kit.maxKitAllows raised from 1 to 2 on this branch: restore it in package.json');
      expect(raised.stderr).toContain('src/ has 2 kit-allow bypass(es), exceeding kit.maxKitAllows (1)');

      for (const badVal of [-1, 1.5, '2']) {
        const malformed = kitCheck(['engine-core'], {
          'package.json': { kit: { rules: 3, maxKitAllows: badVal } },
        });
        expect(malformed.status, `expected maxKitAllows=${String(badVal)} to fail`).toBe(1);
        expect(malformed.stderr).toContain('package.json kit.maxKitAllows must be a non-negative integer');
      }
    });

    it('passes within cap or when lowering cap; leaves kit.rules 2 unchanged', () => {
      const ok = kitCheck(
        ['engine-core'],
        { 'package.json': { kit: { rules: 3, maxKitAllows: 2 } }, ...allowedSrc },
        { 'package.json': { kit: { rules: 3, maxKitAllows: 1 } } },
      );
      expect(ok.status).toBe(0);
      expect(ok.stderr).toBe('');

      const rules2 = kitCheck(['engine-core'], {
        'package.json': { kit: { rules: 2 } },
        ...allowedSrc,
      });
      expect(rules2.status).toBe(0);
      expect(rules2.stderr).toBe('');
    });
  });

  describe('Guard D: ci.config.json gate.simScript when sim-pool is pulled', () => {
    it('fails under kit.rules 3 when gate.simScript is missing, unknown, or a shell no-op', () => {
      const missing = kitCheck(['sim-pool'], {
        'package.json': { kit: { rules: 3 }, scripts: { test: 'vitest run' } },
        'ci.config.json': { repo: 'acme/widget', runnerLabel: 'widget', gate: {} },
      });
      expect(missing.status).toBe(1);
      expect(missing.stderr).toContain('kit/sim-pool is pulled: set ci.config.json gate.simScript to a working npm script in package.json');

      const unknownScript = kitCheck(['sim-pool'], {
        'package.json': { kit: { rules: 3 }, scripts: { test: 'vitest run' } },
        'ci.config.json': { repo: 'acme/widget', runnerLabel: 'widget', gate: { simScript: 'sim:smoke' } },
      });
      expect(unknownScript.status).toBe(1);
      expect(unknownScript.stderr).toContain('kit/sim-pool is pulled: set ci.config.json gate.simScript');

      for (const noopCmd of ['true', 'true # skip', ':', ': noop', 'echo ok', "printf 'ok\\n'", 'exit 0', '', 'npm run helper', 'npm run -s helper', 'npm run-script --silent helper2']) {
        const noop = kitCheck(['sim-pool'], {
          'package.json': { kit: { rules: 3 }, scripts: { 'sim:smoke': noopCmd, helper: 'echo fake', helper2: ': noop' } },
          'ci.config.json': { repo: 'acme/widget', runnerLabel: 'widget', gate: { simScript: 'sim:smoke' } },
        });
        expect(noop.status, `expected noop "${noopCmd}" to fail`).toBe(1);
        expect(noop.stderr).toContain('kit/sim-pool is pulled: set ci.config.json gate.simScript');
      }

      const missingCiCfg = kitCheck(['sim-pool', 'ci-templates'], {
        'package.json': { kit: { rules: 3 }, scripts: { 'sim:smoke': 'node scripts/sim.mjs' } },
      });
      expect(missingCiCfg.status).toBe(1);
      expect(missingCiCfg.stderr).toContain('ci.config.json is missing while sim-pool and ci-templates are pulled');

      const rules2MissingCiCfg = kitCheck(['sim-pool', 'ci-templates'], {
        'package.json': { kit: { rules: 2 }, scripts: { 'sim:smoke': 'node scripts/sim.mjs' } },
      });
      expect(rules2MissingCiCfg.status).toBe(0);
      expect(rules2MissingCiCfg.stderr).toBe('');
    });

    it('warns under kit.rules 2 and passes under kit.rules 3 when wired to a real script', () => {
      const warn = kitCheck(['sim-pool'], {
        'package.json': { kit: { rules: 2 }, scripts: {} },
        'ci.config.json': { repo: 'acme/widget', runnerLabel: 'widget', gate: {} },
      });
      expect(warn.status).toBe(0);
      expect(warn.stderr).toContain('warning: kit/sim-pool is pulled: set ci.config.json gate.simScript');

      const ok = kitCheck(['sim-pool'], {
        'package.json': { kit: { rules: 3 }, scripts: { 'sim:smoke': 'node scripts/sim.mjs' } },
        'ci.config.json': { repo: 'acme/widget', runnerLabel: 'widget', gate: { simScript: 'sim:smoke' } },
      });
      expect(ok.status).toBe(0);
      expect(ok.stderr).toBe('');
    });
  });

  describe('Guard E: no self-typed Waived: in PR body under kit.rules >= 3 + modular plan support', () => {
    it('rejects uncommitted PR-body waivers (including waivers.json added only on the worker branch) under kit.rules 3', () => {
      const repo = makeFinishRepo(
        'batch/b2-hand',
        { 'package.json': { kit: { rules: 3 } }, 'docs/BUILD_PLAN.md': PLAN_SINGLE, 'src/engine/a.ts': '' },
        {
          'src/engine/a.ts': HAND_ONLY,
          'docs/waivers.json': [{ batch: 'B2', target: 'card-zoom', by: 'architect', why: 'self-added on branch' }],
        },
      );
      const r = runFinish(repo, 'Waived: card-zoom | architect | skipped in PR body\n');
      expect(r.rc).toBe(1);
      expect(r.ran).toBe(false);
      expect(r.text).toContain(
        'waiver for card-zoom is not committed on main (docs/waivers.json or committed batch block); a worker PR body cannot self-waive Must use orders',
      );
      expect(r.text).toContain('ORDERS 1/2 missing: card-zoom (transcribe)');
    });

    it('accepts waivers committed on main via docs/waivers.json (array or { waivers }) or committed batch block (single-file or modular)', () => {
      const fromArray = makeFinishRepo(
        'antigravity/b2-hand',
        {
          'package.json': { kit: { rules: 3 } },
          'docs/plan/batches/B2.md': PLAN_SINGLE,
          'docs/waivers.json': [{ batch: 'b2', target: 'card-zoom:transcribe', by: 'architect', why: 'next batch' }],
          'src/engine/a.ts': '',
        },
        { 'src/engine/a.ts': HAND_ONLY },
      );
      const r1 = runFinish(fromArray, 'Waived: card-zoom:transcribe | architect | next batch\n');
      expect(r1.rc).toBe(0);
      expect(r1.text).toContain('ORDERS 2/2');

      const fromObj = makeFinishRepo(
        'gemini/b2-hand',
        {
          'package.json': { kit: { rules: 3 } },
          'docs/plan/batches/B2.md': PLAN_SINGLE,
          'docs/waivers.json': { waivers: [{ target: 'card-zoom:*', by: 'planner', why: 'global' }] },
          'src/engine/a.ts': '',
        },
        { 'src/engine/a.ts': HAND_ONLY },
      );
      const r2 = runFinish(fromObj, 'Waived: card-zoom | architect | global\n');
      expect(r2.rc).toBe(0);
      expect(r2.text).toContain('ORDERS 2/2');

      const fromBlock = makeFinishRepo(
        'fix/b2-hand',
        {
          'package.json': { kit: { rules: 3 } },
          'docs/plan/batches/B2.md': PLAN_SINGLE + 'Waived: card-zoom:transcribe | architect | deferred in plan\n',
          'src/engine/a.ts': '',
        },
        { 'src/engine/a.ts': HAND_ONLY },
      );
      const r3 = runFinish(fromBlock, 'Waived: card-zoom:transcribe | architect | deferred in plan\n');
      expect(r3.rc).toBe(0);
      expect(r3.text).toContain('ORDERS 2/2');

      const fromIndexPlanner = makeFinishRepo(
        'batch/b2-hand',
        {
          'package.json': { kit: { rules: 3 } },
          'docs/plan/index.md': PLAN_SINGLE + 'Waived: card-zoom:transcribe | planner | deferred by planner\n',
          'src/engine/a.ts': '',
        },
        { 'src/engine/a.ts': HAND_ONLY },
      );
      const r4 = runFinish(fromIndexPlanner, '');
      expect(r4.rc).toBe(0);
      expect(r4.text).toContain('ORDERS 2/2');

      const indexMissingImport = makeFinishRepo(
        'batch/b2-hand',
        {
          'package.json': { kit: { rules: 3 } },
          'docs/plan/index.md': PLAN_SINGLE,
          'src/engine/a.ts': '',
        },
        { 'src/engine/a.ts': HAND_ONLY },
      );
      const r5 = runFinish(indexMissingImport, '');
      expect(r5.rc).toBe(1);
      expect(r5.text).toContain('docs/plan/index.md, Batch b2');
    });

    it('rejects wrong-batch, worker-authored, or narrowed waivers; preserves PR-body waivers under kit.rules 2', () => {
      const wrongBatch = makeFinishRepo(
        'batch/b2-hand',
        {
          'package.json': { kit: { rules: 3 } },
          'docs/BUILD_PLAN.md': PLAN_SINGLE,
          'docs/waivers.json': [
            { batch: 'B1', target: 'card-zoom', by: 'architect', why: 'other batch' },
            { batch: 'B2', target: 'card-zoom', by: 'worker', why: 'not allowed' },
          ],
          'src/engine/a.ts': '',
        },
        { 'src/engine/a.ts': HAND_ONLY },
      );
      const rBad = runFinish(wrongBatch, 'Waived: card-zoom | architect | trying\n');
      expect(rBad.rc).toBe(1);
      expect(rBad.text).toContain('waiver for card-zoom is not committed on main');

      const widenedTarget = makeFinishRepo(
        'batch/b2-hand',
        {
          'package.json': { kit: { rules: 3 } },
          'docs/BUILD_PLAN.md': PLAN_SINGLE,
          'docs/waivers.json': [{ batch: 'B2', target: 'card-zoom:transcribe', by: 'architect', why: 'only one export' }],
          'src/engine/a.ts': '',
        },
        { 'src/engine/a.ts': HAND_ONLY },
      );
      const rWide = runFinish(widenedTarget, 'Waived: card-zoom | architect | widening\n');
      expect(rWide.rc).toBe(1);
      expect(rWide.text).toContain('waiver for card-zoom is not committed on main');

      const rules2 = makeFinishRepo(
        'batch/b2-hand',
        { 'package.json': { kit: { rules: 2 } }, 'docs/BUILD_PLAN.md': PLAN_SINGLE, 'src/engine/a.ts': '' },
        { 'src/engine/a.ts': HAND_ONLY },
      );
      const r2 = runFinish(rules2, 'Waived: card-zoom | architect | legacy rules 2\n');
      expect(r2.rc).toBe(0);
      expect(r2.text).toContain('ORDERS 2/2');
    });
  });

  describe('Guard F: no branch-name dodge under kit.rules >= 3 when code files changed', () => {
    it('fails under kit.rules 3 when a non-batch branch modifies src/, tests/, content/, or scripts/', () => {
      for (const file of ['src/engine/a.ts', 'tests/a.test.ts', 'content/cards.json', 'scripts/gen.mjs']) {
        const repo = makeFinishRepo(
          'chore/dodge-plan',
          {
            'package.json': { kit: { rules: 3 } },
            'docs/plan/batches/B2.md': PLAN_SINGLE,
            'src/engine/a.ts': '',
          },
          { [file]: 'const x = 1;\n' },
        );
        const r = runFinish(repo, '');
        expect(r.rc, `expected ${file} on non-batch branch to fail`).toBe(1);
        expect(r.ran).toBe(false);
        expect(r.text).toContain("the build plan's Must use orders were not checked:");
        expect(r.text).toContain('(kit.rules >= 3 requires a batch branch for code changes)');
      }

      for (const fakeBranch of ['fix/dodge-plan', 'batch/b99-fake']) {
        const repo = makeFinishRepo(
          fakeBranch,
          {
            'package.json': { kit: { rules: 3 } },
            'docs/BUILD_PLAN.md': PLAN_SINGLE,
            'src/engine/a.ts': '',
          },
          { 'src/engine/a.ts': 'const x = 1;\n' },
        );
        const r = runFinish(repo, '');
        expect(r.rc, `expected unmatched branch ${fakeBranch} to fail`).toBe(1);
        expect(r.ran).toBe(false);
        expect(r.text).toContain('which has no matching Batch block in docs/BUILD_PLAN.md');
        expect(r.text).toContain('(kit.rules >= 3 requires a batch branch for code changes)');
      }
    });

    it('keeps docs-only changes on non-batch branches as a warning under kit.rules 3, and preserves warning for code under kit.rules 2', () => {
      const docsOnly = makeFinishRepo(
        'docs/typo-fix',
        { 'package.json': { kit: { rules: 3 } }, 'docs/BUILD_PLAN.md': PLAN_SINGLE, 'docs/notes.md': 'old\n' },
        { 'docs/notes.md': 'new\n' },
      );
      const rDocs = runFinish(docsOnly, '');
      expect(rDocs.rc).toBe(0);
      expect(rDocs.ran).toBe(true);
      expect(rDocs.text).toContain("warning: the build plan's Must use orders were not checked:");

      const unmatchedDocs = makeFinishRepo(
        'fix/docs-typo',
        { 'package.json': { kit: { rules: 3 } }, 'docs/BUILD_PLAN.md': PLAN_SINGLE, 'docs/notes.md': 'old\n' },
        { 'docs/notes.md': 'new\n' },
      );
      const rUnmatchedDocs = runFinish(unmatchedDocs, '');
      expect(rUnmatchedDocs.rc).toBe(0);
      expect(rUnmatchedDocs.ran).toBe(true);
      expect(rUnmatchedDocs.text).toContain('which has no matching Batch block in docs/BUILD_PLAN.md');

      const rules2Unmatched = makeFinishRepo(
        'batch/b99-fake',
        { 'package.json': { kit: { rules: 2 } }, 'docs/BUILD_PLAN.md': PLAN_SINGLE, 'src/engine/a.ts': '' },
        { 'src/engine/a.ts': HAND_ONLY },
      );
      const r2u = runFinish(rules2Unmatched, '');
      expect(r2u.rc).toBe(0);
      expect(r2u.text).not.toContain('warning:');

      const rules2Code = makeFinishRepo(
        'chore/dodge-plan',
        { 'package.json': { kit: { rules: 2 } }, 'docs/BUILD_PLAN.md': PLAN_SINGLE, 'src/engine/a.ts': '' },
        { 'src/engine/a.ts': BOTH_IMPORTS },
      );
      const r2 = runFinish(rules2Code, '');
      expect(r2.rc).toBe(0);
      expect(r2.ran).toBe(true);
      expect(r2.text).toContain("warning: the build plan's Must use orders were not checked:");
    });
  });
});

describe('K914: kit-first guards under kit.rules >= 3 (backwards-compatible with <= 2)', () => {
  describe('Guard G: no --kit-optional / --cards-optional / --depth-optional', () => {
    const game = (rules: number, scripts: Record<string, string>, ...lane: string[]) =>
      kitCheck(['plan-checker'], {
        'docs/BUILD_PLAN.md': '# Plan\n',
        'package.json': { kit: { rules }, scripts },
        'scripts/check-runner.config.json': lanes(...lane),
      });
    const MSG = 'plancheck script passes --kit-optional, --cards-optional or --depth-optional';

    it('fails under kit.rules 3 for each flag, direct or forwarded through npm run', () => {
      for (const flag of ['--kit-optional', '--cards-optional', '--depth-optional']) {
        const direct = game(3, { plancheck: `python kit/plan-checker/plancheck.py docs/BUILD_PLAN.md ${flag}` }, 'plancheck');
        expect(direct.status, flag).toBe(1);
        expect(direct.stderr).toContain(MSG);
      }
      const forwarded = game(
        3,
        { plancheck: 'python kit/plan-checker/plancheck.py docs/BUILD_PLAN.md', check: 'npm run plancheck -- --kit-optional' },
        'check',
      );
      expect(forwarded.status).toBe(1);
      expect(forwarded.stderr).toContain(MSG);
    });

    it('stays silent under kit.rules 2, and under kit.rules 3 for another script or a longer flag name', () => {
      const rules2 = game(2, { plancheck: 'python kit/plan-checker/plancheck.py docs/BUILD_PLAN.md --kit-optional --cards-optional --depth-optional' }, 'plancheck');
      expect(rules2.status).toBe(0);
      expect(rules2.stderr).toBe('');

      const other = game(
        3,
        { plancheck: 'python kit/plan-checker/plancheck.py docs/BUILD_PLAN.md', other: 'node tools/other.mjs --kit-optional' },
        'plancheck',
        'other',
      );
      expect(other.status).toBe(0);
      expect(other.stderr).toBe('');

      const longer = game(3, { plancheck: 'python kit/plan-checker/plancheck.py docs/BUILD_PLAN.md --kit-optional-notes x' }, 'plancheck');
      expect(longer.status).toBe(0);
      expect(longer.stderr).toBe('');
    });
  });

  describe('Guard H: a Must use part is imported in a file the batch itself changed', () => {
    const PLAN = '# Plan\n\n## Batch B2: hand\n\nMust use: card-hand:CardHand\n';
    const onMain = (rules: number, extra: Record<string, unknown> = {}) => ({
      'package.json': { kit: { rules } },
      'docs/BUILD_PLAN.md': PLAN,
      'src/engine/earlier.ts': HAND_ONLY,
      'src/engine/other.ts': 'export const o = 0;\n',
      ...extra,
    });

    it('fails under kit.rules 3 when the batch only touches unrelated files (an earlier batch holds the import)', () => {
      const repo = makeFinishRepo('batch/b2-hand', onMain(3), { 'src/engine/other.ts': 'export const o = 1;\n' });
      const r = runFinish(repo, '');
      expect(r.rc).toBe(1);
      expect(r.ran).toBe(false);
      expect(r.text).toContain('must use: card-hand (CardHand) is imported under src/, but in no file this branch changed');
      expect(r.text).toContain('ORDERS 0/1 missing: card-hand (CardHand)');
    });

    it('passes when a changed file imports it, with a waiver committed on main, and on a fix/ branch; kit.rules 2 is unchanged', () => {
      const own = runFinish(makeFinishRepo('batch/b2-hand', onMain(3), { 'src/engine/other.ts': HAND_ONLY }), '');
      expect(own.rc, own.text).toBe(0);
      expect(own.text).toContain('ORDERS 1/1');

      const waived = runFinish(
        makeFinishRepo(
          'batch/b2-hand',
          onMain(3, { 'docs/waivers.json': [{ batch: 'B2', target: 'card-hand:CardHand', by: 'architect', why: 'used through the hand adapter' }] }),
          { 'src/engine/other.ts': 'export const o = 1;\n' },
        ),
        '',
      );
      expect(waived.rc, waived.text).toBe(0);

      const fix = runFinish(makeFinishRepo('fix/b2-typo', onMain(3), { 'src/engine/other.ts': 'export const o = 1;\n' }), '');
      expect(fix.rc, fix.text).toBe(0);
      expect(fix.text).toContain('ORDERS 1/1');

      const rules2 = runFinish(makeFinishRepo('batch/b2-hand', onMain(2), { 'src/engine/other.ts': 'export const o = 1;\n' }), '');
      expect(rules2.rc, rules2.text).toBe(0);
      expect(rules2.text).toContain('ORDERS 1/1');
    });
  });

  describe('Guard I: an adoption row needs its verifyAdoption test, unchanged from main', () => {
    const TEST = 'tests/adoption/b2-hand.test.ts';
    const SPEC = "import { verifyAdoption } from '../../kit/check-runner/adoption.ts'\nverifyAdoption({ adoption: { export: 'CardHand' } }, {})\n";
    const PLAN = `# Plan\n\n## Batch B2: hand\n\nMust use: card-hand:CardHand\nAdoption: card-hand:CardHand | play a card from hand | the card leaves the hand and enters play | ${TEST}\n`;
    const onMain = (rules: number, extra: Record<string, unknown> = {}) => ({
      'package.json': { kit: { rules } },
      'docs/BUILD_PLAN.md': PLAN,
      'src/engine/a.ts': '',
      ...extra,
    });

    it('fails under kit.rules 3 without the test on main, without the rename, or when the branch edits it', () => {
      const notOnMain = runFinish(makeFinishRepo('batch/b2-hand', onMain(3), { 'src/engine/a.ts': HAND_ONLY, [TEST]: SPEC }), '');
      expect(notOnMain.rc).toBe(1);
      expect(notOnMain.ran).toBe(false);
      expect(notOnMain.text).toContain(`${TEST}.pending is not committed on main`);

      const notRenamed = runFinish(makeFinishRepo('batch/b2-hand', onMain(3, { [TEST + '.pending']: SPEC }), { 'src/engine/a.ts': HAND_ONLY }), '');
      expect(notRenamed.rc).toBe(1);
      expect(notRenamed.text).toContain(`${TEST} is missing`);

      const edited = runFinish(
        makeFinishRepo('batch/b2-hand', onMain(3, { [TEST + '.pending']: SPEC }), { 'src/engine/a.ts': HAND_ONLY, [TEST]: SPEC + '// relaxed\n' }),
        '',
      );
      expect(edited.rc).toBe(1);
      expect(edited.ran).toBe(false);
      expect(edited.text).toContain(`${TEST} differs from the copy committed on main`);

      const landedThenEdited = runFinish(
        makeFinishRepo('fix/b2-hand-2', onMain(3, { [TEST]: SPEC, 'src/engine/b.ts': HAND_ONLY }), { [TEST]: SPEC + '// relaxed\n' }),
        '',
      );
      expect(landedThenEdited.rc).toBe(1);
      expect(landedThenEdited.text).toContain(`${TEST} differs from the copy committed on main`);

      const notATest = runFinish(
        makeFinishRepo('batch/b2-hand', onMain(3, { [TEST + '.pending']: 'export {}\n' }), { 'src/engine/a.ts': HAND_ONLY, [TEST]: 'export {}\n' }),
        '',
      );
      expect(notATest.rc).toBe(1);
      expect(notATest.text).toContain(`${TEST} does not call verifyAdoption and name the export 'CardHand' in quotes`);
    });

    it('fails a malformed row and a row for an export the batch does not order', () => {
      const bad = PLAN.replace(` | ${TEST}`, '');
      const malformed = runFinish(makeFinishRepo('batch/b2-hand', onMain(3, { 'docs/BUILD_PLAN.md': bad }), { 'src/engine/a.ts': HAND_ONLY }), '');
      expect(malformed.rc).toBe(1);
      expect(malformed.text).toContain('is not "Adoption: <part>:<export> | <action> | <expected result> | tests/<file>.test.ts"');

      const other = PLAN.replace('Adoption: card-hand:CardHand', 'Adoption: card-zoom:transcribe');
      const unordered = runFinish(makeFinishRepo('batch/b2-hand', onMain(3, { 'docs/BUILD_PLAN.md': other }), { 'src/engine/a.ts': HAND_ONLY }), '');
      expect(unordered.rc).toBe(1);
      expect(unordered.text).toContain("names an export the batch's Must use line does not order");
    });

    it('runs the renamed, unchanged test after the check and fails when it fails; kit.rules 2 is unchanged', () => {
      const files = { 'src/engine/a.ts': HAND_ONLY, [TEST]: SPEC };
      const ok = runFinish(makeFinishRepo('batch/b2-hand', onMain(3, { [TEST + '.pending']: SPEC }), files), '');
      expect(ok.rc, ok.text).toBe(0);
      expect(ok.sent).toContain(`npm run check && npx vitest run ${TEST}`);
      expect(ok.text).toContain(`ADOPTION: runs 1 test (${TEST})`);
      // a row imported from the acceptance definition passes too, as long as the test names the export
      const IMPORTED = "import { verifyAdoption } from '../../kit/check-runner/adoption.ts'\nimport acceptance from '../../acceptance.json'\nverifyAdoption(acceptance.componentObservations.find((r) => r.adoption?.export === \"CardHand\"), {})\n";
      const imported = runFinish(makeFinishRepo('batch/b2-hand', onMain(3, { [TEST + '.pending']: IMPORTED }), { 'src/engine/a.ts': HAND_ONLY, [TEST]: IMPORTED }), '');
      expect(imported.rc, imported.text).toBe(0);

      const red = runFinish(makeFinishRepo('batch/b2-hand', onMain(3, { [TEST + '.pending']: SPEC }), files), '', 1);
      expect(red.rc).toBe(1);

      const rules2 = runFinish(makeFinishRepo('batch/b2-hand', onMain(2), { 'src/engine/a.ts': HAND_ONLY }), '');
      expect(rules2.rc, rules2.text).toBe(0);
      expect(rules2.sent).not.toContain('npx vitest run');
    });

    it('the test such a row names fails a batch that imports the part but never calls it in the action', async () => {
      const row: AdoptionObligation = {
        id: 'play-card', component: 'card-hand', script: 'test', behavior: 'Playing a card moves it with the kit operation.', consumerKind: 'production',
        adoption: { export: 'CardHand', entry: 'src/engine/api.ts', owner: 'src/engine/hand.ts', operation: 'move the played card', callPath: ['playCard', 'moveCard'], scenario: 'play one card', negativeControl: 'manual array splice', batch: 'B2', status: 'required' },
      };
      const moveCard = (hand: string[], play: string[], id: string) => ({ hand: hand.filter((c) => c !== id), play: [...play, id] });
      const manual = () => ({ hand: ['b'], play: ['a'] });
      const run = (action: (op: typeof moveCard) => () => { hand: string[]; play: string[] }) =>
        verifyAdoption(row, {
          actual: moveCard,
          substitute: (hand, play) => ({ hand, play }),
          prepare: action,
          bypass: () => manual,
          expected: { hand: ['b'], play: ['a'] },
          validate: (o) => (Array.isArray(o.hand) && Array.isArray(o.play) ? [] : ['hand and play must be lists']),
        });

      const calls = await run((op) => () => op(['a', 'b'], [], 'a'));
      expect(calls.status).toBe('verified');

      // the worker's action holds the import and gets the right visible result, with its own code
      const importOnly = await run(() => manual);
      expect(importOnly.status).toBe('failed');
      expect(importOnly.problems).toContain('baseline bypassed the required operation during the action');
    });
  });

  describe('finish --orders-only: the orders checks alone at a PR head', () => {
    it('prints "orders passed" without running anything, fails like finish, and refuses --check', () => {
      const main = { 'package.json': { kit: { rules: 3 } }, 'docs/BUILD_PLAN.md': PLAN_SINGLE, 'src/engine/a.ts': '' };
      const ok = runFinish(makeFinishRepo('batch/b2-hand', main, { 'src/engine/a.ts': BOTH_IMPORTS }), '', 0, ['--orders-only']);
      expect(ok.rc, ok.text).toBe(0);
      expect(ok.sent).toBe('');
      expect(ok.text).toMatch(/^orders passed [0-9a-f]{40} \(batch\/b2-hand; nothing was run\)\nORDERS 2\/2$/);
      expect(ok.text).not.toMatch(/\bPASS\s+[0-9a-f]{7,40}\b/);

      const missing = runFinish(makeFinishRepo('batch/b2-hand', main, { 'src/engine/a.ts': HAND_ONLY }), '', 0, ['--orders-only']);
      expect(missing.rc).toBe(1);
      expect(missing.sent).toBe('');
      expect(missing.text).toContain('ORDERS 1/2 missing: card-zoom (transcribe)');

      const withCheck = runFinish(makeFinishRepo('batch/b2-hand', main, { 'src/engine/a.ts': BOTH_IMPORTS }), '', 0, ['--orders-only', '--check', 'npm test']);
      expect(withCheck.rc).toBe(2);
      expect(withCheck.sent).toBe('');
    });
  });
});
