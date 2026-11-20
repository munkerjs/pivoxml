"use client";
import React from "react";
import { toast } from "sonner";
import { Download, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { listMarketingConsents, type ConsentRow } from "../actions";

const SRC: Record<string, string> = { register: "Üyelik", checkout: "Ödeme", newsletter_shortcode: "Bülten formu" };
const dt = (v: string | null) => (v ? new Date(v).toLocaleString("tr-TR") : "—");

export function ConsentsView({ sites }: { sites: { id: string; name: string }[] }) {
  const [site, setSite] = React.useState(sites[0]?.id ?? "");
  const [rows, setRows] = React.useState<ConsentRow[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [q, setQ] = React.useState("");

  const load = React.useCallback(async (id: string) => {
    if (!id) return;
    setLoading(true); setError(null);
    try {
      const r = await listMarketingConsents(id);
      if (!r.ok) { setRows([]); setError(r.error ?? "Liste alınamadı."); return; }
      setRows(r.rows);
    } catch { setRows([]); setError("Liste alınamadı (bağlantı hatası)."); }
    finally { setLoading(false); }
  }, []);
  React.useEffect(() => { void load(site); }, [site, load]);

  const shown = React.useMemo(() => {
    const s = q.trim().toLocaleLowerCase("tr");
    return (rows ?? []).filter((r) => !s || r.email.includes(s) || (r.name ?? "").toLocaleLowerCase("tr").includes(s));
  }, [rows, q]);

  const download = () => {
    const list = [...new Set(shown.map((r) => r.email))];
    if (!list.length) { toast.warning("İndirilecek e-posta yok."); return; }
    const blob = new Blob([list.join("\n") + "\n"], { type: "text/plain;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `kampanya-izinleri-${(sites.find((s) => s.id === site)?.name ?? "site").replace(/[^\p{L}\p{N}]+/gu, "-")}.txt`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  if (!sites.length) return <div className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">WooCommerce siteniz yok.</div>;
  return (
    <div className="rounded-lg border bg-card">
      <div className="flex flex-wrap items-center gap-2 border-b p-3">
        <select className="h-9 rounded-md border bg-background px-2 text-sm" value={site} onChange={(e) => setSite(e.target.value)}>
          {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <Input className="h-9 w-64" placeholder="E-posta / ad ara…" value={q} onChange={(e) => setQ(e.target.value)} />
        <Button type="button" variant="outline" size="sm" onClick={() => load(site)} disabled={loading}>
          {loading ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Yenile</Button>
        <Button type="button" size="sm" onClick={download} disabled={!shown.length}><Download className="size-4" /> E-postaları indir (.txt)</Button>
        <span className="ml-auto text-sm text-muted-foreground">{shown.length} kişi</span>
      </div>
      {error && <div className="p-3 text-sm text-amber-700">{error}</div>}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
            <tr><th className="p-2 font-medium">E-posta</th><th className="p-2 font-medium">Ad</th><th className="p-2 font-medium">Nereden</th><th className="p-2 font-medium">İzin tarihi</th></tr>
          </thead>
          <tbody>
            {shown.slice(0, 1000).map((r) => (
              <tr key={r.email} className="border-t">
                <td className="p-2">{r.email}</td><td className="p-2">{r.name || "—"}</td>
                <td className="p-2">{SRC[r.source] ?? r.source}</td><td className="p-2">{dt(r.consentedAt)}</td>
              </tr>
            ))}
            {!loading && rows && !shown.length && !error && <tr><td colSpan={4} className="p-4 text-center text-muted-foreground">Henüz kampanya izni veren kişi yok.</td></tr>}
          </tbody>
        </table>
        {shown.length > 1000 && <div className="p-2 text-xs text-muted-foreground">İlk 1000 kişi gösteriliyor; indirilen dosyada tamamı var.</div>}
      </div>
    </div>
  );
}
