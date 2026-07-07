# Velocity — VPS Üretim Dağıtımı (Docker + GitHub Actions)

Bu depo `main`'e her push'ta imajı build edip GHCR'a atar, sunucuya SSH ile bağlanıp
migration + servisleri günceller. Postgres, Redis, web ve worker **tek imajdan** çalışır.

## Mimari
```
GitHub push (main)
  → Actions: docker build → GHCR push
  → SSH: compose pull → migrate → up -d
Sunucu (VPS):
  nginx (443/TLS) → 127.0.0.1:3100 (web) ─┐
                                          ├─ postgres  (iç ağ, port yok)
                          worker ─────────┤─ redis     (iç ağ, port yok)
                                          └─ uploads volume
```
Çok kiracılı **RLS güvende**: bağlantı süper-kullanıcı olsa da `withTenant` her işlemde
`SET LOCAL ROLE velocity_app` (NOBYPASSRLS) yapar → tenant izolasyonu korunur.

---

## 1) Sunucu ön koşulları (tek sefer)
Docker + Compose plugin zaten var. Kullanıcı docker grubunda olsun:
```bash
sudo usermod -aG docker $USER    # sonra yeniden giriş
mkdir -p ~/velocity
```

## 2) GitHub secrets (repo → Settings → Secrets → Actions)
| Secret | Değer |
|---|---|
| `SSH_HOST` | `109.207.175.168` |
| `SSH_USER` | sunucu kullanıcı adın |
| `SSH_KEY` | özel SSH anahtarı (bu kullanıcı için `authorized_keys`'te public'i olan) |
| `GHCR_PAT` | GitHub PAT — **read:packages** yetkili (sunucunun GHCR'dan pull'u için) |

> `GITHUB_TOKEN` build/push için otomatik yeterli; sunucudaki `docker pull` için `GHCR_PAT` gerekir.

## 3) Sunucuda `.env` oluştur (tek sefer)
`.env.production.example`'ı `~/velocity/.env` olarak kopyala ve doldur:
```bash
# örnek şablonu repodan al ya da elle yaz
nano ~/velocity/.env
```
Anahtar üret:
```bash
openssl rand -base64 32   # ENCRYPTION_KEY için
openssl rand -base64 32   # AUTH_SECRET için
```
- `POSTGRES_PASSWORD` ile `DATABASE_URL` içindeki şifre **AYNI** olmalı.
- `APP_URL/BASE_URL/PUBLIC_APP_URL` = `https://alanadi.com`.
- `AUTH_TRUST_HOST=true` (nginx arkasında zorunlu).

## 4) DNS + nginx + TLS
- Alan adının **A kaydı** → `109.207.175.168` (www için de).
- `deploy/nginx.conf.example`'ı `/etc/nginx/sites-available/velocity`'e koy, alan adını yaz:
```bash
sudo ln -s /etc/nginx/sites-available/velocity /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d alanadi.com -d www.alanadi.com
```

## 5) İlk deploy
- **Otomatik:** `main`'e push et → Actions çalışır.
- **Elle (ilk kez sunucuda test):**
```bash
cd ~/velocity
echo "$GHCR_PAT" | docker login ghcr.io -u KULLANICI --password-stdin
export IMAGE=ghcr.io/kullanici/velocity:latest
docker compose -f docker-compose.prod.yml pull
docker compose -f docker-compose.prod.yml run --rm migrate
docker compose -f docker-compose.prod.yml up -d postgres redis web worker
```

## 6) İlk kullanıcı
- `https://alanadi.com/register` (Kayıt) sayfasından ilk tenant + sahip hesabı oluştur.
- Platform admin gerekiyorsa DB'de o kullanıcının `is_platform_admin=true` yap:
```bash
docker compose -f docker-compose.prod.yml exec postgres \
  psql -U velocity -d velocity -c "update users set is_platform_admin=true where email='sen@ornek.com';"
```

---

## Bakım
- **Loglar:** `docker compose -f docker-compose.prod.yml logs -f web worker`
- **Yeniden başlat:** `docker compose -f docker-compose.prod.yml restart web worker`
- **Yedek (günlük cron):**
```bash
docker compose -f docker-compose.prod.yml exec -T postgres pg_dump -U velocity velocity | gzip > ~/backups/velocity-$(date +%F).sql.gz
```
- **Görseller** `uploads` volume'unda; yedeklemeye onu da ekle: `docker run --rm -v velocity_uploads:/u -v ~/backups:/b alpine tar czf /b/uploads-$(date +%F).tgz -C /u .`

## Kaynak notu (8GB / 4core, AI search ile ortak)
- `next build` tek seferde **2–4 GB RAM** ister → build'i **GitHub Actions'ta** yaptığımız için sunucuda build yok, OOM riski yok. ✅
- Çalışma anında Velocity ~1.5–2.5 GB (feed/tarama tepe 3–4 GB). AI search'e yer kalması için gerekiyorsa **swap** ekle:
```bash
sudo fallocate -l 4G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```
- Worker yükü yüksekse `.env`'de `FEED_WORKER_CONCURRENCY=1` yap.
- Postgres/Redis **dışarı port açmaz** (yalnız iç ağ) — güvenli. Firewall'da yalnız 22/80/443 açık olsun.
