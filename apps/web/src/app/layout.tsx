import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Inter } from "next/font/google";
import { Toaster } from "sonner";
import ClientProviders from "@/components/ClientProviders";
import { ThemeStyle } from "@/components/ThemeStyle";
import { WhatsAppBubble } from "@/components/WhatsAppBubble";
import { cookies } from "next/headers";
import { getCachedSettings } from "@/lib/settings-cache";
import "./globals.css";

const inter = Inter({ subsets: ["latin"] });

export async function generateMetadata(): Promise<Metadata> {
  let title = "Velocity";
  let description = "Çok tedarikçili e-ticaret orkestrasyon platformu";
  let icon: string | undefined;
  let keywords: string[] | undefined;
  let ogTitle: string | undefined;
  let ogDescription: string | undefined;
  let ogImage: string | undefined;
  let twitterSite: string | undefined;
  try {
    const s = await getCachedSettings();
    title = s.seoMetaTitle || s.siteName || "Velocity";
    description = s.seoMetaDescription || description;
    icon = s.faviconUrl ?? undefined;
    keywords = s.seoKeywords ? s.seoKeywords.split(",").map((k) => k.trim()).filter(Boolean) : undefined;
    ogTitle = s.ogTitle ?? title;
    ogDescription = s.ogDescription ?? description;
    ogImage = s.ogImageUrl ?? undefined;
    twitterSite = s.twitterSite ?? undefined;
  } catch {
    // DB hazır değilse varsayılan
  }
  return {
    // Template: her sayfa kendi başlığını verince sekmede "SayfaAdı · Marka" görünür (sayfa adı ÖNCE →
    // sekme kırpılınca bile hangi sayfa olduğu belli olur). Başlık vermeyen sayfalarda default (marka) kalır.
    title: { default: title, template: `%s · ${title}` },
    description,
    keywords,
    icons: icon ? { icon } : undefined,
    openGraph: { title: ogTitle, description: ogDescription, images: ogImage ? [ogImage] : undefined },
    twitter: {
      card: ogImage ? "summary_large_image" : "summary",
      site: twitterSite,
      title: ogTitle,
      description: ogDescription,
      images: ogImage ? [ogImage] : undefined,
    },
  };
}

// Uygulama ayar-odaklı (tema/whatsapp) ve büyük ölçüde dinamik; build sırasında
// DB'ye bağlanan statik prerender'ı kapatıyoruz (bağlantı tükenmesini önler).
export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Panel tasarım sürümü (cookie): v2 tokenları yalnız v2 kabuğu monte edilince devreye girer (ui-v2.css).
  const ck = await cookies();
  const v2 = ck.get("ui_version")?.value === "v2";
  const comfortable = ck.get("ui_density")?.value === "comfortable";
  return (
    <html lang="tr" suppressHydrationWarning data-ui={v2 ? "v2" : undefined} data-density={v2 && comfortable ? "comfortable" : undefined}>
      <body className={`${inter.className} antialiased`}>
        <ThemeStyle />
        <ClientProviders>{children}</ClientProviders>
        <WhatsAppBubble />
        <Toaster richColors position="bottom-right" />
      </body>
    </html>
  );
}
