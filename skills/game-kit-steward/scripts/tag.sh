#!/usr/bin/env bash
# Tag game-kit's main after a landing. Only the steward runs it; never tag by hand or at the end of a command chain.
# Usage: bash tag.sh <pr> [feature|fix] ["what, in a few words"]        DRY=1 prints and changes nothing
# Checks HOLDS.json before tagging, and runs search/state gates on the EXACT origin/main commit in a detached temp worktree (never dirty working files).
# Exit: 0 tagged (or DRY) | 1 refused or failed | 2 usage
default_kit=C:/projects/game-kit
kit=${KIT:-$default_kit}
# HOLDS.json lives with the skill masters: HOLDS_JSON is its path, or SKILLS_MASTERS the masters folder.
holds=${HOLDS_JSON:-${SKILLS_MASTERS:+$SKILLS_MASTERS/HOLDS.json}}
cd "$kit" 2>/dev/null || { echo "ERROR: no kit checkout at $kit"; exit 1; }
pr=$1; kind=${2:-feature}; what=$3
[ -n "$pr" ] || { echo 'usage: tag.sh <pr> [feature|fix] ["what"]'; exit 2; }
case "$kind" in feature|fix) ;; *) echo "ERROR: the second argument is feature or fix, not '$kind'"; exit 2 ;; esac

if [ "${OVERRIDE_HOLD:-0}" != 1 ] && [ -z "$holds" ]; then
  echo "REFUSED (HOLD): no holds file given, so the hold check cannot run: set HOLDS_JSON to its path, or SKILLS_MASTERS to the skill masters folder (OVERRIDE_HOLD=1 only after owner approval)"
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
    echo "REFUSED (HOLD): $hold_msg"
    exit 1
  fi
fi

case "$(git config user.email)" in *@users.noreply.github.com) ;; *) echo "REFUSED: this checkout's git user.email is not a no-reply address; the kit is public"; exit 1 ;; esac
j=$(gh pr view "$pr" --json state,mergeCommit,title -q '[.state, (.mergeCommit.oid // "-"), .title]|join("|")') || { echo "ERROR: gh pr view $pr failed"; exit 1; }
state=${j%%|*}; rest=${j#*|}; mc=${rest%%|*}; title=${rest#*|}
[ "$state" = MERGED ] || { echo "REFUSED: PR #$pr is $state, not MERGED. Land it first (land-kit.sh)."; exit 1; }
git fetch -q --tags origin main || { echo "ERROR: git fetch failed"; exit 1; }
git merge-base --is-ancestor "$mc" origin/main 2>/dev/null || { echo "REFUSED: merge commit ${mc:0:8} of #$pr is not on origin/main"; exit 1; }
head=$(git rev-parse origin/main)
on=$(git tag --points-at "$head" | head -1)
[ -z "$on" ] || { echo "REFUSED: origin/main (${head:0:8}) already carries $on: there is nothing new to tag"; exit 1; }
last=$(git tag --sort=-v:refname | grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' | head -1)
[ -n "$last" ] || { echo "ERROR: no vX.Y.Z tag found"; exit 1; }
if git merge-base --is-ancestor "$mc" "$last" 2>/dev/null; then echo "REFUSED: #$pr is already inside $last; name the PR that is not tagged yet"; exit 1; fi

# Run search and state checks against the EXACT commit being tagged in a detached temporary worktree (never dirty working files).
tmpwt=
cleanup_wt() {
  if [ -n "$tmpwt" ] && [ -d "$tmpwt" ]; then
    [ -e "$tmpwt/node_modules" ] && { cmd //c rmdir "$(cygpath -w "$tmpwt/node_modules" 2>/dev/null || echo "$tmpwt/node_modules")" >/dev/null 2>&1 || rm -f "$tmpwt/node_modules" 2>/dev/null; }
    git -C "$kit" worktree remove --force "$tmpwt" >/dev/null 2>&1 || rm -rf "$tmpwt" 2>/dev/null
  fi
}
trap cleanup_wt EXIT

if git cat-file -e "$head:docs/search-cases.json" 2>/dev/null; then
  tmpwt=$(mktemp -d "${TMPDIR:-/tmp}/tag-check-XXXXXX")
  git worktree add -q --detach "$tmpwt" "$head" || { echo "ERROR: could not create detached check worktree for ${head:0:8}"; exit 1; }
  if [ -d "$kit/node_modules" ] && [ ! -e "$tmpwt/node_modules" ]; then
    (cd "$tmpwt" && node "$kit/kit.mjs" worktree --here >/dev/null 2>&1) || true
  fi
  search_out=$(cd "$tmpwt" && node kit.mjs search --check 2>&1)
  search_rc=$?
  if [ "$search_rc" -ne 0 ]; then
    echo "REFUSED: node kit.mjs search --check failed on commit ${head:0:8} (exit $search_rc):"
    printf '%s\n' "$search_out" | tail -10
    exit 1
  fi
  state_out=$(cd "$tmpwt" && node kit.mjs state 2>&1)
  state_rc=$?
  if [ "$state_rc" -ne 0 ]; then
    echo "REFUSED: node kit.mjs state crashed on commit ${head:0:8} (exit $state_rc):"
    printf '%s\n' "$state_out" | tail -10
    exit 1
  fi
  if printf '%s\n' "$state_out" | grep -q '(done) (open)'; then
    echo "REFUSED: kit.mjs state on ${head:0:8} prints a row both done and open: fix its row file"
    exit 1
  fi
fi

IFS=. read -r a b c <<< "${last#v}"
if [ "$kind" = fix ]; then new="v$a.$b.$((c + 1))"; else new="v$a.$((b + 1)).0"; fi
if git rev-parse -q --verify "refs/tags/$new" >/dev/null; then echo "REFUSED: $new exists already"; exit 1; fi
msg="$new: ${what:-$title}"
echo "merged and not yet tagged (since $last):"
git log --first-parent --format='  %h %s' "$last"..origin/main | cut -c1-110
if [ -n "$DRY" ]; then echo "DRY: would tag ${head:0:8} with: $msg"; exit 0; fi
git tag -a "$new" -m "$msg" "$head" || { echo "ERROR: git tag failed"; exit 1; }
if ! git push -q origin "$new"; then
  git tag -d "$new" >/dev/null
  echo "PUSH REFUSED for $new (another session may have taken the number). The local tag was removed; run tag.sh again."
  exit 1
fi
echo "TAGGED $new on ${head:0:8}: $msg"
echo "Tell each game that waited, in one message to its current architect: the tag; whether it unblocks a named batch or is a milestone pull; then"
echo "  node kit/kit.mjs outdated C:/projects/game-kit ; node C:/projects/game-kit/kit.mjs pull C:/projects/game-kit $new ; run the check ; commit kit/"
