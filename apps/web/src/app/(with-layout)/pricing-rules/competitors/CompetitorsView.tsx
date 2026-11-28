"use client";
// Rakip Fiyat Takibi çalışma alanı: üstte özet (KPI) şeridi, altında sekmeler. Veri tek çağrıyla (getCompetitorDashboard).
import * as React from "react";
import { toast } from "sonner";
import { Activity, Bot, Crown, Gauge, Globe, Loader2, PlayCircle, RefreshCw, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { getCompetitorDashboard, runAllTargetsNow, type CompetitorDashboard } from "./actions";
import { Comparison } from "./Comparison";
import { Targets } from "./Targets";
import { Rules } from "./Rules";
import { Schedule } from "./Schedule";
import { Suggestions } from "./Suggestions";
import { Orders } from "./Orders";
import { Positions } from "./Positions";
import { getSuggestionCounts } from "./actions";
import { pct } from "./ui";

type Tab = "compare" | "positions" | "suggestions" | "targets" | "rules" | "orders" | "activity";

const TAB_KEYS: Tab[] = ["compare", "positions", "suggestions", "targets", "rules", "orders", "activity"];
export function CompetitorsView({ initialTab }: { initialTab?: string }) {
  const [data, setData] = React.useState<CompetitorDashboard | null>(null);
  // ?tab=suggestions vb. (Günlük Görevler bağlantıları)
  const [tab, setTab] = React.useState<Tab>(TAB_KEYS.includes(initialTab as Tab) ? (initialTab as Tab) : "compare");
  const [statusFilter, setStatusFilter] = React.useState<string>("all");
  const [running, setRunning] = React.useState(false);
  const [refreshing, setRefreshing] = React.useState(false);
  const [sugTarget, setSugTarget] = React.useState<string | undefined>(undefined);
  const [sugCount, setSugCount] = React.useState(0);
  const load = React.useCallback(async () => {
    setRefreshing(true);
    try {
      const [d, c] = await Promise.all([getCompetitorDashboard(), getSuggestionCounts().catch(() => [])]);
      setData(d); setSugCount(c.reduce((s, x) => s + x.pending, 0));
    } finally { setRefreshing(false); }
  }, []);
  React.useEffect(() => { void load(); }, [load]);
  // Ürün kartında / fiyat kurallarında değişiklik yapıp bu sekmeye dönünce fiyatlar kendiliğinden tazelensin (en sık 15 sn'de bir).
  React.useEffect(() => {
    let last = Date.now();
    const onFocus = () => { if (document.visibilityState === "visible" && Date.now() - last > 15000) { last = Date.now(); void load(); } };
    window.addEventListener("focus", onFocus); document.addEventListener("visibilitychange", onFocus);
    return () => { window.removeEventListener("focus", onFocus); document.removeEventListener("visibilitychange", onFocus); };
  }, [load]);

  if (!data) return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">{Array.from({ length: 5 }, (_, i) => <div key={i} className="vt-skel h-24 rounded-xl" />)}</div>
      <div className="vt-skel h-96 rounded-xl" />
    </div>
  );

  const owned = data.products.filter((p) => p.mscId);
  const compared = owned.filter((p) => p.diffPct != null);
  const nExp = owned.filter((p) => p.status === "expensive").length;
  const nChp = owned.filter((p) => p.status === "cheaper" || p.status === "equal").length;
  const avgDiff = compared.length ? compared.reduce((s, p) => s + (p.diffPct ?? 0), 0) / compared.length : null;
  const nAuto = owned.filter((p) => p.repriced).length;
  const failing = data.targets.filter((t) => t.health === "failing").length;
  const { count, limit } = data.usage;
  const goCompare = (f: string) => { setStatusFilter(f); setTab("compare"); };
  const runAll = async () => {
    setRunning(true);
    const r = await runAllTargetsNow();
    setRunning(false);
    if (r.ok && r.queued) toast.success(`${r.queued} rakip site sıraya alındı — fiyatlar birkaç dakika içinde güncellenir.`);
    else toast.error("Çalıştırılacak aktif rakip site yok.");
  };

  const TABS: { key: Tab; label: string; count?: number; alert?: boolean }[] = [
    { key: "compare", label: "Fiyat Karşılaştırma", count: data.products.length },
    { key: "positions", label: "Sıralama" },
    { key: "suggestions", label: "Ürün Önerileri", count: sugCount || undefined },
    { key: "targets", label: "Rakip Siteler", count: data.targets.length, alert: failing > 0 },
    { key: "rules", label: "Otomatik Fiyatlama", count: data.rules.filter((r) => r.isActive).length },
    { key: "orders", label: "Siparişler" },
    { key: "activity", label: "Etkinlik ve Takvim" },
  ];

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Kpi icon={<Gauge className="size-5" />} tone="blue" label="Takipteki ürün" value={count.toLocaleString("tr-TR")}
          sub={limit == null ? "Sınırsız paket" : `${Math.max(0, limit - count)} hak kaldı · limit ${limit}`}
          bar={limit ? Math.min(100, (count / limit) * 100) : undefined} />
        <Kpi icon={<TrendingUp className="size-5" />} tone="red" label="Pahalı olduğumuz" value={nExp.toLocaleString("tr-TR")}
          sub={owned.length ? `Takipteki ürünlerin %${Math.round((nExp / Math.max(1, owned.length)) * 100)}'i` : "Henüz karşılaştırma yok"} onClick={() => goCompare("expensive")} />
        <Kpi icon={<Crown className="size-5" />} tone="green" label="En ucuz ya da eşit" value={nChp.toLocaleString("tr-TR")}
          sub="Rakiplerin hepsinden ucuz veya aynı fiyat" onClick={() => goCompare("cheaper")} />
        <Kpi icon={<Activity className="size-5" />} tone="violet" label="Ortalama fiyat farkı" value={pct(avgDiff)}
          sub={avgDiff == null ? "Karşılaştırma bekleniyor" : avgDiff > 0 ? "En ucuz rakipten pahalıyız" : "En ucuz rakipten ucuzuz"} valueTone={avgDiff != null && avgDiff > 0 ? "bad" : avgDiff != null ? "good" : undefined} />
        <Kpi icon={<Bot className="size-5" />} tone="amber" label="Otomatik fiyatlanan" value={nAuto.toLocaleString("tr-TR")}
          sub={`${data.rules.filter((r) => r.isActive).length} aktif kural · ${data.targets.length} site${failing ? ` · ${failing} sorunlu` : ""}`} onClick={() => setTab("rules")} />
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b">
        <nav className="-mb-px flex max-w-full gap-1 overflow-x-auto [scrollbar-width:none]" role="tablist">
          {TABS.map((t) => (
            <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}
              className={cn("inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors",
                tab === t.key ? "border-[var(--link)] text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>
              {t.label}
              {t.count != null && <span className="rounded-md bg-muted px-1.5 text-[11px] tabular-nums text-muted-foreground">{t.count}</span>}
              {t.alert && <span className="size-2 rounded-full bg-[var(--sev-critical)]" title="Sorunlu site var" />}
            </button>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2 pb-1.5">
          <Button size="sm" variant="ghost" onClick={load} disabled={refreshing}>{refreshing ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Yenile</Button>
          <Button size="sm" variant="outline" onClick={runAll} disabled={running || !data.targets.length} title="Tüm rakip sitelerdeki fiyatları şimdi yeniden çek">
            {running ? <Loader2 className="size-4 animate-spin" /> : <PlayCircle className="size-4" />} Fiyatları şimdi çek
          </Button>
        </div>
      </div>

      {tab === "compare" && <Comparison data={data} reload={load} status={statusFilter} onStatus={setStatusFilter} />}
      {tab === "positions" && <Positions />}
      {tab === "suggestions" && <Suggestions key={sugTarget ?? "all"} initialTargetId={sugTarget} onChanged={load} />}
      {tab === "targets" && <Targets summary={data.targets} reload={load} onSuggestions={(id) => { setSugTarget(id); setTab("suggestions"); }} />}
      {tab === "rules" && <Rules data={data} reload={load} />}
      {tab === "orders" && <Orders data={data} reload={load} />}
      {tab === "activity" && <Schedule />}
      {!data.targets.length && tab !== "targets" && (
        <p className="flex items-center gap-2 rounded-lg border border-dashed px-3 py-2 text-xs text-muted-foreground">
          <Globe className="size-4" /> Başlamak için önce <button type="button" className="font-medium text-[var(--link)] hover:underline" onClick={() => setTab("targets")}>bir rakip site tanımlayın</button>, sonra ürünlerinize o sitedeki ürün linkini ekleyin.
        </p>
      )}
    </div>
  );
}

const TONES = {
  blue: "bg-[color-mix(in_srgb,var(--sev-notice)_12%,transparent)] text-[var(--sev-notice)]",
  red: "bg-[color-mix(in_srgb,var(--sev-critical)_12%,transparent)] text-[var(--sev-critical)]",
  green: "bg-[color-mix(in_srgb,var(--sev-success)_12%,transparent)] text-[var(--sev-success)]",
  violet: "bg-[color-mix(in_srgb,var(--progress)_12%,transparent)] text-[var(--progress)]",
  amber: "bg-[color-mix(in_srgb,var(--sev-warning)_14%,transparent)] text-[var(--sev-warning-fg)]",
};
function Kpi({ icon, tone, label, value, sub, bar, onClick, valueTone }: { icon: React.ReactNode; tone: keyof typeof TONES; label: string; value: string; sub: string; bar?: number; onClick?: () => void; valueTone?: "good" | "bad" }) {
  const body = (
    <>
      <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${TONES[tone]}`}>{icon}</span>
      <div className="min-w-0 flex-1">
        <div className="text-xs font-medium text-muted-foreground">{label}</div>
        <div className={cn("text-[22px] leading-7 font-bold tracking-tight tabular-nums", valueTone === "bad" && "text-[var(--sev-critical)]", valueTone === "good" && "text-[var(--sev-success)]")}>{value}</div>
        <div className="truncate text-[11px] text-muted-foreground">{sub}</div>
        {bar != null && <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full" style={{ width: `${bar}%`, background: bar >= 90 ? "var(--sev-critical)" : "var(--sev-notice)" }} /></div>}
      </div>
    </>
  );
  const cls = "flex items-start gap-3 rounded-xl border bg-card p-4 text-left";
  return onClick
    ? <button type="button" onClick={onClick} className={cn(cls, "transition-colors hover:border-[color-mix(in_srgb,var(--link)_40%,var(--border))]")}>{body}</button>
    : <div className={cls}>{body}</div>;
}
