#!/bin/sh
# Run after building: package/app output sizes (largest first). Watch for the Workers bundle limit.
# API gate: measured 3,518,169 bytes (3.4 MB); 1.5x rounded up to a whole MB = 6 MB.
# The Workers paid limit is 10 MB compressed, so the API bundle stays well under it.
API_BUNDLE_MAX_MB=6

for d in apps/*/dist apps/*/build packages/*/dist packages/*/*/dist; do
  [ -d "$d" ] && echo "$(du -sh "$d" | cut -f1) - $d"
done | sort -hr

file=apps/api/dist/server.js
if [ -f "$file" ]; then
  bytes=$(wc -c < "$file" | tr -d ' ')
  max=$((API_BUNDLE_MAX_MB * 1024 * 1024))
  echo "api bundle: $bytes bytes (limit ${API_BUNDLE_MAX_MB} MB)"
  if [ "$bytes" -gt "$max" ]; then
    echo "FAIL: $file exceeds ${API_BUNDLE_MAX_MB} MB ($bytes > $max bytes)" >&2
    exit 1
  fi
fi
