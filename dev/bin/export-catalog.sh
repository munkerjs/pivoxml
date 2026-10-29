#!/usr/bin/env bash
# Lider kataloğunu (ürün/terim/sayfa/menü + kargo/vergi ayarları) KİŞİSEL VERİ OLMADAN dışa aktarır.
# Sunucuda geçici pm_export DB'si → mysqldump → indir → sunucudaki geçici DB ve dump silinir.
# Kullanıcı, sipariş, yorum, oturum ve options tablosu (whitelist dışı) ASLA alınmaz.
set -euo pipefail
cd "$(dirname "$0")/.."
KEY="$HOME/.ssh/pivo_new"
HOST="root@82.26.86.160"
SRC="lide_liderkirtasiye"
mkdir -p data

ssh -i "$KEY" -o BatchMode=yes "$HOST" "SRC=$SRC bash -s" <<'REMOTE'
set -euo pipefail
q() { mysql -N -e "$1"; }
q "DROP DATABASE IF EXISTS pm_export; CREATE DATABASE pm_export CHARACTER SET utf8mb4;"
copy_all() { q "CREATE TABLE pm_export.$1 LIKE $SRC.$1; INSERT INTO pm_export.$1 SELECT * FROM $SRC.$1;"; }

q "CREATE TABLE pm_export.wpgm_posts LIKE $SRC.wpgm_posts;
   INSERT INTO pm_export.wpgm_posts SELECT * FROM $SRC.wpgm_posts
   WHERE post_type IN ('product','product_variation','page','post','nav_menu_item','cms_block','woodmart_layout','attachment','elementor_library')
     AND post_status IN ('publish','inherit');"
q "CREATE TABLE pm_export.wpgm_postmeta LIKE $SRC.wpgm_postmeta;
   INSERT INTO pm_export.wpgm_postmeta SELECT m.* FROM $SRC.wpgm_postmeta m JOIN pm_export.wpgm_posts p ON p.ID = m.post_id;"
q "CREATE TABLE pm_export.wpgm_term_relationships LIKE $SRC.wpgm_term_relationships;
   INSERT INTO pm_export.wpgm_term_relationships SELECT r.* FROM $SRC.wpgm_term_relationships r JOIN pm_export.wpgm_posts p ON p.ID = r.object_id;"
for t in wpgm_terms wpgm_term_taxonomy wpgm_termmeta wpgm_wc_product_meta_lookup wpgm_wc_product_attributes_lookup \
         wpgm_woocommerce_attribute_taxonomies wpgm_woocommerce_shipping_zones wpgm_woocommerce_shipping_zone_locations \
         wpgm_woocommerce_shipping_zone_methods wpgm_woocommerce_tax_rates wpgm_woocommerce_tax_rate_locations; do
  copy_all "$t"
done
q "CREATE TABLE pm_export.options_whitelist LIKE $SRC.wpgm_options;
   INSERT INTO pm_export.options_whitelist SELECT * FROM $SRC.wpgm_options WHERE option_name IN (
     'woocommerce_currency','woocommerce_currency_pos','woocommerce_price_thousand_sep','woocommerce_price_decimal_sep',
     'woocommerce_price_num_decimals','woocommerce_permalinks','woocommerce_calc_taxes','woocommerce_prices_include_tax',
     'woocommerce_tax_display_shop','woocommerce_tax_display_cart','woocommerce_tax_based_on','woocommerce_shop_page_id',
     'woocommerce_cart_page_id','woocommerce_checkout_page_id','woocommerce_myaccount_page_id','woocommerce_terms_page_id',
     'woocommerce_default_country','woocommerce_specific_allowed_countries','woocommerce_allowed_countries',
     'woocommerce_ship_to_countries','woocommerce_enable_reviews','woocommerce_manage_stock','woocommerce_notify_low_stock_amount',
     'woocommerce_attribute_lookup_enabled','woocommerce_attribute_lookup_direct_updates','woocommerce_hide_out_of_stock_items',
     'woocommerce_catalog_columns','woocommerce_catalog_rows','woocommerce_default_catalog_orderby',
     'page_on_front','show_on_front','page_for_posts','permalink_structure','category_base','tag_base',
     'theme_mods_woodmart-child','product_cat_children','product_brand_children','blogdescription','blogname',
     'woocommerce_bacs_settings','vst_settings','vst_contract_templates','vst_merchant_policy'
   ) OR option_name LIKE 'woocommerce_free_shipping\\_%_settings' OR option_name LIKE 'woocommerce_flat_rate\\_%_settings';"
# vst_merchant içinde token var → whitelist'te değil. bacs_settings banka hesap bilgisi (IBAN) içerebilir → yerelde boşaltılır:
q "UPDATE pm_export.options_whitelist SET option_value='a:2:{s:7:\"enabled\";s:3:\"yes\";s:5:\"title\";s:15:\"Havale / EFT\";}' WHERE option_name='woocommerce_bacs_settings';"
mysqldump --single-transaction --skip-lock-tables pm_export | gzip -1 > /root/pm_export.sql.gz
q "DROP DATABASE pm_export;"
ls -la /root/pm_export.sql.gz
REMOTE

scp -i "$KEY" "$HOST:/root/pm_export.sql.gz" data/pm_export.sql.gz
ssh -i "$KEY" -o BatchMode=yes "$HOST" 'rm -f /root/pm_export.sql.gz'
ls -la data/pm_export.sql.gz
