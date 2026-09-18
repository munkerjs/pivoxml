"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X, SlidersHorizontal, Search } from "lucide-react";
import type { SeoFilter, SeoSelection, SeoTemplate } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { FilterBuilder, type SeoFilterOptions } from "./FilterBuilder";
import { ProductSelectionGrid } from "./ProductSelectionGrid";
import {
  seoImportIdentifiers,
  seoSaveTemplate,
  seoSelectionCount,
} from "./actions";
import { setSeoProductsSelected } from "./productSelection";
import {
  buildQuickFilters,
  emptyQuickFilters,
  readQuickFilters,
} from "./productPickerFilters";

const input =
  "min-w-0 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm";
const number = (value: number) => value.toLocaleString("tr-TR");

export function ProductPickerDialog({
  selection,
  templates,
  options,
  onApply,
  onClose,
  onTemplatesChanged,
}: {
  selection: SeoSelection;
  templates: SeoTemplate[];
  options: SeoFilterOptions;
  onApply: (selection: SeoSelection) => void;
  onClose: () => void;
  onTemplatesChanged?: () => Promise<void>;
}) {
  const [draft, setDraft] = useState<SeoSelection>(() =>
    structuredClone(selection)
  );
  const [filter, setFilter] = useState<SeoFilter>(() =>
    structuredClone(selection.filter)
  );
  const [advanced, setAdvanced] = useState(
    () => !readQuickFilters(selection.filter)
  );
  const [counts, setCounts] = useState<Awaited<
    ReturnType<typeof seoSelectionCount>
  > | null>(null);
  const [countKey, setCountKey] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [templateName, setTemplateName] = useState("");
  const [saved, setSaved] = useState(templates);
  const [identifiers, setIdentifiers] = useState("");
  const [identifierField, setIdentifierField] = useState<"sku" | "barcode">(
    "sku"
  );
  const panel = useRef<HTMLDivElement>(null);
  const galleryOpen = useRef(false);
  const close = useRef(onClose);
  close.current = onClose;
  const title = useId();
  const description = useId();
  const selectionKey = JSON.stringify(draft);
  const quick = readQuickFilters(filter);
  const unapplied = JSON.stringify(filter) !== JSON.stringify(draft.filter);
  const countReady = countKey === selectionKey;

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panel.current?.focus();
    const keyboard = (event: KeyboardEvent) => {
      // Üstte açılan görsel / menü kendi klavye davranışını yönetir.
      if (
        galleryOpen.current ||
        event.defaultPrevented ||
        !panel.current?.contains(event.target as Node)
      )
        return;
      if (event.key === "Escape") {
        event.preventDefault();
        close.current();
      }
      if (event.key === "Tab") {
        const items = Array.from(
          panel.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex="0"]'
          )
        ).filter(node => node.getClientRects().length);
        const first = items[0];
        const last = items[items.length - 1];
        if (
          event.shiftKey &&
          (document.activeElement === first ||
            document.activeElement === panel.current)
        ) {
          event.preventDefault();
          last?.focus();
        } else if (
          !event.shiftKey &&
          (document.activeElement === last ||
            document.activeElement === panel.current)
        ) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", keyboard);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", keyboard);
      previous?.focus();
    };
  }, []);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      void seoSelectionCount(draft)
        .then(result => {
          if (active) {
            setCounts(result);
            setCountKey(selectionKey);
            setError("");
          }
        })
        .catch(cause => {
          if (active)
            setError(
              cause instanceof Error ? cause.message : "Ürün sayısı alınamadı."
            );
        });
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [draft, selectionKey]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "İşlem tamamlanamadı.");
    } finally {
      setBusy(false);
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-[45] flex items-center justify-center bg-black/45 p-2 backdrop-blur-sm sm:p-4">
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title}
        aria-describedby={description}
        tabIndex={-1}
        className="flex max-h-[90dvh] w-[calc(100vw-1rem)] min-w-0 max-w-[1440px] flex-col overflow-hidden rounded-2xl border bg-background shadow-2xl outline-none sm:w-[calc(100vw-2rem)]"
      >
        <header className="flex shrink-0 items-start justify-between gap-3 border-b px-4 py-4 sm:px-6">
          <div>
            <h2 id={title} className="text-lg font-semibold">
              Ürün seçimi
            </h2>
            <p id={description} className="mt-1 text-sm text-muted-foreground">
              Ürünleri filtreleyin ve çalışma kapsamını belirleyin.
            </p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Ürün seçimini kapat"
            onClick={onClose}
          >
            <X className="size-5" />
          </Button>
        </header>
        <div className="min-h-0 min-w-0 space-y-5 overflow-y-auto overflow-x-hidden p-4 sm:p-6">
          <section
            className="min-w-0 space-y-3 rounded-xl border bg-muted/20 p-4"
            aria-label="Ürün filtreleri"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-semibold">
                <Search className="size-4" />
                Ürünleri bulun
              </h3>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setAdvanced(!advanced)}
              >
                <SlidersHorizontal className="mr-2 size-4" />
                {advanced ? "Koşulları gizle" : "Gelişmiş filtreler"}
              </Button>
            </div>
            {quick ? (
              <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {(
                  [
                    ["name", "Ürün adı", "Ürün adında ara"],
                    ["brand", "Marka", "Marka adında ara"],
                    ["category", "Kategori", "Kategori adında ara"],
                  ] as const
                ).map(([field, label, placeholder]) => (
                  <label
                    key={field}
                    className="space-y-1.5 text-xs font-medium"
                  >
                    <span>{label}</span>
                    <input
                      className={input}
                      placeholder={placeholder}
                      value={quick[field]}
                      onChange={event =>
                        setFilter(
                          buildQuickFilters({
                            ...quick,
                            [field]: event.target.value,
                          })
                        )
                      }
                    />
                  </label>
                ))}
                <label className="space-y-1.5 text-xs font-medium">
                  <span>Yayın durumu</span>
                  <select
                    className={input}
                    value={quick.publication}
                    onChange={event =>
                      setFilter(
                        buildQuickFilters({
                          ...quick,
                          publication: event.target
                            .value as typeof quick.publication,
                        })
                      )
                    }
                  >
                    <option value="">Tüm ürünler</option>
                    <option value="published">Yayında</option>
                    <option value="not_published">Yayında değil</option>
                    <option value="draft">Taslak yayın kaydı</option>
                    <option value="initial_pending">İlk yayın bekliyor</option>
                    <option value="sync_pending">Senkron bekliyor</option>
                    <option value="removed">Yayından kaldırılmış</option>
                    <option value="failed">Senkron hatalı</option>
                  </select>
                </label>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                Bu filtre özel koşullar içeriyor. Koşulları gelişmiş
                filtrelerden düzenleyebilirsiniz.
              </p>
            )}
            {advanced && (
              <div className="min-w-0">
                <FilterBuilder
                  options={options}
                  value={filter}
                  onChange={setFilter}
                />
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                onClick={() => setDraft(current => ({ ...current, filter }))}
              >
                Filtreyi uygula
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  const empty = buildQuickFilters(emptyQuickFilters);
                  setFilter(empty);
                  setDraft(current => ({ ...current, filter: empty }));
                }}
              >
                Filtreyi temizle
              </Button>
              {unapplied && (
                <span className="text-xs text-muted-foreground">
                  Filtre değişiklikleri henüz uygulanmadı.
                </span>
              )}
            </div>
            <details className="border-t pt-3">
              <summary className="cursor-pointer text-sm text-muted-foreground">
                Kayıtlı filtreler
              </summary>
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                <label className="space-y-1.5 text-xs">
                  <span>Kayıtlı filtreyi yükle</span>
                  <select
                    className={input}
                    value=""
                    onChange={event => {
                      const item = saved.find(
                        item => item.id === event.target.value
                      );
                      if (item && typeof item.value !== "string") {
                        setFilter(item.value);
                        setAdvanced(!readQuickFilters(item.value));
                      }
                    }}
                  >
                    <option value="">Filtre seçin</option>
                    {saved
                      .filter(item => item.kind === "filter")
                      .map(item => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                  </select>
                </label>
                <div className="space-y-1.5">
                  <label className="text-xs" htmlFor={`${title}-save`}>
                    Bu filtreyi kaydet
                  </label>
                  <div className="flex min-w-0 gap-2">
                    <input
                      id={`${title}-save`}
                      className={input}
                      placeholder="Filtre adı"
                      value={templateName}
                      onChange={event => setTemplateName(event.target.value)}
                    />
                    <Button
                      variant="outline"
                      disabled={busy || !templateName.trim()}
                      onClick={() =>
                        void run(async () => {
                          const item = await seoSaveTemplate({
                            name: templateName.trim(),
                            kind: "filter",
                            value: filter,
                          });
                          setSaved(current => [
                            item,
                            ...current.filter(
                              existing => existing.id !== item.id
                            ),
                          ]);
                          setTemplateName("");
                          setNotice("Filtre kaydedildi.");
                          await onTemplatesChanged?.();
                        })
                      }
                    >
                      Kaydet
                    </Button>
                  </div>
                </div>
              </div>
            </details>
          </section>
          <section
            className="min-w-0 space-y-3"
            aria-label="Ürün listesi ve seçim"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    name={`${title}-mode`}
                    checked={draft.mode === "explicit"}
                    onChange={() =>
                      setDraft(current => ({ ...current, mode: "explicit" }))
                    }
                  />
                  Yalnız işaretlediğim ürünler
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    name={`${title}-mode`}
                    checked={draft.mode === "all_matching"}
                    onChange={() =>
                      setDraft(current => ({
                        ...current,
                        mode: "all_matching",
                      }))
                    }
                  />
                  Filtreye uyan tüm ürünler (tüm sayfalar)
                </label>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                  setDraft(current => ({
                    ...current,
                    mode: "explicit",
                    includeIds: [],
                    excludeIds: [],
                  }))
                }
              >
                Seçimi temizle
              </Button>
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-1 rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
              <span>
                Filtreye uyan:{" "}
                {countReady && counts ? number(counts.filteredCount) : "…"}
              </span>
              <span>Tekil eklenen: {number(draft.includeIds.length)}</span>
              <span>Hariç tutulan: {number(draft.excludeIds.length)}</span>
            </div>
            <div className="min-w-0 max-w-full overflow-x-auto">
              <ProductSelectionGrid
                selection={draft}
                onChange={setDraft}
                onGalleryChange={open => {
                  galleryOpen.current = open;
                }}
              />
            </div>
          </section>
          <details className="rounded-xl border p-4">
            <summary className="cursor-pointer text-sm font-medium">
              SKU veya barkod listesiyle ürün ekle
            </summary>
            <div className="mt-3 max-w-2xl space-y-3">
              <p className="text-xs text-muted-foreground">
                Filtre dışında kalan ürünleri de ekleyebilirsiniz. Her satıra
                bir değer yazın; baştaki sıfırlar korunur.
              </p>
              <select
                className={input}
                aria-label="İçe aktarma alanı"
                value={identifierField}
                onChange={event =>
                  setIdentifierField(event.target.value as "sku" | "barcode")
                }
              >
                <option value="sku">SKU / stok kodu</option>
                <option value="barcode">Barkod</option>
              </select>
              <textarea
                className={input}
                rows={4}
                aria-label="SKU veya barkod listesi"
                placeholder="Her satıra bir değer (en fazla 1.000)"
                value={identifiers}
                onChange={event => setIdentifiers(event.target.value)}
              />
              <Button
                variant="outline"
                disabled={busy || !identifiers.trim()}
                onClick={() =>
                  void run(async () => {
                    const result = await seoImportIdentifiers(
                      identifiers
                        .split(/\r?\n/)
                        .map(value => value.trim())
                        .filter(Boolean),
                      identifierField
                    );
                    setDraft(current =>
                      setSeoProductsSelected(
                        current,
                        result.matched.map(item => item.product.id),
                        true
                      )
                    );
                    setNotice(
                      `${result.matched.length} eşleşme eklendi. Bulunamayan: ${result.missing.join(", ") || "Yok"}. Belirsiz (eklenmedi): ${result.ambiguous.map(item => item.value).join(", ") || "Yok"}.`
                    );
                  })
                }
              >
                Eşleştir ve seçime ekle
              </Button>
            </div>
          </details>
          {notice && (
            <p
              role="status"
              className="break-words text-sm text-muted-foreground"
            >
              {notice}
            </p>
          )}
          {error && (
            <p role="alert" className="break-words text-sm text-destructive">
              {error}
            </p>
          )}
        </div>
        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t bg-background px-4 py-4 sm:px-6">
          <div>
            <p className="text-sm font-semibold">
              {countReady && counts
                ? `${number(counts.total)} ürün seçildi`
                : "Seçim hesaplanıyor…"}
            </p>
            <p className="text-xs text-muted-foreground">
              En fazla 10.000 ürün · Değişiklikler uyguladığınızda kaydedilir.
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose}>
              Vazgeç
            </Button>
            <Button
              disabled={
                busy ||
                !countReady ||
                !counts ||
                counts.total > 10000 ||
                unapplied
              }
              onClick={() => {
                onApply(draft);
                onClose();
              }}
            >
              Seçimi uygula
            </Button>
          </div>
        </footer>
      </div>
    </div>,
    document.body
  );
}
