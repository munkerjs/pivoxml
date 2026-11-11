#!/usr/bin/env bash
# Günlük prod yedeği → BU bilgisayar. macOS launchd 03:30'da ve her 30 dakikada bir çalıştırır
# (kurulum: bash scripts/install-daily-backup.sh). O günün yedeği tamamsa hiçbir şey yapmaz; değilse dener.
# Mac uykudayken bağlantı kopabilir: başarısız kısım sonraki turda, en geç Mac açılınca alınır.
#   1) Veritabanı: scripts/backup-prod-db.sh (pg_dump -Fc). Gece yedeği ayrıca daily/ altında en yeni 2 tane tutulur:
#      velocity-2*.dump rotasyonu yayın yedekleriyle ortaktır, yoğun yayın günü eski gece yedeklerini silerdi.
#   2) Yüklenen dosyalar (uploads volume): rsync ile yalnız yeni/değişen dosyalar → $BACKUP_DIR/uploads
#      --delete YOK: sunucuda yanlışlıkla silinen dosya yedekte kalır.
# Yayın sürerken beklenir: pg_dump'ın kilidi migrate adımını kilitler, deploy'u kırar (2026-10-20 olayı).
# Saat 10'a kadar alınamadıysa günde bir macOS bildirimi gösterir; ayrıntı $BACKUP_DIR/daily-backup.log.
set -uo pipefail

# Uyku önleme: görev sürerken Mac uyumasın (-s yalnız prize takılıyken geçerlidir).
if [ -z "${PIVOXML_BACKUP_AWAKE:-}" ] && command -v caffeinate >/dev/null 2>&1; then
  PIVOXML_BACKUP_AWAKE=1 exec caffeinate -i -s /bin/bash "$0" "$@"
fi

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BACKUP_DIR="${VELOCITY_BACKUP_DIR:-$HOME/velocity-backups}"
SSH_KEY="${VELOCITY_SSH_KEY:-$HOME/.ssh/pivoxml_deploy}"
SSH_HOST="${VELOCITY_SSH_HOST:-root@94.138.207.154}"
UPLOADS_SRC="${VELOCITY_UPLOADS_SRC:-/var/lib/docker/volumes/velocity_uploads/_data/}"
DAILY_KEEP="${VELOCITY_DAILY_KEEP:-2}"   # en yeni 2 gece yedeği (bugün + dün); başarısız gecede eskiler silinmez
LOG="$BACKUP_DIR/daily-backup.log"
NOW="${VELOCITY_NOW_EPOCH:-$(date +%s)}"
# Yedek günü 03:30'da başlar: 3,5 saat geri alınınca bulunan tarih. Gece 02:00'de hâlâ dünün yedeği aranır.
TARGET="$(date -r $((NOW - 12600)) +%F)"
HOUR="$(date -r "$NOW" +%-H)"
DB_STAMP="$BACKUP_DIR/.daily-db-ok"
FILES_STAMP="$BACKUP_DIR/.daily-files-ok"
NOTE_STAMP="$BACKUP_DIR/.daily-notified"

mkdir -p "$BACKUP_DIR/uploads" "$BACKUP_DIR/daily"
notify() { /usr/bin/osascript -e "display notification \"$1\" with title \"PivoXML yedek\"" >/dev/null 2>&1 || true; }
is_done() { [ "$(cat "$1" 2>/dev/null)" = "$TARGET" ]; }

is_done "$DB_STAMP" && is_done "$FILES_STAMP" && exit 0

{
  # Başarısız deneme: gün içinde hâlâ alınamadıysa bir kez haber ver.
  give_up() {
    echo "✗ $(date '+%H:%M:%S') alınamadı: $1 — sonraki turda yeniden denenecek"
    if [ "$HOUR" -ge 10 ] && ! is_done "$NOTE_STAMP"; then
      notify "Bugünkü yedek hâlâ alınamadı ($1). Ayrıntı: $LOG"
      echo "$TARGET" >"$NOTE_STAMP"
    fi
    exit 1
  }

  echo "===== $(date '+%Y-%m-%d %H:%M:%S') günlük yedek denemesi ($TARGET)"

  if ! ssh -i "$SSH_KEY" -o BatchMode=yes -o ConnectTimeout=15 -o StrictHostKeyChecking=accept-new "$SSH_HOST" true 2>/dev/null; then
    give_up "sunucuya bağlanılamadı"
  fi

  # gh çalışmazsa (ağ, oturum) yedek engellenmez: yedeğin alınması daha önemli.
  active="$(cd "$REPO_ROOT" && gh run list --branch main --limit 5 --json status --jq '[.[] | select(.status != "completed")] | length' 2>/dev/null || echo 0)"
  if [ "${active:-0}" != "0" ] || pgrep -f "scripts/backup-prod-db.sh" >/dev/null 2>&1; then
    echo "… yayın ya da başka bir yedek sürüyor, sonraki tura bırakıldı"
    exit 0
  fi

  failed=""

  if ! is_done "$DB_STAMP"; then
    if bash "$REPO_ROOT/scripts/backup-prod-db.sh"; then
      dated="$(ls -1t "$BACKUP_DIR"/velocity-2*.dump 2>/dev/null | head -1)"
      # Sabit bağlantı: ayrı yer kaplamaz, ana klasörün rotasyonu silse de dosya burada kalır.
      if [ -n "$dated" ] && ln -f "$dated" "$BACKUP_DIR/daily/velocity-$TARGET.dump"; then
        ls -1t "$BACKUP_DIR"/daily/velocity-*.dump 2>/dev/null | tail -n +$((DAILY_KEEP + 1)) | while read -r old; do rm -f "$old"; done
        echo "$TARGET" >"$DB_STAMP"
      else
        failed="veritabanı"
      fi
    else
      failed="veritabanı"
    fi
  fi

  if ! is_done "$FILES_STAMP"; then
    echo "→ Yüklenen dosyalar eşitleniyor: $BACKUP_DIR/uploads"
    if rsync -a --partial --timeout=600 -e "ssh -i $SSH_KEY -o BatchMode=yes -o ConnectTimeout=15 -o ServerAliveInterval=30 -o StrictHostKeyChecking=accept-new" \
        "$SSH_HOST:$UPLOADS_SRC" "$BACKUP_DIR/uploads/"; then
      echo "✓ Dosyalar eşitlendi ($(du -sh "$BACKUP_DIR/uploads" | cut -f1))"
      echo "$TARGET" >"$FILES_STAMP"
    else
      failed="${failed:+$failed + }dosyalar"
    fi
  fi

  [ -n "$failed" ] && give_up "$failed"
  echo "✓ $(date '+%H:%M:%S') günlük yedek tamam"
} >>"$LOG" 2>&1
