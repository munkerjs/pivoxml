"use client";
import React from "react";
import { usePathname } from "next/navigation";

const Navdata = () => {
  const pathname = usePathname();
  const isAdmin = (pathname ?? "").startsWith("/admin");

  const appMenu: any = [
    { label: "Menü", isHeader: true },
    { id: "dashboard", label: "Kontrol Paneli", icon: "ri-dashboard-2-line", link: "/dashboard" },
    { id: "suppliers", label: "Tedarikçiler", icon: "ri-truck-line", link: "/suppliers" },
    { id: "imports", label: "İçe Aktarma", icon: "ri-download-cloud-2-line", link: "/imports" },
    { id: "rules", label: "Kurallar", icon: "ri-git-branch-line", link: "/rules" },
    { id: "matching", label: "Eşleştirme", icon: "ri-link", link: "/matching" },
    { id: "products", label: "Ürünler", icon: "ri-price-tag-3-line", link: "/products" },
    { id: "channels", label: "Kanallar", icon: "ri-store-2-line", link: "/channels" },
    { id: "settings", label: "Ayarlar", icon: "ri-settings-3-line", link: "/settings" },
  ];

  const adminMenu: any = [
    { label: "Yönetim", isHeader: true },
    { id: "admin-dashboard", label: "Yönetim Paneli", icon: "ri-dashboard-line", link: "/admin" },
    { id: "admin-tenants", label: "Tenant'lar", icon: "ri-building-2-line", link: "/admin/tenants" },
    { id: "admin-users", label: "Kullanıcılar", icon: "ri-team-line", link: "/admin/users" },
    { id: "admin-settings", label: "Genel Ayarlar", icon: "ri-settings-3-line", link: "/admin/settings" },
  ];

  const menuItems = isAdmin ? adminMenu : appMenu;
  return <React.Fragment>{menuItems}</React.Fragment>;
};

export default Navdata;
