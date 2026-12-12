#!/usr/bin/env bash
# Checkpoint every worker worktree of this repository, outside the model (costs no tokens).
# The architect starts it ONCE, in the background, from the repository:
#   bash checkpoint-all.sh [minutes=15]
# Every N minutes, in each worktree under <repo>/.worktrees/ or <repo>/.claude/worktrees/ that is on a work branch:
#   - changes are committed as "Checkpoint: auto HH:MM" and the branch is pushed
#     (not pushed once its PR is ready for review, so CI is not re-run; skipped once the PR is merged or closed);
#   - mid-merge and mid-rebase worktrees are left alone.
# Silent except a deduplicated push warning/recovery; a push error does not stop other worktrees.
# It ends, which wakes the architect, only in these cases:
#   - prints "STALL <branch>: ..." when a worktree with no PR has not changed for 45 minutes (once per branch);
#     with CHECKPOINT_STALL_DRAFT=1 also a worktree whose PR is still a draft and has no check running
#     (for workers that open the draft PR early and mark it ready when done: the kit steward's);
#   - prints "LONG <branch>: ..." when CHECKPOINT_LONG_SECS is set and a branch whose PR is not ready (a draft, or none)
#     had its first commit that many seconds ago (once per branch);
#   - prints "OVERDUE #<pr>: ..." when a landing (land.sh) passed its deadline with no result;
#   - a newer copy started, <git-dir>/checkpoint-stop exists, or 24 hours passed (prints nothing).
secs=${CHECKPOINT_SECS:-$(( ${1:-15} * 60 ))}; stall=${CHECKPOINT_STALL_SECS:-2700}; end=$((SECONDS + 86400))
draft=$CHECKPOINT_STALL_DRAFT; long=$CHECKPOINT_LONG_SECS
main=$(git worktree list --porcelain | sed -n '1s/^worktree //p'); [ -n "$main" ] || exit 1
g=$(git -C "$main" rev-parse --absolute-git-dir) || exit 1
echo $$ > "$g/checkpoint-loop.pid"; rm -f "$g/checkpoint-stop"
declare -A last head push_failed
while [ $SECONDS -lt $end ]; do
  t=$((SECONDS + secs))
  for f in "$g"/landing/*; do
    [ -f "$f" ] || continue
    if [ "$(cat "$f")" -lt "$(date +%s)" ]; then rm -f "$f"; echo "OVERDUE #${f##*/}: its landing gave no result; land it again"; exit 0; fi
  done
  while [ $SECONDS -lt $t ]; do
    sleep 20 2>/dev/null || sleep 1
    [ -e "$g/checkpoint-stop" ] && exit 0
    [ "$(cat "$g/checkpoint-loop.pid" 2>/dev/null)" = $$ ] || exit 0
  done
  while read -r w; do
    case "$w" in */.worktrees/*|*/.claude/worktrees/*) ;; *) continue ;; esac
    [ -d "$w" ] || continue
    b=$(git -C "$w" branch --show-current 2>/dev/null)
    case "$b" in ""|main|master) continue ;; esac
    wg=$(git -C "$w" rev-parse --absolute-git-dir 2>/dev/null) || continue
    if [ -e "$wg/MERGE_HEAD" ] || [ -d "$wg/rebase-merge" ] || [ -d "$wg/rebase-apply" ]; then continue; fi
    p=$(cd "$main" && gh pr list --head "$b" --state all --json state,isDraft -q '.[0]|select(.)|.state+" "+(.isDraft|tostring)' 2>/dev/null)
    case "$p" in MERGED*|CLOSED*) continue ;; esac
    h=$(git -C "$w" rev-parse HEAD 2>/dev/null)
    if [ -z "${last[$w]}" ] || [ "$h" != "${head[$w]}" ]; then last[$w]=$SECONDS; head[$w]=$h; fi
    if [ -n "$(git -C "$w" status --porcelain 2>/dev/null)" ]; then
      last[$w]=$SECONDS
      timeout 120 git -C "$w" add -A --ignore-errors >/dev/null 2>&1
      git -C "$w" diff --cached --name-only -z --diff-filter=A | while IFS= read -r -d '' f; do
        if [ -L "$w/$f" ] || [ "$(stat -c %s "$w/$f" 2>/dev/null || echo 0)" -gt 20000000 ]; then git -C "$w" reset -q -- "$f"; fi
      done
      git -C "$w" diff --cached --quiet || git -C "$w" commit -q -m "Checkpoint: auto $(date +%H:%M)" >/dev/null 2>&1
      head[$w]=$(git -C "$w" rev-parse HEAD 2>/dev/null)
    elif [ -z "$p" ] && [ $((SECONDS - last[$w])) -ge "$stall" ] && ! grep -qxF "$b" "$g/checkpoint-stalled" 2>/dev/null; then
      echo "$b" >> "$g/checkpoint-stalled"
      echo "STALL $b: no change for $(( (SECONDS - last[$w]) / 60 )) min and no PR"
      exit 0
    elif [ -n "$draft" ] && [ "$p" = "OPEN true" ] && [ $((SECONDS - last[$w])) -ge "$stall" ] && ! grep -qxF "$b" "$g/checkpoint-stalled" 2>/dev/null \
      && ! (cd "$main" && gh pr checks "$b" --json bucket -q '.[].bucket' 2>/dev/null < /dev/null) | grep -q pending; then
      echo "$b" >> "$g/checkpoint-stalled"
      echo "STALL $b: no change for $(( (SECONDS - last[$w]) / 60 )) min, its PR is still a draft and no check is running"
      exit 0
    fi
    # A worker may commit its own milestone; clean but unpublished commits still need checkpointing.
    if [ "$p" != "OPEN false" ]; then
      upstream=$(git -C "$w" rev-parse --abbrev-ref --symbolic-full-name "@{upstream}" 2>/dev/null)
      base=${upstream:-origin/$b}
      if [ -z "$upstream" ] && ! git -C "$w" rev-parse --verify --quiet "$base" >/dev/null 2>&1; then base=origin/main; fi
      ahead=$(git -C "$w" rev-list --count "$base..HEAD" 2>/dev/null)
      if [[ "$ahead" =~ ^[0-9]+$ ]] && [ "$ahead" -gt 0 ]; then
        if git -C "$w" push -q -u origin "$b" >/dev/null 2>&1; then
          [ -n "${push_failed[$w]}" ] && echo "CHECKPOINT RECOVERED $b: committed work pushed"
          unset 'push_failed[$w]'
        elif [ -z "${push_failed[$w]}" ]; then
          push_failed[$w]=1
          echo "CHECKPOINT WARNING $b: could not push committed work; work is preserved locally, watchdog continues and retries next checkpoint"
        fi
      fi
    fi
    if [ -n "$long" ] && { [ -z "$p" ] || [ "$p" = "OPEN true" ]; } && ! grep -qxF "$b" "$g/checkpoint-long" 2>/dev/null; then
      f=$(git -C "$w" log --reverse --format=%ct origin/main..HEAD 2>/dev/null | head -1)
      if [ -n "$f" ] && [ $(( $(date +%s) - f )) -ge "$long" ]; then
        echo "$b" >> "$g/checkpoint-long"
        echo "LONG $b: first commit $(( ($(date +%s) - f) / 60 )) min ago and its PR is not ready; look once, then stop it or let it finish"
        exit 0
      fi
    fi
  done < <(git -C "$main" worktree list --porcelain | sed -n 's/^worktree //p')
done
