"use client";
import React from "react";
import { toast } from "sonner";
import { Plus, Loader2, Copy, Settings2, KeyRound, Store } from "lucide-react";
import type { ShopRow } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { TR_PROVINCE_NAMES, districtsOf } from "@/lib/tr-geo";
import { confirmDialog } from "@/lib/confirm";
import { listShopsAction, createShopAction, updateShopAction, resetShopPasswordAction, portalStatusAction } from "./actions";

type NewForm = { name: string; email: string; phone: string; address: string; city: string; district: string; loginEmail: string; password: string; productLimit: string; fulfillmentMode: "pickup" | "dropship"; safetyBuffer: string; profitMargin: string };
const EMPTY: NewForm = { name: "", email: "", phone: "", address: "", city: "", district: "", loginEmail: "", password: "", productLimit: "500", fulfillmentMode: "pickup", safetyBuffer: "1", profitMargin: "" };

export function ShopsClient() {
  const [shops, setShops] = React.useState<ShopRow[]>([]);
  const [status, setStatus] = React.useState<{ enabled: boolean; count: number; limit: number | null }>({ enabled: true, count: 0, limit: null });
  const [loading, setLoading] = React.useState(true);
  const [wizard, setWizard] = React.useState(false);
  const [f, setF] = React.useState<NewForm>(EMPTY);
  const [busy, setBusy] = React.useState(false);
  const [result, setResult] = React.useState<{ link: string; loginEmail: string; password: string } | null>(null);
  const [edit, setEdit] = React.useState<ShopRow | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    const [s, st] = await Promise.all([listShopsAction(), portalStatusAction()]);
    setShops(s); setStatus(st); setLoading(false);
  }, []);
  React.useEffect(() => { void load(); }, [load]);

  const atLimit = status.limit != null && status.count >= status.limit;
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const copy = (text: string) => { void navigator.clipboard?.writeText(text); toast.success("Kopyalandı"); };

  const create = async () => {
    if (!f.name.trim()) { toast.error("Dükkân adı gerekli."); return; }
    if (!f.loginEmail.trim()) { toast.error("Giriş e-postası gerekli."); return; }
    setBusy(true);
    const r = await createShopAction(
      { name: f.name, email: f.email || null, phone: f.phone || null, address: f.address.trim() || null, city: f.city || null, district: f.district || null, productLimit: parseInt(f.productLimit, 10) || 500, fulfillmentMode: f.fulfillmentMode, safetyBuffer: parseInt(f.safetyBuffer, 10) || 0, profitMargin: f.profitMargin.trim() ? f.profitMargin.trim().replace(",", ".") : null },
      { email: f.loginEmail, password: f.password || undefined },
    );
    setBusy(false);
    if (!r.ok) { toast.error(r.error ?? "İşlem başarısız"); return; }
    setResult({ link: `${origin}${r.link}`, loginEmail: r.loginEmail!, password: r.password! });
    setF(EMPTY); void load();
  };

  const saveEdit = async () => {
    if (!edit) return;
    setBusy(true);
    const r = await updateShopAction(edit.supplierId, {
      productLimit: edit.productLimit, fulfillmentMode: edit.fulfillmentMode as "pickup" | "dropship",
      safetyBuffer: edit.safetyBuffer, status: edit.status as "active" | "suspended", address: edit.address ?? null,
      city: edit.city ?? null, district: edit.district ?? null,
      profitMargin: edit.profitMargin != null && String(edit.profitMargin).trim() !== "" ? String(edit.profitMargin).trim().replace(",", ".") : null,
    });
    setBusy(false);
    if (!r.ok) { toast.error(r.error ?? "İşlem başarısız"); return; }
    toast.success(r.synced ? `Kaydedildi — ${r.synced} ürünün fiyat/stoğu güncellendi, sitelere gönderiliyor.` : "Kaydedildi"); setEdit(null); void load();
  };

  const resetPw = async (s: ShopRow) => {
    if (!(await confirmDialog({ text: `${s.name} için yeni parola üretilsin mi? Eski parola geçersiz olur.`, confirmText: "Evet, üret" }))) return;
    const r = await resetShopPasswordAction(s.supplierId);
    if (!r.ok) { toast.error(r.error ?? "İşlem başarısız"); return; }
    setResult({ link: `${origin}/portal`, loginEmail: s.loginEmail ?? "", password: r.password! });
  };

  return (
    <div className="space-y-3">
      {!status.enabled && (
        <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-400">
          Tedarikçi Portalı paketinizde etkin değil. Dükkân oluşturmak için paketinizi yükseltmeniz gerekir.
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-muted-foreground">Lokal dükkânlara giriş paneli açın; girdikleri ürünler kataloğunuza akar.</p>
        <div className="ml-auto flex items-center gap-2">
          <Badge variant={atLimit ? "destructive" : "secondary"}>{status.count} / {status.limit ?? "∞"} dükkân</Badge>
          <Button size="sm" onClick={() => { setResult(null); setWizard(true); }} disabled={!status.enabled || atLimit}>
            <Plus className="size-4" /> Yeni Dükkân
          </Button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/40"><tr className="text-left text-xs uppercase tracking-wide text-muted-foreground">
            <th className="px-3 py-2">Dükkân</th><th className="px-3 py-2">Giriş E-postası</th><th className="px-3 py-2">Ürün</th>
            <th className="px-3 py-2">Teslim</th><th className="px-3 py-2">Durum</th><th className="px-3 py-2 text-right">İşlem</th>
          </tr></thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={6} className="px-3 py-10 text-center text-muted-foreground"><Loader2 className="mx-auto size-5 animate-spin" /></td></tr>
            ) : shops.length === 0 ? (
              <tr><td colSpan={6} className="px-3 py-10 text-center text-muted-foreground">Henüz dükkân yok.</td></tr>
            ) : shops.map((s) => (
              <tr key={s.supplierId} className="border-b last:border-0 hover:bg-accent/40">
                <td className="px-3 py-2"><div className="flex items-center gap-2"><Store className="size-4 text-muted-foreground" /><span className="font-medium">{s.name}</span></div></td>
                <td className="px-3 py-2 font-mono text-xs">{s.loginEmail ?? "—"}</td>
                <td className="px-3 py-2">{s.productCount} / {s.productLimit}</td>
                <td className="px-3 py-2">{s.fulfillmentMode === "dropship" ? "Dükkân kargolar" : "Sen teslim alırsın"}</td>
                <td className="px-3 py-2">{s.status === "suspended" ? <Badge variant="destructive">Askıda</Badge> : <Badge variant="success">Aktif</Badge>}</td>
                <td className="px-3 py-2">
                  <div className="flex justify-end gap-1">
                    <Button variant="ghost" size="sm" onClick={() => setEdit({ ...s })}><Settings2 className="size-4" /> Ayarlar</Button>
                    <Button variant="ghost" size="sm" onClick={() => resetPw(s)}><KeyRound className="size-4" /> Parola</Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Yeni Dükkân sihirbazı / sonuç */}
      <Modal open={wizard} onClose={() => { setWizard(false); setResult(null); }} title={result ? "Dükkân Oluşturuldu" : "Yeni Dükkân"} className="max-w-lg">
        {result ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">Bu bilgileri dükkâna iletin. <strong>Parola yalnızca şimdi görünür.</strong></p>
            {[["Erişim Linki", result.link], ["Kullanıcı Adı", result.loginEmail], ["Parola", result.password]].map(([k, v]) => (
              <div key={k}>
                <Label>{k}</Label>
                <div className="flex gap-2"><Input readOnly value={v} className="font-mono" /><Button variant="outline" size="icon" onClick={() => copy(v)}><Copy className="size-4" /></Button></div>
              </div>
            ))}
            <div className="flex justify-end pt-1"><Button onClick={() => { setWizard(false); setResult(null); }}>Tamam</Button></div>
          </div>
        ) : (
          <div className="space-y-3">
            <div><Label>Dükkân Adı *</Label><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Örn. Merkez Kırtasiye" /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>İletişim E-postası</Label><Input value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
              <div><Label>Telefon</Label><Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>İl</Label><SearchSelect value={f.city} onChange={(v) => setF({ ...f, city: v, district: "" })} options={TR_PROVINCE_NAMES.map((n) => ({ value: n, label: n }))} placeholder="İl seçin…" /></div>
              <div><Label>İlçe</Label><SearchSelect value={f.district} onChange={(v) => setF({ ...f, district: v })} options={districtsOf(f.city).map((n) => ({ value: n, label: n }))} placeholder={f.city ? "İlçe seçin…" : "Önce il seçin"} /></div>
            </div>
            <div><Label>Adres</Label><textarea value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} rows={3} placeholder="Cadde, sokak, no… (il/ilçe yukarıda)" className="flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring" /></div>
            <div className="grid grid-cols-3 gap-3">
              <div><Label>Ürün Limiti</Label><Input value={f.productLimit} onChange={(e) => setF({ ...f, productLimit: e.target.value })} inputMode="numeric" /></div>
              <div><Label>Teslim</Label><SearchSelect value={f.fulfillmentMode} onChange={(v) => setF({ ...f, fulfillmentMode: (v as "pickup" | "dropship") || "pickup" })} options={[{ value: "pickup", label: "Sen teslim alırsın" }, { value: "dropship", label: "Dükkân kargolar" }]} /></div>
              <div><Label>Güvenlik Payı</Label><Input value={f.safetyBuffer} onChange={(e) => setF({ ...f, safetyBuffer: e.target.value })} inputMode="numeric" /></div>
            </div>
            <div><Label>Kâr Oranı (%)</Label><Input value={f.profitMargin} onChange={(e) => setF({ ...f, profitMargin: e.target.value })} inputMode="decimal" placeholder="ör. 25" /></div>
            <p className="text-[11px] text-muted-foreground">Kâr: dükkânın fiyatının (KDV hariç) üzerine eklenir, satış fiyatına KDV ayrıca eklenir. Güvenlik payı: dükkân stoğundan düşülür (ör. 1 → dükkânda 3 varsa sitede 2 görünür).</p>
            <div className="rounded-md border p-3 space-y-3">
              <p className="text-xs font-medium text-muted-foreground">Giriş Bilgileri (parolayı boş bırakırsanız otomatik üretilir)</p>
              <div className="grid grid-cols-2 gap-3">
                <div><Label>Giriş E-postası *</Label><Input value={f.loginEmail} onChange={(e) => setF({ ...f, loginEmail: e.target.value })} placeholder="dukkan@ornek.com" /></div>
                <div><Label>Parola</Label><Input value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} placeholder="(otomatik)" /></div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="outline" onClick={() => setWizard(false)} disabled={busy}>Vazgeç</Button>
              <Button onClick={create} disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} Oluştur</Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Dükkân ayarları */}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit ? `${edit.name} — Ayarlar` : ""} className="max-w-md">
        {edit && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Ürün Limiti</Label><Input value={String(edit.productLimit)} onChange={(e) => setEdit({ ...edit, productLimit: parseInt(e.target.value, 10) || 0 })} inputMode="numeric" /></div>
              <div><Label>Güvenlik Payı</Label><Input value={String(edit.safetyBuffer)} onChange={(e) => setEdit({ ...edit, safetyBuffer: parseInt(e.target.value, 10) || 0 })} inputMode="numeric" /></div>
            </div>
            <div><Label>Kâr Oranı (%)</Label><Input value={edit.profitMargin ?? ""} onChange={(e) => setEdit({ ...edit, profitMargin: e.target.value })} inputMode="decimal" placeholder="ör. 25" /></div>
            <p className="text-[11px] text-muted-foreground">Kâr: dükkânın fiyatının (KDV hariç) üzerine eklenir, satış fiyatına KDV ayrıca eklenir. Güvenlik payı: dükkân stoğundan düşülür (ör. 1 → dükkânda 3 varsa sitede 2 görünür).</p>
            <div><Label>Teslim Modu</Label><SearchSelect value={edit.fulfillmentMode} onChange={(v) => setEdit({ ...edit, fulfillmentMode: (v as string) || "pickup" })} options={[{ value: "pickup", label: "Sen teslim alırsın" }, { value: "dropship", label: "Dükkân kargolar" }]} /></div>
            <div><Label>Durum</Label><SearchSelect value={edit.status} onChange={(v) => setEdit({ ...edit, status: (v as string) || "active" })} options={[{ value: "active", label: "Aktif" }, { value: "suspended", label: "Askıya al" }]} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>İl</Label><SearchSelect value={edit.city ?? ""} onChange={(v) => setEdit({ ...edit, city: v || null, district: null })} options={TR_PROVINCE_NAMES.map((n) => ({ value: n, label: n }))} placeholder="İl seçin…" /></div>
              <div><Label>İlçe</Label><SearchSelect value={edit.district ?? ""} onChange={(v) => setEdit({ ...edit, district: v || null })} options={districtsOf(edit.city ?? "").map((n) => ({ value: n, label: n }))} placeholder={edit.city ? "İlçe seçin…" : "Önce il seçin"} /></div>
            </div>
            <div><Label>Adres</Label><textarea value={edit.address ?? ""} onChange={(e) => setEdit({ ...edit, address: e.target.value })} rows={3} placeholder="Cadde, sokak, no… (il/ilçe yukarıda)" className="flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring" /></div>
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="outline" onClick={() => setEdit(null)} disabled={busy}>Vazgeç</Button>
              <Button onClick={saveEdit} disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : null} Kaydet</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
