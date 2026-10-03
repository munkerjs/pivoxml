export interface GrowthSettings {
  modelId: string; monthlyBudgetUsd: number; dailyEnabled: boolean; prompt: string;
}
export interface CampaignSpec {
  title: string; body: string; buttonText: string; url: string; imageUrl: string;
  kind: 'banner'|'popup'|'products'; audience: 'all'|'cart';
  placement: 'shortcode'|'site'|'product'|'cart'; productIds: number[];
  couponCode: string; endsAt: string; enabled: boolean;
}
export interface GrowthSignal {
  productId: number; mscId: string|null; name: string; sku: string; url: string;
  currency: string; views: number; visitors: number; adds: number; orders: number;
  revenue: number; carts: number; abandonedCarts: number; stock: string;
  reason: string; costKnown: boolean; historicalContribution?: number|null; costedOrderLines?: number; totalOrderLines?: number;
}
export interface GrowthProposal {
  id: string; revision: number; title: string; rationale: string; placementAdvice: string;
  status: 'draft'|'applying'|'active'|'stopping'|'stopped'|'error';
  spec: CampaignSpec; createdAt: string; updatedAt: string; appliedAt: string|null;
  error: string|null; shortcode: string|null;
  stats: {views: number; clicks: number}|null;
  baseline: unknown; result: unknown;
}
export interface GrowthRun {
  id: string; purpose:'analysis'|'image'; status: string; report: string; error: string|null; createdAt: string;
  inputTokens: number; outputTokens: number; costUsd: number|null; reservedUsd: number;
  snapshot: {signals: GrowthSignal[]; notes: string[]; totals?: Record<string,unknown>}|null;
}
export interface GrowthState {
  channelId: string; channelName: string; settings: GrowthSettings;
  proposals: GrowthProposal[]; runs: GrowthRun[];
  budget: {spentUsd: number; reservedUsd: number; limitUsd: number};
  nextRunAt: string|null;
  estimates?: {analysisMaxUsd:number|null;imageMaxUsd:number|null;imageModel:string};
}
export type GrowthResult = {ok:true;data:GrowthState}|{ok:false;error:string};
