import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('./plancheck.py', import.meta.url));
const python = ['python3', 'python'].find(exe => spawnSync(exe, ['--version']).status === 0);
const folders: string[] = [];
afterEach(() => { for (const dir of folders.splice(0)) rmSync(dir, { recursive: true, force: true }); });
const base = { 'index.ts': 'export const target = 1;\n', 'component.json': '{"name":"sample","needs":[]}' };
const plan = `# Plan

## 1. Rules
- **SET-01** The stock starts empty.

## 2. Scenario catalogue
| ID | Rules | Expected |
|---|---|---|
| SC-01 | SET-01 | Stock is empty. |

## 3. Implementation phases
#### Phase 1 — Owner
SC-01. \`rules.ts\` writes \`change\` and reads \`value\`; \`owner.test.ts\`.
#### Phase 2 — Consumer
SC-01.

## 4. Reuse map
Pin tag v1.0.0.

## 5. Shared rules
| Quantity (codes) | Source kinds | Owner module: write; read | Owner phase | First user | Kit part | Combination test | Bypass test |
|---|---|---|---|---|---|---|---|
| Stock | actions | \`rules.ts\`: \`change\`; \`value\` | 1 | C1 | \`sample:target\` | \`owner.test.ts\` | spy owner writes |

## 6. Work order
| Batch | Phases | Depends on |
|---|---|---|
| S0 | 0 | — |
| S1 | 1 | S0 |
| C1 | 2 | S1 |
| U1 | 7 | S0 |

#### Batch S1 — Owner
Must use: sample:target
`;

type Files = Record<string, string | null>;
type Metadata = Record<string, { entry?: string[]; exports?: string }>;
type Options = { files?: Files; later?: Files; metadata?: Metadata; laterMetadata?: Metadata; installed?: string;
  installedFiles?: Files; text?: string; strict?: boolean; source?: boolean; tag?: string; lockCommit?: string; flags?: string[] };
function write(root: string, files: Files) {
  for (const [name, text] of Object.entries(files)) {
    const file = join(root, name);
    if (text === null) { rmSync(file, { force: true }); continue; }
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
  }
}
function git(root: string, ...args: string[]) {
  const result = spawnSync('git', ['-C', root, ...args], { encoding: 'utf8' });
  expect(result.status, result.stderr).toBe(0);
  return result.stdout.trim();
}
function run({ files = {}, later, metadata = {}, laterMetadata, installed, installedFiles = {}, text = plan,
  strict = true, source = true, tag = 'v1.0.0', lockCommit, flags = [] }: Options = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'public-exports-'));
  folders.push(dir);
  const kit = join(dir, 'source'), game = join(dir, 'game');
  mkdirSync(kit);
  git(kit, 'init', '--quiet');
  write(kit, { 'docs/PLAN.md': '# Plan\n', 'kit.mjs': '', 'docs/catalog-notes.json': JSON.stringify(metadata) });
  write(join(kit, 'components/sample'), { ...base, ...files });
  git(kit, 'add', '.');
  git(kit, '-c', 'user.name=kit-test', '-c', 'user.email=kit-test@users.noreply.github.com', 'commit', '--quiet', '-m', 'fixture');
  git(kit, 'tag', 'v1.0.0');
  const commits: Record<string, string> = { 'v1.0.0': git(kit, 'rev-parse', 'HEAD') };
  if (later) {
    write(join(kit, 'components/sample'), later);
    if (laterMetadata) write(kit, { 'docs/catalog-notes.json': JSON.stringify(laterMetadata) });
    git(kit, 'add', '.');
    git(kit, '-c', 'user.name=kit-test', '-c', 'user.email=kit-test@users.noreply.github.com', 'commit', '--quiet', '-m', 'later fixture');
    git(kit, 'tag', 'v1.1.0');
    commits['v1.1.0'] = git(kit, 'rev-parse', 'HEAD');
  }
  write(game, { 'docs/plan.md': text.replace('Pin tag v1.0.0.', `Pin tag ${tag}.`) });
  if (installed) {
    write(join(game, 'kit/sample'), { ...base, ...files, ...(installed === 'v1.1.0' ? later : {}), ...installedFiles });
    write(game, { 'kit/kit.lock.json': JSON.stringify({ ref: installed, commit: lockCommit ?? commits[installed], components: { sample: {} } }) });
  }
  const args = [script, 'docs/plan.md', '--cards-optional', '--depth-optional', '--kit-optional', '--sessions-optional',
    '--links-optional', '--no-catalogue', ...(strict ? ['--public-exports'] : []), ...(source ? ['--kit', kit] : []), ...flags];
  const result = spawnSync(python ?? 'python3', args, { cwd: game, encoding: 'utf8' });
  expect(result.stderr).toBe('');
  return { status: result.status, output: result.stdout.replaceAll('\r\n', '\n'), commits };
}
function good(options: Options, status: string) {
  const result = run(options);
  expect(result.status, result.output).toBe(0);
  expect(result.output).toContain(status);
  return result;
}
function bad(options: Options, reason: string) {
  const result = run(options);
  expect(result.status, result.output).toBe(1);
  expect(result.output).toContain('PROBLEM shared: Stock: sample:target; owner S1; required ');
  expect(result.output).toContain(reason);
  return result;
}

describe.skipIf(!python)('pinned public exports (K900)', () => {
  it('accepts an installed public export at its exact tag and commit', () => {
    const result = good({ installed: 'v1.0.0' }, 'public export verified in installed modules');
    expect(result.output).toContain(`required v1.0.0; actual installed v1.0.0@${result.commits['v1.0.0']}`);
  });
  it('reports declared-only validation separately when no kit is installed', () => {
    good({}, 'public export verified at declared tag; installed kit unavailable');
  });
  it('does not treat an incidental version mention as a declared pin', () => {
    bad({ text: plan.replace('Pin tag v1.0.0.', 'A future feature is planned for v1.0.0.') }, 'unable to verify: no declared or installed release tag');
  });
  it('rejects a missing public export', () => bad({ files: { 'index.ts': 'export const other = 1;' } }, 'no public export target'));
  it('rejects a private function of the expected name', () => bad({ files: { 'index.ts': 'function target() {}\nexport const other = 1;' } }, 'no public export target'));
  it('rejects README-only mentions', () => bad({ files: { 'index.ts': 'export const other = 1;', 'README.md': 'Use target.' } }, 'no public export target'));
  it('rejects test-only mentions', () => bad({ files: { 'index.ts': 'export const other = 1;', 'sample.test.ts': 'export const target = 1;' } }, 'no public export target'));
  it('does not count a name reexported from a test-only file as public (K900)', () => bad({ files: { 'index.ts': 'export { target } from "./sample.test.ts";', 'sample.test.ts': 'export const target = 1;' } }, 'unable to verify'));
  it('resolves named aliases and star reexports from the public entry', () => {
    good({ files: { 'index.ts': 'export * from "./public.ts";', 'public.ts': 'export { actual as target } from "./value.ts";', 'value.ts': 'export const actual = 1;' } }, 'public export verified at declared tag');
  });
  it('does not accept a dangling reexport', () => bad({ files: { 'index.ts': 'export { target } from "./missing.ts";' } }, 'unable to verify'));
  it('does not read an export added after the pin from checkout HEAD', () => {
    bad({ files: { 'index.ts': 'export const other = 1;' }, later: { 'index.ts': 'export const target = 1;' } }, 'no public export target');
  });
  it('does not accept an export removed at the required tag', () => {
    bad({ later: { 'index.ts': 'export const other = 1;' }, tag: 'v1.1.0' }, 'no public export target');
  });
  it('accepts an explicit alternative public entry from pinned metadata', () => {
    good({ files: { 'index.ts': null, 'api.ts': 'export const target = 1;' }, metadata: { sample: { entry: ['api.ts'] } } }, 'public export verified at declared tag');
  });
  it('ignores later entry metadata and private implementation paths', () => {
    bad({ files: { 'index.ts': 'export const other = 1;', 'private.ts': 'export const target = 1;' }, later: { 'README.md': 'later' }, laterMetadata: { sample: { entry: ['private.ts'] } } }, 'no public export target');
  });
  it('rejects a claimed prose exports list without a public symbol', () => {
    bad({ files: { 'index.ts': 'export const other = 1;' }, metadata: { sample: { exports: '`target`' } } }, 'no public export target');
  });
  it('verifies an eligible planned upgrade but says it is not installed', () => {
    const result = good({ files: { 'index.ts': 'export const other = 1;' }, later: { 'index.ts': 'export const target = 1;' }, installed: 'v1.0.0', text: plan + '\nS0 pulls v1.1.0\n' }, 'planned public export verified; upgrade not installed');
    expect(result.output).toContain(`required v1.1.0 (after S0); actual installed v1.0.0@${result.commits['v1.0.0']}`);
  });
  it.each(['U1', 'C1', 'S1'])('does not use a planned upgrade in %s for an earlier or unrelated owner', batch => {
    bad({ files: { 'index.ts': 'export const other = 1;' }, later: { 'index.ts': 'export const target = 1;' }, text: plan + `\n${batch} pulls v1.1.0\n` }, 'required v1.0.0');
  });
  it('ignores fenced upgrade declarations', () => {
    bad({ files: { 'index.ts': 'export const other = 1;' }, later: { 'index.ts': 'export const target = 1;' }, text: plan + '\n```text\nS0 pulls v1.1.0\n```\n' }, 'required v1.0.0');
  });
  it('uses the final ordered predecessor upgrade even when it removed the export', () => {
    bad({ later: { 'index.ts': 'export const other = 1;' }, text: plan.replace('| S1 | 1 | S0 |', '| S1 | 1 | U1 |') + '\nS0 pulls v1.0.0\nU1 pulls v1.1.0\n' }, 'required v1.1.0 (after U1)');
  });
  it('rejects conflicting upgrades in incomparable predecessors', () => {
    bad({ later: { 'README.md': 'later' }, text: plan.replace('| S1 | 1 | S0 |', '| S1 | 1 | S0, U1 |').replace('| U1 | 7 | S0 |', '| U1 | 7 | — |') + '\nS0 pulls v1.0.0\nU1 pulls v1.1.0\n' }, 'unable to verify: ambiguous predecessor upgrades');
  });
  it('rejects an upgrade assigned to an undefined predecessor batch', () => {
    bad({ files: { 'index.ts': 'export const other = 1;' }, later: { 'index.ts': 'export const target = 1;' }, text: plan.replace('| S0 | 0 | — |\n', '') + '\nS0 pulls v1.1.0\n' }, 'unable to verify: owner dependency chain is missing or cyclic');
  });
  it('rejects cycles among earlier batches even when the owner is outside the cycle', () => {
    bad({ text: plan.replace('| S0 | 0 | — |', '| S0 | 0 | U1 |') }, 'unable to verify: owner dependency chain is missing or cyclic');
  });
  it('reports a declared pin that differs from the installed version', () => {
    bad({ later: { 'README.md': 'later' }, installed: 'v1.0.0', tag: 'v1.1.0' }, 'installed pin differs without an eligible predecessor upgrade');
  });
  it('rejects an installed module missing its pinned export', () => {
    bad({ installed: 'v1.0.0', installedFiles: { 'index.ts': 'export const other = 1;' } }, 'installed modules have no public export target');
  });
  it('does not verify a moved tag or mismatched lock commit', () => {
    bad({ installed: 'v1.0.0', lockCommit: '1'.repeat(40) }, 'unable to verify: installed lock commit does not match tag');
  });
  it('fails closed when the required tag is absent', () => bad({ tag: 'v9.9.9' }, 'unable to verify: tag v9.9.9 is unavailable'));
  it('keeps readable installed identity when a required tag is unavailable', () => {
    const result = bad({ installed: 'v1.0.0', tag: 'v9.9.9' }, 'unable to verify: tag v9.9.9 is unavailable');
    expect(result.output).toContain(`actual installed v1.0.0@${result.commits['v1.0.0']}`);
  });
  it('requires a source checkout for pinned entry metadata', () => bad({ source: false, installed: 'v1.0.0' }, 'unable to verify: --kit must name a Git checkout'));
  it('rejects entry metadata escaping a component', () => bad({ metadata: { sample: { entry: [relative('child', 'other/index.ts')] } } }, 'unable to verify: invalid public entry'));
  it('does not let the optional legacy flag downgrade strict failures', () => {
    const result = run({ flags: ['--shared-optional'] });
    expect(result.status).toBe(1);
    expect(result.output).toContain('--public-exports cannot be combined with --shared-optional');
  });
  it('keeps legacy name checks explicit about their limited evidence', () => {
    good({ strict: false, files: { 'index.ts': 'export const other = 1;', 'README.md': 'target' } }, 'textual name checks only; public exports and pins are unverified (use --public-exports)');
  });
});
