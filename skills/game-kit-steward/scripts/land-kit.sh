#!/usr/bin/env bash
# Land one game-kit pull request, start to finish. Run it in the background, from anywhere; landings queue behind a lock.
# Usage: bash land-kit.sh <pr> [reviewed-sha]     DRY=1 prints what it found and changes nothing
#   REVIEWED_SHA=<sha> (or 2nd arg): refuse if branch moved past reviewed SHA by anything other than merges of main.
#   HOLDS_JSON (or SKILLS_MASTERS, the skill masters folder that holds HOLDS.json): refuse while kit hold is active unless OVERRIDE_HOLD=1 or PR row is allowed;
#     with neither set the hold check cannot run and the landing is refused.
#   LAND_WAIT = seconds to wait (default 2400) | LAND_METHOD = merge (default) | squash | LAND_POLL = 30
# Result lines:
#   MERGED <sha> #<pr> ... | RED #<pr>: ... | CANCELLED #<pr>: ... | HOLD #<pr>: ... | CONFLICT #<pr>: ... | WAITING #<pr>: ... | ERROR #<pr>: ...
# Exit: 0 merged | 1 red, cancelled, hold, conflict or error | 3 still waiting at LAND_WAIT
default_kit=C:/projects/game-kit
kit=${KIT:-$default_kit}
holds=${HOLDS_JSON:-${SKILLS_MASTERS:+$SKILLS_MASTERS/HOLDS.json}}
cd "$kit" 2>/dev/null || { echo "ERROR: no kit checkout at $kit"; exit 1; }
pr=$1; reviewed=${2:-${REVIEWED_SHA:-}}
[ -n "$pr" ] || { echo "usage: land-kit.sh <pr> [reviewed-sha]"; exit 2; }
wait=${LAND_WAIT:-2400}; method=${LAND_METHOD:-merge}; poll=${LAND_POLL:-30}
g=$(git rev-parse --absolute-git-dir) || exit 1
d=$g/landing; res=$g/landing-results; lock=$g/landing.lock; mkdir -p "$d" "$res"
held=
free() { [ -n "$held" ] && { rm -f "$lock/pid"; rmdir "$lock" 2>/dev/null; held=; }; }
trap free EXIT
out() { free; rm -f "$d/$pr"; echo "$1" > "$res/$pr"; echo "$(date '+%m-%d %H:%M') $1" >> "$res/log"; echo "$1"; exit "$2"; }
GEN='^(docs/(PLAN|CATALOG|ARCHITECTURE)\.md|docs/recipes/candidates\.md|tuners/[^/]+\.html)$'

# Hold gate (N5): durable hold check before touching PR or lock.
if [ "${OVERRIDE_HOLD:-0}" != 1 ] && [ -z "$holds" ]; then
  echo "HOLD #$pr: no holds file given, so the hold check cannot run: set HOLDS_JSON to its path, or SKILLS_MASTERS to the skill masters folder (OVERRIDE_HOLD=1 only after owner approval)"
  exit 1
fi
if [ "${OVERRIDE_HOLD:-0}" != 1 ] && [ -f "$holds" ]; then
  hold_msg=$(node -e '
    const fs = require("fs");
    const h = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
    const k = h.kit || {};
    if (!k.active) process.exit(0);
    const pr = process.argv[2];
    const allowed = Array.isArray(k.allowedPRs) && k.allowedPRs.map(String).includes(String(pr));
    if (!allowed) console.log(`kit hold active since ${k.date || "unknown"}: ${k.reason || "owner hold"}`);
  ' "$holds" "$pr" 2>/dev/null)
  if [ -n "$hold_msg" ]; then
    echo "HOLD #$pr: $hold_msg (set OVERRIDE_HOLD=1 or add PR to allowedPRs in HOLDS.json after owner approval)"
    exit 1
  fi
fi

case "$(git config user.email)" in *@users.noreply.github.com) ;; *) echo "ERROR #$pr: this checkout's git user.email is not a no-reply address; the kit is public"; exit 1 ;; esac
vis=$(gh api user/emails --jq '.[]|select(.primary)|.visibility' 2>/dev/null) || { echo "ERROR #$pr: could not read GitHub email visibility (gh api user/emails failed)"; exit 1; }
[ "$vis" = private ] || { echo "ERROR #$pr: GitHub would sign the merge with the owner's public email; turn on Settings > Emails > Keep my email addresses private"; exit 1; }
emails=$(gh pr view "$pr" --json commits -q '[.commits[].authors[].email]|unique|.[]' 2>/dev/null) || { echo "ERROR #$pr: could not read PR commit author emails (gh pr view failed)"; exit 1; }
bad=$(printf '%s\n' "$emails" | grep -v -E '^$|@users\.noreply\.github\.com$|^noreply@(github|anthropic)\.com$')
[ -z "$bad" ] || { echo "ERROR #$pr: a commit carries a non-no-reply address; rewrite it before landing"; exit 1; }
j=$(gh pr view "$pr" --json state,isDraft,headRefName,headRefOid -q '[.state, (.isDraft|tostring), .headRefName, .headRefOid]|join("|")') || { echo "ERROR #$pr: gh pr view failed"; exit 1; }
IFS='|' read -r state draft b pr_head <<< "$j"
w=$(git worktree list --porcelain | awk -v b="refs/heads/$b" '/^worktree /{w=substr($0,10)} $1=="branch" && $2==b {print w}' | head -1)

if [ "$state" = MERGED ]; then
  note=
  if [ -n "$w" ]; then
    git worktree unlock "$w" >/dev/null 2>&1
    if node "$kit/kit.mjs" teardown --worktree "$w" >/dev/null 2>&1; then
      [ "$(git rev-list --count "$b" --not --remotes 2>/dev/null)" = 0 ] && git branch -q -D "$b" 2>/dev/null
      note=" | cleaned worktree"
    else
      note=" | worktree left, remove by hand: $w"
    fi
  fi
  echo "MERGED #$pr (already)$note"
  exit 0
fi
[ "$state" = CLOSED ] && { echo "ERROR #$pr: the PR is closed"; exit 1; }

if [ -n "$DRY" ]; then
  echo "DRY #$pr: $state, draft $draft, branch $b, head ${pr_head:0:8}, reviewed ${reviewed:-none}, worktree ${w:-none}, method $method"
  echo "  checks now: $(gh pr checks "$pr" --json bucket,name -q '[.[]|"\(.name)=\(.bucket)"]|join("; ")' 2>/dev/null)"
  exit 0
fi

echo $(( $(date +%s) + wait + 600 )) > "$d/$pr"
end=$((SECONDS + wait))
until mkdir "$lock" 2>/dev/null; do
  if [ $SECONDS -ge $end ]; then
    o=$(cat "$lock/pid" 2>/dev/null); kill -0 "${o:-0}" 2>/dev/null && o="$o, still running" || o="${o:-unknown}, no longer running: remove $lock/pid and the folder $lock by hand"
    out "WAITING #$pr: another landing holds the lock (process $o); then run this again" 3
  fi
  sleep 20
done
held=1; echo $$ > "$lock/pid"
git fetch -q origin main "$b" || out "ERROR #$pr: git fetch failed" 1

# Reviewed-commit binding (N6): refuse if branch added non-merge commits past reviewed SHA.
branch_tip=$(git rev-parse "origin/$b" 2>/dev/null) || out "ERROR #$pr: cannot resolve origin/$b" 1
if [ -n "$reviewed" ]; then
  rev_full=$(git rev-parse "$reviewed" 2>/dev/null) || out "ERROR #$pr: reviewed commit $reviewed not found" 1
  if [ "$branch_tip" != "$rev_full" ]; then
    if ! git merge-base --is-ancestor "$rev_full" "$branch_tip" 2>/dev/null; then
      out "ERROR #$pr: branch head ${branch_tip:0:8} does not descend from reviewed commit ${rev_full:0:8}" 1
    fi
    extra=$(git rev-list --no-merges "$rev_full..$branch_tip" --not origin/main 2>/dev/null)
    if [ -n "$extra" ]; then
      out "ERROR #$pr: branch moved past reviewed commit ${rev_full:0:8} with unreviewed commit(s): $(echo "$extra" | head -3 | tr '\n' ' ')" 1
    fi
  fi
else
  echo "Landing #$pr from commit ${branch_tip:0:8} (no reviewed-sha pin supplied)" >&2
fi

if [ -z "$w" ]; then
  w=$kit/.claude/worktrees/land-$pr
  if git rev-parse -q --verify "refs/heads/$b" >/dev/null; then
    [ "$(git rev-list --count "$b" --not --remotes)" = 0 ] || out "ERROR #$pr: the local branch $b holds commits that are on no remote, and it has no worktree; push them first" 1
    git worktree add -q "$w" "$b" || out "ERROR #$pr: could not make a worktree for $b" 1
  else
    git worktree add -q -b "$b" "$w" "origin/$b" || out "ERROR #$pr: could not make a worktree for $b" 1
  fi
fi
[ -e "$w/node_modules" ] || (cd "$w" && node "$kit/kit.mjs" worktree --here >/dev/null 2>&1)
[ -e "$w/node_modules" ] || out "ERROR #$pr: no node_modules link in $w (there: node kit.mjs worktree --here)" 1
[ -z "$(git -C "$w" status --porcelain | grep -vE '^\?\? node_modules/?$')" ] || out "ERROR #$pr: uncommitted files in $w (a worker still at work?)" 1
Q='[.[]|select(.bucket!="skipping")] | if length==0 then "none" elif any(.bucket=="fail") then "fail: "+([.[]|select(.bucket=="fail")|.name]|join("; ")) elif any(.bucket=="cancel") then "cancelled: "+([.[]|select(.bucket=="cancel")|.name]|join("; ")) elif any(.bucket=="pending") then "pending" else "pass" end'
try=0
while :; do
  try=$((try + 1)); [ $try -le 3 ] || out "ERROR #$pr: the merge was refused 3 times; look at the PR" 1
  cd "$w" || out "ERROR #$pr: cannot enter $w" 1
  git fetch -q origin main "$b" || out "ERROR #$pr: git fetch failed" 1
  git merge -q --no-edit "origin/$b" >/dev/null 2>&1 || { git merge --abort 2>/dev/null; out "ERROR #$pr: the worktree and origin/$b have diverged" 1; }
  if ! git merge --no-edit origin/main >/dev/null 2>&1; then
    if git diff --name-only --diff-filter=U | grep -qx 'docs/search-cases.json'; then
      node "$(dirname "$0")/search-cases-merge.mjs" && git add docs/search-cases.json || { git merge --abort 2>/dev/null; out "CONFLICT #$pr: docs/search-cases.json merge failed; resolve by hand" 1; }
    fi
    real=$(git diff --name-only --diff-filter=U | grep -vE "$GEN")
    if [ -n "$real" ]; then git merge --abort; out "CONFLICT #$pr: $(echo $real | cut -c1-200): merge main in the branch, then land again" 1; fi
    git diff --name-only --diff-filter=U | xargs -r git checkout --theirs -- || { git merge --abort; out "ERROR #$pr: could not take main's side of a generated file; merge main in the branch by hand" 1; }
    git add -A docs tuners && git commit -q --no-edit || { git merge --abort; out "ERROR #$pr: the merge commit failed" 1; }
  fi
  node scripts/plan.mjs >/dev/null && node scripts/catalog.mjs >/dev/null && node tuners/build.mjs >/dev/null || { git checkout -q -- docs tuners 2>/dev/null; out "ERROR #$pr: a generator failed (plan.mjs, catalog.mjs or tuners/build.mjs)" 1; }
  git add -A docs tuners
  git diff --cached --quiet || git commit -q -m "Merge main: generated files written again" || out "ERROR #$pr: the commit of the generated files failed" 1
  h=$(git rev-parse HEAD)
  if [ "$draft" = true ]; then gh pr ready "$pr" >/dev/null || out "ERROR #$pr: gh pr ready failed" 1; draft=false; fi
  git push -q origin "HEAD:$b" || out "ERROR #$pr: the push was refused" 1
  cd "$kit" || exit 1
  sleep "$poll"
  while :; do
    rh=$(gh pr view "$pr" --json headRefOid -q .headRefOid 2>/dev/null)
    c=none; [ "$rh" = "$h" ] && c=$(gh pr checks "$pr" --json bucket,name -q "$Q" 2>/dev/null); c=${c:-none}
    case "$c" in
      fail*) out "RED #$pr: checks $c (head ${h:0:8}): gh run view --log-failed, fix in the branch, land again" 1 ;;
      cancelled*) out "CANCELLED #$pr: checks $c (head ${h:0:8}): re-run CI or inspect the PR before landing again" 1 ;;
      pass) break ;;
    esac
    [ $SECONDS -ge $end ] && out "WAITING #$pr: checks $c on ${h:0:8} after ${wait}s" 3
    sleep "$poll"
  done
  e=$(gh pr merge "$pr" "--$method" --match-head-commit "$h" 2>&1 >/dev/null)
  m=$(gh pr view "$pr" --json state,mergeCommit -q '.state+" "+(.mergeCommit.oid // "")[:8]')
  case "$m" in MERGED*) break ;; esac
  echo "merge refused (try $try): $(printf '%s' "$e" | head -1)" >&2
  sleep 20
done
[ "$(git branch --show-current)" = main ] && git fetch -q origin main >/dev/null 2>&1 && git merge -q --ff-only origin/main >/dev/null 2>&1
git fetch -q origin main
note=
git worktree unlock "$w" >/dev/null 2>&1
if node "$kit/kit.mjs" teardown --worktree "$w" >/dev/null 2>&1; then
  [ "$(git rev-list --count "$b" --not --remotes 2>/dev/null)" = 0 ] && git branch -q -D "$b" 2>/dev/null
else note=" | worktree left, remove it by hand: $w"; fi
out "$m #$pr ($b)$note | next: bash tag.sh $pr [feature|fix]" 0
