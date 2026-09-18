"use client";
import { useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import type {
  SeoPagination,
  SeoProductSnapshot,
  SeoSelection,
} from "@velocity/db";
import { DataGrid, type DataGridQuery } from "@/components/Common/DataGrid";
import { Badge } from "@/components/ui/badge";
import { ImageLightbox } from "@/components/ui/ImageLightbox";
import { seoCandidates } from "./actions";
import {
  isSeoProductSelected,
  setSeoProductsSelected,
} from "./productSelection";

function SelectionCheckbox({
  checked,
  mixed = false,
  label,
  disabled,
  onChange,
}: {
  checked: boolean;
  mixed?: boolean;
  label: string;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <input
      type="checkbox"
      aria-label={label}
      aria-checked={mixed ? "mixed" : checked}
      ref={node => {
        if (node) node.indeterminate = mixed;
      }}
      checked={checked}
      disabled={disabled}
      onChange={event => onChange(event.target.checked)}
      className="size-4 cursor-pointer rounded border-input accent-primary"
    />
  );
}

export function ProductSelectionGrid({
  selection,
  onChange,
  onGalleryChange,
}: {
  selection: SeoSelection;
  onChange: (selection: SeoSelection) => void;
  onGalleryChange?: (open: boolean) => void;
}) {
  const [gallery, setGallery] = useState<{
    images: string[];
    title: string;
  } | null>(null);
  const selected = (id: string) => isSeoProductSelected(selection, id);
  const select = (ids: string[], checked: boolean) =>
    onChange(setSeoProductsSelected(selection, ids, checked));
  const columns: ColumnDef<SeoProductSnapshot, unknown>[] = [
    {
      id: "__select",
      enableSorting: false,
      enableResizing: false,
      enableHiding: false,
      size: 40,
      header: ({ table }) => {
        const ids = table.getRowModel().rows.map(row => row.original.id);
        const count = ids.filter(selected).length;
        return (
          <SelectionCheckbox
            label="Bu sayfadaki ürünlerin tümünü seç"
            checked={ids.length > 0 && count === ids.length}
            mixed={count > 0 && count < ids.length}
            disabled={!ids.length}
            onChange={checked => select(ids, checked)}
          />
        );
      },
      cell: ({ row }) => (
        <SelectionCheckbox
          label={`${row.original.name} seç`}
          checked={selected(row.original.id)}
          onChange={checked => select([row.original.id], checked)}
        />
      ),
    },
    {
      id: "image",
      header: "Görsel",
      enableSorting: false,
      cell: ({ row }) => {
        const images = Array.isArray(row.original.images)
          ? row.original.images.filter(
              (value): value is string => typeof value === "string" && !!value
            )
          : [];
        if (!images.length) return <div className="size-10 rounded bg-muted" />;
        return (
          <button
            type="button"
            className="group relative block"
            aria-label={`${row.original.name} görsellerini büyüt`}
            onClick={() => {
              setGallery({ images, title: row.original.name });
              onGalleryChange?.(true);
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={images[0]}
              alt=""
              className="size-10 rounded object-cover transition group-hover:opacity-80"
            />
            {images.length > 1 && (
              <span className="absolute -right-1 -top-1 rounded-full bg-primary px-1 text-[10px] font-semibold leading-4 text-primary-foreground">
                {images.length}
              </span>
            )}
          </button>
        );
      },
    },
    {
      accessorKey: "name",
      header: "Ürün Adı",
      cell: ({ row }) => (
        <div>
          <span
            title={row.original.name}
            className="block max-w-[260px] truncate font-medium"
          >
            {row.original.name || "—"}
          </span>
          {selection.includeIds.includes(row.original.id) && (
            <span className="text-xs text-muted-foreground">Tekil seçim</span>
          )}
        </div>
      ),
    },
    {
      accessorKey: "sku",
      header: "Stok Kodu",
      cell: ({ row }) => (
        <span className="font-mono text-xs">{row.original.sku || "—"}</span>
      ),
    },
    {
      accessorKey: "brand",
      header: "Marka",
      enableSorting: false,
      cell: ({ row }) => row.original.brand || "—",
    },
    {
      accessorKey: "category",
      header: "Kategori",
      enableSorting: false,
      cell: ({ row }) => (
        <span
          title={row.original.category || ""}
          className="block max-w-[200px] truncate"
        >
          {row.original.category || "—"}
        </span>
      ),
    },
    {
      accessorKey: "stock",
      header: "Stok",
      enableSorting: false,
      cell: ({ row }) => (
        <span className="tabular-nums">
          {typeof row.original.stock === "number" ||
          typeof row.original.stock === "string"
            ? row.original.stock
            : "—"}
        </span>
      ),
    },
    {
      id: "published",
      header: "Durum",
      enableSorting: false,
      cell: ({ row }) =>
        row.original.published === true ? (
          <Badge variant="success">Yayında</Badge>
        ) : (
          <Badge variant="secondary">Taslak</Badge>
        ),
    },
    {
      id: "channels",
      header: "Mevcut Yayınlar",
      enableSorting: false,
      cell: ({ row }) => (
        <div className="flex max-w-[280px] flex-wrap gap-1">
          {row.original.targets.length ? (
            row.original.targets.map(target => (
              <Badge key={target.publicationId} variant="outline">
                {target.channelName}
              </Badge>
            ))
          ) : (
            <span className="text-xs text-muted-foreground">
              Yalnız kartta hazırlanır
            </span>
          )}
        </div>
      ),
    },
    {
      accessorKey: "updatedAt",
      header: "Son Güncelleme",
      cell: ({ row }) => (
        <span className="whitespace-nowrap text-muted-foreground">
          {row.original.updatedAt
            ? new Date(row.original.updatedAt).toLocaleDateString("tr-TR")
            : "—"}
        </span>
      ),
    },
  ];
  async function fetcher(query: DataGridQuery) {
    const order = query.sorting[0];
    const sort: SeoPagination["sort"] =
      order && ["name", "sku", "updatedAt"].includes(order.id)
        ? (order.id as SeoPagination["sort"])
        : "name";
    return seoCandidates(selection.filter, {
      page: query.pageIndex + 1,
      pageSize: query.pageSize,
      search: query.globalFilter,
      sort,
      direction: order?.desc ? "desc" : "asc",
    });
  }
  return (
    <>
      <p className="text-xs text-muted-foreground">
        Başlıktaki kutu yalnız bu sayfadaki ürünleri seçer.
      </p>
      <DataGrid<SeoProductSnapshot>
        key={JSON.stringify(selection.filter)}
        columns={columns}
        fetcher={fetcher}
        getRowId={row => row.id}
        enableColumnToggle
        hideSearch
        defaultColumnVisibility={{ stock: false, updatedAt: false }}
        defaultSort={[{ id: "name", desc: false }]}
        searchPlaceholder="Sonuçlarda ürün adı / SKU ara"
      />
      {gallery && (
        <ImageLightbox
          images={gallery.images}
          title={gallery.title}
          onClose={() => {
            setGallery(null);
            onGalleryChange?.(false);
          }}
        />
      )}
    </>
  );
}
