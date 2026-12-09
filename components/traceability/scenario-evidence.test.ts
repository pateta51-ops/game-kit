import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, run, type Config, type Io } from './check-traceability.ts';
import arbiter from './examples/arbiter.ts';
import { runRuleAssertions } from './assertions.ts';

const plan = `## 3. Rules
- **PAY-01** An affordable purchase debits two tokens.
- **PAY-02** An unaffordable purchase is refused atomically.
## 10. Tests
### 10.1 Scenarios
| ID | Rules | Expected |
| --- | --- | --- |
| SC-001 | PAY-01 | Three tokens become one. |
| SC-002 | PAY-02 | One token remains one. |
`;
const suite = { ...arbiter,
  rules: [{ id: 'PAY-01', kind: 'action' }, { id: 'PAY-02', kind: 'action' }] as const,
  cases: arbiter.cases.map((c, index) => ({ ...c, id: `SC-00${String(index + 1)}`,
    rules: [`PAY-0${String(index + 1)}`], evidence: (c.evidence ?? []).map(e => ({ ...e, rule: `PAY-0${String(index + 1)}` })) })),
};
const cfg: Config = { ...DEFAULT_CONFIG, families: ['PAY'], requireComment: false,
  executableSuite: 'arbiter.ts', executableScenarioTable: { heading: '### 10.1 Scenarios', rulesColumn: 2 } };
function gate(input: NonNullable<Parameters<typeof run>[3]> = suite, source = plan, config = cfg, progress = '', pending: unknown = { pending: {} }) {
  const out: string[] = [], err: string[] = [];
  const io: Io = {
    readText: path => {
      if (path === config.plan) return source;
      if (path === config.progress) return progress;
      if (path === config.pending) return JSON.stringify(pending);
      throw new Error('not configured');
    },
    testFiles: () => [{ path: 'tests/scenarios.test.ts', text:
      "it('SC-001 PAY-01 purchase', () => { expect(true).toBe(true); });\nit('SC-002 PAY-02 refusal', () => { expect(true).toBe(true); });" }],
    sourceFiles: () => [], out: line => out.push(line), err: line => err.push(line),
  };
  return { code: run(['--strict'], io, config, input), text: [...out, ...err].join('\n') };
}

describe('scenario evidence from the authoritative catalogue', () => {
  it('executes the real engine fixture and binds each scenario to its own declared rules', () => {
    expect(gate().code).toBe(0);
    const swapped = { ...suite, cases: suite.cases.map((c, index) => ({ ...c, id: index === 0 ? 'SC-002' : 'SC-001' })) };
    const result = gate(swapped);
    expect(result.code).toBe(1);
    expect(result.text).toMatch(/SC-001.*PAY-01/);
    expect(result.text).toMatch(/SC-002.*PAY-02/);
  });

  it('rejects an unknown or renamed scenario even when its rule still has passing evidence', () => {
    const result = gate({ ...suite, cases: suite.cases.map((c, index) => ({ ...c, id: index === 0 ? 'SC-999' : c.id })) });
    expect(result.code).toBe(1);
    expect(result.text).toMatch(/SC-001.*(missing|no passing)/);
  });

  it('does not infer executable coverage from a tautological linked test', () => {
    const result = gate({ ...suite, cases: [] });
    expect(result.code).toBe(1);
    expect(result.text).toContain('no passing complete rule evidence');
  });

  it('rejects an id without the action that the evidence reference names', () => {
    const result = gate({ ...suite, cases: suite.cases.map((c, i) => i === 0 ? { ...c, steps: [] } : c) });
    expect(result.code).toBe(1);
    expect(result.text).toMatch(/SC-001.*(no assertions|invalid evidence reference)/);
  });

  it('rejects an omitted mandatory observation and a changed engine result', () => {
    const missing = gate({ ...suite, adapter: { ...suite.adapter, observe: () => ({}) } });
    expect(missing.code).toBe(1);
    expect(missing.text).toContain('tokens');
    const wrong: typeof suite.adapter = { ...suite.adapter, act(state, action) {
      const result = suite.adapter.act(state, action);
      return result.accepted ? { ...result, state: { ...result.state, tokens: 0 } } : result;
    } };
    const outcome = gate({ ...suite, adapter: wrong });
    expect(outcome.code).toBe(1);
    expect(outcome.text).toContain('differs from expected');
  });

  it('does not accept a saved successful report in place of current execution', () => {
    const previousReport = runRuleAssertions(suite.adapter, suite.rules, suite.cases);
    expect(previousReport.problems).toEqual([]);
    const regressed: typeof suite.adapter = { ...suite.adapter, act(state, action) {
      const result = suite.adapter.act(state, action);
      return result.accepted ? { ...result, state: { ...result.state, tokens: 0 } } : result;
    } };
    const stale = { ...suite, adapter: regressed, previousReport };
    const result = gate(stale);
    expect(result.code).toBe(1);
    expect(result.text).toContain('differs from expected');
  });

  it('requires each due scenario even if another scenario covers the same rule', () => {
    const source = plan.replace('- **PAY-02** An unaffordable purchase is refused atomically.\n', '').replace('SC-002 | PAY-02', 'SC-002 | PAY-01');
    const sameRule = { ...suite, rules: [suite.rules[0]], cases: [suite.cases[0]!] };
    const result = gate(sameRule, source, { ...cfg, reportUnknown: false });
    expect(result.code).toBe(1);
    expect(result.text).toMatch(/SC-002.*(missing|no passing)/);
  });

  it('defers a scenario only to a real future owner and makes it due when completed', () => {
    const source = plan.replace('One token remains one. |', 'One token remains one. pending: S09 |') +
      '## 11. Batches\n### Owners\n| Batch | Work |\n| --- | --- |\n| S09 | Refusal |\n';
    const owned = { ...cfg, requirePendingOwners: true, pendingOwnerTable: '### Owners' };
    const current = { ...suite, cases: [suite.cases[0]!] };
    const future = gate(current, source, owned, '', { pending: { 'PAY-02': 'S09' } });
    expect(future.code, future.text).toBe(0);
    expect(future.text).toContain('1 future');
    const due = gate(current, source, owned, '- Batch S09 merged\n');
    expect(due.code).toBe(1);
    expect(due.text).toMatch(/SC-002.*no passing/);
    expect(gate(suite, source, owned, '- Batch S09 merged\n').code).toBe(0);
    const unknown = source.replace('SC-002 |', '`SC-002` |').replace('pending: S09', 'pending: GHOST');
    const invalid = gate(current, unknown, owned, '', { pending: { 'PAY-02': 'S09' } });
    expect(invalid.code).toBe(1);
    expect(invalid.text).toMatch(/SC-002.*unknown.*owner.*GHOST/);
  });

  it.each(['PAY-01–02', 'UNKNOWN-01', '', 'PAY-01, other prose'])('rejects unresolved rule cells rather than ignoring %j', rules => {
    const result = gate(suite, plan.replace('SC-001 | PAY-01', `SC-001 | ${rules}`));
    expect(result.code).toBe(1);
    expect(result.text).toMatch(/SC-001.*(rule|Rules)/);
  });

  it('requires a nonempty selected scenario table and an executable suite', () => {
    expect(gate(suite, plan, { ...cfg, executableScenarioTable: { heading: '### Missing', rulesColumn: 2 } }).code).toBe(1);
    const { executableSuite: _unused, ...withoutSuite } = cfg;
    expect(gate(suite, plan, withoutSuite).code).toBe(1);
  });

  it('preserves the existing rule-only runner for configurations without scenario binding', () => {
    const { executableScenarioTable: _unused, ...legacy } = cfg;
    const renamed = { ...suite, cases: suite.cases.map(c => ({ ...c, id: `custom-${c.id}` })) };
    expect(gate(renamed, plan, legacy).code).toBe(0);
  });
});
