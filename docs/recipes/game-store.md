# The game store

One store holds the history and answers every prompt; screens only read the view and call `answer`, `undo`. Use `game-store` (K234); the reference game's `src/ui/store.ts` is the worked example.

1. **One game object.** In `src/engine/`, `export const GAME_DEF = defineGame({ rules, content, seats, start: (seed) => ({ options, rules }), view, forced, opponent, words })`. `view(state, seat)` is that seat's own view, built from card-zones `viewOf` plus the seat's open prompt: no hidden state of the real game. `forced` is prompt-host `autoAnswer`; `opponent(view, prompt)` returns the picks.
2. **The store.** In `src/ui/`: `createGameStore({ ...GAME_DEF, forced: (p) => autoAnswer(p, setting) }, { seat: () => mySeat, saves, undo: 'safe' })`. React reads it with `useSyncExternalStore(store.subscribe, store.get)`; pick stable values (`snap.state`, `snap.view`), never a new object per call.
3. **Answers.** `store.answer(picks, prompt.id)`: a stale id is dropped (false). For `PromptHost` and `useBoardPick`, use the [callback in the prompts recipe](prompts.md) to guard a missing ID and forward the supplied ID. The click, the forced answers after it (`answerWithForced` with the store's seat) and every answer of the opponent's seat after them (`opponent(view(state, prompt.seat), prompt)`) are one undo step; their events go to paced-view `pushSteps` once. At a new game or a load the store sends the first forced and opponent answers itself.
4. **Paced steps.** `snap.steps` is the paced-view queue: fold it with `foldView` for the table, call `store.advance()` at each step's end (`createStepper`), `store.skip()` to skip. `instant: () => setting === 'instant'` queues nothing.
5. **Undo.** `store.undo()`, `store.redo()`, `store.canUndo()` (engine-core `undoStep`: Safe refuses a step that revealed, with the game's `revealWords`; Free allows it). After undo, redo or load the queue is empty.
6. **Saves.** Pass `saves` (`makeSaves`): every accepted answer, undo and redo autosaves `store.saved()`. `SavesScreen history={store.saved()} onLoad={(save) => store.load(save) ?? undefined}`. `load` replays the save and rebuilds the undo steps: an answer of the store's seat that `forced` would not give starts a step.
7. **Sims and replays.** `game-store/sim.ts` (node only): `simGame = simGameOf(GAME_DEF, { summary, maxActions })` (drivers `random`, the supplied `opponent`, and explicit registrations and aliases), `replayEngineOf(GAME_DEF)`. Pass `view: true` in the simulation request and supply `viewValidation.secrets(state, seat)` to validate seat snapshots and the exact views passed to the opponent and bot adapters. Keep `sim.ts` in Node scripts.

Proof: `components/game-store/store.test.ts` (undo of a click with forced and opponent answers, a stale id, safe refusal, autosave, load with steps) and the reference game's `tests/smoke.test.ts` (a whole game, undo, save in the middle of a card effect, no hidden card in any seat's view).

- Declare development-only debug edits at setup or round starts and record them in history. [`cheat-options`](../../components/cheat-options/README.md)
- Build the legal-action table when the UI needs to explain which actions are offered. [`engine-core/legal`](../../components/engine-core/legal.md)
- Preview an action on a copy for a readout that can stop at a choice or hidden information. [`engine-core/preview`](../../components/engine-core/legal.md)
- Probe whether an offered action changes observable state. [`engine-core/do-nothing`](../../components/engine-core/idle.md)
