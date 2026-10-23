// Entegrasyonlar > AI Kullanımı: hangi AI özelliği, hangi model, hangi kullanıcı ne kadar token ve maliyet harcadı.
// Kaynak ai_usage_logs (her AI isteği loglanır; başarısızlar dahil). Filtreler URL'de (?tab=usage&days=…).
import Link from "next/link";
import { getTcmbRate, listTenantAiUsers, tenantAiUsageReport, type TenantAiUsageGroup } from "@velocity/db";
import { Activity, AlertTriangle, ArrowDownToLine, ArrowUpFromLine, ChevronLeft, ChevronRight, Coins, Cpu, Sparkles, User } from "lucide-react";
import { UsageFilters } from "./UsageFilters";

/** Özellik anahtarı → kullanıcının tanıdığı ad (bilinmeyen anahtar olduğu gibi gösterilir). */
export const AI_FEATURE_LABELS: Record<string, string> = {
  "product-analysis": "Ürün analizi", "legal-pages": "Yasal sayfalar", "store-builder": "AI Mağaza Kurucu", "desi-estimate": "Desi tahmini",
  blog_image: "Blog görseli", blog: "Blog yazısı", assistant: "Pivo Asistan", assistant_diagnostic: "Pivo Asistan (teşhis)",
  ai_visibility: "AI Görünürlük", "category-tree": "Kategori ağacı", "category-consolidate": "Kategori birleştirme",
  commission_import: "Komisyon içe aktarma", purchasing_email: "Tedarik e-postası", "seo-analysis": "Toplu SEO (analiz)",
  "seo-generation": "Toplu SEO (içerik üretimi)", "growth-analysis": "Pazarlama Asistanı (analiz)", "growth-image": "Pazarlama Asistanı (görsel)", product_image: "Ürün görseli (AI)", product_image_plan: "Ürün görseli (set planı)", product_image_enhance: "Ürün görseli (netleştirme)", banner: "Banner (AI üretim)", banner_copy: "Banner (metin)", banner_style: "Banner (tasarım dili)", competition_match: "Rekabet Analizi (AI eşleşme hakemi)",
  __none: "Diğer (etiketsiz)",
};
const featureLabel = (k: string | null) => AI_FEATURE_LABELS[k || "__none"] ?? k ?? "Diğer";
const PROVIDER: Record<string, string> = {
  gemini: "Google Gemini", openai: "OpenAI", anthropic: "Anthropic", google: "Google AI Studio", groq: "Groq", cerebras: "Cerebras", openrouter: "OpenRouter",
  mistral: "Mistral", github: "GitHub Models", opencode: "OpenCode Zen", xai: "xAI Grok", deepseek: "DeepSeek", custom: "Özel bağlantı", openai_compat: "OpenAI uyumlu",
};

const usd = (n: number) => "$" + n.toLocaleString("en-US", { minimumFractionDigits: n < 1 ? 4 : 2, maximumFractionDigits: n < 1 ? 4 : 2 });
const tl = (n: number) => "₺" + n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const tok = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toLocaleString("tr-TR", { maximumFractionDigits: 2 })} M` : n >= 1_000 ? `${(n / 1_000).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} B` : n.toLocaleString("tr-TR"));
const dt = (s: string) => new Date(s).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

// TCMB USD kuru (yaklaşık TL karşılığı için) — 1 saat bellekte; erişilemezse TL gösterilmez.
let fxMemo: { rate: number; at: number } | null = null;
async function usdTry(): Promise<number | null> {
  if (fxMemo && Date.now() - fxMemo.at < 3_600_000) return fxMemo.rate;
  try {
    const rate = await getTcmbRate("USD", (u, i) => fetch(u, { ...i, signal: AbortSignal.timeout(2500) }));
    if (rate > 0) { fxMemo = { rate, at: Date.now() }; return rate; }
  } catch { /* kur yoksa yalnız USD */ }
  return fxMemo?.rate ?? null;
}

export type UsageParams = { days?: string; feature?: string; user?: string; status?: string; page?: string };

export async function AiUsageTab({ tenantId, params }: { tenantId: string; params: UsageParams }) {
  const days = params.days === undefined ? 30 : Math.max(0, Number(params.days) || 0);
  const page = Math.max(0, Number(params.page ?? 0) || 0);
  const PAGE = 50;
  const [r, users, rate] = await Promise.all([
    tenantAiUsageReport(tenantId, { days, feature: params.feature || undefined, userId: params.user || undefined, status: params.status || undefined, page, pageSize: PAGE }),
    listTenantAiUsers(tenantId),
    usdTry(),
  ]);
  const t = r.totals;
  const costDelta = days && t.prevCostUsd > 0 ? ((t.costUsd - t.prevCostUsd) / t.prevCostUsd) * 100 : null;
  const avg = t.requests - t.errors > 0 ? t.costUsd / (t.requests - t.errors) : 0;
  const maxDay = Math.max(1e-9, ...r.daily.map((d) => d.costUsd));
  const maxReq = Math.max(1, ...r.daily.map((d) => d.requests));
  const periodLabel = days ? `son ${days} gün` : "tüm zamanlar";
  const pages = Math.max(1, Math.ceil(r.logTotal / PAGE));
  const qs = (patch: Partial<UsageParams>) => {
    const p = new URLSearchParams({ tab: "usage" });
    const merged = { days: params.days, feature: params.feature, user: params.user, status: params.status, page: params.page, ...patch };
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v);
    return `/tools/ai?${p.toString()}`;
  };
  const featureOptions = [...new Set([...Object.keys(AI_FEATURE_LABELS), ...r.byFeature.map((f) => f.key)])]
    .map((k) => ({ value: k, label: featureLabel(k) })).sort((a, b) => a.label.localeCompare(b.label, "tr"));

  return (
    <div className="space-y-4">
      <UsageFilters days={String(days)} feature={params.feature ?? ""} user={params.user ?? ""} status={params.status ?? ""}
        features={featureOptions} users={users.map((u) => ({ value: u.id, label: u.email }))} />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat icon={<Coins className="size-5" />} tone="amber" label={`Toplam maliyet · ${periodLabel}`} value={usd(t.costUsd)}
          sub={[rate ? `≈ ${tl(t.costUsd * rate)}` : null, costDelta != null ? `önceki döneme göre ${costDelta >= 0 ? "+" : ""}%${costDelta.toLocaleString("tr-TR", { maximumFractionDigits: 0 })}` : null].filter(Boolean).join(" · ")} />
        <Stat icon={<Activity className="size-5" />} tone="blue" label="AI isteği" value={t.requests.toLocaleString("tr-TR")}
          sub={`${(t.requests - t.errors).toLocaleString("tr-TR")} başarılı · ortalama ${usd(avg)}/istek`} />
        <Stat icon={<ArrowDownToLine className="size-5" />} tone="violet" label="Gönderilen token (girdi)" value={tok(t.inputTokens)} sub={`${t.inputTokens.toLocaleString("tr-TR")} token`} />
        <Stat icon={<ArrowUpFromLine className="size-5" />} tone="green" label="Üretilen token (çıktı)" value={tok(t.outputTokens)} sub={`${t.outputTokens.toLocaleString("tr-TR")} token`} />
      </div>
      {t.errors > 0 && (
        <p className="flex items-center gap-2 rounded-md border border-[var(--sev-warning)]/40 bg-[color-mix(in_srgb,var(--sev-warning)_10%,transparent)] px-3 py-2 text-sm">
          <AlertTriangle className="size-4 shrink-0 text-[var(--sev-warning-fg)]" />
          {t.errors.toLocaleString("tr-TR")} istek hatayla sonuçlandı (maliyet yazılmaz). <Link href={qs({ status: "error", page: undefined })} className="font-medium text-[var(--link)] hover:underline">Hataları listele</Link>
        </p>
      )}

      <Section title="Günlük harcama" desc={`Son ${r.daily.length} gün · çubuk = maliyet, nokta = istek sayısı`}>
        <div className="flex h-36 items-end gap-[3px]">
          {r.daily.map((d) => (
            <div key={d.day} className="group relative flex h-full flex-1 flex-col justify-end" title={`${d.day}: ${usd(d.costUsd)} · ${d.requests} istek · ${tok(d.tokens)} token`}>
              <span className="absolute left-1/2 size-1.5 -translate-x-1/2 rounded-full bg-[var(--progress)]" style={{ bottom: `calc(${(d.requests / maxReq) * 100}% - 3px)`, opacity: d.requests ? 1 : 0 }} />
              <span className="w-full rounded-t-[3px] bg-[var(--chart-1)] opacity-70 group-hover:opacity-100" style={{ height: `${d.costUsd > 0 ? Math.max(3, (d.costUsd / maxDay) * 100) : 0}%` }} />
            </div>
          ))}
        </div>
        <div className="mt-1 flex justify-between text-[10px] text-muted-foreground tabular-nums">
          <span>{r.daily[0]?.day.slice(5).split("-").reverse().join(".")}</span><span>en yüksek gün {usd(maxDay > 1e-8 ? maxDay : 0)}</span><span>Bugün</span>
        </div>
      </Section>

      <div className="grid gap-3 xl:grid-cols-2">
        <Section title={<span className="flex items-center gap-1.5"><Sparkles className="size-4" /> Özelliğe göre</span>} desc="Hangi işlem ne kadar harcadı — satıra tıklayınca filtrelenir" flush>
          <GroupTable rows={r.byFeature} total={t.costUsd} label={(g) => featureLabel(g.key)} href={(g) => qs({ feature: g.key, page: undefined })} />
        </Section>
        <div className="space-y-3">
          <Section title={<span className="flex items-center gap-1.5"><Cpu className="size-4" /> Modele göre</span>} flush>
            <GroupTable rows={r.byModel} total={t.costUsd} label={(g) => <>{g.key}<span className="block text-[11px] font-normal text-muted-foreground">{PROVIDER[(g as TenantAiUsageGroup & { provider: string }).provider] ?? (g as TenantAiUsageGroup & { provider: string }).provider}</span></>} />
          </Section>
          <Section title={<span className="flex items-center gap-1.5"><User className="size-4" /> Kullanıcıya göre</span>} desc="Zamanlanmış/arka plan işleri “Sistem” olarak görünür" flush>
            <GroupTable rows={r.byUser} total={t.costUsd} label={(g) => g.key} />
          </Section>
        </div>
      </div>

      <Section title="İstek kaydı" desc={`${r.logTotal.toLocaleString("tr-TR")} istek · en yeni üstte`} flush>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b text-left text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
              <th className="px-4 py-2">Zaman</th><th className="px-3 py-2">Özellik</th><th className="px-3 py-2">Kullanıcı</th><th className="px-3 py-2">Model</th>
              <th className="px-3 py-2 text-right">Girdi</th><th className="px-3 py-2 text-right">Çıktı</th><th className="px-3 py-2 text-right">Maliyet</th><th className="px-4 py-2">Durum</th>
            </tr></thead>
            <tbody>
              {r.logs.map((l) => (
                <tr key={l.id} className="border-b last:border-0 hover:bg-muted/40">
                  <td className="px-4 py-2 whitespace-nowrap tabular-nums text-muted-foreground">{dt(l.createdAt)}</td>
                  <td className="px-3 py-2">{featureLabel(l.feature)}</td>
                  <td className="max-w-48 truncate px-3 py-2">{l.email ?? <span className="text-muted-foreground">Sistem</span>}</td>
                  <td className="px-3 py-2 font-mono text-xs">{l.modelId}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{l.inputTokens.toLocaleString("tr-TR")}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{l.outputTokens.toLocaleString("tr-TR")}</td>
                  <td className="px-3 py-2 text-right font-medium tabular-nums">{usd(l.costUsd)}</td>
                  <td className="px-4 py-2">{l.status === "ok"
                    ? <span className="rounded-full bg-[var(--sev-success-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--sev-success-fg)]">Başarılı</span>
                    : <span className="rounded-full bg-[color-mix(in_srgb,var(--sev-critical)_12%,transparent)] px-2 py-0.5 text-[11px] font-medium text-[var(--sev-critical)]">Hata</span>}</td>
                </tr>
              ))}
              {!r.logs.length && <tr><td colSpan={8} className="px-4 py-10 text-center text-muted-foreground">Bu filtrelerle AI isteği yok.</td></tr>}
            </tbody>
          </table>
        </div>
        {pages > 1 && (
          <div className="flex items-center justify-end gap-1 border-t px-4 py-2 text-xs text-muted-foreground">
            {page > 0 ? <Link href={qs({ page: String(page - 1) })} className="grid size-8 place-items-center rounded border hover:bg-muted"><ChevronLeft className="size-4" /></Link> : <span className="grid size-8 place-items-center rounded border opacity-40"><ChevronLeft className="size-4" /></span>}
            <span className="px-2 tabular-nums">{page + 1} / {pages}</span>
            {page + 1 < pages ? <Link href={qs({ page: String(page + 1) })} className="grid size-8 place-items-center rounded border hover:bg-muted"><ChevronRight className="size-4" /></Link> : <span className="grid size-8 place-items-center rounded border opacity-40"><ChevronRight className="size-4" /></span>}
          </div>
        )}
      </Section>
      <p className="text-xs text-muted-foreground">Maliyet, modelin 1 milyon token ücretinden hesaplanan tahmindir; kesin tutar sağlayıcınızın faturasındadır. Görsel üretiminde token yerine görsel başına ücret alınabilir.{rate ? ` TL karşılığı TCMB dolar kuruyla (${rate.toLocaleString("tr-TR", { maximumFractionDigits: 2 })}) yaklaşıktır.` : ""}</p>
    </div>
  );
}

const TONES = {
  amber: "bg-[color-mix(in_srgb,var(--sev-warning)_14%,transparent)] text-[var(--sev-warning-fg)]",
  blue: "bg-[color-mix(in_srgb,var(--sev-notice)_12%,transparent)] text-[var(--sev-notice)]",
  violet: "bg-[color-mix(in_srgb,var(--progress)_12%,transparent)] text-[var(--progress)]",
  green: "bg-[color-mix(in_srgb,var(--sev-success)_12%,transparent)] text-[var(--sev-success)]",
};
function Stat({ icon, tone, label, value, sub }: { icon: React.ReactNode; tone: keyof typeof TONES; label: string; value: string; sub?: string }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border bg-card p-4">
      <span className={`grid size-11 shrink-0 place-items-center rounded-xl ${TONES[tone]}`}>{icon}</span>
      <div className="min-w-0">
        <div className="text-xs font-medium text-muted-foreground">{label}</div>
        <div className="text-[24px] leading-8 font-bold tracking-tight tabular-nums">{value}</div>
        {sub && <div className="truncate text-[11px] text-muted-foreground">{sub}</div>}
      </div>
    </div>
  );
}
function Section({ title, desc, children, flush = false }: { title: React.ReactNode; desc?: string; children: React.ReactNode; flush?: boolean }) {
  return (
    <section className="min-w-0 rounded-xl border bg-card">
      <header className="px-4 pt-4 pb-3"><h3 className="text-[15px] font-semibold">{title}</h3>{desc && <p className="text-xs text-muted-foreground">{desc}</p>}</header>
      <div className={flush ? "" : "px-4 pb-4"}>{children}</div>
    </section>
  );
}
function GroupTable({ rows, total, label, href }: { rows: TenantAiUsageGroup[]; total: number; label: (g: TenantAiUsageGroup) => React.ReactNode; href?: (g: TenantAiUsageGroup) => string }) {
  if (!rows.length) return <p className="px-4 pb-6 text-sm text-muted-foreground">Kayıt yok.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead><tr className="border-y text-left text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
          <th className="px-4 py-2">Ad</th><th className="px-3 py-2 text-right">İstek</th><th className="px-3 py-2 text-right">Token (girdi / çıktı)</th><th className="px-4 py-2 text-right">Maliyet</th>
        </tr></thead>
        <tbody>
          {rows.map((g) => {
            const pct = total > 0 ? (g.costUsd / total) * 100 : 0;
            const name = <span className="font-medium">{label(g)}</span>;
            return (
              <tr key={g.key} className="border-b last:border-0 hover:bg-muted/40">
                <td className="px-4 py-2">
                  {href ? <Link href={href(g)} className="hover:underline">{name}</Link> : name}
                  <div className="mt-1 h-1 w-full max-w-40 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-[var(--chart-1)]" style={{ width: `${pct}%` }} /></div>
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{g.requests.toLocaleString("tr-TR")}{g.errors > 0 && <span className="block text-[11px] text-[var(--sev-critical)]">{g.errors} hata</span>}</td>
                <td className="px-3 py-2 text-right text-xs tabular-nums whitespace-nowrap">{tok(g.inputTokens)} / {tok(g.outputTokens)}</td>
                <td className="px-4 py-2 text-right tabular-nums"><span className="font-semibold">{usd(g.costUsd)}</span><span className="block text-[11px] text-muted-foreground">%{pct.toLocaleString("tr-TR", { maximumFractionDigits: 1 })}</span></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
