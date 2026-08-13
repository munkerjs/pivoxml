-- Kargo firmasına "takip URL şablonu" ({tracking} yer tutuculu). Sipariş kargolanınca
-- url = template.replace('{tracking}', takip_no) hesaplanıp Woo'ya _vst_tracking_url olarak yazılır.
ALTER TABLE shipping_carriers ADD COLUMN IF NOT EXISTS tracking_url_template text NOT NULL DEFAULT '';
