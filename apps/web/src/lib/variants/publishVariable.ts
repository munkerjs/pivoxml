// Varyasyonlu ürün yayını (0209) — WORKER-GÜVENLİ (relative import, "use server" YOK).
// Elle renk grubu bir WooCommerce sitesinde TEK ana ürün (type=variable) olur; her renk kartı bir varyasyondur. Kartlar
// ayrı MSC olarak kalır (fiyat motoru/stok aynı); yayın kaydı varyasyona bağlanır (woo_product_id = varyasyon,
// woo_parent_id = ana ürün). Fiyat/stok senkronu publishCore'da varyasyon yoluna yönlenir (wooItemPath).
// Ayrı (basit) ürün olarak yayında olan renkler yalnız `convertFrom` ile alınır (2. adım, 0210): ana rengin ürünü varyasyonlu
// ürüne ÇEVRİLİR (adresi/SEO'su kalır), diğer renklerin eski ürünleri taslağa alınıp `_vst_redirect_to` ile yeni ürüne 301 yönlenir
// (eklenti ≥0.76.0). Sıra güvenli: eski SKU boşaltılır → varyasyon açılır → başarılıysa eski ürün taslağa; açılamazsa SKU geri yazılır.
import {
  getChannelCredentials, getMasterStockCard, getFeedProduct, listMscColorMembers, listActivePricingRules,
  upsertPublication, getPublication, setPublicationResult, completePublicationSync, insertSyncLogs,
  getVariantParent, upsertVariantParent, linkPublicationToVariation, getExcelOfferForPublication, addVariantRetired,
  type MscRow, type PublicationRow,
} from "@velocity/db";
import { vstRequest, wooRequest, wooSideloadImages } from "../woo/client";
import { isMarketplace } from "../marketplace/registry";
import { applyExcelOffer } from "../excelManagement/runtime";
import { toPrRules, channelExVatPrice, channelStock, toAbsoluteImage, saleFields, makerBrand, wooBrandTermId } from "../msc/publishCore";
import { ensureWooCategoryPath, errMsg } from "../msc/publishOne";
import { noteProductsChanged } from "../siteFeeds/notify";
import { colorKey, parentAttributes, stripColorFromName, variationBody, type VariantMemberInput } from "./variable";

export interface VariableResult { ok: boolean; error?: string; parentId?: number; created?: number; updated?: number; retired?: number; warnings?: string[] }

/** Eklenti eski ürün → yeni ürün yönlendirmesini (≥0.76.0) biliyor mu. Bilinmiyorsa false (meta yine yazılır, güncellemeyle çalışır). */
async function siteHasRedirects(c: Parameters<typeof vstRequest>[0]): Promise<boolean> {
  try { const r = await vstRequest(c, "/status"); if (!r.ok) return false; const j = (await r.json()) as { redirects_v1?: boolean }; return !!j.redirects_v1; }
  catch { return false; }
}

const dimsOf = (m: MscRow) => {
  const d = (v?: string | null) => { const n = parseFloat(v ?? "") || 0; return n > 0 ? String(n) : ""; };
  const r = { length: d(m.boy), width: d(m.en), height: d(m.yukseklik) };
  return r.length || r.width || r.height ? r : null;
};

async function firstImage(tid: string, m: MscRow): Promise<string | null> {
  let imgs = m.images ?? [];
  if (!imgs.length && m.sourceFeedProductId) imgs = (await getFeedProduct(tid, m.sourceFeedProductId).catch(() => null))?.images ?? [];
  for (const u of imgs) { const a = toAbsoluteImage(u); if (a) return a; }
  return null;
}

/** Renk grubunu bir sitede varyasyonlu ürün olarak yayınlar ya da günceller (ana ürün + tüm renkler). */
export async function publishVariableGroup(tid: string, groupKey: string, channelId: string, opts: { title?: string; convertFrom?: string } = {}): Promise<VariableResult> {
  const c = await getChannelCredentials(tid, channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  if (c.type !== "woocommerce" || isMarketplace(c.type)) return { ok: false, error: "Varyasyonlu yayın yalnız WooCommerce sitelerinde çalışır." };
  if (c.purpose === "affiliate") return { ok: false, error: "Affiliate sitesine e-ticaret ürünü yayınlanamaz." };

  const members = (await listMscColorMembers(tid, groupKey)).filter((m) => !m.deleted && m.color.trim());
  if (members.length < 2) return { ok: false, error: "Varyasyonlu yayın için grupta renk adı girilmiş en az 2 ürün olmalı." };
  const seen = new Set<string>();
  for (const m of members) {
    const k = colorKey(m.color);
    if (seen.has(k)) return { ok: false, error: `"${m.color}" rengi grupta iki kez geçiyor; her renk bir kez olmalı.` };
    seen.add(k);
  }

  const parentRow = await getVariantParent(tid, groupKey, channelId);
  let parentId = parentRow?.wooProductId ?? null;

  // Kartlar + mevcut yayın kayıtları. Ayrı (basit) ürün olarak yayında olan üye → 1. adımda RED (dönüştürme 2. adım).
  const cards: { m: (typeof members)[number]; msc: MscRow; pub: PublicationRow | null; oldId: number | null }[] = [];
  for (const m of members) {
    const msc = await getMasterStockCard(tid, m.mscId);
    if (!msc) return { ok: false, error: `Ürün bulunamadı: ${m.name}` };
    const pub = await getPublication(tid, m.mscId, channelId).catch(() => null);
    let oldId: number | null = null;
    if (pub?.wooProductId && pub.status !== "removed") {
      if (!pub.wooParentId) {
        if (!opts.convertFrom) return { ok: false, error: `"${m.name}" bu sitede ayrı bir ürün olarak yayında. Önce "Ayrı ürünleri tek ürüne dönüştür" ile birleştirin.` };
        oldId = pub.wooProductId;
      } else if (parentId && pub.wooParentId !== parentId) return { ok: false, error: `"${m.name}" bu sitede başka bir varyasyonlu ürüne bağlı.` };
    }
    cards.push({ m, msc, pub, oldId });
  }
  // Dönüştürme: grup bu sitede henüz varyasyonlu değilse ana rengin MEVCUT ürünü varyasyonlu ürüne çevrilir.
  let convertId: number | null = null;
  if (opts.convertFrom && !parentId) {
    const anchor = cards.find((x) => x.msc.id === opts.convertFrom);
    if (!anchor?.oldId) return { ok: false, error: "Seçilen ana renk bu sitede ayrı ürün olarak yayında değil; sitede yayında olan bir rengi seçin." };
    convertId = anchor.oldId;
  }

  const rules = toPrRules(await listActivePricingRules(tid));
  const warnings: string[] = [];
  const inputs: { card: (typeof cards)[number]; input: VariantMemberInput; pubId: string; image: string | null }[] = [];
  for (const card of cards) {
    const { id: pubId } = card.pub ? { id: card.pub.id } : await upsertPublication(tid, { mscId: card.msc.id, channelId });
    const pub = card.pub ?? await getPublication(tid, card.msc.id, channelId);
    const msc0 = (await getMasterStockCard(tid, card.msc.id)) ?? card.msc; // stok damgadan sonra okunur
    const excel = applyExcelOffer(msc0, await getExcelOfferForPublication(tid, msc0.id, channelId), pub?.manualStock ?? 0);
    const msc = excel.msc;
    const exVat = channelExVatPrice(msc, rules, channelId) + (parseFloat(msc.extraShipping ?? "") || 0);
    const regular = c.pricesTaxInclusive ? exVat * (1 + (parseFloat(msc.vatRate ?? "") || 0) / 100) : exVat;
    const w = parseFloat(msc.weight ?? "") || 0;
    inputs.push({
      card, pubId, image: await firstImage(tid, msc),
      input: {
        color: card.m.color, sku: msc.sku ?? null, regular,
        sale: pub ? saleFields(pub, regular) : {},
        stock: channelStock(msc, excel.manualStock),
        weight: w > 0 ? String(w) : null, dims: dimsOf(msc), imageId: null,
      },
    });
  }

  // Ana ürün.
  const first = cards[0].msc;
  const title = (opts.title ?? "").trim() || parentRow?.title || stripColorFromName(first.name, cards[0].m.color);
  const attrs = parentAttributes(inputs.map((x) => x.input));
  try {
    if (convertId) {
      // Ana rengin ürünü varyasyonlu ürüne çevrilir: adres/SEO/yorumlar korunur. SKU boşaltılır (o rengin varyasyonu alacak).
      const res = await wooRequest(c, `/products/${convertId}`, { method: "PUT", body: JSON.stringify({ type: "variable", sku: "", ...attrs, status: "publish", ...(opts.title?.trim() ? { name: title } : {}),
        // Pivomart renk kutucukları (_pm_color_*) eski ayrı ürünlere bağlıydı; artık renkler bu ürünün seçenekleri.
        meta_data: [{ key: "_pm_color_group", value: "" }, { key: "_pm_color", value: "" }, { key: "_pm_color_hex", value: "" }] }) });
      if (!res.ok) return { ok: false, error: `Ana ürün dönüştürülemedi: ${await errMsg(res)}` };
      const j = (await res.json().catch(() => null)) as { id?: number; type?: string } | null;
      if (!j || Number(j.id) !== convertId || j.type !== "variable") return { ok: false, error: "Site ana ürünü varyasyonlu ürüne çevirmedi (yanıt doğrulanamadı); hiçbir şey değiştirilmedi." };
      parentId = convertId; // kayıt varyasyonlar açılınca yazılır (açılamazsa ürün basite geri döner)
      const fresh = inputs.filter((x) => x.image);
      for (const x of fresh) {
        const own = x.card.oldId === convertId ? x.card.pub?.mediaIds?.[0] : undefined; // ana rengin görseli zaten sitede
        if (own) { x.input.imageId = own; continue; }
        const [id] = await wooSideloadImages(c, [x.image as string]); x.input.imageId = id ?? null;
      }
    } else if (!parentId) {
      // Görseller: her rengin ilk görseli bir kez yüklenir; galeri = hepsi, varyasyon görseli = kendi görseli.
      const urls = inputs.map((x) => x.image);
      const uniq = [...new Set(urls.filter((u): u is string => !!u))];
      const ids = uniq.length ? await wooSideloadImages(c, uniq) : [];
      const byUrl = new Map<string, number>();
      if (ids.length === uniq.length) uniq.forEach((u, i) => byUrl.set(u, ids[i]));
      else if (uniq.length) warnings.push("Bazı görseller siteye yüklenemedi; o renkler görselsiz açıldı.");
      for (const x of inputs) x.input.imageId = x.image ? byUrl.get(x.image) ?? null : null;
      const gallery = [...new Set(inputs.map((x) => x.input.imageId).filter((v): v is number => !!v))];

      const body: Record<string, unknown> = {
        type: "variable", status: "publish", name: title,
        description: first.longDescription ?? "", short_description: first.shortDescription ?? "",
        ...attrs,
        ...(gallery.length ? { images: gallery.map((id) => ({ id })) } : {}),
      };
      if (first.category) { const cats = await ensureWooCategoryPath(c, first.category); if (cats.length) body.categories = cats.map((id) => ({ id })); }
      const brand = makerBrand(first.brand);
      if (brand) { const bid = await wooBrandTermId(c, channelId, brand); if (bid) body.brands = [{ id: bid }]; }
      if (brand) body.meta_data = [{ key: "_vst_brand", value: brand }];
      const res = await wooRequest(c, "/products", { method: "POST", body: JSON.stringify(body) });
      if (!res.ok) return { ok: false, error: `Ana ürün açılamadı: ${await errMsg(res)}` };
      const j = (await res.json()) as { id?: number };
      parentId = Number(j.id);
      if (!parentId) return { ok: false, error: "Ana ürün açıldı ama site ürün numarası dönmedi." };
      // Ana ürün id'si HEMEN kaydedilir: varyasyon adımı düşse bile sonraki deneme yeni ana ürün açmaz.
      await upsertVariantParent(tid, { groupKey, channelId, wooProductId: parentId, title, attributeId: null, mediaIds: gallery });
    } else {
      const res = await wooRequest(c, `/products/${parentId}`, { method: "PUT", body: JSON.stringify({ ...attrs, status: "publish", ...(opts.title?.trim() ? { name: title } : {}) }) });
      if (!res.ok) return { ok: false, error: `Ana ürün güncellenemedi: ${await errMsg(res)}` };
      await upsertVariantParent(tid, { groupKey, channelId, wooProductId: parentId, title, attributeId: null });
      // Yeni eklenen renklerin görseli (yalnız oluşturulacak varyasyonlar için).
      const fresh = inputs.filter((x) => !(x.card.pub?.wooParentId === parentId && x.card.pub?.wooProductId) && x.image);
      for (const x of fresh) { const [id] = await wooSideloadImages(c, [x.image as string]); x.input.imageId = id ?? null; }
    }

    // Varyasyonlar: kayıtlı olanlar güncellenir, olmayanlar oluşturulur (tek batch, en çok 100).
    const upd = inputs.filter((x) => x.card.pub?.wooParentId === parentId && x.card.pub?.wooProductId);
    let crt = inputs.filter((x) => !upd.includes(x));
    // Dönüştürme: diğer renklerin eski ürünlerinin SKU'su boşaltılır (Woo SKU tekil; varyasyon aynı SKU'yu alacak).
    // Boşaltılamayan renk bu turda atlanır (eski ürünü olduğu gibi kalır).
    const retiring = crt.filter((x) => x.card.oldId && x.card.oldId !== parentId);
    for (const x of retiring) {
      if (!x.input.sku) continue;
      const r = await wooRequest(c, `/products/${x.card.oldId}`, { method: "PUT", body: JSON.stringify({ sku: "" }) }).catch(() => null);
      if (!r?.ok) { warnings.push(`${x.card.m.color}: eski ürünün stok kodu boşaltılamadı, bu renk dönüştürülmedi`); crt = crt.filter((y) => y !== x); }
    }
    const res = await wooRequest(c, `/products/${parentId}/variations/batch`, {
      method: "POST",
      body: JSON.stringify({
        create: crt.map((x) => variationBody(x.input, true)),
        update: upd.map((x) => ({ id: x.card.pub!.wooProductId, ...variationBody(x.input, false) })),
      }),
    });
    if (!res.ok) {
      const err = await errMsg(res);
      if (convertId) await revertConversion(c, convertId, cards, retiring.filter((x) => crt.includes(x)));
      return { ok: false, error: `Renkler gönderilemedi: ${err}${convertId ? " — ürünler eski haline döndürüldü" : ""}`, parentId: convertId ? undefined : parentId };
    }
    type VarResp = { id?: number; sku?: string; stock_quantity?: number | null; regular_price?: string; attributes?: { name?: string; option?: string }[]; error?: { message?: string; code?: string } };
    const j = (await res.json()) as { create?: VarResp[]; update?: VarResp[] };
    let created = 0, updated = 0;
    const handle = async (x: (typeof inputs)[number], r: VarResp | undefined, isCreate: boolean) => {
      if (!r || r.error || !r.id) {
        warnings.push(`${x.card.m.color}: ${r?.error?.message ?? "site yanıt vermedi"}`);
        await insertSyncLogs(tid, [{ channelId, mscId: x.card.msc.id, sku: x.input.sku ?? "", action: "error", source: "publish", note: `Varyasyon ${isCreate ? "açılamadı" : "güncellenemedi"}: ${r?.error?.message ?? "yanıt yok"}` }]).catch(() => {});
        return;
      }
      await linkPublicationToVariation(tid, x.pubId, parentId!, Number(r.id), x.input.imageId ? [x.input.imageId] : (x.card.pub?.mediaIds ?? []));
      const applied = r.stock_quantity == null ? NaN : Number(r.stock_quantity);
      const pub = await getPublication(tid, x.card.msc.id, channelId);
      const okStock = Number.isFinite(applied) && applied === x.input.stock;
      await completePublicationSync(tid, x.pubId, okStock ? (pub?.pendingAt ?? null) : null, x.input.regular, okStock ? applied : x.input.stock);
      if (isCreate) created++; else updated++;
    };
    for (let i = 0; i < crt.length; i++) await handle(crt[i], j.create?.[i], true);
    for (let i = 0; i < upd.length; i++) await handle(upd[i], j.update?.[i], false);

    if (convertId) {
      if (created === 0) {
        await revertConversion(c, convertId, cards, retiring.filter((x) => crt.includes(x)));
        return { ok: false, error: `Renkler açılamadı, ürünler eski haline döndürüldü: ${warnings.join(" · ")}` };
      }
      await upsertVariantParent(tid, { groupKey, channelId, wooProductId: parentId, title, attributeId: null });
    }

    // Eski ürünler: varyasyonu açılan renkte taslağa + yönlendirme; açılamayanda SKU geri yazılır (eski ürün yayında kalır).
    const retired: number[] = [];
    for (let i = 0; i < crt.length; i++) {
      const x = crt[i];
      if (!x.card.oldId || x.card.oldId === parentId) continue;
      const ok = !!j.create?.[i]?.id && !j.create?.[i]?.error;
      const body = ok
        ? { status: "draft", meta_data: [{ key: "_vst_redirect_to", value: String(parentId) }] }
        : (x.input.sku ? { sku: x.input.sku } : null);
      if (!body) continue;
      const r = await wooRequest(c, `/products/${x.card.oldId}`, { method: "PUT", body: JSON.stringify(body) }).catch(() => null);
      if (ok) {
        retired.push(x.card.oldId);
        if (!r?.ok) warnings.push(`${x.card.m.color}: eski ürün taslağa alınamadı (sitede iki sayfa olabilir, elle taslağa alın: #${x.card.oldId})`);
      }
    }
    if (retired.length) {
      await addVariantRetired(tid, groupKey, channelId, retired);
      await insertSyncLogs(tid, [{ channelId, mscId: cards[0].msc.id, sku: "", action: "publish", source: "manual", note: `Renkler tek ürüne dönüştürüldü (#${parentId}); eski ürünler taslakta, yeni ürüne yönleniyor: ${retired.map((n) => "#" + n).join(", ")}` }]).catch(() => {});
      if (!(await siteHasRedirects(c))) warnings.push("Sitedeki Velocity eklentisi eski; eski ürün adresleri eklenti 0.76.0'a güncellenince yeni ürüne yönlenecek (o zamana kadar 'bulunamadı' verir).");
    }

    await noteProductsChanged(tid, channelId, [parentId, ...retired]);
    return { ok: warnings.length === 0 || created + updated > 0, parentId, created, updated, retired: retired.length, warnings, ...(created + updated === 0 ? { error: warnings.join(" · ") } : {}) };
  } catch (e) {
    return { ok: false, error: (e as Error).message, parentId: parentId ?? undefined };
  }
}

/** Dönüştürme yarıda kaldı: ana ürün basit ürüne + kendi SKU'suna, diğer eski ürünlerin SKU'ları geri yazılır. */
async function revertConversion(c: Parameters<typeof wooRequest>[0], convertId: number, cards: { msc: MscRow; oldId: number | null }[], retiring: { card: { oldId: number | null }; input: { sku: string | null } }[]): Promise<void> {
  const anchor = cards.find((x) => x.oldId === convertId);
  await wooRequest(c, `/products/${convertId}`, { method: "PUT", body: JSON.stringify({ type: "simple", ...(anchor?.msc.sku ? { sku: anchor.msc.sku } : {}) }) }).catch(() => null);
  for (const x of retiring) {
    if (x.card.oldId && x.input.sku) await wooRequest(c, `/products/${x.card.oldId}`, { method: "PUT", body: JSON.stringify({ sku: x.input.sku }) }).catch(() => null);
  }
}

/** Kart gruptan çıkarıldı / grup silindi: o kartın varyasyonu sitede stoksuz + gizli yapılır, yayın kaydı bağı çözülür
 *  (kart ayrı ürün olarak yeniden yayınlanabilir). Varyasyon SİLİNMEZ (sipariş geçmişi bozulmasın). */
export async function detachVariation(tid: string, mscId: string, channelId: string): Promise<void> {
  const pub = await getPublication(tid, mscId, channelId).catch(() => null);
  if (!pub?.wooParentId || !pub.wooProductId) return;
  const c = await getChannelCredentials(tid, channelId);
  if (c) {
    await wooRequest(c, `/products/${pub.wooParentId}/variations/${pub.wooProductId}`, {
      method: "PUT", body: JSON.stringify({ status: "private", manage_stock: true, stock_quantity: 0, stock_status: "outofstock" }),
    }).catch(() => null);
  }
  await setPublicationResult(tid, pub.id, { wooProductId: null, wooParentId: null, status: "draft" });
}
