import { listDevNotes, devNotesToMarkdown } from "@velocity/db";
import { requirePlatformAdmin } from "@/lib/adminGuard";

function parseRange(url: URL) {
  const from = url.searchParams.get("from") || undefined;
  const to = url.searchParams.get("to") || undefined;
  const fromDate = from ? new Date(from + "T00:00:00") : undefined;
  const toDate = to ? new Date(to + "T23:59:59") : undefined;
  return { from, to, fromDate, toDate };
}

export async function GET(req: Request): Promise<Response> {
  await requirePlatformAdmin();
  const url = new URL(req.url);
  const { from, to, fromDate, toDate } = parseRange(url);
  const rows = await listDevNotes({ from: fromDate, to: toDate });
  const md = devNotesToMarkdown(rows, { from, to });
  const stamp = new Date().toISOString().slice(0, 10);
  return new Response(md, {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition": `attachment; filename="gelistirme-notlari-${stamp}.md"`,
    },
  });
}
