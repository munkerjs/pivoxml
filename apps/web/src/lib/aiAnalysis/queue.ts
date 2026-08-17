import { Queue } from "bullmq";
import { connection } from "../feeds/queue";
import type { OppMarginType } from "@velocity/db";

export interface ProductAnalysisJob {
  tenantId: string;
  runId: string;
  category?: string;
  limit: number;
  marginType: OppMarginType;
  marginValue: number;
}

export const PRODUCT_ANALYSIS_QUEUE = "product-analysis-runs";
export const productAnalysisQueue = new Queue<ProductAnalysisJob>(PRODUCT_ANALYSIS_QUEUE, { connection });

export async function enqueueProductAnalysis(job: ProductAnalysisJob): Promise<void> {
  await productAnalysisQueue.add("run", job, { removeOnComplete: 50, removeOnFail: 50 });
}
