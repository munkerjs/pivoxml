import { currentTenantId } from "@/lib/tenant";
import { tenantHasModule } from "@velocity/db";
import { runFeedPipeline } from "@/lib/feeds/runEngine";

export const dynamic = "force-dynamic";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const tid = await currentTenantId();
  if (!tid) return new Response("unauthorized", { status: 401 });
  if (!(await tenantHasModule(tid, "manual_trigger"))) return new Response("forbidden", { status: 403 });

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      try {
        for await (const ev of runFeedPipeline(tid, id, "manual")) {
          controller.enqueue(encoder.encode(JSON.stringify(ev) + "\n"));
        }
      } catch (e) {
        controller.enqueue(encoder.encode(JSON.stringify({ type: "error", message: (e as Error).message }) + "\n"));
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-cache" } });
}
