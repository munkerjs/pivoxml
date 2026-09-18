"use client";
import type { SeoFilter, SeoFilterField, SeoOperator } from "@velocity/db";
import { Button } from "@/components/ui/button";
const fields: [SeoFilterField, string][] = [
  ["name", "Ürün adı"],
  ["sku", "SKU"],
  ["barcode", "Barkod"],
  ["modelNo", "Model / MPN"],
  ["id", "Ürün kimliği"],
  ["brand", "Marka"],
  ["category", "Kategori"],
  ["feedId", "XML kaynağı"],
  ["supplierId", "Tedarikçi"],
  ["source", "Kaynak (xml/manual/orphan)"],
  ["stock", "Stok"],
  ["listPrice", "MSC liste fiyatı"],
  ["currency", "Para birimi"],
  ["shortDescription", "Kısa açıklama"],
  ["longDescription", "Uzun açıklama"],
  ["metaTitle", "Meta başlık"],
  ["metaDescription", "Meta açıklaması"],
  ["metaKeywords", "Anahtar kelimeler"],
  ["images", "Görseller"],
  ["analysis", "AI analizi"],
  ["seoStatus", "SEO durumu"],
  ["seoPlanId", "SEO plan kimliği"],
  ["seoUpdatedAt", "Son SEO tarihi"],
  ["active", "Aktif kart"],
  ["createdAt", "Oluşturma tarihi"],
  ["updatedAt", "Güncelleme tarihi"],
  ["lockedFields", "Kilitli alanlar"],
];
const operators: [SeoOperator, string][] = [
  ["contains", "içerir"],
  ["not_contains", "içermez"],
  ["eq", "eşittir"],
  ["neq", "eşit değildir"],
  ["starts_with", "ile başlar"],
  ["ends_with", "ile biter"],
  ["in", "listededir"],
  ["not_in", "listede değildir"],
  ["empty", "boş"],
  ["not_empty", "dolu"],
  ["gt", "büyük / sonra"],
  ["gte", "büyük veya eşit"],
  ["lt", "küçük / önce"],
  ["lte", "küçük veya eşit"],
  ["between", "aralık"],
  ["descendant", "kategori alt yolu"],
];
const input =
  "min-w-0 max-w-full rounded-md border bg-background px-2 py-2 text-sm";
const condition: SeoFilter = {
  kind: "condition",
  field: "name",
  op: "contains",
  value: "",
};
export interface SeoFilterOptions {
  channels: { id: string; name: string }[];
  feeds: { id: string; name: string }[];
  suppliers: { id: string; name: string }[];
}
export function FilterBuilder({
  value,
  onChange,
  depth = 0,
  options,
}: {
  value: SeoFilter;
  onChange: (v: SeoFilter) => void;
  depth?: number;
  options: SeoFilterOptions;
}) {
  if (value.kind === "group")
    return (
      <div className="min-w-0 space-y-3 rounded-lg border border-dashed bg-background/60 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Koşul bağlacı"
            className={input}
            value={value.op}
            onChange={e =>
              onChange({ ...value, op: e.target.value as "and" | "or" })
            }
          >
            <option value="and">VE — tüm koşullar</option>
            <option value="or">VEYA — herhangi biri</option>
          </select>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              onChange({
                ...value,
                children: [...value.children, { ...condition }],
              })
            }
          >
            Koşul ekle
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={depth >= 4}
            onClick={() =>
              onChange({
                ...value,
                children: [
                  ...value.children,
                  { kind: "group", op: "or", children: [{ ...condition }] },
                ],
              })
            }
          >
            Grup ekle
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              onChange({
                ...value,
                children: [
                  ...value.children,
                  {
                    kind: "publication",
                    channelIds: [],
                    match: "any",
                    status: "published",
                  },
                ],
              })
            }
          >
            Yayın koşulu
          </Button>
        </div>
        {value.children.map((child, i) => (
          <div key={i} className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <FilterBuilder
                options={options}
                value={child}
                depth={depth + 1}
                onChange={v =>
                  onChange({
                    ...value,
                    children: value.children.map((c, j) => (j === i ? v : c)),
                  })
                }
              />
            </div>
            <Button
              variant="ghost"
              size="sm"
              aria-label="Koşulu sil"
              onClick={() =>
                onChange({
                  ...value,
                  children: value.children.filter((_, j) => j !== i),
                })
              }
            >
              Sil
            </Button>
          </div>
        ))}
      </div>
    );
  if (value.kind === "publication")
    return (
      <div className="flex flex-wrap gap-2">
        <select
          className={input}
          aria-label="Yayın durumu"
          value={value.status}
          onChange={e =>
            onChange({
              ...value,
              status: e.target.value as typeof value.status,
            })
          }
        >
          {[
            ["published", "Yayında"],
            ["not_published", "Yayında değil"],
            ["draft", "Taslak yayın kaydı"],
            ["removed", "Yayından kaldırılmış"],
            ["sync_pending", "Fiyat/stok veya içerik senkronu bekliyor"],
            ["initial_pending", "İlk yayın kuyruğunda"],
            ["failed", "Son senkron hatalı"],
          ].map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
        <label className="flex min-w-0 max-w-full flex-col gap-1 text-xs">
          Siteler / kanallar (seçim yoksa aktif siteler)
          <select
            multiple
            className={input}
            aria-label="Siteler ve kanallar"
            value={value.channelIds}
            onChange={e =>
              onChange({
                ...value,
                channelIds: Array.from(
                  e.target.selectedOptions,
                  option => option.value
                ),
              })
            }
          >
            {options.channels.map(option => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
          </select>
          <span>Birden fazla seçim için Ctrl / ⌘ kullanın.</span>
        </label>
        <select
          className={input}
          aria-label="Site eşleşmesi"
          value={value.match}
          onChange={e =>
            onChange({ ...value, match: e.target.value as "any" | "all" })
          }
        >
          <option value="any">Herhangi birinde</option>
          <option value="all">Tamamında</option>
        </select>
      </div>
    );
  const namedOptions =
    value.field === "feedId"
      ? options.feeds
      : value.field === "supplierId"
        ? options.suppliers
        : null;
  const multiple = ["in", "not_in"].includes(value.op);
  return (
    <div className="flex flex-wrap gap-2">
      <select
        className={input}
        aria-label="Filtre alanı"
        value={value.field}
        onChange={e =>
          onChange({
            ...value,
            field: e.target.value as SeoFilterField,
            op: "eq",
            value: e.target.value === "active" ? true : "",
          })
        }
      >
        {fields.map(([k, l]) => (
          <option key={k} value={k}>
            {l}
          </option>
        ))}
      </select>
      <select
        className={input}
        aria-label="Filtre operatörü"
        value={value.op}
        onChange={e =>
          onChange({ ...value, op: e.target.value as SeoOperator, value: "" })
        }
      >
        {operators
          .filter(([k]) =>
            namedOptions
              ? ["eq", "neq", "in", "not_in", "empty", "not_empty"].includes(k)
              : [
                    "stock",
                    "listPrice",
                    "createdAt",
                    "updatedAt",
                    "seoUpdatedAt",
                  ].includes(value.field)
                ? [
                    "eq",
                    "neq",
                    "gt",
                    "gte",
                    "lt",
                    "lte",
                    "between",
                    "empty",
                    "not_empty",
                  ].includes(k)
                : k === "descendant"
                  ? value.field === "category"
                  : !["gt", "gte", "lt", "lte", "between"].includes(k)
          )
          .map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
      </select>
      {value.field === "active" &&
        !["empty", "not_empty"].includes(value.op) && (
          <select
            className={input}
            aria-label="Kart etkinliği"
            value={String(value.value)}
            onChange={e =>
              onChange({ ...value, value: e.target.value === "true" })
            }
          >
            <option value="true">Aktif</option>
            <option value="false">Pasif</option>
          </select>
        )}
      {namedOptions && !["empty", "not_empty"].includes(value.op) && (
        <label className="flex min-w-0 max-w-full flex-col gap-1 text-xs">
          {value.field === "feedId" ? "XML kaynağı" : "Tedarikçi"}
          <select
            className={input}
            aria-label={
              value.field === "feedId"
                ? "XML kaynağı seçimi"
                : "Tedarikçi seçimi"
            }
            multiple={multiple}
            value={
              multiple
                ? Array.isArray(value.value)
                  ? value.value.map(String)
                  : []
                : String(value.value ?? "")
            }
            onChange={e =>
              onChange({
                ...value,
                value: multiple
                  ? Array.from(e.target.selectedOptions, option => option.value)
                  : e.target.value,
              })
            }
          >
            {!multiple && <option value="">Seçin</option>}
            {namedOptions.map(option => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
          </select>
          {multiple && <span>Birden fazla seçim için Ctrl / ⌘ kullanın.</span>}
        </label>
      )}
      {value.field !== "active" &&
        !namedOptions &&
        !["empty", "not_empty"].includes(value.op) && (
          <input
            className={input}
            aria-label="Filtre değeri"
            placeholder={
              ["in", "not_in", "between"].includes(value.op)
                ? "Değerleri virgülle ayırın"
                : "Değer"
            }
            value={
              Array.isArray(value.value)
                ? value.value.join(",")
                : String(value.value ?? "")
            }
            onChange={e => {
              const raw = e.target.value;
              const numeric = ["stock", "listPrice"].includes(value.field);
              const parse = (s: string) =>
                numeric && s.trim() !== "" ? Number(s) : s;
              onChange({
                ...value,
                value: ["in", "not_in", "between"].includes(value.op)
                  ? raw.split(",").map(s => parse(s.trim()))
                  : value.field === "active"
                    ? raw === "true"
                    : parse(raw),
              });
            }}
          />
        )}
    </div>
  );
}
