#!/usr/bin/env bash
# Yerel WordPress'i kurar, Lider'den kopyalanan eklentileri yükler. Bir kez çalıştırılır.
set -euo pipefail
cd "$(dirname "$0")/.."
W=bin/wp.sh
if ! $W core is-installed 2>/dev/null; then
  PW=$(python3 -c 'import secrets;print(secrets.token_urlsafe(15))')
  $W core install --url=http://localhost:8090 --title="Lider (yerel)" --admin_user=pmadmin --admin_password="$PW" --admin_email=dev@localhost.test --skip-email
  printf 'Yerel yönetici: pmadmin\nParola: %s\nAdres: http://localhost:8090/wp-admin\n' "$PW" > .local-admin.txt
fi
# Lider'deki sürümlerle aynı eklentiler (wordpress.org resmi deposundan)
# wordpress.org bu hatta bağlantı başına yavaş → paralel parçalı indirme (bin/pdl.sh), sonra zip'ten kurulum.
mkdir -p data/zips
for z in woocommerce.11.2.1 elementor.4.3.5 wp-seopress.10.3 duracelltomi-google-tag-manager.2.0.6; do
  [ -f "data/zips/$z.zip" ] || bin/pdl.sh "https://downloads.wordpress.org/plugin/$z.zip" "data/zips/$z.zip" 10
  unzip -tq "data/zips/$z.zip" >/dev/null
  $W plugin install "/data/zips/$z.zip" --force
done
# Pivosearch eklentisi (küçük) Lider sunucusundan
if [ ! -d wp-content-src/plugins/pivosearch-woocommerce ]; then
  mkdir -p wp-content-src/plugins
  scp -q -r -i "$HOME/.ssh/pivo_new" root@82.26.86.160:/home/liderkirtasiye.com.tr/public_html/wp-content/plugins/pivosearch-woocommerce wp-content-src/plugins/
fi
docker compose cp wp-content-src/plugins/pivosearch-woocommerce wp:/var/www/html/wp-content/plugins/ >/dev/null
docker compose exec -T wp sh -c 'chown -R www-data:www-data /var/www/html/wp-content/plugins /var/www/html/wp-content/themes 2>/dev/null; mkdir -p /var/www/html/wp-content/uploads && chown www-data:www-data /var/www/html/wp-content/uploads'
docker compose cp uploads-htaccess wp:/var/www/html/wp-content/uploads/.htaccess
$W rewrite structure '/%postname%/' --hard
$W plugin activate woocommerce
echo "kurulum tamam"
