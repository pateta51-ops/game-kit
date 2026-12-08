import { pathToFileURL } from 'node:url';
import { runInventory, type InventoryInput } from '../../../components/card-harness/inventory.ts';
import { runCardSuite } from '../../../components/card-harness/runtime.ts';
import type { ClauseRelationships } from '../../../components/card-harness/obligations.ts';
import { baseCards, currentPack, suite } from '../card-runtime/pack.ts';

/** Synthetic projection of the existing catalogue, batch assignment and engine routing data. */
export function obligationInput(): InventoryInput & { relationships: ClauseRelationships } {
  const records = currentPack(baseCards);
  return {
    pieces: [], clauses: [{ id: 'pump.1', cards: ['pump'] }], titleOnly: true,
    tests: [{ path: 'cards.test.ts', text: "it('pump.1 linked resolve', () => { expect(play()).toBe(1) });" }],
    lines: records.map(record => ({ id: record.clause, records: [record.id] })),
    records: records.map(record => ({ id: record.id, verb: record.effects[0]!.op })),
    routes: ['gainResource', 'draw', 'payThen'], rulings: ['AR-PAY', 'AR-DRAW'],
    relationships: {
      catalogue: {
        patterns: [{ id: 'P-PAY', clauses: [
          { id: 'pump.1', card: 'pump', text: 'Pay two fuel to draw one.' },
          { id: 'other.1', card: 'other', text: 'Pay three fuel to draw one.' },
        ] }],
        oneOffs: [{ id: 'spark.1', card: 'spark', text: 'Gain two fuel.' }, { id: 'scoop.1', card: 'scoop', text: 'Draw two.' }],
      },
      batches: [{ id: 'C01', clauses: ['pump.1', 'other.1', 'spark.1', 'scoop.1'] }, { id: 'C02', clauses: [] }],
      obligations: [{ id: 'guarded-draw', clause: 'pump.1', pattern: 'P-PAY', receiver: 'payThen', ruling: 'AR-PAY', batch: 'C01',
        positiveCase: 'full resolve', negativeCase: 'insufficient resource' }],
      rulingsFor: pattern => pattern === 'P-PAY' ? ['AR-PAY'] : ['AR-DRAW'],
      acceptsReceiver: (pattern, receiver) => pattern === 'P-PAY' && receiver === 'payThen',
      execute: () => runCardSuite(suite(records), { caseKinds: true }),
    },
  };
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const input = obligationInput();
  const execute = input.relationships.execute;
  const relationships = process.argv.includes('--bad-negative') ? { ...input.relationships, execute: () => {
    const report = execute();
    return { ...report, cases: report.cases.filter(c => c.name !== 'insufficient resource') };
  } } : input.relationships;
  process.exitCode = runInventory({ ...input, relationships }, 'inventory.md', false,
    { read: () => null, write: () => {}, log: console.log });
}
