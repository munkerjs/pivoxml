# Pivomart — Teslim özeti (01.11.2026)

Pivomart teması bu sürümle **PivoXML ekibine** devredildi. Bundan sonraki geliştirme, canlıya alma ve destek
PivoXML tarafındadır.

## Teslim edilen sürüm

- **Pivomart 0.2.23** (ana tema) + **Pivomart Child 1.0.0** (alt tema).
- liderkirtasiye.com.tr'de bu sürüm canlı; **etkin tema alt tema** (`pivomart-child`).
- faksfotokopi.com: mağaza sahibi zip ile kuruyor/güncelliyor (sunucu erişimi yok, paylaşımlı hosting).
- Depo son commit'i = Lider'de çalışan kod. Birim testleri 300/300, duman testi temiz (01.11.2026).

## Paket içeriği (`paket/teslim-0.2.23/`)

| Dosya | Açıklama |
|---|---|
| `pivomart-0.2.23.zip` | Ana tema (WordPress'e yüklenecek) |
| `pivomart-child-1.0.0.zip` | Alt tema (etkinleştirilecek olan) |
| `pivomart-kaynak-0.2.23.zip` | Kaynak + `pivomart.bundle` (git geçmişiyle tam depo) |
| `pivomart-ayarlar-lider-yapisi-faksfotokopi.json` | Lider yapısını başka siteye aktaran ayar yedeği |
| `GELISTIRICI-REHBERI.md` | Mimari, komutlar, canlıya alma, kurallar, açık işler — **ilk okunacak** |
| `pivoxml-entegrasyon.md` | PivoXML veri sözleşmesi, kanca öncelikleri, sürüm notları, PivoXML'den beklenenler |

## Yeni sitede kurulum (kısa)

1. Görünüm → Temalar → Yükle: önce `pivomart-0.2.23.zip`, sonra `pivomart-child-1.0.0.zip`.
2. **Pivomart Child**'ı etkinleştir (menü, logo, Ek CSS ana temadan bir kez devralınır).
3. Pivomart → Yedekle / taşı ile ayar dosyasını içe aktar (gerekirse), Pivomart → Önbelleği temizle.

Güncellemede yalnız ana tema (`pivomart`) değiştirilir; **alt temaya dokunulmaz** (mağaza sahibinin kendi kodu).

## Devralan ekibin bilmesi gerekenler

- Kurallar ve yasaklar: `CLAUDE.md` + rehber §9 (güvenlik, Merchant/yasal fiyat, tek kaynak, hız, kancaları koru,
  mevcut siteleri bozma).
- Canlıya alma yalnız mağaza sahibi açıkça istediğinde. Lider sunucusunda `uploads/elementor/css` ve LiteSpeed
  `cachedata` elle silinmez; Woodmart ayarlarına dokunulmaz (geri dönüş yolu).
- Sipariş otomatik iptali: "Ödeme bekliyor" → WooCommerce (Action Scheduler); "Beklemede" havale → tema
  (`cart.bacs_cancel_days`, Lider'de 3 gün). Ayrıntı `pivoxml-entegrasyon.md` §9 "Teslim".
- Açık işler listesi: rehber §10.
