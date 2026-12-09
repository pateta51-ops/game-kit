import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, run, type Config, type Io } from './check-traceability.ts';
import arbiter from './examples/arbiter.ts';

const plan = `## 3. Rules
- **PAY-01** Pay two tokens.
## 10. Tests
### 10.1 Scenarios
| ID | Rules | Expected |
| --- | --- | --- |
| SC-001 | PAY-01 | Pay two tokens. |
## 11. Batches
### 11.1 Owners
| Batch | Work | Families |
| --- | --- | --- |
| SR6a | Payment | PAY |
| S09 | Later action | OTHER |
`;
const config: Config = { ...DEFAULT_CONFIG, families: ['PAY'], requireComment: false, scenarioPrefix: '',
  requirePendingOwners: true, pendingOwnerTable: '### 11.1 Owners' };
function gate(pending: unknown, progress = '', options = config, source = plan, unreadable = '', suite?: NonNullable<Parameters<typeof run>[3]>) {
  const out: string[] = [], err: string[] = [];
  const io: Io = {
    readText: path => {
      if (path === unreadable) throw new Error('unavailable');
      if (path === options.plan) return source;
      if (path === options.progress) return progress;
      if (path === options.pending) return typeof pending === 'string' ? pending : JSON.stringify(pending);
      throw new Error('unexpected input');
    },
    testFiles: () => [{ path: 'tests/payment.test.ts', text: "it('PAY-01 linked title', () => {});" }],
    sourceFiles: () => [], out: line => out.push(line), err: line => err.push(line),
  };
  return { code: run(['--strict'], io, options, suite), text: [...out, ...err].join('\n') };
}

describe('owned pending obligations', () => {
  it('keeps future owners but rejects a completed batch retaining mandatory pending evidence', () => {
    expect(gate({ pending: { 'PAY-01': 'SR6a' } }).code).toBe(0);
    const due = gate({ pending: { 'PAY-01': 'SR6a' } }, '- Batch SR6a merged\n');
    expect(due.code).toBe(1);
    expect(due.text).toMatch(/PAY-01.*SR6a.*(completed|overdue)/);
  });

  it.each(['unassigned', '', ' ', 'UNKNOWN', 'SR6a ', 'Batch', 'S09-extra'])('rejects invalid or absent owner %j', owner => {
    const result = gate({ pending: { 'PAY-01': owner } });
    expect(result.code).toBe(1);
    expect(result.text).toMatch(/PAY-01.*owner/);
  });

  it.each([null, [], {}, { pending: null }, { pending: [] }, { pending: { 'PAY-01': 3 } }, '{bad'].map(value => [value]))('fails closed for malformed pending data %j', pending => {
    const result = gate(pending);
    expect(result.code).toBe(1);
    expect(result.text).toMatch(/pending (owners|file)/);
  });

  it.each(['traceability-pending.json', 'docs/PROGRESS.md'])('requires readable %s in owner mode', path => {
    const result = gate({ pending: { 'PAY-01': 'SR6a' } }, '', config, plan, path);
    expect(result.code).toBe(1);
    expect(result.text).toContain(path);
  });

  it('requires a real owner table and rejects duplicate owner rows', () => {
    expect(gate({ pending: {} }, '', { ...config, pendingOwnerTable: '### Missing' }).code).toBe(1);
    expect(gate({ pending: {} }, '', config, plan + '| SR6a | Other work | PAY |\n').code).toBe(1);
  });

  it('uses the existing family table when no separate owner heading is configured', () => {
    const cfg = { ...config, pendingOwnerTable: '', phaseTable: '### 11.1 Owners' };
    expect(gate({ pending: { 'PAY-01': 'S09' } }, '', cfg).code).toBe(0);
    expect(gate({ pending: { 'PAY-01': 'S09' } }, '- Batch S09 merged\n', cfg).code).toBe(1);
  });

  it('does not read fenced example tables as real owners', () => {
    const source = plan + '\n```md\n| Batch | Work | Families |\n| --- | --- | --- |\n| GHOST | Example | PAY |\n```\n';
    expect(gate({ pending: { 'PAY-01': 'GHOST' } }, '', config, source).code).toBe(1);
  });

  it('ignores fenced headings and rejects ambiguous live owner sections', () => {
    const example = '```md\n### 11.1 Owners\n| Batch | Work |\n| --- | --- |\n| GHOST | Example |\n```\n';
    expect(gate({ pending: { 'PAY-01': 'SR6a' } }, '', config, example + plan).code).toBe(0);
    const duplicate = gate({ pending: { 'PAY-01': 'SR6a' } }, '', config, plan + '\n### 11.1 Owners\n');
    expect(duplicate.code).toBe(1);
    expect(duplicate.text).toContain('resolves 2 times');
  });

  it('allows explicit justified deferrals after removing pending records, but rejects empty reasons', () => {
    const explicit = { ...config, deferred: { 'PAY-01': 'Release scope deliberately omits this operation' }, reportUnknown: false };
    expect(gate({ pending: {} }, '- Batch SR6a merged\n', explicit).code).toBe(0);
    const invalid = gate({ pending: {} }, '- Batch SR6a merged\n', { ...explicit, deferred: { 'PAY-01': ' ' } });
    expect(invalid.code).toBe(1);
    expect(invalid.text).toContain('nonblank reasons');
  });

  it('rejects an inline scenario deferral to an unknown owner', () => {
    const result = gate({ pending: { 'PAY-01': 'SR6a' } }, '', { ...config, scenarioPrefix: 'SC' }, plan.replace('Pay two tokens. |', 'Pay two tokens. pending: GHOST |'));
    expect(result.code).toBe(1);
    expect(result.text).toMatch(/SC-001.*unknown.*owner.*GHOST/);
  });

  it('ignores fenced scenario deferrals and reads complete structured owner ids', () => {
    const cfg = { ...config, scenarioPrefix: 'SC', phaseDone: '^- Batch ([A-Za-z0-9_-]+) merged' };
    const source = plan.replaceAll('SR6a', 'SR-6a').replace('Pay two tokens. |', 'Pay two tokens. pending: SR-6a |');
    const example = '\n```md\n| SC-999 | PAY-01 | pending: GHOST |\n```\n';
    const result = gate({ pending: { 'PAY-01': 'SR-6a' } }, '', cfg, source + example);
    expect(result.code, result.text).toBe(0);
    expect(gate({ pending: { 'PAY-01': 'SR-6a' } }, '- Batch SR-6a merged\n', cfg, source).code).toBe(1);
  });

  it.each(['rules section', 'extra rule heading'])('does not let a fenced pending example hide due execution in %s', where => {
    const cfg = { ...config, phaseTable: '### 11.1 Owners', executableSuite: 'arbiter.ts', extraRuleHeadings: ['### Extra'] };
    const source = where === 'rules section'
      ? plan.replace('## 10. Tests', '~~~md\n- **PAY-01** pending: S09\n~~~\n## 10. Tests')
      : plan + '\n## 12. Other rules\n### Extra\n```md\n- **PAY-01** pending: S09\n```\n';
    const result = gate({ pending: {} }, '- Batch SR6a merged\n', cfg, source, '', { ...arbiter, cases: [] });
    expect(result.code, result.text).toBe(1);
    expect(result.text).toContain('PAY-01: no passing accepted-action evidence');
  });

  it('does not accept owner rows or pending directives from HTML comments', () => {
    const cfg = { ...config, phaseTable: '### 11.1 Owners', executableSuite: 'arbiter.ts' };
    const hiddenOwner = plan + '\n<!--\n| Batch | Work | Families |\n| --- | --- | --- |\n| GHOST | Example | PAY |\n-->\n';
    const unknown = gate({ pending: { 'PAY-01': 'GHOST' } }, '- Batch SR6a merged\n', cfg, hiddenOwner, '', { ...arbiter, cases: [] });
    expect(unknown.code, unknown.text).toBe(1);
    expect(unknown.text).toMatch(/PAY-01.*unknown.*GHOST/);
    const hiddenDeferral = plan.replace('## 10. Tests', '<!--\n- **PAY-01** pending: S09\n-->\n## 10. Tests');
    const due = gate({ pending: {} }, '- Batch SR6a merged\n', cfg, hiddenDeferral, '', { ...arbiter, cases: [] });
    expect(due.code, due.text).toBe(1);
    expect(due.text).toContain('PAY-01: no passing accepted-action evidence');
  });

  it('rejects the complete malformed inline owner instead of accepting its known prefix', () => {
    const cfg = { ...config, phaseTable: '### 11.1 Owners', executableSuite: 'arbiter.ts' };
    const source = plan.replace('Pay two tokens.\n', 'Pay two tokens. pending: S09/removed\n');
    const result = gate({ pending: {} }, '- Batch SR6a merged\n', cfg, source, '', { ...arbiter, cases: [] });
    expect(result.code, result.text).toBe(1);
    expect(result.text).toContain('S09/removed');
  });

  it('keeps comment delimiters in code examples from swallowing operative sections', () => {
    const cfg = { ...config, phaseTable: '### 11.1 Owners', executableSuite: 'arbiter.ts' };
    const source = '```md\n<!-- literal delimiter\n```\n' + plan.replace('Pay two tokens.', 'Pay two tokens; `<!--` is an example.');
    const result = gate({ pending: {} }, '- Batch SR6a merged\n', cfg, source, '', { ...arbiter, cases: [] });
    expect(result.code, result.text).toBe(1);
    expect(result.text).toContain('1 recognized, 1 due');
    expect(result.text).toContain('PAY-01: no passing accepted-action evidence');
  });

  it('preserves legacy pending semantics when consumers do not opt in', () => {
    const legacy = { ...config, requirePendingOwners: false };
    expect(gate({ pending: { 'PAY-01': 'unassigned' } }, '- Batch SR6a merged\n', legacy).code).toBe(0);
    expect(gate('{bad', '', { ...legacy, deferred: { 'PAY-01': 'Explicitly outside this release' } }).code).toBe(0);
  });

  it('asserts the actual CLI exit status for an overdue owner', () => {
    const root = mkdtempSync(join(tmpdir(), 'trace-owned-'));
    try {
      mkdirSync(join(root, 'docs'));
      writeFileSync(join(root, 'docs/BUILD_PLAN.md'), plan);
      writeFileSync(join(root, 'docs/PROGRESS.md'), '- Batch SR6a merged\n');
      writeFileSync(join(root, 'traceability-pending.json'), JSON.stringify({ pending: { 'PAY-01': 'SR6a' } }));
      writeFileSync(join(root, 'trace.config.json'), JSON.stringify(config));
      const result = spawnSync(process.execPath, [join(import.meta.dirname, 'check-traceability.ts'), '--strict'], { cwd: root, encoding: 'utf8' });
      expect(result.error).toBeUndefined();
      expect(result.status, result.stdout + result.stderr).toBe(1);
      expect(result.stdout + result.stderr).toMatch(/PAY-01.*SR6a.*(completed|overdue)/);
    } finally { rmSync(root, { recursive: true, force: true }); }
  });
});

describe('owner-mode reading of plan and progress (K898 fix round)', () => {
  const dashed = plan.replace('| SR6a |', '| SR-6a |');
  it('treats a completed dashed owner as overdue', () => {
    const r = gate({ pending: { 'PAY-01': 'SR-6a' } }, '- Batch SR-6a merged\n', config, dashed);
    expect(r.code, r.text).toBe(1);
    expect(r.text).toMatch(/PAY-01.*SR-6a.*(completed|overdue)/);
    expect(gate({ pending: { 'PAY-01': 'SR-6a' } }, '', config, dashed).text).toContain('1 future');
  });

  it.each([
    ['comment', '<!--\n- Batch SR6a merged\n-->\n'],
    ['fence', '```\n- Batch SR6a merged\n```\n'],
    ['longer id', '- Batch SR6a-old merged\n- Batch SR6a.1 merged\n- Batch SR6a_x merged\n'],
  ])('does not count a %s completion line', (_name, progress) => {
    const r = gate({ pending: { 'PAY-01': 'SR6a' } }, progress);
    expect(r.code, r.text).toBe(0);
    expect(r.text).toContain('1 future');
  });

  it('does not let a custom phaseDone complete a longer id by its prefix', () => {
    const custom = { ...config, phaseDone: '^- Batch ([0-9A-Za-z]+)\\b' };
    const r = gate({ pending: { 'PAY-01': 'SR6a' } }, '- Batch SR6a-old merged\n', custom);
    expect(r.code, r.text).toBe(0);
    expect(r.text).toContain('1 future');
  });

  const two = plan.replace('- **PAY-01** Pay two tokens.\n', '- **PAY-01** Pay two tokens.\n{{x}}- **PAY-02** Refuse.\n');
  it.each([
    ['unclosed comment', '<!-- note\n'],
    ['unclosed fence', '```\n'],
  ])('fails closed on an %s', (_name, mark) => {
    const r = gate({ pending: {} }, '', config, two.replace('{{x}}', mark));
    expect(r.code, r.text).toBe(1);
    expect(r.text).toMatch(/unclosed/);
  });

  it('does not read a fence opener indented four spaces', () => {
    const r = gate({ pending: {} }, '', config, two.replace('{{x}}', '    ```\n'));
    expect(r.code, r.text).toBe(1);
    expect(r.text).toContain('2 rule ids');
  });
});

