"use client";
import React from "react";

// Velocity sidebar menu. Flat items (no submenus yet); each subsystem fills its
// pages later. VerticalLayouts reads `Navdata().props.children` as the item array.
const Navdata = () => {
  const menuItems: any = [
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
  return <React.Fragment>{menuItems}</React.Fragment>;
};

export default Navdata;
