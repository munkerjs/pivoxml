"use server";
// Hepsiburada Kampanyalar (self-campaign) server action'ları. Tümü tam sarmalı — hiçbir yol 500 ile patlamaz.
import { getChannelCredentials } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { hbListCampaigns, hbCreateCampaign, hbCancelCampaign, type HbCampaign, type HbCampaignInput } from "@/lib/marketplace/hepsiburada/campaigns";

async function creds(channelId: string) {
  const tid = await currentTenantId();
  if (!tid) return null;
  const c = await getChannelCredentials(tid, channelId);
  if (!c || c.type !== "hepsiburada") return null;
  return { c };
}

export async function hbCampaignsAction(channelId: string, page: number, pagesize: number): Promise<{ ok: boolean; items?: HbCampaign[]; total?: number; error?: string }> {
  try {
    const m = await creds(channelId);
    if (!m) return { ok: false, error: "Hepsiburada kanalı bulunamadı." };
    const r = await hbListCampaigns(m.c, page, pagesize);
    return { ok: true, ...r };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function hbCreateCampaignAction(channelId: string, input: HbCampaignInput): Promise<{ ok: boolean; id?: string; error?: string }> {
  try {
    const m = await creds(channelId);
    if (!m) return { ok: false, error: "Hepsiburada kanalı bulunamadı." };
    if (!input.name.trim()) return { ok: false, error: "Kampanya adı gerekli." };
    if (!input.startDate || !input.endDate) return { ok: false, error: "Başlangıç ve bitiş tarihi gerekli." };
    return await hbCreateCampaign(m.c, input);
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function hbCancelCampaignAction(channelId: string, campaignId: number): Promise<{ ok: boolean; error?: string }> {
  try {
    const m = await creds(channelId);
    if (!m) return { ok: false, error: "Hepsiburada kanalı bulunamadı." };
    return await hbCancelCampaign(m.c, campaignId);
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
