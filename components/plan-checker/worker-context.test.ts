import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { candidates } from './plancheck.ts';

const roots: string[] = [];
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });
const fixture = (text: string, files: Record<string, string> = {}) => {
  const root = mkdtempSync(join(tmpdir(), 'worker-context-'));
  roots.push(root);
  for (const [path, content] of Object.entries({ 'docs/PLAN.md': text, ...files })) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
};
const run = (root: string, ...flags: string[]) => {
  const plain = flags.some(f => f.startsWith('--plain'));
  let script = join(import.meta.dirname, 'plancheck.py');
  if (flags.includes('--plain-alone') || flags.includes('--alone')) {
    const lone = mkdtempSync(join(tmpdir(), 'alone-'));
    roots.push(lone);
    script = join(lone, 'plancheck.py');
    writeFileSync(script, readFileSync(join(import.meta.dirname, 'plancheck.py')));
  }
  const py = candidates(process.env, process.platform)[0] ?? ['python'];
  const result = spawnSync(py[0] ?? 'python', [...py.slice(1), '-X', 'utf8', script, join(root, 'docs/PLAN.md'), '--batch', 'S1', ...(plain ? [] : ['--context']), ...flags.filter(f => !f.startsWith('--plain') && f !== '--alone')], { cwd: root, encoding: 'utf8' });
  return { code: result.status, out: result.stdout, err: result.stderr };
};
interface Ref { document: string; selector: { kind: string; value: string }; origins: { scope: string; line: number }[] }
interface Manifest { complete: boolean; orders: { document: string; scope: string; name: string; startLine: number; endLine: number }[]; references: Ref[]; sources: { document: string; sha256: string }[]; material: { document: string; startLine: number; endLine: number }[]; diagnostics: { message: string }[]; context: { characters: number } }
const manifest = (root: string) => { const result = run(root, '--packet-manifest'); return { ...result, data: JSON.parse(result.out) as Manifest }; };
const order = (read: string, rest = '') => `# Plan\n\n## Batch S1\n\n**Read first:** ${read}\n\nBuild the receiver.\n\n${rest}`;

describe('K899 source-qualified worker context', () => {
  it('keeps an archived project inside an enclosing repository rooted at its own package', () => {
    const root = fixture('# Outer plan\n', { 'archive/docs/PLAN.md': order('AGENTS.md'), 'archive/package.json': '{}', 'archive/AGENTS.md': 'Archived project duty.\n' });
    mkdirSync(join(root, '.git'));
    const result = manifest(join(root, 'archive'));
    expect(result.code, result.err).toBe(0);
    expect(result.data.references[0]?.document).toBe('AGENTS.md');
  });

  it('does not turn external document sections into plan sections', () => {
    const root = fixture(order('`docs/experience/BRIEF.md` §4', '## 4 Engine\n\nWrong document.\n'), { 'docs/experience/BRIEF.md': '# Brief\n\n## 4 Table\n\nCorrect document.\n' });
    const result = run(root);
    expect(result.code, result.err).toBe(0);
    expect(result.out).toContain('docs/experience/BRIEF.md');
    expect(result.out).not.toMatch(/^ {2}§4: lines/m);
  });

  it('resolves the BRIEF alias through an explicitly qualified generic source', () => {
    const root = fixture(order('BRIEF §4', '## Sources\n\nThe experience contract is docs/design/BRIEF.md.\n'), { 'docs/design/BRIEF.md': '## 4 Experience\n\nRequired experience duty.\n' });
    const result = manifest(root);
    expect(result.code, result.err).toBe(0);
    expect(result.data.references[0]?.document).toBe('docs/design/BRIEF.md');
  });

  it('does not guess a game-specific BRIEF path when the alias is not qualified', () => {
    const root = fixture(order('BRIEF §4'), { 'docs/experience/BRIEF.md': '## 4 Experience\n\nUndeclared alias target.\n' });
    expect(manifest(root).code).toBe(1);
    expect(run(root).code).toBe(0);
  });

  it('keeps document identity through a mixed section range and list', () => {
    const root = fixture(order('docs/experience/BRIEF.md §§4–5, 7 and 10'), { 'docs/experience/BRIEF.md': [4, 5, 6, 7, 10].map(n => `## ${n} Topic\n\nText ${n}.\n`).join('\n') });
    const result = manifest(root);
    expect(result.code, result.err).toBe(0);
    expect(result.data.references.map(r => [r.document, r.selector.value])).toEqual([['docs/experience/BRIEF.md', '4'], ['docs/experience/BRIEF.md', '5'], ['docs/experience/BRIEF.md', '7'], ['docs/experience/BRIEF.md', '10']]);
  });

  it('inherits a qualified document across read-list lines and accepts an explicit trailing qualifier', () => {
    const root = fixture(order('docs/other.md\n- §4\n- §5\n\nRead first: §6 of docs/other.md', '## 4 Wrong\n\nNot the source.\n'), { 'docs/other.md': '## 4 Four\n\nFour.\n\n## 5 Five\n\nFive.\n\n## 6 Six\n\nSix.\n' });
    const result = manifest(root);
    expect(result.code, result.err).toBe(0);
    expect(result.data.references.map(r => [r.document, r.selector.value])).toEqual([['docs/other.md', '4'], ['docs/other.md', '5'], ['docs/other.md', '6']]);
  });

  it('resolves a basename only from one explicit qualified path already named in the plan', () => {
    const root = fixture(order('RULES.md §4', '## Sources\n\nThe rules are docs/game/RULES.md.\n'), { 'docs/game/RULES.md': '## 4 Rules\n\nRequired rule.\n' });
    const result = manifest(root);
    expect(result.code, result.err).toBe(0);
    expect(result.data.references[0]?.document).toBe('docs/game/RULES.md');
  });

  it('excludes historical basename hints from current document selection', () => {
    const root = fixture(order('RULES.md §4', '## Sources\n\nUse docs/current/RULES.md.\n\n## Historical example\n\nPreviously docs/old/RULES.md.\n'), { 'docs/current/RULES.md': '## 4 Rules\n\nCurrent duty.\n', 'docs/old/RULES.md': '## 4 Old\n\nOld duty.\n' });
    const result = manifest(root);
    expect(result.code, result.err).toBe(0);
    expect(result.data.references[0]?.document).toBe('docs/current/RULES.md');
  });

  it('resolves selected-source reading directives transitively with source-relative sections and finite cycles', () => {
    const root = fixture(order('docs/rules.md §1'), { 'docs/rules.md': '## 1 Rules\n\nRead first: §2.\n\n## 2 Supporting rule\n\nRead first: docs/other.md.\n\nSupporting duty.\n', 'docs/other.md': '# Other\n\nRead first: docs/rules.md §1.\n\nFinal duty.\n' });
    const result = manifest(root);
    expect(result.code, result.err).toBe(0);
    expect(result.data.references.map(r => [r.document, r.selector.value])).toEqual([['docs/rules.md', '1'], ['docs/rules.md', '2'], ['docs/other.md', '']]);
    expect(run(root, '--packet').out.match(/Final duty\./g)).toHaveLength(1);
  });

  it('fails when a selected mandatory section itself declares an unresolved source', () => {
    const root = fixture(order('docs/rules.md §1'), { 'docs/rules.md': '## 1 Rules\n\nRead first: docs/missing.md.\n' });
    const result = manifest(root);
    expect(result.code).toBe(1);
    expect(result.data.diagnostics.some(d => d.message.includes('docs/missing.md'))).toBe(true);
  });

  it('keeps sentence punctuation outside an explicit identifier selector', () => {
    const root = fixture(order('docs/rules.md#rule:PAY-01.'), { 'docs/rules.md': '# Rules\n\n**PAY-01** Required duty.\n' });
    const result = manifest(root);
    expect(result.code, result.err).toBe(0);
    expect(result.data.references[0]?.selector.value).toBe('PAY-01');
  });

  it('keeps standalone file items separate from a following plan section', () => {
    const root = fixture(order('§4, `docs/owners.md` (the owner column), §5', '## 4 First\n\nFirst.\n\n## 5 Second\n\nSecond.\n'), { 'docs/owners.md': '# Owners\n\nOwner table.\n' });
    const result = manifest(root);
    expect(result.code, result.err).toBe(0);
    expect(result.data.references.map(r => [r.document, r.selector.kind, r.selector.value])).toEqual([['docs/PLAN.md', 'section', '4'], ['docs/owners.md', 'file', ''], ['docs/PLAN.md', 'section', '5']]);
  });

  it('does not turn a print command after a mandatory read into a request for the entire plan', () => {
    const root = fixture('# Plan\n\n## Shared preamble\n\n````text\nRead AGENTS.md and only the order’s Read first sections.\nPrint the order with python plancheck.py docs/PLAN.md.\nRead first: §4.\n````\n\n## Batch S1\n\nBuild one receiver.\n\n## 4 Rules\n\nRequired rule.\n', { 'AGENTS.md': 'Work carefully.\n' });
    const result = manifest(root);
    expect(result.code, result.err).toBe(0);
    expect(result.data.references.map(r => [r.document, r.selector.kind])).toEqual([['AGENTS.md', 'file'], ['docs/PLAN.md', 'section']]);
  });

  it('inherits mandatory preamble and phase references, including an operative fenced preamble', () => {
    const root = fixture('# Plan\n\n## Shared preamble\n\n````text\nRead first for all batches: §1.\n````\n\n## Session plan\n\n| Batch | Phases |\n| --- | --- |\n| S1 | E1 |\n\n## Phase E1\n\nRead first: §2.\n\n## Batch S1\n\nRead first: §3.\n\n## 1 Common\n\nCommon duty.\n\n## 2 Engine\n\nEngine duty.\n\n## 3 Batch\n\nBatch duty.\n');
    const result = manifest(root);
    expect(result.code, result.err).toBe(0);
    expect(result.data.references.map(r => r.selector.value)).toEqual(['1', '3', '2']);
    expect(result.data.references[0]?.origins[0]?.scope).toBe('preamble');
    expect(result.data.orders.map(o => [o.document, o.scope, o.name])).toEqual([['docs/PLAN.md', 'preamble', 'Shared preamble'], ['docs/PLAN.md', 'batch', 'S1'], ['docs/PLAN.md', 'phase', 'E1']]);
    expect(result.data.orders.every(o => o.startLine > 0 && o.endLine >= o.startLine)).toBe(true);
    const packet = run(root, '--packet');
    for (const text of ['Common duty.', 'Engine duty.', 'Batch duty.']) expect(packet.out).toContain(text);
  });

  it('deduplicates qualified references while preserving each origin', () => {
    const root = fixture('# Plan\n\n## Shared preamble\n\nRead first: §4.\n\n## Batch S1\n\nRead first: §4, §4.\n\n## 4 Rules\n\nExactly one excerpt.\n');
    const result = manifest(root);
    expect(result.data.references).toHaveLength(1);
    expect(result.data.references[0]?.origins).toHaveLength(2);
    expect(run(root, '--packet').out.match(/Exactly one excerpt\./g)).toHaveLength(1);
  });

  it('includes nested parent lead context without unrelated sibling sections', () => {
    const root = fixture(order('§4.2.1', '## 4 Rules\n\nParent duty.\n\n### 4.1 Other\n\nUnrelated sibling.\n\n### 4.2 Branch\n\nIntermediate duty.\n\n#### 4.2.1 Leaf\n\nLeaf duty.\n\n#### 4.2.2 Other\n\nUnrelated leaf.\n'));
    const result = run(root, '--packet');
    expect(result.code, result.err).toBe(0);
    for (const text of ['Parent duty.', 'Intermediate duty.', 'Leaf duty.']) expect(result.out).toContain(text);
    for (const text of ['Unrelated sibling.', 'Unrelated leaf.']) expect(result.out).not.toContain(text);
  });

  it.each(['§99', 'docs/missing.md §1', 'docs/PLAN.md#rule:MISSING-01'])('reports mandatory unresolved reference %s', read => {
    const root = fixture(order(read));
    const result = manifest(root);
    expect(result.code).toBe(1);
    expect(result.data.complete).toBe(false);
    expect(result.data.diagnostics.length).toBeGreaterThan(0);
    expect(run(root, '--strict-refs').code).toBe(1);
    expect(run(root).code).toBe(0);
  });

  it('reports duplicate section identities and ambiguous file paths rather than guessing', () => {
    const duplicate = manifest(fixture(order('§4', '## 4 First\n\nA.\n\n## 4 Second\n\nB.\n')));
    expect(duplicate.code).toBe(1);
    expect(duplicate.data.diagnostics.some(d => /ambiguous/i.test(d.message))).toBe(true);
    const paths = manifest(fixture(order('RULES.md §4'), { 'RULES.md': '## 4 Root\n', 'docs/RULES.md': '## 4 Docs\n' }));
    expect(paths.code).toBe(1);
    expect(paths.data.diagnostics.some(d => /ambiguous/i.test(d.message))).toBe(true);
  });

  it('ignores example fences, quoted instructions and explicitly historical subheadings', () => {
    const root = fixture(order('§4', '```md\nRead first: §97.\n```\n\n> Read first: §98.\n\n### Historical example (not operative)\n\nRead first: §99.\n\n## 4 Current\n\nCurrent duty.\n'));
    const result = manifest(root);
    expect(result.code, result.err).toBe(0);
    expect(result.data.references.map(r => r.selector.value)).toEqual(['4']);
  });

  it('resolves explicit rules, scenarios, clauses and files with provenance', () => {
    const root = fixture(order('docs/rules.md#rule:PAY-01, docs/cases.md#scenario:SC-03, docs/clauses.md#clause:A01#2, src/types.ts'), {
      'docs/rules.md': '# Rules\n\n**PAY-01** Spend one token.\n\n**PAY-02** Other rule.\n',
      'docs/cases.md': '# Cases\n\n| Scenario | Expected |\n| --- | --- |\n| SC-03 | One token spent. |\n| SC-04 | Other case. |\n',
      'docs/clauses.md': '# Clauses\n\n| Clause | Effect |\n| --- | --- |\n| A01#2 | Gain two tokens. |\n| A01#3 | Other effect. |\n',
      'src/types.ts': 'export interface State { tokens: number }\n',
    });
    const result = manifest(root);
    expect(result.code, result.err).toBe(0);
    expect(result.data.references.map(r => r.selector.kind)).toEqual(['rule', 'scenario', 'clause', 'file']);
    const packet = run(root, '--packet');
    for (const text of ['Spend one token.', 'One token spent.', 'Gain two tokens.', 'export interface State']) expect(packet.out).toContain(text);
    expect(packet.out).not.toContain('Other rule.');
    expect(packet.out).not.toContain('Other case.');
    expect(packet.out).not.toContain('Other effect.');
  });

  it('generates deterministic packets and reports stale source fingerprints', () => {
    const root = fixture(order('docs/rules.md §4'), { 'docs/rules.md': '## 4 Rules\n\nOriginal duty.\n', 'kit/kit.lock.json': '{"ref":"v0.1.0","components":{}}' });
    const first = run(root, '--packet-manifest');
    expect(first.code, first.err).toBe(0);
    expect(run(root, '--packet-manifest')).toEqual(first);
    writeFileSync(join(root, 'packet.json'), first.out);
    expect(run(root, '--packet-check', 'packet.json').code).toBe(0);
    writeFileSync(join(root, 'docs/rules.md'), readFileSync(join(root, 'docs/rules.md'), 'utf8') + '\nNew duty.\n');
    const stale = run(root, '--packet-check', 'packet.json');
    expect(stale.code).toBe(1);
    expect(stale.out).toMatch(/stale/i);
  });

  it('fails an insufficient context budget without silently dropping mandatory text', () => {
    const root = fixture(order('§4', '## 4 Rules\n\nMandatory duty retained.\n'));
    const result = run(root, '--packet', '--context-budget', '10');
    expect(result.code).toBe(1);
    expect(result.out).toContain('Mandatory duty retained.');
    expect(result.out).toMatch(/budget/i);
  });

  it('reads "to" and "through" as a section range (K899)', () => {
    const brief = '# Brief\n\n## 1 One\n\nOne text.\n\n## 2 Two\n\nTwo text.\n\n## 3 Three\n\nThree text.\n';
    for (const word of ['to', 'through']) {
      const root = fixture(order(`\`docs/experience/BRIEF.md\` §1 ${word} §3`), { 'docs/experience/BRIEF.md': brief });
      expect(manifest(root).data.references.map(r => r.selector.value)).toEqual(['1', '2', '3']);
    }
  });
  it('treats a backticked folder as a required folder read, never silently lost (K899)', () => {
    const root = fixture(order('the accepted `docs/experience/kit/`'), { 'docs/experience/kit/a.md': 'A.\n' });
    expect(manifest(root).data.references.some(r => r.document === 'docs/experience/kit/')).toBe(true);
    expect(run(fixture(order('the accepted `docs/nowhere/`')), '--strict-refs').code).toBe(1);
  });
  it('warns under --strict-refs for a backticked path on a Read line that resolves to nothing (K899)', () => {
    const root = fixture(order('`docs/missing/notes` and AGENTS.md'), { 'AGENTS.md': 'Duty.\n' });
    expect(run(root, '--strict-refs').code).toBe(1);
  });
  it('finds a Read instruction inside a wrapped preamble line and does not call an empty one complete (K899)', () => {
    const wrapped = '# Plan\n\n## Shared preamble\n\nStart every session with `Read, in this order: AGENTS.md, docs/SESSION_HANDOFF.md`.\n\n## Batch S1\n\nBuild.\n';
    const root = fixture(wrapped, { 'AGENTS.md': 'Duty.\n', 'docs/SESSION_HANDOFF.md': 'Handoff.\n' });
    expect(manifest(root).data.references.map(r => r.document).sort()).toEqual(['AGENTS.md', 'docs/SESSION_HANDOFF.md']);
    const empty = fixture('# Plan\n\n## Shared preamble\n\nThen `Read, in this order: the usual files`.\n\n## Batch S1\n\nBuild.\n');
    expect(manifest(empty).data.complete).toBe(false);
    expect(run(empty, '--strict-refs').code).toBe(1);
  });

  it('plain --batch is main\'s navigation, needs no worker_context.py, and says nothing of the new reading (K899 opt-in)', () => {
    const root = fixture(order('`docs/experience/BRIEF.md` §4, §7', '## 7 Engine\n\nPlan seven.\n'), { 'docs/experience/BRIEF.md': '# Brief\n\n## 4 Table\n\nT.\n' });
    const plain = run(root, '--plain-alone');
    expect(plain.code, plain.err).toBe(0);
    expect(plain.out).not.toContain('NOTE context');
    expect(plain.out).toMatch(/^ {2}§7: lines/m);
    expect(run(root, '--plain').out).toBe(plain.out);
    expect(run(root).out).toContain('NOTE context');
  });
  it('--context notes a section cited outside a Read instruction instead of dropping it silently (K899)', () => {
    const root = fixture('# Plan\n\n## Batch S1\n\n**Read first:** §4.\n\nOne PR at the end, body in the template of BUILD_PLAN §15.5.\n\n## 4 Rules\n\nR.\n\n## 15.5 Template\n\nT.\n');
    const result = run(root);
    expect(result.code, result.err).toBe(0);
    expect(result.out).toContain('NOTE context: §15.5 cited outside a Read instruction, not included');
    expect(result.out).not.toContain('NOTE context: §4 cited');
    expect(run(root, '--strict-refs').code).toBe(0);
  });

  it.each(['`docs/kit/`', '`docs/kit`'])('labels an existing folder %s as not expanded, notes it in the packet, and keeps it incomplete (K899)', folder => {
    const root = fixture(order(`the accepted ${folder}`), { 'docs/kit/a.md': 'A.\n' });
    const plain = run(root);
    expect(plain.code, plain.err).toBe(0);
    expect(plain.out).toContain('docs/kit/ folder, not expanded');
    expect(plain.out).not.toContain('file : not resolved');
    expect(plain.out).toContain('NOTE context: folder docs/kit/ is required reading but is not expanded into the packet');
    expect(run(root, '--strict-refs').code).toBe(1);
    const packet = run(root, '--packet');
    expect(packet.code).toBe(1);
    expect(packet.out).toContain('NOTE context: folder docs/kit/ is required reading but is not expanded into the packet');
  });
  it('still reports a missing folder as missing (K899)', () => {
    const root = fixture(order('the accepted `docs/nowhere/`'));
    const result = run(root);
    expect(result.out).toContain('required folder docs/nowhere/ is missing');
    expect(result.out).not.toContain('folder, not expanded');
    expect(run(root, '--strict-refs').code).toBe(1);
  });

  const drive = ['Z', ':'].join('');
  it.each([
    ['a drive path with backslashes', `${drive}\\some\\dir\\name.txt`],
    ['a drive path with slashes', `${drive}/some/dir/name.txt`],
    ['a leading slash', '/some/dir/name.txt'],
    ['a UNC path', '//host/share/name.txt'],
    ['a backslash UNC path', '\\\\host\\share\\name.txt'],
    ['a parent escape with backslashes', ['.'.repeat(2), 'outside', 'name.txt'].join('\\')],
    ['a parent escape', ['.'.repeat(2), 'outside', 'name.txt'].join('/')],
  ])('refuses %s and never inlines a repository file of the same bare name (K899)', (_, ref) => {
    const root = fixture(order(`\`${ref}\``), { 'docs/name.txt': 'SECRET-SAME-NAME\n', 'name.txt': 'SECRET-ROOT-NAME\n' });
    const plain = run(root);
    expect(plain.code, plain.err).toBe(0);
    expect(plain.out).toContain('must be repository-relative');
    expect(plain.out).not.toContain('SECRET');
    expect(run(root, '--strict-refs').code).toBe(1);
    const packet = run(root, '--packet');
    expect(packet.code).toBe(1);
    expect(packet.out).not.toContain('SECRET');
    expect(manifest(root).data.references.some(r => r.document.endsWith('name.txt'))).toBe(false);
  });
  it('prints a one-line error, not a traceback, when a context flag runs without worker_context.py (K899)', () => {
    const root = fixture(order('AGENTS.md'), { 'AGENTS.md': 'Duty.\n' });
    for (const flag of ['--context', '--strict-refs', '--packet', '--packet-manifest', '--context-report']) {
      const result = run(root, '--alone', flag);
      expect(result.code, flag).not.toBe(0);
      expect(`${result.out}${result.err}`).toContain('worker_context.py must sit beside plancheck.py');
      expect(`${result.out}${result.err}`).not.toContain('Traceback');
    }
    expect(run(root, '--plain-alone').code).toBe(0);
  });
  it('names a spaced path whole, and resolves it when the file exists (K899)', () => {
    const missing = run(fixture(order('`d/two words.md`')), '--strict-refs');
    expect(missing.out).toContain('d/two words.md');
    expect(missing.out).not.toMatch(/source words\.md/);
    expect(missing.code).toBe(1);
    const found = manifest(fixture(order('"d/two words.md"'), { 'd/two words.md': 'Spaced.\n' }));
    expect(found.data.references.map(r => r.document)).toEqual(['d/two words.md']);
    expect(found.data.complete).toBe(true);
  });
  it.skipIf(process.platform === 'win32')('refuses a symlink inside the repository that points outside it (K899)', () => {
    const outside = fixture('# Outside\n', { 'secret.md': 'SECRET-OUTSIDE\n' });
    const root = fixture(order('`docs/link.md`'));
    symlinkSync(join(outside, 'secret.md'), join(root, 'docs/link.md'));
    const result = run(root, '--packet');
    expect(result.code).toBe(1);
    expect(result.out).not.toContain('SECRET-OUTSIDE');
    expect(run(root).out).toContain('NOTE context');
  });
  it('writes LF line ends in the packet on every platform (K899)', () => {
    const root = fixture(order('AGENTS.md'), { 'AGENTS.md': 'Duty.\n' });
    expect(run(root, '--packet').out).not.toContain('\r');
  });
});
