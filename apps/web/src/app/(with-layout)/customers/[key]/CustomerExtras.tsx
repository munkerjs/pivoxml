"use client";
// Müşteri detayı: kurumsal tip atama + her sitede canlı özet (fatura/teslimat adresi, hesap, son aktiflik, sepet, kampanya izni).
import React from "react";
import { toast } from "sonner";
import { BadgePercent, Clock, Loader2, MailCheck, MapPin, ShoppingCart } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { assignCustomerTier, getCustomerSiteInsights, type CustomerAddress, type CustomerSiteInsight } from "../actions";

const dt = (v: string | null | undefined) => (v ? new Date(v).toLocaleString("tr-TR", { dateStyle: "medium", timeStyle: "short" }) : "—");
const ago = (v: string | null | undefined) => {
  if (!v) return "";
  const d = Math.round((Date.now() - new Date(v).getTime()) / 86_400_000);
  return d <= 0 ? "bugün" : d === 1 ? "dün" : `${d} gün önce`;
};
const money = (v: number, cur = "TRY") => v.toLocaleString("tr-TR", { style: "currency", currency: cur || "TRY" });

export function TierAssign({ email, tiers, current }: { email: string | null; tiers: { id: string; name: string; percent: number }[]; current: string | null }) {
  const [value, setValue] = React.useState(current ?? "");
  const [saving, setSaving] = React.useState(false);
  if (!email) return <div className="text-sm text-muted-foreground">E-postası olmayan müşteriye tip atanamaz.</div>;
  if (!tiers.length) return <div className="text-sm text-muted-foreground">Henüz tip tanımlı değil — <a className="text-primary hover:underline" href="/customers/tiers">Müşteri Tipleri</a>.</div>;
  const save = async (next: string) => {
    setSaving(true);
    try {
      const r = await assignCustomerTier(email, next || null);
      if (!r.ok) { toast.error(r.error ?? "Kaydedilemedi"); return; }
      setValue(next);
      const bad = (r.sites ?? []).filter((s) => !s.ok);
      if (bad.length) toast.warning(`Kaydedildi; ${bad.map((s) => `${s.site}: ${s.note}`).join(" · ")}`, { duration: 9000 });
      else toast.success(next ? "Tip atandı ve sitelere gönderildi." : "Tip kaldırıldı.");
    } catch { toast.error("Kaydedilemedi (bağlantı hatası)."); }
    finally { setSaving(false); }
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <BadgePercent className="size-4 text-muted-foreground" />
      <select className="h-9 rounded-md border bg-background px-2 text-sm" value={value} disabled={saving} onChange={(e) => save(e.target.value)}>
        <option value="">Bireysel (tip yok)</option>
        {tiers.map((t) => <option key={t.id} value={t.id}>{t.name} — %{t.percent}</option>)}
      </select>
      {saving && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
      <span className="text-xs text-muted-foreground">İndirim, müşteri sitede <strong>{email}</strong> hesabıyla giriş yapınca uygulanır.</span>
    </div>
  );
}

function Address({ title, a }: { title: string; a: CustomerAddress | null }) {
  return (
    <div className="rounded-md border p-3">
      <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground"><MapPin className="size-3.5" /> {title}</div>
      {!a ? <div className="text-sm text-muted-foreground">—</div> : (
        <div className="space-y-0.5 text-sm">
          {a.name && <div className="font-medium">{a.name}</div>}
          {a.company && <div>{a.company}</div>}
          {a.address && <div>{a.address}</div>}
          {(a.city || a.state || a.postcode) && <div>{[a.city, a.state, a.postcode].filter(Boolean).join(" / ")}</div>}
          {a.phone && <div className="text-muted-foreground">Tel: {a.phone}</div>}
          {a.email && <div className="text-muted-foreground">{a.email}</div>}
          {a.extra.map((x) => <div key={x.label} className="text-xs"><span className="text-muted-foreground">{x.label}:</span> {x.value}</div>)}
        </div>
      )}
    </div>
  );
}

export function SiteInsights({ customerKey }: { customerKey: string }) {
  const [data, setData] = React.useState<CustomerSiteInsight[] | null>(null);
  const [err, setErr] = React.useState(false);
  React.useEffect(() => {
    let alive = true;
    getCustomerSiteInsights(customerKey).then((d) => { if (alive) setData(d); }).catch(() => { if (alive) setErr(true); });
    return () => { alive = false; };
  }, [customerKey]);

  if (err) return <div className="mb-4 rounded-lg border bg-card p-4 text-sm text-amber-700">Site bilgileri alınamadı. Sayfayı yenileyin.</div>;
  if (!data) return <div className="mb-4 flex items-center gap-2 rounded-lg border bg-card p-4 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Sitelerden adres, sepet ve hesap bilgisi okunuyor…</div>;
  if (!data.length) return <div className="mb-4 rounded-lg border bg-card p-4 text-sm text-muted-foreground">Bu müşterinin WooCommerce sitesinde siparişi yok (adres/sepet bilgisi yalnız sitelerden okunur).</div>;
  return (
    <div className="mb-4 space-y-3">
      {data.map((s) => (
        <div key={s.channelId} className="rounded-lg border bg-card p-4">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold">{s.site}</h3>
            {s.orderNumber && <span className="text-xs text-muted-foreground">adresler son siparişten (#{s.orderNumber})</span>}
            {s.consent === "subscribed" && <Badge variant="success" className="gap-1"><MailCheck className="size-3" /> Kampanya izni var</Badge>}
            {s.consent === "withdrawn" && <Badge variant="outline">Kampanya iznini geri çekti</Badge>}
            {s.supported && s.consent == null && <Badge variant="outline">Kampanya izni yok</Badge>}
            {s.error && <span className="text-xs text-amber-700">{s.error}</span>}
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <Address title="Fatura adresi" a={s.billing} />
            <Address title="Teslimat adresi" a={s.shipping} />
          </div>
          {!s.supported ? (
            <div className="mt-3 text-xs text-muted-foreground">Son aktiflik, sepet ve kampanya izni için sitedeki Velocity eklentisi ≥0.74.0 olmalı.</div>
          ) : (
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <div className="rounded-md border p-3 text-sm">
                <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground"><Clock className="size-3.5" /> Hesap</div>
                {!s.account ? <div className="text-muted-foreground">Sitede üyeliği yok (misafir sipariş).</div> : (
                  <div className="space-y-0.5">
                    <div>Son aktiflik: <strong>{s.account.lastActive ? `${dt(s.account.lastActive)} (${ago(s.account.lastActive)})` : "—"}</strong></div>
                    <div>Üyelik: {dt(s.account.registered)}</div>
                    <div className="text-xs text-muted-foreground">KVKK onayı: {s.account.kvkkAt ? dt(s.account.kvkkAt) : "kayıt yok"}</div>
                  </div>
                )}
              </div>
              <div className="rounded-md border p-3 text-sm">
                <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground"><ShoppingCart className="size-3.5" /> Sepet</div>
                {!s.cart?.count ? <div className="text-muted-foreground">Sepet boş.</div> : (
                  <div>
                    <div className="mb-1">{s.cart.count} ürün · <strong>{money(s.cart.total, s.cart.currency)}</strong>{s.cart.updated && <span className="text-xs text-muted-foreground"> · {ago(s.cart.updated)}</span>}</div>
                    <ul className="space-y-0.5 text-xs">
                      {s.cart.items.map((it, i) => (
                        <li key={i} className="flex justify-between gap-2">
                          <a href={it.url} target="_blank" rel="noreferrer" className="truncate hover:underline">{it.qty} × {it.name}</a>
                          <span className="tabular-nums">{money(it.total, s.cart!.currency)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

