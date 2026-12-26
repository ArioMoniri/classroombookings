#!/usr/bin/env bash
# The fast checks of the pod's first gate (pod-ci/gates/validate.sh) before a push to a deploy branch: one stale
# generated file there stops the whole run after half a minute. Regenerates, then checks. About 40 s.
#   scripts/dev/prepush.sh          regenerate and check; exit 1 when something is left to commit or red
set -uo pipefail
cd "$(git rev-parse --show-toplevel)" || exit 2
py="smartsched/backend/.venv/bin/python"
rc=0
step() { echo "== $1"; shift; "$@" > /tmp/prepush.$$ 2>&1 || { rc=1; tail -n 15 /tmp/prepush.$$; echo "RED: $1"; }; }
[ -x "$py" ] && step "CRBS language files" env -C smartsched/backend PYTHONPATH=. .venv/bin/python -m tools.crbs_lang_import
# only when stale: every sync stamps the current commit, so syncing each time would never leave a clean tree
python3 -I scripts/docs/sync_docs.py --check >/dev/null 2>&1 || step "generated docs" python3 -I scripts/docs/sync_docs.py
step "generated docs, check" python3 -I scripts/docs/sync_docs.py --check
step "docs generator tests" python3 -I -m unittest discover -s scripts/docs/tests
step "README links and media" python3 -I scripts/record/check_readme.py
step "deploy/validate.sh" bash smartsched/deploy/validate.sh
rm -f /tmp/prepush.$$
left="$(git status --porcelain --untracked-files=no)"
if [ -n "$left" ]; then echo "commit these first:"; echo "$left"; rc=1; fi
[ "$rc" = 0 ] && echo "ready to push"
exit "$rc"
