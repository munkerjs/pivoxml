import type { LucideIcon } from "lucide-react";
import {
  LayoutDashboard, Truck, CloudDownload, GitBranch, Link2, Tags, Store, Settings,
  Building2, Users, ShieldCheck, Package, FileText, Receipt, NotebookPen, Mail, Sparkles,
} from "lucide-react";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
}

export const appNav: NavItem[] = [
  { label: "Kontrol Paneli", href: "/dashboard", icon: LayoutDashboard },
  { label: "Tedarikçiler", href: "/suppliers", icon: Truck },
  { label: "İçe Aktarma", href: "/imports", icon: CloudDownload },
  { label: "Kurallar", href: "/rules", icon: GitBranch },
  { label: "Eşleştirme", href: "/matching", icon: Link2 },
  { label: "Ürünler", href: "/products", icon: Tags },
  { label: "Kanallar", href: "/channels", icon: Store },
  { label: "Ayarlar", href: "/settings", icon: Settings },
];

export const adminNav: NavItem[] = [
  { label: "Yönetim Paneli", href: "/admin", icon: ShieldCheck },
  { label: "Müşteriler", href: "/admin/tenants", icon: Building2 },
  { label: "Kullanıcılar", href: "/admin/users", icon: Users },
  { label: "Paketler", href: "/admin/packages", icon: Package },
  { label: "İçerikler", href: "/admin/content", icon: FileText },
  { label: "Mail Şablonları", href: "/admin/mail-templates", icon: Mail },
  { label: "Provizyonlar", href: "/admin/provisions", icon: Receipt },
  { label: "Yapay Zeka", href: "/admin/ai", icon: Sparkles },
  { label: "Geliştirme Notları", href: "/admin/dev-notes", icon: NotebookPen },
  { label: "Genel Ayarlar", href: "/admin/settings", icon: Settings },
];
