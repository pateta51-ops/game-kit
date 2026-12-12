#!/usr/bin/env bash
# Land one pull request: mark it ready if it is a draft, wait for its checks (and the Full gate when asked),
# squash-merge on green, pull main. Prints ONE line, and keeps it: the same line goes to
# <git dir>/landing-results/<pr> and, with the time, to <git dir>/landing-results/log.
# Usage (main checkout, in the background): LAND_WAIT=5400 bash land.sh <pr> [gate|run-id|-] [nochecks]
#   gate = this script runs the Full gate itself: it reads the PR's head commit, uses a gate run on that commit that is
#     running or has passed, else dispatches one (LAND_GATE, default full-gate.yml, on the PR's branch), and dispatches
#     again when the head moves (3 dispatches at most). Needs the kit's gate, whose run title names the commit.
#   run-id = a run somebody dispatched by hand; - = no extra run.
#   LAND_WAIT = seconds to wait before giving up (default 540).
#   nochecks = this repository or PR has no CI; merge when no check has appeared for a minute.
# bash land.sh results [n]   prints the last n result lines (default 10): a result is never lost with its watcher.
# Re-check: bash land.sh due   prints "OVERDUE #<pr>" for each landing whose deadline passed with no
#   result (its watcher died without reporting); the checkpoint script reports the same. Land it again.
# Exit: 0 merged | 3 still running at the timeout (run the same command again) | 1 red, closed or error
#       | 4 checks green but the merge failed (a conflict with main: the branch needs main merged in; or the head moved after the checks: land again)
d=$(cd "$(git rev-parse --git-common-dir 2>/dev/null)" 2>/dev/null && pwd) || { echo "ERROR: not in a git repository"; exit 1; }
res=$d/landing-results; d=$d/landing; mkdir -p "$d" "$res"
if [ "$1" = due ]; then
  for f in "$d"/*; do [ -f "$f" ] && [ "$(cat "$f")" -lt "$(date +%s)" ] && echo "OVERDUE #${f##*/}"; done
  exit 0
fi
if [ "$1" = results ]; then tail -n "${2:-10}" "$res/log" 2>/dev/null; exit 0; fi
pr=$1; run=${2:--}; nochecks=$3; wait=${LAND_WAIT:-540}; end=$((SECONDS + wait)); none=0; poll=${LAND_POLL:-30}
gate=; [ "$run" = gate ] && { gate=1; run=-; }; wf=${LAND_GATE:-full-gate.yml}; tries=0
# Automatically enforce the Full gate whenever a PR touches code paths (engine, kit, content, e2e, or code scripts —
# excluding bookkeeping under scripts/traceability-pending/ and scripts/testing/inventory-*) and full-gate.yml exists.
# Set LAND_ALLOW_NO_GATE=1 only for explicit owner exceptions.
if [ -z "$gate" ] && [ "$run" = - ] && [ -z "$nochecks" ] && [ -z "${LAND_ALLOW_NO_GATE:-}" ] && [ -f ".github/workflows/$wf" ]; then
  if gh pr view "$pr" --json files -q '.files[].path' 2>/dev/null | grep -qE '^(src/engine/|kit/|content/|e2e/|scripts/(content|sim|cards|art)/|scripts/testing/[^/]+\.[cm]?[jt]s$)'; then
    gate=1
  fi
fi
echo $(( $(date +%s) + wait + 180 )) > "$d/$pr"
out() { rm -f "$d/$pr"; echo "$1" > "$res/$pr"; echo "$(date '+%m-%d %H:%M') $1" >> "$res/log"; echo "$1"; exit "$2"; }
newest() { gh run list --workflow "$wf" --event workflow_dispatch -L 20 --json databaseId,displayTitle,status,conclusion -q "[.[]|select(.displayTitle|contains(\"$1\"))]|max_by(.databaseId)|select(.)|\"\(.databaseId) \(.status) \(.conclusion)\"" 2>/dev/null; }
gate_on() {
  o=$(newest "$1"); oid=${o%% *}
  case "$o" in "") ;; *" completed success") run=$oid; return ;; *" completed "*) ;; *) run=$oid; return ;; esac
  tries=$((tries + 1)); [ $tries -le 3 ] || out "STALE #$pr: the head moved under the Full gate 3 times; land again when the branch is still" 1
  br=$(gh pr view "$pr" --json headRefName -q .headRefName) || out "ERROR #$pr: gh pr view failed" 1
  gh workflow run "$wf" --ref "$br" -f pr="$pr" -f sha="$1" >/dev/null 2>&1 || out "ERROR #$pr: could not dispatch $wf on $br" 1
  run=; i=0
  while [ $i -lt 24 ]; do sleep $((poll / 6 + 1)); i=$((i + 1)); n=$(newest "$1"); n=${n%% *}; [ -n "$n" ] && [ "$n" != "$oid" ] && { run=$n; break; }; done
  [ -n "$run" ] || out "ERROR #$pr: dispatched $wf, but no run names ${1:0:7} (dispatch it by hand and pass its run id)" 1
}
st=$(gh pr view "$pr" --json state,isDraft -q '.state+" "+(.isDraft|tostring)') || out "ERROR #$pr: gh pr view failed" 1
case "$st" in MERGED*) out "MERGED #$pr (already)" 0 ;; CLOSED*) out "CLOSED #$pr" 1 ;; esac
if [ "${st#* }" = true ]; then gh pr ready "$pr" >/dev/null || out "ERROR #$pr: gh pr ready failed" 1; sleep $((poll + poll / 2)); fi
Q='[.[]|select(.bucket!="skipping")] | if length==0 then "none" elif any(.bucket=="fail" or .bucket=="cancel") then "fail: "+([.[]|select(.bucket=="fail" or .bucket=="cancel")|.name]|join("; ")) elif any(.bucket=="pending") then "pending" else "pass" end'
while :; do
  h=$(gh pr view "$pr" --json headRefOid -q .headRefOid) || out "ERROR #$pr: gh pr view failed" 1
  if [ -n "$gate" ] && [ "$ok_sha" != "$h" ]; then gate_on "$h"; ok_sha=$h; fi
  b=$(gh pr checks "$pr" --json bucket,name -q "$Q" 2>/dev/null); b=${b:-none}
  r=pass
  if [ "$run" != - ]; then
    r=$(gh run view "$run" --json status,conclusion -q 'if .status!="completed" then "pending" elif .conclusion=="success" then "pass" else "fail: run "+.conclusion end' 2>/dev/null)
    [ -n "$r" ] || out "ERROR #$pr: cannot read run $run" 1
    rh=$(gh run view "$run" --json headSha -q .headSha 2>/dev/null)
    # A dispatched gate runs on main and tests the PR head given as an input (often merged with main): accept it when
    # the run's title names the head, or, once the run is done, its log does.
    if [ "$rh" != "$h" ] && [ "$ok_sha" != "$h" ]; then
      gh run view "$run" --json displayTitle -q .displayTitle 2>/dev/null | grep -q "$h" && ok_sha=$h
      [ "$ok_sha" = "$h" ] || [ "$r" = pending ] || { gh run view "$run" --log 2>/dev/null | grep -q "$h" && ok_sha=$h; }
    fi
    [ "$rh" = "$h" ] || [ "$ok_sha" = "$h" ] || [ "$r" = pending ] || out "STALE #$pr: run $run tested ${rh:0:7}, the PR head is ${h:0:7}: dispatch it again on the head" 1
  fi
  case "$b|$r" in *fail*) [ "$run" = - ] && out "RED #$pr: checks $b | run $r" 1; out "RED #$pr: checks $b | run $r (run $run)" 1 ;; esac
  if [ "$b" = none ]; then none=$((none + 1)); [ -n "$nochecks" ] && [ $none -ge 3 ] && b=pass; else none=0; fi
  [ "$b" = pass ] && [ "$r" = pass ] && break
  if [ $SECONDS -ge $end ]; then
    if [ "$b" = none ]; then out "WAITING #$pr: no checks reported yet (third argument 'nochecks' if this repository has no CI) | run $r" 3; fi
    out "WAITING #$pr: checks $b | run $r" 3
  fi
  sleep "$poll"
done
e=$(gh pr merge "$pr" --squash --match-head-commit "$h" 2>&1 >/dev/null)
m=$(gh pr view "$pr" --json state,mergeCommit -q '.state+" "+(.mergeCommit.oid // "")[:7]')
case "$m" in MERGED*) ;; *) out "MERGE FAILED #$pr: $(printf '%s' "$e" | head -1)" 4 ;; esac
[ "$(git branch --show-current)" = main ] && git fetch -q origin main >/dev/null 2>&1 && git merge -q --ff-only origin/main >/dev/null 2>&1
out "$m #$pr" 0
