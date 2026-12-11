import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { castRatchet, cycleCheck, printedTextCheck } from '../kit/boundary-check/index.ts';
import { verifyAdoption, type AdoptionObligation } from '../kit/check-runner/adoption.ts';
import { ACCEPTANCE_ROUTE, applyAction, CONFIG, CONTENT, COURIER, createGame, GAME_DEF, type CourierState } from '../src/engine/api.ts';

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

  it('has zero unsafe casts or non-null assertions in src/', () => {
    expect(castRatchet(srcFiles, 0).problems).toEqual([]);
  });
});

describe('runtime adoption', () => {
  it('proves the courier move action invokes applyAction through the engine owner', async () => {
    const first = ACCEPTANCE_ROUTE[0];
    const obligation: AdoptionObligation = {
      id: 'courier-move-apply-action',
      component: 'engine-core',
      script: 'test',
      behavior: 'Moving the courier invokes applyAction to advance space and decrement movesLeft.',
      consumerKind: 'production',
      adoption: {
        export: 'applyAction',
        entry: 'src/engine/api.ts',
        owner: 'src/engine/rules.ts',
        operation: 'applyAction(COURIER, state, action, CONTENT)',
        callPath: ['src/engine/api.ts', 'src/engine/rules.ts'],
        scenario: 'Apply the first route move from the initial courier state.',
        negativeControl: 'Manual copy of target space and decremented movesLeft without invoking applyAction.',
        batch: 'scaffold',
        status: 'required',
      },
    };
    type MoveObs = { readonly space: string; readonly movesLeft: number };
    const observe = (state: CourierState): MoveObs => ({ space: state.space, movesLeft: state.movesLeft });
    const start = () => {
      const setup = GAME_DEF.start('adoption');
      return createGame(COURIER, setup.options, setup.rules, CONTENT).state;
    };
    const report = await verifyAdoption(obligation, {
      actual: (state: CourierState, promptId: number): CourierState =>
        applyAction(COURIER, state, { kind: 'answer', promptId, picks: [first] }, CONTENT).state,
      substitute: (state: CourierState): CourierState => state,
      prepare: (move) => {
        const initial = start();
        const promptId = initial.prompt?.id ?? -1;
        return () => observe(move(initial, promptId));
      },
      bypass: () => {
        const initial = start();
        return () => ({ space: first, movesLeft: initial.movesLeft - 1 });
      },
      expected: { space: first, movesLeft: CONFIG.allowances[0] - 1 },
      validate: (obs) => [
        ...(typeof obs.space === 'string' && obs.space.length > 0 ? [] : ['space must be nonempty']),
        ...(Number.isInteger(obs.movesLeft) && obs.movesLeft >= 0 ? [] : ['movesLeft must be a non-negative integer']),
      ],
    });
    expect(report.problems).toEqual([]);
    expect(report.status).toBe('verified');
  });
});
