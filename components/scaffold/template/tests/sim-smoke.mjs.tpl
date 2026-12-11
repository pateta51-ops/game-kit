import { setInvariantChecking } from '../kit/engine-core/index.ts';
import { findingOf, playOne, randomDriver } from '../kit/sim-pool/index.ts';
import { CONTENT, RULES, STUB } from '../src/engine/api.ts';

setInvariantChecking(true);

const simGame = {
  rules: STUB,
  content: () => CONTENT,
  start: (spec) => ({ options: { seed: spec.seed }, rules: RULES }),
  driver: () => randomDriver(),
  view: (state) => ({ count: state.count, prompt: state.prompt, result: state.result, log: state.log }),
  leakKeys: () => ['rng'],
  undoCheck: true,
};

const seeds = ['smoke-0', 'smoke-1', 'smoke-2', 'smoke-3', 'smoke-4'];
const failures = [];
let totalActions = 0;

for (const [index, seed] of seeds.entries()) {
  const record = playOne(simGame, CONTENT, { index, seed, driver: 'random' }, undefined, { view: true });
  totalActions += record.actions;
  const finding = findingOf(record);
  if (finding) failures.push(`${seed}: ${finding.kind}: ${finding.messages.join('; ')}`);
  else if (record.result === null) failures.push(`${seed}: game did not finish`);
  else if (record.viewValidation?.status !== 'executed' || record.viewValidation.checked <= 0) {
    failures.push(`${seed}: view validation did not execute (${record.viewValidation?.status ?? 'missing'})`);
  }
}

if (failures.length > 0) {
  console.error('sim:smoke failed:\n' + failures.join('\n'));
  process.exit(1);
}

console.log(`sim:smoke passed: ${String(seeds.length)} games, ${String(totalActions)} actions`);
