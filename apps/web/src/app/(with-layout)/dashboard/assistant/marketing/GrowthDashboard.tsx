"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { AssistantModelOption } from "@/lib/assistant/model-options";
import type {
  CampaignSpec,
  GrowthProposal,
  GrowthResult,
  GrowthSettings,
  GrowthState,
} from "@/lib/growth/types";
import {
  loadGrowthState,
  saveGrowthSettings,
  analyzeGrowth,
  saveGrowthProposal,
  applyGrowthProposal,
  stopGrowthProposal,
  generateGrowthImage,
  cloneGrowthProposal,
} from "./actions";

const tabs = [
  "Genel Bakış",
  "Öneriler",
  "Kampanyalar",
  "Raporlar",
  "Ayarlar",
] as const;
const statuses: Record<string, string> = {
  draft: "Taslak",
  applying: "Yayınlanıyor",
  active: "Aktif",
  stopping: "Durduruluyor",
  stopped: "Durduruldu",
  error: "Hata",
  running: "Çalışıyor",
  completed: "Tamamlandı",
  failed: "Başarısız",
  reserved: "Ayrıldı",
};
const kinds = {
  banner: "Banner",
  popup: "Açılır pencere",
  products: "Ürün vitrini",
};
const placements = {
  shortcode: "Shortcode ile",
  site: "Tüm site",
  product: "Ürün sayfası",
  cart: "Sepet",
};
const control =
  "w-full min-w-0 rounded-md border bg-background px-3 py-2 text-sm";
const usd = (n: number) =>
  new Intl.NumberFormat("tr-TR", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 4,
  }).format(n);
const date = (s: string | null) =>
  s ? new Date(s).toLocaleString("tr-TR") : "—";
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid min-w-0 gap-1.5 text-sm font-medium">
      {label}
      {children}
    </label>
  );
}
function Panel({ children }: { children: ReactNode }) {
  return (
    <section className="min-w-0 space-y-4 rounded-xl border bg-card p-4 sm:p-6">
      {children}
    </section>
  );
}
function Evidence({ value }: { value: unknown }) {
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-muted-foreground">
        Kaydedilen veriyi göster
      </summary>
      <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-md bg-muted p-3 text-xs">
        {JSON.stringify(value, null, 2)}
      </pre>
    </details>
  );
}

export default function GrowthDashboard({
  channels,
  models,
  initialChannelId,
}: {
  channels: { id: string; name: string }[];
  models: AssistantModelOption[];
  initialChannelId?: string;
}) {
  const [channelId, setChannelId] = useState(
    initialChannelId && channels.some(c => c.id === initialChannelId)
      ? initialChannelId
      : (channels[0]?.id ?? "")
  );
  const [state, setState] = useState<GrowthState | null>(null);
  const [settings, setSettings] = useState<GrowthSettings | null>(null);
  const [tab, setTab] = useState<(typeof tabs)[number]>("Genel Bakış");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("newest");
  const [reportSearch, setReportSearch] = useState("");
  const [reportSort, setReportSort] = useState("newest");
  const [filter, setFilter] = useState("");
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState<GrowthProposal | null>(null);
  const [spec, setSpec] = useState<CampaignSpec | null>(null);
  const [confirmation, setConfirmation] = useState<
    "apply" | "image" | "stop" | null
  >(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const selected = useRef(channelId);
  const requestRevision = useRef(0);
  const mutationInFlight = useRef(false);
  selected.current = channelId;
  const isCurrent = useCallback(
    (id: string, revision: number) =>
      selected.current === id && requestRevision.current === revision,
    []
  );
  const accept = useCallback(
    (
      result: GrowthResult,
      id: string,
      revision: number,
      syncSettings = false
    ) => {
      if (!isCurrent(id, revision)) return false;
      if (!result.ok) {
        setError(result.error);
        return false;
      }
      setState(result.data);
      if (syncSettings) setSettings(result.data.settings);
      return true;
    },
    [isCurrent]
  );
  const refreshAfterFailure = async (id: string, revision: number) => {
    try {
      const refreshed = await loadGrowthState(id);
      if (refreshed.ok) accept(refreshed, id, revision);
    } catch {
      /* İlk işlem hatasını koru; kullanıcı Yenile ile tekrar deneyebilir. */
    }
  };
  const run = async (
    action: () => Promise<GrowthResult>,
    success = "",
    syncSettings = false
  ): Promise<GrowthState | null> => {
    if (mutationInFlight.current) return null;
    mutationInFlight.current = true;
    const id = channelId;
    const revision = ++requestRevision.current;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await action();
      const ok = accept(result, id, revision, syncSettings);
      if (ok && result.ok) {
        setNotice(success);
        return result.data;
      }
      if (isCurrent(id, revision)) {
        setConfirmation(null);
        await refreshAfterFailure(id, revision);
      }
      return null;
    } catch {
      if (isCurrent(id, revision)) {
        setError(
          "İşlem tamamlanamadı. Güncel durumu kontrol edip yeniden deneyin."
        );
        setConfirmation(null);
        await refreshAfterFailure(id, revision);
      }
      return null;
    } finally {
      mutationInFlight.current = false;
      if (isCurrent(id, revision)) setBusy(false);
    }
  };
  const selectChannel = (id: string) => {
    ++requestRevision.current;
    selected.current = id;
    setState(null);
    setSettings(null);
    setEditing(null);
    setSpec(null);
    setConfirmation(null);
    setBusy(false);
    setChannelId(id);
  };
  useEffect(() => {
    let cancelled = false;
    const revision = ++requestRevision.current;
    setState(null);
    setSettings(null);
    setError("");
    setNotice("");
    setEditing(null);
    setPage(0);
    if (channelId)
      loadGrowthState(channelId)
        .then(r => {
          if (!cancelled) accept(r, channelId, revision, true);
        })
        .catch(() => {
          if (!cancelled && isCurrent(channelId, revision))
            setError("Site verileri yüklenemedi. Yenile ile tekrar deneyin.");
        });
    return () => {
      cancelled = true;
    };
  }, [channelId, accept, isCurrent]);
  const activeRun =
    state?.runs.some(r =>
      ["running", "reserved", "pending"].includes(r.status)
    ) ||
    state?.proposals.some(p => ["applying", "stopping"].includes(p.status));
  useEffect(() => {
    if (!activeRun || busy) return;
    const timer = setInterval(() => {
      if (mutationInFlight.current) return;
      const revision = ++requestRevision.current;
      loadGrowthState(channelId)
        .then(r => accept(r, channelId, revision))
        .catch(() => {});
    }, 8000);
    return () => clearInterval(timer);
  }, [activeRun, busy, channelId, accept]);
  useEffect(() => {
    if (editing) dialog.current?.showModal();
    else dialog.current?.close();
  }, [editing]);
  useEffect(() => {
    setPage(0);
  }, [search, sort, filter, tab]);

  const latest = state?.runs.find(r => r.purpose === "analysis" && r.snapshot);
  const signals = latest?.snapshot?.signals ?? [];
  const rows = (state?.proposals ?? [])
    .filter(p => tab !== "Kampanyalar" || p.status !== "draft")
    .filter(p => !filter || p.status === filter)
    .filter(p =>
      `${p.title} ${p.rationale}`
        .toLocaleLowerCase("tr")
        .includes(search.toLocaleLowerCase("tr"))
    )
    .sort((a, b) =>
      sort === "name"
        ? a.title.localeCompare(b.title, "tr")
        : sort === "oldest"
          ? a.createdAt.localeCompare(b.createdAt)
          : b.createdAt.localeCompare(a.createdAt)
    );
  const reports = (state?.runs ?? [])
    .filter(r =>
      `${r.report} ${r.error ?? ""} ${statuses[r.status] ?? r.status}`
        .toLocaleLowerCase("tr")
        .includes(reportSearch.toLocaleLowerCase("tr"))
    )
    .sort((a, b) =>
      reportSort === "oldest"
        ? a.createdAt.localeCompare(b.createdAt)
        : b.createdAt.localeCompare(a.createdAt)
    );
  const open = (p: GrowthProposal) => {
    setEditing(p);
    setSpec({ ...p.spec });
    setConfirmation(null);
    setError("");
    setNotice("");
  };
  const close = () => {
    if (!busy) {
      setEditing(null);
      setSpec(null);
      setConfirmation(null);
    }
  };
  const set = <K extends keyof CampaignSpec>(key: K, value: CampaignSpec[K]) =>
    setSpec(s => (s ? { ...s, [key]: value } : s));
  const save = async () => {
    if (!editing || !spec) return false;
    if (spec.productIds.length > 8) {
      setError("En fazla 8 ürün seçebilirsiniz.");
      return false;
    }
    const end = new Date(spec.endsAt).getTime();
    if (
      !Number.isFinite(end) ||
      end <= Date.now() ||
      end > Date.now() + 90 * 86400000
    ) {
      setError("Bitiş tarihi gelecek 90 gün içinde olmalıdır.");
      return false;
    }
    const ok = await run(
      () => saveGrowthProposal(channelId, editing.id, spec, editing.revision),
      "Taslak kaydedildi."
    );
    if (!ok) return false;
    const saved = ok.proposals.find(p => p.id === editing.id);
    if (!saved) {
      setError("Güncel taslak bulunamadı. Listeyi yenileyin.");
      return false;
    }
    setEditing(saved);
    setSpec({ ...saved.spec });
    return true;
  };
  const currentProposal = state?.proposals.find(p => p.id === editing?.id);
  const staleProposal =
    !!editing &&
    !!currentProposal &&
    editing.revision !== currentProposal.revision;
  const recoverableAction =
    !!editing &&
    ["applying", "stopping"].includes(editing.status) &&
    Date.now() - new Date(editing.updatedAt).getTime() >= 10 * 60_000;
  const clone = async () => {
    if (!editing) return;
    const result = await run(
      () => cloneGrowthProposal(channelId, editing.id, editing.revision),
      "Yeni taslak kopyası oluşturuldu. Öneriler listesinden düzenleyip inceleyebilirsiniz."
    );
    if (result) {
      setEditing(null);
      setSpec(null);
      setConfirmation(null);
      setTab("Öneriler");
      setSearch("");
      setFilter("draft");
      setSort("newest");
      setPage(0);
    }
  };
  const execute = async () => {
    if (!editing || !confirmation) return;
    if (staleProposal) {
      setConfirmation(null);
      setError("Taslak değişti. Güncel taslağı yükleyip tekrar inceleyin.");
      return;
    }
    const action =
      confirmation === "apply"
        ? applyGrowthProposal
        : confirmation === "image"
          ? generateGrowthImage
          : stopGrowthProposal;
    const result = await run(
      () => action(channelId, editing.id, editing.revision),
      confirmation === "apply"
        ? "Kampanya yayına alındı."
        : confirmation === "image"
          ? "Görsel üretildi. Yayınlamadan önce taslağı yeniden açıp inceleyin."
          : "Kampanya durduruldu."
    );
    if (result) {
      setEditing(null);
      setSpec(null);
      setConfirmation(null);
    }
  };

  if (!channels.length)
    return (
      <Panel>
        <h2 className="font-semibold">Önce bir WooCommerce sitesi bağlayın</h2>
        <p className="text-sm text-muted-foreground">
          Pazarlama önerileri seçtiğiniz sitenin gerçek verileriyle hazırlanır.
        </p>
        <Button asChild>
          <Link href="/channels">Sitelerim</Link>
        </Button>
      </Panel>
    );

  return (
    <div className="min-w-0 space-y-4">
      <Panel>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="w-full sm:max-w-sm">
            <Field label="Çalışılacak site">
              <select
                className={control}
                value={channelId}
                disabled={busy}
                onChange={e => selectChannel(e.target.value)}
              >
                {channels.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={busy}
              onClick={() =>
                run(
                  () => loadGrowthState(channelId),
                  "Veriler yenilendi.",
                  !settings
                )
              }
            >
              Yenile
            </Button>
            <Button
              disabled={busy || !state || !!activeRun}
              onClick={() =>
                run(
                  () => analyzeGrowth(channelId),
                  "Analiz başlatıldı. Sonuçlar raporlarda görünecek."
                )
              }
            >
              {busy ? "İşlem sürüyor…" : "Analiz et"}
            </Button>
          </div>
        </div>
        <p className="text-sm text-muted-foreground">
          Son 30 günlük site verilerinden öneri alın, taslağı inceleyin ve
          onayınızla yayınlayın. Analiz seçili modelle ücretli çalışır; yeni
          kampanyalar kendiliğinden yayınlanmaz.
          {state?.estimates?.analysisMaxUsd != null && (
            <>
              {" "}
              Analiz öncesi ayrılacak üst sınır:{" "}
              {usd(state.estimates.analysisMaxUsd)}. Bu tutar kesin ücret
              değildir.
            </>
          )}
        </p>
      </Panel>
      {error && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-lg border p-3 text-sm">
          {notice}
        </p>
      )}
      <nav
        aria-label="Pazarlama asistanı bölümleri"
        className="flex gap-1 overflow-x-auto border-b pb-2"
      >
        {tabs.map(t => (
          <Button
            key={t}
            variant={tab === t ? "secondary" : "ghost"}
            onClick={() => setTab(t)}
            aria-current={tab === t ? "page" : undefined}
          >
            {t}
          </Button>
        ))}
      </nav>
      {!state && !error && (
        <p role="status" className="p-6 text-sm text-muted-foreground">
          Site verileri yükleniyor…
        </p>
      )}
      {state && tab === "Genel Bakış" && (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            {[
              ["Bu ay kullanılan", usd(state.budget.spentUsd)],
              ["Ayrılan bütçe", usd(state.budget.reservedUsd)],
              ["Aylık sınır", usd(state.budget.limitUsd)],
            ].map(([label, value]) => (
              <Panel key={label}>
                <p className="text-sm text-muted-foreground">{label}</p>
                <p className="text-2xl font-semibold tabular-nums">{value}</p>
              </Panel>
            ))}
          </div>
          <Panel>
            <h2 className="font-semibold">Son analiz</h2>
            <p className="text-xs text-muted-foreground">
              {latest
                ? `Veri kaydı: ${date(latest.createdAt)}`
                : "Henüz analiz yok."}{" "}
              · Sonraki günlük çalışma: {date(state.nextRunAt)}
            </p>
            <p className="whitespace-pre-wrap text-sm">
              {latest?.report ||
                "Modelinizi ve bütçenizi Ayarlar bölümünden belirleyin, ardından analiz başlatın."}
            </p>
            {latest?.snapshot?.notes.map((n, i) => (
              <p key={i} className="text-sm text-muted-foreground">
                {n}
              </p>
            ))}
            <p className="text-xs text-muted-foreground">
              Ölçümler kaydedildiği zamana aittir. Eksik geçmiş veri tamamlanmış
              varsayılmaz. Görüntüleme ve satış değişimleri kampanyanın etkisini
              tek başına kanıtlamaz; net kâr taahhüdü değildir.
            </p>
          </Panel>
          <Panel>
            <h2 className="font-semibold">E-posta kayıt formu</h2>
            <p className="text-sm text-muted-foreground">
              Velocity eklentisindeki <code>[velocity_newsletter]</code> kısa
              koduyla izinli e-posta kaydı toplayabilirsiniz. Kayıtlar WordPress
              yönetiminden CSV olarak dışa aktarılır.
            </p>
          </Panel>
        </>
      )}
      {state && (tab === "Öneriler" || tab === "Kampanyalar") && (
        <Panel>
          <div className="flex flex-wrap gap-3">
            <Input
              aria-label="Önerilerde ara"
              placeholder="Başlık veya gerekçede ara…"
              className="sm:max-w-xs"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
            <select
              aria-label="Durum filtresi"
              className={`${control} sm:w-auto`}
              value={filter}
              onChange={e => setFilter(e.target.value)}
            >
              <option value="">Tüm durumlar</option>
              {Object.entries(statuses)
                .slice(0, 6)
                .map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
            </select>
            <select
              aria-label="Sıralama"
              className={`${control} sm:w-auto`}
              value={sort}
              onChange={e => setSort(e.target.value)}
            >
              <option value="newest">En yeni</option>
              <option value="oldest">En eski</option>
              <option value="name">Başlık A–Z</option>
            </select>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b text-muted-foreground">
                  <th className="p-3">Kampanya</th>
                  <th className="p-3">Durum</th>
                  <th className="p-3">Gösterim / tıklama</th>
                  <th className="p-3">Tarih</th>
                  <th className="p-3">
                    <span className="sr-only">İşlem</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(page * 10, page * 10 + 10).map(p => (
                  <tr key={p.id} className="border-b">
                    <td className="max-w-sm p-3">
                      <p className="font-medium">{p.title}</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {kinds[p.spec.kind]} · {placements[p.spec.placement]}
                      </p>
                      {p.error && (
                        <p className="mt-1 text-xs text-destructive">
                          {p.error}
                        </p>
                      )}
                    </td>
                    <td className="p-3">{statuses[p.status] || p.status}</td>
                    <td className="p-3 tabular-nums">
                      {p.stats
                        ? `${p.stats.views} / ${p.stats.clicks}`
                        : "Henüz veri yok"}
                    </td>
                    <td className="whitespace-nowrap p-3 text-xs">
                      {date(p.createdAt)}
                    </td>
                    <td className="p-3">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => open(p)}
                      >
                        İncele
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!rows.length && (
            <p className="py-8 text-center text-sm text-muted-foreground">
              {search || filter
                ? "Bu filtreyle eşleşen kayıt yok."
                : "Henüz kayıt yok. Analiz tamamlandığında öneriler burada görünecek."}
            </p>
          )}
          <div className="flex items-center justify-between gap-2 text-sm">
            <span>
              {rows.length} kayıt · Sayfa {page + 1}
            </span>
            <div className="flex gap-2">
              <Button
                variant="outline"
                disabled={!page}
                onClick={() => setPage(p => p - 1)}
              >
                Önceki
              </Button>
              <Button
                variant="outline"
                disabled={(page + 1) * 10 >= rows.length}
                onClick={() => setPage(p => p + 1)}
              >
                Sonraki
              </Button>
            </div>
          </div>
        </Panel>
      )}
      {state && tab === "Raporlar" && (
        <Panel>
          <h2 className="font-semibold">Analiz geçmişi</h2>
          <p className="text-sm text-muted-foreground">
            Her çalışmanın veri kaydı ve AI maliyeti saklanır. Günlük tekil
            oturumların toplamı, dönem boyunca tekil ziyaretçi sayısı değildir.
          </p>
          <div className="flex flex-wrap gap-3">
            <Input
              aria-label="Raporlarda ara"
              placeholder="Rapor metni veya durumda ara…"
              className="sm:max-w-sm"
              value={reportSearch}
              onChange={e => setReportSearch(e.target.value)}
            />
            <select
              aria-label="Rapor sıralaması"
              className={`${control} sm:w-auto`}
              value={reportSort}
              onChange={e => setReportSort(e.target.value)}
            >
              <option value="newest">En yeni</option>
              <option value="oldest">En eski</option>
            </select>
          </div>
          {!reports.length && (
            <p className="text-sm">
              {reportSearch ? "Eşleşen rapor yok." : "Henüz rapor yok."}
            </p>
          )}
          {reports.length > 50 && (
            <p className="text-xs text-muted-foreground">
              İlk 50 sonuç gösteriliyor. Arama ile sonuçları daraltabilirsiniz.
            </p>
          )}
          {reports.slice(0, 50).map(r => (
            <details key={r.id} className="rounded-lg border p-4">
              <summary className="cursor-pointer text-sm">
                {date(r.createdAt)} ·{" "}
                {r.purpose === "image" ? "Görsel üretimi" : "Analiz"} ·{" "}
                {statuses[r.status] || r.status} ·{" "}
                {r.costUsd === null
                  ? `Ayrılan: ${usd(r.reservedUsd)}`
                  : usd(r.costUsd)}
              </summary>
              <div className="mt-4 space-y-3">
                <p className="whitespace-pre-wrap text-sm">
                  {r.report || "Rapor henüz oluşmadı."}
                </p>
                {r.error && (
                  <p className="text-sm text-destructive">{r.error}</p>
                )}
                {r.snapshot?.notes.map((n, i) => (
                  <p className="text-sm text-muted-foreground" key={i}>
                    {n}
                  </p>
                ))}
                <p className="text-xs text-muted-foreground">
                  Giriş: {r.inputTokens} · Çıkış: {r.outputTokens} token
                </p>
                <Evidence value={r.snapshot} />
              </div>
            </details>
          ))}
        </Panel>
      )}
      {state && settings && tab === "Ayarlar" && (
        <Panel>
          <h2 className="font-semibold">Siteye özel çalışma ayarları</h2>
          <form
            className="max-w-2xl space-y-4"
            onSubmit={e => {
              e.preventDefault();
              run(
                () => saveGrowthSettings(channelId, settings),
                "Ayarlar kaydedildi.",
                true
              );
            }}
          >
            <Field label="Analiz modeli">
              <select
                className={control}
                required
                value={settings.modelId}
                onChange={e =>
                  setSettings({ ...settings, modelId: e.target.value })
                }
              >
                <option value="">Model seçin</option>
                {models.map(m => (
                  <option key={m.id} value={m.id}>
                    {m.label} ({m.provider})
                  </option>
                ))}
              </select>
            </Field>
            {!models.length && (
              <p className="text-sm text-muted-foreground">
                Kullanılabilir model bulunamadı.{" "}
                <Link className="underline" href="/tools/ai">
                  AI entegrasyonlarını yapılandırın.
                </Link>
              </p>
            )}
            <Field label="Aylık AI bütçesi (USD)">
              <Input
                type="number"
                required
                min="1"
                max="1000"
                step="0.01"
                value={settings.monthlyBudgetUsd}
                onChange={e =>
                  setSettings({
                    ...settings,
                    monthlyBudgetUsd: Number(e.target.value),
                  })
                }
              />
            </Field>
            <p className="text-xs text-muted-foreground">
              Analiz ve görsel çağrıları öncesinde bütçe ayrılır. Sonucu
              belirsiz çağrıların rezervasyonu korunabilir. Fiyatı tanımlanmamış
              model otomatik çalışmaz.
            </p>
            <Field label="Markanız ve pazarlama hedefleriniz">
              <textarea
                className={control}
                rows={6}
                maxLength={4000}
                placeholder="Marka diliniz, öncelikli ürün grupları, kampanya sınırlarınız…"
                value={settings.prompt}
                onChange={e =>
                  setSettings({ ...settings, prompt: e.target.value })
                }
              />
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={settings.dailyEnabled}
                onChange={e =>
                  setSettings({ ...settings, dailyEnabled: e.target.checked })
                }
              />
              Her gün otomatik analiz çalıştır
            </label>
            <p className="text-xs text-muted-foreground">
              Günlük analiz ücretli model çağrısı yapar. Yayın için her zaman
              ayrıca onayınız gerekir.
            </p>
            <Button disabled={busy || !models.length} type="submit">
              Ayarları kaydet
            </Button>
          </form>
        </Panel>
      )}

      <dialog
        ref={dialog}
        onCancel={e => {
          e.preventDefault();
          close();
        }}
        onClose={() => {
          if (!busy) setEditing(null);
        }}
        aria-labelledby="growth-editor-title"
        className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-5xl overflow-y-auto rounded-xl border bg-background p-0 text-foreground shadow-xl backdrop:bg-black/50"
      >
        {editing && spec && (
          <div className="min-w-0 p-4 sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-4">
              <h2 id="growth-editor-title" className="text-lg font-semibold">
                Kampanya taslağı ve önizleme
              </h2>
              <Button variant="ghost" disabled={busy} onClick={close}>
                Kapat
              </Button>
            </div>
            {error && (
              <p role="alert" className="mb-4 text-sm text-destructive">
                {error}
              </p>
            )}
            {notice && (
              <p role="status" className="mb-4 text-sm">
                {notice}
              </p>
            )}
            {staleProposal && currentProposal && (
              <div className="mb-4 space-y-2 rounded-lg border p-3 text-sm">
                <p>
                  Bu taslak son incelemenizden sonra değişti. İşleme devam etmek
                  için güncel sürümü inceleyin.
                </p>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => open(currentProposal)}
                >
                  Güncel taslağı yükle
                </Button>
              </div>
            )}
            <div className="mb-5 space-y-2 rounded-lg bg-muted p-4 text-sm">
              <p>
                <strong>Neden önerildi:</strong> {editing.rationale}
              </p>
              <p>
                <strong>Yerleşim önerisi:</strong> {editing.placementAdvice}
              </p>
            </div>
            <div className="grid min-w-0 gap-6 lg:grid-cols-2">
              <fieldset
                disabled={busy || !!confirmation || editing.status !== "draft"}
                className="min-w-0 space-y-3 disabled:opacity-70"
              >
                <Field label="Başlık">
                  <Input
                    value={spec.title}
                    maxLength={120}
                    onChange={e => set("title", e.target.value)}
                  />
                </Field>
                <Field label="Metin">
                  <textarea
                    className={control}
                    rows={4}
                    maxLength={1500}
                    value={spec.body}
                    onChange={e => set("body", e.target.value)}
                  />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Tür">
                    <select
                      className={control}
                      value={spec.kind}
                      onChange={e =>
                        set("kind", e.target.value as CampaignSpec["kind"])
                      }
                    >
                      {Object.entries(kinds).map(([v, l]) => (
                        <option key={v} value={v}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Yerleşim">
                    <select
                      className={control}
                      value={spec.placement}
                      onChange={e =>
                        set(
                          "placement",
                          e.target.value as CampaignSpec["placement"]
                        )
                      }
                    >
                      {Object.entries(placements).map(([v, l]) => (
                        <option key={v} value={v}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
                <Field label="Hedef kitle">
                  <select
                    className={control}
                    value={spec.audience}
                    onChange={e =>
                      set(
                        "audience",
                        e.target.value as CampaignSpec["audience"]
                      )
                    }
                  >
                    <option value="all">Tüm ziyaretçiler</option>
                    <option value="cart">Sepetinde ürün bulunanlar</option>
                  </select>
                </Field>
                <Field label="Düğme metni">
                  <Input
                    value={spec.buttonText}
                    maxLength={60}
                    onChange={e => set("buttonText", e.target.value)}
                  />
                </Field>
                <Field label="Hedef bağlantı">
                  <Input
                    type="url"
                    value={spec.url}
                    onChange={e => set("url", e.target.value)}
                  />
                </Field>
                <Field label="Görsel bağlantısı">
                  <Input
                    type="url"
                    value={spec.imageUrl}
                    onChange={e => set("imageUrl", e.target.value)}
                  />
                </Field>
                <Field label="Mevcut WooCommerce kupon kodu (isteğe bağlı)">
                  <Input
                    value={spec.couponCode}
                    onChange={e => set("couponCode", e.target.value)}
                  />
                </Field>
                <p className="text-xs text-muted-foreground">
                  Kupon sitenizde mevcut olmalıdır; geçerliliği yayın sırasında
                  doğrulanır.
                </p>
                <Field label="Bitiş tarihi (en fazla 90 gün)">
                  <Input
                    type="datetime-local"
                    value={
                      spec.endsAt
                        ? (() => {
                            const d = new Date(spec.endsAt);
                            return Number.isNaN(d.getTime())
                              ? ""
                              : new Date(
                                  d.getTime() - d.getTimezoneOffset() * 60000
                                )
                                  .toISOString()
                                  .slice(0, 16);
                          })()
                        : ""
                    }
                    onChange={e =>
                      set(
                        "endsAt",
                        e.target.value
                          ? new Date(e.target.value).toISOString()
                          : ""
                      )
                    }
                  />
                </Field>
                <Field label="Önerideki ürünler (en fazla 8; Ctrl / ⌘ ile çoklu seçim)">
                  <select
                    multiple
                    className={`${control} min-h-28`}
                    value={spec.productIds.map(String)}
                    onChange={e =>
                      set(
                        "productIds",
                        Array.from(e.target.selectedOptions).map(o =>
                          Number(o.value)
                        )
                      )
                    }
                  >
                    {signals.map(s => (
                      <option key={s.productId} value={s.productId}>
                        {s.name} · {s.sku || s.productId}
                      </option>
                    ))}
                    {spec.productIds
                      .filter(id => !signals.some(s => s.productId === id))
                      .map(id => (
                        <option key={id} value={id}>
                          Ürün #{id}
                        </option>
                      ))}
                  </select>
                </Field>
              </fieldset>
              <div className="min-w-0 space-y-4">
                <div className="rounded-lg border p-4">
                  <p className="mb-3 text-xs font-medium uppercase text-muted-foreground">
                    Temsili önizleme
                  </p>
                  {/^https?:\/\//i.test(spec.imageUrl) && (
                    <img
                      src={spec.imageUrl}
                      alt="Kampanya görseli"
                      className="mb-4 max-h-56 w-full rounded-md object-contain"
                    />
                  )}
                  <h3 className="break-words text-xl font-semibold">
                    {spec.title}
                  </h3>
                  <p className="mt-2 whitespace-pre-wrap break-words text-sm">
                    {spec.body}
                  </p>
                  {spec.couponCode && (
                    <p className="mt-3 rounded border border-dashed p-2 text-sm">
                      Kupon: {spec.couponCode}
                    </p>
                  )}
                  {spec.kind === "products" && (
                    <ul className="mt-3 space-y-1 text-sm">
                      {spec.productIds.map(id => (
                        <li key={id}>
                          {signals.find(s => s.productId === id)?.name ||
                            `Ürün #${id}`}
                        </li>
                      ))}
                    </ul>
                  )}
                  <span className="mt-4 inline-block rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground">
                    {spec.buttonText || "Düğme metni"}
                  </span>
                  <p className="mt-3 break-all text-xs text-muted-foreground">
                    {spec.url}
                  </p>
                </div>
                <p className="text-xs text-muted-foreground">
                  Sitenizin temasına göre görünüm değişebilir.{" "}
                  {placements[spec.placement]} ·{" "}
                  {spec.audience === "cart"
                    ? "Sepetinde ürün bulunanlar"
                    : "Tüm ziyaretçiler"}{" "}
                  · Bitiş: {date(spec.endsAt || null)}
                </p>
                {editing.shortcode && (
                  <div className="space-y-2">
                    <code className="block break-all rounded bg-muted p-3 text-sm">
                      {editing.shortcode}
                    </code>
                    <Button
                      variant="outline"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(
                            editing.shortcode!
                          );
                          setNotice("Shortcode kopyalandı.");
                        } catch {
                          setError(
                            "Kopyalanamadı. Kodu seçip elle kopyalayabilirsiniz."
                          );
                        }
                      }}
                    >
                      Shortcode kopyala
                    </Button>
                  </div>
                )}
                <Evidence
                  value={{ baseline: editing.baseline, result: editing.result }}
                />
                {confirmation && (
                  <div
                    role="alert"
                    className="space-y-3 rounded-lg border border-primary/40 bg-primary/5 p-4 text-sm"
                  >
                    <h3 className="font-semibold">
                      {confirmation === "apply"
                        ? "Bu kampanyayı yayınlama onayı"
                        : confirmation === "image"
                          ? "Ücretli AI görsel üretimi"
                          : "Kampanyayı durdurma onayı"}
                    </h3>
                    <p>
                      {confirmation === "apply"
                        ? `“${spec.title}” kampanyası ${state?.channelName || "seçili site"} üzerinde yukarıdaki metin, görsel, ürünler, kitle ve bitiş tarihiyle yayınlanacak.`
                        : confirmation === "image"
                          ? `Bu kayıtlı taslak için ayrı bir ücretli görsel çağrısı yapılır. Aylık sınır: ${usd(state?.budget.limitUsd ?? 0)}. Kullanılan ve ayrılan: ${usd((state?.budget.spentUsd ?? 0) + (state?.budget.reservedUsd ?? 0))}. Görsel üretmek kampanyayı yayınlamaz. ${state?.estimates?.imageMaxUsd != null ? `Model: ${state.estimates.imageModel}. Çağrı öncesi ayrılacak üst sınır: ${usd(state.estimates.imageMaxUsd)}. Bu tutar kesin ücret değildir; kullanım sonucuna göre hesaplanır.` : "Görsel maliyet üst sınırı hesaplanamadı. Fiyatı doğrulanamayan modelle üretim başlatılmaz."}`
                          : "Kampanya gösterimi durdurulur. Kullanılmış kuponlar ve tamamlanmış siparişler geri alınmaz."}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        disabled={busy || staleProposal}
                        onClick={execute}
                      >
                        {busy
                          ? "İşlem sürüyor…"
                          : confirmation === "image"
                            ? "Onayla ve görsel üret"
                            : confirmation === "apply"
                              ? "Onayla ve yayınla"
                              : "Onayla ve durdur"}
                      </Button>
                      <Button
                        variant="outline"
                        disabled={busy}
                        onClick={() => setConfirmation(null)}
                      >
                        Vazgeç
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </div>
            {!confirmation && (
              <div className="mt-6 flex flex-wrap justify-end gap-2 border-t pt-4">
                {editing.status === "draft" ? (
                  <>
                    <Button
                      variant="outline"
                      disabled={busy || staleProposal}
                      onClick={save}
                    >
                      Taslağı kaydet
                    </Button>
                    <Button
                      variant="outline"
                      disabled={busy || staleProposal}
                      onClick={async () => {
                        if (await save()) setConfirmation("image");
                      }}
                    >
                      AI görsel üret
                    </Button>
                    <Button
                      disabled={busy || staleProposal}
                      onClick={async () => {
                        if (await save()) setConfirmation("apply");
                      }}
                    >
                      Yayınlamayı incele
                    </Button>
                  </>
                ) : (
                  <>
                    {["active", "stopped", "error"].includes(
                      editing.status
                    ) && (
                      <Button
                        variant="outline"
                        disabled={busy || staleProposal}
                        onClick={clone}
                      >
                        Taslak kopyası oluştur
                      </Button>
                    )}
                    {(editing.status === "error" ||
                      (editing.status === "applying" && recoverableAction)) && (
                      <Button
                        variant="outline"
                        disabled={busy || staleProposal}
                        onClick={() => setConfirmation("apply")}
                      >
                        Yayınlamayı yeniden incele
                      </Button>
                    )}
                    {(editing.status === "active" ||
                      editing.status === "error" ||
                      recoverableAction) && (
                      <Button
                        variant="destructive"
                        disabled={busy || staleProposal}
                        onClick={() => setConfirmation("stop")}
                      >
                        Kampanyayı durdur
                      </Button>
                    )}
                    {["applying", "stopping"].includes(editing.status) &&
                      !recoverableAction && (
                        <p
                          role="status"
                          className="text-sm text-muted-foreground"
                        >
                          İşlem sürüyor. Uzun süren işlemler 10 dakika sonra
                          yeniden denenebilir.
                        </p>
                      )}
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </dialog>
    </div>
  );
}
