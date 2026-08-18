"use client";
import React, { useState } from "react";
import type { MscRow, MscFilters, MscFacets, PoolProductRow, PoolFacets, FeedProductTabCounts } from "@velocity/db";
import { cn } from "@/lib/utils";
import { ShoppingCart, PackageCheck, PackagePlus, PackageSearch, Info } from "lucide-react";
import { ProductBrowser } from "./ProductBrowser";
import { PublishPanel } from "./PublishPanel";
import { ProductDetailPopup } from "./ProductDetailPopup";
import { PoolProductsGrid } from "../feeds/products/PoolProductsGrid";

type PubTarget = { id: string; name: string; type: string };
type TabKey = "pending" | "sold" | "manual" | "pool";

const TABS: { key: TabKey; label: string; icon: React.ElementType; filter?: MscFilters }[] = [
  { key: "pending", label: "İşlem Bekleyenler", icon: PackageCheck, filter: { sold: "no" } },
  { key: "sold", label: "Yayında", icon: ShoppingCart, filter: { sold: "yes" } },
  { key: "manual", label: "Manuel", icon: PackagePlus, filter: { source: "manual" } },
  { key: "pool", label: "Bekleme Havuzu", icon: PackageSearch },
];

export function PublishConsole({ targets, facets, poolData }: {
  targets: PubTarget[];
  facets: MscFacets;
  poolData: { initialData: { rows: PoolProductRow[]; total: number }; facets: PoolFacets; counts: FeedProductTabCounts };
}) {
  const [tab, setTab] = useState<TabKey>("pending");
  const [selIds, setSelIds] = useState<string[]>([]);
  const [curFilter, setCurFilter] = useState<MscFilters>({});
  const [inspect, setInspect] = useState<MscRow | null>(null);
  const [browserKey, setBrowserKey] = useState(0);

  const switchTab = (k: TabKey) => { if (k === tab) return; setTab(k); setSelIds([]); setCurFilter({}); };
  const afterPublish = () => { setSelIds([]); setBrowserKey((x) => x + 1); };

  const active = TABS.find((t) => t.key === tab)!;

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_minmax(360px,410px)]">
      {/* SOL — ürün tarayıcı */}
      <div className="min-w-0">
        <div className="mb-3 flex flex-wrap gap-1.5">
          {TABS.map((t) => (
            <button key={t.key} type="button" onClick={() => switchTab(t.key)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm transition",
                tab === t.key ? "border-primary bg-primary text-primary-foreground" : "hover:bg-accent",
              )}>
              <t.icon className="size-4" /> {t.label}
            </button>
          ))}
        </div>

        {tab === "pool" ? (
          <div>
            <div className="mb-2 flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
              <Info className="mt-0.5 size-4 shrink-0" />
              <span>Bekleme Havuzu ürünleri henüz işlenmemiş ham feed ürünleridir. Yayınlamak için önce <strong>&quot;İşleme Al&quot;</strong> ile bir ürün kartına çevirin — sonra <strong>İşlem Bekleyenler</strong> / <strong>Manuel</strong> sekmesinden seçip yayınlayın.</span>
            </div>
            <PoolProductsGrid initialData={poolData.initialData} facets={poolData.facets} counts={poolData.counts} />
          </div>
        ) : (
          <ProductBrowser key={`${tab}-${browserKey}`} baseFilter={active.filter!} facets={facets} onSelectionChange={setSelIds} onInspect={setInspect} onFilterChange={setCurFilter} />
        )}
      </div>

      {/* SAĞ — yayın hedefi & ayarlar */}
      <div className="lg:sticky lg:top-4 lg:h-[calc(100vh-7rem)]">
        <div className="h-full overflow-hidden rounded-lg border bg-card">
          <PublishPanel selIds={selIds} targets={targets} onPublished={afterPublish} bulkFilter={curFilter} bulkEnabled={tab === "pending"} />
        </div>
      </div>

      <ProductDetailPopup row={inspect} onClose={() => setInspect(null)} />
    </div>
  );
}
