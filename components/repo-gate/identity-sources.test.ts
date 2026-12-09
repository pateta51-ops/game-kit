import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkFiles, DEFAULT_CONFIG, main, type Config } from './repo-gate.ts';

const roots: string[] = [];
afterEach(() => { vi.restoreAllMocks(); for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });
const repo = (files: Record<string, string> = {}) => {
  const root = mkdtempSync(join(tmpdir(), 'identity-sources-'));
  roots.push(root);
  execFileSync('git', ['init', '-q'], { cwd: root });
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  execFileSync('git', ['add', '.'], { cwd: root });
  return root;
};
const cards = JSON.stringify([{ id: 'PROMO-7a', name: 'Amber Lantern' }, { id: 'C12a', name: 'Blue Compass' }]);
const required = (path = 'pack/cards.json') => ({ mode: 'required', sources: [{ path, category: 'cards', minNames: 1 }], requiredCategories: ['cards'] });
const config = (identitySources: unknown): Config => ({ ...DEFAULT_CONFIG, contentDir: 'legacy', engineFolders: ['src/engine/'], identitySources } as Config);
const gate = (root: string, cfg: Config) => {
  const lines: string[] = [];
  vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => lines.push(args.map(String).join(' ')));
  vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => lines.push(args.map(String).join(' ')));
  const status = main(root, cfg);
  vi.restoreAllMocks();
  return { status, output: lines.join('\n') };
};

describe('K896 required identity sources', () => {
  it.each([
    ['missing directory', {}, 'pack', 'missing'],
    ['missing file', {}, 'pack/cards.json', 'missing'],
    ['no JSON files', { 'pack/cards.csv': 'id,name' }, 'pack', 'no JSON'],
    ['nested folder omitted', { 'pack/nested/cards.json': cards }, 'pack', 'no JSON'],
    ['unsupported format', { 'pack/cards.csv': 'id,name' }, 'pack/cards.csv', 'JSON'],
    ['malformed JSON', { 'pack/cards.json': '{' }, 'pack/cards.json', 'parse'],
    ['changed schema', { 'pack/cards.json': '[{"cardKey":"C12a","title":"Blue Compass"}]' }, 'pack/cards.json', 'ids'],
    ['empty inventory', { 'pack/cards.json': '[]' }, 'pack/cards.json', 'ids'],
  ])('fails closed for %s', (_name, files, path, why) => {
    const result = gate(repo(files), config(required(path)));
    expect(result.status, result.output).toBe(1);
    expect(result.output).toContain('CONTENT_SOURCE');
    expect(result.output).toContain(why);
    expect(result.output).not.toContain('; clean');
  });

  it('reads required files despite legacy exclusions and catches canonical ids without a dash', () => {
    const root = repo({ 'pack/cards.json': cards, 'src/engine/a.ts': "const x = 'C12a';" });
    const result = gate(root, { ...config(required()), contentSkip: ['cards.json'], cardIdLiteral: '' });
    expect(result.status, result.output).toBe(1);
    expect(result.output).toContain('CONTENT_ID');
    expect(result.output).toContain('C12a');
    expect(result.output).not.toContain('CONTENT_SOURCE');
  });

  it('scans names and dashed ids from all listed categories deterministically', () => {
    const root = repo({ 'pack/base.json': cards, 'pack/extra/bonus.json': '[{"id":"EXTRA-Z9","name":"Copper Bell"}]', 'src/engine/a.ts': "const x = 'Copper Bell'; const y = 'EXTRA-Z9';" });
    const source = { ...required('pack'), sources: [...required('pack').sources, { path: 'pack/extra', category: 'extras' }], requiredCategories: ['cards', 'extras'] };
    const first = gate(root, config(source));
    expect(first.status, first.output).toBe(1);
    expect(first.output).toContain('CONTENT_ID');
    expect(first.output).toContain('CONTENT_NAME');
    expect(first.output).not.toContain('CONTENT_SOURCE');
    expect(gate(root, config(source))).toEqual(first);
  });

  it('requires each declared category even when another source has valid identities', () => {
    const result = gate(repo({ 'pack/cards.json': cards }), config({ ...required(), requiredCategories: ['cards', 'extras'] }));
    expect(result.status, result.output).toBe(1);
    expect(result.output).toContain('category extras');
  });

  it('detects names disappearing from a required schema and insufficient inventory counts', () => {
    const root = repo({ 'pack/cards.json': '[{"id":"C12a","title":"Blue Compass"}]' });
    const result = gate(root, config({ ...required(), sources: [{ path: 'pack/cards.json', category: 'cards', minIds: 2, minNames: 1 }] }));
    expect(result.status, result.output).toBe(1);
    expect(result.output).toContain('found 1 ids, requires 2');
    expect(result.output).toContain('found 0 names, requires 1');
  });

  it('requires checked-out source bytes even when the tracked blob can be read', () => {
    const root = repo({ 'pack/cards.json': cards });
    execFileSync('git', ['-c', 'user.name=Kit', '-c', 'user.email=kit@users.noreply.github.com', 'commit', '-qm', 'fixture'], { cwd: root });
    rmSync(join(root, 'pack/cards.json'));
    const result = gate(root, { ...config(required()), skipMissingBlobs: true });
    expect(result.status, result.output).toBe(1);
    expect(result.output).toContain('CONTENT_SOURCE required source is missing');
  });

  it('checks canonical pack coverage rather than just a nonempty source count', () => {
    const root = repo({ 'pack/cards.json': cards, 'canonical.json': '[{"id":"C12a","name":"Blue Compass"},{"id":"EXTRA-Z9","name":"Copper Bell"}]' });
    const result = gate(root, config({ ...required(), canonical: 'canonical.json' }));
    expect(result.status, result.output).toBe(1);
    expect(result.output).toContain('canonical');
    expect(result.output).toContain('EXTRA-Z9');
    expect(result.output).toContain('Copper Bell');
  });

  it.each([
    ['missing canonical.json', undefined],
    ['empty canonical.json', '[]'],
    ['malformed canonical.json', '{'],
  ])('rejects %s', (_name, canonical) => {
    const result = gate(repo({ 'pack/cards.json': cards, ...(canonical === undefined ? {} : { 'canonical.json': canonical }) }), config({ ...required(), canonical: 'canonical.json' }));
    expect(result.status, result.output).toBe(1);
    expect(result.output).toContain('canonical.json');
    expect(result.output).toContain('CONTENT_SOURCE');
  });

  it('passes a complete pack without treating short ids as bare variable names', () => {
    const root = repo({ 'pack/cards.json': cards, 'canonical.json': cards, 'src/engine/a.ts': 'const C12a = 2;' });
    const result = gate(root, config({ ...required(), canonical: 'canonical.json' }));
    expect(result.status, result.output).toBe(0);
    expect(result.output).toContain('2 content ids, 2 names');
  });

  it.each([null, {}, { mode: 'required', sources: [] }, { mode: 'required', sources: [{ path: 'pack/cards.json', category: 'cards', minIds: -1 }] }, { mode: 'required', sources: [{ path: 'pack/cards.json', category: 'cards', minIds: null }] }, { mode: 'required', sources: [{ path: 'pack/cards.json', category: 'cards', minId: 10 }] }, { ...required(), requiredCategories: 'cards' }, { ...required(), canonical: relative('child', 'pack.json') }, { ...required(), recursive: true }, { mode: 'none' }, { mode: 'none', reason: 'none', sources: [] }])('rejects invalid explicit configuration %j', (source) => {
    const result = gate(repo({ 'pack/cards.json': cards }), config(source));
    expect(result.status, result.output).toBe(1);
    expect(result.output).toContain('CONTENT_SOURCE');
  });

  it('rejects whitespace-only identities as an empty required inventory', () => {
    const root = repo({ 'pack/cards.json': JSON.stringify([{ id: '   ', name: ' ' }]) });
    const result = gate(root, config(required()));
    expect(result.status, result.output).toBe(1);
    expect(result.output).toContain('found 0 ids');
    expect(result.output).toContain('found 0 names');
  });

  it.skipIf(process.platform === 'win32')('rejects a source or canonical pack escaping through a parent symlink', () => {
    const root = repo({ 'pack/cards.json': cards });
    const external = repo({ 'cards.json': cards });
    symlinkSync(external, join(root, 'pack', 'linked'), 'dir');
    const source = gate(root, config(required('pack/linked/cards.json')));
    expect(source.status, source.output).toBe(1);
    expect(source.output).toContain('CONTENT_SOURCE');
    const canonical = gate(root, config({ ...required(), canonical: 'pack/linked/cards.json' }));
    expect(canonical.status, canonical.output).toBe(1);
    expect(canonical.output).toContain('CONTENT_SOURCE');
  });

  it('keeps legacy and explicitly non-card games compatible', () => {
    const root = repo();
    expect(gate(root, DEFAULT_CONFIG).status).toBe(0);
    expect(gate(root, config({ mode: 'none', reason: 'No identity-bearing content in this game.' })).status).toBe(0);
  });

  it('reports the real CLI exit code for clean, missing-source and malformed-source runs', () => {
    const root = repo({ 'pack/cards.json': cards });
    const run = (source: unknown) => {
      writeFileSync(join(root, 'repo-gate.config.json'), JSON.stringify(config(source)));
      return spawnSync(process.execPath, [join(import.meta.dirname, 'repo-gate.ts')], { cwd: root, encoding: 'utf8' });
    };
    const clean = run(required());
    expect(clean.status, clean.stdout + clean.stderr).toBe(0);
    const missing = run(required('missing'));
    expect(missing.status, missing.stdout + missing.stderr).toBe(1);
    expect(missing.stdout).toContain('CONTENT_SOURCE');
    writeFileSync(join(root, 'pack/cards.json'), '{');
    const malformed = run(required());
    expect(malformed.status, malformed.stdout + malformed.stderr).toBe(1);
    expect(malformed.stdout).toContain('parse');
  });
});

describe('K896 engine exception paths', () => {
  const scan = (path: string, engineAllowed: string[]) => checkFiles([{ path, bytes: 10, text: "'PROMO-7a'" }], new Set(['PROMO-7a']), new Set(), { ...DEFAULT_CONFIG, engineFolders: ['src/engine'], engineAllowed });
  it('exempts the exact file without exempting extensions or prefix siblings', () => {
    expect(scan('src/engine/contract.ts', ['src/engine/contract.ts'])).toEqual([]);
    expect(scan('src/engine/contract.tsx', ['src/engine/contract.ts'])).toHaveLength(1);
    expect(scan('src/engine/contract.ts.backup', ['src/engine/contract.ts'])).toHaveLength(1);
  });
  it('matches engineFolders by path prefix as before', () => {
    const scanIn = (path: string, engineFolders: string[]) => checkFiles([{ path, bytes: 10, text: "'PROMO-7a'" }], new Set(['PROMO-7a']), new Set(), { ...DEFAULT_CONFIG, engineFolders });
    expect(scanIn('src/x.ts', [''])).toHaveLength(1);
    expect(scanIn('src/engine-rs/x.ts', ['src/engine'])).toHaveLength(1);
    expect(scanIn('src/engineX.ts', ['src/engine'])).toHaveLength(1);
  });
  it('matches engineAllowed entries as written: ./ and empty entries exempt nothing, as on main', () => {
    expect(scan('src/engine/types/t.ts', ['./src/engine/types/'])).toHaveLength(1);
    expect(scan('src/engine/types/t.ts', [''])).toHaveLength(1);
  });
  it('preserves folder exceptions with or without a trailing slash', () => {
    expect(scan('src/engine/types/a.ts', ['src/engine/types/'])).toEqual([]);
    expect(scan('src/engine/types/a.ts', ['src/engine/types'])).toEqual([]);
    expect(scan('src/engine/types-extra/a.ts', ['src/engine/types'])).toHaveLength(1);
  });
});

describe('K896 empty identity inventory', () => {
  it('fails when a required source with minIds 0 holds no identities', () => {
    const result = gate(repo({ 'pack/cards.json': '[]' }), config({ mode: 'required', sources: [{ path: 'pack/cards.json', category: 'cards', minIds: 0 }], requiredCategories: ['cards'] }));
    expect(result.status, result.output).toBe(1);
    expect(result.output).toContain('required sources produced no identities');
  });
});
