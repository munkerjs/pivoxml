import type { LucideIcon } from "lucide-react";
import {
  LayoutDashboard, Truck, CloudDownload, PackageSearch, PackageCheck, ShoppingCart, Store, Settings, Boxes,
  Building2, ShieldCheck, Package, FileText, Receipt, NotebookPen, Mail, Sparkles, MoreHorizontal, Timer,
  ClipboardList, BarChart3, Gauge, PackagePlus, PackageX, BellRing, SlidersHorizontal, GitMerge, Radar, Wrench, Unlink, TrendingUp, Tags, Eye,
} from "lucide-react";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
}

export interface NavGroup {
  label: string;
  icon: LucideIcon;
  /** Dolu ise grup, alt menüsü olmayan doğrudan bir bağlantıdır (ör. Kontrol Paneli). */
  href?: string;
  items: NavItem[];
}

export const appNav: NavGroup[] = [
  { label: "Kontrol Paneli", icon: LayoutDashboard, href: "/dashboard", items: [] },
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
      { label: "Fiyat Kuralları", href: "/pricing-rules", icon: SlidersHorizontal },
      { label: "Rakip Fiyat Takibi", href: "/pricing-rules/competitors", icon: Radar },
    ],
  },
  {
    label: "Siteler",
    icon: Store,
    items: [
      { label: "Tüm Siteler", href: "/channels", icon: Store },
      { label: "Siparişler", href: "/channels/orders", icon: ClipboardList },
    ],
  },
  {
    label: "Raporlar",
    icon: BarChart3,
    items: [
      { label: "Genel Bakış", href: "/reports", icon: Gauge },
      { label: "Satış Analizi", href: "/reports/sales", icon: TrendingUp },
      { label: "Yeni Ürünler", href: "/reports/new", icon: PackagePlus },
      { label: "Kaldırılan Ürünler", href: "/reports/removed", icon: PackageX },
      { label: "404 Monitörü", href: "/reports/404", icon: Unlink },
      { label: "AI Görünürlük", href: "/reports/ai-visibility", icon: Eye },
    ],
  },
  {
    label: "Araçlar",
    icon: Wrench,
    items: [
      { label: "Entegrasyonlar", href: "/tools/ai", icon: Sparkles },
      { label: "Kargolar", href: "/tools/shipping", icon: Truck },
      { label: "Özel Alanlar (ACF)", href: "/tools/custom-fields", icon: Tags },
    ],
  },
];

export const adminNav: NavGroup[] = [
  {
    label: "Yönetim",
    icon: ShieldCheck,
    items: [
      { label: "Yönetim Paneli", href: "/admin", icon: ShieldCheck },
      { label: "Müşteriler", href: "/admin/tenants", icon: Building2 },
      { label: "Paketler", href: "/admin/packages", icon: Package },
      { label: "İçerikler", href: "/admin/content", icon: FileText },
      { label: "Genel Ayarlar", href: "/admin/settings", icon: Settings },
    ],
  },
  {
    label: "Diğer",
    icon: MoreHorizontal,
    items: [
      { label: "Bildirim Gönder", href: "/admin/notifications", icon: BellRing },
      { label: "Cron & Kuyruk", href: "/admin/queues", icon: Timer },
      { label: "Mail Şablonları", href: "/admin/mail-templates", icon: Mail },
      { label: "Provizyonlar", href: "/admin/provisions", icon: Receipt },
      { label: "Yapay Zeka", href: "/admin/ai", icon: Sparkles },
      { label: "Geliştirme Notları", href: "/admin/dev-notes", icon: NotebookPen },
    ],
  },
];

/** Aktif rota başlığı için tüm grupları düzleştirir (standalone gruplar dâhil). */
export function flattenNav(groups: NavGroup[]): NavItem[] {
  return groups.flatMap((g) => (g.href ? [{ label: g.label, href: g.href, icon: g.icon }] : g.items));
}
