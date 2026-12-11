import { setInvariantChecking } from '../kit/engine-core/index.ts';
import { findingOf, playOne } from '../kit/sim-pool/index.ts';
import { CONTENT } from '../src/engine/api.ts';
import { simGame } from '../src/engine/sim.ts';

setInvariantChecking(true);

const smokeGame = { ...simGame, undoCheck: true };
const seeds = ['smoke-0', 'smoke-1', 'smoke-2', 'smoke-3', 'smoke-4'];
const failures = [];
let totalActions = 0;

for (const [index, seed] of seeds.entries()) {
  const record = playOne(smokeGame, CONTENT, { index, seed, driver: 'opponent' }, undefined, { view: true });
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
