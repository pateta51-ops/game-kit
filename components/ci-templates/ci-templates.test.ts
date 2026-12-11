// CI templates: every placeholder is where the README says, nothing is hard-coded, and the rendered scripts parse.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, describe, expect, it, vi } from 'vitest';
import YAML from 'yaml';

const here = import.meta.dirname;
const read = (f: string): string => readFileSync(join(here, f), 'utf8');
const where: Record<string, string[]> = {
  '{{REPO_SLUG}}': ['full-gate.mjs', 'local-ci.sh', 'watch-run.sh', 'watch-run.mjs'],
  '{{RUNNER_LABEL}}': ['ci.yml', 'full-gate.yml', 'nightly-fuzz.yml'],
  '{{OWNER_LOGIN}}': ['ci.yml', 'full-gate.yml', 'nightly-fuzz.yml'],
};
const render = (f: string): string =>
  read(f).replaceAll('{{REPO_SLUG}}', 'acme/widget').replaceAll('{{RUNNER_LABEL}}', 'widget').replaceAll('{{OWNER_LOGIN}}', 'acme');
const files = readdirSync(here).filter((f) => !f.endsWith('.test.ts') && f !== 'README.md' && f !== 'component.json' && f !== 'render.mjs' && f !== 'examples');

describe('placeholders', () => {
  it('appear in the files the README names, and leave none behind once replaced', () => {
    for (const [ph, names] of Object.entries(where))
      for (const f of files) expect(read(f).includes(ph), `${ph} in ${f}`).toBe(names.includes(f));
    for (const f of files) expect(render(f), f).not.toMatch(/\{\{[A-Z_]+\}\}/);
  });

  it('names no repository, runner, login or machine path of a game', () => {
    for (const f of files) expect(read(f), f).not.toMatch(/jarl|stcc|earthborne|\/tmp\/[a-z]+-ci\b|C:\\|\/home\/[a-z]/i);
  });
});

describe('K832 full gate prepare', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ci-release-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  function fixture() {
    const root = mkdtempSync(join(dir, 'run-'));
    const origin = join(root, 'origin');
    const checkout = join(root, 'checkout');
    const git = (cwd: string, ...args: string[]): string =>
      execFileSync('git', ['-c', 'user.name=gate', '-c', 'user.email=gate@invalid', ...args], { cwd, encoding: 'utf8' }).trim();
    git(root, 'init', '-q', '-b', 'main', origin);
    git(origin, 'commit', '-q', '--allow-empty', '-m', 'release');
    const sha = git(origin, 'rev-parse', 'HEAD');
    git(origin, 'tag', '-a', 'v1', '-m', 'release');
    git(origin, 'switch', '-qc', 'topic');
    git(origin, 'commit', '-q', '--allow-empty', '-m', 'topic');
    const head = git(origin, 'rev-parse', 'HEAD');
    git(origin, 'update-ref', 'refs/pull/7/head', head);
    git(origin, 'tag', 'off-main');
    git(origin, 'switch', '-q', 'main');
    git(origin, 'commit', '-q', '--allow-empty', '-m', 'main');
    git(root, 'clone', '-q', '--depth=1', '--no-tags', pathToFileURL(origin).href, checkout);
    const script = join(root, 'full-gate.mjs');
    const stub = join(root, 'fetch.mjs');
    const summary = join(root, 'summary');
    const output = join(root, 'output');
    writeFileSync(output, '');
    writeFileSync(script, render('full-gate.mjs'));
    writeFileSync(stub, `globalThis.fetch = url => {
      if (url !== 'https://api.github.com/repos/acme/widget/pulls/7' || process.env.REF) throw Error('unexpected fetch');
      return Response.json({head: {repo: {full_name: 'acme/widget'}, sha: process.env.SHA}});
    };`);
    const prepare = (env: Record<string, string>) => spawnSync(process.execPath, ['--import', pathToFileURL(stub).href, script, 'prepare'], {
      cwd: checkout, encoding: 'utf8', env: { ...process.env, GITHUB_REPOSITORY: 'acme/widget', GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_EVENT_PATH: '', GITHUB_STEP_SUMMARY: summary, GITHUB_OUTPUT: output, PR: '', SHA: '', REF: '', ...env },
    });
    return { sha, head, summary, output, prepare, git: (...args: string[]) => git(checkout, ...args) };
  }

  it.each(['annotated tag', '40-hex commit'])('checks out the %s detached at the exact main ancestor', (kind) => {
    const f = fixture();
    const ref = kind === 'annotated tag' ? 'v1' : f.sha;
    const r = f.prepare({ REF: ref });
    expect(r.status, r.stderr).toBe(0);
    const line = `Tested ${f.sha} = release ref ${ref}\n`;
    expect(r.stdout).toBe(line);
    expect(readFileSync(f.summary, 'utf8')).toBe(line);
    expect(f.git('rev-parse', 'HEAD')).toBe(f.sha);
    expect(f.git('branch', '--show-current')).toBe('');
    expect(f.git('rev-parse', '--is-shallow-repository')).toBe('false');
    expect(readFileSync(f.output, 'utf8')).toContain(`sha=${f.sha}\n`);
  });

  it('refuses a commit outside origin/main', () => {
    const f = fixture();
    const before = f.git('rev-parse', 'HEAD');
    const r = f.prepare({ REF: f.head });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('not reachable from origin/main');
    expect(f.git('rev-parse', 'HEAD')).toBe(before);
  });

  it.each([
    ['both', { PR: '7', REF: 'v1' }, 'exactly one of pr or ref'],
    ['neither', {}, 'exactly one of pr or ref'],
    ['sha with ref', { SHA: 'a'.repeat(40), REF: 'v1' }, 'sha is only for a PR'],
    ['leading dash', { REF: '--help' }, 'invalid release ref'],
    ['branch', { REF: 'main' }, 'invalid release ref'],
    ['revision expression', { REF: 'v1~0' }, 'invalid release ref'],
  ] as const)('refuses %s', (why, env, message) => {
    const f = fixture();
    const r = f.prepare(why === 'both' ? { ...env, SHA: f.head } : env);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain(message);
  });

  it('keeps the PR merge, stdout and summary byte-for-byte', () => {
    const f = fixture();
    f.git('fetch', '-q', '--unshallow', 'origin');
    const main = f.git('rev-parse', 'origin/main');
    const r = f.prepare({ PR: '7', SHA: f.head });
    expect(r.status, r.stderr).toBe(0);
    expect(r.stderr).toBe('');
    expect(readFileSync(f.output, 'utf8')).toBe('');
    expect(f.git('show', '-s', '--format=%P')).toBe(`${main} ${f.head}`);
    const line = `Tested ${f.git('rev-parse', '--short', 'HEAD')} = main ${f.git('rev-parse', '--short', main)} + PR #7 head ${f.head.slice(0, 7)}\n`;
    expect(r.stdout).toBe(line);
    expect(readFileSync(f.summary, 'utf8')).toBe(line);
  });
});

describe('rendered files', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ci-templates-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('full-gate.mjs is valid Node and refuses an unknown step', () => {
    const out = join(dir, 'full-gate.mjs');
    writeFileSync(out, render('full-gate.mjs'));
    expect(spawnSync(process.execPath, ['--check', out]).status).toBe(0);
    const r = spawnSync(process.execPath, [out, 'nope'], { encoding: 'utf8' });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/unknown step/);
  });

  it('full-gate.mjs as pulled takes the slug and the e2e scripts from ci.config.json, and E2E_SCRIPTS first', () => {
    const root = join(dir, 'pulled');
    mkdirSync(root);
    writeFileSync(join(root, 'ci.config.json'), JSON.stringify({ repo: 'acme/widget', runnerLabel: 'widget', e2eScripts: ['e2e:a', 'e2e:b'] }));
    writeFileSync(join(root, 'package.json'), JSON.stringify({ scripts: { 'e2e:a': 'node -e "process.exit(0)"', 'e2e:b': 'node -e "process.exit(3)"', 'e2e:c': 'node -e "process.exit(0)"' } }));
    const go = (step: string, env: Record<string, string>) =>
      spawnSync(process.execPath, [join(here, 'full-gate.mjs'), step], { cwd: root, encoding: 'utf8', env: { ...process.env, PR: '1', SHA: 'a'.repeat(40), ...env } });
    const other = go('prepare', { GITHUB_REPOSITORY: 'acme/other' });
    expect(other.status).toBe(1);
    expect(other.stderr).toContain('this gate is for acme/widget, not acme/other');
    const e2e = go('e2e', { E2E_SCRIPTS: undefined as unknown as string });
    expect(e2e.status).toBe(1);
    expect(e2e.stderr).toContain('e2e: e2e:a exit 0, e2e:b exit 3');
    expect(go('e2e', { E2E_SCRIPTS: 'e2e:c' }).status).toBe(0);
  });

  it.skipIf(process.platform === 'win32')('the full gate uses the installed Chromium CLI from the package the game depends on', () => {
    const root = join(dir, 'browser-install');
    const bin = join(root, 'bin');
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(bin, 'npx'), '#!/usr/bin/env node\nprocess.stdout.write(process.argv.slice(2).join(" "));\n', { mode: 0o755 });
    const install = () => spawnSync(process.execPath, [join(here, 'full-gate.mjs'), 'browsers'], {
      cwd: root, encoding: 'utf8', env: { ...process.env, PATH: bin + delimiter + process.env['PATH'] },
    });
    for (const cli of ['playwright-core', 'playwright']) {
      const folder = join(root, 'node_modules', cli);
      mkdirSync(folder, { recursive: true });
      writeFileSync(join(folder, 'cli.js'), '');
      const result = install();
      expect(result.status, result.stderr).toBe(0);
      expect(result.stdout).toMatch(new RegExp('^' + cli + ' install (?:--with-deps )?chromium webkit$'));
    }
  });

  it('render.mjs writes the workflows from ci.config.json, pointing at the pulled scripts, and --check finds a hand edit', () => {
    const root = join(dir, 'game');
    mkdirSync(join(root, 'kit'), { recursive: true });
    cpSync(here, join(root, 'kit/ci-templates'), { recursive: true });
    const go = (...a: string[]) => spawnSync(process.execPath, ['kit/ci-templates/render.mjs', ...a], { cwd: root, encoding: 'utf8' });
    expect(go().status).toBe(2);
    writeFileSync(join(root, 'ci.config.json'), JSON.stringify({ repo: 'acme/widget' }));
    expect(go().status).toBe(2);
    writeFileSync(join(root, 'ci.config.json'), JSON.stringify({ repo: 'acme/widget', runnerLabel: 'widget', queueWaitMinutes: false, docsSkip: false }));
    expect(go('--check').status).toBe(1);
    expect(go().status).toBe(0);
    const wf = (f: string): string => readFileSync(join(root, '.github/workflows', f), 'utf8');
    expect(readdirSync(join(root, '.github/workflows')).sort()).toEqual(['ci.yml', 'full-gate.yml']);
    for (const f of ['ci.yml', 'full-gate.yml']) {
      expect(wf(f), f).not.toMatch(/\{\{[A-Z_]+\}\}/);
      expect(wf(f), f).toContain('runs-on: [self-hosted, widget]');
      expect(wf(f), f).toContain("'acme'");
      expect(wf(f).split('\n').slice(1).join('\n'), f).toBe(render(f).replaceAll('.github/scripts/', 'kit/ci-templates/').replaceAll('tools/architect/', 'kit/ci-templates/'));
    }
    expect(wf('full-gate.yml')).toContain('run: node kit/ci-templates/full-gate.mjs prepare');
    expect((YAML.parse(wf('full-gate.yml')) as Record<string, unknown>)['run-name']).toBe("Full gate ${{ inputs.ref && format('release ref {0}', inputs.ref) || format('PR #{0} {1}', inputs.pr, inputs.sha) }}");
    expect(go('--check').status).toBe(0);
    writeFileSync(join(root, '.github/workflows/ci.yml'), wf('ci.yml').replace('timeout-minutes: 15', 'timeout-minutes: 99'));
    const edited = go('--check');
    expect(edited.status).toBe(1);
    expect(edited.stderr).toContain('.github/workflows/ci.yml differ');
    expect(edited.stderr).toMatch(/warning: .*ci\.yml.*timeout-minutes.*99.*15/);
    writeFileSync(join(root, 'ci.config.json'), JSON.stringify({ repo: 'acme/widget', runnerLabel: 'widget', ownerLogin: 'boss', workflows: ['nightly-fuzz.yml'] }));
    expect(go().status).toBe(0);
    expect(wf('nightly-fuzz.yml')).toContain("github.repository_owner == 'boss'");
    // a game's extras: paths a push to main ignores, and CI on draft pull requests too
    writeFileSync(join(root, 'ci.config.json'), JSON.stringify({ repo: 'acme/widget', runnerLabel: 'widget', pathsIgnore: ['bugs/**', 'notes/**'], runDrafts: true, docsSkip: false }));
    expect(go().status).toBe(0);
    expect(wf('ci.yml')).toContain('  push:\n    branches: [main]\n    paths-ignore: ["bugs/**", "notes/**"]\n  pull_request:\n\nconcurrency:');
    expect(wf('ci.yml')).toContain("    if: github.repository_owner == 'acme'\n");
    expect(wf('ci.yml')).not.toMatch(/draft\b.*\n\s+runs-on|types:/);
    expect(wf('full-gate.yml')).not.toContain('paths-ignore');
    expect(go('--check').status).toBe(0);
  });

  it('render.mjs writes a gate of several steps, a second job, and the push and pull_request switches (K141)', () => {
    const root = join(dir, 'steps');
    mkdirSync(join(root, 'kit'), { recursive: true });
    cpSync(here, join(root, 'kit/ci-templates'), { recursive: true });
    const base = { repo: 'acme/widget', runnerLabel: 'widget', queueWaitMinutes: false, docsSkip: false };
    const go = (cfg: object): string => {
      writeFileSync(join(root, 'ci.config.json'), JSON.stringify({ ...base, ...cfg }));
      expect(spawnSync(process.execPath, ['kit/ci-templates/render.mjs'], { cwd: root }).status).toBe(0);
      expect(spawnSync(process.execPath, ['kit/ci-templates/render.mjs', '--check'], { cwd: root }).status).toBe(0);
      return readFileSync(join(root, '.github/workflows/ci.yml'), 'utf8');
    };
    const gate = (): string => readFileSync(join(root, '.github/workflows/full-gate.yml'), 'utf8');
    const plainCi = go({});
    const plainGate = gate();
    const py = { uses: 'actions/setup-python@v7', if: 'failure()', with: { 'python-version': '3.13', cache: 'pip', 'retention-days': 7, cone: false } };
    const ci = go({
      ci: {
        name: 'Node (lint, tests)',
        timeoutMinutes: 25,
        checkout: { 'sparse-checkout': '/*\n!/media/\n', 'fetch-depth': 2 },
        node: { cache: 'npm' },
        install: 'npm ci',
        steps: ['npm run lint', { name: 'Tests: all', run: 'npm test', env: { PACK: '${{ runner.temp }}/pack.json', PORT: '4473' } }, { name: 'Browser', run: 'for a in 1 2; do\n  echo "$a"\ndone\n\nexit 1\n' }],
      },
      gate: { name: 'Full gate (check, sim, e2e)', timeoutMinutes: 90, node: { cache: 'npm' }, steps: [py, { name: 'npm run check', run: 'npm run check', env: { P: 'python' } }, 'npm run sim'] },
      jobs: { python: { name: 'Python (tools)', steps: [py, { run: 'python -m pytest tests -q', 'working-directory': 'tools/ingest' }] }, extra: { timeoutMinutes: 5, steps: ['true'] } },
    });
    const guard = "    if: github.repository_owner == 'acme' && (github.event_name != 'pull_request' || !github.event.pull_request.draft)\n    runs-on: [self-hosted, widget]\n";
    const pyYaml = '      - uses: actions/setup-python@v7\n        if: failure()\n        with:\n          python-version: "3.13"\n          cache: pip\n          retention-days: 7\n          cone: false\n';
    expect(ci.slice(ci.indexOf('jobs:'))).toBe(
      `jobs:\n  check:\n    name: Node (lint, tests)\n${guard}    timeout-minutes: 25\n    steps:\n      - uses: actions/checkout@v7\n        with:\n          sparse-checkout: |\n            /*\n            !/media/\n          fetch-depth: 2\n` +
        '      - uses: actions/setup-node@v7\n        with:\n          node-version-file: .nvmrc\n          cache: npm\n      - run: npm ci\n      - run: npm run lint\n' +
        '      - name: "Tests: all"\n        run: npm test\n        env:\n          PACK: ${{ runner.temp }}/pack.json\n          PORT: "4473"\n' +
        '      - name: Browser\n        run: |\n          for a in 1 2; do\n            echo "$a"\n          done\n\n          exit 1\n' +
        `\n  python:\n    name: Python (tools)\n${guard}    timeout-minutes: 15\n    steps:\n      - uses: actions/checkout@v7\n${pyYaml}      - run: python -m pytest tests -q\n        working-directory: tools/ingest\n` +
        `\n  extra:\n    name: extra\n${guard}    timeout-minutes: 5\n    steps:\n      - uses: actions/checkout@v7\n      - run: "true"\n`,
    );
    expect(ci.slice(0, ci.indexOf('jobs:'))).toBe(plainCi.slice(0, plainCi.indexOf('jobs:')));
    expect(gate()).toBe(
      plainGate
        .replace("Full gate (check, e2e) on ${{ inputs.ref && 'release ref' || 'PR head merged with main' }}", 'Full gate (check, sim, e2e)')
        .replace('timeout-minutes: 30', 'timeout-minutes: 90')
        .replace('full-gate/.nvmrc\n', 'full-gate/.nvmrc\n          cache: npm\n')
        .replace('      - run: npm run check\n        id: check\n', `${pyYaml}        id: lane_actions_setup_python_v7\n      - name: npm run check\n        run: npm run check\n        env:\n          P: python\n        id: lane_npm_run_check\n      - run: npm run sim\n        id: lane_npm_run_sim\n`)
        .replace('"check":"${{ steps.check.outcome }}"', ['lane_actions_setup_python_v7', 'lane_npm_run_check', 'lane_npm_run_sim'].map(id => `"${id}":"\${{ steps.${id}.outcome }}"`).join(',')),
    );
    const on = go({ push: false, prTypes: ['opened', 'edited'], pathsIgnore: ['bugs/**'] });
    expect(on).toContain('on:\n  pull_request:\n    types: [opened, edited]\n\nconcurrency:');
    expect(go({ prTypes: ['opened', 'edited'], runDrafts: true })).toContain('    types: [opened, edited]\n\nconcurrency:');
    expect(go({ prTypes: ['opened'], runDrafts: true })).toContain("    if: github.repository_owner == 'acme'\n");
    expect(go({})).toBe(plainCi);
    expect(gate()).toBe(plainGate);
    // a setting with no place in the template, or a job without steps, stops the render
    const stop = (cfg: object, msg: string): void => {
      writeFileSync(join(root, 'ci.config.json'), JSON.stringify({ ...base, ...cfg }));
      const r = spawnSync(process.execPath, ['kit/ci-templates/render.mjs'], { cwd: root, encoding: 'utf8' });
      expect(r.stderr, msg).toContain(msg);
      expect(r.status, msg).toBe(2);
    };
    stop({ gate: { checkout: { 'fetch-depth': 2 } } }, 'full-gate.yml: "checkout" of ci.config.json has no place');
    stop({ ci: { steps: 'npm run lint' } }, 'ci.yml: "steps" of ci.config.json must be a list');
    stop({ jobs: { python: { name: 'Python' } } }, 'job "python" needs "steps"');
    stop({ jobs: { python: null } }, 'job "python" needs "steps"');
    const tpl = join(root, 'kit/ci-templates/ci.yml');
    const was = readFileSync(tpl, 'utf8');
    const without = (re: RegExp, cfg: object, msg: string): void => {
      writeFileSync(tpl, was.replace(re, ''));
      stop(cfg, msg);
    };
    without(/ {6}- run: npm run check\r?\n/, { ci: { steps: ['npm run lint'] } }, 'ci.yml: "steps" of ci.config.json has no place');
    without(/ {6}- run: npm ci.*\r?\n/, { ci: { install: 'npm ci' } }, '"install"');
    without(/ {4}name: .*\r?\n/, { ci: { name: 'x' } }, '"name"');
    without(/ {6}- uses: actions\/checkout@v7\r?\n/, { ci: { checkout: { 'fetch-depth': 2 } } }, '"checkout"');
    without(/ {2}push:/, { push: false }, '"push": false');
    without(/ {4}types: .*\r?\n/, { prTypes: ['opened'] }, '"prTypes"');
    without(/ {4}if: .*\r?\n/, { jobs: { python: { steps: ['true'] } } }, 'no "if" and "runs-on" lines');
    writeFileSync(tpl, was);
    expect(go({ ci: { timeoutMinutes: 15 } })).toBe(plainCi);
  });

  it('local-ci.sh runs ci.steps then gate.steps of ci.config.json in order, instead of npm run check (Linux only)', () => {
    if (process.platform !== 'linux') return;
    const out = join(dir, 'local-out');
    const run = (name: string, cfg: object): string => {
      const root = join(dir, name);
      mkdirSync(join(root, 'kit'), { recursive: true });
      cpSync(here, join(root, 'kit/ci-templates'), { recursive: true });
      writeFileSync(join(root, 'ci.config.json'), JSON.stringify({ repo: 'acme/widget', runnerLabel: 'widget', ...cfg }));
      const git = (...a: string[]) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@invalid', ...a], { cwd: root, encoding: 'utf8' });
      spawnSync('git', ['init', '-q', '--bare', '-b', 'main', join(dir, `${name}.git`)]);
      git('init', '-q', '-b', 'main');
      git('add', '-A');
      git('commit', '-q', '-m', 'a');
      git('remote', 'add', 'origin', join(dir, `${name}.git`));
      git('push', '-q', 'origin', 'main', 'main:feat');
      spawnSync('bash', ['kit/ci-templates/local-ci.sh', 'feat', git('rev-parse', 'HEAD').stdout.trim()], { cwd: root, encoding: 'utf8', env: { ...process.env, LOCAL_CI_DIR: out, GATE_DIR: join(dir, 'gates'), REPO_SLUG: 'acme/widget', E2E_SCRIPTS: 'none' } });
      return readFileSync(join(out, 'feat.summary'), 'utf8') + readFileSync(join(out, 'feat.log'), 'utf8');
    };
    const s = run('local-steps', {
      ci: { steps: ['echo one', { uses: 'actions/setup-python@v7' }, { name: 'two', run: 'echo "two $V in $(basename "$PWD")"\nexit 3\n', env: { V: 'v', W: '${{ runner.temp }}' }, 'working-directory': 'kit' }, { if: 'failure()', run: 'echo zzz-left-out' }] },
      gate: { steps: [{ run: 'echo three', 'working-directory': 'full-gate/kit' }] },
    });
    for (const l of [/^step-1 exit=0 \d+s$/m, /^step-2 exit=3 \d+s$/m, /^step-3 exit=0 \d+s$/m]) expect(s).toMatch(l);
    expect(s.search(/^step-1 /m)).toBeLessThan(s.search(/^step-2 /m));
    expect(s.search(/^step-2 /m)).toBeLessThan(s.search(/^step-3 /m));
    expect(s).not.toMatch(/^check exit|step-4|zzz-left-out/m);
    for (const t of ['one\n', 'two v in kit\n', 'three\n', 'RESULT RED']) expect(s).toContain(t);
    const plainRun = run('local-plain', {});
    expect(plainRun).toMatch(/^check exit=\d+ /m);
    expect(plainRun).not.toContain('step-1');
  });

  it('local-ci.sh as pulled names its output folder after origin and uses the gate-slot.sh beside it (Linux only)', () => {
    if (process.platform !== 'linux') return;
    const root = join(dir, 'local');
    mkdirSync(join(root, 'kit'), { recursive: true });
    cpSync(here, join(root, 'kit/ci-templates'), { recursive: true });
    spawnSync('git', ['init', '-q'], { cwd: root });
    spawnSync('git', ['remote', 'add', 'origin', join(dir, 'nowhere/acme/k70-widget.git')], { cwd: root });
    const out = '/tmp/k70-widget-ci';
    rmSync(out, { recursive: true, force: true });
    const r = spawnSync('bash', ['kit/ci-templates/local-ci.sh', '7', 'a'.repeat(40)], { cwd: root, encoding: 'utf8', env: { ...process.env, LOCAL_CI_DIR: '', REPO_SLUG: '' } });
    expect(r.status).toBe(2);
    expect(readFileSync(join(out, '7.summary'), 'utf8')).toBe('fetch failed\nRESULT RED\n');
    rmSync(out, { recursive: true, force: true });
    const sh = read('local-ci.sh');
    expect(sh).toContain('GS=(bash "$(cd "$(dirname "$0")" && pwd)/gate-slot.sh")');
    expect(sh).not.toContain('tools/architect/gate-slot.sh');
  });

  it('the shell scripts parse with bash -n (skipped when bash is missing)', () => {
    if (spawnSync('bash', ['--version']).status !== 0) return;
    for (const f of ['local-ci.sh', 'gate-slot.sh', 'install-wsl.sh', 'watch-run.sh']) {
      const out = join(dir, f);
      writeFileSync(out, render(f));
      expect(spawnSync('bash', ['-n', out], { encoding: 'utf8' }).status, f).toBe(0);
    }
  });

  it('install-wsl.sh exits 2 on an empty or malformed token, before any download (skipped when bash is missing)', () => {
    if (spawnSync('bash', ['--version']).status !== 0) return;
    for (const t of ['', ' \r', 'gh: Server Error (HTTP 500)', '{"message":"Server Error"}', 'short1']) {
      const r = spawnSync('bash', [join(here, 'install-wsl.sh')], {
        encoding: 'utf8',
        env: { ...process.env, RUNNER_REPO: 'x/y', RUNNER_LABEL: 'test', RUNNER_DIR: join(dir, 'runner'), RUNNER_TOKEN: t },
      });
      expect(r.status, t).toBe(2);
      expect(r.stdout, t).toMatch(/token is missing or malformed.*registration-token.*HTTP 500.*run it again/);
      if (t.trim()) expect(r.stdout + r.stderr, t).not.toContain(t);
    }
  });

  it('the workflows run only on the labelled runner and never on pull_request_target', () => {
    for (const f of ['ci.yml', 'full-gate.yml', 'nightly-fuzz.yml']) {
      const y = render(f);
      expect(y).toContain('runs-on: [self-hosted, widget]');
      expect(y).toContain("'acme'");
      expect(y).not.toMatch(/^\s*pull_request_target\s*:/m);
    }
  });

  it('nightly-fuzz.yml has its own concurrency group and checkout folder, and never cancels or runs on a pull request', () => {
    const y = render('nightly-fuzz.yml');
    expect(y).toMatch(/concurrency:\n {2}group: nightly-fuzz\n {2}cancel-in-progress: false/);
    expect(y).toMatch(/working-directory: nightly\n/);
    expect(y).toMatch(/path: nightly\n/);
    expect(render('full-gate.yml')).not.toMatch(/group: nightly-fuzz|path: nightly\n/);
    expect(y).not.toMatch(/^\s*pull_request/m);
  });

  const py = (): boolean => spawnSync('bash', ['-c', 'python3 --version']).status === 0;

  it('watch-run.sh prints the conclusion and each failed step, and gives up at its timeout (skipped without bash or python3)', () => {
    if (!py()) return;
    const bin = join(dir, 'bin');
    const run = (status: string, env: Record<string, string>, at = dir, src = render('watch-run.sh')) => {
      const sh = join(at, 'watch-run.sh');
      mkdirSync(bin, { recursive: true });
      writeFileSync(
        join(bin, 'curl'),
        `#!/usr/bin/env bash
for a; do u=$a; done
case "$*" in *"Bearer tok"*) ;; *"Bearer lim"*) echo '{"message":"API rate limit exceeded"}'; exit 0;; *"Bearer net"*) exit 7;; *"Bearer half"*) case "$u" in */jobs*) echo '{"message":"Server Error"}'; exit 0;; esac;; *) echo '{"message":"Not Found"}'; exit 0;; esac
case "$u" in
  */repos/acme/widget/actions/runs/7) echo '${status}';;
  */runs/7/jobs*) echo '{"jobs":[{"name":"gate","conclusion":"failure","runner_name":"r1","started_at":"a","completed_at":"b","steps":[{"number":1,"name":"ok","conclusion":"success"},{"number":2,"name":"npm run check","conclusion":"failure"}]}]}';;
  *) echo '{}';;
esac
`,
      );
      chmodSync(join(bin, 'curl'), 0o755);
      writeFileSync(sh, src);
      return spawnSync('bash', ['-c', 'PATH="$BIN:$PATH" bash "$SH" 7'], {
        encoding: 'utf8',
        env: { ...process.env, BIN: bin, SH: sh, GH_TOKEN: '', GITHUB_TOKEN: '', WATCH_INTERVAL: '0', ...env },
      });
    };
    const done = run('{"status":"completed","conclusion":"failure"}', { GITHUB_TOKEN: 'tok' });
    expect(done.stdout).toContain('run 7: completed failure');
    expect(done.stdout).toContain('gate failure r1 a b');
    expect(done.stdout).toContain('   step 2 npm run check failure');
    expect(done.stdout).not.toContain('step 1');
    expect(done.status).toBe(1);
    expect(run('{"status":"completed","conclusion":"success"}', { GH_TOKEN: 'tok' }).status).toBe(0);
    const late = run('{"status":"in_progress","conclusion":null}', { GH_TOKEN: 'tok', WATCH_TIMEOUT: '0' });
    expect(late.status).toBe(3);
    expect(late.stdout).toContain('run 7: timed out, still in_progress None');
    const none = run('{"status":"completed","conclusion":"success"}', { GH_TOKEN: 'bad' });
    expect(none.status).toBe(2);
    expect(none.stdout).toContain('not found');
    const lim = run('{}', { GH_TOKEN: 'lim' });
    expect(lim.status).toBe(4);
    expect(lim.stdout).toContain('run 7: API error: API rate limit exceeded');
    const net = run('{}', { GH_TOKEN: 'net', WATCH_TIMEOUT: '0' });
    expect(net.status).toBe(3);
    expect(net.stdout).toContain('timed out, still unknown');
    const half = run('{"status":"completed","conclusion":"failure"}', { GH_TOKEN: 'half' });
    expect(half.status).toBe(1);
    expect(half.stdout).toContain('jobs: not read Server Error');
    for (const r of [none, lim, net, half]) expect(r.stderr).not.toMatch(/Traceback|Error/);
    // as pulled: the slug is REPO_SLUG, else the origin of the checkout the script is in
    const ok = '{"status":"completed","conclusion":"success"}';
    for (const [i, url] of ['git@github.com:acme/widget.git', 'https://github.com/acme/widget'].entries()) {
      const repo = join(dir, `origin${String(i)}`);
      mkdirSync(repo);
      spawnSync('git', ['init', '-q'], { cwd: repo });
      spawnSync('git', ['remote', 'add', 'origin', url], { cwd: repo });
      expect(run(ok, { GH_TOKEN: 'tok', REPO_SLUG: '' }, repo, read('watch-run.sh')).status, url).toBe(0);
      expect(run(ok, { GH_TOKEN: 'tok', REPO_SLUG: 'acme/other' }, repo, read('watch-run.sh')).status, url).toBe(4);
    }
    expect(run(ok, { GH_TOKEN: 'tok', REPO_SLUG: 'acme/widget' }, dir, read('watch-run.sh')).status).toBe(0);
  });

  it('K832 keeps the full release summary in local and timestamped runner logs', () => {
    if (!py()) return;
    const line = `Tested ${'d'.repeat(40)} = release ref releases/${'a'.repeat(180)}`;
    const log = join(dir, 'release.log');
    writeFileSync(log, ['', '2026-01-02T03:04:05.123Z ', '2026-01-02T03:04:05.1234567Z '].map(stamp => stamp + line + '\n').join(''));
    const r = spawnSync('python3', [join(here, 'gate-numbers.py'), log], { encoding: 'utf8' });
    expect(r.status).toBe(0);
    expect(r.stdout).toBe((line + '\n').repeat(3));
  });

  it('gate-numbers.py prints the count lines of a runner log and of a local log, plus any extra pattern (skipped without python3)', () => {
    if (!py()) return;
    const log = join(dir, 'gate.log');
    writeFileSync(
      log,
      [
        '2026-01-02T03:04:05.1234567Z Tested abc1234 merged into main',
        '2026-01-02T03:04:05.1234567Z  \u001b[32mTests  412 passed\u001b[39m (412)',
        '2026-01-02T03:04:05.1234567Z npm warn noise',
        'games 200, exceptions 0',
        'traceability (12 rules)',
        'a line with a literal \\n inside: 3 failed',
        'src/a.ts(1,2): error TS2322: no',
        '\u2716 2 problems (2 errors, 0 warnings)',
        'check exit=0 41s',
        'RESULT GREEN',
        '  31 passed (2.1m)',
        'packs: 3 built',
      ].join('\n'),
    );
    const r = spawnSync('bash', ['-c', 'python3 "$PY" "$LOG" "^packs: " "games [0-9]+, exceptions"'], { encoding: 'utf8', env: { ...process.env, PY: join(here, 'gate-numbers.py'), LOG: log } });
    expect(r.stdout.split('\n').filter(Boolean)).toEqual(['Tested abc1234 merged into main', ' Tests  412 passed (412)', 'games 200, exceptions 0', 'a line with a literal \\n inside: 3 failed', 'src/a.ts(1,2): error TS2322: no', '\u2716 2 problems (2 errors, 0 warnings)', 'check exit=0 41s', 'RESULT GREEN', '  31 passed (2.1m)', 'packs: 3 built']);
  });
});

describe('K190: what the four games need (examples/<game>.json renders their workflows)', () => {
  type Job = { steps: unknown[] } & Record<string, unknown>;
  type Doc = { jobs: Record<string, Job> } & Record<string, unknown>;
  const dir = mkdtempSync(join(tmpdir(), 'ci-k180-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const norm = (v: unknown): string => JSON.stringify(v, (_k, x: unknown) => (typeof x === 'string' ? x.replace(/\s+$/, '').replaceAll('kit/ci-templates/', '.github/scripts/') : x));
  const mk = (name: string, cfg: object): ((f: string) => Doc) => {
    const root = join(dir, name);
    mkdirSync(join(root, 'kit'), { recursive: true });
    cpSync(here, join(root, 'kit/ci-templates'), { recursive: true });
    writeFileSync(join(root, 'ci.config.json'), JSON.stringify(cfg));
    const r = spawnSync(process.execPath, ['kit/ci-templates/render.mjs'], { cwd: root, encoding: 'utf8' });
    expect(r.stderr, name).toBe('');
    expect(spawnSync(process.execPath, ['kit/ci-templates/render.mjs', '--check'], { cwd: root }).status).toBe(0);
    return (f) => YAML.parse(readFileSync(join(root, '.github/workflows', f), 'utf8')) as Doc;
  };
  it('K832 writes and uploads the configured lane outcomes after a release lane fails', () => {
    const wf = mk('receipt', { repo: 'acme/widget', runnerLabel: 'widget', gate: { steps: [{ id: 'lint', run: 'npm run lint' }, 'npm test'] } })('full-gate.yml');
    const inputs = (wf.on as { workflow_dispatch: { inputs: Record<string, { required: boolean }> } }).workflow_dispatch.inputs;
    expect(inputs).toHaveProperty('ref');
    for (const key of ['pr', 'sha', 'ref']) expect(inputs[key]?.required).toBe(false);
    type Step = { id?: string; if?: string; run?: string; uses?: string; env?: Record<string, string>; with?: Record<string, string> };
    const steps = wf.jobs.gate!.steps as Step[];
    const [writer, upload] = steps.slice(-2) as [Step, Step];
    expect(writer.if).toContain('always()');
    expect(upload.if).toContain('always()');
    expect(upload.uses).toMatch(/^actions\/upload-artifact@/);
    expect(upload.with?.name).toBe('full-gate-receipt-${{ steps.prepare.outputs.sha7 }}');
    const lanes = steps.slice(steps.findIndex(s => s.id === 'prepare') + 1, -2);
    const failed = lanes.findIndex(s => s.id === 'lint');
    expect(failed).toBeGreaterThanOrEqual(0);
    const results = lanes.map((s, i) => ({ name: s.id, result: i < failed ? 'success' : i === failed ? 'failure' : 'skipped' }));
    let laneEnv = writer.env!.LANES!;
    for (const lane of results) laneEnv = laneEnv.replace(`\${{ steps.${String(lane.name)}.outcome }}`, lane.result);
    const runDir = mkdtempSync(join(dir, 'artifact-'));
    const sha = 'a'.repeat(40);
    const startedAt = '2026-01-01T00:00:00.000Z';
    const runUrl = 'https://github.com/acme/widget/actions/runs/7';
    const r = spawnSync(process.execPath, ['-e', writer.run!], { cwd: runDir, encoding: 'utf8', env: {
      ...process.env, RUNNER_TEMP: runDir, REF: 'v1', RELEASE_SHA: sha, STARTED_AT: startedAt, RUN_URL: runUrl, LANES: laneEnv,
    } });
    expect(r.status, r.stderr).toBe(0);
    const receipt = JSON.parse(readFileSync(join(runDir, 'full-gate-receipt.json'), 'utf8')) as { finishedAt: string };
    expect(receipt).toEqual({ ref: 'v1', sha, lanes: results, startedAt, finishedAt: receipt.finishedAt, runUrl });
    expect(Date.parse(receipt.finishedAt)).toBeGreaterThanOrEqual(Date.parse(startedAt));
    expect(upload.with?.path).toBe('${{ runner.temp }}/full-gate-receipt.json');
  });

  it('K832 preserves custom step IDs that also name receipt or preparation steps', () => {
    const custom = ['prepare', 'node', 'receipt'].map(id => ({ id, run: 'npm test' }));
    const wf = mk('receipt-ids', { repo: 'acme/widget', runnerLabel: 'widget', gate: { steps: custom } })('full-gate.yml');
    const steps = wf.jobs.gate!.steps as { id?: string; run?: string; if?: string; with?: { name?: string } }[];
    const ids = steps.flatMap(s => s.id ? [s.id] : []);
    expect(new Set(ids).size).toBe(ids.length);
    expect(steps.filter(s => s.run === 'npm test').map(s => s.id)).toEqual(custom.map(s => s.id));
    const prepare = steps.find(s => s.run?.endsWith('full-gate.mjs prepare'))!.id!;
    const writer = steps.at(-2)!;
    expect(writer.if).toContain(`steps.${prepare}.outputs.sha`);
    expect(steps.at(-1)?.if).toContain(`steps.${String(writer.id)}.outcome`);
  });

  // the differences that stay: the kit's action versions, and a permission the kit's gate asks for and the game's does not
  const left: Record<string, string[]> = { ebr: ['ci.yml step 0', 'ci.yml step 1'], imp: ['full-gate.yml permissions'], warps: [], stcc: [] };
  const files: Record<string, string[]> = { ebr: ['ci.yml'], imp: ['ci.yml', 'full-gate.yml'], warps: ['full-gate.yml'], stcc: ['full-gate.yml'] };
  for (const g of Object.keys(files))
    it(`${g}: the rendered workflow equals the game's own, but for the listed differences`, () => {
      const wf = mk(g, { ...(JSON.parse(read(`examples/${g}.json`)) as object), queueWaitMinutes: false });
      const diffs: string[] = [];
      for (const f of files[g]!) {
        const a = wf(f);
        const b = YAML.parse(read(`examples/${g}.${f}`)) as Doc;
        const [ja, jb] = [Object.values(a.jobs)[0]!, Object.values(b.jobs)[0]!];
        for (const k of ['name', 'on', 'concurrency', 'permissions']) if (norm(a[k]) !== norm(b[k])) diffs.push(`${f} ${k}`);
        for (const k of Object.keys({ ...ja, ...jb })) if (k !== 'steps' && norm(ja[k]) !== norm(jb[k])) diffs.push(`${f} job.${k}`);
        expect(ja.steps.length, `${g} ${f} steps`).toBe(jb.steps.length);
        ja.steps.forEach((s, i) => norm(s) !== norm(jb.steps[i]) && diffs.push(`${f} step ${String(i)}`));
      }
      expect(diffs).toEqual(left[g]);
    });

  it('python, rust, a failure artifact, extra steps and the header follow their keys; the rest stays as it was', () => {
    const base = { repo: 'acme/widget', runnerLabel: 'widget', queueWaitMinutes: false, docsSkip: false };
    const plain = mk('plain', base);
    const ci = mk('keys-ci', { ...base, runDrafts: true, ci: { python: { version: '3.13', requirements: 'py/req.txt', venv: true }, rust: { components: 'clippy', commands: ['cargo test'], workingDirectory: 'rs' }, failureArtifact: { name: 'r', path: ['a/', 'b/'], retentionDays: 3 }, nodeVersion: '22', before: { check: 'echo b' }, after: { install: [{ run: 'echo a', 'timeout-minutes': 4, env: { X: '1' } }] }, dispatch: true } });
    const doc = ci('ci.yml');
    const s = JSON.stringify(doc.jobs.check!.steps);
    expect(s).toMatch(/setup-python@v7.*node-version":"22".*npm ci.*"timeout-minutes":4,"env":{"X":"1"}.*echo b.*npm run check.*rust-toolchain@stable.*"working-directory":"rs".*"if":"failure\(\)".*"path":"a\/\\nb\/(\\n)?","retention-days":3/);
    expect(s).toContain('PYTHON=$RUNNER_TEMP/venv/bin/python');
    expect(Object.keys(doc.on as object)).toEqual(['push', 'pull_request', 'workflow_dispatch']);
    expect(readFileSync(join(dir, 'keys-ci/.github/workflows/ci.yml'), 'utf8')).toContain('Draft pull requests run it too.');
    expect(readFileSync(join(dir, 'plain/.github/workflows/ci.yml'), 'utf8')).toContain('Draft pull requests do not\n# run it');
    expect(plain('ci.yml').jobs.check!.steps.length).toBe(4);
    const stop = (cfg: object, msg: string): void => {
      const root = join(dir, 'plain');
      writeFileSync(join(root, 'ci.config.json'), JSON.stringify({ ...base, ...cfg }));
      const r = spawnSync(process.execPath, ['kit/ci-templates/render.mjs'], { cwd: root, encoding: 'utf8' });
      expect(r.stderr).toContain(msg);
      expect(r.status).toBe(2);
    };
    stop({ ci: { foo: 1 } }, 'ci.yml: unknown key "foo" in ci');
    stop({ gate: { foo: 1 } }, 'full-gate.yml: unknown key "foo" in gate');
    // none of the new keys: byte for byte what the render before them wrote
    for (const f of ['ci.yml', 'full-gate.yml']) expect(readFileSync(join(dir, 'plain/.github/workflows', f), 'utf8'), f).toBe(read(`examples/plain.${f}`));
    const jobs = mk('jobs', { ...base, ci: { if: "github.actor == 'x'", runsOn: 'ubuntu-latest', timeoutMinutes: 5 }, jobs: { extra: { steps: ['true'] } } });
    const x = jobs('ci.yml').jobs;
    expect([x.check!.if, x.extra!.if, x.check!['runs-on'], x.extra!['runs-on']]).toEqual(["github.actor == 'x'", "github.actor == 'x'", 'ubuntu-latest', 'ubuntu-latest']);
    stop({ ci: { after: { nowhere: ['true'] } } }, 'unknown step "nowhere"');
    stop({ ci: { flat: true } }, '"flat" is for the gate only');
    stop({ gate: { draftConcurrency: true } }, 'full-gate.yml: "draftConcurrency"');
  });
  it('K434: a self-hosted job gets timeoutMinutes + queueWaitMinutes, its run steps timeoutMinutes; hosted is unchanged', () => {
    const base = { repo: 'acme/widget', runnerLabel: 'widget', docsSkip: false };
    const jobs = (n: string, cfg: object) => mk(n, { ...base, ...cfg })('ci.yml').jobs;
    const st = (j: { steps: unknown[] }) => j.steps as Record<string, unknown>[];
    const a = jobs('qw-default', {});
    expect(a.check!['timeout-minutes']).toBe(75);
    const runs = st(a.check!).filter((s) => 'run' in s);
    expect(runs.length).toBeGreaterThan(0);
    for (const s of runs) expect(s['timeout-minutes'], JSON.stringify(s)).toBe(15);
    const b = jobs('qw-custom', { queueWaitMinutes: 30, ci: { timeoutMinutes: 20, steps: ['npm test', { run: 'x', 'timeout-minutes': 3 }] } });
    expect(b.check!['timeout-minutes']).toBe(50);
    expect(st(b.check!).filter((s) => 'run' in s).map((s) => s['timeout-minutes'])).toEqual([20, 20, 3]);
    const g = mk('qw-gate', base)('full-gate.yml').jobs.gate!;
    expect(g['timeout-minutes']).toBe(90);
    expect(st(g).filter((s) => 'run' in s).every((s) => s['timeout-minutes'] === 30)).toBe(true);
    expect(jobs('qw-off', { queueWaitMinutes: false }).check!['timeout-minutes']).toBe(15);
    const c = jobs('qw-hosted', { ci: { runsOn: 'ubuntu-latest' } });
    expect(c.check!['timeout-minutes']).toBe(15);
    expect(st(c.check!).some((s) => 'timeout-minutes' in s)).toBe(false);
  });
  it('K478: docsRunsOn self puts changes and docs on the runner label, no queue wait on changes; default unchanged', () => {
    const base = { repo: 'acme/widget', runnerLabel: 'widget', docsSteps: ['npm run plancheck'] };
    const d = mk('k478-def', base)('ci.yml').jobs;
    expect(d.changes!['runs-on']).toBe('ubuntu-latest');
    expect(d.docs!['runs-on']).toBe('ubuntu-latest');
    expect(d.changes!['timeout-minutes']).toBe(5);
    const s = mk('k478-self', { ...base, docsRunsOn: 'self' })('ci.yml').jobs;
    expect(s.changes!['runs-on']).toEqual(['self-hosted', 'widget']);
    expect(s.docs!['runs-on']).toEqual(['self-hosted', 'widget']);
    expect(s.changes!['timeout-minutes']).toBe(5);
    expect(JSON.stringify(s.changes!.steps)).not.toContain('timeout-minutes');
    expect(s.docs!['timeout-minutes']).toBe(10);
    expect(JSON.stringify(s.docs!.steps)).not.toContain('timeout-minutes');
    expect(mk('k478-own', { ...base, docsRunsOn: 'ubuntu-24.04' })('ci.yml').jobs.changes!['runs-on']).toBe('ubuntu-24.04');
  });
  it('K453: a docs-only diff renders the skip (hosted changes job, check needs it); docsSkip false renders none; docs-only.mjs tells docs from code', () => {
    const base = { repo: 'acme/widget', runnerLabel: 'widget' };
    const on = mk('docs-on', { ...base, docsSteps: ['npm run plancheck'], docsPaths: ['docs/**', '*.md'] })('ci.yml').jobs;
    expect(on.changes!.name).toBe('Docs-only change?');
    expect(on.changes!['runs-on']).toBe('ubuntu-latest');
    expect(on.check!.needs).toBe('changes');
    expect(on.check!.if).toBe("(github.repository_owner == 'acme' && (github.event_name != 'pull_request' || !github.event.pull_request.draft)) && !cancelled() && needs.changes.outputs.docs != 'true'");
    expect(on.check!['runs-on']).toEqual(['self-hosted', 'widget']);
    expect(on.docs!.if).toBe("needs.changes.outputs.docs == 'true'");
    expect(JSON.stringify(on.changes!.steps)).toContain('DOCS_PATHS');
    const off = mk('docs-off', { ...base, docsSkip: false })('ci.yml').jobs;
    expect(Object.keys(off)).toEqual(['check']);
    expect(off.check!.needs).toBeUndefined();
    expect(Object.keys(mk('docs-def', base)('ci.yml').jobs)).toEqual(['check', 'changes']);
    const repo = join(dir, 'docs-repo');
    mkdirSync(join(repo, 'docs'), { recursive: true });
    const vcs = (...a: string[]) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@invalid', ...a], { cwd: repo, encoding: 'utf8' });
    vcs('init', '-q');
    writeFileSync(join(repo, 'a.ts'), '1');
    vcs('add', '-A');
    vcs('commit', '-qm', 'base');
    const sha = vcs('rev-parse', 'HEAD').stdout.trim();
    const docs = (extra: Record<string, string> = {}) => spawnSync(process.execPath, [join(here, 'docs-only.mjs')], { cwd: repo, encoding: 'utf8', env: { ...process.env, BASE: sha, ...extra } }).stdout.trim();
    writeFileSync(join(repo, 'docs/x.md'), 'x');
    writeFileSync(join(repo, 'NOTES.md'), 'x');
    vcs('add', '-A');
    vcs('commit', '-qm', 'docs');
    expect(docs()).toBe('docs=true');
    expect(docs({ DOCS_PATHS: 'docs/**' })).toBe('docs=false');
    expect(docs({ BASE: '0'.repeat(40) })).toBe('docs=false');
    writeFileSync(join(repo, 'a.ts'), '2');
    vcs('add', '-A');
    vcs('commit', '-qm', 'code');
    expect(docs()).toBe('docs=false');
  });
  it('K453: the gate keeps its run title and a 30 minute job cap; a capped e2e prints the running test', () => {
    const gate = mk('cap-gate', { repo: 'acme/widget', runnerLabel: 'widget', queueWaitMinutes: false })('full-gate.yml');
    expect(gate['run-name']).toBe("Full gate ${{ inputs.ref && format('release ref {0}', inputs.ref) || format('PR #{0} {1}', inputs.pr, inputs.sha) }}");
    expect(gate.jobs.gate!['timeout-minutes']).toBe(30);
    const root = join(dir, 'cap-run');
    mkdirSync(root);
    writeFileSync(join(root, 'ci.config.json'), JSON.stringify({ repo: 'acme/widget', runnerLabel: 'widget' }));
    writeFileSync(join(root, 'hang.js'), "require('fs').writeFileSync(process.env.E2E_RUNNING_FILE, 'a.spec.ts:3 slow test');setTimeout(() => {}, 9000);");
    writeFileSync(join(root, 'package.json'), JSON.stringify({ scripts: { 'test:e2e': 'node hang.js' } }));
    const r = spawnSync(process.execPath, [join(here, 'full-gate.mjs'), 'e2e'], { cwd: root, encoding: 'utf8', timeout: 60_000, env: { ...process.env, E2E_CAP_MS: '4000', E2E_KILL_GRACE_MS: '300' } });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('capped after');
    expect(r.stderr).toContain('running: a.spec.ts:3 slow test');
  });
  it('K453: a code file moved into docs/ is not docs-only (--no-renames)', () => {
    const repo = join(dir, 'ren-repo');
    mkdirSync(join(repo, 'docs'), { recursive: true });
    const vcs = (...a: string[]) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@invalid', ...a], { cwd: repo, encoding: 'utf8' });
    vcs('init', '-q');
    writeFileSync(join(repo, 'a.ts'), 'export const a = 1;\n'.repeat(20));
    vcs('add', '-A');
    vcs('commit', '-qm', 'base');
    const sha = vcs('rev-parse', 'HEAD').stdout.trim();
    vcs('mv', 'a.ts', 'docs/a.md');
    vcs('commit', '-qm', 'move');
    const r = spawnSync(process.execPath, [join(here, 'docs-only.mjs')], { cwd: repo, encoding: 'utf8', env: { ...process.env, BASE: sha } });
    expect(r.stdout.trim()).toBe('docs=false');
  });
  it('K453: install-wsl.sh keepalive: task command text, one task and one sleep on a re-run, removal (fake schtasks.exe and pgrep)', () => {
    if (spawnSync('bash', ['--version']).status !== 0) return;
    const bin = join(dir, 'fakebin');
    mkdirSync(bin, { recursive: true });
    const log = join(dir, 'schtasks.log');
    writeFileSync(join(bin, 'schtasks.exe'), `#!/bin/bash\necho "$*" >> "${log.replaceAll('\\', '/')}"\n`);
    writeFileSync(join(bin, 'pgrep'), '#!/bin/bash\n[ "$FAKE_SLEEP" = 1 ]\n');
    chmodSync(join(bin, 'schtasks.exe'), 0o755);
    chmodSync(join(bin, 'pgrep'), 0o755);
    const go = (flag: string, sleeping: string) => {
      writeFileSync(log, '');
      const r = spawnSync('bash', [join(here, 'install-wsl.sh'), flag], { encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH ?? ''}`, RUNNER_REPO: 'x/y', RUNNER_LABEL: 'test', WSL_DISTRO_NAME: 'Dist', FAKE_SLEEP: sleeping } });
      expect(r.status, r.stdout + r.stderr).toBe(0);
      return readFileSync(log, 'utf8').trim().split('\n').filter(Boolean);
    };
    const first = go('--keepalive', '0');
    expect(first[0]).toBe('/Create /F /SC ONLOGON /RL LIMITED /TN WSL keepalive Dist /TR conhost.exe --headless wsl.exe -d Dist -- sleep infinity');
    expect(first[1]).toBe('/Run /TN WSL keepalive Dist');
    const again = go('--keepalive', '1');
    expect(again).toHaveLength(1);
    expect(again[0]).toMatch(/^\/Create \/F /);
    expect(go('--remove-keepalive', '1')).toEqual(['/Delete /F /TN WSL keepalive Dist']);
  });
  it('K454: gateCaps takes workers from HEAVY_WORKERS, and leaves it out when unset', async () => {
    const { gateCaps } = await import('./playwright-caps');
    expect(gateCaps({ HEAVY_WORKERS: '8' })).toEqual({ timeout: 90_000, globalTimeout: 600_000, workers: 8 });
    expect(gateCaps({})).toEqual({ timeout: 90_000, globalTimeout: 600_000 });
  });
  it('K453: the reporter names the test that was interrupted by the cap, and the ones still running', async () => {
    const { default: Reporter } = await import('./playwright-caps');
    const seen: string[] = [];
    const spy = vi.spyOn(console, 'error').mockImplementation((m: unknown) => void seen.push(String(m)));
    const rep = new Reporter();
    const a = { title: 'slow one', location: { file: 'a.spec.ts', line: 3 } };
    const b = { title: 'other', location: { file: 'b.spec.ts', line: 9 } };
    const c = { title: 'done', location: { file: 'c.spec.ts', line: 1 } };
    rep.onTestBegin(c);
    rep.onTestEnd(c, { status: 'passed' });
    rep.onTestBegin(a);
    rep.onTestBegin(b);
    rep.onTestEnd(a, { status: 'interrupted' });
    rep.onEnd({ status: 'timedout' });
    spy.mockRestore();
    expect(seen.join('\n')).toBe('e2e: capped (timedout); running: b.spec.ts:9 other; a.spec.ts:3 slow one');
    expect(seen.join('\n')).not.toContain('done');
  });
  it('K221: concurrency never cancels main', () => {
    for (const f of ['ci.yml', 'full-gate.yml']) expect(render(f)).toContain("cancel-in-progress: ${{ github.ref != 'refs/heads/main' }}");
  });
});

describe('watch-run.mjs (K238)', () => {
  const wdir = mkdtempSync(join(tmpdir(), 'ci-watch-'));
  afterAll(() => rmSync(wdir, { recursive: true, force: true }));
  it('prints the conclusion and each failed step in plain node, and gives up at its timeout', async () => {
    const { createServer } = await import('node:http');
    const srv = createServer((req, res) => {
      res.setHeader('content-type', 'application/json');
      if (req.url?.startsWith('/repos/acme/widget/actions/runs/7/jobs')) res.end('{"jobs":[{"name":"gate","conclusion":"failure","runner_name":"r1","started_at":"a","completed_at":"b","steps":[{"number":1,"name":"ok","conclusion":"success"},{"number":2,"name":"npm run check","conclusion":"failure"}]}]}');
      else if (req.url === '/repos/acme/widget/actions/runs/7') res.end('{"status":"completed","conclusion":"failure"}');
      else if (req.url === '/repos/acme/widget/actions/runs/8') res.end('{"status":"in_progress","conclusion":null}');
      else res.end('{"message":"Not Found"}');
    });
    await new Promise<void>((r) => srv.listen(0, r));
    const port = (srv.address() as { port: number }).port;
    const f = join(wdir, 'watch-run.mjs');
    writeFileSync(f, render('watch-run.mjs'));
    const run = (id: string, env: Record<string, string> = {}) =>
      new Promise<{ status: number | null; stdout: string }>((resolve) => {
        let stdout = '';
        const p = spawn(process.execPath, [f, id], { env: { ...process.env, GH_TOKEN: 'tok', WATCH_API: `http://127.0.0.1:${String(port)}`, WATCH_INTERVAL: '0', ...env } });
        p.stdout.on('data', (d: Buffer) => (stdout += d.toString()));
        p.on('close', (status) => resolve({ status, stdout }));
      });
    const done = await run('7');
    expect(done.status).toBe(1);
    expect(done.stdout).toContain('run 7: completed failure');
    expect(done.stdout).toContain('   step 2 npm run check failure');
    expect(done.stdout).not.toContain('step 1');
    expect((await run('8', { WATCH_TIMEOUT: '0' })).status).toBe(3);
    expect((await run('9')).status).toBe(2);
    srv.close();
  });
});

describe('K909: opt-in statePathsIgnore, gate.autoOnReady, simScript & previewScript', () => {
  type Step = { id?: string; name?: string; if?: string; run?: string; uses?: string; env?: Record<string, string>; 'timeout-minutes'?: number };
  type Job = { name?: string; needs?: string; if?: string; 'runs-on'?: unknown; 'timeout-minutes'?: number; steps: Step[] };
  type Doc = { name?: string; 'run-name'?: string; on: Record<string, Record<string, unknown>>; concurrency?: { group?: string }; jobs: Record<string, Job> };
  const dir = mkdtempSync(join(tmpdir(), 'ci-k909-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  const setup = (name: string, cfg: object) => {
    const root = join(dir, name);
    mkdirSync(join(root, 'kit'), { recursive: true });
    cpSync(here, join(root, 'kit/ci-templates'), { recursive: true });
    writeFileSync(join(root, 'ci.config.json'), JSON.stringify(cfg));
    const run = (...args: string[]) => spawnSync(process.execPath, ['kit/ci-templates/render.mjs', ...args], { cwd: root, encoding: 'utf8' });
    const parse = (f: string): Doc => YAML.parse(readFileSync(join(root, '.github/workflows', f), 'utf8')) as Doc;
    return { root, run, parse };
  };

  it('keeps plain and examples/*.json fixtures unchanged when opt-in flags are absent', () => {
    const plain = setup('plain', { repo: 'acme/widget', runnerLabel: 'widget', queueWaitMinutes: false, docsSkip: false });
    expect(plain.run().status).toBe(0);
    expect(plain.run('--check').status).toBe(0);
    for (const f of ['ci.yml', 'full-gate.yml']) {
      expect(readFileSync(join(plain.root, '.github/workflows', f), 'utf8'), f).toBe(read(`examples/plain.${f}`));
    }
    for (const g of ['ebr', 'imp', 'warps', 'stcc']) {
      const cfg = JSON.parse(read(`examples/${g}.json`)) as { workflows?: string[] };
      const ex = setup(`ex-${g}`, cfg);
      expect(ex.run().status, g).toBe(0);
      expect(ex.run('--check').status, g).toBe(0);
      for (const f of cfg.workflows ?? ['ci.yml', 'full-gate.yml']) {
        const text = readFileSync(join(ex.root, '.github/workflows', f), 'utf8');
        expect(text).not.toContain('docs/SESSION_HANDOFF.md');
        expect(text).not.toContain('sim_smoke');
        expect(text).not.toContain('preview_e2e');
        if (f === 'full-gate.yml') {
          expect(text).not.toMatch(/^\s*pull_request\s*:/m);
          expect(text).not.toMatch(/^\s*pull_request_target\s*:/m);
        }
      }
    }
  });

  it('statePathsIgnore: true adds state-doc paths to ci.yml push.paths-ignore (deduped) and --check enforces it', () => {
    const base = { repo: 'acme/widget', runnerLabel: 'widget', docsSkip: false };
    const only = setup('state-only', { ...base, statePathsIgnore: true });
    expect(only.run().status).toBe(0);
    expect(only.run('--check').status).toBe(0);
    const pushOnly = only.parse('ci.yml').on.push as { 'paths-ignore'?: string[] };
    expect(pushOnly['paths-ignore']).toEqual(['docs/SESSION_HANDOFF.md', 'docs/PROGRESS.md', 'docs/ipc/**']);
    expect(readFileSync(join(only.root, '.github/workflows/full-gate.yml'), 'utf8')).not.toContain('paths-ignore');

    const merged = setup('state-merged', { ...base, pathsIgnore: ['bugs/**', 'docs/PROGRESS.md'], statePathsIgnore: true });
    expect(merged.run().status).toBe(0);
    expect(merged.run('--check').status).toBe(0);
    const pushMerged = merged.parse('ci.yml').on.push as { 'paths-ignore'?: string[] };
    expect(pushMerged['paths-ignore']).toEqual(['bugs/**', 'docs/PROGRESS.md', 'docs/SESSION_HANDOFF.md', 'docs/ipc/**']);

    const ciPath = join(merged.root, '.github/workflows/ci.yml');
    writeFileSync(ciPath, readFileSync(ciPath, 'utf8').replace('bugs/**', 'other/**'));
    expect(merged.run('--check').status).toBe(1);
  });

  it('gate.autoOnReady: true adds pull_request trigger, changes job honoring docsRunsOn/docsPaths, and guards gate', () => {
    const auto = setup('auto-def', { repo: 'acme/widget', runnerLabel: 'widget', gate: { autoOnReady: true } });
    const r = auto.run();
    expect(r.status, r.stderr).toBe(0);
    expect(auto.run('--check').status).toBe(0);
    const raw = readFileSync(join(auto.root, '.github/workflows/full-gate.yml'), 'utf8');
    expect(raw).not.toMatch(/^\s*pull_request_target\s*:/m);
    const doc = auto.parse('full-gate.yml');
    expect(Object.keys(doc.on)).toEqual(['workflow_dispatch', 'pull_request']);
    expect(doc.on.pull_request).toEqual({ types: ['ready_for_review', 'synchronize'] });
    expect(doc['run-name']).toContain('github.event.pull_request.number');
    expect(doc['run-name']).toContain('github.event.pull_request.head.sha');
    expect(doc.concurrency?.group).toContain('github.event.pull_request.number');

    const ch = doc.jobs.changes!;
    expect(ch['runs-on']).toBe('ubuntu-latest');
    expect(ch['timeout-minutes']).toBe(5);
    expect(ch.if).toBe("github.event_name == 'pull_request' && github.repository_owner == 'acme' && !github.event.pull_request.draft");
    expect(JSON.stringify(ch.steps)).toContain('kit/ci-templates/docs-only.mjs');

    const gate = doc.jobs.gate!;
    expect(gate.needs).toBe('changes');
    expect(gate.if).toContain('!cancelled()');
    expect(gate.if).toContain("github.event_name == 'workflow_dispatch' && github.actor == 'acme'");
    expect(gate.if).toContain("github.event_name == 'pull_request' && github.repository_owner == 'acme' && !github.event.pull_request.draft && needs.changes.outputs.docs != 'true'");

    const fgPath = join(auto.root, '.github/workflows/full-gate.yml');
    writeFileSync(fgPath, raw.replace('ready_for_review, synchronize', 'opened'));
    expect(auto.run('--check').status).toBe(1);

    const self = setup('auto-self', { repo: 'acme/widget', runnerLabel: 'widget', docsRunsOn: 'self', docsPaths: ['docs/**', '*.md'], gate: { autoOnReady: true } });
    expect(self.run().status).toBe(0);
    expect(self.run('--check').status).toBe(0);
    const selfCh = self.parse('full-gate.yml').jobs.changes!;
    expect(selfCh['runs-on']).toEqual(['self-hosted', 'widget']);
    expect(selfCh['timeout-minutes']).toBe(5);
    expect(selfCh.steps[1]?.env?.DOCS_PATHS).toBe('docs/**,*.md');

    const noSkip = setup('auto-no-skip', { repo: 'acme/widget', runnerLabel: 'widget', gate: { autoOnReady: true, autoSkipDocs: false } });
    expect(noSkip.run().status).toBe(0);
    expect(noSkip.run('--check').status).toBe(0);
    const noSkipDoc = noSkip.parse('full-gate.yml');
    expect(noSkipDoc.jobs.changes).toBeUndefined();
    expect(noSkipDoc.jobs.gate?.needs).toBeUndefined();
    expect(noSkipDoc.jobs.gate?.if).toContain("github.repository_owner == 'acme' && !github.event.pull_request.draft");
    expect(noSkipDoc.jobs.gate?.if).toContain("github.event_name == 'workflow_dispatch' && github.actor == 'acme'");

    const bad = setup('auto-bad-ci', { repo: 'acme/widget', runnerLabel: 'widget', ci: { autoOnReady: true } });
    expect(bad.run().status).toBe(2);
  });

  it('full-gate.mjs prepare handles pull_request events via GITHUB_EVENT_PATH and refuses external heads', () => {
    const root = mkdtempSync(join(dir, 'pr-ev-'));
    const origin = join(root, 'origin');
    const checkout = join(root, 'checkout');
    const git = (cwd: string, ...args: string[]): string =>
      execFileSync('git', ['-c', 'user.name=gate', '-c', 'user.email=gate@invalid', ...args], { cwd, encoding: 'utf8' }).trim();
    git(root, 'init', '-q', '-b', 'main', origin);
    git(origin, 'commit', '-q', '--allow-empty', '-m', 'base');
    git(origin, 'switch', '-qc', 'topic');
    git(origin, 'commit', '-q', '--allow-empty', '-m', 'topic');
    const head = git(origin, 'rev-parse', 'HEAD');
    git(origin, 'update-ref', 'refs/pull/7/head', head);
    git(origin, 'switch', '-q', 'main');
    git(origin, 'commit', '-q', '--allow-empty', '-m', 'main');
    git(root, 'clone', '-q', pathToFileURL(origin).href, checkout);
    const script = join(root, 'full-gate.mjs');
    const stub = join(root, 'fetch.mjs');
    const evFile = join(root, 'event.json');
    const summary = join(root, 'summary');
    writeFileSync(script, read('full-gate.mjs').replaceAll('{{REPO_SLUG}}', 'acme/widget'));
    writeFileSync(stub, `globalThis.fetch = url => {
      if (url !== 'https://api.github.com/repos/acme/widget/pulls/7') throw Error('unexpected fetch ' + url);
      return Response.json({head: {repo: {full_name: process.env.API_REPO || 'acme/widget'}, sha: process.env.API_SHA || ''}});
    };`);
    const prep = (env: Record<string, string>) =>
      spawnSync(process.execPath, ['--import', pathToFileURL(stub).href, script, 'prepare'], {
        cwd: checkout,
        encoding: 'utf8',
        env: { ...process.env, GITHUB_REPOSITORY: 'acme/widget', GITHUB_EVENT_NAME: 'pull_request', GITHUB_EVENT_PATH: evFile, GITHUB_STEP_SUMMARY: summary, PR: '', SHA: '', REF: '', API_SHA: head, ...env },
      });

    // external fork in event payload: refused before fetch/merge
    const mainSha = git(checkout, 'rev-parse', 'HEAD');
    writeFileSync(evFile, JSON.stringify({ pull_request: { number: 7, head: { sha: head, repo: { full_name: 'evil/widget' } } } }));
    const forkEv = prep({});
    expect(forkEv.status).toBe(1);
    expect(forkEv.stderr).toContain('not in acme/widget: refused');
    expect(git(checkout, 'rev-parse', 'HEAD')).toBe(mainSha);

    // deleted fork (repo: null): refused
    writeFileSync(evFile, JSON.stringify({ pull_request: { number: 7, head: { sha: head, repo: null } } }));
    const nullEv = prep({});
    expect(nullEv.status).toBe(1);
    expect(nullEv.stderr).toContain('not in acme/widget: refused');

    // API returns external repo even if event payload omitted head.repo: still refused
    writeFileSync(evFile, JSON.stringify({ pull_request: { number: 7, head: { sha: head } } }));
    const apiFork = prep({ API_REPO: 'evil/widget' });
    expect(apiFork.status).toBe(1);
    expect(apiFork.stderr).toContain('not in acme/widget: refused');
    expect(git(checkout, 'rev-parse', 'HEAD')).toBe(mainSha);

    // missing GITHUB_EVENT_PATH: refused
    const missing = prep({ GITHUB_EVENT_PATH: join(root, 'missing.json') });
    expect(missing.status).toBe(1);

    // valid same-repo pull_request event: merges pr-head into main
    writeFileSync(evFile, JSON.stringify({ pull_request: { number: 7, head: { sha: head, repo: { full_name: 'acme/widget' } } } }));
    writeFileSync(summary, '');
    const ok = prep({});
    expect(ok.status, ok.stderr).toBe(0);
    const line = `Tested ${git(checkout, 'rev-parse', '--short', 'HEAD')} = main ${git(checkout, 'rev-parse', '--short', 'origin/main')} + PR #7 head ${head.slice(0, 7)}\n`;
    expect(ok.stdout).toBe(line);
    expect(readFileSync(summary, 'utf8')).toBe(line);
    expect(git(checkout, 'show', '-s', '--format=%P')).toBe(`${mainSha} ${head}`);
  });

  it('gate.simScript and gate.previewScript emit receipt-tracked steps right after check and e2e', () => {
    const s = setup('sim-prev', { repo: 'acme/widget', runnerLabel: 'widget', gate: { simScript: 'sim:smoke', previewScript: 'test:e2e:preview' } });
    const r = s.run();
    expect(r.status, r.stderr).toBe(0);
    expect(s.run('--check').status).toBe(0);

    const doc = s.parse('full-gate.yml');
    const steps = doc.jobs.gate!.steps;
    const ids = steps.map((x) => x.id);
    const checkIdx = ids.indexOf('check');
    const simIdx = ids.indexOf('sim_smoke');
    const browsersIdx = ids.indexOf('browsers');
    const e2eIdx = ids.indexOf('e2e');
    const prevIdx = ids.indexOf('preview_e2e');
    const receiptIdx = ids.indexOf('receipt');

    expect(simIdx).toBe(checkIdx + 1);
    expect(browsersIdx).toBe(simIdx + 1);
    expect(prevIdx).toBe(e2eIdx + 1);
    expect(receiptIdx).toBe(prevIdx + 1);

    expect(steps[simIdx]?.run).toBe('npm run sim:smoke');
    expect(steps[simIdx]?.['timeout-minutes']).toBe(30);
    expect(steps[prevIdx]?.['timeout-minutes']).toBe(30);
    expect(steps[prevIdx]?.run).toContain('full-gate.mjs e2e');
    expect(steps[prevIdx]?.env?.E2E_SCRIPTS).toBe('test:e2e:preview');

    const writer = steps[receiptIdx]!;
    const lanes = JSON.parse(writer.env!.LANES!) as Record<string, string>;
    expect(Object.keys(lanes)).toEqual(['node', 'install', 'check', 'sim_smoke', 'browsers', 'e2e', 'preview_e2e']);
    expect(lanes.sim_smoke).toBe('${{ steps.sim_smoke.outcome }}');
    expect(lanes.preview_e2e).toBe('${{ steps.preview_e2e.outcome }}');

    const runDir = mkdtempSync(join(dir, 'receipt-out-'));
    const sha = 'b'.repeat(40);
    const startedAt = '2026-01-01T00:00:00.000Z';
    const laneValues = JSON.stringify(Object.fromEntries(Object.keys(lanes).map((k) => [k, 'success'])));
    const rec = spawnSync(process.execPath, ['-e', writer.run!], {
      cwd: runDir,
      encoding: 'utf8',
      env: { ...process.env, RUNNER_TEMP: runDir, REF: 'v2', RELEASE_SHA: sha, STARTED_AT: startedAt, RUN_URL: 'https://github.com/acme/widget/actions/runs/9', LANES: laneValues },
    });
    expect(rec.status, rec.stderr).toBe(0);
    const parsed = JSON.parse(readFileSync(join(runDir, 'full-gate-receipt.json'), 'utf8')) as { lanes: { name: string; result: string }[] };
    expect(parsed.lanes.map((l) => l.name)).toEqual(['node', 'install', 'check', 'sim_smoke', 'browsers', 'e2e', 'preview_e2e']);

    const fgPath = join(s.root, '.github/workflows/full-gate.yml');
    writeFileSync(fgPath, readFileSync(fgPath, 'utf8').replace('npm run sim:smoke', 'npm run sim:other'));
    expect(s.run('--check').status).toBe(1);

    expect(setup('sim-ci', { repo: 'acme/widget', runnerLabel: 'widget', ci: { simScript: 'sim:smoke' } }).run().status).toBe(2);
    expect(setup('sim-empty', { repo: 'acme/widget', runnerLabel: 'widget', gate: { simScript: ' ' } }).run().status).toBe(2);
  });
});
