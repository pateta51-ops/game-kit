import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { castRatchet, cycleCheck, printedTextCheck } from '../kit/boundary-check/index.ts';
import { verifyAdoption, type AdoptionObligation } from '../kit/check-runner/adoption.ts';
import { applyAction, createExpedition, createGame, EXPEDITIONS } from '../src/engine/api.ts';

const ROOT = path.dirname(import.meta.dirname);
const SRC = path.join(ROOT, 'src');

function collectSrcFiles(dir: string, out: Record<string, string> = {}): Record<string, string> {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = path.relative(ROOT, full).replace(/\\/g, '/');
    if (entry.isDirectory()) {
      if (entry.name === '__tests__') continue;
      collectSrcFiles(full, out);
    } else if (/\.(?:m?[jt]sx?)$/.test(entry.name) && !/\.(?:test|spec)\.[^/]+$/.test(entry.name)) {
      out[rel] = fs.readFileSync(full, 'utf8');
    }
  }
  return out;
}

describe('static boundaries', () => {
  const srcFiles = collectSrcFiles(SRC);

  it('has zero circular value imports in src/', () => {
    expect(Object.keys(srcFiles).length).toBeGreaterThan(0);
    expect(cycleCheck(srcFiles)).toEqual([]);
  });

  it('has zero runtime printed-text matching in src/', () => {
    expect(printedTextCheck(srcFiles)).toEqual([]);
  });

  it('stays within the cast ratchet ceiling in src/', () => {
    expect(castRatchet(srcFiles, 9).problems).toEqual([]);
  });
});

describe('runtime adoption', () => {
  it('proves the expedition action invokes applyAction through the engine owner', async () => {
    const config = EXPEDITIONS[0];
    if (config === undefined) throw new Error('missing expedition config');
    const { def } = createExpedition(config);
    const obligation: AdoptionObligation = {
      id: 'expedition-move-apply-action',
      component: 'engine-core',
      script: 'test',
      behavior: 'Acting in the expedition invokes applyAction and decrements action points.',
      consumerKind: 'reference',
      adoption: {
        export: 'applyAction',
        entry: 'src/engine/api.ts',
        owner: 'src/engine/expedition.ts',
        operation: 'applyAction(def.rules, state, action, null)',
        callPath: ['src/engine/api.ts', 'src/engine/expedition.ts'],
        scenario: 'Apply the first legal expedition action from the initial state.',
        negativeControl: 'Manual observation returning decremented action points without invoking applyAction.',
        batch: 'scaffold',
        status: 'required',
      },
    };
    type MoveObs = { readonly points: number };
    const start = () => createGame(def.rules, { seed: 'adoption' }, {}, null).state;
    const report = await verifyAdoption(obligation, {
      actual: (state: ReturnType<typeof start>, promptId: number, pick: string): ReturnType<typeof start> =>
        applyAction(def.rules, state, { kind: 'answer', promptId, picks: [pick] }, null).state,
      substitute: (state: ReturnType<typeof start>): ReturnType<typeof start> => state,
      prepare: (act) => {
        const initial = start();
        const promptId = initial.prompt?.id ?? -1;
        const pick = initial.prompt?.options[0]?.id ?? '';
        return () => ({ points: act(initial, promptId, pick).points });
      },
      bypass: () => {
        const initial = start();
        return () => ({ points: initial.points - 1 });
      },
      expected: { points: config.points - 1 },
      validate: (obs: MoveObs) => (Number.isInteger(obs.points) && obs.points >= 0 ? [] : ['points must be non-negative integer']),
    });
    expect(report.problems).toEqual([]);
    expect(report.status).toBe('verified');
  });
});
