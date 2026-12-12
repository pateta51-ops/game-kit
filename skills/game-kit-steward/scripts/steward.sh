#!/usr/bin/env bash
# The state of game-kit and of everything that depends on it, in one call. Reads only (one git fetch).
# Usage: bash steward.sh [kit checkout] [skill masters] [folder holding the games]
# The skill masters folder (HOLDS.json, request notes, build.mjs) is the 2nd argument or SKILLS_MASTERS; with neither, a WARNING line says so.
shopt -s nullglob
default_kit=C:/projects/game-kit
kit=${1:-$default_kit}; sk=${2:-${SKILLS_MASTERS:-}}; games=${3:-C:/projects}
[ -n "$sk" ] || echo "WARNING: no skill masters folder given (2nd argument or SKILLS_MASTERS): holds, request notes and skill drift are not shown"
holds=${HOLDS_JSON:-${sk:+$sk/HOLDS.json}}
if [ -f "$holds" ]; then
  echo "== active holds ($holds)"
  node -e '
    const fs = require("fs");
    const h = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
    const k = h.kit || {};
    console.log(k.active ? `HOLD ACTIVE (${k.date || "undated"}): ${k.reason || "owner hold"} | allowedPRs=${JSON.stringify(k.allowedPRs||[])}` : "no active kit hold");
    if (Array.isArray(k.queuedNext) && k.queuedNext.length) console.log("queued first when hold lifts:", k.queuedNext.join(", "));
  ' "$holds" 2>/dev/null || echo "WARNING: could not parse $holds"
fi
cd "$kit" || { echo "ERROR: no kit checkout at $kit"; exit 1; }
if ! git fetch -q --tags --prune origin 2>&1; then
  echo "WARNING: git fetch origin failed — tags, untagged merges, and remote branch tips below may be stale"
fi
t=$(git tag --sort=-v:refname | head -1)
if [ -n "$t" ]; then
  echo "== tags: latest $t ($(git cat-file -t "$t" 2>/dev/null)); merged to main and not tagged: $(git rev-list --first-parent --count "$t"..origin/main 2>/dev/null || echo ?)"
  git log --first-parent --format='  %h %s' "$t"..origin/main 2>/dev/null | cut -c1-100
else
  echo "== tags: none found"
fi
echo "== open PRs (number, draft, branch, components | checks | runs | last commit)"
gh pr list --json number,isDraft,headRefName,files,mergeable -q '.[]|"\(.number)|\(if .isDraft then "draft" else "ready" end)|\(.headRefName)|\(.mergeable)|\([.files[].path|select(startswith("components/"))|split("/")[1]]|unique|join(","))"' 2>/dev/null | while IFS='|' read -r n dr b mg comps; do
  c=$(gh pr checks "$n" --json bucket,name -q '[.[]|select(.bucket!="skipping")] | if length==0 then "none yet" elif any(.bucket=="fail") then "RED: "+([.[]|select(.bucket=="fail")|.name]|join("; ")) elif any(.bucket=="cancel") then "CANCELLED: "+([.[]|select(.bucket=="cancel")|.name]|join("; ")) elif any(.bucket=="pending") then "running" else "green" end' 2>/dev/null < /dev/null)
  [ "$mg" = CONFLICTING ] && c="NONE: the branch CONFLICTS with main"
  r=$(gh run list --branch "$b" -L 30 --json conclusion -q '"\([.[]|select(.conclusion=="failure")]|length) red, \([.[]|select(.conclusion=="success")]|length) green"' 2>/dev/null < /dev/null)
  echo "#$n $dr $b ${comps:--} | checks ${c:-none on this head} | runs ${r:-?} | $(git log -1 --format=%cr "origin/$b" 2>/dev/null)"
done
echo "== worktrees (branch | PR | uncommitted files | last commit | node_modules link)"
git worktree list --porcelain | sed -n 's/^worktree //p' | tail -n +2 | while read -r w; do
  [ -d "$w" ] || { echo "$w | folder is gone (git worktree prune)"; continue; }
  b=$(git -C "$w" branch --show-current 2>/dev/null)
  if [ -n "$b" ]; then
    p=$(gh pr list --head "$b" --state all --json number,state -q '.[0]|select(.)|"#\(.number) \(.state)"' 2>/dev/null)
  else
    p="detached"
  fi
  echo "${b:-detached} | ${p:-no PR} | $(git -C "$w" status --porcelain 2>/dev/null | grep -cvE '^\?\? node_modules/?$') | $(git -C "$w" log -1 --format=%cr 2>/dev/null) | $([ -e "$w/node_modules" ] && echo linked || echo "NO LINK")"
done
echo "== landings out"
d=$(git rev-parse --absolute-git-dir)/landing
for f in "$d"/*; do [ -f "$f" ] && { [ "$(cat "$f")" -lt "$(date +%s)" ] && echo "OVERDUE #${f##*/}" || echo "waiting #${f##*/}"; }; done
tail -n 3 "$(git rev-parse --absolute-git-dir)/landing-results/log" 2>/dev/null | sed 's/^/  last: /'
echo "== room for another worker"
port=$(sed -n 's/.*"heavy-queue": *\([0-9][0-9]*\).*/\1/p' ports.json 2>/dev/null | head -1)
q=$(curl -s -m 4 "http://127.0.0.1:${port:-6005}/status" | node -e 'let s="";process.stdin.on("data",(d)=>s+=d).on("end",()=>{try{const j=JSON.parse(s);const w=j.waiting||[];const m=Math.round(Math.max(0,...w.map((x)=>x.waitedMs||0))/60000);console.log((j.running||[]).length+" "+w.length+" "+m+" "+(j.running||[]).map((x)=>x.label+" "+Math.round((x.runningMs||0)/60000)+" min").join(", "))}catch{console.log("? ? ? queue not answering")}})' 2>/dev/null)
read -r qr qw qm ql <<< "${q:-? ? ? queue not answering}"
fr=$(powershell -NoProfile -Command "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,1)" 2>/dev/null | tr -d '\r' | tr ',' '.')
echo "queue: $qr running ($ql), $qw waiting (longest $qm min) | Windows free memory: ${fr:-?} GB"
if [ -n "$fr" ] && [ "$(node -e "console.log(Number('$fr') < Number('${ROOM_FREE_GB:-3}') ? 1 : 0)")" = 1 ]; then echo "NO ROOM: under ${ROOM_FREE_GB:-3} GB free; start no new row"
else echo "ROOM (five workers at most is the limit, not the target)"; fi
[ "$qw" != "?" ] && [ "$qw" -ge "${ROOM_WAITING:-4}" ] && echo "   the queue is long: start nothing that needs it (a demo sheet, a contact sheet, a game's check); a kit row's own check runs on GitHub"
echo "== games and their kit tag (latest is ${t:-none})"
for l in "$games"/*/kit/kit.lock.json; do [ -f "$l" ] && echo "$(basename "$(dirname "$(dirname "$l")")"): $(sed -n 's/.*"ref": *"\([^"]*\)".*/\1/p' "$l" | head -1)"; done
# Notes to the steward wait in each game's own queue (docs/ipc/queue.jsonl). A kit librarian's gap note is one of them:
# its gap is not final, and the plan that holds it is not delivered, until the steward confirms or overrules it.
ipc="$(cd "$(dirname "$0")/../.." 2>/dev/null && pwd)/game-build-architect/scripts/ipc.mjs"
[ -f "$ipc" ] || [ -z "$sk" ] || ipc="$sk/game-build-architect/scripts/ipc.mjs"
if [ -f "$ipc" ]; then
  echo "== open messages to the steward in the games' queues (a kit librarian's gap note waits for your confirm or overrule)"
  for q in "$games"/*/docs/ipc/queue.jsonl; do
    g=$(dirname "$(dirname "$(dirname "$q")")")
    o=$(node "$ipc" inbox steward --repo "$g" 2>/dev/null)
    case "$o" in ""|"inbox(steward): empty") ;; *) echo "$(basename "$g"):"; printf '%s\n' "$o" | sed 's/^/  /';; esac
  done
fi
plugin_root=$(cd "$(dirname "$0")/../../.." 2>/dev/null && pwd)
h=${HANDOFF:-$plugin_root/state/kit-steward-handoff.md}
[ -f "$h" ] || [ ! -f "$HOME/.claude/projects/C--projects/memory/kit-steward-handoff.md" ] || h="$HOME/.claude/projects/C--projects/memory/kit-steward-handoff.md"
if [ -f "$h" ]; then
  echo "== handoff"
  ht=$(grep -oE 'v[0-9]+\.[0-9]+\.[0-9]+' "$h" | head -1); hc=$(wc -c < "$h")
  [ -n "$ht" ] && [ -n "$t" ] && [ "$ht" != "$t" ] && echo "HANDOFF STALE: it names $ht first, latest tag is $t"
  [ "$hc" -gt 5000 ] && echo "HANDOFF TOO LONG: $hc characters (5000 at most)"
  [ "$hc" -le 5000 ] && { [ -z "$ht" ] || [ "$ht" = "$t" ]; } && echo "handoff ok ($hc characters)"
fi
m="$HOME/.game-kit/search-misses.log"
[ -s "$m" ] && { echo "== newest kit searches that found nothing"; tail -8 "$m" | sed 's/^/  /'; }
if [ -n "$sk" ] && [ -d "$sk" ]; then
  echo "== request notes with open items"
  for f in "$sk"/kit-steward-requests-*.md; do
    n=$(grep -cE '^## [0-9]' "$f"); s=$(grep -cE '^Status:' "$f")
    [ "$s" -lt "$n" ] && echo "  $(basename "$f"): $((n - s)) of $n items have no Status line"
  done
  echo "== skills & hooks against the kit"
  a=$sk/board-game-build-plan/scripts/plancheck.py; b=components/plan-checker/plancheck.py
  if [ -f "$a" ] && [ -f "$b" ]; then
    ha=$(tr -d '\r' < "$a" | git hash-object --stdin); hb=$(tr -d '\r' < "$b" | git hash-object --stdin)
    if [ "$ha" = "$hb" ]; then echo "plancheck.py: same in the skill and the kit"
    elif [ -n "$(git log origin/main --format=%h -1 --find-object="$ha" -- "$b" 2>/dev/null)" ]; then echo "plancheck.py DIFFERS: the skill holds an older version of the kit's file"
    else echo "plancheck.py DIFFERS: the skill's copy has changes main never had: port into the kit"; fi
  elif [ ! -f "$a" ]; then
    echo "plancheck.py: missing at $a"
  fi
  if [ -f "$sk/build.mjs" ]; then
    echo "== multi-harness drift check (node build.mjs --check)"
    node "$sk/build.mjs" --check || echo "  DRIFT DETECTED: run node $sk/build.mjs --target all"
  fi
  [ -d "$sk/.git" ] && [ -n "$(git -C "$sk" status --porcelain 2>/dev/null)" ] && echo "  uncommitted edits in $sk"
fi
exit 0
