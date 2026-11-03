"use client";
// Etsy (Open API v3 + Awin) ve eBay (Browse API + Partner Network) hesap ayarları. Anahtarlar sunucuda şifreli; ekrana yalnız
// varlık + son 4 hane gelir. "Bağlantıyı test et" formda yazılan (henüz kaydedilmemiş) değerle, yoksa kayıtlı anahtarla dener.
import React from "react";
import { toast } from "sonner";
import { Loader2, Save, Trash2, PlugZap, Store, Gavel } from "lucide-react";
import type { AffiliateSettingsView } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EBAY_MARKETS } from "@/lib/affiliate/ebay";
import { saveAffiliateSettingsAction, testEtsyConnectionAction, testEbayConnectionAction } from "../actions";

type SaveInput = Parameters<typeof saveAffiliateSettingsAction>[0];
type Busy = null | "save" | "test" | "remove";
interface TestRes { ok: boolean; message: string }

async function saveSettings(input: SaveInput, onSaved: (v: AffiliateSettingsView) => void, okMsg = "Kaydedildi."): Promise<boolean> {
  const r = await saveAffiliateSettingsAction(input);
  if (!r.ok) { toast.error(r.error); return false; }
  if (r.data) onSaved(r.data);
  toast.success(okMsg);
  return true;
}

function TestResult({ res }: { res: TestRes | null }) {
  if (!res) return null;
  return <p role="status" className={`text-xs ${res.ok ? "text-emerald-700 dark:text-emerald-400" : "text-destructive"}`}>{res.message}</p>;
}

function Actions({ busy, canRemove, canTest, onRemove, onTest, onSave }: { busy: Busy; canRemove: boolean; canTest: boolean; onRemove: () => void; onTest: () => void; onSave: () => void }) {
  return (
    <div className="flex flex-wrap justify-end gap-2">
      {canRemove && (
        <Button variant="ghost" size="sm" className="mr-auto text-destructive hover:text-destructive" onClick={onRemove} disabled={!!busy} title="Anahtarı kaldır">
          {busy === "remove" ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
        </Button>
      )}
      <Button variant="outline" onClick={onTest} disabled={!!busy || !canTest}>
        {busy === "test" ? <Loader2 className="size-4 animate-spin" /> : <PlugZap className="size-4" />} Bağlantıyı test et
      </Button>
      <Button onClick={onSave} disabled={!!busy}>{busy === "save" ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Kaydet</Button>
    </div>
  );
}

/** Etsy: Open API v3 anahtarı (veri) + Awin kimlikleri (ortaklık bağlantısı). */
export function EtsyCard({ view, onSaved }: { view: AffiliateSettingsView; onSaved: (v: AffiliateSettingsView) => void }) {
  const e = view.etsy;
  const [key, setKey] = React.useState("");
  const [secret, setSecret] = React.useState("");
  const [pub, setPub] = React.useState(e.awinPublisherId);
  const [mid, setMid] = React.useState(e.awinEtsyMid);
  const [busy, setBusy] = React.useState<Busy>(null);
  const [test, setTest] = React.useState<TestRes | null>(null);
  const tagged = !!(e.awinPublisherId && e.awinEtsyMid);

  const onSave = async () => {
    setBusy("save");
    try {
      const ok = await saveSettings({ ...(key.trim() ? { etsyKeystring: key.trim() } : {}), ...(secret.trim() ? { etsySecret: secret.trim() } : {}), awinPublisherId: pub, awinEtsyMid: mid }, onSaved);
      if (ok) { setKey(""); setSecret(""); }
    } finally { setBusy(null); }
  };
  const onTest = async () => {
    setBusy("test"); setTest(null);
    try {
      const r = await testEtsyConnectionAction({ keystring: key, secret });
      setTest(r.ok ? (r.data ?? null) : { ok: false, message: r.error });
    } finally { setBusy(null); }
  };
  const onRemove = async () => {
    if (!window.confirm("Etsy API anahtarı ve shared secret kaldırılsın mı? Etsy ürünleri yeniden toplanamaz.")) return;
    setBusy("remove");
    try { await saveSettings({ etsyKeystring: "", etsySecret: "" }, onSaved, "Etsy anahtarı kaldırıldı."); } finally { setBusy(null); }
  };

  return (
    <Card className={e.hasKey && !tagged ? "border-amber-500/50" : undefined}>
      <CardContent className="space-y-3 py-4">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Store className="size-4" /> Etsy — Open API + Awin
          <span className={`ml-auto text-xs font-normal ${e.hasKey ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground"}`}>{e.hasKey ? "Bağlı" : "Bağlı değil"}</span>
        </div>
        <p className="text-xs text-muted-foreground">
          Etsy ürün verisi yalnız resmi Open API v3&apos;ten alınır (sayfa kazınmaz). Etsy geliştirici uygulamanızın <strong>keystring</strong> ve
          {" "}<strong>shared secret</strong> değerlerini girin. Ortaklık Awin üzerinden: Awin yayıncı kimliğiniz ve Etsy reklamveren kimliği
          (pazara göre değişir; Awin panelinde Etsy programında görünür). Bu ikisi boşsa sitedeki Etsy bağlantısı ortaklıksız olur.
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="space-y-1">
            <Label className="text-xs" htmlFor="etsy-key">Keystring</Label>
            <Input id="etsy-key" type="password" autoComplete="off" value={key} onChange={(x) => setKey(x.target.value)} placeholder={e.hasKey ? `Kayıtlı (…${e.keyHint})` : "Etsy uygulama keystring"} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs" htmlFor="etsy-secret">Shared secret</Label>
            <Input id="etsy-secret" type="password" autoComplete="off" value={secret} onChange={(x) => setSecret(x.target.value)} placeholder={e.hasSecret ? "Kayıtlı — değiştirmek için girin" : "Etsy shared secret"} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs" htmlFor="awin-pub">Awin yayıncı kimliği</Label>
            <Input id="awin-pub" inputMode="numeric" value={pub} onChange={(x) => setPub(x.target.value)} placeholder="ör. 123456" className="font-mono" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs" htmlFor="awin-mid">Awin Etsy reklamveren kimliği</Label>
            <Input id="awin-mid" inputMode="numeric" value={mid} onChange={(x) => setMid(x.target.value)} placeholder="awinmid (pazara göre)" className="font-mono" />
          </div>
        </div>
        {e.hasKey && !tagged && <p className="text-[11px] text-amber-700 dark:text-amber-400">Awin kimlikleri eksik: Etsy bağlantıları ortaklıksız gider, satış size yazılmaz.</p>}
        <TestResult res={test} />
        <Actions busy={busy} canRemove={e.hasKey || e.hasSecret} canTest={e.hasKey || !!key.trim()} onRemove={onRemove} onTest={onTest} onSave={onSave} />
      </CardContent>
    </Card>
  );
}

/** eBay: Browse API (OAuth client credentials) + eBay Partner Network kampanya numarası. */
export function EbayCard({ view, onSaved }: { view: AffiliateSettingsView; onSaved: (v: AffiliateSettingsView) => void }) {
  const b = view.ebay;
  const [clientId, setClientId] = React.useState(b.clientId);
  const [secret, setSecret] = React.useState("");
  const [camp, setCamp] = React.useState(b.campaignId);
  const [market, setMarket] = React.useState(b.marketplace);
  const [busy, setBusy] = React.useState<Busy>(null);
  const [test, setTest] = React.useState<TestRes | null>(null);
  const connected = !!(b.clientId && b.hasSecret);

  const onSave = async () => {
    setBusy("save");
    try {
      const ok = await saveSettings({ ebayClientId: clientId, ...(secret.trim() ? { ebayClientSecret: secret.trim() } : {}), ebayCampaignId: camp, ebayMarketplace: market }, onSaved);
      if (ok) setSecret("");
    } finally { setBusy(null); }
  };
  const onTest = async () => {
    setBusy("test"); setTest(null);
    try {
      const r = await testEbayConnectionAction({ clientId, clientSecret: secret, marketplace: market, campaignId: camp });
      setTest(r.ok ? (r.data ?? null) : { ok: false, message: r.error });
    } finally { setBusy(null); }
  };
  const onRemove = async () => {
    if (!window.confirm("eBay client secret kaldırılsın mı? eBay ürünleri yeniden toplanamaz.")) return;
    setBusy("remove");
    try { await saveSettings({ ebayClientSecret: "" }, onSaved, "eBay anahtarı kaldırıldı."); } finally { setBusy(null); }
  };

  return (
    <Card className={connected && !b.campaignId ? "border-amber-500/50" : undefined}>
      <CardContent className="space-y-3 py-4">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Gavel className="size-4" /> eBay — Browse API + Partner Network
          <span className={`ml-auto text-xs font-normal ${connected ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground"}`}>{connected ? "Bağlı" : "Bağlı değil"}</span>
        </div>
        <p className="text-xs text-muted-foreground">
          eBay ilan verisi yalnız resmi Browse API&apos;den alınır. eBay geliştirici hesabınızdaki üretim (Production) anahtar setinin
          {" "}<strong>App ID (client id)</strong> ve <strong>Cert ID (client secret)</strong> değerlerini girin. eBay Partner Network (EPN)
          kampanya numaranızla bağlantılar ortaklıklı oluşur. Pazar, linkin alan adından anlaşılamadığında kullanılır.
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="space-y-1">
            <Label className="text-xs" htmlFor="ebay-id">Client id (App ID)</Label>
            <Input id="ebay-id" autoComplete="off" value={clientId} onChange={(x) => setClientId(x.target.value)} placeholder="Ad-Uygulama-PRD-…" className="font-mono" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs" htmlFor="ebay-secret">Client secret (Cert ID)</Label>
            <Input id="ebay-secret" type="password" autoComplete="off" value={secret} onChange={(x) => setSecret(x.target.value)} placeholder={b.hasSecret ? `Kayıtlı (…${b.secretHint})` : "PRD-…"} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs" htmlFor="ebay-camp">EPN kampanya numarası</Label>
            <Input id="ebay-camp" inputMode="numeric" value={camp} onChange={(x) => setCamp(x.target.value)} placeholder="ör. 5338123456" className="font-mono" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs" htmlFor="ebay-market">Varsayılan pazar</Label>
            <select id="ebay-market" value={market} onChange={(x) => setMarket(x.target.value)} className="h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm">
              {Object.entries(EBAY_MARKETS).map(([id, m]) => <option key={id} value={id}>{m.name} ({m.domain})</option>)}
            </select>
          </div>
        </div>
        {connected && !b.campaignId && <p className="text-[11px] text-amber-700 dark:text-amber-400">EPN kampanya numarası eksik: eBay bağlantıları ortaklıksız gider, satış size yazılmaz.</p>}
        <TestResult res={test} />
        <Actions busy={busy} canRemove={b.hasSecret} canTest={!!clientId.trim() && (b.hasSecret || !!secret.trim())} onRemove={onRemove} onTest={onTest} onSave={onSave} />
      </CardContent>
    </Card>
  );
}
