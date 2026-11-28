// Trendyol sipariş işlemleri: fatura linki / fatura dosyası gönderme, paket bölme. YALNIZ kullanıcı onayıyla çağrılır.
// Uçlar: developers.trendyol.com v2.0 (sendInvoiceLink, uploadInvoiceFile) + split (v3 shouldKeepPreviousStatus).
// Worker'dan da çağrılabilir: yalnız relative import.
import type { ChannelCredentials } from "@velocity/db";
import { tyError, tyRequest, tySellerId } from "./client";

export const INVOICE_NO_RE = /^[A-Za-z0-9]{3}\d{13}$/;
/** Paket yalnız bu durumlarda bölünebilir. */
export const SPLITTABLE = new Set(["Created", "Picking", "Invoiced"]);

/** Fatura numarası (isteğe bağlı) + tarih kontrolü; hata metni ya da null. */
export function checkInvoiceMeta(invoiceNumber: string | undefined, invoiceDate: Date | undefined, now = new Date()): string | null {
  if (invoiceNumber && !INVOICE_NO_RE.test(invoiceNumber)) return "Fatura numarası 16 karakter olmalı: 3 harf/rakam + 13 rakam (ör. ABC2026000000123).";
  if (invoiceDate && invoiceDate.getTime() > now.getTime() + 5 * 60_000) return "Fatura tarihi ileri bir tarih olamaz.";
  return null;
}

/** Bölme: seçilen kalemler YENİ pakete gider; hepsi seçilemez, en az biri seçilmeli, kalem pakette olmalı. */
export function checkSplit(selected: number[], allLineIds: number[], status: string): string | null {
  if (!SPLITTABLE.has(status)) return "Paket yalnız Oluşturuldu / Hazırlanıyor / Faturalandı durumundayken bölünebilir.";
  const uniq = [...new Set(selected)];
  if (!uniq.length) return "Yeni pakete gidecek en az bir kalem seçin.";
  if (uniq.length >= new Set(allLineIds).size) return "Tüm kalemler seçilemez; en az bir kalem bu pakette kalmalı.";
  if (uniq.some((id) => !allLineIds.includes(id))) return "Seçilen kalem bu pakette değil.";
  return null;
}

export async function sendTrendyolInvoiceLink(c: ChannelCredentials, packageId: string, link: string, meta: { invoiceNumber?: string; invoiceDate?: Date }): Promise<void> {
  const body: Record<string, unknown> = { invoiceLink: link, shipmentPackageId: Number(packageId) };
  if (meta.invoiceNumber) body.invoiceNumber = meta.invoiceNumber;
  if (meta.invoiceDate) body.invoiceDateTime = meta.invoiceDate.getTime();
  const res = await tyRequest(c, `/sellers/${tySellerId(c)}/seller-invoice-links`, { method: "POST", body: JSON.stringify(body) });
  if (!res.ok) throw new Error(res.status === 409 ? "Bu pakete zaten fatura gönderilmiş ya da link başka pakette kullanılmış." : await tyError(res));
}

/** multipart/form-data gövdesi (istemcinin JSON başlığını ezmek için elle kurulur). */
export function buildMultipart(fields: Record<string, string>, file: { name: string; type: string; data: Buffer }, boundary: string): Buffer {
  const parts: Buffer[] = [];
  for (const [k, v] of Object.entries(fields)) parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  const safe = file.name.replace(/["\r\n]/g, "_");
  parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${safe}"\r\nContent-Type: ${file.type}\r\n\r\n`), file.data, Buffer.from(`\r\n--${boundary}--\r\n`));
  return Buffer.concat(parts);
}

export async function uploadTrendyolInvoiceFile(c: ChannelCredentials, packageId: string, file: { name: string; type: string; data: Buffer }, meta: { invoiceNumber?: string; invoiceDate?: Date }): Promise<void> {
  const boundary = `pivoxml${Date.now().toString(36)}`;
  const fields: Record<string, string> = { shipmentPackageId: String(Number(packageId)) };
  if (meta.invoiceNumber) fields.invoiceNumber = meta.invoiceNumber;
  if (meta.invoiceDate) fields.invoiceDateTime = String(meta.invoiceDate.getTime());
  const res = await tyRequest(c, `/sellers/${tySellerId(c)}/seller-invoice-file`, {
    method: "POST", headers: { "Content-Type": `multipart/form-data; boundary=${boundary}` }, body: buildMultipart(fields, file, boundary) as unknown as BodyInit,
  });
  if (!res.ok) throw new Error(res.status === 409 ? "Bu pakete zaten fatura gönderilmiş." : await tyError(res));
}

/** Seçilen kalemleri yeni pakete ayırır (önceki durum korunur). Eski paket no geçersizleşir; yeni paketler birkaç sn içinde oluşur. */
export async function splitTrendyolPackage(c: ChannelCredentials, packageId: string, orderLineIds: number[]): Promise<void> {
  const res = await tyRequest(c, `/order/sellers/${tySellerId(c)}/shipment-packages/${encodeURIComponent(packageId)}/split`, {
    method: "POST", body: JSON.stringify({ orderLineIds, shouldKeepPreviousStatus: true }),
  });
  if (!res.ok) throw new Error(await tyError(res));
}
