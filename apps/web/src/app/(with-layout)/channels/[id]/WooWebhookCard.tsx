"use client";
// WooCommerce gerçek-zamanlı sipariş webhook'u: URL + gizli anahtar + kurulum yönergesi.
import React from "react";
import { toast } from "sonner";
import { Zap, Copy, RefreshCw, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { copyToClipboard } from "@/lib/clipboard";
import { confirmDialog } from "@/lib/confirm";
import { getWebhookInfoAction, regenWebhookSecretAction } from "./actions";

export function WooWebhookCard({ channelId }: { channelId: string }) {
  const [info, setInfo] = React.useState<{ url: string; secret: string } | null>(null);
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  const load = async () => {
    setBusy(true);
    const r = await getWebhookInfoAction(channelId);
    setBusy(false);
    if (!r.ok) { toast.error(r.error); return; }
    setInfo({ url: r.url, secret: r.secret }); setOpen(true);
  };
  const copy = async (t: string, label: string) => { (await copyToClipboard(t)) ? toast.success(`${label} kopyalandı`) : toast.error("Kopyalanamadı"); };
  const regen = async () => {
    if (!(await confirmDialog({ text: "Gizli anahtar yenilensin mi? Woo'daki webhook'un 'Secret' alanını da güncellemen gerekir, yoksa siparişler düşmez.", danger: true, confirmText: "Yenile" }))) return;
    const r = await regenWebhookSecretAction(channelId);
    if (!r.ok) { toast.error(r.error); return; }
    setInfo((p) => (p ? { ...p, secret: r.secret } : p)); toast.success("Yeni anahtar üretildi");
  };

  return (
    <div className="mb-3 rounded-lg border bg-card">
      <button type="button" onClick={() => (info ? setOpen((o) => !o) : load())} className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm">
        <Zap className="size-4 text-primary" />
        <span className="font-medium">Gerçek-zamanlı sipariş (Webhook)</span>
        <span className="text-xs text-muted-foreground">— siparişler 30 dk beklemeden anında düşsün</span>
        <ChevronDown className={`ml-auto size-4 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && info && (
        <div className="space-y-3 border-t p-3 text-sm">
          <Field label="Teslimat URL'i" value={info.url} onCopy={() => copy(info.url, "URL")} />
          <Field label="Gizli Anahtar (Secret)" value={info.secret} mono onCopy={() => copy(info.secret, "Anahtar")} extra={
            <Button variant="ghost" size="sm" onClick={regen}><RefreshCw className="size-3.5" /> Yenile</Button>
          } />
          <div className="rounded-md bg-muted/40 p-2.5 text-xs text-muted-foreground">
            <p className="mb-1 font-medium text-foreground">WooCommerce kurulumu:</p>
            <ol className="ml-4 list-decimal space-y-0.5">
              <li>WooCommerce → Ayarlar → Gelişmiş → <strong>Webhooks</strong> → Yeni ekle.</li>
              <li>Konu (Topic): <strong>Order created</strong> (bir tane daha: <strong>Order updated</strong>).</li>
              <li>Teslimat URL: yukarıdaki URL. Secret: yukarıdaki anahtar. Durum: Etkin.</li>
              <li>Kaydet. Bundan sonra her sipariş anında havuza düşer (30 dk cron yedek kalır).</li>
            </ol>
          </div>
        </div>
      )}
      {busy && <div className="border-t px-3 py-2 text-xs text-muted-foreground">Yükleniyor…</div>}
    </div>
  );
}

function Field({ label, value, onCopy, mono, extra }: { label: string; value: string; onCopy: () => void; mono?: boolean; extra?: React.ReactNode }) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between"><span className="text-xs text-muted-foreground">{label}</span>{extra}</div>
      <div className="flex items-center gap-1.5">
        <code className={`min-w-0 flex-1 truncate rounded bg-muted px-2 py-1.5 text-xs ${mono ? "font-mono" : ""}`}>{value}</code>
        <Button variant="outline" size="sm" onClick={onCopy}><Copy className="size-3.5" /></Button>
      </div>
    </div>
  );
}
