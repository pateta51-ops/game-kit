#!/usr/bin/env bash
# Print the "Built new" lines of every game's pull requests merged in the last N days: one call for all games.
# Usage: bash built-new.sh [days, default 3] [folder holding the games, default C:/projects]
shopt -s nullglob
since=$(date -d "-${1:-3} days" +%F); seen=
for l in "${2:-C:/projects}"/*/kit/kit.lock.json; do
  g=$(dirname "$(dirname "$l")"); u=$(git -C "$g" remote get-url origin 2>/dev/null) || continue
  case " $seen " in *" $u "*) continue ;; esac; seen="$seen $u"
  echo "== $(basename "$u" .git)"
  (cd "$g" && gh pr list --state merged --search "merged:>=$since" -L 200 --json number,body -q '.[]|"@@PR \(.number)\n\(.body)"') 2>/dev/null |
    tr -d '\r' | awk '
      /^@@PR /{pr="#"$2; on=0; next}
      tolower($0) ~ /^ *(#+ *)?\**built new\**:?\**$/{on=1; next}
      on && (/^#+ / || /^ *\*\*[^*]+\*\*:? *$/){on=0}
      on && /^ *[-*] /{print pr" "$0}
    '
done
