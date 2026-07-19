import { notFound, redirect } from "next/navigation";
import { getFeed, getFeedProduct, getProductHistory, getSupplier, PRODUCT_FIELDS, productFieldLabel } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { ProductView } from "./ProductView";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: {
  params: Promise<{ id: string; productId: string }>;
}): Promise<{ title: string }> {
  try {
    const tid = await currentTenantId();
    if (!tid) return { title: "Ürün" };
    const { productId } = await params;
    const product = await getFeedProduct(tid, productId);
    const name = product?.name?.trim();
    if (!name) return { title: "Ürün" };
    return { title: name.length > 60 ? `${name.slice(0, 60)}…` : name };
  } catch {
    return { title: "Ürün" };
  }
}

export default async function ProductDetailPage({ params, searchParams }: {
  params: Promise<{ id: string; productId: string }>;
  searchParams: Promise<{ from?: string }>;
}) {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const { id, productId } = await params;
  const { from } = await searchParams;
  const back = from === "pool"
    ? { href: "/feeds/products", label: "Ürünler'e Dön" }
    : { href: `/feeds/${id}/products`, label: "Ürün Havuzuna Dön" };
  const [feed, product] = await Promise.all([getFeed(tid, id), getFeedProduct(tid, productId)]);
  if (!feed || !product) notFound();

  const [supplier, history] = await Promise.all([
    product.supplierId ? getSupplier(tid, product.supplierId) : Promise.resolve(undefined),
    getProductHistory(tid, productId),
  ]);

  const rec = product as unknown as Record<string, unknown>;
  const allFields = PRODUCT_FIELDS.filter((f) => f.key !== "images")
    .map((f) => ({ label: productFieldLabel(f.key), value: rec[f.key] }))
    .filter((x) => x.value != null && x.value !== "")
    .map((x) => ({ label: x.label, value: String(x.value) }));

  return (
    <ProductView
      feedId={id}
      product={product}
      meta={{ feedName: feed.name, xmlUrl: feed.xmlUrl, supplierName: supplier?.name ?? null }}
      history={history}
      allFields={allFields}
      back={back}
      supplierMargin={supplier?.defaultProfitMargin ?? null}
    />
  );
}
