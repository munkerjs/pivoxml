#!/usr/bin/env bash
# Duman testi: sayfa türleri 200 (404 beklenen hariç) + debug.log'a tema kaynaklı yeni hata düşmemeli.
set -uo pipefail
cd "$(dirname "$0")/.."
B=http://localhost:8090
docker compose exec -T wp sh -c ': > /var/www/html/wp-content/debug.log'
fail=0
check() { code=$(curl -s -o /dev/null -w "%{http_code}" "$B$1"); if [ "$code" != "$2" ]; then echo "FAIL $1 → $code (beklenen $2)"; fail=1; else echo "ok   $1 → $code"; fi; }
check / 200
check /magaza/ 200
check /kategori/yazici-sarf-malzemeleri/ 200
check "/kategori/yazici-sarf-malzemeleri/?pm_brand=hp&pm_stock=1" 200
check "/kategori/yazici-sarf-malzemeleri/page/2/?pm_partial=1" 200
check /urun/zig-kurecolor-murekkep-kcr-25-821-pale-gray/ 200
check /urun/kraf-asetat-kalemi-ohp-plus-s-290-siyah/ 200
check /cok-satanlar/ 200
check /sepet/ 200
check /hesabim/ 200
check "/?s=kalem&post_type=product" 200
check "/wp-json/pivomart/v1/products?ids=29811" 200
check /yok-boyle-bir-sayfa/ 404
errs=$(docker compose exec -T wp cat /var/www/html/wp-content/debug.log | grep -v "_global_unique_id" | grep -c "pivomart\|themes/pivomart")
if [ "$errs" != "0" ]; then echo "FAIL debug.log'da tema kaynaklı $errs satır:"; docker compose exec -T wp cat /var/www/html/wp-content/debug.log | grep "pivomart" | head -5; fail=1; else echo "ok   debug.log temiz (tema)"; fi
exit $fail
