"use server";
import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { getChannel, setChannelSettings } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { revalidatePath } from "next/cache";
import { normalizeChannelLogo } from "@/lib/channels/logo";
export async function saveChannelLogo(channelId: string, form: FormData) {
  const tid = await currentTenantId();
  const channel = tid ? await getChannel(tid, channelId) : null;
  if (!tid || !channel) return { ok: false as const, error: "Site bulunamadı veya yetkiniz yok." };
  const oldLogo = (channel.settings as { panelIdentity?: { logoUrl?: string | null } } | null)?.panelIdentity?.logoUrl ?? null;
  try {
    let logoUrl: string | null = null;
    if (form.get("remove") !== "yes") {
      const file = form.get("file");
      if (!(file instanceof File) || !["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 2 * 1024 * 1024)
        return { ok: false as const, error: "En fazla 2 MB PNG, JPG veya WebP logo seçin." };
      const bytes = await normalizeChannelLogo(new Uint8Array(await file.arrayBuffer()));
      const name = `channel-logo-${randomUUID()}.png`;
      const dir = path.join(process.cwd(), "public", "uploads");
      await mkdir(dir, { recursive: true });
      await writeFile(path.join(dir, name), bytes);
      logoUrl = `/uploads/${name}`;
    }
    await setChannelSettings(tid, channelId, { panelIdentity: { logoUrl } });
    // Eski logo dosyasını temizle (yalnız bizim ürettiğimiz isim deseni; path traversal'a kapalı).
    const oldName = oldLogo?.match(/^\/uploads\/(channel-logo-[0-9a-f-]{36}\.png)$/)?.[1];
    if (oldName && oldLogo !== logoUrl)
      await unlink(path.join(process.cwd(), "public", "uploads", oldName)).catch(() => {});
    revalidatePath(`/channels/${channelId}`);
    revalidatePath("/channels/orders");
    return { ok: true as const, logoUrl };
  } catch {
    return { ok: false as const, error: "Logo işlenemedi. Geçerli bir PNG, JPG veya WebP dosyasıyla tekrar deneyin." };
  }
}
