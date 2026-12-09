import type { MotionSpec, Point, SpecVariant, Step } from './timeline.ts';

export function retargetSpec(spec: MotionSpec, from: string | Point, to: string | Point, { label }: { label?: string } = {}): MotionSpec {
  const matches = (position: Step['to']): boolean => typeof from === 'string'
    ? position === from
    : typeof position === 'object' && position[0] === from[0] && position[1] === from[1];
  const steps = (list: readonly Step[]): Step[] => list.map((step) => ({
    ...step,
    actor: typeof to === 'string' && step.actor === from ? to : step.actor,
    ...(matches(step.to) && { to }),
  }));
  const variant = (value: SpecVariant): SpecVariant => ({ ...value, steps: steps(value.steps) });

  return {
    ...spec,
    steps: steps(spec.steps),
    ...(spec.actors !== undefined && { actors: spec.actors.map((actor) => ({
      ...actor,
      at: matches(actor.at) ? to : actor.at,
      ...(label !== undefined && { label }),
    })) }),
    ...(spec.reduced !== undefined && { reduced: variant(spec.reduced) }),
    ...(spec.places !== undefined && { places: Object.fromEntries(Object.entries(spec.places)
      .map(([place, value]) => [place, value === undefined ? value : variant(value)])) }),
  };
}
