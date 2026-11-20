import type { LucideIcon } from "lucide-react";
import { FileInput, ListChecks, Link2, BadgePercent, MailCheck,
  FileSpreadsheet, LayoutDashboard, Truck, CloudDownload, PackageSearch, PackageCheck, ShoppingCart, Store, Settings, Boxes,
  Building2, ShieldCheck, Package, FileText, Receipt, NotebookPen, Mail, Sparkles, MoreHorizontal, Timer,
  ClipboardList, BarChart3, Gauge, PackagePlus, PackageX, BellRing, SlidersHorizontal, GitMerge, Radar, Wrench, Unlink, Unplug, TrendingUp, TrendingDown, Tags, Eye, Users, ShoppingBag, Rocket, ClipboardCheck, PackageOpen, Inbox, Compass, Zap, TriangleAlert, Megaphone, Wand2,
  Bot, Share2, Rss, GalleryHorizontalEnd, Scale, Handshake, FolderTree, Clapperboard, Globe, Send, Palette, SpellCheck,
} from "lucide-react";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Yalnız Dükkân Portalı üyeliği aktifse görünür (üyelik-bazlı). */
  portal?: boolean;
}

export interface NavGroup {
  label: string;
  icon: LucideIcon;
  /** Dolu ise grup, alt menüsü olmayan doğrudan bir bağlantıdır (ör. Kontrol Paneli). */
  href?: string;
  items: NavItem[];
}

export const appNav: NavGroup[] = [
  {
    label: "Kontrol Paneli", icon: LayoutDashboard,
    items: [
      { label: "Genel Bakış", href: "/dashboard", icon: LayoutDashboard },
      { label: "Günlük Görevler", href: "/dashboard/tasks", icon: ListChecks },
      { label: "Senkronizasyon Takibi", href: "/dashboard/synchronization", icon: Timer },
      { label: "Pivo Asistan", href: "/dashboard/assistant", icon: Sparkles },
    ],
  },
  {
    label: "Tedarikçiler",
    icon: Truck,
    items: [
      { label: "Tüm Tedarikçiler", href: "/suppliers", icon: Truck },
      { label: "Feedler", href: "/feeds", icon: CloudDownload },
    ],
  },
  {
    label: "Ürünler",
    icon: Boxes,
    items: [
      { label: "Bekleme Havuzu", href: "/feeds/products", icon: PackageSearch },
      { label: "İşlem Bekleyenler", href: "/msc", icon: PackageCheck },
      { label: "Yayınlanan Ürünler", href: "/msc/sold", icon: ShoppingCart },
      { label: "Manuel Ürünler", href: "/msc/manual", icon: PackagePlus },
      { label: "Excel Yönetimi", href: "/msc/excel", icon: FileSpreadsheet },
      { label: "İçerik İçe / Dışa Aktarma", href: "/msc/content-import", icon: FileInput },
      { label: "Ad Yazım Önerileri", href: "/msc/name-case", icon: SpellCheck },
      { label: "Toplu Yayınlama", href: "/publish", icon: Rocket },
      { label: "Banner Yönetimi", href: "/msc/banners", icon: GalleryHorizontalEnd },
      { label: "Rekabet Analizi", href: "/msc/competition", icon: Scale },
      { label: "Uyumlu Ürünler", href: "/msc/compatibility", icon: Link2 },
      { label: "Ürün Varyantları", href: "/msc/variants", icon: Palette },
      { label: "Fiyat Kuralları", href: "/pricing-rules", icon: SlidersHorizontal },
      { label: "Rakip Fiyat Takibi", href: "/pricing-rules/competitors", icon: Radar },
      { label: "Ürün Analizleri", href: "/analyses", icon: Sparkles },
    ],
  },
  {
    label: "Affiliate Marketing",
    icon: Handshake,
    items: [
      { label: "Ürünler", href: "/affiliate/products", icon: Package },
      { label: "Trend Keşfi", href: "/affiliate/trends", icon: TrendingUp },
      { label: "Otopilot", href: "/affiliate/autopilot", icon: Bot },
      { label: "Kategoriler", href: "/affiliate/categories", icon: FolderTree },
      { label: "Markalar", href: "/affiliate/brands", icon: Tags },
      { label: "Siteler", href: "/affiliate/sites", icon: Store },
      { label: "Platformlar", href: "/affiliate/platforms", icon: Globe },
      { label: "İçerikler", href: "/affiliate/contents", icon: Clapperboard },
      { label: "Yayınlar", href: "/affiliate/publications", icon: Send },
      { label: "Sosyal Medya", href: "/affiliate/social", icon: Share2 },
      { label: "İstatistikler", href: "/affiliate/stats", icon: BarChart3 },
    ],
  },
  { label: "Siparişler", icon: ClipboardList, href: "/channels/orders", items: [] },
  {
    label: "Müşteriler",
    icon: Users,
    items: [
      { label: "Tüm Müşteriler", href: "/customers", icon: Users },
      { label: "Müşteri Tipleri", href: "/customers/tiers", icon: BadgePercent },
      { label: "Kampanya İzinleri", href: "/customers/consents", icon: MailCheck },
    ],
  },
  {
    label: "Siteler",
    icon: Store,
    items: [
      { label: "Tüm Siteler", href: "/channels", icon: Store },
    ],
  },
  {
    label: "Pazaryeri",
    icon: ShoppingBag,
    items: [
      { label: "Pazaryerlerim", href: "/marketplaces", icon: ShoppingBag },
      { label: "Trendyol ile Başla", href: "/marketplaces/connect/trendyol", icon: Rocket },
    ],
  },
  {
    label: "Dükkanlar",
    icon: Store,
    items: [
      { label: "Tüm Dükkânlar", href: "/suppliers/shops", icon: Store, portal: true },
      { label: "Dükkân Ürünleri", href: "/suppliers/review", icon: Inbox, portal: true },
      { label: "Dükkân Siparişleri", href: "/suppliers/shop-orders", icon: ClipboardCheck, portal: true },
      { label: "Keşfet (Ürünlerim)", href: "/suppliers/discover", icon: Compass, portal: true },
    ],
  },
  {
    label: "Tedarik Yönetimi",
    icon: ClipboardCheck,
    items: [
      { label: "Satın Alma Siparişleri", href: "/purchasing/orders", icon: ClipboardCheck },
      { label: "Tedarik Kuyruğu", href: "/purchasing/queue", icon: PackageOpen },
      { label: "Tedarik Ayarları", href: "/purchasing/settings", icon: Settings },
    ],
  },
  {
    label: "Pazarlama",
    icon: Megaphone,
    items: [
      { label: "Toplu SEO Editörü", href: "/marketing/seo-editor", icon: Sparkles },
      { label: "Pivo Pazarlama Asistanı", href: "/dashboard/assistant/marketing", icon: Megaphone },
      { label: "AI Mağaza Kurucu", href: "/marketing/store-builder", icon: Wand2 },
      { label: "Potansiyel Ürünler", href: "/marketing/opportunities", icon: Rocket },
    ],
  },
  {
    label: "Raporlar",
    icon: BarChart3,
    items: [
      { label: "Genel Bakış", href: "/reports", icon: Gauge },
      { label: "Kârlılık", href: "/reports/profit", icon: TrendingUp },
      { label: "Satış Analizi", href: "/reports/sales", icon: BarChart3 },
      { label: "Yeni Ürünler", href: "/reports/new", icon: PackagePlus },
      { label: "Stoğa Gelenler", href: "/reports/restock", icon: PackageOpen },
      { label: "Tükenen Manuel Stoklar", href: "/reports/manual-stock", icon: PackageX },
      { label: "Kaldırılan Ürünler", href: "/reports/removed", icon: PackageX },
      { label: "404 Monitörü", href: "/reports/404", icon: Unlink },
      { label: "Bağlantısız Yayınlar", href: "/reports/unlinked", icon: Unplug },
      { label: "Havuzda Olmayanlar", href: "/reports/site-only", icon: PackageX },
      { label: "Değişiklik Geçmişi", href: "/reports/audit", icon: ClipboardList },
      { label: "Zararına Satılanlar", href: "/reports/loss-making", icon: TrendingDown },
      { label: "Şüpheli Ürünler", href: "/reports/suspicious", icon: TriangleAlert },
      { label: "AI Görünürlük", href: "/reports/ai-visibility", icon: Eye },
    ],
  },
  {
    label: "Araçlar",
    icon: Wrench,
    items: [
      { label: "Entegrasyonlar", href: "/tools/ai", icon: Sparkles },
      { label: "Yetkili Satıcı", href: "/tools/authorized-seller", icon: ShieldCheck },
      { label: "Kargolar", href: "/tools/shipping", icon: Truck },
      { label: "SMTP Ayarları", href: "/tools/smtp", icon: Mail },
      { label: "Özel Alanlar (ACF)", href: "/tools/custom-fields", icon: Tags },
      { label: "Dışa Aktar (XML)", href: "/tools/export", icon: CloudDownload },
      { label: "Platform Feedleri", href: "/tools/platform-feeds", icon: Rss },
      { label: "Otomasyonlar", href: "/tools/automations", icon: Zap },
    ],
  },
];

export const adminNav: NavGroup[] = [
  {
    label: "Genel Bakış",
    icon: Gauge,
    items: [
      { label: "Yönetim Paneli", href: "/admin", icon: ShieldCheck },
    ],
  },
  {
    label: "Müşteri Yönetimi",
    icon: Building2,
    items: [
      { label: "Müşteriler", href: "/admin/tenants", icon: Building2 },
      { label: "Aktif Oturumlar", href: "/admin/sessions", icon: Eye },
      { label: "Kullanıcılar", href: "/admin/users", icon: Users },
      { label: "Paketler", href: "/admin/packages", icon: Package },
      { label: "Özel Paket Fiyatları", href: "/admin/packages/custom-pricing", icon: SlidersHorizontal },
      { label: "Provizyonlar", href: "/admin/provisions", icon: Receipt },
    ],
  },
  {
    label: "İçerik & İletişim",
    icon: FileText,
    items: [
      { label: "İçerikler", href: "/admin/content", icon: FileText },
      { label: "Mail Şablonları", href: "/admin/mail-templates", icon: Mail },
      { label: "Bildirim Gönder", href: "/admin/notifications", icon: BellRing },
    ],
  },
  {
    label: "Sistem & İzleme",
    icon: Timer,
    items: [
      { label: "Sunucu Durumu", href: "/admin/server", icon: Gauge },
      { label: "Kaynak Tüketimi", href: "/admin/resources", icon: BarChart3 },
      { label: "Cron & Kuyruk", href: "/admin/queues", icon: Timer },
      { label: "AI Modelleri", href: "/admin/ai", icon: Sparkles },
      { label: "AI Raporu", href: "/admin/ai-report", icon: BarChart3 },
      { label: "Genel Ayarlar", href: "/admin/settings", icon: Settings },
      { label: "Geliştirme Notları", href: "/admin/dev-notes", icon: NotebookPen },
    ],
  },
];

/** Aktif rota başlığı için tüm grupları düzleştirir (standalone gruplar dâhil). */
export function flattenNav(groups: NavGroup[]): NavItem[] {
  return groups.flatMap((g) => (g.href ? [{ label: g.label, href: g.href, icon: g.icon }] : g.items));
}
