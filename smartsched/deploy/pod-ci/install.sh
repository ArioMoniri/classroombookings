#!/usr/bin/env bash
# Install / upgrade pod CI on the SmartSched pod (root). Called by pod-bootstrap.sh on first boot and by
# smartsched-ci-update.service after every successful deploy (--upgrade).
#   install.sh [--no-start] [--upgrade]
# Creates the smartsched-ci system user (docker group), /var/lib/smartsched-ci (SQLite state, logs,
# caches), copies podci/ + gates/ to /opt/smartsched-ci (atomic swap), installs the systemd units and
# writes /etc/smartsched-ci/ci.env once (from ci.env.example + SMARTSCHED_* values of the user-data).
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
NO_START=0
UPGRADE=0
for arg in "$@"; do
  case "$arg" in
    --no-start) NO_START=1 ;;
    --upgrade) UPGRADE=1 ;;
    *) echo "unknown flag $arg" >&2; exit 2 ;;
  esac
done
[[ $EUID -eq 0 ]] || { echo "install.sh must run as root" >&2; exit 1; }
CI_USER=smartsched-ci
STATE=/var/lib/smartsched-ci
DEST=/opt/smartsched-ci
CONF=/etc/smartsched-ci/ci.env

getent group docker >/dev/null || groupadd --system docker
if ! id "$CI_USER" >/dev/null 2>&1; then
  useradd --system --home-dir "$STATE" --shell /usr/sbin/nologin --user-group --groups docker "$CI_USER"
fi
install -d -o "$CI_USER" -g "$CI_USER" -m 750 "$STATE" "$STATE/logs" "$STATE/work" "$STATE/cache" "$STATE/backups"
# backup.sh's success metric, read by Alloy in the observability profile (SmartSchedBackupStale)
install -d -o "$CI_USER" -g "$CI_USER" -m 755 /var/lib/smartsched /var/lib/smartsched/textfile
# One install at a time: smartsched-ci-update.service runs this script too.
exec 9>/run/smartsched-ci-install.lock
flock 9
# Create the signal files only when missing: touching update-request fires smartsched-ci-update.path, which
# started a second install that deleted this one's staging directory mid-copy (owner refresh 2026-10-18).
for f in queue-signal update-request; do
  [[ -e "$STATE/$f" ]] || install -o "$CI_USER" -g "$CI_USER" -m 644 /dev/null "$STATE/$f"
done

# Code: atomic directory swap so a running worker never sees a half-copied tree.
STAGE="$(mktemp -d "$DEST.new.XXXXXX")"
trap 'rm -rf "$STAGE"' EXIT
chmod 755 "$STAGE"
cp -r "$HERE/podci" "$HERE/gates" "$STAGE/"
find "$STAGE" -name '__pycache__' -prune -exec rm -rf {} +
chmod 755 "$STAGE"/gates/*.sh
# Replace the contents in place, keeping the directory itself: a worker started from $DEST (WorkingDirectory)
# would otherwise lose its cwd mid-run ("Unable to read current working directory", pod runs #60/#61).
if [[ -d "$DEST" ]]; then
  find "$DEST" -mindepth 1 -maxdepth 1 -exec rm -rf {} +
  cp -a "$STAGE"/. "$DEST"/
else
  mv "$STAGE" "$DEST"
fi

# Config: written once; later edits on the pod are kept.
if [[ ! -f "$CONF" ]]; then
  install -d -m 755 "$(dirname "$CONF")"
  cp "$HERE/ci.env.example" "$CONF"
  set_conf() { [[ -n "$2" ]] && sed -i "s|^$1=.*|$1=$2|" "$CONF"; return 0; }
  set_conf PODCI_REPO "${SMARTSCHED_REPO:-}"
  set_conf PODCI_BRANCHES "${SMARTSCHED_CI_BRANCHES:-}"
  set_conf PODCI_DEPLOY_BRANCH "${SMARTSCHED_DEPLOY_BRANCH:-}"
  set_conf PODCI_SSM_PREFIX "${SMARTSCHED_SSM_PREFIX:-}"
  set_conf PODCI_IDLE_ALARM "${SMARTSCHED_IDLE_ALARM:-}"
  set_conf PODCI_IDLE_MINUTES "${SMARTSCHED_IDLE_MINUTES:-}"
  set_conf PODCI_IDLE_CPU "${SMARTSCHED_IDLE_CPU:-}"
  if [[ -n "${SMARTSCHED_PANEL_DOMAIN:-}" ]]; then set_conf PODCI_PUBLIC_URL "https://${SMARTSCHED_PANEL_DOMAIN}"; fi
  chmod 644 "$CONF"
fi

install -m 644 "$HERE"/systemd/*.service "$HERE"/systemd/*.timer "$HERE"/systemd/*.path /etc/systemd/system/
systemctl daemon-reload
# Ubuntu's automatic security updates stay on, but their restart helper must not stop a running CI run: on 2026-12-26
# 06:35:18 a libexpat1 update made needrestart end the worker 36 minutes into run #256. The worker is started anew for
# every queue activation (at most 5 minutes apart when idle), so it picks up an updated library by itself.
install -d -m 755 /etc/needrestart/conf.d
cat > /etc/needrestart/conf.d/smartsched-ci.conf <<'NEEDRESTART'
# written by smartsched/deploy/pod-ci/install.sh
$nrconf{override_rc}{qr(^smartsched-ci-worker\.service$)} = 0;
NEEDRESTART
if [[ $NO_START -eq 0 ]]; then
  systemctl enable --now smartsched-ci-web.service smartsched-ci-poll.timer smartsched-ci-worker.timer \
    smartsched-ci-worker.path smartsched-ci-update.path smartsched-upload-purge.timer smartsched-backup.timer
  # boot: the last good app stack comes back (gates/stack-up.sh; compose restart policies cover the rest)
  systemctl enable smartsched-stack.service
  if [[ $UPGRADE -eq 1 ]]; then systemctl restart smartsched-ci-web.service; fi
fi
echo "pod CI installed in $DEST (state $STATE, config $CONF)"
