/** Panel bağlantısını kurmadan/silmeden önce canlı Woo ürün kimliğini doğrular. */
type Identity = { wooId: number; sku: string; name: string };
type Request = (path: string, init?: RequestInit) => Promise<Response>;
type Product = { id: number; sku: string; name: string; status: string; price?: string; stock_quantity?: number | null };
export async function wooProductMissing(response: Response): Promise<boolean> {
  if (response.status !== 400 && response.status !== 404) return false;
  const body = await response.clone().json().catch(() => null);
  return body?.code === 'woocommerce_rest_product_invalid_id';
}
async function read(request: Request, row: Identity): Promise<Product | null> {
  const res = await request(`/products/${row.wooId}`, { cache: 'no-store', signal: AbortSignal.timeout(20000) });
  if (await wooProductMissing(res)) return null;
  if (!res.ok) throw new Error(`Site ürünü okunamadı (HTTP ${res.status}). İşlem yapılmadı.`);
  const product = await res.json() as Product;
  if (product.id !== row.wooId || product.sku !== row.sku || product.name !== row.name) {
    throw new Error('Sitedeki ürün kimliği veya adı taramadan sonra değişmiş. Siteyi yeniden tarayın.');
  }
  return product;
}
export async function readOrphanSiteProduct(request: Request, row: Identity) {
  const p = await read(request, row);
  if (!p || p.status !== 'publish') throw new Error('Ürün şu anda sitede yayında değil. Bağlantı kurulmadı.');
  const n = p.price != null && p.price !== '' ? Number(p.price) : null;
  return { id:p.id, sku:p.sku, name:p.name, price:n != null && Number.isFinite(n) ? String(p.price) : null,
    stock:typeof p.stock_quantity === 'number' && Number.isFinite(p.stock_quantity) ? p.stock_quantity : null };
}
export async function deleteOrphanSiteProductVerified(request: Request, row: Identity): Promise<void> {
  const p = await read(request, row);
  if (!p) return; // Önceki silme başarılı, yerel tamamlama yeniden deneniyor.
  const deleted = await request(`/products/${row.wooId}?force=true`, { method:'DELETE', signal:AbortSignal.timeout(20000) });
  if (!deleted.ok && !(await wooProductMissing(deleted))) throw new Error(`Site ürünü silemedi (HTTP ${deleted.status}). Kayıt korundu.`);
  const check = await request(`/products/${row.wooId}`, { cache:'no-store', signal:AbortSignal.timeout(20000) });
  if (!(await wooProductMissing(check))) throw new Error('Ürünün siteden silindiği doğrulanamadı. Kayıt korundu; yeniden deneyebilirsiniz.');
}
