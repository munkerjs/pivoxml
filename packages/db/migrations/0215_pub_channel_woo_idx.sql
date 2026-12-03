-- SEO > Sıralama Takibi / Dizin Durumu: gsc_product_pages ↔ msc_publications eşleşmesi (channel_id + woo_product_id) dizinsizdi →
-- Lider'de (23k ürün × 41k yayın) 2+ dk. Bu dizinle 76 ms (2026-12-03 canlıda BEGIN…ROLLBACK ile ölçüldü). Küçük tablo, kısa kilit.
CREATE INDEX IF NOT EXISTS msc_publications_channel_woo_pub_idx ON msc_publications (channel_id, woo_product_id) WHERE status = 'published';
