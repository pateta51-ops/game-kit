# Special clause obligations in the inventory

Use `relationships` on the existing `InventoryInput` when an exceptional card behavior needs explicit ownership and acceptance evidence. The inventory already knows printed clauses, implementation records, routed verbs and ruling IDs. This option connects those authorities to a special obligation and runs its current acceptance cases. It does not assign work, record events or generate mutants.

## Reuse the current authorities

Pass the existing `Catalogue` object as `relationships.catalogue` and the existing `{ id, clauses }` batch assignments as `relationships.batches`. Extra fields on those objects are fine. Do not retype the catalogue, create another clause membership table or keep a second batch list. The gate requires every supplied catalogue clause to have exactly one batch owner, including clauses whose implementation is still scheduled for a later batch.

Keep `lines`, `records`, `routes` and `rulings` on the inventory input. They retain their current formats. Supply `rulingsFor(pattern, clause)` as a projection of the existing AR map or equivalent ruling authority. A globally known ruling is insufficient when it does not apply to this pattern and clause. If the current schema defines compatible receivers, project that relationship through `acceptsReceiver(pattern, receiver)` as well. When that authority is unavailable, the report says so; actual line-to-record ownership and routed receiver checks still run.

| Obligation field | Relationship checked |
| --- | --- |
| `id` | Unique, nonblank special requirement identity. |
| `clause` | Existing catalogue clause. |
| `pattern` | The catalogue pattern containing that clause. A one-off uses its own clause ID as its pattern identity. |
| `receiver` | Existing routed verb used by an existing record assigned to this clause; compatible with the pattern when the schema supplies that authority. |
| `ruling` | Globally known ruling returned by the existing authority for this pattern and clause. |
| `batch` | The unique existing batch that owns the clause. |
| `positiveCase` | Passing executed `resolve` case for this exact clause and name. |
| `negativeCase` | Passing executed `not-offered` or `not-fired` case for this exact clause and name. |
| `negativeInapplicable` | Optional scoped reason replacing `negativeCase` when refusal behavior does not apply. It never counts as verified negative evidence. |

The obligation list contains the exceptional requirements themselves. It is not another copy of the ordinary catalogue. The arbiter reviews its completeness and applicability; the gate cannot infer an omitted special rule from prose. An enabled but empty obligation list fails. Duplicate pattern, clause, batch, record, line, obligation and executable case identities fail, as do unknown clauses in batch assignments and duplicate clause ownership. Several distinct obligations may belong to one clause.

## Run the existing acceptance suite

Keep the current loader, engine adapter, independent expectations and semantic mutation operators. Add the relationship option at the same inventory entrypoint:

```ts
import { runCardSuite, runInventory } from '../kit/card-harness/index.ts'

const input = {
  ...currentInventory,
  relationships: {
    catalogue: currentCatalogue,
    batches: currentBatchAssignments.batches,
    obligations: specialObligations,
    rulingsFor: (pattern, clause) => applicableRulings(currentArMap, pattern, clause),
    acceptsReceiver: (pattern, receiver) => currentSchema.acceptsReceiver(pattern, receiver),
    execute: () => runCardSuite(currentSuite(), { caseKinds: true }),
  },
}
process.exitCode = runInventory(input, reportPath, check, io)
```

The `current...` values and callbacks above are the game's existing sources. `currentSuite()` must load or use the current validated records, construct the real engine and supply independent rule expectations as described in the [runtime guide](runtime-guide.md). The inventory invokes `execute` once on each structurally valid run. Do not return a saved report, fabricate statuses, or read expected amounts from the executable effect being checked. Adapter review is still necessary: generic code cannot authenticate a dishonest callback or decide whether a transcribed ruling is correct.

When this command integrates the existing runtime gate, use its combined exit code in CI instead of scheduling an additional identical suite run. Legacy consumers can keep their separate runtime command without adopting the relationship option.

`caseKinds: true` adds the actual case's `kind` to each executed result from `runCardSuite`. Coverage and exemption rows have no executed kind. Existing callers that omit the option receive the same report shape as before. A case named “negative” whose executed kind is `resolve` cannot satisfy `negativeCase`. Missing, failed or exempt cases cannot satisfy either acceptance requirement. Duplicate `(line, name)` identities and any existing runtime problem fail the relationship gate. Existing `mutations` on the runtime suite still run through `runClauseMutations`; their failures propagate. This option adds no mutation runner or probe recorder.

With the option, `Inventory.relationships` reports `problems`, `verified`, `negativeExemptions` and whether a receiver compatibility authority was supplied. `verified` includes only obligations whose structure and positive/negative cases pass. An inapplicable negative with a passing positive appears separately, with its exact reason and the words **negative not verified**. A blank reason, both a reason and a negative case, or neither one fails. Relationship findings cannot be allowed through `baseline`, `known` or pending entries.

Keep the underlying printed and runtime coverage checks. A special obligation proves only its named behavior and declared relationships. A passing report does not prove every other behavior on the same card or every compound combination.

## Synthetic controls and migration

The [runnable fixture](../../tests/fixtures/card-obligations/index.ts) reuses the existing loaded-pack engine suite. It declares one guarded draw obligation and projects the catalogue, batches, record verbs and applicable rulings into the inventory. Run:

```sh
node tests/fixtures/card-obligations/index.ts
node tests/fixtures/card-obligations/index.ts --bad-negative
```

The first exits 0. The second executes the same real suite but withholds its refusal result to demonstrate a missing-evidence failure and exits 1. The fixture's explicit withholding is a negative control, not an integration recipe.

[`card-obligations.test.ts`](../../tests/card-obligations.test.ts) also checks an obligation assigned outside its owning batch, a nonexistent clause, an incompatible receiver, a requirement with no clause, duplicate batch ownership, missing positive evidence and missing negative evidence. Additional controls cover wrong patterns, unknown or inapplicable rulings, unknown records, ambiguous case IDs, a resolve masquerading as a negative, scoped exemptions, failed execution and legacy behavior. The seven relationship controls started as false greens on the prior inventory.

Adopt the option after wiring those current sources and the real suite. Keep the arbiter's independent review of printed rules, special obligations, applicable rulings, expected outcomes and exemption reasons. Run the positive case and deliberately break each relevant relationship or observation once to show that the consumer's actual command exits nonzero. Preserve the existing command as the source of validation; no new scheduler or parallel coverage table is needed.
