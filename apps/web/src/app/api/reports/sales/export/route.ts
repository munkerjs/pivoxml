// Satış Analizleri → Excel (.xlsx, çok sayfa). Oturumdaki tenant; süzgeçler sorgu parametresinden (from/to/channel).
import { auth } from "@/auth";
import { currentTenantId } from "@/lib/tenant";
import { exportExcelSheets } from "@/lib/excelManagement/export";
import { loadSalesExportData } from "@/lib/reports/salesExportData";
import { salesExportSheets, salesExportFileName } from "@/lib/reports/salesExport";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function GET(req: Request): Promise<Response> {
  const session = await auth();
  const tenantId = await currentTenantId();
  if (!session?.user || !tenantId) return new Response("Oturum gerekli", { status: 401 });
  const u = new URL(req.url);
  const data = await loadSalesExportData(tenantId, { from: u.searchParams.get("from"), to: u.searchParams.get("to"), channelId: u.searchParams.get("channel") });
  const bytes = exportExcelSheets(salesExportSheets(data));
  return new Response(Buffer.from(bytes), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="${salesExportFileName(data.range, "xlsx")}"`,
      "cache-control": "no-store",
    },
  });
}
