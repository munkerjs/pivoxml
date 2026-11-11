#!/usr/bin/env bash
# Prod veritabanı yedeği → BU bilgisayara ($HOME/velocity-backups).
# Her deploy'da otomatik çalışır (.git/hooks/pre-push → main'e push). Elle de çalışır:
#   bash scripts/backup-prod-db.sh
#
# Format: PostgreSQL custom (-Fc) — sıkıştırılmış + pg_restore ile esnek geri yükleme.
# Geri yükleme örneği (yeni bir sunucuda/lokalde):
#   createdb velocity
#   pg_restore --no-owner --clean --if-exists -d velocity ~/velocity-backups/velocity-latest.dump
#   (RLS politikaları için restore ÖNCESİ 'velocity_app' rolü oluşturulmalı — deploy notlarına bak.)
set -uo pipefail

BACKUP_DIR="${VELOCITY_BACKUP_DIR:-$HOME/velocity-backups}"
SSH_KEY="${VELOCITY_SSH_KEY:-$HOME/.ssh/pivoxml_deploy}"
SSH_HOST="${VELOCITY_SSH_HOST:-root@94.138.207.154}"
PG_CONTAINER="${VELOCITY_PG_CONTAINER:-velocity-postgres-1}"  # konum bağımsız (compose dosyasına gerek yok)
KEEP="${VELOCITY_BACKUP_KEEP:-2}"   # kaç tarihli yedek saklanacak (latest hariç; kullanıcı isteği: en yeni 2)

mkdir -p "$BACKUP_DIR"
TS="$(date +%Y%m%d-%H%M%S)"
OUT="$BACKUP_DIR/velocity-$TS.dump"

echo "→ Prod DB yedeği alınıyor: $OUT"
ssh -i "$SSH_KEY" -o ConnectTimeout=15 -o StrictHostKeyChecking=accept-new "$SSH_HOST" \
  "docker exec $PG_CONTAINER pg_dump -U velocity -d velocity -Fc --no-owner" \
  > "$OUT"
RC=$?

SIZE=$(stat -f%z "$OUT" 2>/dev/null || stat -c%s "$OUT" 2>/dev/null || echo 0)
# Custom-format dump "PGDMP" sihirli baytıyla başlar; boş/hatalı dump'ı SAKLAMA.
MAGIC=$(head -c5 "$OUT" 2>/dev/null || true)
if [ "$RC" -ne 0 ] || [ "${SIZE:-0}" -lt 5000 ] || [ "$MAGIC" != "PGDMP" ]; then
  echo "✗ YEDEK BAŞARISIZ (çıkış=$RC, boyut=${SIZE}B, sihirli='${MAGIC}'). Bozuk dosya siliniyor." >&2
  rm -f "$OUT"
  exit 1
fi

cp -f "$OUT" "$BACKUP_DIR/velocity-latest.dump"
# Rotasyon: en yeni $KEEP tarihli yedeği tut, gerisini sil (velocity-latest.dump korunur).
ls -1t "$BACKUP_DIR"/velocity-2*.dump 2>/dev/null | tail -n +$((KEEP + 1)) | while read -r old; do rm -f "$old"; done

# --- Config/secret yedeği (OPT-IN: VELOCITY_BACKUP_SECRETS=1) ---
# KRİTİK ama HASSAS: .env'deki şifreleme anahtarı olmadan kayıtlı kanal kimlikleri çözülemez →
# DB yedeği tek başına felakette YETMEZ. Ama .env production sırları içerir; her deploy'da diske
# düz-metin saçmak istemeyebilirsin. Bu yüzden VARSAYILAN KAPALI. Açarsan Mac'te FileVault ŞART.
# En güvenli alternatif: .env'i bir kez parola yöneticisine (1Password/Bitwarden) koy — nadiren değişir.
if [ "${VELOCITY_BACKUP_SECRETS:-0}" = "1" ]; then
  CFG_DIR="$BACKUP_DIR/config"; mkdir -p "$CFG_DIR"; chmod 700 "$CFG_DIR"
  if ssh -i "$SSH_KEY" -o ConnectTimeout=15 "$SSH_HOST" 'cat /root/velocity/.env' > "$CFG_DIR/prod.env.tmp" 2>/dev/null && [ -s "$CFG_DIR/prod.env.tmp" ]; then
    mv -f "$CFG_DIR/prod.env.tmp" "$CFG_DIR/prod.env"; chmod 600 "$CFG_DIR/prod.env"
    echo "✓ Secret yedeği: $CFG_DIR/prod.env (600) — FileVault açık olduğundan emin ol"
  else
    rm -f "$CFG_DIR/prod.env.tmp"; echo "⚠ .env alınamadı — secret yedeği atlandı" >&2
  fi
  ssh -i "$SSH_KEY" -o ConnectTimeout=15 "$SSH_HOST" 'cat /root/velocity/docker-compose.prod.yml' > "$CFG_DIR/docker-compose.prod.yml" 2>/dev/null || true
fi

echo "✓ Yedek alındı: $OUT ($(du -h "$OUT" | cut -f1)) → velocity-latest.dump güncellendi"
echo "  Toplam yedek: $(ls -1 "$BACKUP_DIR"/velocity-2*.dump 2>/dev/null | wc -l | tr -d ' ') dosya, dizin: $BACKUP_DIR"
