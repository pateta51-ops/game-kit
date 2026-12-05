# state-machines

Explicit state machines as plain tables. `index.ts` loads in node and needs no package; `ui.ts` holds the React hook and needs `react`.

## Rules for agents

**What it does:** Explicit state machines as plain tables with a React hook, transition-graph invariants for engines, a generated map of every machine, and a flow queue.

**You must:**
1. Import tables and helpers from `index` (needs no package) and the hook from `ui` (needs `react`).
2. Write the type parameters out: `defineMachine<State, Event>({ id, initial, states, describe })`; `describe.source` is the repository path of the file holding the table and that file must contain `id: '<id>'`.
3. Give every machine a unique `id`; a duplicate id, an initial state not in the table or a target that is not a state throws at definition.
4. Move state only with `transition`, `useMachine().send` or `step`; an illegal event throws in dev and test and only logs (state unchanged) in production, so test with `expectIllegal`.
5. Keep the registry map current: run `node kit/state-machines/machines-doc.ts --write` and `--check` from the repository root with a `machines.config.json` (`modules`, optional `doc`, `srcDir`, `localState`) naming every module that defines machines; `--check` exits 1 when the map is stale or a file under `src/` defines a machine no listed module loads, 2 on bad usage.
6. For an engine whose rules move the state itself, keep its graph as machine tables and check every test and fuzz step with `stepViolations` / `recordingViolations`; a rules change that adds a move fails until the table has it.
7. With `FlowQueue`, run requests through `flush(now, same, run)`; it throws past `max` runs (default 100) naming the call site.

**Common mistakes:**
- Two machines with one id (for example a table defined in two modules): `[machine] duplicate machine id`.
- Reading a hook's `data` after returning to the initial state: it is null by design.
- Putting rule checks (a stack under a question) in the tables: they stay in the game.

## Tables (`machine.ts`)

`defineMachine<State, Event>({ id, initial, states: { [state]: { on: { [event]: target } } }, describe })` registers a table. `transition(m, state, event)` returns the target; an illegal event throws in dev and test, and in production logs and stays. `transitionTo`, `expectEdge`, `can`, `allowedFrom`, `edgesOf`, `hasEdge`, `isState`, `defineTable`, `declareLocalState`, `setMachinesDoc`. The map of every machine is written by `machines-doc.ts`; `test-utils.ts` has `expectIllegal`.

- `MachineConfig<S extends string, E extends string>` has `{ readonly id: string; readonly initial: S; readonly states: Readonly<Record<S, StateDef<S, E>>>; readonly describe: MachineInfo }` for a table passed to `defineMachine`. Each `StateDef<S extends string, E extends string>` has `{ readonly on: Readonly<Partial<Record<E, S>>> }` for the events accepted by one state and their targets.
- `MachineInfo` has `{ readonly purpose: string; readonly source: string; readonly stateLivesIn?: string; readonly rules?: readonly string[]; readonly notes?: readonly string[] }` for `describe`, with `stateLivesIn` naming the runtime field, store or variable that holds the state.
- `AnyMachine = Machine<string, string>` is the machine type returned by `listMachines` and by `getMachine` when the ID exists. `TableRef` has `{ readonly id: string; readonly source: string; readonly line: number | null }` for each entry returned by `listTables()`, with `line` null if the stack trace cannot locate the declaration.
- `LocalState` has `{ readonly id: string; readonly source: string; readonly why: string }` for a `declareLocalState` entry when a value stays standalone, such as a lone boolean, with `why` explaining that choice. `listLocalState(): LocalState[]` reads those declarations in ID order for the map.
- `docAnchor(id: string): string` formats the anchor for a machine's heading in the generated map. `illegalMessage(m: AnyMachine, state: string, event: string): string` formats the rejected event, allowed moves and table location for transition diagnostics.

## Hook (`ui.ts`)

`useMachine<State, Event, Data>(m)` returns `{ state, data, send(event, data?) }`. The value sent with an event travels with the state (the open row's item, the enlarged picture); an event sent without one keeps the last and `null` clears it; an illegal event throws from `send` (dev) or logs once and changes nothing (production); the value becomes null whenever the machine is back in its initial state, so state and value cannot disagree. `send` is stable. `step(m, { state, data }, event, data?)` is the pure updater.

`Machined<S extends string, E extends string, D>` has `{ readonly state: S; readonly data: D | null; readonly send: (event: E, data?: D | null) => void }` for passing the `useMachine` result to a consumer.

## Transition-graph invariants (`graph.ts`)

For an engine whose rules code moves the state itself: keep its graph (stages, which question may follow which) as machine tables that drive nothing, and check every step of every test and fuzz game against them. A rules change that adds a move fails until the table has it.

- A `Track<Position>` is `{ machine, of(position) }`: the machine's state in a recorded position, or null when the position is not on that machine (that step is skipped). Options: `stay` (staying needs no edge; otherwise it needs one), `transient` (states a step may pass through unseen), `between(prev, next)` (states seen inside the step, such as the stage stamped on each event), `start` (the state before the first position).
- `stepViolations(tracks, prev, next)`: for a per-action invariant hook (with `prev` undefined, only that the state exists).
- `recordingViolations(tracks, positions)`: for a whole recorded game.

Both return `{ machine, index, from, to, message }[]`, empty when legal; a state the table lacks is one violation, at the step that arrives at it (the step that leaves it has no edge to judge); the message gives the legal moves and the table's file and line. Checks that tie a state to other data (a stack under a question, a flag set only in one stage) are rules and stay in the game.

- `GraphViolation` has `{ readonly machine: string; readonly index: number; readonly from: string | null; readonly to: string; readonly message: string }` for reporting one graph check failure at the arrival position (`stepViolations` uses the supplied `index`, default `0`, and `recordingViolations` uses the position in the recording).

## FlowQueue (K109, idea from boardgame.io events.ts)

End-turn / set-phase requests stamped with the turn or phase and the call site. `flush(now, same, run)` runs the current ones, returns the stale ones it dropped, and throws past `max` runs (default 100) naming the call site.

`FlowRequest<C>` has `{ readonly name: string; readonly at: C; readonly site: string }` and is the item `flush` passes to `run` for a current request or returns for a stale one.

## Additional API

- `Machine` contains the machine definition, state and event names and source information.
- `IllegalTransitionError` reports the machine, current state, rejected event and allowed events.
- `setMachineMode` forces throw or log mode for tests, with auto mode using the build environment.
- `MachineMode = 'auto' | 'throw' | 'log'` selects illegal-transition handling for `setMachineMode` (initial mode `auto`).
- `--config` selects the JSON configuration for machines-doc.ts.

## Use it in 10 lines

```ts
import { can, defineMachine, transition } from '../kit/state-machines/index'

const dialog = defineMachine({
  id: 'dialog',
  initial: 'closed',
  states: { closed: { on: { open: 'open' } }, open: { on: { close: 'closed' } } },
  describe: { purpose: 'The settings dialog', source: 'src/ui/dialog.ts' },
})
console.log(can(dialog, 'closed', 'open'), transition(dialog, 'closed', 'open')) // true 'open'
```
