"use client";
// Feed formu > "IP Adresi Bilgilendirmesi": bazı XML tedarikçileri erişim için IP yetkisi ister.
// Sunucunun ÇIKIŞ IP'si burada gösterilir; kullanıcı kopyalayıp tedarikçiye iletir.
import React from "react";
import { toast } from "sonner";
import { Copy, Check, Loader2, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getServerOutboundIp } from "./formActions";

export function ServerIpInfo() {
  const [ip, setIp] = React.useState<string | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [copied, setCopied] = React.useState(false);

  // Accordion içeriği yalnız AÇILINCA mount olur → IP tespiti tembel çalışır.
  React.useEffect(() => {
    let alive = true;
    getServerOutboundIp().then((r) => {
      if (!alive) return;
      setIp(r.ip); setErr(r.error ?? null); setLoading(false);
    });
    return () => { alive = false; };
  }, []);

  const copy = async () => {
    if (!ip) return;
    try {
      await navigator.clipboard.writeText(ip);
      setCopied(true); toast.success("IP adresi kopyalandı");
      setTimeout(() => setCopied(false), 1500);
    } catch { toast.error("Kopyalanamadı — elle seçip kopyalayın."); }
  };

  return (
    <div className="space-y-3 text-sm">
      <p className="text-muted-foreground">
        Bazı tedarikçiler XML adreslerini yalnız <strong>yetkili IP adreslerine</strong> açar.
        Tedarikçiniz IP istiyorsa aşağıdaki adresi iletin — sunucumuz XML&apos;i bu IP üzerinden çeker.
      </p>

      {loading ? (
        <div className="flex items-center gap-2 text-muted-foreground"><Loader2 className="size-4 animate-spin" /> IP adresi alınıyor…</div>
      ) : ip ? (
        <div className="flex flex-wrap items-center gap-2">
          <code className="select-all rounded-md border bg-muted/50 px-3 py-2 font-mono text-base font-semibold tracking-wide">{ip}</code>
          <Button type="button" variant="outline" size="sm" onClick={copy}>
            {copied ? <Check className="size-4 text-emerald-600" /> : <Copy className="size-4" />} {copied ? "Kopyalandı" : "Kopyala"}
          </Button>
        </div>
      ) : (
        <div className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-400">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>IP adresi otomatik tespit edilemedi{err ? ` (${err})` : ""}. Sistem yöneticinize sunucunun çıkış IP&apos;sini sorabilirsiniz.</span>
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        Not: Sunucu taşınırsa bu adres değişebilir; tedarikçiye ilettiğiniz IP&apos;yi güncellemeniz gerekir.
      </p>
    </div>
  );
}
