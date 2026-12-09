# Add a card-language effect and test it on real cards

Pattern: [docs/patterns/card-language.md](../patterns/card-language.md). The card language is the game's; the kit supplies the test tools.

0. **Starter.** The verb table is `card-language`: one row per `op` with `fields` (checks), `run` (handler) and `text` (the card's words from the same step). Copy `components/card-language/template/verbs.ts` and `verbs.test.ts`; spread `{ verb: verbHandler<G>(VERBS) }` into `handlers`; push `ctx.then(...effectTasks(card.effect, env))`. `components/reference-game` shows it running.
0a. **A game with no cards** (a gamebook: one seat, no card zones) writes its own verb table and skips `cardPack`: `VerbTable`, `verbHandler`, `effectTasks`, `askVerb` with `resume`, `validateEffect`, `describeEffect`, `expectVerbs`, and card-harness `Scenario` with its own `put` (card-language README, "A game with no cards (K890)"). Under plancheck's `cards: none` its reuse map may name `card-language` by those exports (e.g. `` `card-language` (`VerbTable`, `verbHandler`, `effectTasks`; no `cardPack`) ``) and `card-harness` for `Scenario`; `cardCase` anywhere in the plan, a clause catalogue, card scripts, and a `card-language` row naming `cardPack`, `cardTriggers`, `contentGate`, `cardsCheck` or a backticked `inventory` / `mutations` still contradict it (a `card-harness` row is not read by the reuse-map rule).
0b. **Standard verbs first.** `cardPack<G, E>(cfg)` (`card-language/pack.ts`) gives draw, discard, mill, move, putIntoPlay, setAside, recall, gain, refill, shuffle, search, destroy, attach, detach, reveal, lookAt, scout, flip, exhaust, ready, chooseCards, chooseOption, may, chooseNumber, chooseDestination, choosePlayer, choosePayment, orderEffects, gainResource, pay, convert, adjust, seq, if, forEach, eachPlayer, repeat, count, later, payThen and custom on card-zones. Spread `pack.verbs` into the table, call `pack.happen` in timing's `cfg.happen` (every card move is a `would` occurrence), set the printed words with `words` / `word`. Fields and defaults: [pack.md](../../components/card-language/pack.md). Write a game verb only for what the pack lacks. To type game verbs inside pack branches, pass the game's step union as `S` in `cardPack<G, E, S>(cfg)` and use `S | PackStepOf<S>` for effects.
0c. **Triggers on cards.** A reaction is data too: `when: [{ on: <occurrence kind>, if?, then: <steps>, optional?, once?, order? }]` on the card. `cardTriggers({ pool, player, active? })` (`card-language/when.ts`) gives engine-core's `triggersFor`, `invalid` and `resolveTrigger`: spread them into timing's cfg and push `timing.triggers` where the after-window opens. A trigger answers only while its card is active (default zone `play` / `play:<seat>`) and is dropped if the card left before it resolves; `if` is checked when triggers are collected; only "source still active" is rechecked at resolve. Check card data with `validateWhen(VERBS, card.when, { kinds })`.
1. **A new effect is a new row in the verb table**, not a new union kind or handler: `fields`, `run`, `text`, and an example. `expectVerbs(VERBS, examples)` fails when a verb has no handler, text or example; `validateEffect(VERBS, steps)` checks card data and refuses unknown verbs and keys. Card text and ids come from the transcription via `card-patches`; the source is never edited.
2. **In `run`:** mutate the draft only through `own(...)` (copy on write). Ask with `askVerb(ctx, prompt, step, env)` (prompt `kind` and `seat`) and continue in the verb's `resume(ctx, step, env, answer)` (K232; a save in the middle resumes), queue follow-ups with `ctx.then`; randomness through `ctx.rng` only.
3. **If it happens to someone or something** (damage, draw, move), do it through `would(...)` batches so prevention, replacement and triggers apply: [timing.md](timing.md).
4. **Strict grammar** comes with the table (`validateEffect`, and `card-harness` `strictProblems`); nothing to register by hand.
5. **Test on a real card** with `card-harness`:
   ```ts
   const sc = new Scenario(GAME).set((s) => void (s.gold = 3))
   const [id] = sc.put('hand', 'real-card-key')
   sc.run({ kind: 'play', card: id as string })
   expect(sc.s.gold).toBe(4)          // state
   expect(sc.events.map((e) => e.type)).toEqual(['gained'])
   ```
   Title the test with the rule id (`traceability` fails otherwise). `sc.options()` / `sc.answer(...)` for prompts; `sc.cast('kind')` narrows the open prompt.
6. **Coverage.** `runInventory` lists each piece of the language and fails when a piece or printed clause has no test citing it. `describeCheck` proves the generated reading equals the printed text word for word. `roundTripCards` proves every card state survives JSON.
   Set `ownTest: true` in `runInventory` when a full-resolve test can dispatch several clauses. Record `clause:<id>` at dispatch so the inventory can match each clause to its own counted test. [Rule 39b](../../components/card-harness/README.md#rules-for-agents)
   To require asserting passes for catalogue scenarios, clear the log before Vitest, record scenario IDs with `recordScenarioRuns`, then compare the fresh log with `compareScenarioRuns`. [Card-harness rule 39c](../../components/card-harness/README.md#rules-for-agents) and [traceability rule 10](../../components/traceability/README.md#rules-for-agents)
   Set `shape: deepShape` in `cardsCheckMain` to make the cards check compare nested verbs, keys and step order within patterns. For a pattern the AR map splits, give its row `groups` (clause id to subgroup) so shapes are compared within each subgroup instead of skipped.
   List recipe-fixed keys on the pattern’s AR-map row, for example `fixed: ['resource']`, to compare their values on records and nested steps.
   Use `excuses` in `cardsCheckMain` to list the rulings a citation can use for each clause and restriction key. Use `exceptions` for a one-record excuse.
   For the reading judge, wire `cards:render` with `cardsRenderMain` ([README, "Record renderer"](../../components/card-harness/README.md)): `npm run cards:render -- <batch> --printed` prints the printed clauses only (the judge's blind first read), without `--printed` each clause followed by its records in English.
   Paste `--hashes <batch>` output into the reading judge's brief. The judge copies each hash into the fourth verdict cell. Set `requireHash: true` in `cardsCheckMain` to require it when recording.
7. **Zoomed card text** is the full transcription (words, icons, tokens, glossary links), so add the clause to `glossary` coverage when it introduces a term.

Proof: the card's test, `runInventory` clean, `traceability` clean.

Card data: declare the game's record kinds, ids and references once in `content-pack` and `load` the CSV or JSON; it refuses duplicate ids, dangling references, schema failures and unknown verbs (it runs `validateEffect` on your effect fields) before any card reaches the engine.

- Run semantic card-clause mutations to see which intended behaviors the card tests detect. [`card-harness/mutations`](../../components/card-harness/mutations-guide.md)
- Enumerate valid cost payments when the player can substitute resources. [`card-language/payment-plans`](../../components/card-language/payment.md)
