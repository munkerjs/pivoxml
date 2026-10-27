"use client";
// Sipariş detayı > Fatura / Teslimat adresi düzenleme. WooCommerce siparişine doğrudan yazılır (updateOrderAddresses):
// il = WooCommerce il kodu (TR34), ilçe = city (eklentinin ödeme sayfasıyla aynı), fatura tipi + TCKN / vergi bilgisi
// Velocity eklentisinin sipariş meta'sına. Yalnız değişen alanlar gönderilir; değişiklik özeti siparişe not düşer.
import React from "react";
import { toast } from "sonner";
import { Copy, Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { TR_PLATES, districtsOf, isValidTckn, trStateCode, trStateName } from "@/lib/tr-geo";
import { updateOrderAddresses, type OrderAddressInput, type WooAddress, type WooInvoiceInfo, type WooOrderDetail } from "../../actions";

type Kind = "billing" | "shipping";
const PROVINCES = Object.entries(TR_PLATES).map(([n, name]) => ({ value: `TR${n}`, label: name, search: `${name} ${n}` }))
  .sort((a, b) => a.label.localeCompare(b.label, "tr"));
const COUNTRIES = [
  { value: "TR", label: "Türkiye" }, { value: "DE", label: "Almanya" }, { value: "NL", label: "Hollanda" }, { value: "GB", label: "Birleşik Krallık" },
  { value: "US", label: "ABD" }, { value: "AZ", label: "Azerbaycan" }, { value: "CY", label: "Kıbrıs" }, { value: "FR", label: "Fransa" },
];

function fromWoo(a: WooAddress): OrderAddressInput {
  return {
    first_name: a.firstName, last_name: a.lastName, company: a.company, address_1: a.address1, address_2: a.address2,
    // İl adı yazılmış eski siparişlerde de seçim çalışsın: ad → kod.
    city: a.city, state: a.country && a.country !== "TR" ? a.state : (trStateCode(a.state) || a.state), postcode: a.postcode,
    country: a.country || "TR", phone: a.phone, email: a.email,
  };
}

function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return <div className={`space-y-1 ${className ?? ""}`}><Label className="text-xs text-muted-foreground">{label}</Label>{children}</div>;
}

function AddressFields({ kind, v, set }: { kind: Kind; v: OrderAddressInput; set: (patch: Partial<OrderAddressInput>) => void }) {
  const isTR = (v.country || "TR") === "TR";
  const ilName = isTR ? trStateName(v.state) : "";
  const districts = isTR && ilName ? districtsOf(ilName) : [];
  // Listede olmayan ilçe (eski/elle yazılmış) kaybolmasın: mevcut değer seçeneklere eklenir.
  const districtOpts = [...new Set([...(v.city && !districts.includes(v.city) ? [v.city] : []), ...districts])].map((d) => ({ value: d, label: d }));
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Ad"><Input value={v.first_name} onChange={(e) => set({ first_name: e.target.value })} /></Field>
      <Field label="Soyad"><Input value={v.last_name} onChange={(e) => set({ last_name: e.target.value })} /></Field>
      <Field label="Firma (opsiyonel)" className="sm:col-span-2"><Input value={v.company} onChange={(e) => set({ company: e.target.value })} /></Field>
      <Field label="Telefon"><Input type="tel" inputMode="tel" value={v.phone} onChange={(e) => set({ phone: e.target.value })} placeholder="05xx xxx xx xx" /></Field>
      {kind === "billing"
        ? <Field label="E-posta"><Input type="email" value={v.email ?? ""} onChange={(e) => set({ email: e.target.value })} /></Field>
        : <div className="hidden sm:block" />}
      <Field label="Ülke">
        <SearchSelect value={v.country || "TR"} allLabel="Türkiye" onChange={(c) => set({ country: c || "TR", ...(c && c !== "TR" ? {} : { state: "", city: "" }) })}
          options={[...COUNTRIES, ...(v.country && !COUNTRIES.some((c) => c.value === v.country) ? [{ value: v.country, label: v.country }] : [])]} />
      </Field>
      {isTR ? (
        <Field label="İl">
          <SearchSelect value={v.state} allLabel="— İl seçin —" options={PROVINCES} onChange={(s) => set({ state: s ?? "", city: "" })} />
        </Field>
      ) : (
        <Field label="Eyalet / Bölge"><Input value={v.state} onChange={(e) => set({ state: e.target.value })} /></Field>
      )}
      {isTR ? (
        <Field label="İlçe">
          {districts.length ? (
            <SearchSelect value={v.city} allLabel="— İlçe seçin —" allowCustom options={districtOpts} onChange={(c) => set({ city: c ?? "" })} />
          ) : (
            <Input value={v.city} onChange={(e) => set({ city: e.target.value })} placeholder={v.state ? "İlçe" : "Önce il seçin"} />
          )}
        </Field>
      ) : (
        <Field label="Şehir"><Input value={v.city} onChange={(e) => set({ city: e.target.value })} /></Field>
      )}
      <Field label="Posta kodu"><Input value={v.postcode} inputMode="numeric" onChange={(e) => set({ postcode: e.target.value })} /></Field>
      <Field label="Açık adres (mahalle, cadde/sokak, bina/daire no)" className="sm:col-span-2">
        <textarea className="min-h-16 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm" value={v.address_1} onChange={(e) => set({ address_1: e.target.value })} />
      </Field>
      <Field label="Adres satırı 2 (opsiyonel)" className="sm:col-span-2"><Input value={v.address_2} onChange={(e) => set({ address_2: e.target.value })} /></Field>
    </div>
  );
}

export function AddressEditModal({ open, onClose, channelId, orderId, order, initialTab, onSaved }: {
  open: boolean; onClose: () => void; channelId: string; orderId: number; order: WooOrderDetail; initialTab: Kind;
  onSaved: (o: WooOrderDetail) => void;
}) {
  const [tab, setTab] = React.useState<Kind>(initialTab);
  const [billing, setBilling] = React.useState<OrderAddressInput>(() => fromWoo(order.billing));
  const [shipping, setShipping] = React.useState<OrderAddressInput>(() => fromWoo(order.shipping));
  const [inv, setInv] = React.useState<WooInvoiceInfo>(order.invoice);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    if (!open) return;
    setTab(initialTab); setBilling(fromWoo(order.billing)); setShipping(fromWoo(order.shipping)); setInv(order.invoice);
  }, [open, initialTab, order]);

  const copyBillingToShipping = () => {
    setShipping((s) => ({ ...s, first_name: billing.first_name, last_name: billing.last_name, company: billing.company, address_1: billing.address_1,
      address_2: billing.address_2, city: billing.city, state: billing.state, postcode: billing.postcode, country: billing.country, phone: billing.phone }));
    toast.success("Fatura adresi teslimata kopyalandı — kaydetmeyi unutmayın.");
  };

  const tcknWarn = inv.type === "bireysel" && inv.tckn.replace(/\D/g, "") && !isValidTckn(inv.tckn.replace(/\D/g, ""));
  const save = async () => {
    setBusy(true);
    try {
      const r = await updateOrderAddresses(channelId, orderId, { billing, shipping, invoice: inv });
      if (r.ok && r.order) { toast.success("Adres bilgileri siteye kaydedildi"); onSaved(r.order); onClose(); }
      else toast.error(r.error ?? "Kaydedilemedi");
    } catch { toast.error("Bağlantı hatası — kaydedilemedi."); }
    finally { setBusy(false); }
  };

  const tabBtn = (k: Kind, label: string) => (
    <button type="button" onClick={() => setTab(k)} className={`border-b-2 px-3 py-2 text-sm font-medium ${tab === k ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}>{label}</button>
  );

  return (
    <Modal open={open} onClose={() => !busy && onClose()} title={`Adres Bilgileri · Sipariş #${order.number}`} className="max-w-2xl">
      <div className="space-y-4">
        <div className="flex border-b">{tabBtn("billing", "Fatura")}{tabBtn("shipping", "Teslimat")}</div>

        {tab === "billing" ? (
          <div className="space-y-4">
            <AddressFields kind="billing" v={billing} set={(p) => setBilling((b) => ({ ...b, ...p }))} />
            <div className="rounded-lg border p-3">
              <div className="mb-2 flex flex-wrap items-center gap-3">
                <span className="text-sm font-medium">Fatura tipi</span>
                {(["bireysel", "kurumsal"] as const).map((t) => (
                  <label key={t} className="flex items-center gap-1.5 text-sm">
                    <input type="radio" name="fatura-tipi" className="size-4" checked={inv.type === t} onChange={() => setInv((i) => ({ ...i, type: t }))} /> {t === "bireysel" ? "Bireysel" : "Kurumsal"}
                  </label>
                ))}
                {inv.type === "" && <span className="text-xs text-muted-foreground">(siparişte kayıtlı değil)</span>}
              </div>
              {inv.type === "bireysel" && (
                <Field label="TC Kimlik No">
                  <Input value={inv.tckn} inputMode="numeric" maxLength={11} onChange={(e) => setInv((i) => ({ ...i, tckn: e.target.value.replace(/\D/g, "") }))} />
                  {tcknWarn && <p className="text-xs text-amber-700 dark:text-amber-400">TC Kimlik No algoritmaya uymuyor — kontrol edin.</p>}
                </Field>
              )}
              {inv.type === "kurumsal" && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Firma ünvanı" className="sm:col-span-2"><Input value={inv.firma} onChange={(e) => setInv((i) => ({ ...i, firma: e.target.value }))} /></Field>
                  <Field label="Vergi dairesi"><Input value={inv.vergiDairesi} onChange={(e) => setInv((i) => ({ ...i, vergiDairesi: e.target.value }))} /></Field>
                  <Field label="Vergi no (VKN 10 / TCKN 11 hane)"><Input value={inv.vergiNo} inputMode="numeric" maxLength={11} onChange={(e) => setInv((i) => ({ ...i, vergiNo: e.target.value.replace(/\D/g, "") }))} /></Field>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex justify-end"><Button variant="outline" size="sm" onClick={copyBillingToShipping}><Copy className="size-4" /> Fatura adresini kopyala</Button></div>
            <AddressFields kind="shipping" v={shipping} set={(p) => setShipping((s) => ({ ...s, ...p }))} />
          </div>
        )}

        <p className="text-xs text-muted-foreground">Kaydedince sitedeki siparişe yazılır; değişiklik özeti siparişe özel not olarak düşer. Müşteriye e-posta gönderilmez. Kargo firmasına daha önce iletilmiş gönderilerde adresi kargo firmasından da güncelleyin.</p>
        <div className="flex justify-end gap-2 border-t pt-3">
          <Button variant="outline" onClick={onClose} disabled={busy}>Vazgeç</Button>
          <Button onClick={save} disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Kaydet</Button>
        </div>
      </div>
    </Modal>
  );
}
