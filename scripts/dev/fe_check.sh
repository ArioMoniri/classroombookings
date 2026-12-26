#!/usr/bin/env bash
# fe_check.sh [checkout]: type check, linter and design check of the frontend, side by side, with caches that
# survive between runs and are shared between worktrees of this repository. A cold run takes about 3 minutes,
# a repeat about 15 seconds. The pod CI does not use these caches, so it stays the independent check.
set -uo pipefail
root=$(git -C "${1:-.}" rev-parse --show-toplevel) || exit 2
cd "$root/smartsched/frontend" || exit 2
seed="$(realpath node_modules)/.cache/fe-check"; mkdir -p "$seed" .next/cache
# Type check: the saved state holds relative paths, so it only fits checkouts at the same place relative to node_modules.
ts=tsconfig.tsbuildinfo; key="$seed/ts-$(realpath --relative-to=. "$(realpath node_modules)" | tr '/.' '__')"
[ -s "$ts" ] || cp "$key" "$ts" 2>/dev/null
# Linter: results are keyed by file path plus a hash of the file's content; "@ROOT@" stands for the checkout.
es=.next/cache/eslintcache
[ -s "$es" ] || { [ -s "$seed/eslint" ] && sed "s#@ROOT@#$root#g" "$seed/eslint" > "$es"; }
save() { cp "$1" "$2.$$" && mv "$2.$$" "$2"; }

node --max-old-space-size=3072 node_modules/typescript/bin/tsc --noEmit --incremental > .next/cache/tsc.log 2>&1 & t=$!
node --max-old-space-size=2048 node_modules/eslint/bin/eslint.js . --cache --cache-strategy content --cache-location "$es" > .next/cache/eslint.log 2>&1 & e=$!
node scripts/check-design.mjs > .next/cache/design.log 2>&1; d=$?
wait $t; t=$?; wait $e; e=$?
[ $t = 0 ] && save "$ts" "$key"
[ $e = 0 ] && sed "s#$root#@ROOT@#g" "$es" > "$es.seed" && save "$es.seed" "$seed/eslint"
[ $t = 0 ] || cat .next/cache/tsc.log; [ $e = 0 ] || cat .next/cache/eslint.log; [ $d = 0 ] || cat .next/cache/design.log
echo "tsc $t, eslint $e, design $d (${SECONDS}s)"
[ $((t + e + d)) = 0 ]
