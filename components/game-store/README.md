# game-store

One game store and one game object (K234): `defineGame` is what the game writes once; `createGameStore` joins engine-core step undo, prompt-host forced answers, paced-view steps, autosave and the opponent seat. Needs engine-core, prompt-host, paced-view (and sim-pool, replay-cli for `sim.ts`). Recipe: [game-store](../../docs/recipes/game-store.md).

## Rules for agents

Focused context for `defineGame` retains this README and gives explicit same-pin continuation queries for its declared dependency types. An unresolved dependency or continuation is still required reading, never proof of complete task readiness.

**What it does:** One game store and one game object: engine-core step undo, forced answers, paced views, autosave and the opponent seat joined.

**You must:**
1. Write the game once with `defineGame({ rules, content, seats, start, view, ... })`; `view(state, seat)` must be the seat's own redacted view.
2. Create the store with `createGameStore(def, { seat, seed?, undo?, saves?, ... })`; React reads it with `useSyncExternalStore(store.subscribe, store.get)`.
3. Answer only through `store.answer(picks, promptId)`. From a prompt-host callback, forward only answers with a supplied prompt ID so the store can reject stale clicks. A click, the forced answers and the opponent's answers are one undo step.
4. The opponent decides from the view only: `opponent(view, prompt, rng)`; use `botOpponent(bot)` so the store and the sim share one bot.
5. Mount debug edits with `store.debug`, load with `store.load(save)`, undo with `undo()` / `redo()` (mode `safe` unless `undo` says otherwise).
6. Set `openingSteps: true` to pace the setup events as steps. The default is off. These steps belong to the built-in paced-view path.
7. Use `sim.ts` (`simGameOf`, `botDriverOf`) in node only. (K892, breaking) `opponentDriverOf(def, { view? })` and `botDriverOf(def, bot, { view? })` draw from the store's stream `<spec.seed>|opponent|<prompt id>` under any run name, alias or `bySeat` child (they read the run context sim-pool passes to `choose`); `view` replaces `def.view` for what they read, still through `readDriverView`. A game that registered either under another name, an alias or inside `bySeat` must re-record its simulation results on the pull. The simulation can still pick differently from the store when: (a) `view` is given: the simulation reads it, the store reads `def.view`; (b) the seed: the simulation keys `spec.seed`, the store keys `options.seed` (empty when the game's options have none); (c) the game has `SimGame.answers`: `botDriverOf` rebuilds the list from it, the store's `botOpponent` uses `legalAnswers`; (d) a game's own wrapper driver does not pass `choose`'s fourth argument on: the drivers inside keep the old stream; (e) golden and perf runs, which pass no run context.
8. With `simGameOf`, pass `view: true` to validate seat snapshots after setup and each action and the actual views passed to opponent and bot adapters. Supply `viewValidation.secrets(state, seat)` and `leakKeys(state, seat)` for game-owned secrecy assertions. A view must satisfy sim-pool's JSON data contract.
9. Use `random`, the provided `opponent`, a key in `drivers`, or an explicit `aliases` entry. K750 (breaking): change unintended driver names to `random` or register the intended policy. A misspelling or unavailable opponent is a preflight error.
10. K738: declare dev cheats with `defineGame({ cheats: { defs, choice?, round? } })` (cheat-options); the store plays them as debug edits; never apply a cheat in the game's own code. Read the mark from `get().cheated`.

11. Read `store.get().triggerCap` to surface the first trigger-budget warning on the current history, even if the game has a terminal result. A successful answer/load or null store error does not clear it. Replaying a save reconstructs the warning. Undo removes it only if the capped action is undone.
12. (K865) For [event-storyboard](../event-storyboard/README.md), set `trail: true` and read `store.actionTrail()` after a successful `answer`. Keep raw `action` and `events` out of player-facing code. Project each event for the store's seat before giving it to the storyboard. Keep one display event per log position, using a safe placeholder for a private event, to preserve log offsets. Submit one `story.answer` per entry with the projected events, `after`, `logFrom` and the game's `viewAt(i, event)`, which folds from `before` within that action. For a single submission, flatten the projected events in order and use the first `logFrom`, the final `after` and a `viewAt` for the full stream. Use one playback queue to avoid playing events twice. Clear prompts from per-event and intermediate views, and show the actionable prompt in the final `after`. Reset the storyboard on undo, redo, load and new game.

**Common mistakes:**
- Reading `get().state` in the opponent or the screen: only the view is allowed.
- Sending the same answer from two places: it is two undo steps.


- `defineGame({ rules, content, seats, start(seed), view(state, seat), forced?, opponent?(view, prompt), isStep?, words?, format? })`: `view` is the seat's own view (build it from card-zones `viewOf`); the opponent and the screen read only it.
- `createGameStore(def, { seat, seed?, undo?, afterGameOver?, instant?, openingSteps?, trail?, saves?, saveName? })`: `get()` gives `{ history, state, view, steps, options, rules, error }`; `subscribe(fn)` (React: `useSyncExternalStore(store.subscribe, store.get)`).
- K271 one bot for both: `opponent(view, prompt, rng)` gets a `DriverRng` keyed `<options.seed>|opponent|<prompt id>` (sim-pool's key for driver `opponent`); `botOpponent(bot)` turns a sim-pool `Bot` (opponent's `opponentBot`) into it, `botDriverOf(def, bot)` into the sim's driver: same seed, same answers, under any driver name, alias or `bySeat` (K892; `botDriverOf` rebuilds the answer list from that stream as the run builds it).
- `answer(picks, promptId)` returns `false` for a stale prompt ID or a refused answer. The click, the forced answers for the store's seat and the opponent's answers are one undo step and one `pushSteps`, followed by `saves.writeAutosave` (`autosaved()` is the write). The store uses `answerWithForced` for the initial click and forced answers when trail recording is off and the game supplies no cheat configuration.
- `trail?: boolean` defaults to `false`. `GameStore.actionTrail?: () => readonly ActionTrailEntry<G, V>[]` is present only with `trail: true`. It gives the last accepted `answer` or `debug` dispatch, with entries for the initiating action, forced and opponent answers, and any round edits played during that dispatch. Each entry has readonly `action: G['action']`, `events: readonly G['event'][]`, `before: V`, `after: V` and `logFrom: number`. `before` and `after` come from `def.view` for the store's seat. `action` and `events` are raw engine payloads. Picks and event payloads can reveal hidden information, and debug arguments can carry raw state. Answer picks are copied when the action is created. `logFrom` counts all prior log events from zero, even past the retained log limit. An eventless action still has an entry at the next log position. The trail starts empty and clears after successful undo, redo, load and `fresh`. Read it only after a successful dispatch to avoid replaying a previous trail after a refusal.
- K297 `openingSteps: true`: `fresh(seed)` and the store's first game pace setup's events and the opening opponent answers as one `pushSteps` (base: the view of `rules.blank`, before setup; `instant` honoured). Default off: no opening steps.
- K302 `debug(action)`: an engine-core `DebugAction` (the game sets `GameRules.debug`) as its own undo step, recorded and saved like an answer (a loaded save starts a step at each one), then settled, paced (`pushSteps`) and autosaved; returns the refusal words or undefined, so debug-console mounts with `send={store.debug}`.
- `undo()`, `redo()`, `canUndo()` (engine-core `undoStep`, mode `safe` by default), `advance()`, `skip()` (paced-view), `fresh(seed)`.
- `load(save)`: `restoreSave`, then the undo steps rebuilt (`replaySteps`: an answer of the store's seat that `forced` would not give starts a step); `saved()` is the engine-core `History` for saves (`saveNamed`, `SavesScreen`).
- `sim.ts` (node only): `simGameOf(def, { drivers?, aliases?, viewValidation?, summary?, maxActions?, start? })` is sim-pool's game module (`start(spec)`: a game with settings starts from the spec's `settings` too, K356) (`random` and `opponent` when defined), `opponentDriverOf(def, { view? })`, `botDriverOf(def, bot, { view? })` (K892: the store's stream under any run name; without a run context they use the rng given: a direct test call, replay-cli golden runs and perf runs, which pass none), `replayEngineOf(def, describe?)`.
- Proof: `store.test.ts`; the reference game plays a whole game, undo, save mid-effect and a view-leak check through it.

K750: `aliases` maps a distinct requested name directly to a registered name. The sim record keeps the requested name in `driver` and the policy's `Driver.name` in `resolvedDriver` (the target registration if the policy has no name). Seeded decisions still use the requested name, including for an alias, except `opponentDriverOf` and `botDriverOf`, which draw `<seed>|opponent|<prompt id>` under any name (K892). Existing custom overrides of `opponent` and `random` are supported. Keep historical records as written and start a new checkpoint for runs whose driver configuration changed.

Snapshots call `def.view(state, seat, { undoUsed: false, cheated })` and default to `def.seats` in declaration order. Set `viewValidation.seats` for an explicit snapshot subset. A request with zero configured seats fails. The simulation's debug actions set `cheated`; simulations do not perform undo. Opponent and bot adapters still call `def.view(state, seat)` (or the `view` callback passed to `opponentDriverOf` / `botDriverOf`, K892) and validate that exact value before the policy sees it. The deciding seat's secrecy assertions apply even if it has no snapshot.

## Use it in 10 lines

```ts
import { createGameStore, defineGame } from '../kit/game-store/index'
import { CONTENT, COUNTER, type Counter } from '../kit/engine-core/fake/counter'

const def = defineGame<Counter, { count: number; promptId: number | undefined }, string>({ rules: COUNTER, content: CONTENT, seats: ['me'], start: (seed) => ({ options: { seed }, rules: { target: 12 } }), view: (s) => ({ count: s.counter, promptId: s.prompt?.id }) })
const store = createGameStore(def, { seat: 'me', seed: 'demo', trail: true })
const { promptId } = store.get().view
if (promptId !== undefined && store.answer(['add'], promptId)) {
  for (const { before, after, logFrom } of store.actionTrail()) console.log({ before, after, logFrom })
}
```

```tsx
import type { GameTypes, KernelPrompt } from '../kit/engine-core/index'
import type { GameStore } from '../kit/game-store/index'
import { PickOptions, PromptHost } from '../kit/prompt-host/ui'

type P = KernelPrompt & { kind: 'pick' }
export const Ask = ({ view, seat, store }: { view: { prompt: P | null }; seat: NonNullable<P['seat']>; store: Pick<GameStore<GameTypes, unknown>, 'answer'> }) =>
  <PromptHost widgets={{ pick: PickOptions }} prompt={view.prompt} view={view} seat={seat}
    answer={(picks, id) => { if (id !== undefined) store.answer(picks, id) }}
    look={{ label: (o) => o.id.toUpperCase(), done: 'Fertig' }} />
```

One bot for the store and the sim (K271):

```ts
import { botOpponent, defineGame } from '../kit/game-store/index'
import { botDriverOf, simGameOf } from '../kit/game-store/sim'
import type { Bot } from '../kit/sim-pool/index'
import type { AnswerAction } from '../kit/engine-core/kernel'
import { CONTENT, COUNTER, type Counter, type CounterState } from '../kit/engine-core/fake/counter'

const bot: Bot<CounterState> = { name: 'opponent', choose: (_view, answers, rng) => answers[rng.int(answers.length)] as AnswerAction }
const def = defineGame<Counter, CounterState, string>({ rules: COUNTER, content: CONTENT, seats: ['me'], start: (seed) => ({ options: { seed }, rules: { target: 12 } }), view: (s) => s, opponent: botOpponent(bot) })
const sim = simGameOf(def, { drivers: { opponent: botDriverOf(def, bot) } }) // same seed: same answers as the store
console.log(sim.rules === def.rules)
```
- K724 `undoUsed`: `get().undoUsed` is the history's flag (true after a Free-mode `undo()`, and after `load` of a save that kept it); `view(state, seat, { undoUsed })` gets it as a third argument, so a game's view can show "undo used". Games that ignore the third argument are unchanged.
- K738 `cheats`: `defineGame({ cheats: { defs, choice?, round? } })` (cheat-options `CheatConfig`): after `fresh` the store plays the set-up cheats, then the round cheats at every change of `round(state)` (checked before each opponent or forced answer, so they land before anything acts in the new round, once per round crossed), each a kernel `set` debug edit joined to that undo step; with `cheats` set forced answers go one at a time (`load` keeps them in the step before). `get().cheated` (and the view's third argument `{ cheated }`) is true once any debug edit was played. A game without `cheats` is unchanged.
