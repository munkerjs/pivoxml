"use server";
// Baskı dosyaları: liste / sil / süreli indirme adresi + sipariş detayı için kartların baskı bilgisi.
import { rm } from "node:fs/promises";
import path from "node:path";
import { getMscPrintSource, removeMscPrintFile, findTenantPrintFile, getMscPrintSources, type MscPrintFileRef } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { signPrintToken } from "@/lib/printedProducts/printToken";
import { printDiskName, printExtOf } from "@/lib/printedProducts/printFiles";
import { clickSecret } from "@/lib/affiliate/clickToken";

const PRINT_DIR = path.join(process.cwd(), "public", "uploads", "private", "print-files");
const HEX32 = /^[a-f0-9]{32}$/;

export interface PrintInfo { url: string; site: string; license: string; commercial: string; files: MscPrintFileRef[] }

export async function listPrintFilesAction(mscId: string): Promise<PrintInfo | null> {
  const tid = await currentTenantId();
  if (!tid) return null;
  const p = await getMscPrintSource(tid, mscId);
  return p ? { url: p.url ?? "", site: p.site ?? "", license: p.license ?? "", commercial: p.commercial ?? "unknown", files: p.files ?? [] } : null;
}

export async function removePrintFileAction(mscId: string, fileId: string): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  if (!HEX32.test(fileId)) return { ok: false, error: "Geçersiz dosya." };
  const hit = await removeMscPrintFile(tid, mscId, fileId);
  if (!hit) return { ok: false, error: "Dosya bulunamadı." };
  const ext = printExtOf(`x.${hit.ext}`);
  if (ext) await rm(path.join(PRINT_DIR, tid, printDiskName({ id: hit.id, ext })), { force: true }).catch(() => {});
  return { ok: true };
}

/** 2 saat geçerli indirme yolu (/api/print-files/<token>); istemci kendi origin'iyle tam adres yapar. */
export async function printFileLinkAction(fileId: string): Promise<{ ok: boolean; path?: string; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  if (!HEX32.test(fileId)) return { ok: false, error: "Geçersiz dosya." };
  const secret = clickSecret();
  if (!secret) return { ok: false, error: "Sunucu imza anahtarı tanımlı değil." };
  if (!(await findTenantPrintFile(tid, fileId))) return { ok: false, error: "Dosya bulunamadı." };
  const token = signPrintToken(tid, fileId, Math.floor(Date.now() / 1000) + 2 * 3600, secret);
  return { ok: true, path: `/api/print-files/${encodeURIComponent(token)}` };
}

/** Sipariş detayı: kalemlerin kartlarından baskı bilgisi olanlar. */
export async function orderPrintInfoAction(mscIds: string[]): Promise<Record<string, PrintInfo>> {
  const tid = await currentTenantId();
  if (!tid) return {};
  const map = await getMscPrintSources(tid, mscIds);
  return Object.fromEntries(Object.entries(map).map(([id, p]) => [id, { url: p.url ?? "", site: p.site ?? "", license: p.license ?? "", commercial: p.commercial ?? "unknown", files: p.files ?? [] }]));
}
