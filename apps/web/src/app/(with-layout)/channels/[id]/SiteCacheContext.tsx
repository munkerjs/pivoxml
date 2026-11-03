"use client";
// Site detayı canlı veri önbelleği — istemci tarafı: durum, "Güncelle" (tümünü tazele) ilerlemesi, açılışta eksikleri
// arka planda doldurma ve sekmelerin "son güncelleme" damgası. Sunucu uçları: ./siteCacheActions.
import React from "react";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, Clock, Loader2, RefreshCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { relTimeTr, SITE_RESOURCE_LABEL, type SiteListResource, type SiteResource } from "@/lib/channels/siteCacheKeys";
import { getCachedSiteList, getSiteCacheStatus, refreshSiteResource, type SiteListItem, type SiteResourceStatus } from "./siteCacheActions";

type StepState = "pending" | "running" | "ok" | "error";
interface Step { key: SiteResource; label: string; state: StepState; count?: number; error?: string }

interface Ctx {
  channelId: string;
  /** "Güncelle" bittikçe artar → açık sekmeler önbellekten (artık taze) yeniden okur. */
  version: number;
  status: SiteResourceStatus[];
  refreshing: boolean;
  steps: Step[] | null;
  refreshAll: () => Promise<void>;
  reloadStatus: () => Promise<void>;
}
const SiteCacheCtx = React.createContext<Ctx | null>(null);

export function useSiteCache(): Ctx {
  const c = React.useContext(SiteCacheCtx);
  if (!c) throw new Error("useSiteCache: SiteCacheProvider dışında kullanıldı");
  return c;
}
/** Sağlayıcı yoksa (bileşen başka bir sayfada kullanılırsa) sürüm 0 döner. */
export function useSiteCacheVersion(): number {
  return React.useContext(SiteCacheCtx)?.version ?? 0;
}

/** Göreli zamanı ("5 dk önce") canlı tutmak için 30 sn'lik tik. */
export function useNow(intervalMs = 30_000): number {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => { const t = setInterval(() => setNow(Date.now()), intervalMs); return () => clearInterval(t); }, [intervalMs]);
  return now;
}

const PARALLEL = 2; // siteyi yormadan: aynı anda en çok 2 liste

async function runPool<T>(items: T[], fn: (x: T) => Promise<void>) {
  let i = 0;
  const worker = async () => { while (i < items.length) { const x = items[i++]; await fn(x); } };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, items.length) }, worker));
}

export function SiteCacheProvider({ channelId, children }: { channelId: string; children: React.ReactNode }) {
  const [version, setVersion] = React.useState(0);
  const [status, setStatus] = React.useState<SiteResourceStatus[]>([]);
  const [steps, setSteps] = React.useState<Step[] | null>(null);
  const [refreshing, setRefreshing] = React.useState(false);
  const busy = React.useRef(false);

  const reloadStatus = React.useCallback(async () => {
    const r = await getSiteCacheStatus(channelId).catch(() => null);
    if (r?.ok) setStatus(r.resources);
  }, [channelId]);

  React.useEffect(() => { void reloadStatus(); }, [reloadStatus]);

  // Açılış: durumu oku; süresi dolmuş/hiç çekilmemiş kaynakları arka planda (sessizce) doldur. Okuma önbellek-önce
  // (fresh=false) yapılır → açık sekme kendi listesini zaten doldurduysa siteye tekrar gidilmez. Biraz beklenir ki
  // açık sekmenin kendi isteği önce gitsin.
  React.useEffect(() => {
    let stop = false;
    const t = setTimeout(async () => {
      const r = await getSiteCacheStatus(channelId).catch(() => null);
      if (stop || !r?.ok) return;
      setStatus(r.resources);
      const missing = r.resources.filter((x) => !x.fresh).map((x) => x.key);
      if (!missing.length) return;
      await runPool(missing, async (key) => { if (!stop && !busy.current) await refreshSiteResource(channelId, key, false).catch(() => null); });
      if (!stop) await reloadStatus();
    }, 1500);
    return () => { stop = true; clearTimeout(t); };
  }, [channelId, reloadStatus]);

  const refreshAll = React.useCallback(async () => {
    if (busy.current) return;
    busy.current = true; setRefreshing(true);
    const r = await getSiteCacheStatus(channelId).catch(() => null);
    const keys = (r?.resources ?? status).map((x) => x.key);
    const init: Step[] = keys.map((key) => ({ key, label: SITE_RESOURCE_LABEL[key], state: "pending" }));
    setSteps(init);
    const patch = (key: SiteResource, p: Partial<Step>) => setSteps((s) => (s ?? []).map((x) => (x.key === key ? { ...x, ...p } : x)));
    let failed = 0;
    try {
      await runPool(keys, async (key) => {
        patch(key, { state: "running" });
        const res = await refreshSiteResource(channelId, key, true).catch(() => ({ ok: false, error: "Bağlantı hatası", count: undefined }));
        if (res.ok) patch(key, { state: "ok", count: res.count });
        else { failed++; patch(key, { state: "error", error: res.error ?? "Yüklenemedi" }); }
      });
    } finally {
      busy.current = false; setRefreshing(false);
      setVersion((v) => v + 1);
      await reloadStatus();
    }
    if (failed) toast.error(`${failed} kaynak güncellenemedi — ayrıntı sayfanın üstünde.`);
    else { toast.success("Siteden tüm veriler yeniden çekildi."); setTimeout(() => setSteps((s) => (s && s.every((x) => x.state === "ok") ? null : s)), 6000); }
  }, [channelId, status, reloadStatus]);

  const value = React.useMemo<Ctx>(() => ({ channelId, version, status, refreshing, steps, refreshAll, reloadStatus }), [channelId, version, status, refreshing, steps, refreshAll, reloadStatus]);
  return (
    <SiteCacheCtx.Provider value={value}>{children}</SiteCacheCtx.Provider>
  );
}

/** Üst çubuktaki "Güncelle" düğmesi + son güncelleme özeti. */
export function SiteRefreshButton() {
  const { refreshAll, refreshing, status } = useSiteCache();
  const now = useNow();
  const ats = status.map((s) => s.at).filter((x): x is number => !!x);
  const oldest = ats.length ? Math.min(...ats) : null;
  const errors = status.filter((s) => s.error).length;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-xs text-muted-foreground" title={oldest ? `En eski liste: ${new Date(oldest).toLocaleString("tr-TR")}` : undefined}>
        {errors > 0 ? <span className="text-amber-700 dark:text-amber-400">{errors} liste son çekimde hata verdi · </span> : null}
        {oldest ? <>Önbellek: en eski liste {relTimeTr(oldest, now)}</> : status.length ? "Önbellek boş — açtıkça doldurulur" : null}
      </span>
      <Button size="sm" onClick={() => void refreshAll()} disabled={refreshing} title="Ürün, sipariş, kategori, marka, sayfa ve yazı listelerini siteden bir kez yeniden çeker">
        {refreshing ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} {refreshing ? "Güncelleniyor…" : "Güncelle"}
      </Button>
    </div>
  );
}

/** "Güncelle" ilerleme/sonuç paneli: kaynak başına durum; hata veren kaynak adıyla gösterilir. */
export function SiteRefreshPanel() {
  const { steps, refreshing } = useSiteCache();
  const [hidden, setHidden] = React.useState(false);
  React.useEffect(() => { if (refreshing) setHidden(false); }, [refreshing]);
  if (!steps || hidden) return null;
  const done = steps.filter((s) => s.state === "ok" || s.state === "error").length;
  const errs = steps.filter((s) => s.state === "error");
  return (
    <div role="status" aria-live="polite" className={`mb-4 rounded-lg border p-3 text-sm ${errs.length && !refreshing ? "border-amber-400/60 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/30" : "bg-muted/30"}`}>
      <div className="flex items-center gap-2">
        {refreshing ? <Loader2 className="size-4 animate-spin text-muted-foreground" /> : errs.length ? <AlertTriangle className="size-4 text-amber-600" /> : <CheckCircle2 className="size-4 text-emerald-600" />}
        <span className="font-medium">
          {refreshing ? `Siteden çekiliyor… ${done}/${steps.length}` : errs.length ? `${steps.length - errs.length}/${steps.length} liste güncellendi — ${errs.length} hata` : `${steps.length} liste güncellendi`}
        </span>
        {!refreshing && <button type="button" onClick={() => setHidden(true)} className="ml-auto rounded p-1 text-muted-foreground hover:text-foreground" aria-label="Kapat"><X className="size-4" /></button>}
      </div>
      <ul className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
        {steps.map((s) => (
          <li key={s.key} className="flex min-w-0 items-start gap-1.5 text-xs">
            {s.state === "running" ? <Loader2 className="mt-0.5 size-3.5 shrink-0 animate-spin" />
              : s.state === "ok" ? <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-emerald-600" />
              : s.state === "error" ? <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-600" />
              : <Clock className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />}
            <span className="min-w-0">
              <span className="font-medium">{s.label}</span>
              {s.state === "ok" && s.count != null && <span className="text-muted-foreground"> · {s.count.toLocaleString("tr-TR")}</span>}
              {s.state === "error" && <span className="break-words text-amber-800 dark:text-amber-300"> — {s.error}</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Önbellekli liste kancası (kategoriler/markalar/nitelikler/sayfalar/yazılar…). İlk açılışta önbellekten okur
 * (yoksa canlı çekip doldurur); "Güncelle" sonrası sürüm değişince yeniden okur. reload(true) = siteden canlı çek.
 * Yazma işlemlerinden sonra reload() yeterli: siteye yazan istek önbelleği zaten geçersiz kılar (tracedFetch).
 */
export function useCachedSiteList<R extends SiteListResource>(channelId: string, resource: R, opts: { enabled?: boolean; silent?: boolean } = {}) {
  const { enabled = true, silent = false } = opts;
  type Item = SiteListItem<R>;
  const version = useSiteCacheVersion();
  const [rows, setRows] = React.useState<Item[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);
  const [stamp, setStamp] = React.useState<{ at?: number; cached?: boolean }>({});
  const seq = React.useRef(0);
  const reload = React.useCallback(async (fresh = false) => {
    const my = ++seq.current;
    if (fresh) setRefreshing(true); else setLoading(true);
    try {
      const r = await getCachedSiteList(channelId, resource, fresh);
      if (my !== seq.current) return;
      if (r.ok) { setRows((r.items ?? []) as Item[]); setStamp({ at: r.fetchedAt, cached: r.cached }); }
      else if (!silent) toast.error(r.error ?? "Yüklenemedi"); // önceki satırlar korunur (bayat ama damgası görünür)
    } catch { if (my === seq.current && !silent) toast.error("Yüklenemedi — bağlantı hatası."); }
    finally { if (my === seq.current) { setLoading(false); setRefreshing(false); } }
  }, [channelId, resource, silent]);
  React.useEffect(() => { if (enabled) void reload(false); else setLoading(false); }, [reload, version, enabled]);
  return { rows, loading, refreshing, reload, fetchedAt: stamp.at, cached: stamp.cached };
}

/** Liste başlığındaki "Son güncelleme: x dk önce · önbellekten" damgası + o listeyi canlı yenileme düğmesi. */
export function CacheStamp({ at, cached, onRefresh, refreshing }: { at?: number | null; cached?: boolean; onRefresh?: () => void; refreshing?: boolean }) {
  const now = useNow();
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
      <Clock className="size-3.5" />
      <span title={at ? new Date(at).toLocaleString("tr-TR") : undefined}>
        Son güncelleme: {at ? relTimeTr(at, now) : "—"}{at && cached ? " · önbellekten" : ""}
      </span>
      {onRefresh && (
        <Button type="button" variant="ghost" size="sm" className="h-7 px-2" onClick={onRefresh} disabled={refreshing} title="Bu listeyi siteden yeniden çek">
          {refreshing ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />} Yenile
        </Button>
      )}
    </span>
  );
}
