import type { Catalogue } from './cardsCheck.ts';
import type { InventoryInput } from './inventory.ts';
import type { RuntimeCardReport, RuntimeCaseResult } from './runtime.ts';

/** An exceptional requirement attached to an existing printed clause. Names identify cases in the current runtime suite. */
export interface ClauseObligation {
  readonly id: string;
  readonly clause: string;
  readonly pattern: string;
  readonly receiver: string;
  readonly ruling: string;
  readonly batch: string;
  readonly positiveCase: string;
  readonly negativeCase?: string;
  /** An arbiter-reviewed, obligation-specific reason that a refusal case does not apply. */
  readonly negativeInapplicable?: string;
}

export interface ClauseRelationships {
  /** Pass the current catalogue; a one-off's pattern identity is its own clause ID. */
  readonly catalogue: Pick<Catalogue, 'patterns' | 'oneOffs'>;
  /** Pass the existing batch-to-clause assignment, including batches not implemented yet. */
  readonly batches: readonly { readonly id: string; readonly clauses: readonly string[] }[];
  readonly obligations: readonly ClauseObligation[];
  /** Read the existing ruling authority for this pattern and clause; do not maintain another mapping. */
  readonly rulingsFor: (pattern: string, clause: string) => readonly string[];
  /** Supply this when the existing schema defines which receivers can implement a pattern. */
  readonly acceptsReceiver?: (pattern: string, receiver: string) => boolean;
  /** Invoke the existing suite now: runCardSuite(currentSuite, { caseKinds: true }). Never return a saved report. */
  readonly execute: () => RuntimeCardReport;
}

export interface ClauseRelationshipReport {
  readonly problems: readonly string[];
  /** Obligations with valid relationships and both a passing resolve and a passing refusal. */
  readonly verified: readonly string[];
  /** Passing positive evidence with a scoped exemption; negative behavior has not been verified. */
  readonly negativeExemptions: readonly { readonly id: string; readonly reason: string }[];
  readonly receiverCompatibilityAuthoritySupplied: boolean;
}

const id = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.trim() === value;
const array = (value: unknown): boolean => Array.isArray(value);
const key = (line: string, name: string): string => JSON.stringify([line, name]);
const message = (error: unknown): string => error instanceof Error ? error.message : String(error);

/** Opt-in cross-checks in the existing inventory. The supplied authorities and real engine adapter remain review boundaries. */
export function clauseRelationships(input: InventoryInput, relationships: ClauseRelationships): ClauseRelationshipReport {
  const problems: string[] = [];
  const verified: string[] = [];
  const negativeExemptions: { id: string; reason: string }[] = [];
  const result = (): ClauseRelationshipReport => ({ problems, verified, negativeExemptions,
    receiverCompatibilityAuthoritySupplied: typeof relationships.acceptsReceiver === 'function' });
  const unique = (seen: Set<string>, value: string, label: string): boolean => {
    if (!id(value)) { problems.push(`${label} needs a nonblank, trimmed ID`); return false; }
    if (seen.has(value)) { problems.push(`duplicate ${label}: ${value}`); return false; }
    seen.add(value);
    return true;
  };
  if (!array(relationships.catalogue?.patterns) || !array(relationships.catalogue.oneOffs)
    || !array(relationships.batches) || !array(relationships.obligations)) {
    problems.push('relationships need the existing catalogue, batch assignments and obligation list');
    return result();
  }
  const patterns = new Set<string>();
  const clauses = new Map<string, string>();
  const clauseIds = new Set<string>();
  const addClause = (clause: string, pattern: string): void => {
    if (unique(clauseIds, clause, 'catalogue clause')) clauses.set(clause, pattern);
  };
  for (const pattern of relationships.catalogue.patterns) {
    unique(patterns, pattern.id, 'catalogue pattern');
    if (!array(pattern.clauses) || pattern.clauses.length === 0) {
      problems.push(`catalogue pattern ${pattern.id} has no clauses`);
      continue;
    }
    for (const clause of pattern.clauses) addClause(clause.id, pattern.id);
  }
  for (const clause of relationships.catalogue.oneOffs) {
    unique(patterns, clause.id, 'catalogue pattern');
    addClause(clause.id, clause.id);
  }
  if (clauses.size === 0) problems.push('relationship catalogue has no clauses');
  if (relationships.obligations.length === 0) problems.push('enabled relationships have no special clause obligations');

  const batches = new Set<string>();
  const owners = new Map<string, string>();
  for (const batch of relationships.batches) {
    unique(batches, batch.id, 'batch');
    if (!array(batch.clauses)) { problems.push(`batch ${batch.id} needs clause IDs`); continue; }
    const local = new Set<string>();
    for (const clause of batch.clauses) {
      unique(local, clause, `clause assignment in batch ${batch.id}`);
      if (!clauses.has(clause)) problems.push(`batch ${batch.id} has unknown clause ${clause}`);
      const owner = owners.get(clause);
      if (owner !== undefined && owner !== batch.id) problems.push(`clause ${clause} is owned by multiple batches: ${owner}, ${batch.id}`);
      else owners.set(clause, batch.id);
    }
  }
  for (const clause of clauses.keys()) if (!owners.has(clause)) problems.push(`clause ${clause} has no owning batch`);

  const recordIds = new Set<string>();
  const records = new Map<string, string>();
  for (const record of input.records ?? []) {
    if (unique(recordIds, record.id, 'record')) records.set(record.id, record.verb);
  }
  const lineIds = new Set<string>();
  const lines = new Map<string, readonly string[]>();
  for (const line of input.lines ?? []) {
    if (unique(lineIds, line.id, 'line')) lines.set(line.id, line.records);
    if (!clauses.has(line.id)) problems.push(`line ${line.id} is an unknown clause in the catalogue`);
    const own = new Set<string>();
    for (const record of line.records) {
      unique(own, record, `record assignment for clause ${line.id}`);
      if (!records.has(record)) problems.push(`clause ${line.id} names unknown record ${record}`);
    }
  }
  const routes = new Set(input.routes ?? []);
  const rulings = new Set(input.rulings ?? []);
  const obligationIds = new Set<string>();
  for (const obligation of relationships.obligations) {
    unique(obligationIds, obligation.id, 'obligation');
    const label = `obligation ${obligation.id}`;
    for (const field of ['clause', 'pattern', 'receiver', 'ruling', 'batch', 'positiveCase'] as const) {
      if (!id(obligation[field])) problems.push(`${label} needs ${field}`);
    }
    if (!clauses.has(obligation.clause)) problems.push(`${label} has unknown clause ${obligation.clause}`);
    if (!patterns.has(obligation.pattern)) problems.push(`${label} has unknown pattern ${obligation.pattern}`);
    else if (clauses.get(obligation.clause) !== obligation.pattern) problems.push(`${label}: clause ${obligation.clause} does not belong to pattern ${obligation.pattern}`);
    if (!batches.has(obligation.batch)) problems.push(`${label} has unknown batch ${obligation.batch}`);
    else if (owners.get(obligation.clause) !== obligation.batch) problems.push(`${label}: ${obligation.batch} is not the owning batch of ${obligation.clause}`);
    if (!routes.has(obligation.receiver)) problems.push(`${label} has unknown receiver ${obligation.receiver}`);
    if (!(lines.get(obligation.clause) ?? []).some(record => records.get(record) === obligation.receiver)) {
      problems.push(`${label}: clause ${obligation.clause} has no record using receiver ${obligation.receiver}`);
    }
    if (!rulings.has(obligation.ruling)) problems.push(`${label} has unknown ruling ${obligation.ruling}`);
    try {
      const applicable = relationships.rulingsFor(obligation.pattern, obligation.clause);
      if (!array(applicable) || !applicable.every(id) || !applicable.includes(obligation.ruling)) {
        problems.push(`${label}: ruling ${obligation.ruling} does not apply to pattern ${obligation.pattern} and clause ${obligation.clause}`);
      }
      if (relationships.acceptsReceiver !== undefined && relationships.acceptsReceiver(obligation.pattern, obligation.receiver) !== true) {
        problems.push(`${label}: incompatible receiver ${obligation.receiver} for pattern ${obligation.pattern}`);
      }
    } catch (error) { problems.push(`${label}: relationship authority failed: ${message(error)}`); }
    const negative = obligation.negativeCase;
    const exemption = obligation.negativeInapplicable;
    if (negative === undefined && exemption === undefined) problems.push(`${label} needs negative evidence or a scoped negativeInapplicable reason`);
    if (negative !== undefined && !id(negative)) problems.push(`${label} needs a nonblank negative case name`);
    if (exemption !== undefined && (typeof exemption !== 'string' || exemption.trim() === '')) problems.push(`${label} needs a nonblank scoped negativeInapplicable reason`);
    if (negative !== undefined && exemption !== undefined) problems.push(`${label} cannot have both negative evidence and a negative exemption`);
  }
  if (problems.length > 0) return result();

  let runtime: RuntimeCardReport;
  try { runtime = relationships.execute(); }
  catch (error) { problems.push(`current runtime execution failed: ${message(error)}`); return result(); }
  if (!array(runtime?.cases) || !array(runtime.problems) || !array(runtime.covered)) {
    problems.push('current runtime execution did not return a card suite report');
    return result();
  }
  for (const problem of runtime.problems) problems.push(`current runtime: ${problem}`);
  const cases = new Map<string, RuntimeCaseResult>();
  for (const row of runtime.cases) {
    if (!id(row.line) || !id(row.name)) { problems.push('executable case needs a clause and a name'); continue; }
    const identity = key(row.line, row.name);
    if (cases.has(identity)) problems.push(`duplicate executable case: ${row.line} ${row.name}`);
    else cases.set(identity, row);
  }
  if (problems.length > 0) return result();
  for (const obligation of relationships.obligations) {
    const before = problems.length;
    const positive = cases.get(key(obligation.clause, obligation.positiveCase));
    if (positive?.status !== 'passed' || positive.kind !== 'resolve') {
      problems.push(`obligation ${obligation.id}: positive case ${obligation.positiveCase} needs a passing resolve for ${obligation.clause} with actual case kind`);
    }
    if (obligation.negativeCase !== undefined) {
      const negative = cases.get(key(obligation.clause, obligation.negativeCase));
      if (negative?.status !== 'passed' || (negative.kind !== 'not-offered' && negative.kind !== 'not-fired')) {
        problems.push(`obligation ${obligation.id}: negative case ${obligation.negativeCase} needs a passing refusal for ${obligation.clause} with actual case kind`);
      }
    }
    if (problems.length === before) {
      if (obligation.negativeInapplicable !== undefined) negativeExemptions.push({ id: obligation.id, reason: obligation.negativeInapplicable });
      else verified.push(obligation.id);
    }
  }
  return result();
}
