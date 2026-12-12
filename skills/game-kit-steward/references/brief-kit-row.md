# Brief for a kit row

Fill the blanks, delete the lines in square brackets that do not apply, and send nothing else. The worker's definition already holds the rules for a kit batch (its repository check, the proof, the report); do not repeat them.

---

This is a kit batch: row K<n>, branch `k<n>-<name>`, in the game-kit repository. Read `AGENTS.md`, section "Change the kit", then `components/<component>/README.md`.

- **Component:** `<component>`. No other PR is open on it. Touch nothing outside it except the row file, this component's entry in `docs/catalog-notes.json` and the generated docs.
- **What a game passes in and calls:** <in game-free words: the new option or function, its default, and what stays exactly as it is for games that do not use it>.
- **Port from:** <full path of each source file, with its repository's commit id>. [Or: nothing to port.]
- **Done when:** <the test that proves it, on a fake game, and the case it must fail on without the change>; the README's "Use it in 10 lines" still compiles; the row file says `state: done`; the PR is marked ready with every check green on its head commit.
- **Guide:** add or correct the line in `docs/recipes/<guide>.md` that leads an agent to this part (and in `AGENTS.md` if a rule or command changes).
- **Findable:** after the change, each of these prints this part on its first line: `node kit.mjs search <words>`, `<words>`, `<words>`. Add the words to this part's `tags` in `docs/catalog-notes.json` and its line in `docs/mechanics.json` (the mechanics map), then run `node scripts/catalog.mjs`.
- **A new or renamed export:** run `node scripts/catalog.mjs` and commit `docs/CATALOG.md`, or `components:check` fails on a stale catalogue.
- [Older versions to compare, tests first: <full path of each older game's file, with its commit id>. Restate their test cases on the fake game before you write the part; say in the PR which cases you left out and why.]
- [An interface row (it adds or changes what a rules part exports): **a comparison test that stays**: <the brute-force or independent model to compare with on random inputs: every order, every subset, exhaustive play of small cases, or values recorded from main's code for "nothing else changed">; every README recipe you add or change is executed by a test.]
- [A "never" or "only" rule you add to the README's "Rules for agents", when a pattern can catch it: its `bypass` entry in `component.json` (as `motion-frame` has), and a test that a bypassing line fails `kit check`.]
- **Where you leave this brief or the report it names:** say so in the PR body under "Departures", with the reason. None: write "Departures: none".
- **Out of scope:** <what a worker might be tempted to add>. If the work grows to about twice this brief: commit, push, report where you are, stop.
- **Model and size:** `<{{FAST_TIER}} | {{STRONG_TIER}}>`, `<S | M>`.
- [A bug: the failing test comes first, in its own commit.]
- [A part you can see: a demo page, and a contact sheet from WSL Playwright through `heavy run`; name the pictures in the PR body.]
- [The row file is not on main yet: add `docs/plan/K<n>.md` with this text: <the row's text>.]

Proof and report: as your agent definition says. GitHub's check on the PR is the proof; there is no `finish` for a kit batch. Report once, at the end.
