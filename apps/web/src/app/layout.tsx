import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Inter } from "next/font/google";
import { Toaster } from "sonner";
import ClientProviders from "@/components/ClientProviders";
import { ThemeStyle } from "@/components/ThemeStyle";
import { WhatsAppBubble } from "@/components/WhatsAppBubble";
import { getCachedSettings } from "@/lib/settings-cache";
import "./globals.css";

const inter = Inter({ subsets: ["latin"] });

export async function generateMetadata(): Promise<Metadata> {
  let title = "Velocity";
  let icon: string | undefined;
  try {
    const s = await getCachedSettings();
    title = s.siteName || "Velocity";
    icon = s.faviconUrl ?? undefined;
  } catch {
    // DB hazır değilse varsayılan
  }
  return {
    title,
    description: "Çok tedarikçili e-ticaret orkestrasyon platformu",
    icons: icon ? { icon } : undefined,
  };
}

// Uygulama ayar-odaklı (tema/whatsapp) ve büyük ölçüde dinamik; build sırasında
// DB'ye bağlanan statik prerender'ı kapatıyoruz (bağlantı tükenmesini önler).
export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="tr" suppressHydrationWarning>
      <body className={`${inter.className} antialiased`}>
        <ThemeStyle />
        <ClientProviders>{children}</ClientProviders>
        <WhatsAppBubble />
        <Toaster richColors position="top-right" />
      </body>
    </html>
  );
}
