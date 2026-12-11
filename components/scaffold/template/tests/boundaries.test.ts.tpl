import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { castRatchet, cycleCheck, printedTextCheck } from '../kit/boundary-check/index.ts';
import { verifyAdoption, type AdoptionObligation } from '../kit/check-runner/adoption.ts';
import { applyAction, CONTENT, createGame, RULES, STUB, type StubState } from '../src/engine/api.ts';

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
  it('proves the stub step action invokes applyAction through the engine owner', async () => {
    const obligation: AdoptionObligation = {
      id: 'stub-step-apply-action',
      component: 'engine-core',
      script: 'test',
      behavior: 'Stepping the stub game invokes applyAction to increment state.count and emit a stepped event.',
      consumerKind: 'production',
      adoption: {
        export: 'applyAction',
        entry: 'src/engine/api.ts',
        owner: 'src/engine/rules.ts',
        operation: 'applyAction(STUB, state, action, CONTENT)',
        callPath: ['src/engine/api.ts', 'src/engine/rules.ts'],
        scenario: 'Apply one step answer from the initial stub state.',
        negativeControl: 'Manual state copy returning count=1 and one stepped event without invoking applyAction.',
        batch: 'scaffold',
        status: 'required',
      },
    };
    type StepObs = { readonly count: number; readonly steppedEvents: number; readonly won: boolean };
    const observe = (state: StubState): StepObs => ({
      count: state.count,
      steppedEvents: state.log.filter((e) => e.type === 'stepped').length,
      won: state.result !== null,
    });
    const report = await verifyAdoption(obligation, {
      actual: (state: StubState, promptId: number): StubState =>
        applyAction(STUB, state, { kind: 'answer', promptId, picks: ['step'] }, CONTENT).state,
      substitute: (state: StubState, promptId: number): StubState => {
        const first = applyAction(STUB, state, { kind: 'answer', promptId, picks: ['step'] }, CONTENT).state;
        if (first.prompt === null) return first;
        return applyAction(STUB, first, { kind: 'answer', promptId: first.prompt.id, picks: ['step'] }, CONTENT).state;
      },
      prepare: (step) => {
        const initial = createGame(STUB, { seed: 'adoption' }, RULES, CONTENT).state;
        const promptId = initial.prompt?.id ?? 0;
        return () => observe(step(initial, promptId));
      },
      bypass: () => {
        const initial = createGame(STUB, { seed: 'adoption' }, RULES, CONTENT).state;
        return () => ({ count: initial.count + 1, steppedEvents: 1, won: false });
      },
      expected: { count: 1, steppedEvents: 1, won: false },
      validate: (obs) => [
        ...(Number.isInteger(obs.count) && obs.count >= 0 ? [] : ['count must be a non-negative integer']),
        ...(Number.isInteger(obs.steppedEvents) && obs.steppedEvents >= 0 ? [] : ['steppedEvents must be a non-negative integer']),
        ...(typeof obs.won === 'boolean' ? [] : ['won must be boolean']),
      ],
    });
    expect(report.problems).toEqual([]);
    expect(report.status).toBe('verified');
  });
});
