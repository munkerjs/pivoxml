import type { LucideIcon } from "lucide-react";
import {
  LayoutDashboard, Truck, CloudDownload, PackageSearch, PackageCheck, ShoppingCart, GitBranch, Link2, Tags, Store, Settings,
  Building2, ShieldCheck, Package, FileText, Receipt, NotebookPen, Mail, Sparkles, MoreHorizontal, Timer,
} from "lucide-react";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
}

export interface NavGroup {
  label: string;
  icon: LucideIcon;
  items: NavItem[];
}

export const appNav: NavGroup[] = [
  {
    label: "Operasyon",
    icon: LayoutDashboard,
    items: [
      { label: "Kontrol Paneli", href: "/dashboard", icon: LayoutDashboard },
      { label: "Tedarikçiler", href: "/suppliers", icon: Truck },
      { label: "Tedarikçi Feedleri", href: "/feeds", icon: CloudDownload },
      { label: "Bekleme Havuzu", href: "/feeds/products", icon: PackageSearch },
      { label: "Satışa Hazır Ürünler", href: "/msc", icon: PackageCheck },
      { label: "Satıştaki Ürünler", href: "/msc/sold", icon: ShoppingCart },
      { label: "Siteler", href: "/channels", icon: Store },
      { label: "Kurallar", href: "/rules", icon: GitBranch },
      { label: "Eşleştirme", href: "/matching", icon: Link2 },
      { label: "Stok Kartları", href: "/products", icon: Tags },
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
      { label: "Cron & Kuyruk", href: "/admin/queues", icon: Timer },
      { label: "Mail Şablonları", href: "/admin/mail-templates", icon: Mail },
      { label: "Provizyonlar", href: "/admin/provisions", icon: Receipt },
      { label: "Yapay Zeka", href: "/admin/ai", icon: Sparkles },
      { label: "Geliştirme Notları", href: "/admin/dev-notes", icon: NotebookPen },
    ],
  },
];

/** Aktif rota başlığı için tüm grupları düzleştirir. */
export function flattenNav(groups: NavGroup[]): NavItem[] {
  return groups.flatMap((g) => g.items);
}
