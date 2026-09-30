# Commerce Performance Implementation Plan
Goal: Add approved reporting and opportunities to Velocity WP plugin.
Architecture: Anonymous daily aggregates + short-lived per-session dedupe + reversible Woo order contributions. Separate PHP collector/report modules, existing authenticated admin router, own report UI.
Tech: PHP7.4+, Woo APIs/HPOS, wpdb/dbDelta, vanilla JS, existing WordPress/Velocity styles.
Spec: docs/superpowers/specs/2026-10-01-commerce-performance.md

- [x] Parent: PHP daily aggregate installation, collector + privacy-safe attribution, cart/view/offer integration; meaningful policy/runtime tests.
- [x] Parent: Woo order contribution ledger, status/refund reconciliation, idempotence and currency segregation tests.
- [x] UI implementer: own performance JS/CSS + admin menu/enqueue, filters/tabs/server paging, error/empty states, tests. API contract below.
- [x] Parent: report SQL allowlists and opportunities, schema upgrade/runtime tests + browser QA.
- [x] Review: independent correctness review, fix material findings and rerun relevant tests.
- [ ] Integration: bump0.56.0, build ZIP, release notes, publish with active job checks and verify run/package.

## UI contract
admin POST action=vst_live_admin nonce op=performance, tab=products|sources|coupons|opportunities, from/to=YYYY-MM-DD, include_admin=0|1, search, sort, direction=asc|desc,page. Returns {rows,total,page,pages,from,to,started_at,summary:{views,visitors,adds,carts,orders},currencies:[...],notes:[...]}. Page25. rows include key,label,currency,views,visitors,adds,added_qty,removes,removed_qty,carts,sent,viewed,applied,orders,units,revenue,discount,out_views,cart_rate,order_rate. Product rows additionally product_id,sku,image,url,price (plain formatted text),stock (string), opportunity (string),reason (string). Sources/coupons key,label metrics only. Sorting whitelist views,visitors,adds,carts,orders,revenue,cart_rate,order_rate,removed_qty,sent,viewed,applied. Defaultviews products/sources, sent coupons, views opportunities. Summary non-additive acrosscurrencies revenue omitted. Dates WP timezone, initialcfg.today. Configglobal VSTPerformance={url,nonce,today}. HTML #vst-performance-root. UI owns new assets/performance.js/css and modifications class-vst-live-shopping-admin.php only. Parent owns other PHP.

Validation: 19 JavaScript tests passed; PHP 7.4 policy tests passed; isolated WooCommerce integration verified dedupe, cart delta, status/refund reversals, admin exclusion and abandonment return across days. Browser verified all four tabs and real local checkout coupon funnel (1 sent/viewed/applied/order, TRY90 net revenue/TRY10 discount).
