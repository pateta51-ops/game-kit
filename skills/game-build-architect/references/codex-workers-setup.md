# Optional OpenAI Codex Workers (WSL Setup)

Use this reference only when routing a batch (such as UI wireframes or themed mocks) to the owner's optional local Codex CLI worker in WSL Ubuntu. Native strong-tier workers can also handle mock/UI batches directly.

1. **Run Codex in WSL Ubuntu, never on Windows** (on Windows `codex exec` ignores `--sandbox workspace-write`).
   - Binary: `$HOME/.local/bin/codex` inside WSL Ubuntu.
   - Check login from PowerShell 5.1: `wsl.exe -d Ubuntu -- bash -lc '$HOME/.local/bin/codex login status'`
   - Default extra flags: `CODEX_EXTRA="-m gpt-6.2-sol -c model_reasoning_effort=medium"` (check `codex exec --help` before adding flags).
2. **Register a repo once:** `~/codex/bin/add-project.sh <key> /mnt/c/projects/<repo> ["<wt path>=<target> ..."] [<pages dir>]` creates the WSL clone `~/codex/<key>` and base worktree `~/codex/<key>-base` with Linux `npm ci`.
3. **Launch:** put the launch command and `wait` inside a `.sh` script (never pass `$` variables through `bash -lc` directly from PowerShell or Git Bash) and invoke with `wsl.exe -d Ubuntu -- bash /mnt/c/.../run.sh`:
   - `CODEX_PROJECT=<key> ~/codex/bin/launch.sh <name> <base-branch> <task-file> [port]` (use a Codex worktree port from `5190-5299` in `C:/projects/game-kit/ports.json`).
   - Heavy commands inside Codex's MCP `run` jail are wrapped with `heavy run` / `/tmp/heavy-queue.lock`.
4. **Task prompt must include:** goal and why, files to read, exact scope, failing tests (`it.fails('EXPECTED FAILURE: ...')`) for discovered bugs, no unasked engine edits, owner questions for ambiguous card text, and before finishing pass `npx tsc --noEmit -p tsconfig.json`, `npx eslint <files>`, `npx prettier --check` (never `--write`), targeted vitest, and `node scripts/catalog.mjs` for any `game-kit` export changes. Codex must not commit or push (`launch.sh` auto-commits every 5 minutes and at the end).
5. **Review, fetch & push:** check `git status --short` in the WSL worktree (last commit must be `"end of run"`), read the diff, verify checks in WSL, then from the Windows repo:
   ```powershell
   git fetch //wsl.localhost/Ubuntu/home/<user>/codex/<key> codex/<name>:refs/remotes/wsl/<name>
   git push origin "refs/remotes/wsl/<name>:refs/heads/codex/<name>"
   ```
   Open the PR with `gh`.
