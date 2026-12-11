Use these checkout commands to regenerate kit documentation and inspect check evidence.

## Rules for agents

1. (K281) Edit row files in `docs/plan/` and run `node scripts/plan.mjs` to regenerate the plan and candidate register. The old `plan-split.mjs` records the one-off migration to row files.
2. (K524, K685) Edit the component README and catalogue or mechanics data, then run `node scripts/catalog.mjs` to regenerate the catalogue, dependency graph, mechanics recipe and README hook blocks. Leave generated hook blocks to the generator.
3. (K673) Use `node kit.mjs search --check` to prove first-result searches. Use `node scripts/mechanics-check.mjs` to check mechanics coverage, references and its fixed search queries.
4. Use `node scripts/check-components.mjs` for component boundaries and manifests. Use `node scripts/readme-examples.mjs` to type-check README TypeScript examples and check installed file references in shell examples. `npm run personal` checks tracked content before publication.
5. Use `node kit.mjs state` for open work and pins. Start worker commands through `kit.mjs worktree`, `finish` and `teardown` as appropriate for your checkout. The workflow recipe explains the kit and game proof requirements. [Agent workflow](../docs/recipes/agent-workflow.md)
6. (K848) The Must use check in `finish` reads the game’s committed build plan from the merge base with main. It supports plans larger than 1 MB.
7. Use the coverage reporter, baseline selector and comparator on retained evidence from the checked Git trees. Use `node scripts/platform-cases.mjs <windows|pdf> <new-report.json>` to record the named platform's executed test cases. [Coverage evidence](../docs/recipes/agent-workflow.md#coverage-evidence) · [Platform case evidence](../docs/recipes/agent-workflow.md#platform-case-evidence)
8. (K914) Run `node scripts/librarian-load.mjs` at the start of a kit librarian session: it prints the files to read in full, the kit tag and the part count, and exits 1 when the catalogue's count differs from the components folder. Under `kit.rules >= 3`, `finish` counts a plan-ordered Must use export only when a file the branch changed imports it, and holds each `Adoption:` row of the batch's block to its unchanged `verifyAdoption` test. `finish --orders-only` runs the checks that come before the run and prints `orders passed <sha>`, never `PASS <sha>`. [Agent workflow](../docs/recipes/agent-workflow.md)

## Use it in 10 lines

```sh
node scripts/plan.mjs
node scripts/catalog.mjs
node kit.mjs search --check
node scripts/mechanics-check.mjs
node scripts/readme-examples.mjs
node scripts/librarian-load.mjs
```
