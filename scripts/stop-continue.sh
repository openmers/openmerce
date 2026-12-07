#!/bin/sh
# Stop hook: keep the session going while the local queue (docs/SIRA.md) has open items.
# Escape hatches: create .orkestra/DUR to allow a stop; at most 25 forced continues per session.
input=$(cat)
[ -f .orkestra/DUR ] && exit 0
[ -f docs/SIRA.md ] || exit 0
open=$(grep -c '^[0-9]*\. `-`' docs/SIRA.md)
[ "$open" -gt 0 ] || exit 0
session=$(printf '%s' "$input" | jq -r '.session_id // "x"')
counter="${TMPDIR:-/tmp}/openmers-stop-$session"
n=$(cat "$counter" 2>/dev/null || echo 0)
[ "$n" -lt 25 ] || exit 0
echo $((n + 1)) > "$counter"
next=$(grep -m1 '^[0-9]*\. `-`' docs/SIRA.md)
printf '{"decision":"block","reason":"docs/SIRA.md has %s open items. Next: %s. Continue without asking; stop only if a decision truly needs the user (then ask, or create .orkestra/DUR)."}\n' "$open" "$(printf '%s' "$next" | sed 's/"/\\"/g')"
