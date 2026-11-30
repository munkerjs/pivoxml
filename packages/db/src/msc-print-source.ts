// Baskılı ürün kaynağı (master_stock_cards.print_source, 0211). Yalnız panel bilgisi — siteye gitmez.
import { eq } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";
import type { MscPrintSource } from "./schema/feeds";

export type { MscPrintSource };

export async function setMscPrintSource(tenantId: string, mscId: string, src: MscPrintSource | null): Promise<void> {
  await withTenant(tenantId, (tx) => tx.update(schema.masterStockCards).set({ printSource: src }).where(eq(schema.masterStockCards.id, mscId)));
}
