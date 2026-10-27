# Aksel (Printpen) içerik pilotu — 50 ürün

## Amaç
Lider Kırtasiye'de satılan Aksel/Printpen toner ve mürekkeplerinin **ürün adlarını Google'da aranabilir hâle getirmek** ve
ürün sayfalarına arama trafiği çekmek. Tedarikçi ham adları kod yığını (ör. `PRINTPEN HP CF411A (410A) & CANON CRG-046C Cyan (2.3K)`),
hiçbirinde açıklama yok. İnsanlar Google'da çoğunlukla **yazıcı modeliyle** arar ("HP Laser 107 toner", "HP 85A toner").

## Girdi
- `input.json`: tedarikçi talebine (son 60 günde Aksel stoğundan çıkan adet, `demand60d`) göre en popüler 50 yayındaki ürün.
  Alanlar: `mscId`, `currentName`, `supplierRawName`, `brand`, `sku`, `barcode`, `category`, `sefUrl`, `demand60d`.
- `template.json`: kullanıcının elle optimize ettiği örnek (HP 106A / W1106A). **Ton, yapı ve HTML biçimi bunu birebir izlemeli.**

## Her ürün için üretilecekler
1. **name** — kalıp (GOOGLE MERCHANT ZORUNLU, 2026-10-27): `PRINTPEN Muadil {Toner|Mürekkep|Drum} {OEM marka} {kısa kod} {Renk} {tam OEM kodu}, {kapasite} ({ana uyumlu yazıcılar} Uyumlu)`
   - Örnek: `PRINTPEN Muadil Toner HP 106A Siyah W1106A, 1000 Sayfa (HP Laser 107 / MFP 135 / 137 / 138 Uyumlu)`
   - **Ad ASLA OEM markasıyla (HP, Canon, Brother, Epson, Kyocera…) BAŞLAMAZ.** Google Merchant "muadil ürün" kuralı:
     başlık üretici markası (PRINTPEN) ya da "Muadil" ile başlar; OEM adı/kodu başta olamaz, ortada olabilir.
     (support.google.com/merchants/answer/7558050 — ihlal = ürün reddi / hesap askısı.)
   - Birden çok OEM kodu varsa (ör. HP CE285A + Canon CRG-725) en çok aranan kısa kodları OEM bölümünde öne al: `PRINTPEN Muadil Toner HP 85A / Canon 725 ...`
   - metaTitle de aynı kurala uyar (OEM ile başlamaz).
   - Kapasite ham addan: `1.6K` = 1600 sayfa, `(70ml.)` = 70 ml. Renk Türkçe (Siyah, Camgöbeği/Mavi, Macenta/Kırmızı, Sarı).
   - Ürün **muadildir** (Printpen markası). Asla "orijinal" deme, OEM markasını marka gibi sunma.
   - **XBox**: ham adında `XBox` geçenler Printpen'in ayrı bir ürün serisi. Ne anlama geldiğini araştır ve adı normal (XBox'sız)
     varyanttan **ayırt et** (aynı kodun iki ürünü birbirinin aramasını yemesin). Anlamını doğrulayamazsan adda `(XBox Seri)` kullan.
   - En fazla ~130 karakter.
2. **metaTitle** (≤ 60 karakter), **metaDescription** (≤ 155 karakter), **metaKeywords** (5–8 terim, şablondaki gibi).
3. **shortDescription** ve **longDescription** — HTML, şablonla aynı yapı: giriş paragrafı, `<h2>Uyumlu Yazıcılar</h2><ul>…`,
   `<h2>Teknik Özellikler</h2><ul>…`, `<h2>Sık Sorulan Sorular</h2>` (soru-cevaplar). Özgün Türkçe; rakip metni KOPYALAMA.

## Uyumlu yazıcılar — en kritik kısım
Yanlış yazıcı yazmak iade ve müşteri kaybı demek. **Her ürün için uyumlu yazıcıları web'de doğrula:**
- Öncelik üretici kaynakları (HP/Canon/Brother/Xerox/Samsung/Epson/Kyocera/Lexmark/Ricoh resmi sarf malzemesi sayfaları).
- Resmi kaynak yoksa en az **iki bağımsız güvenilir** kaynakla teyit et.
- Doğrulayamadığın modeli yazma. `confidence`: `high` (resmi kaynak), `medium` (2+ bağımsız kaynak), `low` (eksik/şüpheli).

## Çıktı
`docs/content-pilot/aksel/output.json` — dizi, her eleman:
```json
{ "mscId": "...", "name": "...", "metaTitle": "...", "metaDescription": "...", "metaKeywords": ["..."],
  "shortDescription": "<ul>…</ul>", "longDescription": "<p>…</p><h2>…", "compatiblePrinters": ["HP Laser 107", "…"],
  "sources": ["https://…"], "confidence": "high|medium|low", "notes": "XBox farkı, belirsizlikler vb." }
```
- `sefUrl`'e dokunma (dizinli adresler değişmesin). Fiyat/stok alanı yok.
- Her 10 üründe bir commit + push et (ilerleme kaybolmasın). Dal: `content/aksel-pilot-output`.
- Bitince `output.json` 50 ürünü içermeli; `low` güvenli olanları `notes`'ta neden olduğuyla işaretle.
- Kod/uygulama dosyalarına dokunma; yalnız bu klasöre yaz.

## 2. parti — Printpen ana sayfası ürünleri
`input-homepage.json`: Printpen'in kendi mağazasının (printpenstore.com) ana sayfasında öne çıkardığı ürünlerden bizde yayında
olan, 1. partide bulunmayan ve adı henüz düzeltilmemiş olanlar. Alanlar 1. partiyle aynı; ek olarak `printpenUrl` (ürünün Printpen
mağazasındaki sayfası — teknik bilgi için başvurulabilir, METNİ KOPYALANMAZ) ve `homeName`. Aynı kurallarla işle; çıktıyı
`output.json`'a ekle (1. parti bittikten sonra). Mürekkeplerde kapasite ml olarak; uyumlu yazıcılar yine üretici kaynağıyla doğrulanır.
