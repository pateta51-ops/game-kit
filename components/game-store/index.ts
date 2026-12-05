// K234: one game store over the kit's parts (engine-core step undo, prompt-host forced answers, paced-view steps, saves'
// autosave, the opponent seat on its own view), and one `defineGame` object the store, sim-pool, replay-cli and the
// opponent read. Shape from Imperium src/ui/store/gameStore.ts + history.ts (rebuild with answeredBySettings),
// Unstoppable's store + undo.ts and EBR store.ts; written new.
import { addStep, canUndoStep, createGame, extendStep, newSteps, redoStep, replaySteps, restoreSave, seatKey, undoStep, type AnswerAction, type DebugAction, type GameRules, type GameTypes, type History, type KernelPrompt, type LocatedTriggerCap, type SaveFile, type SaveFormat, type StepHistory, type StepResult, type UndoMode } from '../engine-core/index.ts';
import { answerWithForced, sendForced, type Forced } from '../prompt-host/index.ts';
import { advance, noSteps, pushSteps, skip, type Steps } from '../paced-view/index.ts';
import { legalAnswers } from '../sim-pool/play.ts';
import { DriverRng } from '../sim-pool/rng.ts';
import type { Bot } from '../sim-pool/bot.ts';
import { cheatActions, cheatedOf, roundOf, type CheatChoice, type CheatConfig } from '../cheat-options/index.ts';

export type SeatId = string | number;

/** The one object a game writes; the store and `sim.ts` (`simGameOf`, `replayEngineOf`, `opponentDriverOf`) read it. */
export interface GameDef<G extends GameTypes, V, S extends SeatId = SeatId> {
  readonly rules: GameRules<G>;
  readonly content: G['content'];
  readonly seats: readonly S[];
  /** A new game's options and rules from a seed. */
  readonly start: (seed: string) => { options: G['options']; rules: G['rules'] };
  /** What one seat sees (build it from card-zones `viewOf`); the opponent and the screen read only this. */
  readonly view: (state: G['state'], seat: S, ctx?: { readonly undoUsed: boolean; readonly cheated?: boolean }) => V;
  /** Answers the settings give without asking (prompt-host `autoAnswer`), or null to ask. Default: always ask. */
  readonly forced?: Forced<G['prompt']>;
  /** The opponent: picks for its open prompt from its own view only. K271: `rng` is keyed `<options.seed>|opponent|<prompt id>`, as sim-pool's for driver `opponent`. */
  readonly opponent?: (view: V, prompt: G['prompt'], rng: DriverRng) => readonly string[];
  /** Which events are paced as a step (default all). */
  readonly isStep?: (e: G['event']) => boolean;
  /** The game's log words per event type (table-panels `logLines`). */
  readonly words?: Readonly<Record<string, string>>;
  readonly format?: SaveFormat;
  /** K738: cheat options (cheat-options): applied by the store as recorded debug edits, joined to the step that made them due. */
  readonly cheats?: CheatConfig<G['options'], G['state']>;
}

export const defineGame = <G extends GameTypes, V, S extends SeatId = SeatId>(def: GameDef<G, V, S>): GameDef<G, V, S> => def;

/** K271: a sim-pool `Bot` as `GameDef.opponent`: it gets the view and `legalAnswers(prompt, rng)`, as in the sim. */
export const botOpponent = <V, P extends KernelPrompt>(bot: Bot<V>) => (view: V, prompt: P, rng: DriverRng): readonly string[] => bot.choose(view, legalAnswers(prompt, rng), rng).picks;

export const answerOf = (promptId: number, picks: readonly string[]): AnswerAction => ({ kind: 'answer', promptId, picks: [...picks] });

export interface ActionTrailEntry<G extends GameTypes, V> {
  readonly action: G['action'];
  readonly events: readonly G['event'][];
  readonly before: V;
  readonly after: V;
  /** The zero-based absolute log position before this action, including when it emitted no events. */
  readonly logFrom: number;
}

const EMPTY_TRAIL = Object.freeze([]);

export interface GameSnap<G extends GameTypes, V> {
  readonly history: StepHistory<G>;
  readonly state: G['state'];
  /** K724: Free-mode undo was used in this game (history's flag; kept by saves). */
  readonly undoUsed: boolean;
  /** K738: a debug edit (a cheat or the console) was played in this game (from the actions, so saves keep it). */
  readonly cheated: boolean;
  /** The player's seat view of the live state. */
  readonly view: V;
  /** paced-view queue of the last click (and the opponent's answers after it). */
  readonly steps: Steps<V, G['event']>;
  readonly options: G['options'];
  readonly rules: G['rules'];
  readonly error: string | null;
  /** The first trigger-budget truncation on the current history, including setup. */
  readonly triggerCap?: LocatedTriggerCap;
}

export interface StoreOptions<S extends SeatId> {
  /** The seat that answers on this screen (read at each call: a setting may change it). */
  readonly seat: S | (() => S);
  readonly seed?: string;
  /** Undo mode (default `safe`); `afterGameOver` as engine-core. */
  readonly undo?: UndoMode | (() => UndoMode);
  readonly afterGameOver?: boolean;
  /** Skip pacing (paced-view `instant`). */
  readonly instant?: () => boolean;
  /** K297: `fresh` (and the first game) paces setup and the opening opponent answers as steps, from the blank state's view. Default off. */
  readonly openingSteps?: boolean;
  /** K865: collect accepted actions and their seat views for playback. Default off. */
  readonly trail?: boolean;
  /** saves' `makeSaves(...)` (or anything with `writeAutosave`): called after each accepted answer. */
  readonly saves?: { writeAutosave(h: History<GameTypes>, name: string): Promise<unknown> };
  /** The autosave's name (default the seed). */
  readonly saveName?: (snap: { state: unknown; options: unknown }) => string;
}

export interface GameStore<G extends GameTypes, V> {
  readonly get: () => GameSnap<G, V>;
  readonly subscribe: (fn: () => void) => () => void;
  readonly fresh: (seed: string) => void;
  /** The player's answer; a stale `promptId` (not the open prompt) is dropped. False when dropped or refused. */
  readonly answer: (picks: readonly string[], promptId: number) => boolean;
  /** With `trail: true`, the last accepted answer or debug dispatch, cleared on successful history changes. */
  readonly actionTrail?: () => readonly ActionTrailEntry<G, V>[];
  /** K302: an engine-core debug edit (`GameRules.debug`): its own undo step, recorded and saved like an answer, then settled, paced and autosaved. The refusal words, or undefined when applied (debug-console's `send`). */
  readonly debug: (action: DebugAction) => string | undefined;
  readonly undo: () => boolean;
  readonly redo: () => boolean;
  readonly canUndo: () => { readonly ok: true; readonly peek: boolean } | { readonly ok: false; readonly reason: string };
  /** saves' `restore` path: the reason when it does not load. Undo steps are rebuilt (an answer of the player's seat that `forced` would not give starts one). */
  readonly load: (save: SaveFile<G>) => string | null;
  /** engine-core `History` for saves (`saveNamed`, `SavesScreen`). */
  readonly saved: () => History<G>;
  readonly advance: () => void;
  readonly skip: () => void;
  /** The last autosave write (tests await it). */
  readonly autosaved: () => Promise<unknown>;
}

export function createGameStore<G extends GameTypes, V, S extends SeatId>(def: GameDef<G, V, S>, o: StoreOptions<S> & { readonly trail: true }): GameStore<G, V> & Required<Pick<GameStore<G, V>, 'actionTrail'>>;
export function createGameStore<G extends GameTypes, V, S extends SeatId>(def: GameDef<G, V, S>, o: StoreOptions<S>): GameStore<G, V>;
export function createGameStore<G extends GameTypes, V, S extends SeatId>(def: GameDef<G, V, S>, o: StoreOptions<S>): GameStore<G, V> {
  const me = (): S => (typeof o.seat === 'function' ? (o.seat)() : o.seat);
  const forced: Forced<G['prompt']> = def.forced ?? (() => null);
  const isStep = def.isStep ?? (() => true);
  const subs = new Set<() => void>();
  let pending: Promise<unknown> = Promise.resolve();
  let snap: GameSnap<G, V>;
  let lastTrail: readonly ActionTrailEntry<G, V>[] = EMPTY_TRAIL;
  let logStart = 0;

  type RecordAction = (h: StepHistory<G>, action: G['action'], r: StepResult<G>) => void;
  function recordTrail() {
    const entries: ActionTrailEntry<G, V>[] = [];
    const seat = me();
    let cheated = snap.cheated;
    const record: RecordAction = (h, action, r) => {
      const last = entries.at(-1);
      const before = last === undefined ? def.view(h.state, seat, { undoUsed: h.undoUsed, cheated }) : last.after;
      cheated ||= action.kind === 'debug';
      const after = def.view(r.history.state, seat, { undoUsed: r.history.undoUsed, cheated });
      entries.push({ action, events: r.events, before, after, logFrom: h.state.seq - logStart });
    };
    return { entries, record, seat };
  }

  function forceTracked(h: StepHistory<G>, seat: S, record: RecordAction, cap = 200): StepResult<G> & { capped: boolean } {
    const events: G['event'][] = [];
    // Match sendForced's seat, refusal and cap behavior while recording each successful extension.
    for (let i = 0; ; i += 1) {
      const p = h.state.prompt as G['prompt'] | null;
      if (p === null || (seat !== 'all' && p.seat !== undefined && seatKey(p.seat) !== seatKey(seat))) break;
      const picks = forced(p);
      if (picks === null) break;
      if (i >= cap) return { ok: true, history: h, events, capped: true, error: `Forced answers did not stop after ${String(cap)}.` };
      const action = answerOf(p.id, picks);
      const r = extendStep(def.rules, h, action, def.content);
      if (!r.ok) break;
      record(h, action, r);
      h = r.history;
      for (const event of r.events) events.push(event);
    }
    return { ok: true, history: h, events, capped: false, error: null };
  }

  // the opponent's prompts and the player's forced ones, each joined to the top step, until the player must answer
  // K738: with `round` (cheats on) the round cheats are played at each round edge before anything else acts, and forced answers go one at a time
  function settle(h: StepHistory<G>, evs: readonly G['event'][], options: G['options'], round?: { last: number | undefined }, record?: RecordAction): { h: StepHistory<G>; evs: G['event'][]; error: string | null } {
    const out = [...evs];
    for (let i = 0; i < 1000; i += 1) {
      const p = h.state.prompt as G['prompt'] | null;
      if (p === null) break;
      if (round !== undefined) {
        const c = cheat(h, options, 'round', round, record);
        if (c.error !== null) return { h, evs: out, error: c.error };
        h = c.h;
      }
      const theirs = p.seat !== undefined && seatKey(p.seat) !== seatKey(me());
      if (theirs && def.opponent !== undefined) {
        const action = answerOf(p.id, def.opponent(def.view(h.state, p.seat as S), p, new DriverRng(`${String((options as { seed?: string }).seed ?? '')}|opponent|${String(p.id)}`)));
        const r = extendStep(def.rules, h, action, def.content);
        if (!r.ok) return { h, evs: out, error: r.error };
        record?.(h, action, r);
        h = r.history;
        out.push(...r.events);
        continue;
      }
      const f = record === undefined
        ? sendForced(def.rules, h, def.content, forced, round === undefined ? { seat: me() } : { seat: me(), cap: 1 })
        : forceTracked(h, me(), record, round === undefined ? undefined : 1);
      if (f.capped && round === undefined) return { h: f.history, evs: [...out, ...f.events], error: f.error };
      if (f.history === h) return { h, evs: out, error: null };
      h = f.history;
      out.push(...f.events);
    }
    return { h, evs: out, error: h.state.prompt === null ? null : 'The opponent and forced answers did not stop after 1000 rounds.' };
  }

  const set = (next: GameSnap<G, V>, trail = lastTrail): void => {
    snap = next;
    lastTrail = trail;
    for (const fn of subs) fn();
  };
  const make = (h: StepHistory<G>, steps: Steps<V, G['event']>, options: G['options'], rules: G['rules'], error: string | null): GameSnap<G, V> => ({
    ...(h.triggerCap === undefined ? {} : { triggerCap: h.triggerCap }),
    history: h, state: h.state, undoUsed: h.undoUsed, cheated: cheatedOf(h.actions), view: def.view(h.state, me(), { undoUsed: h.undoUsed, cheated: cheatedOf(h.actions) }), steps, options, rules, error,
  });
  const saved = (): History<G> => ({ options: snap.options, rules: snap.rules, actions: snap.history.actions, cursor: snap.history.actions.length, undoUsed: snap.history.undoUsed });
  const autosave = (): void => {
    if (o.saves === undefined) return;
    pending = o.saves.writeAutosave(saved(), o.saveName?.(snap) ?? String((snap.options as { seed?: string }).seed ?? ''));
  };
  function publish(s: ReturnType<typeof settle>, entries?: ActionTrailEntry<G, V>[]): void {
    const next = make(s.h, pushSteps(snap.steps, snap.view, s.evs, isStep, o.instant?.() ?? false), snap.options, snap.rules, s.error);
    // A refused round edit can discard the earlier edits in the same round batch.
    const committed = s.h.actions.length - snap.history.actions.length;
    if (entries !== undefined && entries.length > committed) entries.length = committed;
    set(next, entries === undefined ? EMPTY_TRAIL : Object.freeze(entries));
    autosave();
  }
  // K738: the cheats due `when` (round ones only when the round changed since `round.last`), each joined to the top step
  function cheat(h: StepHistory<G>, options: G['options'], when: 'setup' | 'round', round?: { last: number | undefined }, record?: RecordAction): { h: StepHistory<G>; error: string | null } {
    const c = def.cheats;
    if (c === undefined) return { h, error: null };
    if (round !== undefined) {
      const now = roundOf(c, h.state);
      if (now === undefined || now === round.last) return { h, error: null };
      round.last = now;
    }
    for (const a of cheatActions(c.defs, c.choice?.(options) ?? (options as CheatChoice), h.state, when)) {
      const r = extendStep(def.rules, h, a as G['action'], def.content);
      if (!r.ok) return { h, error: r.error };
      record?.(h, a, r);
      h = r.history;
    }
    return { h, error: null };
  }
  function fresh(seed: string): void {
    const { options, rules } = def.start(seed);
    const g = createGame(def.rules, options, rules, def.content);
    const history = newSteps<G>(g.state);
    const c = cheat(g.triggerCap === undefined ? history : { ...history, triggerCap: { ...g.triggerCap, actionIndex: null } }, options, 'setup');
    const s = c.error !== null ? { h: c.h, evs: [...g.events], error: c.error } : settle(c.h, g.events, options, def.cheats === undefined ? undefined : { last: undefined });
    const next = make(s.h, o.openingSteps === true ? pushSteps(noSteps(), def.view(def.rules.blank(options, rules, def.content) as G['state'], me()), s.evs, isStep, o.instant?.() ?? false) : noSteps(), options, rules, s.error);
    if (o.trail === true) logStart = g.state.seq - g.events.length;
    set(next, EMPTY_TRAIL);
  }
  const mode = (): UndoMode => (typeof o.undo === 'function' ? o.undo() : (o.undo ?? 'safe'));
  const undoOpts = o.afterGameOver === undefined ? {} : { afterGameOver: o.afterGameOver };

  fresh(o.seed ?? 'start');
  return {
    get: () => snap,
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    fresh,
    ...(o.trail === true ? { actionTrail: () => lastTrail } : {}),
    answer(picks, promptId) {
      const p = snap.state.prompt;
      if (p === null || p.id !== promptId) return false;
      const round = def.cheats === undefined ? undefined : { last: roundOf(def.cheats, snap.state) };
      const action = answerOf(promptId, picks);
      const trail = o.trail === true ? recordTrail() : undefined;
      const r = round === undefined && trail === undefined ? answerWithForced(def.rules, snap.history, action, def.content, forced, { seat: me() }) : { ...addStep(def.rules, snap.history, action, def.content), capped: false };
      if (!r.ok) {
        set({ ...snap, error: r.error });
        return false;
      }
      trail?.record(snap.history, action, r);
      const f = round === undefined && trail !== undefined ? forceTracked(r.history, trail.seat, trail.record) : undefined;
      const settled = f === undefined ? r : { ...f, events: [...r.events, ...f.events] };
      const s = settled.capped ? { h: settled.history, evs: [...settled.events], error: settled.error } : settle(settled.history, settled.events, snap.options, round, trail?.record);
      publish(s, trail?.entries);
      return true;
    },
    debug(action) {
      const trail = o.trail === true ? recordTrail() : undefined;
      const r = addStep(def.rules, snap.history, action as G['action'], def.content);
      if (!r.ok) {
        set({ ...snap, error: r.error });
        return r.error ?? 'refused';
      }
      trail?.record(snap.history, action, r);
      publish(settle(r.history, r.events, snap.options, undefined, trail?.record), trail?.entries);
      return undefined;
    },
    undo() {
      const r = undoStep(def.rules, snap.history, mode(), def.content, undoOpts);
      set(r.ok ? make(r.history, noSteps(), snap.options, snap.rules, null) : { ...snap, error: r.error }, r.ok ? EMPTY_TRAIL : lastTrail);
      if (r.ok) autosave();
      return r.ok;
    },
    redo() {
      const r = redoStep(def.rules, snap.history, def.content);
      set(r.ok ? make(r.history, noSteps(), snap.options, snap.rules, null) : { ...snap, error: r.error }, r.ok ? EMPTY_TRAIL : lastTrail);
      if (r.ok) autosave();
      return r.ok;
    },
    canUndo: () => canUndoStep(snap.history, mode(), undoOpts),
    load(save) {
      const back = restoreSave(def.rules, save, def.content, def.format);
      if (!back.ok) return back.error;
      const m = back.save;
      const r = replaySteps(def.rules, m.options, m.rules, m.actions, def.content, (state, a) => {
        const p = state.prompt as G['prompt'] | null;
        return ((a as { kind: string }).kind === 'debug' && (a as { args?: { cheat?: unknown } }).args?.cheat === undefined) || (a.kind === 'answer' && p !== null && (p.seat === undefined || seatKey(p.seat) === seatKey(me())) && forced(p) === null);
      });
      if (!r.ok) return r.error;
      const s = settle({ ...r.history, undoUsed: m.undoUsed }, [], m.options);
      const next = make(s.h, noSteps(), m.options, m.rules, s.error);
      if (o.trail === true) logStart = def.rules.blank(m.options, m.rules, def.content).seq;
      set(next, EMPTY_TRAIL);
      return null;
    },
    saved,
    advance: () => set({ ...snap, steps: advance(snap.steps) }),
    skip: () => set({ ...snap, steps: skip(snap.steps) }),
    autosaved: () => pending,
  };
}
