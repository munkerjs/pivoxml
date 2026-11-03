#!/usr/bin/env bash
# Yerel PivoAffiliate sitesi: WordPress + WooCommerce + Velocity eklentisi + tema + örnek ürünler.
# Kullanım: cd wordpress/pivoaffiliate/dev && docker compose up -d && bash install.sh
set -euo pipefail
cd "$(dirname "$0")"
wp() { docker compose run --rm -T cli "$@"; }

if ! wp core is-installed >/dev/null 2>&1; then
  PASS="$(openssl rand -hex 12)" # (tr|head pipefail'de SIGPIPE ile betiği sessizce öldürür)
  wp core install --url=http://localhost:8092 --title="Kahve Rehberi" --admin_user=admin --admin_password="$PASS" --admin_email=admin@example.test --skip-email
  echo "$PASS" > .local-admin.txt
  echo "Yönetici: admin / (şifre dev/.local-admin.txt — yalnız yerel)"
fi
wp language core install tr_TR --activate >/dev/null 2>&1 || true
wp plugin is-installed woocommerce || wp plugin install woocommerce
wp plugin activate woocommerce velocity-storefront
wp option update blogdescription "Filtre kahve makineleri ve kahve ekipmanı incelemeleri"
wp rewrite structure '/%postname%/' >/dev/null
wp theme activate pivoaffiliate
wp eval-file /var/www/html/wp-content/themes/pivoaffiliate/dev/sample-products.php
echo "✓ http://localhost:8092"
