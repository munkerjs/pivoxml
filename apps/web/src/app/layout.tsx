import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Inter } from "next/font/google";
import { Toaster } from "sonner";
import ClientProviders from "@/components/ClientProviders";
import { ThemeStyle } from "@/components/ThemeStyle";
import { WhatsAppBubble } from "@/components/WhatsAppBubble";
import "./globals.css";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Velocity",
  description: "Çok tedarikçili e-ticaret orkestrasyon platformu",
};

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
