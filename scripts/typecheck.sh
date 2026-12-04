#!/bin/sh
# Type check: every workspace package that has a tsconfig.json.
# shortcut: the Expo app (mobile) is skipped until it has sources to check; storefront .astro files are
# not type-checked (astro check needs TypeScript 5/6), only its .ts sources.
set -e
fail=0
for cfg in packages/*/tsconfig.json packages/modules/*/tsconfig.json apps/api/tsconfig.json apps/admin/tsconfig.json apps/storefront/tsconfig.json integration-tests/*/tsconfig.json; do
  [ -f "$cfg" ] || continue
  dir=$(dirname "$cfg")
  # Empty skeleton package: tsc reports a "no inputs" error.
  [ -n "$(find "$dir" \( -name "*.ts" -o -name "*.tsx" \) -not -path "*/node_modules/*" | head -1)" ] || continue
  pnpm exec tsc -p "$cfg" || { echo "tip hatası: $cfg"; fail=1; }
done
exit $fail
