# CLAUDE.md — Pivomart (WooCommerce teması)

> **2026-11-01: tema PivoXML monoreposuna taşındı (`wordpress/pivomart/`).** Geliştirme PivoXML ekibinde. Paket:
> depo kökünden `bash scripts/build-pivomart.sh` → `apps/web/public/wp/pivomart-<sürüm>.zip` (commit'lenir). Sitelere dağıtım
> PivoXML paneli Site > Tasarım > Pivomart "Güncelle" ile (eklenti `/self-update`; alt temaya dokunmaz). Aşağıdaki "git push yok /
> scp ile canlıya alma" notları eski düzendir: scp yolu yalnız acil durum yedeği. Monorepo kökündeki CLAUDE.md kuralları da geçerlidir
> (deploy öncesi kuyruk kontrolü, push = `HEAD:main`).

Bu depoda çalışan ajanlar için kısa yönerge. **Tam rehber: `docs/GELISTIRICI-REHBERI.md`** (mimari, dosya haritası,
bileşen sistemi, canlıya alma, tuzaklar, açık işler). PivoXML veri sözleşmesi: `docs/pivoxml-entegrasyon.md`.

## Bağlam

- Pivomart, Lider Kırtasiye'nin bileşen tabanlı WooCommerce teması (Woodmart + Elementor'un yerine).
- Canlıda **liderkirtasiye.com.tr**'de etkin. Aynı şirketin **faksfotokopi.com** sitesine de kuruluyor.
- Kullanıcı mağaza sahibi; **teknik değil, Türkçe** konuşur.
  - Kısa ve sade anlatın.
  - Önce çalıştırıp doğrulayın, sonra "tamam" deyin.
  - Tahminle onaylamayın.

## Komutlar

```bash
cd dev && docker compose up -d   # yerel site http://localhost:8090 (Lider kataloğu, kişisel veri yok)
npm run build                    # CSS/JS/ikon derle → theme/pivomart/assets/dist (CSS/JS değiştiyse ŞART)
npm test                         # birim testleri: "geçen: N  kalan: 0" olmalı
dev/bin/smoke.sh                 # temel sayfalar + debug.log'da tema hatası yok
dev/bin/wp.sh <komut>            # yerel WP-CLI (ör. pivomart cache flush)
```

## Kurallar (özet)

1. **Yapı:**
   - Tema `theme/pivomart/`.
   - Görsel parça = `components/<id>/` (component.json + render.php + variants/ + style.css + script.js).
   - Saf mantık `inc/core/` (birim testli), WooCommerce işleri `inc/woo/`, panel `inc/admin/`.
2. **Ayar / metin / düzen:**
   - Yeni ayar: `inc/core/defaults.php` + `inc/admin/settings.php` şeması. Ürün sayfası / Ürün kartı sekmesindeyse `inc/core/SettingGroups.php` listesine de (test denetler).
   - Kullanıcıya görünen her metin: `inc/texts/*.php` (`pm_txt()`, JS'de `PM.t()`).
   - Rakamlar (kargo eşiği vb.) Facts'ten, `{yer_tutucu}` ile; metne gömülmez.
3. **Güvenlik:**
   - Her çıktı kaçışlı.
   - Formlar nonce + yetki kontrollü.
   - SQL `prepare` ile.
   - JS'te kullanıcı verisi `textContent` ile yazılır.
   - Gizli alanlar (`'secret' => true`) dışa aktarılmaz.
4. **Yasal:**
   - Google Merchant "yanlış beyan": kanıtsız indirim ya da sahte rozet yok, muadilde OEM marka yok.
   - Üstü çizili fiyat = 30 gün en düşük.
   - KVKK rızaları geri alınabilir.
5. **Hız:**
   - Sayfa başına tek CSS + tek JS paketi.
   - jQuery yok.
   - Ağır sorgu `Cache::remember` ile.
   - Şablonda elle basılan bileşen `pm_request_components` filtresine eklenir.
6. **WooCommerce/PivoXML kancaları:** kaldırılmaz, öncelikleri `docs/pivoxml-entegrasyon.md` §3'te.
7. **Doğrulama:**
   - build + test + smoke çalıştırılır.
   - Değişen sayfa masaüstü (~1400 px) ve mobilde (375 px) tarayıcıda ölçülür.
8. **Canlıya alma yalnız kullanıcı açıkça "canlıya al" dediğinde.**
   - Yalnız değişen dosyalar scp ile gider, `chown lider4381` yapılır.
   - PHP değiştiyse ~60 sn OPcache beklenir, sonra `litespeed-purge all`.
   - Ayrıntı rehber §7'de.
   - git push yok, depo yalnız yerel.
9. **Sürüm** iki yerde: `style.css` `Version:` ve `functions.php` `PM_VERSION`. Paket: `paket/pivomart-<sürüm>.zip`.
10. **Commit** Türkçe, `tür(alan): özet` biçiminde. Sonuna şu satır eklenir:
    ```
    Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
    ```

## Yasaklar

- Lider sunucusunda `uploads/elementor/css` ya da LiteSpeed `cachedata` klasörlerini elle silmek (site bozuldu, yaşandı).
- Woodmart ayarlarına dokunmak (Woodmart yedekte pasif; geri dönüş yolu).
- Canlı müşteri, sipariş ya da kişisel veriyi yerele almak.
- Şifre ya da gizli anahtarları sohbete veya pakete koymak.
