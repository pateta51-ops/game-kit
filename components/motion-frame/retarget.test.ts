import { expect, it } from 'vitest';
import { buildTimeline, retargetSpec, stageFromLayout, validateSpec, type MotionSpec } from './index.ts';

const stage = stageFromLayout({ zones: { start: [0, 0, 10, 10], end: [20, 30, 10, 10] } });
const spec: MotionSpec = Object.freeze({
  id: 'beat', maxMs: 20,
  actors: Object.freeze([Object.freeze({ id: 'piece', at: 'start', label: 'start', w: 10, h: 10 })]),
  steps: Object.freeze([
    Object.freeze({ t: 0, dur: 10, do: 'move', actor: 'piece', to: 'start', label: 'start', glow: Object.freeze({ zone: 'start' }) }),
    Object.freeze({ t: 10, dur: 10, do: 'scale', actor: 'start', to: 2 }),
  ]),
});

it('replaces matching zone positions and preserves custom verb options and labels', () => {
  const out = retargetSpec(spec, 'start', 'end');
  expect(out.actors?.[0]).toEqual({ ...spec.actors?.[0], at: 'end' });
  expect(out.steps[0]).toEqual({ ...spec.steps[0], to: 'end' });
});

it('compares literal points by both coordinates', () => {
  const from = Object.freeze([1, 2] as const);
  const pointSpec: MotionSpec = {
    ...spec,
    actors: [{ id: 'piece', at: [1, 2], w: 10, h: 10 }],
    steps: [
      { t: 0, dur: 10, do: 'move', actor: 'piece', to: [1, 2] },
      { t: 10, dur: 10, do: 'move', actor: 'piece', to: [1, 3] },
    ],
  };
  const out = retargetSpec(pointSpec, from, [4, 5]);
  expect(out.actors?.[0]?.at).toEqual([4, 5]);
  expect(out.steps.map((step) => step.to)).toEqual([[4, 5], [1, 3]]);
});

it('replaces a step actor reference with a string target and preserves its scale', () => {
  const out = retargetSpec(spec, 'piece', 'end');
  expect(out.actors?.[0]?.id).toBe('piece');
  expect(out.steps[0]?.actor).toBe('end');
  expect(retargetSpec(spec, 'start', 'end').steps[1]).toEqual({ ...spec.steps[1], actor: 'end' });
});

it('keeps step actor references as strings when replacing a zone with a point', () => {
  const out = retargetSpec(spec, 'start', [4, 5]);
  expect(out.steps[1]?.actor).toBe('start');
  expect(out.actors?.[0]?.at).toEqual([4, 5]);
  expect(out.steps[0]?.to).toEqual([4, 5]);
});

it('returns a new equal spec when no fields match', () => {
  const bare: MotionSpec = { id: 'bare', steps: [{ t: 0, dur: 10, do: 'scale', actor: 'start' }] };
  const out = retargetSpec(bare, 'absent', 'end');
  expect(out).not.toBe(bare);
  expect(out).toStrictEqual(bare);
});

it('leaves the deep-frozen input unchanged and validates the output', () => {
  const before = JSON.stringify(spec);
  const out = retargetSpec(spec, 'start', 'end');
  expect(JSON.stringify(spec)).toBe(before);
  expect(out.steps[0]?.to).toBe('end');
  expect(validateSpec(out, stage, ['move', 'scale'])).toEqual([]);
});

it('applies an explicit label to actors only', () => {
  const actors = [...(spec.actors ?? []), { id: 'other', at: 'end', label: 'other' }];
  const out = retargetSpec({ ...spec, actors }, 'start', 'end', { label: 'destination' });
  expect(out.actors?.map((actor) => actor.label)).toEqual(['destination', 'destination']);
  expect(out.steps[0]?.['label']).toBe('start');
});

it('retargets steps in reduced and per-place variants', () => {
  const variant = { steps: [{ t: 0, dur: 10, do: 'move', actor: 'start', to: 'start' }] };
  const out = retargetSpec({ ...spec, reduced: variant, places: { first: variant } }, 'start', 'end');
  const steps = [{ ...variant.steps[0], actor: 'end', to: 'end' }];
  expect(out.reduced?.steps).toEqual(steps);
  expect(out.places?.first?.steps).toEqual(steps);
});

it('keeps timeline output byte-identical for callers that do not retarget', () => {
  const step = { t: 0, dur: 10, do: 'move', actor: 'start', to: 'end' };
  const timeline = buildTimeline({ id: 'beat', maxMs: 10, steps: [step] }, stage);
  expect(JSON.stringify(timeline)).toBe(JSON.stringify({
    id: 'beat', ms: 10, actors: [],
    calls: [{ t: 0, dur: 10, actor: 'start', zone: true, verb: 'move', from: [0, 0, 10, 10], step, to: [20, 30, 10, 10] }],
    cues: [],
  }));
});
