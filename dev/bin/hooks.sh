#!/usr/bin/env bash
# Kanca denetimi: standart WooCommerce kancaları sayfada beklenen sırayla çalışıyor mu? (spec 6A)
set -uo pipefail
B=http://localhost:8090
fail=0
expect() { # url, kanca listesi (sıralı)
  local url=$1; shift
  local got; got=$(curl -s "$B$url$( [[ $url == *\?* ]] && echo '&' || echo '?' )pm_audit=1" | grep -o '<!--hook:[a-z_]*-->' | sed 's/<!--hook:\(.*\)-->/\1/' | awk '!seen[$0]++')
  local prev=0
  for h in "$@"; do
    local n; n=$(printf "%s\n" "$got" | grep -n -x "$h" | head -1 | cut -d: -f1)
    if [ -z "$n" ]; then echo "FAIL $url: $h çalışmadı"; fail=1; continue; fi
    if [ "$n" -lt "$prev" ]; then echo "FAIL $url: $h sırası bozuk"; fail=1; fi
    prev=$n
  done
  echo "ok   $url ($(printf "%s\n" "$got" | wc -l | tr -d ' ') kanca)"
}
expect /urun/zig-kurecolor-murekkep-kcr-25-821-pale-gray/ wp_body_open woocommerce_before_main_content woocommerce_before_single_product woocommerce_before_single_product_summary woocommerce_single_product_summary woocommerce_before_add_to_cart_form woocommerce_before_add_to_cart_button woocommerce_after_add_to_cart_button woocommerce_after_add_to_cart_form woocommerce_product_meta_start woocommerce_product_meta_end woocommerce_after_single_product_summary woocommerce_after_single_product woocommerce_after_main_content
expect /kategori/yazici-sarf-malzemeleri/ wp_body_open woocommerce_before_main_content woocommerce_archive_description woocommerce_before_shop_loop woocommerce_before_shop_loop_item woocommerce_before_shop_loop_item_title woocommerce_shop_loop_item_title woocommerce_after_shop_loop_item_title woocommerce_after_shop_loop_item woocommerce_after_shop_loop woocommerce_after_main_content
expect / wp_body_open woocommerce_before_shop_loop_item woocommerce_after_shop_loop_item
exit $fail
