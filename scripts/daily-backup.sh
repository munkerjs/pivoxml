#!/usr/bin/env bash
# Günlük prod yedeği → BU bilgisayar. macOS launchd her gece çalıştırır (kurulum: bash scripts/install-daily-backup.sh).
#   1) Veritabanı: scripts/backup-prod-db.sh (pg_dump -Fc, son $VELOCITY_BACKUP_KEEP tarihli yedek tutulur)
#   2) Yüklenen dosyalar (uploads volume): rsync ile yalnız yeni/değişen dosyalar → $BACKUP_DIR/uploads
#      --delete YOK: sunucuda yanlışlıkla silinen dosya yedekte kalır.
# Hata olursa macOS bildirimi gösterir; ayrıntı $BACKUP_DIR/daily-backup.log.
set -uo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BACKUP_DIR="${VELOCITY_BACKUP_DIR:-$HOME/velocity-backups}"
SSH_KEY="${VELOCITY_SSH_KEY:-$HOME/.ssh/pivoxml_deploy}"
SSH_HOST="${VELOCITY_SSH_HOST:-root@94.138.207.154}"
UPLOADS_SRC="${VELOCITY_UPLOADS_SRC:-/var/lib/docker/volumes/velocity_uploads/_data/}"
LOG="$BACKUP_DIR/daily-backup.log"

mkdir -p "$BACKUP_DIR/uploads"
notify() { /usr/bin/osascript -e "display notification \"$1\" with title \"PivoXML yedek\"" >/dev/null 2>&1 || true; }

{
  echo "===== $(date '+%Y-%m-%d %H:%M:%S') günlük yedek başladı"
  failed=""

  if ! bash "$REPO_ROOT/scripts/backup-prod-db.sh"; then
    failed="veritabanı"
  fi

  echo "→ Yüklenen dosyalar eşitleniyor: $BACKUP_DIR/uploads"
  if rsync -a --partial --timeout=600 -e "ssh -i $SSH_KEY -o BatchMode=yes -o ConnectTimeout=15 -o StrictHostKeyChecking=accept-new" \
      "$SSH_HOST:$UPLOADS_SRC" "$BACKUP_DIR/uploads/"; then
    echo "✓ Dosyalar eşitlendi ($(du -sh "$BACKUP_DIR/uploads" | cut -f1))"
  else
    failed="${failed:+$failed + }dosyalar"
  fi

  if [ -n "$failed" ]; then
    echo "✗ BAŞARISIZ: $failed"
    notify "Günlük yedek alınamadı ($failed). Ayrıntı: $LOG"
    exit 1
  fi
  echo "✓ $(date '+%H:%M:%S') günlük yedek tamam"
} >>"$LOG" 2>&1
