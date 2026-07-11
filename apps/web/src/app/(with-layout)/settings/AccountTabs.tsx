"use client";
import React from "react";
import { toast } from "sonner";
import { signOut } from "next-auth/react";
import { Loader2, Save, KeyRound, Bell, Receipt, ArrowUpCircle, RefreshCw, Trash2, ShieldAlert, CheckCheck } from "lucide-react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  updateProfileAction, changePasswordAction, setCommercialConsentAction, saveBillingAction,
  requestAccountDeletionAction, markAllReadAction,
} from "./actions";
import { startRenewalPayment, startUpgradePayment } from "@/app/(onboarding)/onboarding/actions";

export interface UpgradeOption { id: string; name: string; diffTry: number | null; diffUsd: number }
interface Company { legalName: string; taxOffice: string; taxNumber: string; website: string; billingAddress: string; city: string; district: string; postalCode: string; phone: string; email: string }
interface OrderItem { id: string; date: string; packageName: string | null; cycle: string | null; amountTry: string; status: string; provider: string; isUpgrade: boolean }
interface NotifItem { id: string; title: string; body: string; level: string; date: string; read: boolean }
interface SubView { state: string; packageName: string | null; cycle: string | null; remainingDays: number; graceDaysLeft: number; periodEnd: string | null }

const money = (n: number | string) => Number(n).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ORDER_STATUS: Record<string, { label: string; variant: "success" | "secondary" | "destructive" | "outline" }> = {
  success: { label: "Başarılı", variant: "success" }, failed: { label: "Başarısız", variant: "destructive" },
  initiated: { label: "Başlatıldı", variant: "outline" }, pending: { label: "Bekliyor", variant: "secondary" }, refunded: { label: "İade", variant: "secondary" },
};

export function AccountTabs({ initialTab, user, company, commercialConsent, subState, upgrades, orders, notifications }: {
  initialTab?: string;
  user: { name: string; email: string; phone: string };
  company: Company | null;
  commercialConsent: boolean;
  subState: SubView | null;
  upgrades: UpgradeOption[];
  orders: OrderItem[];
  notifications: NotifItem[];
}) {
  const [busy, setBusy] = React.useState<string | null>(null);
  const [profile, setProfile] = React.useState({ name: user.name, phone: user.phone });
  const [pw, setPw] = React.useState({ current: "", next: "", confirm: "" });
  const [consent, setConsent] = React.useState(commercialConsent);
  const [bill, setBill] = React.useState<Company>(company ?? { legalName: "", taxOffice: "", taxNumber: "", website: "", billingAddress: "", city: "", district: "", postalCode: "", phone: "", email: "" });
  const [delText, setDelText] = React.useState("");

  const run = async (key: string, fn: () => Promise<{ ok: boolean; error?: string }>, okMsg: string) => {
    setBusy(key);
    const r = await fn();
    setBusy(null);
    if (!r.ok) { toast.error(r.error ?? "İşlem başarısız"); return false; }
    toast.success(okMsg);
    return true;
  };

  return (
    <Tabs defaultValue={initialTab || "hesap"}>
      <TabsList className="mb-4 flex-wrap">
        <TabsTrigger value="hesap">Hesap Bilgileri</TabsTrigger>
        <TabsTrigger value="guvenlik">Güvenlik</TabsTrigger>
        <TabsTrigger value="iletisim">İletişim & Bildirim</TabsTrigger>
        <TabsTrigger value="fatura">Fatura Bilgileri</TabsTrigger>
        <TabsTrigger value="abonelik">Abonelik</TabsTrigger>
        <TabsTrigger value="satinalimlar">Satın Alımlar</TabsTrigger>
        <TabsTrigger value="hesap-silme">Hesap Silme</TabsTrigger>
      </TabsList>

      {/* Hesap Bilgileri */}
      <TabsContent value="hesap">
        <Card><CardContent className="max-w-lg space-y-4 pt-6">
          <div className="space-y-1.5"><Label>E-posta</Label><Input value={user.email} readOnly className="bg-muted/40" /><p className="text-xs text-muted-foreground">Giriş e-postası değiştirilemez.</p></div>
          <div className="space-y-1.5"><Label>Ad Soyad</Label><Input value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} /></div>
          <div className="space-y-1.5"><Label>Telefon</Label><Input type="tel" value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} placeholder="05XX XXX XX XX" /></div>
          <Button onClick={() => run("profile", () => updateProfileAction(profile), "Hesap bilgileri güncellendi.")} disabled={busy === "profile"}>
            {busy === "profile" ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Kaydet
          </Button>
        </CardContent></Card>
      </TabsContent>

      {/* Güvenlik */}
      <TabsContent value="guvenlik">
        <Card><CardContent className="max-w-lg space-y-4 pt-6">
          <div className="space-y-1.5"><Label>Mevcut Şifre</Label><Input type="password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} autoComplete="current-password" /></div>
          <div className="space-y-1.5"><Label>Yeni Şifre</Label><Input type="password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} autoComplete="new-password" /><p className="text-xs text-muted-foreground">En az 8 karakter.</p></div>
          <div className="space-y-1.5"><Label>Yeni Şifre (Tekrar)</Label><Input type="password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} autoComplete="new-password" /></div>
          <Button onClick={async () => { if (await run("pw", () => changePasswordAction(pw), "Şifreniz değiştirildi.")) setPw({ current: "", next: "", confirm: "" }); }} disabled={busy === "pw"}>
            {busy === "pw" ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />} Şifreyi Değiştir
          </Button>
        </CardContent></Card>
      </TabsContent>

      {/* İletişim & Bildirim */}
      <TabsContent value="iletisim">
        <div className="grid gap-4 lg:grid-cols-2">
          <Card><CardContent className="space-y-4 pt-6">
            <h3 className="font-semibold">İletişim Tercihleri</h3>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={consent} className="mt-0.5 size-4 rounded border-input accent-primary"
                onChange={async (e) => {
                  const v = e.target.checked;
                  setConsent(v);
                  const r = await setCommercialConsentAction(v);
                  if (!r.ok) { setConsent(!v); toast.error(r.error ?? "Kaydedilemedi"); } else toast.success(v ? "Ticari ileti onayı verildi." : "Ticari ileti onayı geri çekildi.");
                }} />
              <span className="text-muted-foreground">Kampanya, duyuru ve fırsatlar için <strong className="text-foreground">SMS/E-posta</strong> ile iletişimi kabul ediyorum. (Ticari İleti Onayı — dilediğiniz an geri çekebilirsiniz)</span>
            </label>
            <p className="text-xs text-muted-foreground">Her tercih değişikliği KVKK gereği tarihiyle birlikte kayıt altına alınır. Hizmet e-postaları (ödeme, güvenlik) bu tercihten etkilenmez.</p>
          </CardContent></Card>
          <Card><CardContent className="space-y-3 pt-6">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 font-semibold"><Bell className="size-4 text-primary" /> Son Bildirimler</h3>
              <Button size="sm" variant="outline" onClick={() => run("read", async () => ({ ok: (await markAllReadAction()).ok }), "Tümü okundu işaretlendi.")} disabled={busy === "read"}><CheckCheck className="size-4" /> Tümünü Okundu İşaretle</Button>
            </div>
            <div className="max-h-72 space-y-2 overflow-auto">
              {notifications.length === 0 && <p className="text-sm text-muted-foreground">Bildirim yok.</p>}
              {notifications.map((n) => (
                <div key={n.id} className={`rounded-md border p-2 text-sm ${n.read ? "opacity-60" : ""}`}>
                  <div className="font-medium">{n.title}</div>
                  {n.body && <div className="text-xs text-muted-foreground">{n.body}</div>}
                  <div className="mt-0.5 text-[10px] text-muted-foreground">{n.date}</div>
                </div>
              ))}
            </div>
          </CardContent></Card>
        </div>
      </TabsContent>

      {/* Fatura Bilgileri */}
      <TabsContent value="fatura">
        <Card><CardContent className="max-w-2xl space-y-4 pt-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5"><Label>Resmi Ünvan *</Label><Input value={bill.legalName} onChange={(e) => setBill({ ...bill, legalName: e.target.value })} /></div>
            <div className="space-y-1.5"><Label>Vergi Dairesi</Label><Input value={bill.taxOffice} onChange={(e) => setBill({ ...bill, taxOffice: e.target.value })} /></div>
            <div className="space-y-1.5"><Label>Vergi No *</Label><Input value={bill.taxNumber} onChange={(e) => setBill({ ...bill, taxNumber: e.target.value })} /></div>
            <div className="space-y-1.5"><Label>Web Sitesi</Label><Input value={bill.website} onChange={(e) => setBill({ ...bill, website: e.target.value })} /></div>
          </div>
          <div className="space-y-1.5"><Label>Fatura Adresi</Label><textarea rows={2} value={bill.billingAddress} onChange={(e) => setBill({ ...bill, billingAddress: e.target.value })} className="w-full rounded-md border border-input bg-transparent p-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none" /></div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5"><Label>İl</Label><Input value={bill.city} onChange={(e) => setBill({ ...bill, city: e.target.value })} /></div>
            <div className="space-y-1.5"><Label>İlçe</Label><Input value={bill.district} onChange={(e) => setBill({ ...bill, district: e.target.value })} /></div>
            <div className="space-y-1.5"><Label>Posta Kodu</Label><Input value={bill.postalCode} onChange={(e) => setBill({ ...bill, postalCode: e.target.value })} /></div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5"><Label>Telefon</Label><Input value={bill.phone} onChange={(e) => setBill({ ...bill, phone: e.target.value })} /></div>
            <div className="space-y-1.5"><Label>Fatura E-postası</Label><Input type="email" value={bill.email} onChange={(e) => setBill({ ...bill, email: e.target.value })} /></div>
          </div>
          <Button onClick={() => run("bill", () => saveBillingAction(bill), "Fatura bilgileri güncellendi.")} disabled={busy === "bill"}>
            {busy === "bill" ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Kaydet
          </Button>
        </CardContent></Card>
      </TabsContent>

      {/* Abonelik: yenileme + üst pakete fark ödeyerek geçiş */}
      <TabsContent value="abonelik">
        <div className="grid gap-4 lg:grid-cols-2">
          <Card><CardContent className="space-y-4 pt-6">
            <h3 className="font-semibold">Mevcut Paket</h3>
            {subState?.packageName ? (
              <>
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <Badge variant="secondary">{subState.packageName}</Badge>
                  <span className="text-muted-foreground">{subState.cycle === "yearly" ? "Yıllık" : "Aylık"}</span>
                  {subState.state === "active" && <span className="text-muted-foreground">· {subState.remainingDays} gün kaldı{subState.periodEnd ? ` (${subState.periodEnd})` : ""}</span>}
                  {subState.state === "grace" && <span className="font-medium text-destructive">· Süre doldu — {subState.graceDaysLeft} gün içinde yenileyin</span>}
                </div>
                {(subState.state === "grace" || subState.remainingDays <= 7) && (
                  <form action={startRenewalPayment}>
                    <Button type="submit"><RefreshCw className="size-4" /> Paketi Yenile ve Öde</Button>
                  </form>
                )}
                {subState.state === "active" && subState.remainingDays > 7 && (
                  <p className="text-xs text-muted-foreground">Yenileme, dönem sonuna 7 gün kala açılır.</p>
                )}
              </>
            ) : <p className="text-sm text-muted-foreground">Aktif abonelik bulunamadı.</p>}
          </CardContent></Card>

          <Card><CardContent className="space-y-3 pt-6">
            <h3 className="flex items-center gap-2 font-semibold"><ArrowUpCircle className="size-4 text-primary" /> Üst Pakete Geç</h3>
            {subState?.state !== "active" ? (
              <p className="text-sm text-muted-foreground">Yükseltme için aboneliğinizin aktif olması gerekir{subState?.state === "grace" ? " — önce paketinizi yenileyin" : ""}.</p>
            ) : upgrades.length === 0 ? (
              <p className="text-sm text-muted-foreground">Şu an geçebileceğiniz daha üst bir paket yok.</p>
            ) : (
              <>
                <p className="text-xs text-muted-foreground">Kalan dönem için yalnız <strong>fiyat farkını</strong> ödersiniz; paket hemen değişir, dönem sonu aynı kalır.</p>
                <div className="space-y-2">
                  {upgrades.map((u) => (
                    <form key={u.id} action={startUpgradePayment} className="flex items-center justify-between rounded-lg border p-3">
                      <input type="hidden" name="packageId" value={u.id} />
                      <div><div className="text-sm font-medium">{u.name}</div><div className="text-xs text-muted-foreground">Fark: {u.diffTry != null ? `₺${money(u.diffTry)}` : `$${u.diffUsd.toFixed(2)}`}</div></div>
                      <Button type="submit" size="sm">Farkı Öde & Geç</Button>
                    </form>
                  ))}
                </div>
              </>
            )}
          </CardContent></Card>
        </div>
      </TabsContent>

      {/* Satın Alımlar */}
      <TabsContent value="satinalimlar">
        <Card><CardContent className="pt-6">
          <h3 className="mb-3 flex items-center gap-2 font-semibold"><Receipt className="size-4 text-primary" /> Ödeme Geçmişi</h3>
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/40"><tr className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-3 py-2">Tarih</th><th className="px-3 py-2">Açıklama</th><th className="px-3 py-2 text-right">Tutar</th><th className="px-3 py-2">Yöntem</th><th className="px-3 py-2">Durum</th>
              </tr></thead>
              <tbody>
                {orders.length === 0 ? (
                  <tr><td colSpan={5} className="px-3 py-8 text-center text-muted-foreground">Henüz ödeme kaydınız yok.</td></tr>
                ) : orders.map((o) => {
                  const st = ORDER_STATUS[o.status] ?? { label: o.status, variant: "secondary" as const };
                  return (
                    <tr key={o.id} className="border-b last:border-0">
                      <td className="px-3 py-2 whitespace-nowrap">{o.date}</td>
                      <td className="px-3 py-2">{o.isUpgrade ? "Paket Yükseltme (fark)" : o.packageName ?? "Abonelik"}{o.cycle ? <span className="ml-1 text-xs text-muted-foreground">({o.cycle === "yearly" ? "Yıllık" : "Aylık"})</span> : null}</td>
                      <td className="px-3 py-2 text-right tabular-nums">₺{money(o.amountTry)}</td>
                      <td className="px-3 py-2 text-xs uppercase text-muted-foreground">{o.provider}</td>
                      <td className="px-3 py-2"><Badge variant={st.variant}>{st.label}</Badge></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent></Card>
      </TabsContent>

      {/* Hesap Silme (KVKK) */}
      <TabsContent value="hesap-silme">
        <Card className="border-destructive/40"><CardContent className="max-w-xl space-y-4 pt-6">
          <h3 className="flex items-center gap-2 font-semibold text-destructive"><ShieldAlert className="size-4" /> Hesabı Sil (KVKK)</h3>
          <p className="text-sm text-muted-foreground">
            KVKK kapsamında hesabınızın ve kişisel verilerinizin silinmesini talep edebilirsiniz. Talebinizle birlikte
            <strong className="text-foreground"> hesabınız derhal askıya alınır</strong> (tüm kullanıcıların erişimi kapanır) ve
            verileriniz, yasal saklama süreleri gözetilerek <strong className="text-foreground">30 gün içinde kalıcı olarak imha edilir</strong>.
            Bu işlem geri alınamaz.
          </p>
          <div className="space-y-1.5">
            <Label>Onaylamak için <strong>HESABIMI SİL</strong> yazın</Label>
            <Input value={delText} onChange={(e) => setDelText(e.target.value)} placeholder="HESABIMI SİL" />
          </div>
          <Button variant="destructive" disabled={busy === "del" || delText.trim().toUpperCase() !== "HESABIMI SİL"}
            onClick={async () => {
              const ok = await run("del", () => requestAccountDeletionAction(delText), "Silme talebiniz alındı. Oturumunuz kapatılıyor…");
              if (ok) setTimeout(() => signOut({ callbackUrl: "/" }), 1500);
            }}>
            {busy === "del" ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />} Hesabımı Kalıcı Olarak Sil
          </Button>
        </CardContent></Card>
      </TabsContent>
    </Tabs>
  );
}
