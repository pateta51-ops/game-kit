# Run simulations and sanity bands

Component: [`sim-pool`](../../components/sim-pool/README.md) (needs `engine-core`). Pattern: [players-and-bands.md](../patterns/players-and-bands.md).

1. **Export `simGame`** from a module: `rules`, `content()`, `start(spec, content)`, `driver(name, spec, content)`. Optional `summary` (the game's counters per record), `observation` and `onPrompt` (per-game notes; never module variables). Use `randomDriver(weight?)` for fuzzing. For bounded greedy lookahead and planner policies, see [the shared greedy guide](../../components/sim-pool/greedy.md) and [AI opponent recipe](ai-opponent.md). The game supplies its evaluator and visibility model. A game on `game-store` does not write this by hand: `simGame = simGameOf(GAME_DEF, { drivers: { automa: botDriverOf(GAME_DEF, bot) }, summary, maxActions })` (`game-store/sim.ts`); the bot is the same `Bot` the live store uses ([ai-opponent.md](ai-opponent.md)); under any driver name, alias or `bySeat` child it draws the store's stream `<seed>|opponent|<prompt id>` (K892), and `botDriverOf(def, bot, { view })` takes a view callback in place of `def.view`.
2. **Fuzz and invariants** (run on every PR):
   ```bash
   node scripts/fuzz.ts --games 500 --prefix pr --driver random --workers 4
   ```
   with `process.exitCode = await fuzzMain(process.argv.slice(2), module)`. Findings are `exception`, `violation`, `runaway`, `endless`, `trigger-cap` and `hidden-info`, each with a seed, step and replay line. Replay one: `--seed S --until N`.
3. **Many games, any worker count, same records**: `runGames({ module, specs }, workers)`; long runs `runResumable(request, workers, 'run.jsonl', label)` with `codeVersion([...folders], root)` in the label so a changed engine refuses to resume.
4. **Sweeps**: `sweep({ module, cells: grid({...}), games, driver, metrics, workers, file, label })` returns one CSV row per cell with mean, sd, se.
5. **Sanity bands**: write `SanityBands<S>` (records to `Band[]`: id, text, target, actual, pass), print with `formatBands`, exit 1 on `failed > 0`. A band that fails because the **rule** is unclear goes to the arbiter, not into the band.
6. **Speed**: [`perf`](../../components/perf/README.md) `expectBudgets` over `measure` fails when a percentile of `applyAction` passes its budget. `replayStep` finds the slow step of one game.
7. **Undo purity**: `undoCheck: true` flags an action that drew randomness without a `reveal` event.
8. **Hidden information**: give `SimGame` a `reshuffleHidden` and run with `hidden: true`; a bot whose answer changes when only hidden state changes is a `hidden-info` finding ([ai-opponent.md](ai-opponent.md)).
9. **Watchdog and balance report**: `gameTimeoutMs` in the request stops a game that hangs (record `errorName: 'timeout'`); `formatReport(report(records, { first }))` prints completion, length, wins by seat and by first player.

## Games with their own engine

Export `simGame: PortSimGame` with `content()`, a per-game `port(spec, content)` factory, `answers(state, content, rng)` and `driver(name, spec, content)`. The factory supplies an `EnginePort` with full-game setup and a result accessor that reports the actual completed game. Check a scenario-oriented port's setup and completion rules before using it for simulation.

The game supplies legal `PortAnswer` values, including its own quantities, ordering and repeated-pick rules. `randomPortDriver()` chooses among those supplied answers. The same `runGames`, `fuzzMain` and whole-game reporting commands run the module; state and transition invariant checks belong to the port contract. See the component README for supported options and evidence requirements before requesting kernel-specific checks.

Run long jobs on the self-hosted runner, not local Windows ([AGENTS.md](../../AGENTS.md)).

- Use the optional playtest adapter when a model should choose from the same numbered legal options as a player. [`llm-playtester`](../../components/llm-playtester/README.md)
