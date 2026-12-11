# ci-templates

Pull this component and use it where it is: a game never edits or copies its `kit/` files. Nothing here names a repository, runner or login.

## Rules for agents

**What it does:** Workflow templates and scripts for a game's CI, rendered from one `ci.config.json`. Workflows are generated, never hand-edited.

**You must:**
1. Write `ci.config.json` at the repo root with `repo` (`<owner>/<repo>`) and `runnerLabel`; every other change to CI goes into this file, never into `.github/workflows/`.
2. Run `node kit/ci-templates/render.mjs` after every edit of the config and after every pull of this component, and commit the result. Put `node kit/ci-templates/render.mjs --check` in the game's check chain: it fails on a hand-edited or stale workflow.
3. A key with no place in the template stops the render; fix the key, do not work around it.
4. While GitHub-hosted minutes are blocked for private repos, every private game must set `"docsRunsOn": "self"`: the `changes` and `docs` jobs then run on `[self-hosted, <runnerLabel>]` instead of `ubuntu-latest` and pass the heavy queue without a slot (jobs named in `HEAVY_LIGHT_JOBS`, default `changes docs`). Without it the hosted job fails in seconds and every non-draft PR goes red. `"docsSkip": false` removes the jobs altogether.
5. Run the scripts from `kit/ci-templates/` (`full-gate.mjs`, `local-ci.sh`, `watch-run.sh` or `.mjs`); the full gate reads the slug and `e2eScripts` from `ci.config.json`.
6. The full gate's browser install uses the installed `playwright-core` CLI when the game depends on Playwright core alone. In `playwright.config.ts` spread `gateCaps()` from `kit/ci-templates/playwright-caps` and add its reporter; set `E2E_TEST_TIMEOUT_MS` near the suite's worst case, and `gate.timeoutMinutes` if 30 min is too short.
7. Install the runner from WSL with `RUNNER_REPO`, `RUNNER_LABEL` (the config's `runnerLabel`) and a fresh `RUNNER_TOKEN` (valid one hour) through `install-wsl.sh`; it exits 2 on a missing or malformed token.
8. Never add `pull_request_target` or repository secrets; the full gate refuses a PR whose head is outside the repository.
9. Watch a long run with one background `watch-run` command, not a foreground wait.
10. For a release gate, dispatch `full-gate.yml` on main with only `ref`. Download `full-gate-receipt-<sha7>` from the run’s **Artifacts** after the lanes finish. A `gate.before` step that reads `PR` or `SHA` needs `"if": "inputs.pr != '' && inputs.ref == ''"` (as `examples/stcc.json`), or a release run fails on it; a replaced `prepare` runs only for a PR, and a release run uses the kit's `full-gate.mjs prepare`, so the game keeps `.github/scripts/full-gate.mjs`. Re-render the workflows after pulling: every step gets an `id` for the receipt.
11. (K909) All three workflow extensions are opt-in in `ci.config.json`: `"statePathsIgnore": true` adds `docs/SESSION_HANDOFF.md`, `docs/PROGRESS.md`, and `docs/ipc/**` to `ci.yml`'s `push.paths-ignore` (deduplicated with `pathsIgnore`); `"gate": { "autoOnReady": true }` adds `pull_request` (`ready_for_review`, `synchronize`) to `full-gate.yml` with a `changes` job (`autoSkipDocs`, default `true`, honoring `docsRunsOn` and `docsPaths`, guarded by `github.repository_owner == '{{OWNER_LOGIN}}'` and `!github.event.pull_request.draft`, while `workflow_dispatch` runs unconditionally and `full-gate.mjs prepare` reads `GITHUB_EVENT_PATH` and still refuses external heads); `"gate": { "simScript": "<script>", "previewScript": "<script>" }` adds receipt-tracked `sim_smoke` and `preview_e2e` lanes right after `check` and `e2e`.

**Common mistakes:**
- Editing a workflow by hand: the next render overwrites it and `--check` fails.
- A wrong `ownerLogin`: another login's jobs are skipped silently.
- Copying `kit/ci-templates` files into the game instead of using them in place.
- A multi-line `if` on the `check` job: it must be one line.


1. Write `ci.config.json` in the repository root: `{ "repo": "<owner>/<repo>", "runnerLabel": "<label>" }`. Optional: `"ownerLogin"` (default the repository's owner), `"workflows"` (default `["ci.yml", "full-gate.yml"]`; add `"nightly-fuzz.yml"` when the game has `npm run fuzz:nightly`), `"e2eScripts"` (the npm scripts the full gate and `local-ci.sh` run, default `["test:e2e"]`), `"pathsIgnore"` (paths whose pushes to main run no CI, for example `["bugs/**"]`), `"statePathsIgnore"` (`true` merges `docs/SESSION_HANDOFF.md`, `docs/PROGRESS.md`, and `docs/ipc/**` into `ci.yml`'s `push.paths-ignore`, deduplicated with `pathsIgnore`), `"runDrafts": true` (CI on draft pull requests too), `"push": false` (no CI on a push to main), `"prTypes"` (the pull_request types, instead of the template's). A gate of several steps: `"ci": { "steps": [...] }` puts those steps where `ci.yml` has `npm run check`, and `"gate": { "steps": [...] }` does the same in `full-gate.yml`; both also take `"name"` (the job's), `"timeoutMinutes"`, `"node"` (more `with` keys for setup-node, for example `{ "cache": "npm" }`), `"install"` (the step instead of `npm ci --no-audit --no-fund`) and, `ci` only, `"checkout"` (the checkout's `with`). More jobs in `ci.yml` (same runner and guard, a checkout first): `"jobs": { "python": { "name": "...", "timeoutMinutes": 15, "steps": [...] } }`. A step is a command (`"npm run lint"`) or the step's keys in the order to write them (`{ "name": "...", "uses": "actions/setup-python@v7", "with": { "python-version": "3.13" } }`, `run`, `env`, `if`, `working-directory`); a `run` of several lines is written as a block. In the full gate, commands run in `full-gate/`, and a path in `with` or `working-directory` starts with `full-gate/`.

Queue wait (K434): on a self-hosted job the heavy-queue `runner-job-started` hook waits for a slot before the first step, and that wait counts against `timeout-minutes`. So the rendered job gets `timeoutMinutes + queueWaitMinutes` (`queueWaitMinutes` in `ci.config.json`, default 60, `false` for none) and each of its `run` steps without a `timeout-minutes` of its own gets `timeoutMinutes` (the job's value before the addition). Jobs whose `runs-on` has no `self-hosted` (hosted runners) are written as before.

More optional keys (K190); without them the workflows are as before. In `ci` and `gate` (the job): `"id"` (the job's id), `"if"` (the job's condition, or `false` for none), `"runsOn"` (the `runs-on` value, for example an expression over a dispatch input), `"name": false` (no job name), `"nodeVersion"` (`node-version: 22` instead of `.nvmrc`; a conditional npm cache is `"node": { "cache": "${{ ... }}" }`, or no `cache` for none), `"before"`, `"after"` and `"replace"` (steps put before, after or instead of one of the template's steps, named `checkout`, `prepare` (gate), `node`, `install`, `check`, `browsers` (gate), `e2e` (gate); `replace` takes `false` to drop it; a step may have `timeout-minutes`, `env`, `if`, `id`; this is the generic place for a media guard, a merge, a venv), `"python": { "version", "requirements", "cachePath", "venv" }` (setup-python before the Node step, then `pip install -r`, or a venv in `$RUNNER_TEMP` whose python is `PYTHON` for the later steps), `"rust": { "toolchain", "components", "commands", "workingDirectory" }` (toolchain step and one step per command, after the check), `"failureArtifact": { "name", "path" (text or list), "retentionDays", "stepName", "uses" }` (last step, on failure), `"e2ePort"` (gate: a number puts `E2E_PORT` on the e2e step, `"free"` picks a free port in it; without it the template's step already does), `"flat": true` (gate: no `full-gate/` folder, `defaults` or checkout `path`). `ci` only: `"dispatch": true` (a `workflow_dispatch` trigger), `"inputs"` (its inputs; this alone also adds it), `"branchesIgnore"` (the pull_request's `branches-ignore`), `"draftConcurrency": true` (the concurrency group also names draft or ready). `gate` only: `"inputs"` (more dispatch inputs after `pr`, `sha` and `ref`, for example `runner` and `bands`; lists are written as block lists), `"autoOnReady": true` (also triggers `full-gate.yml` on `pull_request` `ready_for_review` and `synchronize` for non-draft PRs, honoring `docsRunsOn` and `docsPaths` via a `changes` job while `workflow_dispatch` runs unconditionally; `full-gate.mjs prepare` reads `GITHUB_EVENT_PATH` when `PR`/`SHA`/`REF` are empty and still refuses external PR heads), `"autoSkipDocs": false` (omit the `changes` docs-skip job when `autoOnReady` is enabled; default `true`), `"simScript"` (npm script name such as `"sim:smoke"` rendered right after `check` as `id: sim_smoke` and tracked in `LANES`), `"previewScript"` (npm script name such as `"test:e2e:preview"` rendered right after `e2e` as `id: preview_e2e` via `full-gate.mjs e2e` and tracked in `LANES`). `runDrafts` also changes the header comment. A key with no place in the template stops the render. `local-ci.sh` runs only `steps`, not these extras.

Docs-only changes (K453, on by default in `ci.yml`): a hosted `changes` job (`ubuntu-latest`, short) runs `docs-only.mjs` on the diff (push: `before..sha`; pull request: base..merge commit); when every changed file matches `docsPaths` (top level in `ci.config.json`, default `["docs/**", "**/*.md", "*.md"]`) the self-hosted `check` job is skipped (it needs `changes`, so it never takes a heavy slot; a skipped job counts as passed for a required check, so a docs PR merges). Any doubt (new branch, git error, empty diff) runs `check`. `"docsSteps": ["npm run plancheck"]` adds a hosted `docs` job with those steps, run on a docs-only change instead (a docs lane that reads the changed files, for example plancheck or traceability). `"docsSkip": false` renders `ci.yml` as before. `"docsRunsOn"` places `changes` and `docs`: `"hosted"` (default, `ubuntu-latest`), `"self"` (`[self-hosted, <runnerLabel>]`, for an account without hosted minutes; `changes` then gets no queue-wait timeout, and the heavy-queue runner hook passes jobs named in `HEAVY_LIGHT_JOBS`, default `changes docs`, through without a slot; the hook logs `[heavy] job <GITHUB_JOB>`, and an unset GITHUB_JOB falls back to taking a slot) or any other runs-on value as given. The `check` job's `if` must be one line.

**Full gate dispatch API** — Supply either `pr` and its 40-hex head `sha`, or `ref` alone. For example, `gh workflow run full-gate.yml --ref main -f ref=v1.2.0` tests that tag. A release ref can also be a full commit SHA. The workflow passes `PR` and `SHA` or `REF` to `full-gate.mjs prepare`. For a release, it fetches tags and main’s history, checks ancestry, and checks out the resolved commit detached. The summary records `Tested <sha> = release ref <ref>`.

The same configured lanes run for a release. After a successful preparation, the workflow uploads `full-gate-receipt.json` even when a lane fails. It records the requested ref, full SHA, each lane’s step ID and outcome, start and finish times, and the run URL. Receipt generation runs from the workflow so it also works for tags that predate receipts. Give custom lanes an `id` to set their receipt name. A custom `replace.prepare` handles PRs. Guard PR-specific hooks such as a PR lookup before checkout with `if: inputs.pr != '' && inputs.ref == ''`.

Browser test caps (K453): the full gate's job `timeout-minutes` is 30 (set `gate.timeoutMinutes` for more). `full-gate.mjs e2e` gives all e2e scripts together `E2E_CAP_MS` (default 600000, 10 min), passes the rest of it as `E2E_GLOBAL_TIMEOUT_MS` and a file name `E2E_RUNNING_FILE`, kills a hung run's whole process tree `E2E_KILL_GRACE_MS` (30 s) later and prints `e2e <script> capped after N s; running: <tests>`. In `playwright.config.ts`: `import { gateCaps } from './kit/ci-templates/playwright-caps'` and `export default defineConfig({ ...gateCaps(), reporter: [['list'], ['./kit/ci-templates/playwright-caps.ts']] })`: `timeout` per test (`E2E_TEST_TIMEOUT_MS`, default 90 s: set it near the suite's measured worst case) and `globalTimeout` (`E2E_GLOBAL_TIMEOUT_MS`, default 10 min); the reporter prints the tests running when the cap hits, or one that timed out.

`install-wsl.sh` also creates a Windows scheduled task `WSL keepalive <distro>` (at logon, no console window: `conhost.exe --headless wsl.exe -d <distro> -- sleep infinity`), starts it unless a `sleep infinity` already runs (a re-run keeps one task and one sleep), and `--check` reports it; `--keepalive` does only that, `--remove-keepalive` deletes it (or `schtasks /Delete /F /TN "WSL keepalive <distro>"` on Windows, then `pkill -f 'sleep infinity'`), so WSL does not shut down when idle and take the runner with it (needs Windows interop; `KEEPALIVE=0` skips it).

The PR gate title is `Full gate PR #<pr> <sha>` (K321), so a landing script can find the tested head even though a dispatched run’s `headSha` is main’s tip. Each config in `examples/` has matching workflow fixtures for its jobs, triggers and steps. The full-gate fixtures include release dispatch and receipts. Separate verification workflows are maintained by the consuming repository.
2. `node kit/ci-templates/render.mjs` writes `.github/workflows/` from the templates and that file (GitHub reads workflows only there); commit them. Put `node kit/ci-templates/render.mjs --check` in the game's check: it fails when a workflow was edited by hand or is older than the templates, and prints a warning per differing line naming the field (for example `timeout-minutes` hand-set to 30 while `ci.config.json` says 10). Workflows are generated: every change goes into `ci.config.json`, or the next render overwrites it. Run the first again after each pull of this component.
3. Run the scripts from `kit/ci-templates/`: the written full gate calls `kit/ci-templates/full-gate.mjs`, which reads the slug and `e2eScripts` from `ci.config.json`; `bash kit/ci-templates/local-ci.sh <pr | branch> <sha>` and `bash kit/ci-templates/watch-run.sh <run-id>` take the slug from `REPO_SLUG`, else from the checkout's `origin`; `local-ci.sh` uses the `gate-slot.sh` beside it. The vitest reporter is `./kit/ci-templates/skip-reporter.ts` (vitest 2 and later).
4. Install the runner, from WSL Ubuntu, with a registration token (valid one hour):

```bash
RUNNER_REPO=<owner>/<repo> RUNNER_LABEL=<label> RUNNER_TOKEN=<token> bash kit/ci-templates/install-wsl.sh
```

`RUNNER_LABEL` is the `runnerLabel` of `ci.config.json`. When `repo-gate` is pulled too, the runner's machine name goes in its runners file, and a label that is also a runner name needs `.github/` and `ci.config.json` in the gate's `skipText`.

For current games, set `ci.config.json` and use `render.mjs` and `render.mjs --check` as described above. The paths and placeholder substitutions below document the legacy copy workflow.

| Placeholder | Meaning | Where it goes |
|---|---|---|
| `{{REPO_SLUG}}` | `owner/repo` of the game's GitHub repository | `full-gate.mjs` (refuses to run in any other repository), `local-ci.sh` (names the `/tmp/<repo>-ci` output folder), `watch-run.sh` |
| `{{RUNNER_LABEL}}` | the label of the self-hosted runner | `ci.yml`, `full-gate.yml`, `nightly-fuzz.yml` (`runs-on: [self-hosted, ...]`) |
| `{{OWNER_LOGIN}}` | the GitHub login allowed to start these jobs | `ci.yml`, `nightly-fuzz.yml` (`github.repository_owner`), `full-gate.yml` (`github.actor`) |

Copy to: `ci.yml`, `full-gate.yml` and `nightly-fuzz.yml` to `.github/workflows/`, `full-gate.mjs` to `.github/scripts/`, `local-ci.sh`, `gate-slot.sh`, `watch-run.sh` and `gate-numbers.py` to `tools/architect/`, `skip-reporter.ts` to `tools/`, `install-wsl.sh` anywhere (it takes the slug and label as `RUNNER_REPO=<owner>/<repo> RUNNER_LABEL=<label>` environment variables, not placeholders).

`install-wsl.sh` needs a registration token (valid one hour). With `gh` only on Windows, fetch it in PowerShell so that it stops when `gh` fails (for example HTTP 500); the script itself exits 2 before downloading anything when the token it is given is missing or malformed:

```powershell
$t = gh api -X POST repos/<owner>/<repo>/actions/runners/registration-token -q .token; if ($LASTEXITCODE -ne 0 -or -not $t) { "no token: run again" } else { wsl -d Ubuntu -e env RUNNER_REPO=<owner>/<repo> RUNNER_LABEL=<label> RUNNER_TOKEN=$t bash <path>/install-wsl.sh }
```

Other settings are environment variables: `E2E_SCRIPTS` (comma list of npm scripts the full gate runs, default `test:e2e`), `GATE_DIR` and `GATE_SLOTS` (gate slots), `LOCAL_CI_DIR`, `PW_CHROMIUM_PATH`, `RUNNER_WANT_PYMUPDF=1`.

The workflows never use `pull_request_target`, and the full gate refuses a pull request whose head is outside the repository: keep both.

A workflow whose `{{OWNER_LOGIN}}` is left unfilled skips its jobs silently (the guard never matches): fill it in before the first run.

- `bash tools/architect/watch-run.sh <run-id>`, as one background command: waits for the run, prints its conclusion, jobs and failed steps. Token: `GH_TOKEN`, `GITHUB_TOKEN` or `gh auth token`. `WATCH_TIMEOUT` (seconds, default 3600), `WATCH_INTERVAL` (30). Exit 0 success, 1 failed, 2 not found, 3 timed out, 4 API error (its message is printed); a network failure is retried quietly. Needs `curl` and `python3`.
- `node tools/architect/watch-run.mjs <run-id>` (K238): the same in plain Node, with no bash, curl or python3 (copy it beside `watch-run.sh`; it carries the `{{REPO_SLUG}}` placeholder too). Same variables and exit codes.
- `python3 tools/architect/gate-numbers.py <log> [regex ...]`: the count lines of a saved job log or a `local-ci.sh` log, for the merge message; the defaults are what vitest, tsc, eslint, Playwright and the kit's tools print; extra regexes add the game's own lines, for example `'traceability \(' 'content:gate:' 'games \d+, exceptions'`.
- `nightly-fuzz.yml` runs `npm run fuzz:nightly` (the game writes it) on main, in its own concurrency group and its own `nightly/` checkout, so it never replaces or collides with a queued gate; set the cron to an idle hour.
- `skip-reporter.ts`: `reporters: ['default', ['./tools/skip-reporter.ts', { inputs: [['<git-ignored path>', '<command that makes it>']] }]]` in the vitest config lists every skipped test by file at the end of a run and in the GitHub job summary.

## What a game must set

| Name | Where | What it is for |
|---|---|---|
| `repo` (`<owner>/<repo>`) | `ci.config.json`, required | slug the gate refuses to run outside of, the `local-ci.sh` output folder, `watch-run` |
| `runnerLabel` | `ci.config.json`, required | the `runs-on: [self-hosted, <label>]` of every workflow, and `RUNNER_LABEL` of `install-wsl.sh` |
| `ownerLogin` | `ci.config.json`, optional (default the repo's owner) | the login whose pushes and pull requests may start jobs; another login's jobs are skipped silently |
| `e2eScripts`, `workflows`, `pathsIgnore`, `statePathsIgnore`, `runDrafts`, `push`, `prTypes` | `ci.config.json`, optional | which npm scripts the full gate runs, which workflows are written, state-doc push skips, and when CI runs |
| `gate.autoOnReady`, `gate.autoSkipDocs`, `gate.simScript`, `gate.previewScript` | `ci.config.json` (`gate`), optional | opt-in auto full gate on ready non-docs PRs, simulation smoke step (`sim_smoke`), and built-app preview e2e step (`preview_e2e`) |
| `GH_TOKEN` | the full gate sets it from `github.token`; nothing to create | the gate reads the pull request through the API; `watch-run` takes `GH_TOKEN`, `GITHUB_TOKEN` or `gh auth token` |
| `RUNNER_REPO`, `RUNNER_LABEL`, `RUNNER_TOKEN` | environment of `install-wsl.sh` | registers the self-hosted runner; the token is valid one hour; `RUNNER_DIR`, `RUNNER_NAME` optional |
| `REPO_SLUG` | environment of `local-ci.sh`, `watch-run` | only when the checkout's `origin` is not the repository |
| `E2E_SCRIPTS`, `E2E_PORT`, `PW_CHROMIUM_PATH`, `PW_SKIP_WEBKIT`, `GATE_DIR`, `GATE_SLOTS`, `LOCAL_CI_DIR` | environment, optional | the e2e scripts, the free port the gate picks, a Chromium for Playwright, gate slots and output |

The game sets no repository secrets or variables: the workflows use only the built-in `github.token`, and never `pull_request_target`.

## Use it in 10 lines

```sh
node kit/ci-templates/render.mjs          # writes .github/workflows/ from ci.config.json
node kit/ci-templates/render.mjs --check  # in the game's check: fails when the workflows are stale
```

Worker cap (K454): a `heavy run` job gets `HEAVY_WORKERS` (cores divided by slots, at least 1; runner jobs get it too through the hook), so slots times workers stays within the core count. The vitest config template sets `maxWorkers: Number(process.env.HEAVY_WORKERS) || undefined`; `gateCaps()` from `playwright-caps.ts` adds `workers` from it for a game's Playwright config (unset: Playwright's own default).
