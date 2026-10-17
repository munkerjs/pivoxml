import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Inter, Manrope, IBM_Plex_Sans, Nunito_Sans } from "next/font/google";
import { Toaster } from "sonner";
import ClientProviders from "@/components/ClientProviders";
import { ThemeStyle } from "@/components/ThemeStyle";
import { WhatsAppBubble } from "@/components/WhatsAppBubble";
import { ImageFallback } from "@/components/ImageFallback";
import { resolveUiPrefs } from "@/lib/uiPrefs";
import { getCachedSettings } from "@/lib/settings-cache";
import "./globals.css";

const inter = Inter({ subsets: ["latin", "latin-ext"], variable: "--font-inter" });
// Yeni tasarım yazı tipi seçenekleri (Yönetim > Tema): yalnız seçilince indirilir (preload yok).
const manrope = Manrope({ subsets: ["latin", "latin-ext"], variable: "--font-manrope", preload: false, display: "swap" });
const plex = IBM_Plex_Sans({ subsets: ["latin", "latin-ext"], weight: ["400", "500", "600", "700"], variable: "--font-plex", preload: false, display: "swap" });
const nunito = Nunito_Sans({ subsets: ["latin", "latin-ext"], variable: "--font-nunito", preload: false, display: "swap" });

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
  // Cookie yoksa platform varsayılanı (Yönetim > Genel Ayarlar > Tema).
  const { v2, comfortable, theme } = await resolveUiPrefs();
  return (
    <html lang="tr" suppressHydrationWarning data-ui={v2 ? "v2" : undefined} data-density={v2 && comfortable ? "comfortable" : undefined}
      className={`${inter.variable} ${manrope.variable} ${plex.variable} ${nunito.variable}`}>
      <body className={`${inter.className} antialiased`}>
        <ThemeStyle />
        <ClientProviders defaultTheme={theme.mode}>{children}</ClientProviders>
        <WhatsAppBubble />
        <ImageFallback />
        <Toaster richColors closeButton position="bottom-right" />
      </body>
    </html>
  );
}
