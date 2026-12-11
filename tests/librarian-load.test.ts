import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path, { dirname } from 'node:path';
import { afterAll, expect, it } from 'vitest';

// K914: the librarian's load list names the kit tag and the part count; the count must match the components folder.
const KIT = dirname(import.meta.dirname);
const SCRIPT = path.join(KIT, 'scripts', 'librarian-load.mjs');
const run = (...args: string[]) => spawnSync('node', [SCRIPT, ...args], { encoding: 'utf8' });
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'librarian-load-'));
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));
const put = (f: string, text: string) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), text); };
const LOAD = ['AGENTS.md', 'docs/CATALOG.md', 'docs/recipes/mechanics.md', 'docs/recipes/agent-workflow.md', 'components/engine-core/README.md', 'components/card-language/README.md', 'components/card-harness/README.md', 'components/sim-pool/README.md'];
const PARTS = ['engine-core', 'card-language', 'card-harness', 'sim-pool'];
const catalog = (names: string[]) => '# Component catalog\n\n| Component | Use it when |\n|---|---|\n' + names.map((n) => `| [\`${n}\`](#${n}) | x |\n`).join('');

it("this kit's catalogue count equals its components folder", () => {
  const r = run('--json');
  expect(r.status, r.stderr).toBe(0);
  const o = JSON.parse(r.stdout) as { tag: string; parts: number; files: { file: string; bytes: number | null }[]; problems: string[] };
  const folders = fs.readdirSync(path.join(KIT, 'components')).filter((d) => fs.existsSync(path.join(KIT, 'components', d, 'component.json'))).length;
  expect(o.parts).toBe(folders);
  expect(o.files.map((f) => f.file)).toEqual(LOAD);
  expect(o.files.every((f) => (f.bytes ?? 0) > 0)).toBe(true);
  expect(o.tag).not.toBe('');
  expect(o.problems).toEqual([]);
});

it('prints the list, the tag and the count, and fails when the count or a file is off', () => {
  for (const f of LOAD) put(f, 'x\n');
  for (const p of PARTS) put(`components/${p}/component.json`, '{}\n');
  put('docs/CATALOG.md', catalog(PARTS));
  const ok = run(root);
  expect(ok.status, ok.stderr).toBe(0);
  expect(ok.stdout).toMatch(/^Kit librarian load list: kit .+, 4 parts\n- AGENTS\.md \(0 KB\)\n/);
  expect(ok.stdout).toContain('Read all 8 in full');

  put('components/new-part/component.json', '{}\n');
  const stale = run(root);
  expect(stale.status).toBe(1);
  expect(stale.stderr).toContain('docs/CATALOG.md lists 4 parts, the components folder holds 5');

  put('docs/CATALOG.md', catalog([...PARTS, 'new-part']));
  fs.rmSync(path.join(root, 'components', 'sim-pool', 'README.md'));
  const gone = run(root);
  expect(gone.status).toBe(1);
  expect(gone.stderr).toContain('components/sim-pool/README.md is missing');
});
