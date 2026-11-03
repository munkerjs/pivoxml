# Ürün videosu üretimi (AI) — tasarım

Tarih: 2026-11-03 · Durum: onaylandı ("Tamam sıra mantıklı. İlerle") · Önceki parça: Video 1 (Fotoğraf & Video, `_pm_videos`).

## Amaç

Ürün detayında (Ürünler > ürün > Fotoğraf & Video) "AI ile video oluştur": ürün bilgisinden kullanım/tanıtım senaryosu →
seslendirme → görüntü → kurgu → MP4. Çıkan video karta eklenir, kaydedince Video 1 yoluyla sitelere gider ("Videoyu İzle").
Önce ücretsiz sağlayıcılar, gerekirse ücretli. İkinci aşama (ayrı plan): affiliate ürünü için aynı akış + YouTube yükleme.

## Neden AVF'nin kendisi değil

AI-Video-Factory yerel GPU (EMA/VoxCPM2), Claude Agent SDK (kullanıcının Claude Code aboneliği) ve Remotion (büyük RAM)
ister. PivoXML sunucusu 4 çekirdek / 8 GB, GPU yok, çok kiracılı. AVF'den taşınanlar: sağlayıcı istek biçimleri (fal kuyruk,
ElevenLabs with-timestamps, Gemini TTS), güncel model adları/fiyatları (31 Eki 2026), `spoken.ts` (sayıları okunur metne
çevirir), EMA Lightning köprüsü. Kurgu Remotion yerine ffmpeg.

## Sağlayıcılar

| İş | Ücretsiz | Ücretli |
|---|---|---|
| Senaryo | hesabın AI rotası (ücretsiz modeller dahil) | aynı |
| Ses TR | **EMA Lightning** (Apache-2.0 kod+ağırlık, CPU, worker imajında) | Gemini TTS (`gemini-3.8-flash-tts`, ~$0.017/1k karakter; hesabın Gemini anahtarı), ElevenLabs (`eleven_v3`, ~$0.08/1k) |
| Ses EN | **Piper** `en_US-joe` (CC0), `en_US-kristin` (kamu malı) | aynı |
| Görüntü | ürün fotoğrafları (yavaş yakınlaşma/kayma), Pexels + Pixabay video (ticari serbest) | Gemini görsel (`gemini-3.1-flash-image` ~$0.067), fal görsel→video: MiniMax H3 Turbo ($0.04/sn), Kling v3 std ($0.084/sn) |

Piper Türkçe sesi (dfki) CC BY-NC-SA → ticari kullanım yok, KULLANILMAZ. Edge TTS (resmî olmayan) kullanılmaz.
Müzik yok (lisanslı ücretsiz müzik API'si yok).

## Akış

1. Modal: dil, süre (kısa ~45 sn / orta ~90 sn / uzun ~3 dk), biçim (16:9 / 9:16), ses, görüntü kaynakları, bütçe tavanı.
2. "Senaryo yaz" (senkron, AI): sahneler `{heading, narration, visual}`; visual = `product` (foto no) | `stock` (İngilizce
   arama) | `ai_image` (istem) | `ai_clip` (foto no + hareket istemi). Yalnız açık kaynaklar seçilebilir. Ürün verisinde
   olmayan özellik/iddia, fiyat, indirim, "en ucuz" yok (`scrubText`). Kullanıcı sahneleri düzenler.
3. "Videoyu üret" → kuyruk `video-runs` (hesap başına tek iş, aynı anda tek render). Sahne başına: ses → süre; görüntü;
   ücretli adımda bütçe denetimi (aşarsa ürün fotoğrafına düşer, not düşer). Varlıklar iş klasöründe saklanır → yeniden
   çalıştırma ücretli adımı tekrarlamaz.
4. ffmpeg: sahne parçaları (Ken Burns / stok klip kırp-döngü) → birleştir → ses → ASS altyazı (kelime zamanı varsa ona göre,
   yoksa orantılı) → `public/uploads/videos/v-<rastgele>.mp4` + kapak karesi.
5. Sonuç modalda önizlenir; "Ürüne ekle" form listesine ekler (kaydedince sitelere gider). AI klibi içeren videoda uyarı:
   ürünü gerçekte olmayan özellikle gösterebilir (Merchant yanlış beyan) → izleyip onaylayın.

## Veri

- `tenant_ai_settings`: `elevenlabs_key_enc`, `pixabay_key_enc` (0191).
- `msc_video_jobs` (0191, RLS): id, tenant_id, msc_id, status (`script` | `queued` | `rendering` | `done` | `failed` |
  `cancelled`), options jsonb, script jsonb, progress jsonb, cost_usd, output jsonb `{url, poster, durationSec, sizeBytes}`,
  error, notes jsonb, created_by, created_at, updated_at.
- Maliyet `logAiUsage` (feature `product-video`), gerçek tutar işte `cost_usd`.

## Sunucu

Dockerfile: `ffmpeg`, `fonts-dejavu-core`, `python3-venv`; `/opt/ema` (torch CPU + ema-lightning 1.1.2, ağırlıklar build'de
indirilir), `/opt/piper` (+ joe, kristin). Render `nice`, `-threads 2`, aynı anda tek iş. Deploy kuyruk denetimine
`video-runs` eklenir (iş varken deploy etme; yeniden çalışınca kaldığı yerden devam eder).

## Kapsam dışı (bu parça)

YouTube yükleme, affiliate ürünleri, müzik, dudak senkronu, AI avatar.
