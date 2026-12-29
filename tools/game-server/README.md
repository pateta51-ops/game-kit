# game-server

A small web panel that updates any game to its latest `origin/main` in its own clone (`<serveRoot>/<id>`, set in kit.local.json), builds it, serves it and maps it onto the tailnet with `tailscale serve`. An update never deletes a file of the game (below). No dependencies (Node 24). Not a kit component: it runs on the owner's PC and is never pulled into a game.

## Rules for agents

**What it does:** the owner's panel that updates a game to its latest `origin/main`, builds it, serves it and maps it onto the tailnet; it also hands out port blocks to new games.

**You must:**
1. Take every port from `ports.json` (readable view `docs/PORTS.md`); never invent one or hard-code one that is not there. A game's block of 10 starts at its dev port: preview +1, e2e +2, second e2e +3.
2. Add a new game with `node tools/game-server/server.mjs add <id> "<Name>" <repo path> [app subfolder]`. Pass `--pending` in place of the subfolder to reserve a block before creating a declarative scaffold. Commit the updated `ports.json` and `docs/PORTS.md` in game-kit, and set the game's Vite and Playwright config to the assigned ports.
3. Change a port in `ports.json` first (`validatePorts` checks every port is unique, phone ports are 4170-4299 and blocks avoid the reserved ranges), then in the game.
4. Keep owner-specific values (tailnet host, serve root) in the untracked `kit.local.json`; never commit it or put them in the repo. On a PC whose repositories are not under `C:/projects`, set `repoRoot` there (it replaces the `C:/projects` prefix of each game's `repo` in `ports.json`), or `repos: { "<id>": "<path>" }` for one game (K810); `ports.json` stays as it is, and `add` writes a path under `repoRoot` back under the `C:/projects` prefix.
5. Use the CLI (`server.mjs update <id> | stop <id> | icon <id> | status`) or the panel; it serves each game from its own clone, never from your worktree.
6. Give a new game its cover and shortcut icon: `python tools/game-server/art.py <id> cover <image>` writes `box-art/<id>.jpg`, `python tools/game-server/art.py <id> icon <square image> [<image for round crops>]` writes `icons/<id>/` (needs Pillow). An icon is one big subject on a plain strong background, no words: it must read at 32 pixels, so never a shrunk cover. Without them the panel shows the name on a colour and the game keeps its own icon.
7. Never add a step to the update that cleans or deletes in the served copy; `sync.test.mjs` holds the cases that lost files.

**Common mistakes:**
- A game, e2e or Codex server on a port that is not in `ports.json`: it collides with another game's block.
- Editing `docs/PORTS.md` by hand: it is generated.
- Forgetting `copyIgnored` on the game's line when it needs git-ignored files outside `public/` (those inside `public/` are copied by themselves), or `build` and `--outDir` in `start` when `npm run build` is not the playable build (see Civolution).
- Treating it as a kit component: it runs on the owner's PC and is never pulled into a game.

## Use it in 10 lines

```sh
node tools/game-server/server.mjs status
```

## Install (once, on the PC)

`sudo powershell -ExecutionPolicy Bypass -File tools\game-server\install.ps1` (elevated: a task that runs before logon needs it). It registers the Scheduled Task `game-server` for this user with two triggers, at boot (30 s delay, runs without anyone logged in, no window) and at logon, restarts it on failure, maps the panel onto the tailnet, and puts a **Game Server** icon (`game-server.ico`) on the desktop. The icon opens the panel in the browser and starts the task first if the panel is not answering. `uninstall.ps1` removes the task, the mapping and the icon. Re-run `install.ps1` after moving the kit or changing the panel port.

For the phone to reach it before anyone logs in, Tailscale itself must stay up while logged out: Tailscale tray icon > Settings > Run unattended (or `tailscale set --unattended`).

## Use

Phone or PC: `https://<host>:8440` (host from `kit.local.json`) (panel port from `ports.json`). Running games come first, the rest stand on the shelf; each has **Update & serve**, and **Open** and **Stop** while it runs. The cover opens the details and the log. The page is `panel.html`, read at every request. The panel listens on 127.0.0.1 only; Tailscale fronts it (tailnet only).

**What an update does with files** (`sync.mjs`): tracked files go to `origin/main`; nothing is cleaned. Files git does not know stay. Edited files, and untracked files a new version would overwrite, are first copied to `<serveRoot>/_kept/<id>/<time>/`; local commits get a `kept-<commit>` tag; files that leave git but are ignored from then on stay. Git-ignored files under `public/` (sound, packs, art) and `copyIgnored` paths are copied from the main folder when they differ, never over a tracked file. The working build and `node_modules` are set aside in `<serveRoot>/_last/` until the new version answers; if the update fails they come back and the last version keeps running.

**Shortcut icon** (`brand.mjs`): after a build, and when the panel starts, `icons/<id>/` goes into the served build: icon links, the manifest's icons (a manifest is made when the game has none) and the offline worker's version, so phones fetch it. The game's repository is not touched. A shortcut that already exists on an iPhone keeps its old icon until it is added again.

CLI: `node tools/game-server/server.mjs update <id> | stop <id> | icon <id> | status`.

## Add a game

`node tools/game-server/server.mjs add <id> "<Name>" <repo path> [app subfolder]` gives the game the next free 10-port block and the next free phone slot, appends one line to `ports.json`, validates it, regenerates `docs/PORTS.md`, tells a running panel to reload, and prints what to set in the game (its vite `server.port` = block, `preview.port` = block+1, `preview.allowedHosts: ['.ts.net']`, Playwright default block+2). Then commit `ports.json` and `docs/PORTS.md` in game-kit. Change `build` or `copyIgnored` in the new line by hand if the game needs private files outside `public/` (see Imperium and Earthborne Rangers). Every port lives only in `ports.json`; it is validated on load (every port unique, `serve.local` in 4170-4299, blocks outside the reserved ranges): `validatePorts` in `lib.mjs`.

Owner-specific values (tailnet host, serve root) live in an untracked `kit.local.json` at the kit root; copy `kit.local.example.json`. Absent: host `localhost`, serve root `_serve`.
