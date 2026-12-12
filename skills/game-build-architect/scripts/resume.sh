#!/usr/bin/env bash
# What GitHub and git say about this build, in one call, to set against docs/SESSION_HANDOFF.md
# when an architect starts or resumes. Reads only (one git fetch). Usage, from the main checkout:
#   bash resume.sh [game-kit checkout]     (default: C:/projects/game-kit )
# Ends with the main audit (pr-preflight.mjs --check-main, back to the last tag). Exit 2 and a "== STOP" line when main
# holds a direct commit on code or check settings, or a typed PR number GitHub does not confirm: dispatch nothing and tag
# nothing until the owner has decided on each.
default_kit=C:/projects/game-kit
kit=${1:-$default_kit}
here=$(cd "$(dirname "$0")" && pwd)
main=$(git worktree list --porcelain | sed -n '1s/^worktree //p'); [ -n "$main" ] || { echo "ERROR: not in a git repository"; exit 1; }
cd "$main" || exit 1
[ "$(git branch --show-current)" = main ] || echo "== MAIN OFF main: the main checkout is on $(git branch --show-current); a worker may be in it. Fix this first."
git fetch -q --prune origin 2>/dev/null
g=$(git rev-parse --absolute-git-dir); pid=$(cat "$g/checkpoint-loop.pid" 2>/dev/null)
if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then echo "== watchdog: checkpoint script running"; else echo "== WATCHDOG OFF: start checkpoint-all.sh in the background now (it reports stalled workers)"; fi
P='.[]|"#\(.number) \(if .isDraft then "draft" else "ready" end) \(.headRefName) \(.headRefOid[:7]) \(.title[:60])"'
echo "== open PRs"; gh pr list --json number,isDraft,headRefName,headRefOid,title -q "$P"
since=$(git log -1 --format=%cI origin/main -- docs/SESSION_HANDOFF.md 2>/dev/null)
if [ -n "$since" ]; then
  echo "== merged after the handoff doc was written ($since): the state files may not know these"
  gh pr list --state merged --limit 30 --search "merged:>$since" --json number,headRefName,title -q '.[]|"#\(.number) \(.headRefName) \(.title[:60])"'
else echo "== no docs/SESSION_HANDOFF.md on origin/main"; fi
echo "== worktrees (branch | PR | uncommitted files | last commit)"
git worktree list --porcelain | sed -n 's/^worktree //p' | tail -n +2 | while read -r w; do
  [ -d "$w" ] || { echo "$w | folder is gone (git worktree prune)"; continue; }
  b=$(git -C "$w" branch --show-current 2>/dev/null)
  p=$(gh pr list --head "$b" --state all --json number,state,isDraft -q '.[0]|select(.)|"#\(.number) \(.state)\(if .isDraft then " draft" else "" end)"' 2>/dev/null)
  echo "${b:-detached} | ${p:-no PR} | $(git -C "$w" status --porcelain 2>/dev/null | wc -l) | $(git -C "$w" log -1 --format=%cr 2>/dev/null)"
done
d=$(git rev-parse --absolute-git-dir)/landing
echo "== landings out"
for f in "$d"/*; do [ -f "$f" ] && { [ "$(cat "$f")" -lt "$(date +%s)" ] && echo "OVERDUE #${f##*/}" || echo "waiting #${f##*/}"; }; done
echo "== last landing results (kept by land.sh)"; tail -n 6 "$d-results/log" 2>/dev/null
echo "== machine queue (running or waiting | label | minutes)"
h=$(command -v heavy || echo "$HOME/.local/bin/heavy")
{ "$h" status || wsl -e bash -lc 'heavy status'; } 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const j=JSON.parse(s);for(const k of ["running","waiting"])for(const x of j[k])console.log(k,"|",x.label,"|",Math.round((x.runningMs??x.waitedMs)/60000))}catch{console.log("no queue answered")}})'
if [ -f kit/kit.lock.json ]; then
  echo "== game-kit"
  echo "this game is at $(sed -n 's/.*"ref": *"\([^"]*\)".*/\1/p' kit/kit.lock.json | head -1)"
  if [ -d "$kit/.git" ]; then
    git -C "$kit" fetch -q --tags origin 2>/dev/null
    t=$(git -C "$kit" tag --sort=-v:refname | head -1)
    echo "latest tag $t; merged to the kit's main and not tagged: $(git -C "$kit" rev-list --count "$t"..origin/main)"
    (cd "$kit" && gh pr list --json number,isDraft,headRefName,headRefOid,title -q "$P")
  fi
fi
echo "== main audit (direct commits since the last tag)"
node "$here/pr-preflight.mjs" --check-main --repo "$main" --ref origin/main || { echo "== STOP: the main audit failed. Dispatch nothing and tag nothing until the owner has decided on each commit above."; exit 2; }
