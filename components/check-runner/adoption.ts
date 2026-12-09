/** Optional behavioral checks for one critical operation in the existing acceptance definition. */
import { isDeepStrictEqual } from 'node:util';

/** Extend a receipt-bound componentObservations row; generate this scope from the plan where possible. */
export interface AdoptionObligation {
  readonly id: string;
  readonly component: string;
  readonly script: string;
  readonly behavior: string;
  readonly consumerKind: 'test' | 'reference' | 'consumer' | 'production';
  readonly adoption: {
    readonly export: string;
    readonly entry: string;
    readonly owner: string;
    readonly operation: string;
    readonly callPath: readonly string[];
    readonly scenario: string;
    readonly negativeControl: string;
    readonly batch: string;
    readonly status: 'required';
  };
}
export interface AdoptionCase<A extends unknown[], R, O> {
  /** The actual public function or its returned runtime operation, injected at the consumer adapter boundary. */
  readonly actual: (...args: A) => R;
  /** A valid, noncrashing semantic substitution for that same public operation. */
  readonly substitute: (...args: A) => R;
  /** Build fresh state and return the production action. Setup calls are not action evidence. */
  readonly prepare: (operation: (...args: A) => R) => (() => O | Promise<O>);
  /** An isolated manual implementation of the same action, with the same visible expected result. */
  readonly bypass: (operation: (...args: A) => R) => (() => O | Promise<O>);
  /** Independently authored observations, copied before any action or setup runs. */
  readonly expected: O;
  /** Reject invalid observations; exceptions and schema failures never count as killed controls. */
  readonly validate: (observation: O) => readonly string[];
}
export interface AdoptionRun {
  readonly calls: number;
  readonly matches: boolean;
  readonly valid: boolean;
  readonly error?: string;
}
export interface AdoptionReport {
  readonly obligation: AdoptionObligation;
  readonly status: 'verified' | 'failed';
  readonly scope: 'declared-operation-adapter';
  readonly baseline: AdoptionRun;
  readonly substitution: AdoptionRun;
  readonly bypass: AdoptionRun;
  readonly problems: readonly string[];
  readonly limitations: readonly string[];
}
const nonempty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const relativeFile = (value: unknown): boolean => nonempty(value) && !/[:\\\0]/.test(value) && !value.split('/').some(p => !p || /^\.{1,2}$/.test(p));
function validateObligation(row: AdoptionObligation): void {
  const a = row?.adoption;
  if (!row || !a || ![row.id, row.component, row.script, row.behavior, a.export, a.operation, a.scenario, a.negativeControl, a.batch].every(nonempty)
    || !['test', 'reference', 'consumer', 'production'].includes(row.consumerKind) || a.status !== 'required'
    || !relativeFile(a.owner) || !relativeFile(a.entry) || !Array.isArray(a.callPath) || !a.callPath.length || !a.callPath.every(nonempty)) {
    throw new Error('adoption needs one required, scoped receipt-bound component observation');
  }
  if (a.export === '*' || /(?:^|\/)test(?:s)?\//.test(a.entry) || /\.(?:test|spec)\./.test(a.entry)) throw new Error('adoption must name a public export and entry, not a wildcard or test');
}

/** Execute three bounded, fresh actions. This checks a declared adapter, not arbitrary production reachability. */
export async function verifyAdoption<A extends unknown[], R, O>(obligation: AdoptionObligation, test: AdoptionCase<A, R, O>): Promise<AdoptionReport> {
  validateObligation(obligation);
  const bound = structuredClone(obligation), expected = structuredClone(test.expected);
  const run = async (operation: (...args: A) => R, prepare: AdoptionCase<A, R, O>['prepare']): Promise<AdoptionRun> => {
    let calls = 0, active = false;
    const port = (...args: A): R => {
      if (!active) return test.actual(...args);
      calls++;
      return operation(...args);
    };
    try {
      const action = prepare(port);
      active = true;
      const observed = structuredClone(await action());
      active = false;
      const matches = isDeepStrictEqual(observed, expected);
      const invalid = test.validate(structuredClone(observed));
      if (!Array.isArray(invalid) || invalid.some(issue => !nonempty(issue))) throw new Error('observation validation must return a list of nonempty problems');
      return { calls, matches, valid: invalid.length === 0, ...(invalid.length ? { error: invalid.join('; ') } : {}) };
    } catch (error) {
      return { calls, matches: false, valid: false, error: error instanceof Error ? error.message : String(error) };
    } finally { active = false; }
  };
  const baseline = await run(test.actual, test.prepare);
  const substitution = await run(test.substitute, test.prepare);
  const bypass = await run(test.actual, test.bypass);
  const problems: string[] = [];
  if (!baseline.valid || !baseline.matches) problems.push('baseline did not produce the independently expected valid observations');
  if (baseline.calls === 0) problems.push('baseline bypassed the required operation during the action');
  if (!substitution.valid) problems.push('substitution was invalid or crashed; this is not detection evidence');
  else if (substitution.matches) problems.push('semantic substitution survived the observations');
  if (substitution.calls === 0) problems.push('substitution did not exercise the required operation during the action');
  if (!bypass.valid || !bypass.matches) problems.push('bypass did not reproduce the same valid visible result');
  if (bypass.calls !== 0) problems.push('bypass still called the required operation; the negative control was not isolated');
  return {
    obligation: bound, status: problems.length ? 'failed' : 'verified', scope: 'declared-operation-adapter', baseline, substitution, bypass, problems,
    limitations: ['Public-function identity, call path and independent expectations need review; this helper does not authenticate those declarations.',
      'Only the supplied fresh action and controls are covered; factory calls and import presence are not runtime adoption.',
      'Bind this test command and declaration with the existing acceptance receipt; a report alone is not fresh execution evidence.',
      'Verified here does not establish whole-game correctness, production deployment or reduced effort.'],
  };
}

/** Require exactly the critical rows already present in the bound acceptance definition. No second inventory. */
export function adoptionCoverage(definition: { readonly componentObservations?: readonly unknown[] }, reports: readonly AdoptionReport[]): string[] {
  const declarations = definition.componentObservations ?? [];
  if (!Array.isArray(declarations)) throw new Error('componentObservations must be an array');
  const required = new Map<string, AdoptionObligation>();
  for (const value of declarations) {
    if (!value || typeof value !== 'object' || !('adoption' in value)) continue;
    const row = value as AdoptionObligation;
    validateObligation(row);
    if (required.has(row.id)) throw new Error('duplicate critical adoption obligation: ' + row.id);
    required.set(row.id, row);
  }
  const seen = new Set<string>(), problems: string[] = [];
  for (const report of reports) {
    const id = report.obligation.id;
    if (seen.has(id)) problems.push(id + ': duplicate adoption report');
    seen.add(id);
    const row = required.get(id);
    if (!row) problems.push(id + ': report names no critical obligation');
    else if (!isDeepStrictEqual(row, report.obligation)) problems.push(id + ': report scope differs from the bound obligation');
    if (report.status !== 'verified' || report.problems.length) problems.push(id + ': behavioral adoption did not pass');
  }
  for (const id of required.keys()) if (!seen.has(id)) problems.push(id + ': missing behavioral adoption report');
  return problems;
}
