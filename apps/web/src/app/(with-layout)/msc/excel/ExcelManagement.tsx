"use client";
import { exportExcelRows } from "@/lib/excelManagement/export";
import React, { useState } from "react";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import {
  Upload,
  Plus,
  Download,
  AlertTriangle,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { DataGrid, type DataGridQuery } from "@/components/Common/DataGrid";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/Modal";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { confirmDialog } from "@/lib/confirm";
import Swal from "sweetalert2";
import {
  getExcelDashboard,
  getExcelImportReport,
  saveExcelProfile,
  uploadExcelFile,
  previewExcelImport,
  previewExcelOfferPricing,
  approveExcelImport,
  createExcelDraft,
  endExcelOffer,
  restartExcelOffer,
  updateExcelOfferPricing,
  findExcelProducts,
} from "./actions";
import type {
  ExcelDashboard,
  ExcelSettings,
  ExcelProfile,
  ExcelOffer,
  ExcelPreviewRow,
  ExcelUpload,
} from "./ui-types";

import { validateExcelFileDate } from "@/lib/excelManagement/fileDate";

const defaults: ExcelSettings = {
  matchField: "sku",
  vatIncluded: false,
  defaultVat: 20,
  defaultCost: null,
  currency: "TRY",
  fxRate: 1,
  marginType: "percent",
  marginValue: 0,
  extraProfit: 0,
  extraShipping: 0,
  discount1: 0,
  discount2: 0,
  discount3: 0,
  safetyStock: 5,
  salesQuota: 10,
  validHours: 24,
  fullSnapshot: false,
  priceMode: "file",
  ruleLogic: "all",
  rules: [],
  mapping: {},
  unitMultipliers: { adet: 1 },
};
const states: Record<string, string> = {
  active: "Aktif",
  confirmation: "Teyit bekliyor",
  ended: "Sonlandırıldı",
  exhausted: "Kota doldu",
  draft: "Taslak",
  approved: "Onaylandı",
  new: "Yeni teklif",
  update: "Güncelle",
  stop: "Kapat",
  review: "Eşleştirme gerekli",
};
const number = (v: unknown) =>
  v == null
    ? "—"
    : Number(v).toLocaleString("tr-TR", { maximumFractionDigits: 2 });
const date = (v: string | Date | null) =>
  v ? new Date(v).toLocaleString("tr-TR") : "—";
const localNow = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
};
const selectClass =
  "h-9 w-full min-w-0 rounded-md border border-input bg-background px-2 text-sm";
function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="grid min-w-0 gap-1.5 text-sm">
      <span className="font-medium">{label}</span>
      {children}
    </label>
  );
}
function localRows<T extends object>(rows: T[], q: DataGridQuery) {
  let filtered = rows.filter(r =>
    Object.values(r).some(
      v =>
        typeof v !== "object" &&
        String(v ?? "")
          .toLocaleLowerCase("tr")
          .includes(q.globalFilter.toLocaleLowerCase("tr"))
    )
  );
  const sort = q.sorting[0];
  if (sort)
    filtered = [...filtered].sort((a, b) => {
      const x = (a as Record<string, unknown>)[sort.id],
        y = (b as Record<string, unknown>)[sort.id];
      const cmp =
        typeof x === "number" && typeof y === "number"
          ? x - y
          : String(x ?? "").localeCompare(String(y ?? ""), "tr", {
              numeric: true,
            });
      return sort.desc ? -cmp : cmp;
    });
  return Promise.resolve({
    rows: filtered.slice(
      q.pageIndex * q.pageSize,
      (q.pageIndex + 1) * q.pageSize
    ),
    total: filtered.length,
  });
}
function exportCsv(name: string, rows: object[]) {
  if (!rows.length) {
    toast.info("Dışa aktarılacak kayıt yok");
    return;
  }
  const bytes = exportExcelRows(rows as Record<string, unknown>[]);
  const url = URL.createObjectURL(
    new Blob([new Uint8Array(bytes)], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    })
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name.replace(/\.csv$/, ".xlsx");
  a.click();
  URL.revokeObjectURL(url);
}

export default function ExcelManagement({
  initialData,
  mscId,
}: {
  initialData: ExcelDashboard;
  mscId?: string;
}) {
  const [data, setData] = useState(initialData),
    [reload, setReload] = useState(0),
    [busy, setBusy] = useState(false);
  const [tab, setTab] = useState("offers"),
    [status, setStatus] = useState("managed");
  const [profile, setProfile] = useState<Partial<ExcelProfile> | null>(null);
  const [wizard, setWizard] = useState(false),
    [step, setStep] = useState(0),
    [profileId, setProfileId] = useState("");
  const [file, setFile] = useState<File | null>(null),
    [fileDate, setFileDate] = useState("");
  const [importId, setImportId] = useState(""),
    [headers, setHeaders] = useState<string[]>([]),
    [mapping, setMapping] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<ExcelPreviewRow[]>([]),
    [selected, setSelected] = useState<string[]>([]);
  const [decisions, setDecisions] = useState<
    Record<string, { mscId?: string; createDraft?: boolean }>
  >({});
  const [matchRow, setMatchRow] = useState<ExcelPreviewRow | null>(null),
    [search, setSearch] = useState("");
  const [matches, setMatches] = useState<
    { id: string; name: string; sku: string | null; barcode?: string | null }[]
  >([]);
  const [pricingIds, setPricingIds] = useState<string[]>([]),
    [pricing, setPricing] = useState<Partial<ExcelSettings>>({});
  const [pricingPreview, setPricingPreview] = useState<
    | {
        id: string;
        name: string;
        oldPrice: number;
        salePrice: number;
        updatedAt: string;
      }[]
    | null
  >(null);
  const [previewReload, setPreviewReload] = useState(0);
  const [previewToken, setPreviewToken] = useState("");
  const refresh = async () => {
    setData((await getExcelDashboard(mscId)) as unknown as ExcelDashboard);
    setReload(v => v + 1);
  };
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "İşlem tamamlanamadı");
    } finally {
      setBusy(false);
    }
  };
  const start = (id = "") => {
    setProfileId(id || data.profiles[0]?.id || "");
    setStep(0);
    setFile(null);
    setFileDate(localNow());
    setPreview([]);
    setSelected([]);
    setDecisions({});
    setWizard(true);
  };
  const active = data.offers.filter(
    o =>
      status === "all" ||
      (status === "managed"
        ? ["active", "confirmation"].includes(o.state)
        : o.state === status)
  );
  const offerColumns: ColumnDef<ExcelOffer, unknown>[] = [
    {
      accessorKey: "name",
      header: "Ürün",
      cell: ({ row }) => (
        <div className="max-w-[250px]">
          <Link
            className="block truncate font-medium hover:underline"
            href={`/msc/${row.original.mscId}`}
          >
            {row.original.name}
          </Link>
          <span className="text-xs text-muted-foreground">
            {row.original.sku}
          </span>
        </div>
      ),
    },
    { accessorKey: "profileName", header: "Profil" },
    { accessorKey: "channelName", header: "Site" },
    {
      accessorKey: "state",
      header: "Durum",
      cell: ({ row }) => (
        <Badge
          variant={
            row.original.state === "confirmation" ? "destructive" : "outline"
          }
        >
          {states[row.original.state] ?? row.original.state}
        </Badge>
      ),
    },
    {
      id: "publicationSync",
      header: "Yayın / Senkron",
      enableSorting: false,
      cell: ({ row }) => {
        const offer = row.original;
        const label = !offer.publicationStatus
          ? "Henüz yayınlanmadı"
          : offer.pendingAt
            ? (offer.syncAttempts ?? 0) > 0
              ? "Yeniden denenecek"
              : "Gönderim bekliyor"
            : offer.publicationStatus === "published"
              ? "Yayında"
              : "Yayında değil";
        return offer.publicationStatus && offer.pendingAt ? (
          <Link
            href="/dashboard/synchronization"
            className="whitespace-nowrap text-xs text-primary underline"
          >
            {label}
          </Link>
        ) : (
          <span className="whitespace-nowrap text-xs text-muted-foreground">
            {label}
          </span>
        );
      },
    },
    {
      accessorKey: "cost",
      header: "Alış Maliyeti",
      cell: ({ row }) =>
        `${number(row.original.cost)} ${row.original.currency}`,
    },
    {
      accessorKey: "salePrice",
      header: "Siteye Gönderim Fiyatı",
      cell: ({ row }) => number(row.original.salePrice),
    },
    { accessorKey: "sourceStock", header: "Dosya Stoğu" },
    { accessorKey: "safetyStock", header: "Güvenlik Stoğu" },
    { accessorKey: "availableStock", header: "Satılabilir Stok" },
    { accessorKey: "quota", header: "Site Kotası" },
    { accessorKey: "consumed", header: "Satılan" },
    {
      accessorKey: "expiresAt",
      header: "Geçerlilik",
      cell: ({ row }) => date(row.original.expiresAt),
    },
    {
      id: "checkoutGuard",
      accessorFn: row => row.pricing.checkoutGuard !== false ? "Açık" : "Kapalı",
      header: "Excel Ödeme Kontrolü",
    },
    { accessorKey: "vat", header: "KDV (%)" },
    ...(
      [
        ["fxRate", "Kur"],
        ["marginValue", "Kâr Marjı"],
        ["extraProfit", "Ekstra Kâr"],
        ["extraShipping", "Ekstra Kargo"],
        ["discount1", "İskonto 1"],
        ["discount2", "İskonto 2"],
        ["discount3", "İskonto 3"],
      ] as const
    ).map(
      ([key, label]): ColumnDef<ExcelOffer, unknown> => ({
        id: key,
        header: label,
        enableSorting: false,
        cell: ({ row }) => number(row.original.pricing?.[key]),
      })
    ),
    {
      accessorKey: "updatedAt",
      header: "Son Güncelleme",
      cell: ({ row }) => date(row.original.updatedAt),
    },
  ];
  const previewColumns: ColumnDef<ExcelPreviewRow, unknown>[] = [
    { accessorKey: "rowNumber", header: "Satır" },
    {
      accessorKey: "name",
      header: "Ürün",
      cell: ({ row }) => (
        <span className="block max-w-[220px] truncate">
          {row.original.name}
        </span>
      ),
    },
    { accessorKey: "sku", header: "Kod" },
    { accessorKey: "barcode", header: "Barkod" },
    { accessorKey: "stock", header: "Stok" },
    { accessorKey: "cost", header: "Alış Maliyeti" },
    {
      accessorKey: "salePrice",
      header: "Siteye Gönderim Fiyatı",
      cell: ({ row }) => number(row.original.salePrice),
    },
    {
      accessorKey: "action",
      header: "İşlem",
      cell: ({ row }) => states[row.original.action] ?? row.original.action,
    },
    {
      id: "matching",
      header: "Ürün Eşleşmesi",
      cell: ({ row }) => {
        const r = row.original,
          d = decisions[r.id];
        return (
          <div className="space-y-1">
            <span className="block text-xs">
              {d?.createDraft
                ? "Taslak oluşturulacak"
                : d?.mscId
                  ? "Manuel eşleştirildi"
                  : r.mscId
                    ? "Eşleşti"
                    : "Eşleşmedi"}
            </span>
            {!r.id.startsWith("missing:") && r.action !== "stop" && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setMatchRow(r);
                  setSearch(r.sku || r.barcode || r.name);
                  setMatches([]);
                }}
              >
                Ürün seç
              </Button>
            )}
          </div>
        );
      },
    },
    {
      id: "reason",
      header: "Kontrol",
      cell: ({ row }) => (
        <span className="block max-w-[280px] whitespace-normal text-xs text-muted-foreground">
          {[row.original.error, ...(row.original.reasons || [])]
            .filter(Boolean)
            .join(" · ") || "Hazır"}
        </span>
      ),
    },
  ];
  const invalidSelection = selected.some(id => {
    const row = preview.find(r => r.id === id);
    return row && !row.included && row.action !== "stop";
  });
  const missingStops = preview.filter(
    r => r.action === "stop" && !selected.includes(r.id)
  ).length;
  const chosenProfile = data.profiles.find(p => p.id === profileId);
  const setSetting = (key: keyof ExcelSettings, value: unknown) =>
    setProfile(p =>
      p ? { ...p, settings: { ...defaults, ...p.settings, [key]: value } } : p
    );
  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-3xl text-sm text-muted-foreground">
          Tedarikçi dosyalarından geçici fiyat ve stok teklifleri yönetin. XML
          alış maliyeti ve stok verisi korunur. Her profil bir siteye ve o site
          için ayrılmış satış kotasına bağlıdır.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => run(refresh)}
          >
            <RefreshCw className="size-4" /> Yenile
          </Button>
          <Button onClick={() => start()}>
            <Upload className="size-4" /> Dosya Yükle
          </Button>
        </div>
      </div>
      <p className="rounded-md border bg-muted/40 p-3 text-sm text-muted-foreground">
        Excel stoklarının satışa açılması için sitede Velocity 0.54.0 veya üzeri
        ve klasik WooCommerce ödeme sayfası gerekir. Eklenti güncel değilse
        pozitif stok gönderimi bekler.
      </p>
      {mscId && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/40 p-3 text-sm">
          <span>Yalnızca seçili ürünün Excel teklifleri gösteriliyor.</span>
          <Link className="text-primary underline" href="/msc/excel">
            Tüm ürünleri göster
          </Link>
        </div>
      )}
      {data.offers.some(o => o.state === "confirmation") && (
        <div className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          <AlertTriangle className="size-4 shrink-0 mt-0.5" />
          <span>
            Teyit bekleyen teklifler satışa kapalıdır. Güncel dosyayı yükleyip
            önizlemeden onaylayın.
          </span>
        </div>
      )}
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="flex h-auto w-fit max-w-full flex-wrap">
          <TabsTrigger value="offers">Aktif Ürünler</TabsTrigger>
          <TabsTrigger value="profiles">Import Profilleri</TabsTrigger>
          <TabsTrigger value="imports">Yüklemeler</TabsTrigger>
        </TabsList>
        <TabsContent
          value="offers"
          className="min-w-0 rounded-lg border bg-card p-4"
        >
          <DataGrid
            key={`offers-${status}`}
            columns={offerColumns}
            defaultColumnVisibility={{
              vat: false,
              fxRate: false,
              marginValue: false,
              extraProfit: false,
              extraShipping: false,
              discount1: false,
              discount2: false,
              discount3: false,
              updatedAt: false,
            }}
            fetcher={q => localRows(active, q)}
            getRowId={r => r.id}
            reloadKey={reload}
            enableSelection
            enableColumnToggle
            searchPlaceholder="Ürün, kod, profil veya site ara..."
            toolbarLeft={
              <select
                aria-label="Teklif durumu"
                className={selectClass + " !w-auto"}
                value={status}
                onChange={e => setStatus(e.target.value)}
              >
                <option value="managed">Aktif ve teyit bekleyen</option>
                <option value="active">Aktif</option>
                <option value="confirmation">Teyit bekleyen</option>
                <option value="all">Tüm durumlar</option>
              </select>
            }
            toolbarExtra={() => (
              <Button
                size="sm"
                variant="outline"
                onClick={() => exportCsv("excel-teklifleri.csv", active)}
              >
                <Download className="size-4" /> Dışa Aktar
              </Button>
            )}
            bulkActions={[
              {
                label: "Fiyat ve Ödeme Ayarları",
                run: async ids => {
                  setPricing({
                    marginType: "percent",
                    marginValue: 0,
                    extraProfit: 0,
                    extraShipping: 0,
                  });
                  setPricingPreview(null);
                  setPricingIds(ids);
                },
              },
            ]}
            rowActions={o => [
              {
                label: "Fiyat ve ödeme ayarları",
                onClick: () => {
                  setPricing({ ...o.pricing, checkoutGuard: o.pricing.checkoutGuard !== false });
                  setPricingPreview(null);
                  setPricingIds([o.id]);
                },
              },
              ...(["ended", "exhausted"].includes(o.state)
                ? [
                    {
                      label: "Yeniden başlat (yeni kota)",
                      onClick: async () => {
                        const res = await Swal.fire({
                          title: "Teklifi yeniden başlat",
                          text: "Yeni satış kotasını girin. Teklif, son onaydan daha yeni tarihli stok dosyası onaylanana kadar stok 0 ile teyit bekler.",
                          input: "number",
                          inputValue: String(o.quota || 10),
                          inputAttributes: { min: "1", step: "1" },
                          showCancelButton: true,
                          confirmButtonText: "Yeniden başlat",
                          cancelButtonText: "Vazgeç",
                          confirmButtonColor: "#0f172a",
                          reverseButtons: true,
                          inputValidator: v => (!/^[1-9]\d*$/.test(String(v ?? "").trim()) ? "1 veya üzeri tam sayı girin." : undefined),
                        });
                        if (!res.isConfirmed) return;
                        await run(async () => {
                          await restartExcelOffer(o.id, Number(res.value));
                          await refresh();
                          toast.success("Teklif yeniden başlatıldı — güncel dosyayı yükleyip onaylayın");
                        });
                      },
                    },
                  ]
                : []),
              ...(["ended", "exhausted"].includes(o.state) ? [] : [{
                label: "Teklifi sonlandır",
                danger: true,
                onClick: async () => {
                  if (
                    await confirmDialog({
                      title: "Excel teklifini sonlandır",
                      text: "Bu ürünün geçici Excel yönetimi sona erecek. XML kaynaklı ürün normal senkrona döner; manuel ürünün stoğu sıfırlanır.",
                      confirmText: "Sonlandır",
                      danger: true,
                    })
                  )
                    await run(async () => {
                      await endExcelOffer(o.id);
                      await refresh();
                      toast.success("Teklif sonlandırıldı");
                    });
                },
              }]),
            ]}
          />
        </TabsContent>
        <TabsContent
          value="profiles"
          className="min-w-0 rounded-lg border bg-card p-4"
        >
          <DataGrid<ExcelProfile>
            columns={[
              { accessorKey: "name", header: "Profil" },
              {
                id: "channel",
                header: "Site",
                cell: ({ row }) =>
                  data.channels.find(c => c.id === row.original.channelId)
                    ?.name || "—",
              },
              {
                id: "supplier",
                header: "Tedarikçi",
                cell: ({ row }) =>
                  data.suppliers.find(c => c.id === row.original.supplierId)
                    ?.name || "—",
              },
              {
                id: "snapshot",
                header: "Dosya Türü",
                cell: ({ row }) =>
                  row.original.settings.fullSnapshot
                    ? "Tam liste"
                    : "Kısmi liste",
              },
              {
                id: "quota",
                header: "Satış Kotası",
                cell: ({ row }) => row.original.settings.salesQuota,
              },
              {
                id: "validHours",
                header: "Geçerlilik (saat)",
                cell: ({ row }) => row.original.settings.validHours,
              },
            ]}
            fetcher={q => localRows(data.profiles, q)}
            getRowId={r => r.id}
            reloadKey={reload}
            enableColumnToggle
            toolbarLeft={
              <Button
                size="sm"
                onClick={() =>
                  setProfile({
                    name: "",
                    supplierId: null,
                    channelId: "",
                    settings: structuredClone(defaults),
                  })
                }
              >
                <Plus className="size-4" /> Yeni Profil
              </Button>
            }
            rowActions={p => [
              {
                label: "Profili düzenle",
                onClick: () => setProfile(structuredClone(p)),
              },
              { label: "Dosya yükle", onClick: () => start(p.id) },
            ]}
          />
        </TabsContent>
        <TabsContent
          value="imports"
          className="min-w-0 rounded-lg border bg-card p-4"
        >
          <DataGrid<ExcelUpload>
            columns={[
              { accessorKey: "fileName", header: "Dosya" },
              {
                id: "profile",
                header: "Profil",
                cell: ({ row }) =>
                  data.profiles.find(p => p.id === row.original.profileId)
                    ?.name || "—",
              },
              {
                accessorKey: "state",
                header: "Durum",
                cell: ({ row }) =>
                  states[row.original.state] ?? row.original.state,
              },
              {
                accessorKey: "createdAt",
                header: "Yüklenme",
                cell: ({ row }) => date(row.original.createdAt),
              },
              {
                accessorKey: "approvedAt",
                header: "Onaylanma",
                cell: ({ row }) => date(row.original.approvedAt),
              },
            ]}
            fetcher={q => localRows(data.imports, q)}
            getRowId={r => r.id}
            reloadKey={reload}
            enableColumnToggle
            toolbarExtra={() => (
              <Button
                size="sm"
                variant="outline"
                onClick={() => exportCsv("excel-yuklemeleri.csv", data.imports)}
              >
                Yükleme Raporunu İndir
              </Button>
            )}
            rowActions={i =>
              i.state === "draft"
                ? [
                    {
                      label: "Önizlemeye devam et",
                      onClick: () => {
                        setProfileId(i.profileId);
                        setImportId(i.id);
                        setHeaders(i.headers);
                        setMapping(
                          data.profiles.find(p => p.id === i.profileId)
                            ?.settings.mapping || {}
                        );
                        setStep(1);
                        setPreview([]);
                        setDecisions({});
                        setWizard(true);
                      },
                    },
                  ]
                : i.state === "approved"
                  ? [
                      {
                        label: "İşlem raporu",
                        onClick: () =>
                          run(async () => {
                            const rows = await getExcelImportReport(i.id);
                            exportCsv(
                              `${i.fileName.replace(/\.[^.]+$/, "")}-islem-raporu.xlsx`,
                              rows
                            );
                          }),
                      },
                    ]
                  : []
            }
          />
        </TabsContent>
      </Tabs>
      <Modal
        open={!!profile}
        onClose={() => !busy && setProfile(null)}
        title={profile?.id ? "Import Profilini Düzenle" : "Yeni Import Profili"}
        className="max-w-5xl"
      >
        {profile && (
          <form
            className="space-y-5"
            onSubmit={e => {
              e.preventDefault();
              run(async () => {
                const result = await saveExcelProfile(profile as ExcelProfile);
                if (!result.ok) throw new Error(result.error);
                await refresh();
                setProfile(null);
                toast.success("Profil kaydedildi");
              });
            }}
          >
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Profil Adı">
                <Input
                  required
                  value={profile.name || ""}
                  onChange={e =>
                    setProfile({ ...profile, name: e.target.value })
                  }
                />
              </Field>
              <Field label="Tedarikçi">
                <select
                  className={selectClass}
                  value={profile.supplierId || ""}
                  onChange={e =>
                    setProfile({
                      ...profile,
                      supplierId: e.target.value || null,
                    })
                  }
                >
                  <option value="">Tedarikçi seçilmedi</option>
                  {data.suppliers.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="WooCommerce Sitesi">
                <select
                  required
                  className={selectClass}
                  value={profile.channelId || ""}
                  onChange={e =>
                    setProfile({ ...profile, channelId: e.target.value })
                  }
                >
                  <option value="">Site seçin</option>
                  {data.channels.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <div className="space-y-2 rounded-md border p-4">
              <Field label="Ürün Eşleştirme Alanı">
                <select
                  className={selectClass}
                  value={profile.settings?.matchField || "sku"}
                  onChange={e => setSetting("matchField", e.target.value)}
                >
                  <option value="sku">Ürün kodu (SKU)</option>
                  <option value="barcode">Barkod</option>
                  <option value="matchedSku">
                    Tedarikçi eşleştirme kodu (matchedSku)
                  </option>
                </select>
              </Field>
              <p className="text-xs text-muted-foreground">
                Dosyadaki STOKKODU gibi herhangi bir kolonu eşleştirebilirsiniz.
                Tedarikçi eşleştirme kodu, XML ürününün kaynak eşleştirme
                değerini kullanır.
              </p>
            </div>
            <fieldset className="space-y-3 rounded-md border p-4">
              <legend className="px-1 text-sm font-semibold">
                Alış Maliyeti ve Fiyatlandırma
              </legend>
              <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-4">
                <Field label="Fiyat Kaynağı">
                  <select
                    className={selectClass}
                    value={profile.settings?.priceMode}
                    onChange={e => setSetting("priceMode", e.target.value)}
                  >
                    <option value="file">Dosyadaki alış maliyeti</option>
                    <option value="existing">
                      Mevcut alış maliyetini kullan
                    </option>
                  </select>
                </Field>
                <Field label="Dosyadaki Maliyet">
                  <select
                    className={selectClass}
                    value={String(profile.settings?.vatIncluded)}
                    onChange={e =>
                      setSetting("vatIncluded", e.target.value === "true")
                    }
                  >
                    <option value="false">KDV hariç</option>
                    <option value="true">KDV dahil</option>
                  </select>
                </Field>
                <Field label="Para Birimi">
                  <select
                    className={selectClass}
                    value={profile.settings?.currency}
                    onChange={e => setSetting("currency", e.target.value)}
                  >
                    {["TRY", "USD", "EUR", "GBP"].map(c => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Kâr Türü">
                  <select
                    className={selectClass}
                    value={profile.settings?.marginType}
                    onChange={e => setSetting("marginType", e.target.value)}
                  >
                    <option value="percent">Yüzde (%)</option>
                    <option value="fixed">Sabit tutar (TRY)</option>
                  </select>
                </Field>
                {(
                  [
                    ["defaultVat", "Varsayılan KDV (%)"],
                    ["defaultCost", "Dosyada Maliyet Yoksa Alış Maliyeti"],
                    ["fxRate", "Döviz Kuru"],
                    ["marginValue", "Kâr Marjı"],
                    ["extraProfit", "Ekstra Kâr (TRY)"],
                    ["extraShipping", "Ekstra Kargo (TRY)"],
                    ["discount1", "İskonto 1 (%)"],
                    ["discount2", "İskonto 2 (%)"],
                    ["discount3", "İskonto 3 (%)"],
                  ] as const
                ).map(([key, label]) => (
                  <Field key={key} label={label}>
                    <Input
                      type="number"
                      step="any"
                      min={key === "fxRate" ? 0.000001 : 0}
                      required={key !== "defaultVat" && key !== "defaultCost"}
                      value={profile.settings?.[key] ?? ""}
                      onChange={e =>
                        setSetting(
                          key,
                          e.target.value === "" ? null : Number(e.target.value)
                        )
                      }
                    />
                  </Field>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                Dosyada maliyet yoksa kullanılacak alış maliyeti isteğe bağlıdır;
                boş veya 0 bırakıldığında kullanılmaz. Dosyanın fiyatı alış
                maliyetidir. Yeni yüklemeler teklifin
                tedarikçi maliyetini günceller; ürünün XML maliyeti değişmez.
              </p>
            </fieldset>
            <fieldset className="space-y-3 rounded-md border p-4">
              <legend className="px-1 text-sm font-semibold">
                Stok, Kota ve Geçerlilik
              </legend>
              <div className="grid gap-4 sm:grid-cols-4">
                {(
                  [
                    ["safetyStock", "Güvenlik Stoğu"],
                    ["salesQuota", "Siteye Ayrılan Satış Kotası"],
                    ["validHours", "Geçerlilik (saat)"],
                  ] as const
                ).map(([key, label]) => (
                  <Field key={key} label={label}>
                    <Input
                      required
                      type="number"
                      min={key === "safetyStock" ? 0 : 1}
                      step="1"
                      value={profile.settings?.[key] ?? 0}
                      onChange={e => setSetting(key, Number(e.target.value))}
                    />
                  </Field>
                ))}
                <Field label="Dosya Kapsamı">
                  <select
                    className={selectClass}
                    value={String(profile.settings?.fullSnapshot)}
                    onChange={e =>
                      setSetting("fullSnapshot", e.target.value === "true")
                    }
                  >
                    <option value="false">Kısmi liste</option>
                    <option value="true">Tam liste</option>
                  </select>
                </Field>
              </div>
              <p className="text-xs text-muted-foreground">
                Güvenlik eşiğinde veya süre dolunca satış durur ve güncel stok
                teyidi gerekir. Kota tamamlanınca XML ürün normal kaynağına
                döner. Yeni dosya satılan kotayı sıfırlamaz.
              </p>
              {profile.settings?.fullSnapshot && (
                <p className="text-sm text-amber-700 dark:text-amber-400">
                  Tam listede dosyadan kaybolan veya kuralların dışında kalan
                  yönetilen ürünler önizlemede kapatılacak olarak gösterilir.
                </p>
              )}
            </fieldset>
            <fieldset className="space-y-3 rounded-md border p-4">
              <legend className="px-1 text-sm font-semibold">
                Birim / Paket Dönüşümü
              </legend>
              <p className="text-xs text-muted-foreground">
                Bir dosya biriminin kaç satış adedi olduğunu belirtin. Örneğin
                “koli” için 12. Minimum sipariş kolonu yükleme sırasında
                eşleştirilir.
              </p>
              {Object.entries(profile.settings?.unitMultipliers || {}).map(
                ([unit, multiplier]) => (
                  <div key={unit} className="flex items-center gap-3">
                    <span className="w-32 truncate text-sm">{unit}</span>
                    <Input
                      aria-label={`${unit} paket çarpanı`}
                      className="max-w-40"
                      required
                      type="number"
                      min="1"
                      step="1"
                      value={multiplier}
                      onChange={e =>
                        setSetting("unitMultipliers", {
                          ...profile.settings?.unitMultipliers,
                          [unit]: Number(e.target.value),
                        })
                      }
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`${unit} birimini kaldır`}
                      onClick={() => {
                        const units = { ...profile.settings?.unitMultipliers };
                        delete units[unit];
                        setSetting("unitMultipliers", units);
                      }}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                )
              )}
              <AddUnit
                onAdd={unit =>
                  setSetting("unitMultipliers", {
                    ...profile.settings?.unitMultipliers,
                    [unit]: 1,
                  })
                }
              />
            </fieldset>
            <fieldset className="space-y-3 rounded-md border p-4">
              <legend className="px-1 text-sm font-semibold">
                Ürün Kuralları
              </legend>
              <div className="flex flex-wrap gap-3">
                <select
                  aria-label="Dahil kurallarının mantığı"
                  className={selectClass + " !w-auto"}
                  value={profile.settings?.ruleLogic}
                  onChange={e => setSetting("ruleLogic", e.target.value)}
                >
                  <option value="all">Dahil kurallarının tümü sağlansın</option>
                  <option value="any">
                    Dahil kurallarından biri sağlansın
                  </option>
                </select>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setSetting("rules", [
                      ...(profile.settings?.rules || []),
                      {
                        field: "name",
                        operator: "contains",
                        value: "",
                        effect: "include",
                      },
                    ])
                  }
                >
                  Kural Ekle
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Hariç kuralları önceliklidir. Kurallara uymayan satırlar onay
                öncesi gösterilir.
              </p>
              {profile.settings?.rules.map((rule, i) => (
                <div
                  key={i}
                  className="grid items-center gap-2 sm:grid-cols-[1fr_1fr_1fr_1fr_auto]"
                >
                  {(
                    [
                      [
                        "effect",
                        [
                          ["include", "Dahil et"],
                          ["exclude", "Hariç tut"],
                        ],
                      ],
                      [
                        "field",
                        [
                          ["name", "Ürün adı"],
                          ["code", "Ürün kodu"],
                          ["barcode", "Barkod"],
                          ["unit", "Birim"],
                          ["stock", "Stok"],
                          ["availableStock", "Satılabilir stok"],
                          ["cost", "Maliyet"],
                        ],
                      ],
                      [
                        "operator",
                        [
                          ["contains", "İçerir"],
                          ["not_contains", "İçermez"],
                          ["eq", "Eşittir"],
                          ["gt", "Büyüktür"],
                          ["gte", "Büyük veya eşit"],
                          ["lt", "Küçüktür"],
                          ["lte", "Küçük veya eşit"],
                        ],
                      ],
                    ] as const
                  ).map(([key, options]) => (
                    <select
                      key={key}
                      aria-label={`Kural ${i + 1} ${key}`}
                      className={selectClass}
                      value={rule[key]}
                      onChange={e =>
                        setSetting(
                          "rules",
                          profile.settings!.rules.map((r, n) =>
                            n === i ? { ...r, [key]: e.target.value } : r
                          )
                        )
                      }
                    >
                      {options.map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  ))}
                  <Input
                    aria-label={`Kural ${i + 1} değeri`}
                    required
                    value={rule.value}
                    onChange={e =>
                      setSetting(
                        "rules",
                        profile.settings!.rules.map((r, n) =>
                          n === i ? { ...r, value: e.target.value } : r
                        )
                      )
                    }
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Kuralı kaldır"
                    onClick={() =>
                      setSetting(
                        "rules",
                        profile.settings!.rules.filter((_, n) => n !== i)
                      )
                    }
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))}
            </fieldset>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => setProfile(null)}
              >
                Vazgeç
              </Button>
              <Button disabled={busy} type="submit">
                {busy ? "Kaydediliyor..." : "Profili Kaydet"}
              </Button>
            </div>
          </form>
        )}
      </Modal>
      <Modal
        open={wizard}
        onClose={() => !busy && setWizard(false)}
        title="Excel / CSV Yükleme"
        className="max-w-[min(96vw,1440px)]"
      >
        <div className="space-y-4">
          <ol className="flex flex-wrap gap-2 text-sm">
            {["Profil ve Dosya", "Kolon Eşleştirmesi", "Önizleme ve Onay"].map(
              (s, i) => (
                <li
                  key={s}
                  className={`rounded-md px-3 py-2 ${step === i ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}
                >
                  {i + 1}. {s}
                </li>
              )
            )}
          </ol>
          {step === 0 && (
            <div className="mx-auto max-w-2xl space-y-4">
              <Field label="Import Profili">
                <select
                  className={selectClass}
                  value={profileId}
                  onChange={e => setProfileId(e.target.value)}
                >
                  <option value="">Profil seçin</option>
                  {data.profiles.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </Field>
              {!data.profiles.length && (
                <p className="text-sm text-muted-foreground">
                  Önce bir import profili oluşturun.{" "}
                  <button
                    className="text-primary underline"
                    onClick={() => {
                      setWizard(false);
                      setProfile({
                        name: "",
                        supplierId: null,
                        channelId: "",
                        settings: structuredClone(defaults),
                      });
                    }}
                  >
                    Yeni profil oluştur
                  </button>
                </p>
              )}
              {chosenProfile && (
                <p className="rounded-md bg-muted p-3 text-sm">
                  {
                    data.channels.find(c => c.id === chosenProfile.channelId)
                      ?.name
                  }{" "}
                  ·{" "}
                  {chosenProfile.settings.fullSnapshot
                    ? "Tam liste"
                    : "Kısmi liste"}{" "}
                  ·{" "}
                  {chosenProfile.settings.vatIncluded
                    ? "KDV dahil"
                    : "KDV hariç"}{" "}
                  alış maliyeti · {chosenProfile.settings.salesQuota} satış
                  kotası
                </p>
              )}
              <Field label="Dosya (.xlsx, .csv)">
                <Input
                  type="file"
                  accept=".xlsx,.csv"
                  onChange={e => setFile(e.target.files?.[0] || null)}
                />
              </Field>
              <Field label="Tedarikçi Dosya Tarihi">
                <Input
                  type="datetime-local"
                  required
                  value={fileDate}
                  onChange={e => setFileDate(e.target.value)}
                />
              </Field>
              <p className="text-xs text-muted-foreground">
                Dosyanın tedarikçi tarafından hazırlandığı tarih ve saati
                seçin; gelecekte bir tarih kullanılamaz. Saat, bilgisayarınızın
                yerel saat dilimindedir. Ürün kodları ve barkodlar metin olarak okunur. Eski dosyalar
                satılan kotayı yeniden açmaz.
              </p>
              <div className="flex justify-end">
                <Button
                  disabled={busy || !profileId || !file || !fileDate}
                  onClick={() =>
                    run(async () => {
                      const checkedDate = validateExcelFileDate(fileDate);
                      if (!checkedDate.ok) throw new Error(checkedDate.error);
                      const form = new FormData();
                      form.set("file", file!);
                      form.set("fileDate", checkedDate.date.toISOString());
                      const result = await uploadExcelFile(profileId, form);
                      if (!result.ok) throw new Error(result.error);
                      setImportId(result.id);
                      setHeaders(result.headers);
                      setMapping(chosenProfile?.settings.mapping || {});
                      setStep(1);
                    })
                  }
                >
                  {busy ? "Dosya okunuyor..." : "Dosyayı Yükle"}
                </Button>
              </div>
            </div>
          )}
          {step === 1 && (
            <>
              <p className="text-sm text-muted-foreground">
                Her ürün alanı için dosyanızdaki sütunu seçin. Alış maliyeti ve
                stok sunucuda doğrulanır; eşleştirmeler profilde saklanır.
              </p>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {(
                  [
                    [
                      "code",
                      chosenProfile?.settings.matchField === "matchedSku"
                        ? "Tedarikçi Eşleştirme Kodu (matchedSku)"
                        : chosenProfile?.settings.matchField === "barcode"
                          ? "Barkod ile Eşleştirilecek Kod"
                          : "Ürün Kodu (SKU)",
                    ],
                    ["barcode", "Barkod"],
                    ["name", "Ürün Adı"],
                    ["stock", "Stok"],
                    ["cost", "Alış Maliyeti"],
                    ["vat", "KDV (%)"],
                    ["unit", "Stok Birimi"],
                    ["minimum", "Minimum Sipariş"],
                  ] as const
                ).map(([key, label]) => (
                  <Field key={key} label={label}>
                    <select
                      className={selectClass}
                      value={mapping[key] || ""}
                      onChange={e =>
                        setMapping({ ...mapping, [key]: e.target.value })
                      }
                    >
                      <option value="">Eşleştirilmedi</option>
                      {headers.map(h => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </Field>
                ))}
              </div>
              <div className="flex justify-between gap-2">
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => setStep(0)}
                >
                  Geri
                </Button>
                <Button
                  disabled={
                    busy ||
                    !mapping.stock ||
                    (!mapping.code && !mapping.barcode)
                  }
                  onClick={() =>
                    run(async () => {
                      const result = await previewExcelImport(
                        importId,
                        mapping
                      );
                      setPreview(result.rows as unknown as ExcelPreviewRow[]);
                      setPreviewToken(result.token);
                      setSelected([]);
                      setDecisions({});
                      setStep(2);
                    })
                  }
                >
                  {busy ? "Kontrol ediliyor..." : "Önizlemeyi Hazırla"}
                </Button>
              </div>
            </>
          )}
          {step === 2 && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-muted-foreground">
                  {preview.length} satır kontrol edildi. Uygulanacak satırları
                  seçin; eşleşmeyen ürünleri seçebilir veya taslak
                  oluşturabilirsiniz.
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => exportCsv("excel-onizleme.csv", preview)}
                >
                  <Download className="size-4" /> Önizlemeyi İndir
                </Button>
              </div>
              <div className="flex flex-wrap gap-2" aria-label="Önizleme özeti">
                {["new", "update", "stop", "review"].map(action => (
                  <Badge key={action} variant="outline">
                    {states[action]}:{" "}
                    {preview.filter(row => row.action === action).length}
                  </Badge>
                ))}
              </div>
              {chosenProfile?.settings.fullSnapshot && (
                <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                  Tam liste: “Kapat” satırları dosyada bulunmayan veya kurallara
                  uymayan mevcut teklifleri sonlandırır. Seçimlerinizi kontrol
                  edin.
                </p>
              )}
              {missingStops > 0 && (
                <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                  Onay için {missingStops} “Kapat” satırını da seçin. Dosyadan
                  kaybolan veya kuralların dışında kalan yönetilen tekliflerin
                  kapanması zorunludur.
                </p>
              )}
              {invalidSelection && (
                <p className="text-sm text-destructive">
                  Kurallara uymayan yeni satırları seçimden çıkarın.
                </p>
              )}
              <DataGrid<ExcelPreviewRow>
                columns={previewColumns}
                fetcher={q => localRows(preview, q)}
                getRowId={r => r.id}
                reloadKey={previewReload}
                enableSelection
                enableColumnToggle
                onSelectionChange={setSelected}
                onSelectAllMatching={async query =>
                  preview
                    .filter(r =>
                      Object.values(r).some(v =>
                        String(v ?? "")
                          .toLocaleLowerCase("tr")
                          .includes(query.toLocaleLowerCase("tr"))
                      )
                    )
                    .map(r => r.id)
                }
              />
              <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
                <Button
                  disabled={busy}
                  variant="outline"
                  onClick={() => setStep(1)}
                >
                  Kolonlara Dön
                </Button>
                <span className="text-sm">{selected.length} satır seçili</span>
                <Button
                  disabled={
                    busy ||
                    !selected.length ||
                    invalidSelection ||
                    missingStops > 0
                  }
                  onClick={() =>
                    run(async () => {
                      await approveExcelImport(
                        importId,
                        selected.map(id => ({
                          rowId: id,
                          selected: true,
                          ...decisions[id],
                        })),
                        previewToken
                      );
                      await refresh();
                      setWizard(false);
                      toast.success("Seçili satırlar onaylandı");
                    })
                  }
                >
                  {busy ? "Uygulanıyor..." : "Seçili Satırları Onayla"}
                </Button>
              </div>
            </>
          )}
        </div>
      </Modal>
      <Modal
        open={!!matchRow}
        onClose={() => setMatchRow(null)}
        title="Ürün Eşleştir"
        className="max-w-2xl"
      >
        <div className="space-y-3">
          <p className="text-sm">
            {matchRow?.name} · {matchRow?.sku || matchRow?.barcode}
          </p>
          <form
            className="flex gap-2"
            onSubmit={e => {
              e.preventDefault();
              run(async () => setMatches(await findExcelProducts(search)));
            }}
          >
            <Input
              aria-label="Ürün kodu, barkod veya adı"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Ürün kodu, barkod veya adı"
            />
            <Button disabled={busy || search.trim().length < 2}>Ara</Button>
          </form>
          <div className="max-h-72 space-y-2 overflow-auto">
            {matches.map(m => (
              <button
                key={m.id}
                className="block w-full rounded-md border p-3 text-left text-sm hover:bg-muted"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    if (!matchRow) return;
                    const next = {
                      ...decisions,
                      [matchRow.id]: { mscId: m.id },
                    };
                    const overrides = Object.fromEntries(
                      Object.entries(next)
                        .filter(([, d]) => d.mscId)
                        .map(([id, d]) => [id, d.mscId!])
                    );
                    const result = await previewExcelImport(
                      importId,
                      mapping,
                      overrides
                    );
                    setDecisions(next);
                    setPreview(result.rows);
                    setPreviewToken(result.token);
                    setPreviewReload(v => v + 1);
                    setSelected([]);
                    setMatchRow(null);
                  })
                }
              >
                <span className="block font-medium">{m.name}</span>
                <span className="text-xs text-muted-foreground">
                  {m.sku} · {m.barcode}
                </span>
              </button>
            ))}
          </div>
          <Button
            variant="outline"
            className="w-full"
            disabled={
              busy ||
              chosenProfile?.settings.priceMode !== "file" ||
              !matchRow?.included ||
              !matchRow?.cost
            }
            onClick={() =>
              run(async () => {
                if (!matchRow) return;
                const draft = await createExcelDraft(importId, matchRow.id);
                const next = {
                  ...decisions,
                  [matchRow.id]: { mscId: draft.id },
                };
                const overrides = Object.fromEntries(
                  Object.entries(next)
                    .filter(([, d]) => d.mscId)
                    .map(([id, d]) => [id, d.mscId!])
                );
                const result = await previewExcelImport(
                  importId,
                  mapping,
                  overrides
                );
                setDecisions(next);
                setPreview(result.rows);
                setPreviewToken(result.token);
                setPreviewReload(v => v + 1);
                setSelected([]);
                setMatchRow(null);
                toast.success(
                  "Taslak ürün oluşturuldu. Güncel önizlemeyi kontrol edip satırları seçin."
                );
              })
            }
          >
            Eşleşme Yok — Yeni Taslak Ürün Oluştur
          </Button>
          <p className="text-xs text-muted-foreground">
            Bu işlem ürün havuzunda yeni bir taslak oluşturur. Teklif, güncel
            önizlemede satırı seçip onayladığınızda uygulanır. Taslak ürün
            doğrudan yayınlanmaz.
          </p>
        </div>
      </Modal>
      <Modal
        open={pricingIds.length > 0}
        onClose={() => !busy && setPricingIds([])}
        title={`${pricingIds.length} Teklifin Fiyat ve Ödeme Ayarları`}
      >
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Bu ayarlar yalnız seçili Excel tekliflerine uygulanır.
          </p>
          <div className="rounded-md border p-3 space-y-2">
            {pricingIds.length > 1 && pricing.checkoutGuard === undefined ? (
              <Button variant="outline" size="sm" onClick={() => {
                setPricingPreview(null);
                setPricing({ ...pricing, checkoutGuard: true });
              }}>Seçili ürünlerin ödeme kontrolünü değiştir</Button>
            ) : (
              <label className="flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={pricing.checkoutGuard !== false}
                  onChange={e => {
                    setPricingPreview(null);
                    setPricing({ ...pricing, checkoutGuard: e.target.checked });
                  }} />
                Excel koşulları sağlanmazsa ödemeyi engelle
              </label>
            )}
            <p className="text-xs text-muted-foreground">
              {pricingIds.length > 1 && pricing.checkoutGuard === undefined
                ? "Her ürünün mevcut ödeme tercihi korunur. "
                : ""}
              Açıksa teklif süresi, minimum adet ve sepet fiyatı değişiklikleri
              ödeme sırasında kontrol edilir. Kapalıysa Excel'e özel ödeme
              engelleri uygulanmaz; normal WooCommerce stok kontrolleri, stok
              kotası ve güvenlik payı devam eder. Tercihiniz yeni Excel
              yüklemelerinde korunur ve sonraki site senkronunda uygulanır.
            </p>
          </div>
          <Field label="Kâr Türü">
            <select
              className={selectClass}
              value={pricing.marginType || "percent"}
              onChange={e => {
                setPricingPreview(null);
                setPricing({
                  ...pricing,
                  marginType: e.target.value as "percent" | "fixed",
                });
              }}
            >
              <option value="percent">Yüzde</option>
              <option value="fixed">Sabit tutar</option>
            </select>
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            {(
              [
                ["costOverride", "Elle Alış Maliyeti (KDV hariç, kaynak para)"],
                ["marginValue", "Kâr Marjı"],
                ["extraProfit", "Ekstra Kâr (TRY)"],
                ["extraShipping", "Ekstra Kargo (TRY)"],
                ["fxRate", "Döviz Kuru"],
                ["discount1", "İskonto 1 (%)"],
                ["discount2", "İskonto 2 (%)"],
                ["discount3", "İskonto 3 (%)"],
              ] as const
            ).map(([key, label]) => (
              <Field label={label} key={key}>
                <Input
                  type="number"
                  step="any"
                  min="0"
                  value={pricing[key] ?? ""}
                  onChange={e => {
                    setPricingPreview(null);
                    setPricing({
                      ...pricing,
                      [key]:
                        e.target.value === ""
                          ? key === "costOverride"
                            ? null
                            : undefined
                          : Number(e.target.value),
                    });
                  }}
                />
              </Field>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            Elle alış maliyeti girildiğinde yeni dosyalar bu maliyeti
            değiştirmez. Alanı temizleyip önizlemeyi onaylayarak yeniden dosya
            maliyetini kullanabilirsiniz.
          </p>
          {pricingPreview && (
            <div className="max-h-64 overflow-auto rounded-md border p-3 space-y-2">
              <p className="text-sm font-medium">Sunucu fiyat önizlemesi</p>
              {pricingPreview.map(row => (
                <div
                  key={row.id}
                  className="flex justify-between gap-3 text-sm"
                >
                  <span className="truncate">{row.name}</span>
                  <span className="shrink-0">
                    {number(row.oldPrice)} → {number(row.salePrice)} TRY
                  </span>
                </div>
              ))}
            </div>
          )}
          <div className="flex justify-end">
            <Button
              disabled={busy}
              onClick={() =>
                run(async () => {
                  if (!pricingPreview) {
                    setPricingPreview(
                      await previewExcelOfferPricing(
                        pricingIds,
                        Object.fromEntries(
                          Object.entries(pricing).filter(
                            ([, value]) => value !== undefined
                          )
                        )
                      )
                    );
                    return;
                  }
                  await updateExcelOfferPricing(
                    pricingIds,
                    Object.fromEntries(
                      Object.entries(pricing).filter(
                        ([, value]) => value !== undefined
                      )
                    ),
                    pricingPreview.map(({ id, updatedAt }) => ({
                      id,
                      updatedAt,
                    }))
                  );
                  await refresh();
                  setPricingIds([]);
                  setPricingPreview(null);
                  toast.success("Fiyat ve ödeme ayarları güncellendi");
                })
              }
            >
              {pricingPreview ? "Önizlemeyi Onayla" : "Fiyatları Önizle"}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
function AddUnit({ onAdd }: { onAdd: (unit: string) => void }) {
  const [value, setValue] = useState("");
  return (
    <div className="flex gap-2">
      <Input
        className="max-w-xs"
        aria-label="Yeni stok birimi"
        value={value}
        onChange={e => setValue(e.target.value)}
        placeholder="Ör. koli"
      />
      <Button
        type="button"
        variant="outline"
        disabled={!value.trim()}
        onClick={() => {
          onAdd(value.trim().toLocaleLowerCase("tr"));
          setValue("");
        }}
      >
        Birim Ekle
      </Button>
    </div>
  );
}
