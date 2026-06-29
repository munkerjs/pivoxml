import { MessageCircle } from "lucide-react";
import { getCachedSettings } from "@/lib/settings-cache";

export async function WhatsAppBubble() {
  let num = "";
  try { num = (await getCachedSettings()).whatsappNumber ?? ""; } catch { num = ""; }
  if (!num) return null;
  const clean = num.replace(/[^0-9]/g, "");
  return (
    <a
      href={`https://wa.me/${clean}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="WhatsApp Destek"
      className="fixed bottom-5 right-5 z-50 flex size-14 items-center justify-center rounded-full bg-emerald-500 text-white shadow-lg transition-colors hover:bg-emerald-600"
    >
      <MessageCircle className="size-6" />
    </a>
  );
}
