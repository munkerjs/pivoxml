# Mağaza Devralma Faz 2 (Bağlama) — Uygulama Planı

> Spec: `docs/superpowers/specs/2026-07-06-store-adoption-live-design.md`
> Siteye SIFIR yazım. İnline uygulanıyor (tek oturum).

**Goal:** Eşleşen tarama satırlarını MSC + yayın bağına dönüştürmek (mevcut fiyat korunarak).

## Görevler

### 1. Şema + migration 0071
- `channel_reconcile_items` += `adopted_msc_id uuid null` (FK msc, set null), `adopted_created boolean default false`.

### 2. `packages/db/src/channel-adopt.ts`
- `adoptReconcileBatch(tid, channelId, { ids?, limit=200 })`:
  1. Adaylar: `matched && adopted_msc_id is null && sku<>''`; ids verilmemişse şüpheli hariç
     (`margin_pct>500 || cost_try<=0.01`).
  2. SKU → en ucuz aktif feed ürünü (`distinct on (match_value) order by netCost`).
  3. `bulkCreateMscFromProducts` (öncesi/sonrası `sourceFeedProductId` seti farkı = yeni MSC'ler).
  4. **Yalnız YENİ** MSC'lere fiyat geri-hesabı (tek SQL, VALUES join):
     `supplier_margin=0, margin_type='fixed', margin_value=(hedefNet − netMaliyetTRY)/fx, published=true`;
     hedefNet = kanal `pricesTaxInclusive` ise `woo_price/(1+vat_rate/100)` değilse `woo_price`.
     Mevcut MSC'lerin marjına DOKUNULMAZ (başka kanalları etkiler); yalnız `published=true`.
  5. Yayın: `upsertPublication({mscId, channelId, updateFields: [], manualStock: 0})` +
     `setPublicationResult(pubId, { wooProductId, status: "published" })`. Zaten yayını olan (mscId,
     channelId) upsert'te ayarları ezilmez (yalnız updateFields=[] yazılır) — wooProductId doluysa atla.
  6. `adopted_msc_id/adopted_created` işaretle (VALUES join). Dönüş: {processed, created, linked, skipped, remaining}.
- `undoAdoption(tid, channelId)`: adopted satırlar → bu kanaldaki yayın bağlarını sil;
  `adopted_created=true` MSC'lerden başka yayını kalmayanları sil; adopted kolonlarını temizle.
- `getAdoptStats(tid, channelId)`: { adopted, candidates, suspicious }.
- `ReconcileFilter.onlyAdopted` + satır seçimine `adoptedMscId`.

### 3. Actions (`reconcileActions.ts`)
- `adoptBatch(channelId, ids?)` (istemci döngüsü çağırır), `undoAdopt(channelId)`, `getAdoptInfo(channelId)`.

### 4. UI (`ReconcileTab.tsx`)
- Tarama özeti altında "Devralma" kartı: Devralındı / Aday / Şüpheli(hariç) sayıları +
  `Tümünü Devral` (onay modalı → partili ilerleme + Durdur) + `Seçilenleri Devral` + `Geri Al`.
- DataGrid `enableSelection` + `onSelectionChange`; "Devralındı" rozeti (MSC linki) + `Devralınan` filtresi.

### 5. Doğrulama
- tsc db+web baseline (7/29). Gerçek DB'de 5 satırlık örneklemle `adoptBatch` → yayın/MSC/marj kontrolü
  (motor fiyatı ≈ woo_price ±0.01) → `undoAdopt` → tablolar eski haline (kanıt: sayımlar). Woo isteği 0
  (channel-adopt.ts'te fetch/wooRequest importu yok — statik kontrol).
