# repo-gate

The repository gate: file sizes, raw scans, secrets, session URLs, tailnet hosts, runner names, card ids and names in rules code, art and repository budgets (the list is at the top of `repo-gate.ts`). Use it as pulled:

## Rules for agents

**What it does:** A gate that fails a game's check when its tracked files break the repository rules (size, raw scans, secrets, session URLs, tailnet hosts, runner names, card ids and names in engine code, budgets).

**You must:**
1. Copy `repo-gate.config.example.json` to `repo-gate.config.json` in the repository root and set every check; a missing config file exits 2 with "config file ... is missing".
2. Run `node kit/repo-gate/repo-gate.ts` from the repository root (the current folder is taken as the root) as one step of the game's check; exit 0 is clean, 1 findings, 2 no git or no config.
3. List registered runner machine names only in the `runnersFile` (default `tools/repogate/runners.json`, `{ "runnerNames": [...] }`); that file is exempt from RUNNER_NAME and from nothing else.
4. Turn a check off only by its documented switch (`""` for `rawScan` and `portFrom`; `false` for `contentName`, `sessionUrl`, `tailnetHost`, `runnerName`); the defaults keep every check on.
5. Set `contentDir` to every folder holding card json (a string, or a list: a subfolder is read only when listed). Keep card-id literals and card names out of the engine folders (`engineFolders`); list legitimate exceptions in `engineAllowed`, and set `engineTests: true` to check engine tests too. CONTENT_ID finds a quoted card id only when `cardIdLiteral` (the regexp of one, as in the example config) is set: once an engine file imports `kit/card-language`, `node kit/kit.mjs check` warns while it is missing or empty, and fails in a game whose `package.json` has `kit.rules` 2 or more (engine test files count only with `engineTests: true`; a config file that does not parse is reported by that check too).
6. With `portFrom` set, run the gate on a `pull_request` event (checkout 2 commits deep) or with `PORT_RULE_BASE` and `PORT_RULE_BODY_FILE`; a PR that changes a `portFrom` file must change a `portTo` file or carry `port: n/a (<reason>)` in its body.
7. Run it where the files are checked out; a blob a partial clone lacks is a SIZE finding unless `skipMissingBlobs: true`.
8. Keep dependency links out of Git. `DEPENDENCY_LINK` identifies a `node_modules` symlink recorded in the Git index, even if its target is absent. Add `node_modules` to `.gitignore` and use `git rm --cached -- node_modules` for a link at the repository root. This leaves the local link in place.
9. K896: when missing card data must fail the gate, set `identitySources.mode` to `required` and list the authoritative JSON sources with their categories and minimum counts (below). A `CONTENT_SOURCE` finding exits 1; an empty inventory cannot pass. Sources must be checked out even with `skipMissingBlobs`. Do not rely on optional `contentDir` discovery as proof of completeness. A game without identity-bearing content may explicitly use `mode: none` with a reason.
10. `engineFolders` still matches by path prefix, as before. `engineAllowed` matches an exact file or a whole folder (and its descendants): `src/engine/contract.ts` exempts that file only, not `contract.tsx`, and `src/engine/contract` no longer exempts `contract.ts`/`.tsx` (breaking: name the file or the folder). Entries are matched as written (no `./` stripping), and an empty entry exempts nothing. No current game config changes result. Exempt declarations narrowly; runtime branches in an allowed file remain outside this scan.

**Common mistakes:**
- Running it from a subfolder: the root is the current folder, so the config is not found.
- Putting a runner name, session URL or tailnet host in docs or CI files: it fails RUNNER_NAME, SESSION_URL or TAILNET_HOST unless the folder is in `skipText`.
- A `workflow_dispatch` run with `portFrom` set and no `PORT_RULE_*` variables fails.

1. Copy `repo-gate.config.example.json` to `repo-gate.config.json` in the repository root and set every check (an empty value turns a check off).
2. `"repo-gate": "node kit/repo-gate/repo-gate.ts"` in `package.json`, inside the game's check. Exit 0 clean, 1 findings, 2 no git or no config.
3. Runner names: copy `runners.example.json` to the `runnersFile` of the config (default `tools/repogate/runners.json`) and list the machine name of each registered runner. That file is exempt from the RUNNER_NAME check, and only from that one.

Options a game sets (the defaults keep every check on):

- `rawScan`: the regexp source of raw scan paths; `""` turns RAW_SCAN off.
- `contentDir`: one folder (`"content"`) or a list (`["content", "content/staging"]`) whose top-level json files feed CONTENT_ID and CONTENT_NAME; a subfolder is read only when it is listed; `contentSkip` names files in every listed folder; a listed folder that does not exist prints `repo-gate: content folder <path> is missing` (a missing string folder is silent).
- `contentName: false` turns CONTENT_NAME off.
- `sessionUrl: false`, `tailnetHost: false`, `runnerName: false` turn SESSION_URL, TAILNET_HOST, RUNNER_NAME off.
- `engineTests: true` checks the engine's `*.test.ts` files for CONTENT_ID and CONTENT_NAME too.
- K181: a file not checked out is sized in one pass whatever the number of blobs: one `rev-list --objects --missing=print` finds the blobs a partial clone lacks (unsized, never fetched, never one call per blob), one `cat-file --batch-check` sizes the rest.
- `skipMissingBlobs: true`: a blob a partial clone does not hold is counted in a notice, not a SIZE finding (the full checkout's gate checks it).
- `maxRepoMB: 0` is no limit; `warnRepoMB` prints a warning above it and still passes.
- `portFrom`, `portTo` (PORT): a pull request that changes a `portFrom` file changes a `portTo` file too, or has a line `port: n/a (<reason>)` in its body. Checked on a `pull_request` event (check out 2 commits deep) or with `PORT_RULE_BASE` (a revision) and `PORT_RULE_BODY_FILE`; a `workflow_dispatch` run without them fails; a local run or a push prints that it was not checked.

Text that is not checked out is read from its blob when the clone holds it; UTF-16 text with a byte-order mark is decoded; SESSION_URL also finds chat URLs.

## Required identity sources

This opt-in configuration replaces `contentDir` and `contentSkip` for identity collection. Use existing compiled content or a canonical pack, rather than copying its identities into another manual list:

```json
{
  "identitySources": {
    "mode": "required",
    "sources": [
      { "path": "content/cards.json", "category": "base", "minIds": 1, "minNames": 1 },
      { "path": "content/extras", "category": "extras", "minIds": 1, "minNames": 1 }
    ],
    "requiredCategories": ["base", "extras"],
    "canonical": "content/compiled-pack.json"
  }
}
```

Every source path is a required repository-relative JSON file or directory and must resolve inside the repository, including through parent links. A directory reads its top-level JSON files in sorted order; list nested folders explicitly. Legacy `contentSkip` cannot erase a required source. Use individual files when a directory contains unrelated JSON. Missing or unreadable paths, non-JSON files, malformed JSON and empty directories are findings. Identities are nonblank string values under `id` and `name` keys at any depth; their original spelling is preserved. The per-source minimums count distinct values (`minIds` defaults to 1, `minNames` to 0); set a nonzero names minimum when names are part of the schema. Both inventories cannot be empty in required mode.

`requiredCategories`, when supplied, must all have a source. `canonical`, when supplied, is an existing JSON pack: every id and name it contains must appear in the source inventory, and the pack itself cannot be empty or missing. The pack may also be the sole source if it is already the complete authoritative inventory. The gate cannot discover an omitted category or prove that an incorrectly declared pack is complete; the consumer owns those declarations. Reading the current pack on every run avoids maintaining a second equivalent identity manifest.

All ids collected in required mode feed the scan: dashed ids as whole words, other ids as quoted literals so ordinary variables do not become card identities. Names are quoted literals. Existing `cardIdLiteral` checks still run. With no `identitySources` field, legacy collection and its missing-directory behavior are unchanged. A game without such content can set `"identitySources": { "mode": "none", "reason": "No card or component identity catalogue." }`; unrelated repository checks still run.

Migration: add the required source declarations to the existing config, run the ordinary gate, and fix each `CONTENT_SOURCE` finding before treating the identity scan as complete. Verify one clean run and negative runs removing a required file/category or an identity from a source while retaining it in the canonical pack. No separate command, mandatory report or external service is added. Collection cost is proportional to the declared JSON bytes, plus the optional canonical pack.

### What the scan establishes

Literal strings, template literals without escapes, constant definitions, quoted object keys, card names and alphanumeric suffixes are detected when their identities are present. Escaped strings, split/computed identifiers and identity-specific numeric constants can evade this lexical scan; code outside `engineFolders` or inside `engineAllowed` is not examined for card identity. Broad exclusions therefore reduce coverage even with complete source collection. This is not whole-program semantic analysis.

For important data-driven behaviors, run the production action against a fixture pack and repeat with a changed card id, changed printed name, changed effect magnitude, the same effect moved to another card, and the original effect removed. Assert outcomes against independently specified expectations. A controlled identity-specific branch should fail those tests. Keep those mutants in tests and preserve the locked kit. This verifies a consumer's chosen behavior boundary; successful repository scanning alone does not establish data-driven gameplay.

Warp's Edge: `engineFolders` and `engineAllowed` with the Rust twins, `contentSkip: ["glossary.json"]`, `skipText: []`, `rawScan: ""`, `contentName: false`, `sessionUrl: false`, `tailnetHost: false`, `runnerName: false`, `engineTests: true`, `portFrom: "src/engine/"`, `portTo: "engine-rs/crates/"`. STCC: `artFolder: ""`, `engineFolders: []`, `skipText: []`, `rawScan: "\\.(tiff?|psd|raw)$"`, `maxRepoMB: 0`, `warnRepoMB: 800`, `skipMissingBlobs: true`.

A file that is not checked out is sized from the objects the clone holds; a blob a partial clone does not hold is never fetched and is a SIZE finding (its size cannot be read): run the gate where the files are checked out or fetched.

The runner is installed with `ci-templates` (from WSL Ubuntu, with a registration token valid one hour); its name then goes in the runners file:

```bash
RUNNER_REPO=<owner>/<repo> RUNNER_LABEL=<label> RUNNER_TOKEN=<token> bash kit/ci-templates/install-wsl.sh
```

A label that is also a runner name needs `.github/` and `ci.config.json` in `skipText`.

## Additional API

- `dependencyLink` marks a tracked file record as a node_modules symlink from the Git index for the DEPENDENCY_LINK check.
- `--config` selects an alternate repository gate configuration file.
- `readIdentitySources` returns collected ids, names and `CONTENT_SOURCE` findings for an explicit selection. `IdentitySources` and `IdentitySource` describe that selection; `IdentityInventory` is its result. The runner combines these findings with the existing repository checks.

## Use it in 10 lines

```sh
# package.json: "repo-gate": "node kit/repo-gate/repo-gate.ts", inside the game's check
npm run repo-gate   # exit 0 clean, 1 findings, 2 no git or no config
```
