#!/usr/bin/env bash
# Günlük prod yedeğini macOS launchd'e kurar (her gece $HOUR:$MINUTE). Mac o saatte uykudaysa uyanınca çalışır;
# tamamen kapalıysa o günkü yedek atlanır. Kaldırmak için: bash scripts/install-daily-backup.sh --remove
set -euo pipefail

LABEL="com.pivoxml.daily-backup"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
HOUR="${HOUR:-3}"
MINUTE="${MINUTE:-30}"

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
  <dict><key>Hour</key><integer>$HOUR</integer><key>Minute</key><integer>$MINUTE</integer></dict>
  <key>StandardOutPath</key><string>$HOME/velocity-backups/launchd.out.log</string>
  <key>StandardErrorPath</key><string>$HOME/velocity-backups/launchd.err.log</string>
  <key>EnvironmentVariables</key>
  <dict><key>PATH</key><string>/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin</string></dict>
</dict>
</plist>
EOF
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "✓ Günlük yedek kuruldu: her gün $(printf '%02d:%02d' "$HOUR" "$MINUTE") → $HOME/velocity-backups"
echo "  Durum: launchctl print gui/$(id -u)/$LABEL | grep -E 'state|last exit'"
