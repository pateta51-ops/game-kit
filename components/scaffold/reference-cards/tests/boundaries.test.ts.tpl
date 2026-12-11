import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { castRatchet, cycleCheck, printedTextCheck } from '../kit/boundary-check/index.ts';
import { verifyAdoption, type AdoptionObligation } from '../kit/check-runner/adoption.ts';
import { applyAction, CONTENT, createGame, GAME, REF, type RefState } from '../src/engine/api.ts';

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
    expect(castRatchet(srcFiles, 19).problems).toEqual([]);
  });
});

describe('runtime adoption', () => {
  it('proves declining the opening draw invokes applyAction through the engine owner', async () => {
    const obligation: AdoptionObligation = {
      id: 'reference-cards-draw-apply-action',
      component: 'engine-core',
      script: 'test',
      behavior: 'Declining the opening draw invokes applyAction to advance turn flow from draw to main.',
      consumerKind: 'reference',
      adoption: {
        export: 'applyAction',
        entry: 'src/engine/api.ts',
        owner: 'src/engine/rules.ts',
        operation: 'applyAction(GAME, state, action, CONTENT)',
        callPath: ['src/engine/api.ts', 'src/engine/rules.ts'],
        scenario: 'Decline the opening draw prompt from the initial reference-cards state.',
        negativeControl: 'Manual observation returning main phase and pick prompt without invoking applyAction.',
        batch: 'scaffold',
        status: 'required',
      },
    };
    type PhaseObs = { readonly phase: string; readonly promptKind: string };
    const observe = (state: RefState): PhaseObs => ({
      phase: state.flow?.phase ?? 'none',
      promptKind: state.prompt?.kind ?? 'none',
    });
    const start = () => {
      const setup = REF.start('adoption');
      return createGame(GAME, setup.options, setup.rules, CONTENT).state;
    };
    const report = await verifyAdoption(obligation, {
      actual: (state: RefState, promptId: number): RefState =>
        applyAction(GAME, state, { kind: 'answer', promptId, picks: ['no'] }, CONTENT).state,
      substitute: (state: RefState): RefState => state,
      prepare: (decline) => {
        const initial = start();
        const promptId = initial.prompt?.id ?? -1;
        return () => observe(decline(initial, promptId));
      },
      bypass: () => () => ({ phase: 'main', promptKind: 'pick' }),
      expected: { phase: 'main', promptKind: 'pick' },
      validate: (obs) => [
        ...(obs.phase === 'draw' || obs.phase === 'main' || obs.phase === 'end' ? [] : ['phase must be a turn phase']),
        ...(obs.promptKind === 'may' || obs.promptKind === 'pick' ? [] : ['promptKind must be may or pick']),
      ],
    });
    expect(report.problems).toEqual([]);
    expect(report.status).toBe('verified');
  });
});
