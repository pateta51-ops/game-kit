import { expect, expectTypeOf, it } from 'vitest';
import type { GameTypes } from '../engine-core/kernel.ts';
import { effectTasks, posInt, str, type StepOf, type VerbTable } from './index.ts';
import { cardPack, type PackEnv, type PackStep, type PackStepOf } from './pack.ts';

it('keeps open branches when the game omits its step union', () => {
  const pack = cardPack<GameTypes>();
  type DefaultStep = StepOf<typeof pack.verbs>;
  expectTypeOf(pack.verbs).toEqualTypeOf<VerbTable<GameTypes, PackStep, PackEnv>>();
  const step: DefaultStep = { op: 'may', then: [{ op: 'unknown' }] };
  expect(effectTasks([step], { seat: 'a' })).toEqual([{ kind: 'verb', step, env: { seat: 'a' } }]);
});

it('checks inline game steps at each depth in the combined table', () => {
  type GameStep = { op: 'moveProbe'; n: number } | { op: 'mark'; where: string };
  const game: VerbTable<GameTypes, GameStep, PackEnv> = {
    moveProbe: { fields: { n: posInt }, run: null, text: null },
    mark: { fields: { where: str }, run: null, text: null },
  };
  const verbs = { ...cardPack<GameTypes, PackEnv, GameStep>().verbs, ...game };
  type Combined = StepOf<typeof verbs>;
  expectTypeOf(verbs).toExtend<VerbTable<GameTypes, GameStep | PackStepOf<GameStep>, PackEnv>>();
  expectTypeOf({
    op: 'may', then: [
      { op: 'moveProbe', n: 2 },
      // @ts-expect-error moveProbe requires n
      { op: 'moveProbe' },
      // @ts-expect-error x is not a moveProbe field
      { op: 'moveProbe', n: 2, x: 1 },
      // @ts-expect-error unknown is not a verb
      { op: 'unknown' },
      { op: 'if', test: 'ready', then: [
        { op: 'moveProbe', n: 2 },
        // @ts-expect-error moveProbe requires n
        { op: 'moveProbe' },
        // @ts-expect-error x is not a moveProbe field
        { op: 'moveProbe', n: 2, x: 1 },
        // @ts-expect-error unknown is not a verb
        { op: 'unknown' },
      ], else: [{ op: 'mark', where: 'top' }] },
    ],
  } satisfies Combined).toBeObject();
});

it('allows a pack step inside a game branch', () => {
  type Branch = { op: 'branch'; then: readonly (Branch | PackStepOf<Branch>)[] };
  expectTypeOf({ op: 'branch', then: [{ op: 'may', then: [{ op: 'branch', then: [] }] }] } satisfies Branch).toBeObject();
});

it('checks the steps in each option, payment way and ordered effect', () => {
  type GameStep = { op: 'moveProbe'; n: number };
  type Pack = PackStepOf<GameStep>;
  type Effects = readonly (Pack | GameStep)[];
  expectTypeOf<Extract<Pack, { op: 'chooseOption' }>['options']>().toEqualTypeOf<readonly Effects[]>();
  expectTypeOf<Extract<Pack, { op: 'choosePayment' }>['ways']>().toEqualTypeOf<readonly Effects[]>();
  expectTypeOf<Extract<Pack, { op: 'orderEffects' }>['effects']>().toEqualTypeOf<readonly Effects[]>();
  expectTypeOf<NonNullable<Extract<Pack, { op: 'draw' }>['then']>>().toEqualTypeOf<Effects>();
  expectTypeOf<NonNullable<Extract<Pack, { op: 'reveal' }>['then']>>().toEqualTypeOf<Effects>();
});
