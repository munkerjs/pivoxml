"use client";
// SEO > Aynı Adlı Ürünler: sitede aynı adlı yayınlar (tür + önerilen işlem) ve manuel kartlar için tedarikçi önerileri.
import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DUP_KIND_LABEL, type DupGroup, type DupKind } from "@/lib/seoDuplicates/core";
import { dupCloseAction, dupMergeAction, dupSitesAction, dupViewAction, supplierLinkAction, type DupSite, type DupView } from "./actions";

const nf = new Intl.NumberFormat("tr-TR");
const KIND_CLS: Record<DupKind, string> = {
  merge: "bg-sky-500/10 text-sky-700", twin: "bg-amber-500/10 text-amber-700", distinct: "bg-violet-500/10 text-violet-700", review: "bg-muted text-muted-foreground",
};
const MATCH_LABEL = { name: "ad", barcode: "barkod", sku: "stok kodu" } as const;
const PAGE = 30;

export function DuplicatesClient() {
  const router = useRouter();
  const [sites, setSites] = React.useState<DupSite[] | null>(null);
  const [channelId, setChannelId] = React.useState("");
  const [view, setView] = React.useState<DupView | null>(null);
  const [tab, setTab] = React.useState<"groups" | "suppliers">("groups");
  const [kind, setKind] = React.useState<DupKind | "all">("all");
  const [q, setQ] = React.useState("");
  const [shown, setShown] = React.useState(PAGE);
  const [keep, setKeep] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState("");
  const [done, setDone] = React.useState<Set<string>>(new Set());

  React.useEffect(() => {
    (async () => {
      try {
        const r = await dupSitesAction();
        if (!r.ok) { toast.error(r.error); return; }
        setSites(r.data); setChannelId(r.data[0]?.channelId ?? "");
      } catch { toast.error("Siteler yüklenemedi; sayfayı yenileyin."); }
    })();
  }, []);
  const load = React.useCallback(async () => {
    if (!channelId) return;
    setView(null); setDone(new Set()); setKeep({});
    try { const r = await dupViewAction(channelId); if (r.ok) setView(r.data); else toast.error(r.error); }
    catch { toast.error("Liste yüklenemedi; sayfayı yenileyin."); }
  }, [channelId]);
  React.useEffect(() => { void load(); }, [load]);

  const site = sites?.find((s) => s.channelId === channelId);
  const groups = React.useMemo(() => {
    const s = q.trim().toLocaleLowerCase("tr");
    return (view?.groups ?? []).filter((g) => (kind === "all" || g.kind === kind) && (!s || g.key.includes(s) || g.cards.some((c) => (c.sku ?? "").toLocaleLowerCase("tr").includes(s) || (c.barcode ?? "").includes(s))));
  }, [view, kind, q]);
  const counts = React.useMemo(() => {
    const c: Record<DupKind, number> = { merge: 0, twin: 0, distinct: 0, review: 0 };
    for (const g of view?.groups ?? []) c[g.kind]++;
    return c;
  }, [view]);

  const mark = (key: string) => setDone((d) => new Set(d).add(key));
  const closeTwin = async (g: DupGroup) => {
    const keepId = keep[g.key] ?? g.keepId!;
    const close = g.cards.map((c) => c.mscId).filter((id) => id !== keepId);
    if (!confirm(`${close.length} kopya sitede taslağa alınacak ve kalan ürüne yönlendirilecek. Ürünler silinmez. Devam edilsin mi?`)) return;
    setBusy(g.key);
    try {
      const r = await dupCloseAction(channelId, keepId, close);
      if (!r.ok) { toast.error(r.error); return; }
      if (r.data.errors.length) toast.error(r.data.errors[0]);
      if (r.data.closed) { toast.success(`${r.data.closed} kopya kapatıldı.`); mark(g.key); }
      if (r.data.warning) toast.warning(r.data.warning);
    } catch { toast.error("İşlem yarıda kaldı; listeyi yenileyip kontrol edin."); } finally { setBusy(""); }
  };
  const merge = async (g: DupGroup) => {
    if (!confirm("Tedarikçi kartının sitedeki kopyası taslağa alınıp manuel ürüne yönlendirilecek, manuel kart tedarikçiye bağlanacak (fiyat/stok artık tedarikçiden gelir; tedarikçi kartı geri alınabilir çöpe gider). Devam edilsin mi?")) return;
    setBusy(g.key);
    try {
      const r = await dupMergeAction(channelId, g.keepId!, g.closeIds[0]);
      if (!r.ok) { toast.error(r.error); return; }
      toast.success("Birleştirildi; fiyat/stok sitelere gönderildi."); mark(g.key);
      if (r.data.warning) toast.warning(r.data.warning);
    } catch { toast.error("İşlem yarıda kaldı; listeyi yenileyip kontrol edin."); } finally { setBusy(""); }
  };
  const toEditor = (list: DupGroup[]) => {
    const ids = list.flatMap((g) => g.cards.map((c) => c.mscId)).slice(0, 1000);
    if (!ids.length) return;
    sessionStorage.setItem("seo-editor:prefill", JSON.stringify({ ids, name: `${site?.name ?? "Site"} · Aynı adlı ürünler · ${new Date().toLocaleDateString("tr-TR")}` }));
    router.push("/marketing/seo-editor");
  };
  const link = async (s: DupView["suggestions"][number]) => {
    const key = `${s.mscId}:${s.feedProductId}`;
    const msg = s.ownerId
      ? `"${s.name}" kartı tedarikçiye bağlanacak ve tedarikçinin mevcut kartıyla birleşecek (o kart geri alınabilir çöpe gider). Fiyat/stok artık tedarikçiden gelir. Devam edilsin mi?`
      : `"${s.name}" kartı ${s.supplier ?? "tedarikçi"} ürününe bağlanacak. Fiyat/stok artık tedarikçiden gelir. Devam edilsin mi?`;
    if (!confirm(msg)) return;
    setBusy(key);
    try {
      const r = await supplierLinkAction(channelId, s.mscId, s.feedProductId, s.ownerId);
      if (!r.ok) { toast.error(r.error); return; }
      toast.success(`Bağlandı${r.data.synced ? `; ${r.data.synced} yayın güncellendi` : ""}.`); mark(key);
      if (r.data.warning) toast.warning(r.data.warning);
    } catch { toast.error("İşlem yarıda kaldı; listeyi yenileyip kontrol edin."); } finally { setBusy(""); }
  };

  if (!sites) return <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Yükleniyor…</div>;
  if (!sites.length) return <p className="text-sm text-muted-foreground">Henüz mağaza sitesi yok.</p>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <select className="h-9 rounded-md border bg-background px-2 text-sm" value={channelId} onChange={(e) => { setChannelId(e.target.value); setShown(PAGE); }}>
          {sites.map((s) => <option key={s.channelId} value={s.channelId}>{s.name}</option>)}
        </select>
        <div className="inline-flex rounded-md border p-0.5 text-sm">
          <button type="button" className={`rounded px-3 py-1 ${tab === "groups" ? "bg-muted font-medium" : ""}`} onClick={() => setTab("groups")}>Sitede aynı adlı ürünler {view ? `(${nf.format(view.groups.length)})` : ""}</button>
          <button type="button" className={`rounded px-3 py-1 ${tab === "suppliers" ? "bg-muted font-medium" : ""}`} onClick={() => setTab("suppliers")}>Manuel ürünler → tedarikçi {view ? `(${nf.format(view.suggestions.length)})` : ""}</button>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()}>Yenile</Button>
      </div>

      {!view ? <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Taranıyor…</div> : tab === "groups" ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {(["all", "merge", "twin", "distinct", "review"] as const).map((k) => (
              <button key={k} type="button" onClick={() => { setKind(k); setShown(PAGE); }} className={`rounded-full border px-3 py-1 ${kind === k ? "border-primary bg-primary/10" : ""}`}>
                {k === "all" ? `Tümü (${view.groups.length})` : `${DUP_KIND_LABEL[k]} (${counts[k]})`}
              </button>
            ))}
            <input className="h-8 w-56 rounded-md border bg-background px-2" placeholder="Ad, stok kodu, barkod ara" value={q} onChange={(e) => { setQ(e.target.value); setShown(PAGE); }} />
            {(kind === "distinct" || kind === "review") && groups.length > 0 && (
              <Button size="sm" variant="outline" onClick={() => toEditor(groups)}>Bunların adlarını Toplu SEO Editörü&apos;nde ayır</Button>
            )}
          </div>
          {!groups.length && <p className="text-sm text-muted-foreground">Bu sitede aynı adlı yayında ürün yok.</p>}
          {groups.slice(0, shown).map((g) => {
            const finished = done.has(g.key);
            const keepId = keep[g.key] ?? g.keepId;
            return (
              <div key={g.key} className={`rounded-lg border p-3 ${finished ? "opacity-50" : ""}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{g.name}</span>
                  <span className={`rounded px-2 py-0.5 text-xs ${KIND_CLS[g.kind]}`}>{DUP_KIND_LABEL[g.kind]}</span>
                  {finished && <span className="text-xs text-emerald-600">Yapıldı</span>}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{g.reason}</p>
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="text-left text-muted-foreground">
                      <tr>{g.kind === "twin" && <th className="w-14 py-1">Kalsın</th>}<th>Kart</th><th>Kaynak</th><th>Stok kodu</th><th>Barkod</th><th className="text-right">Stok</th><th className="text-right">Google gösterimi (28 g)</th></tr>
                    </thead>
                    <tbody>
                      {g.cards.map((c) => (
                        <tr key={c.mscId} className={`border-t ${g.kind !== "twin" && g.closeIds.includes(c.mscId) ? "text-muted-foreground" : ""}`}>
                          {g.kind === "twin" && <td className="py-1"><input type="radio" name={`k-${g.key}`} checked={keepId === c.mscId} onChange={() => setKeep((k) => ({ ...k, [g.key]: c.mscId }))} disabled={finished} /></td>}
                          <td className="py-1"><Link className="underline-offset-2 hover:underline" href={`/msc/${c.mscId}`} target="_blank">Kartı aç</Link>{c.wooId ? <span className="ml-1 text-muted-foreground">#{c.wooId}</span> : null}</td>
                          <td>{c.manual ? "Manuel" : c.supplier ?? "Tedarikçi"}</td>
                          <td>{c.sku || "—"}</td><td>{c.barcode || "—"}</td>
                          <td className="text-right">{c.stock ?? "—"}</td><td className="text-right">{nf.format(c.impressions)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {!finished && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {g.kind === "twin" && <Button size="sm" disabled={busy === g.key} onClick={() => void closeTwin(g)}>{busy === g.key && <Loader2 className="mr-1 size-3 animate-spin" />}Diğerlerini kapat ve yönlendir</Button>}
                    {g.kind === "merge" && <Button size="sm" disabled={busy === g.key} onClick={() => void merge(g)}>{busy === g.key && <Loader2 className="mr-1 size-3 animate-spin" />}Birleştir (tedarikçiye bağla)</Button>}
                    {(g.kind === "distinct" || g.kind === "review") && <Button size="sm" variant="outline" onClick={() => toEditor([g])}>Adları Toplu SEO Editörü&apos;nde ayır</Button>}
                  </div>
                )}
              </div>
            );
          })}
          {groups.length > shown && <Button variant="outline" size="sm" onClick={() => setShown((n) => n + PAGE)}>Daha fazla göster ({groups.length - shown})</Button>}
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">
            Bu sitede yayında olan ama tedarikçiye bağlı olmayan (manuel) kartlar için havuzda aynı ad, barkod ya da stok kodlu tedarikçi ürünleri.
            Bağlayınca kartın maliyeti, fiyatı ve stoğu artık tedarikçiden gelir. Yalnız ad eşleşmesi daha zayıftır, tedarikçi ürününe bakarak onaylayın.
          </p>
          {!view.suggestions.length && <p className="text-sm text-muted-foreground">Öneri yok.</p>}
          {view.suggestions.length > 0 && (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-xs">
                <thead className="bg-muted/50 text-left text-muted-foreground">
                  <tr><th className="p-2">Manuel kart</th><th>Tedarikçi ürünü</th><th>Eşleşme</th><th className="text-right">Tedarikçi fiyatı</th><th className="text-right">Tedarikçi stoğu</th><th></th></tr>
                </thead>
                <tbody>
                  {view.suggestions.slice(0, shown).map((s) => {
                    const key = `${s.mscId}:${s.feedProductId}`;
                    return (
                      <tr key={key} className={`border-t align-top ${done.has(key) ? "opacity-50" : ""}`}>
                        <td className="p-2"><Link className="hover:underline" href={`/msc/${s.mscId}`} target="_blank">{s.name}</Link><div className="text-muted-foreground">{s.sku || "—"} · {s.barcode || "barkod yok"} · stok {s.stock ?? "—"}</div></td>
                        <td className="py-2">{s.fpName}<div className="text-muted-foreground">{s.supplier ?? s.feedName ?? "—"} · {s.fpSku || "—"} · {s.fpGtin || "barkod yok"}{s.ownerId ? " · tedarikçi kartı var (birleşir)" : ""}</div></td>
                        <td className="py-2">{s.match.map((m) => MATCH_LABEL[m]).join(" + ")}</td>
                        <td className="py-2 text-right">{s.fpPrice ? `${Number(s.fpPrice).toLocaleString("tr-TR", { maximumFractionDigits: 2 })} ${s.fpCurrency ?? ""}` : "—"}</td>
                        <td className="py-2 text-right">{s.fpStock ?? "—"}</td>
                        <td className="py-2 pr-2 text-right">{s.ownerId && !s.match.some((m) => m !== "name") ? <span className="text-muted-foreground">Yalnız ad aynı: birleşmez, kartı açıp kontrol edin</span> : !done.has(key) && <Button size="sm" variant="outline" disabled={busy === key} onClick={() => void link(s)}>{busy === key && <Loader2 className="mr-1 size-3 animate-spin" />}Bağla</Button>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {view.suggestions.length > shown && <Button variant="outline" size="sm" onClick={() => setShown((n) => n + PAGE)}>Daha fazla göster</Button>}
        </div>
      )}
    </div>
  );
}
