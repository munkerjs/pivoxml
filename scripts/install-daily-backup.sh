#!/usr/bin/env bash
# Günlük prod yedeğini macOS launchd'e kurar: 03:30'da başlar, tamamlanana kadar 30 dakikada bir yeniden dener.
# Mac uykudaysa ya da kapalıysa yedek, Mac açılınca alınır. Kaldırmak için: bash scripts/install-daily-backup.sh --remove
set -euo pipefail

LABEL="com.pivoxml.daily-backup"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"

launchctl bootout "gui/$(id -u)/$LABEL" >/dev/null 2>&1 || true
if [ "${1:-}" = "--remove" ]; then
  rm -f "$PLIST"
  echo "✓ Günlük yedek kaldırıldı."
  exit 0
fi

mkdir -p "$HOME/Library/LaunchAgents" "$HOME/velocity-backups"
cat >"$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array><string>/bin/bash</string><string>$REPO_ROOT/scripts/daily-backup.sh</string></array>
  <key>StartCalendarInterval</key>
  <dict><key>Hour</key><integer>3</integer><key>Minute</key><integer>30</integer></dict>
  <key>StartInterval</key><integer>1800</integer>
  <key>RunAtLoad</key><true/>
  <key>StandardOutPath</key><string>$HOME/velocity-backups/launchd.out.log</string>
  <key>StandardErrorPath</key><string>$HOME/velocity-backups/launchd.err.log</string>
  <key>EnvironmentVariables</key>
  <dict><key>PATH</key><string>/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin</string></dict>
</dict>
</plist>
EOF
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "✓ Günlük yedek kuruldu: her gün 03:30, alınana kadar 30 dakikada bir → $HOME/velocity-backups"
echo "  Durum: launchctl print gui/$(id -u)/$LABEL | grep -E 'state|last exit'"
