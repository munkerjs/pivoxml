// Hepsiburada Satıcı Promosyonu (self-campaign / diskonto) yardımcıları — sepet indirimleri.
// Base: diskonto-external(-sit). Basic auth + UA. Tarih: yyyy-MM-ddThh:mm:ss+00:00.
// DİKKAT: worker tsx "@/" alias çözmez → yalnız relative import.
import type { ChannelCredentials } from "@velocity/db";
import { hbRequest, hbError, hbMerchantId } from "./client";

/* eslint-disable @typescript-eslint/no-explicit-any */

export type HbCampaignType = "tl" | "percent" | "xy";

export interface HbCampaign {
  id: string; name: string; type: string; status: string;
  startDate: string | null; endDate: string | null;
  description: string | null;
}

const pick = (o: any, ...keys: string[]) => { for (const k of keys) if (o?.[k] != null) return o[k]; return undefined; };

export async function hbListCampaigns(c: ChannelCredentials, page: number, pagesize: number): Promise<{ items: HbCampaign[]; total: number }> {
  const sp = new URLSearchParams({ page: String(page), pagesize: String(pagesize) });
  const res = await hbRequest(c, "diskonto", `/self-campaign/${encodeURIComponent(hbMerchantId(c))}/discounts?${sp}`);
  if (res.status === 404) return { items: [], total: 0 }; // kampanya yok / servis o merchant'ta yok
  if (!res.ok) throw new Error(await hbError(res));
  const j = (await res.json().catch(() => ({}))) as any;
  const rows: any[] = Array.isArray(j) ? j : (j.data ?? j.discounts ?? j.content ?? j.items ?? []);
  const items: HbCampaign[] = rows.map((r) => ({
    id: String(pick(r, "id", "campaignId", "Id") ?? ""),
    name: String(pick(r, "name", "Name", "description") ?? ""),
    type: String(pick(r, "type", "campaignType", "discountType") ?? ""),
    status: String(pick(r, "status", "state") ?? ""),
    startDate: (pick(r, "startDate", "StartDate") ?? null) as string | null,
    endDate: (pick(r, "endDate", "EndDate") ?? null) as string | null,
    description: (pick(r, "description", "Description") ?? null) as string | null,
  }));
  const total = Number(pick(j, "totalCount", "totalElements", "total") ?? items.length);
  return { items, total };
}

export interface HbCampaignInput {
  type: HbCampaignType;
  name: string;
  startDate: string; // ISO
  endDate: string;
  conditionCategories?: string[];
  conditionSkus?: string[];
  oneTimeUsage?: boolean;
  // tl
  budget?: number; discountAmount?: number; conditionAmount?: number;
  // percent
  discountPercentage?: number; maxDiscountAmount?: number; maxCartCount?: number;
  // xy
  conditionProductCount?: number; mustPayProductCount?: number; iterationCount?: number;
}

export async function hbCreateCampaign(c: ChannelCredentials, input: HbCampaignInput): Promise<{ ok: boolean; id?: string; error?: string }> {
  const mid = encodeURIComponent(hbMerchantId(c));
  const path = input.type === "tl" ? "tl-discount" : input.type === "percent" ? "percent-discount" : "xy-discount";
  const common = {
    name: input.name,
    startDate: input.startDate,
    endDate: input.endDate,
    ...(input.conditionCategories?.length ? { conditionCategories: input.conditionCategories } : {}),
    ...(input.conditionSkus?.length ? { conditionSkus: input.conditionSkus } : {}),
    oneTimeUsage: !!input.oneTimeUsage,
  };
  let body: Record<string, unknown>;
  if (input.type === "tl") body = { ...common, budget: input.budget ?? 0, discountAmount: input.discountAmount ?? 0, conditionAmount: input.conditionAmount ?? 0 };
  else if (input.type === "percent") body = { ...common, discountPercentage: input.discountPercentage ?? 0, conditionAmount: input.conditionAmount ?? 0, maxDiscountAmount: input.maxDiscountAmount ?? 0, maxCartCount: input.maxCartCount ?? 0 };
  else body = { ...common, conditionProductCount: input.conditionProductCount ?? 0, mustPayProductCount: input.mustPayProductCount ?? 0, iterationCount: input.iterationCount ?? 1, maxCartCount: input.maxCartCount ?? 0 };
  try {
    const res = await hbRequest(c, "diskonto", `/self-campaign/${mid}/${path}`, { method: "POST", body: JSON.stringify(body) });
    if (!res.ok) return { ok: false, error: await hbError(res) };
    const j = (await res.json().catch(() => ({}))) as any;
    return { ok: true, id: String(pick(j, "id", "campaignId", "Id") ?? "") || undefined };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function hbCancelCampaign(c: ChannelCredentials, campaignId: number): Promise<{ ok: boolean; error?: string }> {
  const res = await hbRequest(c, "diskonto", `/self-campaign/${encodeURIComponent(hbMerchantId(c))}/cancel-discount`, { method: "POST", body: JSON.stringify({ campaignId }) });
  return res.ok ? { ok: true } : { ok: false, error: await hbError(res) };
}
