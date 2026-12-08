# engine-core

The kernel of a game engine: seeded random numbers, canonical JSON and hashes, the task runner with prompts, copy on write, replay, undo and the save format. A game passes one `GameTypes` bundle and a `GameRules<G>` (handlers, `blank`, `setup`, `contentHash`, optional `stamp`, `invariants`, `revealWords`); see `fake/counter.ts`. Import from one of the entry files below, never from an implementation module. Options legal but doing nothing (`idle`, K91): `idle.md`.

## Rules for agents

Focused context for `preview` retains all rules in this section, the complete declaration graph and [legal.md](legal.md). Read other subsystem guides when opting into their APIs; the focused packet does not certify a whole game task.

**What it does:** The game engine kernel: seeded random numbers, canonical JSON and hashes, tasks and prompts, copy on write, replay, undo and saves. A game passes `GameTypes` and `GameRules<G>`.

**You must:**
1. Import only from the entry files `kernel.ts`, `timed.ts`, `tools.ts` or `index.ts`, never an implementation module.
2. Use `ctx.rng` for all randomness; never `Math.random` or the clock (a game's lint preset fails it).
3. Open a prompt with `ctx.ask(prompt, resume)`: one prompt at a time, passing the `resume` task (or, with no `resume`, only after the handler pushed one itself), and with at least `min` enabled options. Violations throw `EngineBugError` naming the prompt.
4. Keep state plain data with finite numbers (`canonicalJson` throws otherwise) and change it only through copy on write (`own`).
5. Supply `contentHash`, `blank` and `setup`; a save whose content hash differs is refused on load. Replay tools that need a failed action index opt in to the restore diagnostics (see Saves below).
6. Opt in to timing, debug, legal and queries by using their parts; add `GameRules.debug` for the debug console.
7. Keep `ordered` prompts small: test helpers enumerate every order (about 110k answers for 8 options).
8. A game with its own engine passes an `EnginePort` (`kernelPort` wraps this kernel) to card-harness and tutorial.
9. Compute a modified cost with `numberParts` before any payment plan, option label or can-pay check of the game, and pass its `value` to all of them. On `card-language`'s verb pack return it from `cardPack({ due })` (K583); without `due` the pack reads the printed amount of a cost step.
10. Take every field of a `NumberOrder` (step order, setter rule, rounding, floor, cap) from the game's rulings; where they are silent, ask. Use `numberParts` for a stat or cost with set, add, multiply, floor or cap instead of a hand-written fold.
11. Pass `opts.of` whenever a modifier names an `of`, and read which bound holds from `bounds` (`holds`), not from `bound`. Tell two modifiers of one source apart by `ref`.
12. Mark an option the answering player has not seen (a face-down card, an unrevealed option) with `unseen: true`: when it is the only legal answer, `onlyOne` returns null and `askOrTake` asks instead of taking it (K641). The game, or the part that builds the prompt, sets `unseen` on every option over a hidden thing; nothing in the kernel sets it (card-language will set it for hidden picks in its own row).
13. End an effect that lasts "for this combat" or "until the next X" with `{ until: 'event', event, instance }` and one `eventOver(ctx, event, instance)` call from the game's own code when that event happens (K541), not with a hand-kept list; pass the instance (the combat's id) whenever the event can nest or repeat, so an inner or later one does not end it.
14. Expect `askOrTake` to advance `promptSeq` when it takes the only answer, as an opened and answered prompt does (K652): a taken game and an asked one have the same hash and later prompt ids. Re-record any hash or prompt id a game pinned over a taken answer before K652.
15. Keep a status (stunned, a wound, stealth) with `giveStatus` / `removeStatus` / `hasStatus` / `statusesOf` and one `StatusTable` (K542, "Statuses" below), not a hand-kept list per unit; end it by its `ends` duration, and call `statusLeft` when an object leaves play. Read `given` of the result: a non-stacking status given again does nothing.
16. Keep a scenario's objectives (a count to reach, steps in or out of order, failures or a round deadline, an owner seat) with `startObjectives` / `advanceObjective` / `markStep` / `failObjective` / `objectivesRoundEnd` (K546, "Objectives" below), not a hand-kept counter or flag; react to done or failed through `objectivesCheck(react)` in `cfg.checkpoint.checks` (or `reportObjectives`), which reports each one once, not by re-reading `objectiveDone` every step.
17. Decide whether simultaneous triggers ask their order from `triggersFor`'s 4th argument `batch` (every occurrence that happened in that settle, all batches collected together, K696): `interactive` only when the order changes the result, else `silent`; switch a replacement on from card data in `replacementsFor`'s 3rd argument `content` (K697), not by offering it everywhere and declining it later.
17a. With `TimingConfig.autoOrder` (K591), let the engine check whether an interactive group needs an order prompt. Supply the game handler table if triggers schedule game tasks, and keep those handlers and the comparison view free of side effects outside the draft. Re-record replays when enabling it. See the Auto order section in [the timing guide](timing.md).
18. Mark a state check `afterBatch: true` (K703) when it must see a whole batch settled (no unit of a side left after one effect removed several): it then runs only when the outermost batch has settled, before that batch's triggers resolve ("state checks before triggers"). Without it a check runs between the occurrences of a batch, as before (`timing.md`, "When state checks run").

18a. Put the facts a trigger, replacement or prevention window needs about an occurrence (threshold data, a space, a mode) in `OccurrenceInput.detail` (K884, plain JSON, copied by reference onto `Occurrence.detail`), not in a side list in the game state; an input without it has no `detail` key. Rely on the id rule: `would` returns batch id `b`, the i-th occurrence of that batch (from 0) has id `b+1+i`, in a nested `would` too; read `b` from `would`, since the next batch id is not predictable (trigger and effect ids share the counter) (`timing.md`, "Facts an occurrence carries").
19. For state checks at settled engine boundaries, set `GameRules.invariants` to `stateInvariants(config)` (K592) or compose its returned violations with the game's own checks. Select physical instance IDs, conserved pools and permanent flags only; the game declares idle and its queue lengths. Never treat printed card IDs as unique instances. Set `invariantPolicy: 'strict'` when an invalid transition must be rejected, or `'diagnostic'` when the caller can handle violations. Publish state only after a successful strict call. See the [runnable policy example](#run-a-strict-policy).

20. (K755) Check `ApplyResult.triggerCap` when validating setup, an action or a debug edit. It marks the first chain that dropped live triggers in that run. `replay` and `restoreSave` locate the first truncation by zero-based action index (null for setup). The engine keeps the settled state and the game's optional capped event. Treat a flagged result as incomplete rule execution even if the state has a terminal result and the hashes match.
20a. (K749) For replay diagnostics, pass `{ actionFailure: true }` as the fifth argument to `restoreSave`. When replay refuses an action with an error, the failed result can include its zero-based `failedAt` and `actionError`.
20b. (K596) Read a static ability or restriction printed on a card in play (always on while the card is in a zone, "installed", a "cannot") with `staticsOf` / `hasStatic` / `staticModifiers` / `staticsOn` (a grant to one object, its selector run by the part) over one `StaticTable` (`statics.ts`, "Statics (K596)" below), not with `addEffect` on entering and a remove on leaving, and not stored in state. The game's `seats`, `inEffect`, `entries`, `meets`, `selects`, `map`, `blanked` and `when` conditions must not read statics: a static that needs another kind's statics reads that kind first and passes the result into the second read; a where per entry goes in `requires` and is checked in `meets` (recipes in "Statics (K596)") (an `EngineBugError`); pass the same `EffectsConfig` as to `effectsOf`; the order of statics and lasting effects in one `numberParts` list is the game's ruling (statics first makes a lasting set win under `last`). A "cannot" stays the game's option: `hasStatic` true gives `bar(id, reason)` with the game's reason code.

**Common mistakes:**
- Using the old `ctx.then` then `ctx.ask` form in new code: it is deprecated.
- Removing ended duration effects during a turn transition. The configured timing checkpoint calls `expireEffects(ctx)`; import it from engine-core for a game-owned checkpoint.
- A prompt nobody can answer (fewer enabled options than `min`): `EngineBugError`; give a legal option or skip the prompt.
- A derived value that keeps changing in the checkpoint: `EngineBugError` after the recompute cap.
- A modifier whose operation has no step in the `NumberOrder`, a default floor or cap without its step, a `min` on anything but a reduction, or `decreases: 'highestMin'` without split `increase`, `decrease` steps: `EngineBugError`.
- Reading `setters: 'last'` as "the newest wins": it is the last in the array given.
- Using `numberParts` for a stored value clamped after each change, or with a table lookup in the middle: see "Not this part" in `numbers.md`.
- Firing `eventOver` with no instance for scoped effects: it ends only effects with no `instance`.
- Adding a "this combat" effect without `instance` where combats nest: an inner combat's `eventOver` ends it too. Give it the combat's id; `waitingOn(s)` shows what live effects wait on (a typo, an instance already over).
- Storing a modified number in state: read it at use, so an ended effect or a source that left stops counting.


## Entry files (K278)

- `kernel.ts`: everything a game with no timing needs: `GameTypes` / `GameRules` and the other types, `createGame`, `applyAction`, `validateAction`, ctx, ids, RNG, copy on write, replay and hashes, undo by action and by step, saves, errors, object references, causes, legal tables and preview, `query`, `markIdle` (a handler marks an idle option).
- `timed.ts`: timing (`timing.ts`, `replace.ts`, `durations.ts`, `checkpoint.ts`, `triggers.ts`): batches, prevention, replacement, triggers, continuous effects, the checkpoint, a number with its parts (`numbers.ts`). Named `timed` because `timing.ts` is the implementation module.
- `tools.ts`: tests, sims and debugging: `answers.ts` (`enumerateAnswers`, `randomPicks`, `playUntil`, ...), `differentialApply`, `doesNothing` and `idleProblems`, debug actions.
- `index.ts`: all three; no name is in two entries (`entries.test.ts`).

## Parts

- Engine port (K390, `port.ts`): `EnginePort<G, W>` is what a game with its own engine passes to `card-harness` Scenario and `tutorial` (see their READMEs); `PortTypes`, `PortPrompt`, `PortAnswer`; `portAnswer` / `portSettle` (a step with its events, taken from `events(s)` past the previous count), `portOptions`, `portResult`; `kernelPort(rules, content, { start?, options?, gameRules?, put? })` wraps an engine-core game (events from `state.log`, so up to `LOG_CAP`).
- Prompts (K222): `ctx.ask(prompt, resume)` pushes `resume` and binds it to the prompt (`task.prompt` = the prompt id); the answer goes to that task, and an answer whose bound task is not on top is an `EngineBugError`. The old form (`ctx.then(resume)`, then `ctx.ask(prompt)`) still works but is deprecated; asking with no task pushed by the handler, `ctx.then` after `ask`, and a prompt nobody can answer (fewer enabled options than `min`, or `max < min`; the message names the prompt, its kind, seat and resume task, and the disabled options with their reasons) are `EngineBugError`s; a stale `prompt` tag left on another task is ignored. `KernelPrompt` has optional `kind` (what is asked) and `seat` (who answers, string or number; compare with `seatKey`, so 0 and '0' are one seat), read by prompt-host, sim-pool `bySeat`, opponent and learned-opponent; timing's default prompts carry `kind` `timing.prevent` / `timing.replace` / `timing.order` and the chooser as `seat`.
- Undo by action (`newHistory`, `recordAction`, `appendAction`, `undo`, `redo`, `canUndo`, `stateAt`) or by step (`newSteps`, `addStep`, `extendStep`, `undoStep`, `redoStep`, `canUndoStep`, `replaySteps`); over an engine port by step (`newPortSteps`, `addPortStep`, `extendPortStep`, `undoPortStep`, `redoPortStep`, `canUndoPortStep`, `replayPortSteps`): `undo.md`.
- Saves (`createSave`, `restoreSave`, `importSave`, `exportSave`, `migrateSave`): `CreateSaveInput.state` (optional, K266) is sealed without a replay; it must be the state the log replays to. Strict mode checks this snapshot without transition context. On load the engine replays the actions and verifies the hash. For replay tools pass `{ actionFailure: true }` as the fifth argument to `restoreSave` to get `failedAt` (zero based in the migrated log) and `actionError` on an action failure. File-level errors have neither field.
- Recorded entropy (`AnswerAction.reseed`, `freshWords`), named random overrides and the undo bar (`setRngOverrides`, `randomWords`, K108): `random.md`.
- Test and play helpers (`differentialApply`, kernel properties, `enumerateAnswers`, `firstPicks`, `randomPicks`, `playUntil`, `expectEvents`, `skipEmptyProblems`, K25, K30; `outcomePicks` from `KernelOption.outcome`, K114): `helpers.md`.
- Step causes (`inCause`, `ruleCause`, `effectCause`, `causeProblems`, K79, opt-in; work queued with `ctx.then` inside `inCause` runs later without the cause): `cause.md`.
- Object references and last-known snapshots (`newObjectTrack`, `refOf`, `leaveZone`, `lastKnown`, K113, opt-in): `objref.md`.
- Barred options with reason codes, the only-option notice (`bar`, `blocked`, `onlyOne`, `askOrTake`, K88; a lone `unseen` answer is never taken automatically, K641), the verb-to-ids table (`legalTable`, `legalIn`, K119) and outcome preview stopping at hidden information (`preview`, K89), opt-in: `legal.md`.
- Derived data on demand (K124, opt-in): `GameRules.queries` by name, read with `query(game, state, content, what, player?, arg?)` (an unknown name is a `GameSetupError`), so a view never carries it.
- Debug edits as engine actions (`DebugAction`: `set`, `force`, `close` and the game's `GameRules.debug` verbs; `debugVerbs`, K100, opt-in): `debug.md`. The console is `debug-console`.
- Timing (K93, K111, K94, K96, K112, K95, opt-in): batches of occurrences with `would`, `cancelBatch`, `ignoreBatch`, `insteadOf`, the prevention window (`Prevention` card data, `prevent`) the replacement loop (`Replacement`, `ReplaceResult`, `changeOccurrence`), triggers (`TriggerCandidate`, `PendingTrigger`, `DEFAULT_PRIORITY`, `enteredPlay`), `simultaneously`, continuous effects with durations (`addEffect`, `boundary`, `eventOver` for a named end event and `waitingOn` K541, `effectsOf`, `sumEffects`, `anyEffect`, K96) layered recompute (`layered`, `stampActive`, K112) and the checkpoint after every action (`cfg.checkpoint`: `derive`, `checks`, `RECOMPUTE_CAP`, K95; a check with `afterBatch: true` waits for the whole batch, K703); a game spreads `timingHandlers(cfg)` into its handlers: `timing.md`. K696: `triggersFor(s, occ, content, batch)` also gets every occurrence that happened in its settle (all batches collected together; frozen copies), so a trigger is `interactive` only when the order changes the result; K697: `replacementsFor(s, occ, content)` gets the content, so card data can switch a replacement on (both optional to read; `timing.md`).
- Auto order (K591, opt-in): `AutoOrderConfig` on `TimingConfig.autoOrder` skips an order prompt when every order ends in the same state. See `timing.md`, Auto order.
- Statuses (K542, `statuses.ts`, opt-in): `giveStatus`, `removeStatus`, `hasStatus`, `statusCount`, `statusesOf`, `statusLeft` over a game's `StatusTable`; see "Statuses (K542)" below.
- Statics (K596, `statics.ts`, opt-in): `staticsOf`, `staticsOn`, `hasStatic`, `staticModifiers` over a game's `StaticTable`: static abilities and restrictions read from card data while their card is in effect, never stored; see "Statics (K596)" below.
- Objectives (K546, `objectives.ts`, opt-in): `startObjectives`, `advanceObjective`, `markStep`, `failObjective`, `objectivesRoundEnd`, `objectiveProgress`, `objectiveDone`, `objectiveFailed`, `objectivesOf`, `reportObjectives`, `objectivesCheck`; see "Objectives (K546)" below.
- A number with its parts (K526, K582, `numbers.ts`, opt-in): `numberParts(base, modifiers, order, opts?)` applies `NumberModifier`s (set, add, multiply, floor, cap; own minimum, per-unit count, condition, scope) in the game's `NumberOrder` and returns the value with `parts` (`{ source, op, amount, applied, ref? }`), every floor or cap that bit and whether it still holds (`bounds`; `bound` is the last) and, on request, what changed nothing and why; `effectModifiers` maps the lasting effects (`effectsOf`) onto modifiers; `partsDirection`. For stats, costs, payment, `bar` reasons and a breakdown on screen: [numbers.md](numbers.md).


## Headless save round trip

Use a string for `options.seed` and a plain object for `rules` (an empty object if the game has no rule settings). Keep the original options and rules and the list of accepted actions. The save reader replays those inputs with the same content and verifies the final state seal.

This example uses the checkout's [counter fixture](fake/counter.ts). Run the snippet from `components/engine-core` with `node --input-type=module-typescript`.

```ts
import assert from 'node:assert/strict';
import { applyAction, createGame, createSave, exportSave, importSave, type AnswerAction } from './kernel.ts';
import { CONTENT, COUNTER, RULES, type CounterState } from './fake/counter.ts';

const options = { seed: 'save-round-trip' };
const add = (state: CounterState): AnswerAction =>
  ({ kind: 'answer', promptId: state.prompt!.id, picks: ['add'] });
const initial = createGame(COUNTER, options, RULES, CONTENT).state;
const first = add(initial);
const current = applyAction(COUNTER, initial, first, CONTENT).state;
const file = createSave(COUNTER, {
  options, rules: RULES, actions: [first], state: current, undoUsed: false, savedAt: new Date().toISOString(),
}, CONTENT);
const restored = importSave(COUNTER, exportSave(file), CONTENT);
if (!restored.ok) throw new Error(restored.error);
const next = add(current);
const events = applyAction(COUNTER, current, next, CONTENT).events;
assert.deepEqual(applyAction(COUNTER, restored.state, next, CONTENT).events, events);
```

## Statuses (K542)

A status (stunned, stealth, a wound, "not in combat") is a named lasting effect on any object id, built on `addEffect` (`statuses.ts`, from `timed.ts`): kind `STATUS`, `target` the object, `value` the name, so every `Duration` ends it (`boundary`, `eventOver`, ...) and it is plain state (saves, undo, replay). The game passes one `StatusTable`: per name a `token` key (the view draws it, card-attachments `TokenRow`), `stacks` (a count) or not, `ends` (a `Duration` or `'removed'`) and `endsOnLeave`. Verbs: `giveStatus(ctx, table, object, name, { source?, ends?, instance?, when? })` (a non-stacking status already there: `{ given: false, why: 'already' }`, nothing changes), `removeStatus(ctx, object, name, n?)` (oldest given first; returns how many; `n` a whole number 1 or more, else an `EngineBugError`), `statusLeft(ctx, table, object)` (the object left play), `hasStatus`, `statusCount`, `statusesOf(s, table, object)` (`{ name, token, count }`, first given first); each read takes the game's `EffectsConfig` last (`blanked`, the `when` conditions), so it agrees with `effectsOf` (a status with a `when` needs it). Give, remove and leave act on every status not ended, hidden or not. Each stack is its own effect with its own end: stacks under the table's shared `ends` end together, stacks given with their own `ends` or `instance` end one by one. A name not in the table is an `EngineBugError`. Tests: `k542.test.ts` (with a comparison against a plain model).

```ts
const STATUSES: StatusTable = { stunned: { token: 'stun', ends: { until: 'endOfTurn' } }, wound: { token: 'wound', stacks: true, ends: 'removed', endsOnLeave: true } };
const first = giveStatus(ctx, STATUSES, 'u1', 'stunned'); // { given: true, id, count: 1 }
const again = giveStatus(ctx, STATUSES, 'u1', 'stunned'); // { given: false, why: 'already', count: 1 }: it does not stack
const act = { id: 'act', enabled: !hasStatus(ctx.s, 'u1', 'stunned') }; // a stunned unit cannot act
giveStatus(ctx, STATUSES, 'u1', 'wound'); giveStatus(ctx, STATUSES, 'u1', 'wound'); // stacks: statusCount 2
const tokens = statusesOf(ctx.s, STATUSES, 'u1'); // [{ name: 'stunned', token: 'stun', count: 1 }, { name: 'wound', token: 'wound', count: 2 }]
boundary(ctx, { kind: 'turnEnd' }); // the stun ends with the turn
statusLeft(ctx, STATUSES, 'u1'); // the unit left play: its wounds go (endsOnLeave)
```

## Statics (K596)

A static ability or restriction printed on a card ("your hand size is 2 more", "you cannot attack", "while installed, upkeep is waived") counts from the moment its card is in effect and stops the moment it is not, read from the card's data at use (`statics.ts`, from `timed.ts`): no add or remove call, nothing in state, nothing to rebuild on load or replay. The game passes one `StaticTable`: `seats(s)`, `inEffect(s, seat)` (the cards in effect for that seat now, each once: the game decides which zones count and any other test, such as "installed"; it is per card, so a card whose entries count in different zones lists every such card here and gives each entry its where in `requires`, recipe below), `entries(s, card)` (the card's `StaticEntry` list from its own data: `kind`, `value`, optional `when`, `requires`, `payload`) and `meets(s, seat, requires, card)` (needed once an entry has `requires`; a nested requirement is the game's to fold into one). Reads take the game's `EffectsConfig` last, the one `effectsOf` gets: `when` keys come from its `conditions` (a missing key is an `EngineBugError`) and `blanked` sources count for nothing. `staticsOf(s, table, seat?, kind?, cfg?)` returns each entry in effect, for one seat or every seat, in seat, card, entry order, as a `StaticEffect`: a `ContinuousEffect` with `source` the card, `target` the seat, `value`, `when`, `duration` `{ while: 'sourceInPlay' }`, `payload` (the game's data, so a condition or the caller reads the matched step) and `seat`, `card`, `index`, `key` (`seat|card|index`, what tells two apart; `id` is a negative hash of it, stable but not guaranteed unique). `hasStatic(s, table, seat, kind, cfg?)`: one of a kind is in effect (a rule a card switches on; a "cannot" the game turns into `bar(id, reason)` with its own reason code, as below). `staticsOn(s, table, object, kind?, cfg?)`: the statics of every seat that apply to one object (a grant to a unit): the part runs the table's `selects(s, e, object)` on each (needed once one is in effect), and the selector reads printed data. `staticModifiers(s, table, seat, map, kind?, cfg?)` maps them onto `NumberModifier`s as `effectModifiers` does (`map` must not read statics either). Two things are the game's recipe, with no code in the part: the order against lasting effects and a "cannot" reaching `bar` (the block below). Order: a static has no timestamp. Within a step `numberParts` applies modifiers in the order given, so `[...staticModifiers(...), ...effectModifiers(...)]` puts the lasting effects after the statics: under `setters: 'last'` a lasting effect's set wins over a printed one. That order is a ruling: take it from the game's rules, and a game ruled otherwise orders the array itself. No static feeds another: a read from inside `seats`, `inEffect`, `entries`, `meets`, a `when` condition, `blanked`, `map` or `selects` is an `EngineBugError` naming both kinds, so a grant's selector that reads statics throws instead of recursing. The throw is on purpose: a static whose condition or number needs another kind's statics (an area lit by one card, read by a card that loses a keyword while lit; an amount that counts a trait a grant adds) reads that kind first and passes the result into the second read (recipe below), never from inside a callback. No cache: each read walks the cards in effect. Triggered and replacement abilities are not this part (`timing.md`). A game that runs a card's ability itself at a fixed point of its own flow ("after income, each installed card with this ability ...") may find the cards in effect with `staticsOf(state, table, seat, kind)` and run them there; when and in which order they run stays the game's. Tests: `k596.test.ts` (with a comparison against a naive walk on seeded random states).

```ts
const canAttack = (s: S, seat: string): boolean => !hasStatic(s, TABLE, seat, 'cannotAttack', CFG); // a "cannot" as card data
const attack = (s: S, seat: string): KernelOption => (canAttack(s, seat) ? { id: 'attack', enabled: true } : bar('attack', 'cannotAttack')); // the game's bar, with its reason code
const size = (s: S, seat: string): number =>
  numberParts(5, [...staticModifiers(s, TABLE, seat, toMod, 'handSize', CFG), ...effectModifiers(s, toMod, 'handSize', undefined, CFG)], ORDER).value;
```

**Recipe: a where per entry.** `StaticEntry` has no where: a card with one entry that counts on the table and another that counts in reserve lists the card in `inEffect` from both zones, puts each entry's where in `requires`, and checks it in `meets`, which gets the card. On the table it counts the first entry only, in reserve the second only, and each entry keeps its index and key (`k596.test.ts`).

```ts
const WHERE: StaticTable<S, Step, Where> = {
  seats: (s) => s.seats,
  inEffect: (s, seat) => [...(s.zones[`table:${seat}`] ?? []), ...(s.zones[`reserve:${seat}`] ?? [])], // every card one of whose entries may count
  entries: () => SPLIT, // a table-only entry and a reserve-only entry on one card, each with its where in requires
  meets: (s, seat, r, card) => (s.zones[`${r.where}:${seat}`] ?? []).includes(card), // the where of each entry
};
```

**Recipe: a static that needs another kind.** Read the other kind first, then pass its result into the second read's condition (or close a count into `map`). The kind filter runs before `when`, so the first read never evaluates the second kind's condition. Reading it inside the condition throws (`k596.test.ts`).

```ts
const losesKeyword = (s: S, seat: string): boolean => {
  const lit = hasStatic(s, LIGHT, seat, 'light', LCFG); // first read: the other kind, whose result the condition needs
  return hasStatic(s, LIGHT, seat, 'loseKeyword', { ...LCFG, conditions: { ...LCFG.conditions, lit: () => lit } }); // second read: that result passed in
};
```

## Objectives (K546)

An objective (a mission, a scenario goal, a card to clear) is plain state in `s.objectives` (`objectives.ts`, from `timed.ts`), absent until the game starts one. The game passes `ObjectiveDef`s as data: `id`, `kind: 'count'` with `target`, or `kind: 'steps'` with `steps` (and `ordered: true` when only the next step counts), an optional `fail` (`failures`: fails when `failObjective` has recorded that many; `round`: fails when the game calls `objectivesRoundEnd(ctx, round)` for that round or a later one and it is not done) and an optional `owner` seat. Progress is capped at the target: once done or failed an objective is closed and nothing changes it (`markStep` says `why: 'closed'`; `'already'` for a step marked, `'order'` for an ordered step out of turn). Reads: `objectiveProgress(s, id)` (`have`, `need`, `steps`, `failures`, `outcome`), `objectiveDone`, `objectiveFailed`, `objectivesOf(s, owner?)`. `reportObjectives(ctx)` returns each objective that became done or failed since the last call, once; `objectivesCheck(react)` is the same as a checkpoint state check. When a progress threshold and a failure threshold are both met in one game step, the first call that closes it wins: the game decides which comes first by the order of its calls (`advanceObjective` / `markStep` before or after `failObjective`); the kit makes no choice. An unknown id or step, a count (`target`, `n`, `fail.failures`) not a whole number 1 or more, a round (`fail.round`, `objectivesRoundEnd`) not a whole number 0 or more, an empty `fail: {}`, `markStep` on a count or `advanceObjective` on steps, `failObjective` without `fail.failures`, a repeated id: `EngineBugError`. Tests: `k546.test.ts` (with a comparison against a plain model).

```ts
startObjectives(ctx, [{ id: 'reach', kind: 'count', target: 3, fail: { round: 5 } }, { id: 'escape', kind: 'steps', steps: ['key', 'door'], ordered: true, owner: 'p1' }]);
const two = advanceObjective(ctx, 'reach', 2); // { id: 'reach', have: 2, need: 3, steps: [], failures: 0, outcome: 'open' }
const early = markStep(ctx, 'escape', 'door'); // { marked: false, why: 'order' }: the key comes first
markStep(ctx, 'escape', 'key'); markStep(ctx, 'escape', 'door'); // escape is done
const fired = reportObjectives(ctx); // [{ id: 'escape', outcome: 'done' }], once; objectivesCheck(react) does this in the checkpoint
const late = objectivesRoundEnd(ctx, 5); // ['reach']: not done by the end of round 5
const mine = objectivesOf(ctx.s, 'p1').map((p) => p.outcome); // ['done']
```

## Additional API

- `fnv1a64` hashes UTF-8 text to a 64-bit FNV-1a value in lowercase hex.
- `hashValue` hashes a value through its canonical JSON representation.
- `copyState` makes the full JSON working copy used in full-copy action mode.
- `setStateFreezing` sets whether the engine freezes returned states. The setting defaults to on.
- `isFreezing` reads the current state-freezing setting.
- `applyActionWith` applies an action using the caller's task handlers.
- `isRevealing` checks whether any event in an action revealed hidden information.
- `isChecking` reads the legacy engine invariant diagnostic switch.
- `openDraft` sets up action-local copy ownership and returns the previous ownership set.
- `closeDraft` restores the previous action draft. Call it in a finally block after `openDraft`.
- `setCowChecks` enables the test guard that detects writes through an unowned parent.
- `Draft` is the writable form of the read-only game state used inside an action.
- `draftOf` returns the context's working state with the writable draft type.
- `makeCtx` builds a kernel context over a working state with an event collector.
- `GameOver` ends the current procedure after the state records its result.
- `formatTriggerCap` formats the location and work counts of a trigger-cap diagnostic for display.
- `OLDER_BUILD` is the shared message for a save from an unsupported older build.
- `DAMAGED` is the shared message for a damaged save.
- `UNKNOWN_COMMIT` is the substitute commit value when a build cannot identify itself.
- `SaveFile` is the versioned replay envelope for a saved game.
- `RawSave` is the read-only save object before migration.
- `SaveFormat` sets the save version, migration functions and optional build commit.
- `DEFAULT_SAVE_FORMAT` selects version 1 of the save envelope.
- `sealOf` hashes the state and its undo-used flag together.
- `UndoMode` selects safe or free undo.
- `History` stores a replayable action list with its cursor and undo-used flag.
- `IllegalActionError` carries the validation refusal when an action is rejected by the open prompt.
- `StepHistory` stores the replay base, state and action history used by step-wise undo.
- `StepResult` reports the step outcome, resulting history, emitted events and any refusal.
- `seedRng` turns a string seed into four unsigned state words.
- `randomInt` draws an unbiased integer from zero up to but excluding the supplied bound.
- `Tracked` adds object-reference tracking to a game state.
- `isCurrent` checks whether an object reference still has the card's current zone-change counter.
- `CauseCheck` specifies which events require a cause and optionally validates known causes.
- `KernelTask` is the task shape read by the kernel, including the kind and optional resume answer or batch.
- `KernelEvent` is the event shape read by the kernel, including the sequence, reveal mark and cause.
- `KernelState` is the state shape owned by the kernel, including random state, tasks, prompt and result.
- `InvariantViolation` pairs a failed invariant's ID with its diagnostic message.
- `TriggerCapDiagnostic` records the cap, processed count and dropped work when a trigger chain exceeds its budget.
- `LocatedTriggerCap` adds the action index or setup location to a trigger-cap diagnostic.
- `CtxRng` provides seeded integer draws and shuffles inside a task context.
- `Ctx` gives a task handler its state, content, random source and operations for tasks, prompts and events.
- `TaskHandler` runs one task against the current engine context.
- `HandlerTable` maps task kinds to their handlers.
- `Occurrence` represents a numbered occurrence in its timing batch (id `b+1+i` for the i-th of batch `b`), with the game's optional `detail` record (K884).
- `Boundary` identifies a turn, round or phase boundary for continuous effects.
- `StateCheck` runs a rule at a checkpoint and reports whether it changed or scheduled work.
- `TriggerOrder` selects silent, interactive or ranked automatic trigger ordering.
- `afterGameOver` allows step-wise undo once a game result has been set.
- `nested` lets preview identify prompts belonging to the current action and stop at a nested choice.
- `isDecision` lets the port step adapter decide which prompts begin a new undo step.
- `happen` applies the occurrence at its final amount.
- `preventions` supplies prevention candidates for the occurrence at the prevention window.
- `onPrevent` handles payment or use counting after the timing runner applies prevention.
- `applyReplacement` applies the selected replacement and returns its outcome.
- `resolveTrigger` runs a pending trigger and may schedule tasks or ask a prompt.
- `held` keeps a pending trigger waiting until the game schedules the trigger runner again.
- `turnOrder` supplies the active player first, followed by the other players in turn order.
- `afterTrigger` runs after the trigger and its scheduled tasks.
- `batchEndAfterTriggers` keeps end-of-batch effects through the batch's after-trigger chain.
- `priority` supplies the ranking table for automatically ordered triggers.
- `orderPrompt` builds the prompt for choosing the next trigger to resolve.
- `layers` lists continuous-effect layers in application order.
- `apply` folds one continuous effect into the current derived value.
- `recomputeCap` bounds checkpoint recomputation passes.
- `unchanged` includes in-scope number modifiers that did not change the result.

## Use it in 10 lines

```ts
import { applyAction, createGame, hashState } from '../kit/engine-core/kernel'
import { enumerateAnswers } from '../kit/engine-core/tools'
import { CONTENT, COUNTER, RULES } from '../kit/engine-core/fake/counter' // a tiny fake game; yours is a `GameRules<G>`

let { state } = createGame(COUNTER, { seed: 'demo' }, RULES, CONTENT)
const prompt = state.prompt! // the engine always waits on one prompt
state = applyAction(COUNTER, state, { kind: 'answer', promptId: prompt.id, picks: ['add'] }, CONTENT).state
console.log(state.counter, hashState(state)) // same seed and answers: same state and hash
console.log(enumerateAnswers(state, (_s, a) => !a.picks.includes('draw'))) // every legal answer (every order when the prompt is `ordered`), minus those `valid` refuses
```

Cost: an `ordered` prompt lists every order of every pick set (about 110k answers for 8 options, 9.8M for 10), and `valid` filters after the list is built. Keep ordered prompts small or enumerate in the game.

## Reusable state invariants (K592)

Import `stateInvariants` from `tools.ts` or `index.ts`. It builds a `GameRules.invariants` callback with optional selectors for disjoint instance zones, their expected instance universe, nonnegative safe integer counters, conserved resource totals, permanent flags and idle queues. Compose it with game-owned checks for such rules as legal ownership, allowed zones and upper counter bounds. Selectors and custom checks must be pure.

The kernel checks the settled result of `createGame`, `advance`, and each normal or debug action. An action runs through its queued tasks up to the next prompt or the end of the game before checking. Temporary states inside that operation can violate an invariant if the operation restores it before yielding. If a game deliberately suspends an operation across a prompt, its selectors must account for that phase. The callback receives previous state and events for actions. Setup and fixture settling have no previous state. In strict mode `kernelPort` also checks a settled state supplied through its custom `start` or `settle`. A custom fixture with tasks pending and no open prompt is checked when those tasks settle.

- `invariantPolicy: 'strict'` throws `StateInvariantError` with structured `violations` before returning a bad state or events. Keep the previous authoritative state when an action throws. A replay returns `ok: false` with `invariantFailure: true`, the last valid state (or null on setup failure) and the rejected action's zero-based index if present. Save restore rejects the recording and reports the invariant violations even if its seal matches.
- `invariantPolicy: 'diagnostic'` returns the state and `violations` from setup, settling and actions. `replay` and `restoreSave` also report any violations in execution order. State-only APIs such as `stateAt` cannot return these diagnostics. Use strict mode when using those APIs to enforce a rule.
- With no policy, games keep the global `setInvariantChecking` diagnostic switch, which defaults to off in the kernel. The simulator enables that switch for fuzzing. Explicit policies do not depend on it. Simulations fail a game on either diagnostic or strict violations and report its seed and failing step.

### Run a strict policy

[Run the strict policy example](fake/strict-invariants.ts) with `node components/engine-core/fake/strict-invariants.ts` from the kit root. The [complete board definition](fake/invariant-board.ts) shows the exact `stateInvariants<Board, null>({ zones, counters, totals, queues })` selectors and composes them with game-owned zone, ownership, and counter-cap rules. Its `zones.cards.locations` returns a map of zone name to physical instance IDs, and `zones.cards.expected` declares the instance IDs that must exist. Its `totals.tokens.actual` and `totals.tokens.expected` return the observed and required token totals. Its `queues(state)` returns `{ idle, pending: { tasks } }`. The board treats a completed game as idle and counts the tasks left on its stack. An open prompt still counts as active while its continuation is pending.

The example sets `invariantPolicy: 'strict'` explicitly, moves a card between zones through queued tasks, and rejects invalid setup, an invalid settled action, and a completed board with a pending task. It verifies that a rejected action leaves the prior state intact. The same invalid action returns a candidate state and structured violations with `invariantPolicy: 'diagnostic'`. An application should only publish the new state returned from a successful strict call. The example runs with the global diagnostic switch unset.
