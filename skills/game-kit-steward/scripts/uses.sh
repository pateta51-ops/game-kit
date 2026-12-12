#!/usr/bin/env bash
# Find every place in the owner's games, worktrees, and installed harness skills that names a tool, binary, or kit part.
# Usage: bash uses.sh <name> [<name>...]
shopt -s nullglob
root=${USES_ROOT:-C:/projects}
[ $# -gt 0 ] || { echo "usage: uses.sh <name> [<name>...]"; exit 2; }
for name in "$@"; do
  echo "== $name"
  found=0
  for g in "$root"/*; do
    [ -e "$g/.git" ] || continue
    f=$(git -C "$g" grep -Iil -F --untracked -e "$name" -- . ':!kit' ':!*/kit' ':!node_modules' ':!*/node_modules' ':!*.lock' ':!package-lock.json' 2>/dev/null)
    if [ -n "$f" ]; then
      found=1
      echo "$(basename "$g"): $(echo "$f" | wc -l) file(s)"
      echo "$f" | head -8 | sed 's/^/    /'
      [ "$(echo "$f" | wc -l)" -gt 8 ] && echo "    ..."
    fi
    # Also scan linked worktrees (fixes K3)
    while read -r wt; do
      [ -d "$wt" ] && [ "$wt" != "$g" ] || continue
      wf=$(git -C "$wt" grep -Iil -F --untracked -e "$name" -- . ':!kit' ':!*/kit' ':!node_modules' ':!*/node_modules' ':!*.lock' ':!package-lock.json' 2>/dev/null)
      if [ -n "$wf" ]; then
        found=1
        echo "$(basename "$g") [worktree $(basename "$wt")]: $(echo "$wf" | wc -l) file(s)"
        echo "$wf" | head -8 | sed 's/^/    /'
      fi
    done < <(git -C "$g" worktree list --porcelain 2>/dev/null | sed -n 's/^worktree //p' | tail -n +2)
  done
  for target in "$HOME/.gemini/config/plugins/claude-skills" "$HOME/.claude" "$root/_skills/opencode"; do
    [ -d "$target" ] || continue
    f=$(grep -rIil -F -e "$name" "$target" 2>/dev/null | grep -vE '(\.git|node_modules|\.trash|projects/)')
    if [ -n "$f" ]; then
      found=1
      echo "$target: $(echo "$f" | wc -l) file(s)"
      echo "$f" | head -8 | sed 's/^/    /'
    fi
  done
  [ "$found" = 0 ] && echo "  (none found in $root/*, linked worktrees, ~/.gemini/config/plugins/claude-skills, ~/.claude, or _skills/opencode)"
done
