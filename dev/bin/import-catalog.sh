#!/usr/bin/env bash
# data/pm_export.sql.gz → yerel DB. Kullanıcılar/options (whitelist dışı) korunur.
set -euo pipefail
cd "$(dirname "$0")/.."
source .env
DB() { docker compose exec -T db mariadb -u root -p"$DB_ROOT_PASSWORD" "$DB_NAME" "$@"; }
gunzip -c data/pm_export.sql.gz | DB
DB -e "REPLACE INTO wpgm_options (option_name, option_value, autoload) SELECT option_name, option_value, autoload FROM options_whitelist; DROP TABLE options_whitelist;"
# İçerikteki mutlak site adresleri → yerel (uploads canlıdan .htaccess ile gelir)
DB -e "UPDATE wpgm_posts SET post_content = REPLACE(post_content, 'https://liderkirtasiye.com.tr/wp-content/uploads', 'http://localhost:8090/wp-content/uploads'), post_content = REPLACE(post_content, 'https://liderkirtasiye.com.tr', 'http://localhost:8090');"
DB -e "UPDATE wpgm_postmeta SET meta_value = REPLACE(meta_value, 'https://liderkirtasiye.com.tr', 'http://localhost:8090') WHERE meta_key IN ('_menu_item_url');"
DB -e "SELECT post_type, COUNT(*) FROM wpgm_posts GROUP BY post_type; SELECT COUNT(*) AS kullanici FROM wpgm_users;"
echo "katalog içe aktarıldı"
