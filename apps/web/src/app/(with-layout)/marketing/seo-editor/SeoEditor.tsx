"use client";
import { DEFAULT_SEO_PROMPT, effectiveSeoPrompt } from "@/lib/seo/prompt";
import { useEffect, useState } from "react";
import type {
  SeoField,
  SeoItemStage,
  SeoPagination,
  SeoMode,
  SeoPlanDetail,
  SeoProductSnapshot,
} from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  ArrowLeft,
  ArrowRight,
  Package,
  FileText,
  Sparkles,
  CalendarClock,
  CheckCircle2,
  Copy,
} from "lucide-react";
import { confirmDialog } from "@/lib/confirm";
import { PlanGrid } from "./PlanGrid";
import { ProductPickerDialog } from "./ProductPickerDialog";
import { seoTargetEligibility, selectedSeoFields } from "@/lib/seo/eligibility";
import { seoForecast } from "./forecast";
import {
  seoApproveResult,
  seoDelete,
  seoDraftSummary,
  seoPlans,
  seoCandidates,
  seoControl,
  seoDetail,
  seoInitialData,
  seoPrepare,
  seoPromptPreview,
  seoReport,
  seoSaveTemplate,
  seoScope,
  seoSelectionCount,
  type SeoEditorConfig,
} from "./actions";
const input =
  "min-w-0 w-full max-w-full rounded-md border bg-background px-3 py-2 text-sm";
const box = "min-w-0 max-w-full space-y-6 rounded-xl border bg-card p-4 sm:p-6";
const steps = [
  { id: "products", label: "Ürünler", icon: Package },
  { id: "content", label: "İçerik alanları", icon: FileText },
  { id: "prompt", label: "AI talimatları", icon: Sparkles },
  { id: "schedule", label: "Zaman ve bütçe", icon: CalendarClock },
  { id: "summary", label: "Özet ve onay", icon: CheckCircle2 },
];
const fields: [SeoField, string][] = [
  ["name", "Ürün adı (başlık)"],
  ["shortDescription", "Kısa açıklama"],
  ["longDescription", "Uzun açıklama"],
  ["metaTitle", "Meta başlık"],
  ["metaDescription", "Meta açıklaması"],
  ["metaKeywords", "Meta anahtar kelimeler"],
];
const modes: [SeoMode, string][] = [
  ["fill_empty", "Yalnız boşları doldur"],
  ["improve", "Mevcut içeriği iyileştir"],
  ["rewrite", "Yeniden yaz"],
];
const labels: Record<string, string> = {
  draft: "Taslak",
  running: "Çalışıyor",
  paused: "Duraklatıldı",
  budget_paused: "Bütçe nedeniyle duraklatıldı",
  cancelled: "İptal edildi",
  completed: "Tamamlandı",
  pending: "Bekliyor",
  analysis: "Analiz",
  generation: "Üretim",
  validation: "İçerik doğrulama",
  save: "Kartta kayıt",
  sync: "Siteye gönderim",
  verify: "Site doğrulama",
  failed: "Hata",
  skipped: "Atlandı",
  review: "İnceleme gerekiyor",
  unknown: "Kullanım belirsiz",
  verified: "Doğrulandı",
  unverified: "Doğrulanamadı",
};
function defaults(): SeoEditorConfig {
  return {
    selection: {
      mode: "explicit",
      filter: { kind: "group", op: "and", children: [] },
      includeIds: [],
      excludeIds: [],
    },
    fields: {
      shortDescription: "fill_empty",
      longDescription: "fill_empty",
      metaTitle: "fill_empty",
      metaDescription: "fill_empty",
      metaKeywords: "fill_empty",
    },
    useSupplierSource: true,
    method: "direct",
    prompt: {
      text: DEFAULT_SEO_PROMPT,
      version: 1,
    },
    budgetUsd: 10,
    schedule: {
      startAt: new Date().toISOString(),
      endAt: new Date(Date.now() + 3 * 86400000).toISOString(),
      timezone: "Europe/Istanbul",
      workStartHour: 9,
      workEndHour: 18,
    },
    targetKeywords: [],
    internalLinks: [],
  };
}
function money(value: number | string) {
  return `$${Number(value).toFixed(4)}`;
}
function Pager({
  page,
  total,
  onChange,
}: {
  page: number;
  total: number;
  onChange: (page: number) => void;
}) {
  return (
    <div className="flex items-center justify-end gap-3 text-sm">
      <span>
        {total} kayıt · Sayfa {page}/{Math.max(1, Math.ceil(total / 20))}
      </span>
      <Button
        size="sm"
        variant="outline"
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
      >
        Önceki
      </Button>
      <Button
        size="sm"
        variant="outline"
        disabled={page * 20 >= total}
        onClick={() => onChange(page + 1)}
      >
        Sonraki
      </Button>
    </div>
  );
}
export default function SeoEditor({
  initial,
}: {
  initial: Awaited<ReturnType<typeof seoInitialData>>;
}) {
  const [view, setView] = useState<"list" | "editor" | "detail">("list");
  const [step, setStep] = useState("products");
  const [draft, setDraft] = useState<{ id: string; version: number }>();
  const [dirty, setDirty] = useState(false);
  const [planSearch, setPlanSearch] = useState("");
  const [planSort, setPlanSort] = useState<"updatedAt" | "name">("updatedAt");
  const [planPage, setPlanPage] = useState(1);
  const [config, setConfig] = useState(defaults);
  const [name, setName] = useState("Yeni SEO planı");
  const [data, setData] = useState(initial);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [counts, setCounts] = useState<Awaited<
    ReturnType<typeof seoSelectionCount>
  > | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [promptPreview, setPromptPreview] = useState("");
  const [summary, setSummary] = useState<Awaited<
    ReturnType<typeof seoPrepare>
  > | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [detail, setDetail] = useState<SeoPlanDetail | null>(null);
  const [detailPage, setDetailPage] = useState(1);
  const [detailSearch, setDetailSearch] = useState("");
  const [detailStage, setDetailStage] = useState<SeoItemStage | "">("");
  const [detailSort, setDetailSort] = useState<SeoPagination["sort"]>("dueAt");
  const [detailDirection, setDetailDirection] = useState<"asc" | "desc">("asc");
  const [templateName, setTemplateName] = useState("");
  const [days, setDays] = useState(3);
  const [scopePage, setScopePage] = useState(1);
  const [scope, setScope] = useState<SeoProductSnapshot[]>([]);
  function change(patch: Partial<SeoEditorConfig>) {
    setDirty(true);
    setConfig(c => ({ ...c, ...patch }));
    setSummary(null);
    setAccepted(false);
    setPromptPreview("");
  }
  // SEO > Sıralama Takibi'nden gelen seçim: yeni plan, seçili ürünlerle açılır (ürünün gerçek aramaları istemde kullanılır).
  useEffect(() => {
    let raw: string | null = null;
    try { raw = sessionStorage.getItem("seo-editor:prefill"); sessionStorage.removeItem("seo-editor:prefill"); } catch { return; }
    if (!raw) return;
    try {
      const p = JSON.parse(raw) as { ids?: unknown; name?: unknown };
      const ids = Array.isArray(p.ids) ? p.ids.filter((x): x is string => typeof x === "string").slice(0, 1000) : [];
      if (!ids.length) return;
      setView("editor");
      setStep("products");
      setName(typeof p.name === "string" && p.name.trim() ? p.name.slice(0, 120) : "Sıralama Takibi'nden SEO planı");
      change({ selection: { ...defaults().selection, includeIds: ids } });
    } catch { /* bozuk kayıt: yok say */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : "İşlem tamamlanamadı.");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (view !== "editor") return;
    let live = true;
    setCounts(null);
    const timer = setTimeout(() => {
      void seoSelectionCount(config.selection)
        .then(value => {
          if (live) setCounts(value);
        })
        .catch(e => {
          if (live)
            setError(
              e instanceof Error ? e.message : "Seçim sayısı yüklenemedi."
            );
        });
    }, 350);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [config.selection, view]);
  const detailId = detail?.plan.id;
  const forecast = detail
    ? seoForecast(
        detail.progress,
        detail.plan.config.schedule,
        detail.plan.status
      )
    : null;
  useEffect(() => {
    if (!detailId || view !== "detail") return;
    let live = true;
    const refresh = () =>
      seoDetail(detailId, {
        page: detailPage,
        pageSize: 20,
        search: detailSearch,
        stage: detailStage || undefined,
        sort: detailSort,
        direction: detailDirection,
      })
        .then(d => {
          if (live) setDetail(d);
        })
        .catch(e => {
          if (live) setError(String(e.message));
        });
    void refresh();
    const timer = setInterval(() => void refresh(), 5000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [
    detailId,
    view,
    detailPage,
    detailSearch,
    detailStage,
    detailSort,
    detailDirection,
  ]);
  useEffect(() => {
    if (view !== "list") return;
    let live = true;
    const fetchPlans = () =>
      seoPlans(
        planPage,
        planSearch,
        planSort,
        planSort === "name" ? "asc" : "desc"
      )
        .then(plans => {
          if (live) setData(d => ({ ...d, plans }));
        })
        .catch(e => {
          if (live) setError(e.message);
        });
    const delay = setTimeout(() => void fetchPlans(), 250),
      timer = setInterval(() => void fetchPlans(), 10000);
    return () => {
      live = false;
      clearTimeout(delay);
      clearInterval(timer);
    };
  }, [view, planPage, planSearch, planSort]);
  useEffect(() => {
    if (!dirty || view !== "editor") return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, view]);
  function startNew(source?: SeoPlanDetail["plan"]) {
    const fresh = defaults();
    setConfig(source ? { ...source.config, schedule: fresh.schedule } : fresh);
    setName(source ? `${source.name} (kopya)` : "Yeni SEO planı");
    setDraft(undefined);
    setDetail(null);
    setSummary(null);
    setAccepted(false);
    setDirty(false);
    setCounts(null);
    setPickerOpen(false);
    setPromptPreview("");
    setDays(3);
    setStep("products");
    setView("editor");
    setError("");
    setNotice("");
  }
  async function openPlan(id: string) {
    const d = await seoDetail(id, { pageSize: 20 });
    setDetail(d);
    setDetailPage(1);
    setDetailSearch("");
    setDetailStage("");
    if (d.plan.status !== "draft") {
      setView("detail");
      return;
    }
    setConfig(d.plan.config);
    setName(d.plan.name);
    setDraft({ id: d.plan.id, version: d.plan.version });
    setDays(
      Math.max(
        1,
        Math.ceil(
          (new Date(d.plan.config.schedule.endAt).getTime() -
            new Date(d.plan.config.schedule.startAt).getTime()) /
            86400000
        )
      )
    );
    setSummary(null);
    setAccepted(false);
    setDirty(false);
    setCounts(null);
    setPromptPreview("");
    setPickerOpen(false);
    setStep("products");
    setView("editor");
  }
  async function backToList() {
    if (
      dirty &&
      view === "editor" &&
      !(await confirmDialog({
        title: "Kaydedilmemiş değişiklikler",
        text: "Değişiklikleri kaydetmeden plan listesine dönülsün mü?",
        confirmText: "Kaydetmeden dön",
      }))
    )
      return;
    setView("list");
    setDetail(null);
    setError("");
    setNotice("");
    setDirty(false);
    await refreshData();
  }
  async function prepare() {
    const prepared = await seoPrepare(name, config, draft);
    setDraft({ id: prepared.plan.id, version: prepared.plan.version });
    setSummary(prepared);
    setScopePage(1);
    setScope(prepared.plan.selection.products);
    setAccepted(false);
    setDirty(false);
    setStep("summary");
    await refreshData();
  }
  async function refreshData() {
    const fresh = await seoInitialData();
    const plans = await seoPlans(
      planPage,
      planSearch,
      planSort,
      planSort === "name" ? "asc" : "desc"
    );
    setData({ ...fresh, plans });
  }
  return (
    <fieldset
      disabled={busy}
      className="min-w-0 w-full max-w-full space-y-6 [&_button]:max-w-full [&_button]:whitespace-normal"
    >
      {view !== "list" && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void run(backToList)}
            >
              <ArrowLeft className="mr-1 size-4" />
              Planlar
            </Button>
            <div>
              <h2 className="text-lg font-semibold">
                {view === "editor"
                  ? draft
                    ? "Planı düzenle"
                    : "Yeni SEO planı"
                  : detail?.plan.name}
              </h2>
              <p className="text-sm text-muted-foreground">
                {view === "editor"
                  ? "Soldaki adımlardan ilerleyerek planınızı hazırlayın."
                  : "Ürünlerin işlem durumunu ve sonuçlarını takip edin."}
              </p>
            </div>
          </div>
          {view === "detail" && detail && (
            <Button variant="outline" onClick={() => startNew(detail.plan)}>
              <Copy className="mr-2 size-4" />
              Kopyasını düzenle
            </Button>
          )}
        </div>
      )}
      {error && (
        <div
          role="alert"
          className="rounded-lg border border-destructive p-3 text-sm text-destructive"
        >
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="rounded-lg border p-3 text-sm">
          {notice}
        </div>
      )}
      {view === "list" && (
        <PlanGrid
          plans={data.plans}
          search={planSearch}
          sort={planSort}
          onSearch={v => {
            setPlanSearch(v);
            setPlanPage(1);
          }}
          onSort={v => {
            setPlanSort(v);
            setPlanPage(1);
          }}
          onPage={setPlanPage}
          onNew={() => startNew()}
          onOpen={p => void run(() => openPlan(p.id))}
          onDelete={p =>
            void run(async () => {
              if (
                !(await confirmDialog({
                  title: "Plan silinsin mi?",
                  text: "Plan listeden kaldırılır. Üretilmiş içerikler geri alınmaz ve kullanım kayıtları korunur.",
                  confirmText: "Sil",
                  danger: true,
                }))
              )
                return;
              await seoDelete(p.id);
              await refreshData();
              setNotice("Plan silindi.");
            })
          }
        />
      )}
      {view === "detail" && detail && (
        <section className={box}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">
              {detail.plan.name} · {labels[detail.plan.status]}
            </h2>
            <div className="flex flex-wrap gap-2">
              {(["pause", "resume", "retry", "cancel"] as const).map(
                (action, i) => (
                  <Button
                    key={action}
                    variant={action === "cancel" ? "destructive" : "outline"}
                    size="sm"
                    disabled={
                      busy ||
                      detail.plan.status === "draft" ||
                      (action === "pause" && detail.plan.status !== "running")
                    }
                    onClick={() =>
                      void run(async () => {
                        await seoControl(detail.plan.id, action);
                        setDetail(
                          await seoDetail(detail.plan.id, {
                            page: detailPage,
                            pageSize: 20,
                            stage: detailStage || undefined,
                            sort: detailSort,
                            direction: detailDirection,
                            search: detailSearch,
                          })
                        );
                        await refreshData();
                      })
                    }
                  >
                    {
                      [
                        "Duraklat",
                        "Devam et",
                        "Eksik aşamaları yeniden dene",
                        "Planı iptal et",
                      ][i]
                    }
                  </Button>
                )
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  void run(async () => {
                    const csv = await seoReport(detail.plan.id);
                    const url = URL.createObjectURL(
                      new Blob([csv], { type: "text/csv;charset=utf-8" })
                    );
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = `seo-${detail.plan.id}.csv`;
                    a.click();
                    URL.revokeObjectURL(url);
                  })
                }
              >
                CSV raporu
              </Button>
            </div>
          </div>
          {detail.plan.pauseReason && (
            <p role="alert" className="text-amber-700">
              {detail.plan.pauseReason}
            </p>
          )}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
            {[
              ["Toplam", detail.progress.total],
              ["Tamamlanan", detail.progress.completed],
              [
                "Hata / inceleme",
                detail.progress.failed + detail.progress.review,
              ],
              ["Atlanan", detail.progress.skipped],
              ["İçerik üretildi", detail.progress.generated],
              ["Site doğrulandı", detail.progress.verifiedTargets],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg bg-muted/40 p-3">
                <div className="text-xs text-muted-foreground">{label}</div>
                <strong className="text-xl">{value}</strong>
              </div>
            ))}
          </div>
          <p className="text-sm">
            İşlenen: %
            {detail.progress.total
              ? Math.round(
                  ((detail.progress.completed +
                    detail.progress.failed +
                    detail.progress.review +
                    detail.progress.skipped +
                    detail.progress.unknown) /
                    detail.progress.total) *
                    100
                )
              : 0}{" "}
            · Başarı: %
            {detail.progress.total
              ? Math.round(
                  (detail.progress.completed / detail.progress.total) * 100
                )
              : 0}{" "}
            · Bilinen maliyet {money(detail.plan.knownCostUsd)} · Rezerve{" "}
            {money(detail.plan.reservedCostUsd)} · Belirsiz kullanım{" "}
            {detail.progress.unknown}
          </p>
          <p className="text-xs text-muted-foreground">
            Duraklatma yeni çağrıları durdurur. İptal, yapılmış değişiklikleri
            geri almaz. Site hatasında kaydedilmiş içerik yeniden üretilmez.
          </p>
          {forecast && (
            <div className="space-y-2 rounded-lg bg-muted/40 p-3 text-sm">
              <p>
                <strong>Kalan işlem: {forecast.remaining}</strong> · Hedef
                bitiş:{" "}
                {new Date(detail.plan.config.schedule.endAt).toLocaleString(
                  "tr-TR",
                  { timeZone: detail.plan.config.schedule.timezone }
                )}{" "}
                ({detail.plan.config.schedule.timezone})
              </p>
              <p>
                Tahmini işlem bitişi:{" "}
                {forecast.estimatedAt
                  ? new Date(forecast.estimatedAt).toLocaleString("tr-TR", {
                      timeZone: detail.plan.config.schedule.timezone,
                    })
                  : "Henüz hesaplanamıyor"}{" "}
                {forecast.delayed && (
                  <strong className="text-amber-700">
                    {" "}
                    · Hedefin gerisinde
                  </strong>
                )}
              </p>
              <p className="text-xs text-muted-foreground">{forecast.reason}</p>
            </div>
          )}
          <details>
            <summary className="cursor-pointer text-sm font-medium">
              Günlük hedef ve gerçekleşen (
              {detail.plan.config.schedule.timezone})
            </summary>
            <div className="mt-3 max-h-64 overflow-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b">
                    <th className="p-2">Tarih</th>
                    <th>Planlanan</th>
                    <th>Tamamlanan</th>
                    <th>Hata / inceleme / belirsiz</th>
                    <th>Kalan</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.daily.map(day => (
                    <tr key={day.date} className="border-b">
                      <td className="p-2">{day.date}</td>
                      <td>{day.scheduled}</td>
                      <td>{day.completed}</td>
                      <td>{day.failed}</td>
                      <td>{day.remaining}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!detail.daily.length && (
                <p className="p-2 text-muted-foreground">
                  Plan henüz zamanlanmadı.
                </p>
              )}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Planlanan ve kalan sayıları ürünün ilk planlandığı güne;
              tamamlanan ve hata sayıları gerçek bitiş gününe aittir.
            </p>
          </details>
          <div className="flex flex-wrap gap-2">
            <select
              className={input + " max-w-64"}
              aria-label="Plan ürün aşaması"
              value={detailStage}
              onChange={e => {
                setDetailStage(e.target.value as SeoItemStage | "");
                setDetailPage(1);
              }}
            >
              <option value="">Tüm aşamalar</option>
              {(
                [
                  "pending",
                  "analysis",
                  "generation",
                  "validation",
                  "save",
                  "sync",
                  "verify",
                  "completed",
                  "failed",
                  "skipped",
                  "review",
                  "unknown",
                ] as const
              ).map(stage => (
                <option key={stage} value={stage}>
                  {labels[stage]}
                </option>
              ))}
            </select>
            <select
              className={input + " max-w-48"}
              aria-label="Plan ürün sıralama"
              value={detailSort}
              onChange={e => {
                setDetailSort(e.target.value as SeoPagination["sort"]);
                setDetailPage(1);
              }}
            >
              {[
                ["dueAt", "Planlanan zaman"],
                ["name", "Ürün adı"],
                ["sku", "SKU"],
                ["stage", "Aşama"],
                ["updatedAt", "Son güncelleme"],
              ].map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <select
              className={input + " max-w-40"}
              aria-label="Plan sıralama yönü"
              value={detailDirection}
              onChange={e => {
                setDetailDirection(e.target.value as "asc" | "desc");
                setDetailPage(1);
              }}
            >
              <option value="asc">Artan</option>
              <option value="desc">Azalan</option>
            </select>
          </div>
          <input
            className={input}
            aria-label="Plan ürünlerinde ara"
            placeholder="Plan ürünlerinde ad / SKU ara"
            value={detailSearch}
            onChange={e => {
              setDetailSearch(e.target.value);
              setDetailPage(1);
            }}
          />
          {detail.items.rows.map(item => (
            <details key={item.id} className="rounded-lg border p-3">
              <summary className="cursor-pointer text-sm font-medium">
                {item.snapshot.name} · {item.snapshot.sku || "SKU yok"} —{" "}
                {labels[item.stage]} · {item.attempts} deneme{" "}
                {item.error && ` · ${item.error}`}
              </summary>
              <p className="my-2 text-xs">
                Planlanan: {new Date(item.scheduledAt).toLocaleString("tr-TR")}{" "}
                · Başlangıç:{" "}
                {item.startedAt
                  ? new Date(item.startedAt).toLocaleString("tr-TR")
                  : "—"}{" "}
                · Bitiş:{" "}
                {item.finishedAt
                  ? new Date(item.finishedAt).toLocaleString("tr-TR")
                  : "—"}
              </p>
              <div className="grid gap-3 md:grid-cols-2">
                <div>
                  <h4 className="text-sm font-semibold">Önce</h4>
                  <pre className="max-h-64 overflow-auto whitespace-pre-wrap text-xs">
                    {JSON.stringify(
                      Object.fromEntries(
                        Object.keys(detail.plan.config.fields).map(f => [
                          f,
                          item.snapshot[f],
                        ])
                      ),
                      null,
                      2
                    )}
                  </pre>
                </div>
                <div>
                  <h4 className="text-sm font-semibold">Sonra</h4>
                  <pre className="max-h-64 overflow-auto whitespace-pre-wrap text-xs">
                    {JSON.stringify(item.generated, null, 2)}
                  </pre>
                </div>
              </div>
              {item.targetResults.map(target => (
                <p key={target.publicationId} className="mt-2 text-xs">
                  {item.snapshot.targets.find(
                    t => t.publicationId === target.publicationId
                  )?.channelName || target.publicationId}
                  : {labels[target.status]} {target.error} {target.verifiedAt}
                </p>
              ))}
              {detail.calls
                ?.filter(call => call.itemId === item.id)
                .map(call => (
                  <p key={call.id} className="mt-2 text-xs">
                    {labels[call.stage]} · Giriş/çıkış token:{" "}
                    {call.inputTokens ?? "?"}/{call.outputTokens ?? "?"} ·{" "}
                    {call.actualUsd == null
                      ? "Maliyet kesinleşmedi"
                      : money(call.actualUsd)}{" "}
                    · Rezervasyon {money(call.reservedUsd)} · {call.status}
                  </p>
                ))}
            </details>
          ))}
          <Pager
            page={detailPage}
            total={detail.items.total}
            onChange={setDetailPage}
          />
        </section>
      )}
      {pickerOpen && view === "editor" && (
        <ProductPickerDialog
          selection={config.selection}
          templates={data.templates}
          options={data.filterOptions}
          onApply={selection => {
            change({ selection });
            setPickerOpen(false);
          }}
          onClose={() => setPickerOpen(false)}
          onTemplatesChanged={refreshData}
        />
      )}
      {view === "editor" && (
        <Tabs
          value={step}
          onValueChange={setStep}
          orientation="vertical"
          className="min-w-0 w-full max-w-full md:grid md:grid-cols-[12rem_minmax(0,1fr)] md:items-start md:gap-5"
        >
          <TabsList className="h-auto w-full flex-wrap justify-start md:sticky md:top-4 md:w-full md:shrink-0 md:flex-col md:flex-nowrap md:items-stretch">
            {steps.map((item, i) => (
              <TabsTrigger
                key={item.id}
                value={item.id}
                className="md:h-auto md:w-full md:flex-none md:justify-start md:px-3 md:py-2.5"
              >
                <item.icon className="mr-1 size-4" />
                {i + 1}. {item.label}
              </TabsTrigger>
            ))}
          </TabsList>
          <div className="min-w-0 flex-1 space-y-4">
            <TabsContent value="products" className={box}>
              <div className="space-y-1">
                <h2 className="text-lg font-semibold">
                  Hangi ürünler için içerik hazırlansın?
                </h2>
                <p className="text-sm text-muted-foreground">
                  Ürünleri tek tek seçin veya marka, kategori ve yayın durumuyla
                  bir kapsam oluşturun.
                </p>
              </div>
              <div className="flex flex-col gap-5 rounded-xl border bg-muted/30 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-sm text-muted-foreground">Seçilen ürün</p>
                  <p className="mt-1 text-3xl font-semibold tabular-nums">
                    {counts?.total?.toLocaleString("tr-TR") ?? "…"}
                  </p>
                  <p className="mt-2 text-sm text-muted-foreground">
                    {config.selection.mode === "all_matching"
                      ? "Filtrelere uyan tüm ürünler"
                      : "Tek tek seçilen ürünler"}
                    {config.selection.excludeIds.length > 0
                      ? ` · ${config.selection.excludeIds.length} ürün hariç`
                      : ""}
                  </p>
                </div>
                <Button
                  onClick={() => setPickerOpen(true)}
                  className="shrink-0"
                >
                  <Package className="size-4" />
                  Ürün seçimini yönet
                </Button>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1">
                  <h3 className="text-sm font-medium">Seçim kontrolünüzde</h3>
                  <p className="text-sm text-muted-foreground">
                    Açılan pencerede ürünleri inceleyin. Seçimi uyguladığınızda
                    bu plana eklenir.
                  </p>
                </div>
                <div className="space-y-1">
                  <h3 className="text-sm font-medium">
                    Önce maliyet, sonra onay
                  </h3>
                  <p className="text-sm text-muted-foreground">
                    Bu adım içerik üretmez. Son adımda ürün kapsamını ve tahmini
                    maliyeti onaylayacaksınız.
                  </p>
                </div>
              </div>
            </TabsContent>
            <TabsContent value="content" className={box}>
              <h2 className="text-lg font-semibold">İçerik alanları</h2>
              <p className="text-sm text-muted-foreground">
                Üretilecek alanları ve mevcut içeriğe nasıl davranılacağını
                seçin.
              </p>
              <div className="grid gap-3 xl:grid-cols-2">
                {fields.map(([field, label]) => (
                  <div
                    key={field}
                    className={`min-w-0 space-y-3 rounded-lg border p-4 ${config.fields[field] ? "bg-background" : "bg-muted/30"}`}
                  >
                    <label className="flex items-center gap-2 text-sm font-medium">
                      <input
                        type="checkbox"
                        checked={!!config.fields[field]}
                        onChange={e => {
                          const next = { ...config.fields };
                          if (e.target.checked) next[field] = field === "name" ? "improve" : "fill_empty";
                          else delete next[field];
                          change({ fields: next });
                        }}
                      />
                      {label}
                    </label>
                    <select
                      className={input}
                      aria-label={`${label} modu`}
                      disabled={!config.fields[field]}
                      value={config.fields[field] ?? (field === "name" ? "improve" : "fill_empty")}
                      onChange={e =>
                        change({
                          fields: {
                            ...config.fields,
                            [field]: e.target.value as SeoMode,
                          },
                        })
                      }
                    >
                      {modes.filter(([k]) => field !== "name" || k !== "fill_empty").map(([k, l]) => (
                        <option key={k} value={k}>
                          {l}
                        </option>
                      ))}
                    </select>
                    {field === "name" && (
                      <p className="text-xs leading-5 text-muted-foreground">
                        Google&apos;da aranacak biçimde: marka + ürün türü + model + temel özellik. Yeni ad ürün kartına
                        yazılınca o üründe ad <strong>kilitlenir</strong>; tedarikçi feed&apos;i adı artık geri yazmaz.
                        WooCommerce&apos;te ürün linki değişmez. Siteye gitmesi için yayında &quot;Ürün adı&quot;
                        güncellenecek alanlar arasında olmalı.
                      </p>
                    )}
                  </div>
                ))}
              </div>
              <div className="space-y-4 rounded-lg bg-muted/30 p-4">
                <h3 className="text-sm font-semibold">
                  Kaynak ve üretim yöntemi
                </h3>
                <label className="flex items-start gap-3 text-sm">
                  <input
                    className="mt-0.5 shrink-0"
                    type="checkbox"
                    checked={config.useSupplierSource}
                    onChange={e =>
                      change({ useSupplierSource: e.target.checked })
                    }
                  />
                  Tedarikçinin son başarılı feed açıklama ve teknik verilerini
                  kaynak olarak kullan
                </label>
                <label className="flex gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={config.method === "analyze_first"}
                    onChange={e =>
                      change({
                        method: e.target.checked ? "analyze_first" : "direct",
                      })
                    }
                  />
                  Önce ürün analizi, sonra içerik üretimi
                </label>
                <p className="text-xs text-muted-foreground">
                  Mevcut ürün bilgileri korunarak kaynak olarak kullanılır. Ek
                  analiz seçilirse maliyeti onay özetine dahil edilir.
                </p>
              </div>
            </TabsContent>
            <TabsContent value="prompt" className={box}>
              <h2 className="text-lg font-semibold">AI talimatları</h2>
              <p className="text-sm text-muted-foreground">
                Hazır talimatla devam edebilir veya markanıza özel bir anlatım
                belirleyebilirsiniz.
              </p>
              <div className="rounded-lg border bg-muted/30 p-4">
                <p className="text-sm font-medium">
                  {effectiveSeoPrompt(config.prompt.text) === DEFAULT_SEO_PROMPT
                    ? "Hazır SEO / GEO talimatı kullanılıyor"
                    : "Özel yazım talimatı kullanılıyor"}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Doğrulanmış ürün bilgileriyle anlaşılır, doğal ve satın alma
                  kararına yardımcı içerikler hazırlanır.
                </p>
              </div>
              <details className="rounded-lg border p-4">
                <summary className="cursor-pointer text-sm font-medium">
                  Yazım talimatını görüntüle ve düzenle
                </summary>
                <div className="mt-4 space-y-4">
                  <label className="block text-sm">
                    Editoryal talimatlar
                    <textarea
                      className={input + " mt-2"}
                      rows={10}
                      value={config.prompt.text}
                      onChange={e =>
                        change({
                          prompt: { ...config.prompt, text: e.target.value },
                        })
                      }
                    />
                  </label>
                  <p className="text-xs text-muted-foreground">
                    Talimatlarınızı yazım dili, üslup ve vurgulanacak özellikler
                    için kullanın. Boş bırakırsanız hazır SEO/GEO talimatı
                    kullanılır. Ürün önerilerinde görünürlük garanti edilmez.
                  </p>
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      change({
                        prompt: { text: DEFAULT_SEO_PROMPT, version: 1 },
                      })
                    }
                  >
                    Hazır SEO/GEO talimatını kullan
                  </Button>
                </div>
              </details>
              <details className="rounded-lg border p-4">
                <summary className="cursor-pointer text-sm font-medium">
                  Kayıtlı talimatlar
                </summary>
                <div className="mt-4 space-y-4">
                  <label className="block text-sm">
                    Şablon adı
                    <input
                      className={input + " mt-2"}
                      value={templateName}
                      onChange={e => setTemplateName(e.target.value)}
                      placeholder="Örn. Kırtasiye ürün açıklamaları"
                    />
                  </label>
                  <select
                    className={input}
                    aria-label="Prompt şablonu"
                    defaultValue=""
                    onChange={e => {
                      const t = data.templates.find(
                        t => t.id === e.target.value
                      );
                      if (t && typeof t.value === "string") {
                        setTemplateName(t.name);
                        change({
                          prompt: {
                            text: t.value,
                            version: t.version,
                            templateId: t.id,
                          },
                        });
                      }
                    }}
                  >
                    <option value="">Prompt şablonu seçin</option>
                    {data.templates
                      .filter(t => t.kind === "prompt")
                      .map(t => (
                        <option key={t.id} value={t.id}>
                          {t.name} · v{t.version}
                        </option>
                      ))}
                  </select>
                  <Button
                    variant="outline"
                    disabled={busy || !templateName.trim()}
                    onClick={() =>
                      void run(async () => {
                        const t = await seoSaveTemplate({
                          name: templateName,
                          ...(config.prompt.templateId
                            ? {
                                id: config.prompt.templateId,
                                version: config.prompt.version,
                              }
                            : {}),
                          kind: "prompt",
                          value: config.prompt.text,
                        });
                        change({
                          prompt: {
                            text: config.prompt.text,
                            templateId: t.id,
                            version: t.version,
                          },
                        });
                        await refreshData();
                        setNotice("Prompt şablonu kaydedildi.");
                      })
                    }
                  >
                    {config.prompt.templateId
                      ? "Seçili prompt şablonunu güncelle"
                      : "Yukarıdaki şablon adıyla prompt kaydet"}
                  </Button>
                </div>
              </details>
              <div className="rounded-lg border p-4 text-sm">
                <label className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={config.serp?.enabled === true}
                    disabled={!data.serp?.keySet}
                    onChange={e =>
                      change({ serp: e.target.checked ? { enabled: true } : undefined })
                    }
                  />
                  <span>
                    <span className="font-medium">Google'daki rakipleri incele</span>
                    <span className="block text-xs text-muted-foreground">
                      Her ürünün aranan kelimesinde (Search Console'daki en çok gösterilen arama ya da ürün adı) Google'da
                      ilk 10'daki rakip başlık ve açıklamaları yapay zekâya örnek olarak verilir. Kopyalanmaz; ortak kalıp ve
                      rakiplerin eksik bıraktığı açı kullanılır. Ürün başına en çok 1 arama, aynı kelime 14 gün yeniden aranmaz.
                      {data.serp?.keySet
                        ? ` Bu ay ${data.serp.used} / ${data.serp.limit} arama kullanıldı.`
                        : " Açmak için Entegrasyonlar > Google Arama Sonuçları (serper.dev) anahtarını girin."}
                    </span>
                  </span>
                </label>
              </div>
              <details className="rounded-lg border p-4">
                <summary className="cursor-pointer text-sm font-medium">
                  Hedef kelimeler ve iç bağlantılar{" "}
                  <span className="font-normal text-muted-foreground">
                    · İsteğe bağlı
                  </span>
                </summary>
                <div className="mt-4">
                  <div className="grid gap-3 md:grid-cols-2">
                    <label className="block min-w-0 text-sm">
                      Hedef kelimeler (virgülle)
                      <textarea
                        className={input + " mt-2"}
                        value={config.targetKeywords.join(",")}
                        onChange={e =>
                          change({ targetKeywords: e.target.value.split(",") })
                        }
                      />
                    </label>
                    <label className="block min-w-0 text-sm">
                      Aynı siteye ait iç linkler (satır başına bir URL)
                      <textarea
                        className={input + " mt-2"}
                        value={config.internalLinks.join("\n")}
                        onChange={e =>
                          change({
                            internalLinks: e.target.value
                              .split("\n")
                              .filter(Boolean),
                          })
                        }
                      />
                    </label>
                  </div>
                </div>
              </details>
              <Button
                variant="outline"
                disabled={
                  busy ||
                  (config.selection.mode === "explicit" &&
                    !config.selection.includeIds.some(
                      id => !config.selection.excludeIds.includes(id)
                    ))
                }
                onClick={() =>
                  void run(async () => {
                    let id = config.selection.includeIds.find(
                      id => !config.selection.excludeIds.includes(id)
                    );
                    // Grid kendi sayfasını yönetir; önizleme seçili kapsamdan örnek alır.
                    if (!id && config.selection.mode === "all_matching") {
                      for (let page = 1; ; page++) {
                        const candidates = await seoCandidates(
                          config.selection.filter,
                          { page, pageSize: 100 }
                        );
                        id = candidates.rows.find(
                          product =>
                            !config.selection.excludeIds.includes(product.id)
                        )?.id;
                        if (
                          id ||
                          page * 100 >= candidates.total ||
                          !candidates.rows.length
                        )
                          break;
                      }
                    }
                    if (!id)
                      throw new Error("Önizleme için en az bir ürün seçin.");
                    const p = await seoPromptPreview(config, id);
                    setPromptPreview(`SİSTEM\n${p.system}\n\nÜRÜN\n${p.user}`);
                  })
                }
              >
                Gerçek ürünle prompt önizle — ücretsiz
              </Button>
              {promptPreview && (
                <pre className="max-h-96 max-w-full overflow-auto whitespace-pre-wrap break-words rounded-lg bg-muted p-3 text-xs">
                  {promptPreview}
                </pre>
              )}
            </TabsContent>
            <TabsContent value="schedule" className={box}>
              <h2 className="text-lg font-semibold">Zaman ve bütçe</h2>
              <p className="text-sm text-muted-foreground">
                İşin ne zaman başlayacağını, çalışma aralığını ve harcama
                sınırını belirleyin.
              </p>
              <div className="space-y-5">
                <label className="block min-w-0 text-sm">
                  Plan adı
                  <input
                    className={input + " mt-2"}
                    value={name}
                    onChange={e => {
                      setName(e.target.value);
                      setDirty(true);
                      setAccepted(false);
                      setSummary(null);
                    }}
                  />
                </label>
                <div className="grid min-w-0 gap-4 lg:grid-cols-2">
                  <label className="block min-w-0 text-sm">
                    Başlangıç (yerel saatiniz)
                    <input
                      className={input + " mt-2"}
                      type="datetime-local"
                      value={new Date(
                        new Date(config.schedule.startAt).getTime() -
                          new Date(
                            config.schedule.startAt
                          ).getTimezoneOffset() *
                            60000
                      )
                        .toISOString()
                        .slice(0, 16)}
                      onChange={e => {
                        if (!e.target.value) return;
                        const startAt = new Date(e.target.value).toISOString();
                        change({
                          schedule: {
                            ...config.schedule,
                            startAt,
                            endAt: new Date(
                              new Date(startAt).getTime() + days * 86400000
                            ).toISOString(),
                          },
                        });
                      }}
                    />
                  </label>
                  <label className="block min-w-0 text-sm">
                    Hedef gün sayısı
                    <input
                      className={input + " mt-2"}
                      type="number"
                      min={1}
                      max={365}
                      value={days}
                      onChange={e => {
                        const d = Number(e.target.value);
                        setDays(d);
                        if (d > 0)
                          change({
                            schedule: {
                              ...config.schedule,
                              endAt: new Date(
                                new Date(config.schedule.startAt).getTime() +
                                  d * 86400000
                              ).toISOString(),
                            },
                          });
                      }}
                    />
                  </label>
                </div>
                <div className="rounded-lg border p-4 space-y-4">
                  <h3 className="text-sm font-semibold">Çalışma aralığı</h3>
                  <div className="grid min-w-0 gap-4 lg:grid-cols-2">
                    <label className="block min-w-0 text-sm">
                      Çalışma saatlerinin saat dilimi
                      <input
                        className={input + " mt-2"}
                        value={config.schedule.timezone}
                        onChange={e =>
                          change({
                            schedule: {
                              ...config.schedule,
                              timezone: e.target.value,
                            },
                          })
                        }
                      />
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="block min-w-0 text-sm">
                        Başlangıç saati
                        <input
                          className={input + " mt-2"}
                          type="number"
                          min={0}
                          max={23}
                          value={config.schedule.workStartHour}
                          onChange={e =>
                            change({
                              schedule: {
                                ...config.schedule,
                                workStartHour: Number(e.target.value),
                              },
                            })
                          }
                        />
                      </label>
                      <label className="block min-w-0 text-sm">
                        Bitiş saati
                        <input
                          className={input + " mt-2"}
                          type="number"
                          min={1}
                          max={24}
                          value={config.schedule.workEndHour}
                          onChange={e =>
                            change({
                              schedule: {
                                ...config.schedule,
                                workEndHour: Number(e.target.value),
                              },
                            })
                          }
                        />
                      </label>
                    </div>
                  </div>
                </div>
                <div className="rounded-lg border bg-muted/30 p-4 space-y-2">
                  <label className="block min-w-0 text-sm">
                    Bütçe tavanı (USD)
                    <input
                      className={input + " mt-2"}
                      type="number"
                      min={0.01}
                      step="0.01"
                      value={config.budgetUsd}
                      onChange={e =>
                        change({ budgetUsd: Number(e.target.value) })
                      }
                    />
                  </label>
                  <p className="text-xs text-muted-foreground">
                    Üretim bu sınırı aşacaksa duraklatılır. Tahmini toplam
                    maliyeti son adımda göreceksiniz.
                  </p>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                Günlük yaklaşık {Math.ceil((counts?.total ?? 0) / days)} ürün
                hedeflenir. Sağlayıcı/site limitleri ve hatalar bitişi
                geciktirebilir. Model ve tarife, Entegrasyonlar ayarlarından
                alınır.
              </p>
              <Button
                disabled={busy || !counts?.total}
                onClick={() =>
                  void run(async () => {
                    await prepare();
                  })
                }
              >
                {busy
                  ? "Hazırlanıyor…"
                  : "Taslağı kaydet ve onay özetini hazırla"}
              </Button>
            </TabsContent>
            <TabsContent value="summary" className={box}>
              {!summary ? (
                <div className="space-y-4">
                  <h2 className="text-lg font-semibold">Özet ve onay</h2>
                  <p className="text-sm text-muted-foreground">
                    Seçilen ürünleri, site kapsamını ve tahmini AI maliyetini
                    görmek için taslağı kaydedin. Bu işlem AI çağrısı yapmaz.
                  </p>
                  <Button disabled={busy} onClick={() => void run(prepare)}>
                    Taslağı kaydet ve özeti hazırla
                  </Button>
                </div>
              ) : (
                <section className="space-y-4">
                  <h2 className="text-lg font-semibold">
                    Plan onayı · sürüm {summary.plan.version}
                  </h2>
                  <p>
                    {summary.plan.selection.total} ürün ·{" "}
                    {summary.plan.config.model.provider} /{" "}
                    {summary.plan.config.model.model} ·{" "}
                    {summary.estimate.generationCount} üretim ·{" "}
                    {summary.estimate.analysisCount} yeni analiz ·{" "}
                    {summary.plan.config.method === "analyze_first"
                      ? summary.estimate.generationCount -
                        summary.estimate.analysisCount
                      : 0}{" "}
                    mevcut analiz kullanılacak
                  </p>
                  <div className="grid gap-3 xl:grid-cols-3">
                    {[
                      ["Beklenen maliyet", money(summary.estimate.expectedUsd)],
                      ["Temkinli üst tahmin", money(summary.estimate.upperUsd)],
                      ["Bütçe sınırınız", money(summary.plan.config.budgetUsd)],
                    ].map(([label, value]) => (
                      <div
                        key={label}
                        className="min-w-0 rounded-lg border bg-muted/30 p-4"
                      >
                        <p className="text-xs text-muted-foreground">{label}</p>
                        <p className="mt-2 break-words text-xl font-semibold tabular-nums">
                          {value}
                        </p>
                      </div>
                    ))}
                  </div>
                  <details className="rounded-lg border p-4">
                    <summary className="cursor-pointer text-sm font-medium">
                      Maliyet hesabının ayrıntıları
                    </summary>
                    <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                      Sabit tarife / 1 milyon token: giriş{" "}
                      {money(summary.plan.config.model.inputUsdPerMillion)},
                      çıkış{" "}
                      {money(summary.plan.config.model.outputUsdPerMillion)} ·
                      Çağrı başına çıktı sınırı{" "}
                      {summary.plan.config.model.maxOutputTokens} token · Tarife
                      kayıt zamanı{" "}
                      {new Date(
                        summary.plan.config.model.capturedAt
                      ).toLocaleString("tr-TR")}
                    </p>
                  </details>
                  <div className="rounded-lg bg-muted/30 p-4 space-y-3">
                    <p className="text-sm leading-relaxed">
                      Alanlar:{" "}
                      {Object.entries(summary.plan.config.fields)
                        .map(
                          ([field, mode]) =>
                            `${fields.find(f => f[0] === field)?.[1]} (${modes.find(m => m[0] === mode)?.[1]})`
                        )
                        .join(", ")}
                    </p>
                    <p className="text-sm">
                      Başlangıç{" "}
                      {new Date(
                        summary.plan.config.schedule.startAt
                      ).toLocaleString("tr-TR")}{" "}
                      · Hedef bitiş{" "}
                      {new Date(
                        summary.plan.config.schedule.endAt
                      ).toLocaleString("tr-TR")}{" "}
                      · {summary.plan.config.schedule.timezone}
                    </p>
                  </div>
                  <details className="rounded-lg border p-4">
                    <summary className="cursor-pointer text-sm font-medium">
                      Kullanılacak AI talimatı
                    </summary>
                    <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">
                      {effectiveSeoPrompt(summary.plan.config.prompt.text)}
                    </p>
                  </details>
                  <details className="rounded-lg border p-4">
                    <summary className="cursor-pointer text-sm font-medium">
                      Ürün ve etkilenecek mevcut yayınlar (
                      {summary.plan.selection.total})
                    </summary>
                    <div className="max-h-72 overflow-auto text-sm">
                      {scope.map(p => (
                        <div key={p.id} className="border-b py-2">
                          {p.name} / {p.sku || "—"}:{" "}
                          {p.targets.length
                            ? p.targets
                                .map(t => {
                                  const e = seoTargetEligibility(
                                    p,
                                    summary.plan.config,
                                    t
                                  );
                                  return `${t.channelName} — ${e.eligible ? "Güncellenecek" : `Atlanacak: ${e.reason}${e.blockedFields.length ? " Kapalı alanlar: " + e.blockedFields.map(field => fields.find(f => f[0] === field)?.[1]).join(", ") : ""}`}`;
                                })
                                .join("; ")
                            : "Yayın yok; otomatik yayın açılmaz."}
                          {selectedSeoFields(p, summary.plan.config).length >
                            0 &&
                            !p.targets.some(
                              t =>
                                seoTargetEligibility(p, summary.plan.config, t)
                                  .eligible
                            ) &&
                            " İçerik ücretli olarak yalnız kartta hazırlanacak; hiçbir siteye gönderilmeyecek."}
                        </div>
                      ))}
                    </div>
                    <Pager
                      page={scopePage}
                      total={summary.plan.selection.total}
                      onChange={p =>
                        void run(async () => {
                          const result = await seoScope(summary.plan.id, p);
                          setScope(result.rows);
                          setScopePage(p);
                        })
                      }
                    />
                  </details>
                  <label className="flex items-start gap-3 rounded-lg border border-primary/30 bg-primary/5 p-4 text-sm leading-relaxed">
                    <input
                      className="mt-1 shrink-0"
                      type="checkbox"
                      checked={accepted}
                      onChange={e => setAccepted(e.target.checked)}
                    />
                    Ortak kartın seçili alanlarının ve yukarıdaki mevcut
                    yayınların güncelleneceğini; belirtilen model, bütçe ve
                    takvimle ücretli üretimi onaylıyorum.
                  </label>
                  <Button
                    disabled={
                      busy ||
                      !accepted ||
                      summary.estimate.upperUsd > summary.plan.config.budgetUsd
                    }
                    onClick={() =>
                      void run(async () => {
                        const approval = await seoApproveResult(
                          summary.plan.id,
                          summary.plan.version
                        );
                        if (!approval.ok) {
                          setError(approval.error);
                          setAccepted(false);
                          if (approval.refreshSummary) setSummary(null);
                          if (approval.returnToList) {
                            setSummary(null);
                            setDraft(undefined);
                            setDirty(false);
                            setView("list");
                            await refreshData();
                          }
                          return;
                        }
                        const plan = approval.plan;
                        setDetail(await seoDetail(plan.id, { pageSize: 20 }));
                        if (plan.status === "draft") {
                          const prepared = await seoDraftSummary(plan.id);
                          setSummary(prepared);
                          setScope(prepared.plan.selection.products);
                          setScopePage(1);
                          setAccepted(false);
                        }
                        setSummary(null);
                        setView("detail");
                        setDirty(false);
                        await refreshData();
                        setNotice(
                          "Plan onaylandı. İşler takvimdeki çalışma aralığında yürütülür."
                        );
                      })
                    }
                  >
                    Planı onayla ve zamanla
                  </Button>
                  {summary.estimate.upperUsd >
                    summary.plan.config.budgetUsd && (
                    <p className="text-sm text-destructive">
                      Bütçe üst tahminden düşük. Bütçeyi artırıp yeni özet
                      hazırlayın.
                    </p>
                  )}
                </section>
              )}
            </TabsContent>
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 border-t pt-4">
              <Button
                variant="outline"
                disabled={step === "products"}
                onClick={() =>
                  setStep(
                    steps[Math.max(0, steps.findIndex(s => s.id === step) - 1)]
                      .id
                  )
                }
              >
                <ArrowLeft className="mr-1 size-4" />
                Önceki adım
              </Button>
              <span className="text-xs text-muted-foreground">
                {steps.findIndex(s => s.id === step) + 1} / {steps.length}
              </span>
              {step !== "summary" ? (
                <Button
                  onClick={() =>
                    setStep(steps[steps.findIndex(s => s.id === step) + 1].id)
                  }
                >
                  Sonraki adım
                  <ArrowRight className="ml-1 size-4" />
                </Button>
              ) : (
                <span />
              )}
            </div>
          </div>
        </Tabs>
      )}
    </fieldset>
  );
}
