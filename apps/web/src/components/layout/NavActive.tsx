"use client";
// Sayfa, menüde hangi öğenin aktif görüneceğini bildirir (adres tek başına yetmediğinde — ör. ürün detayı
// /msc/<id> hem İşlem Bekleyenler hem Yayınlanan Ürünler'den açılır). Kabuk (useShellModel) bu olayı dinler.
import * as React from "react";

export const NAV_ACTIVE_EVENT = "velocity:nav-active";

export function NavActive({ href }: { href: string }) {
  React.useEffect(() => {
    window.dispatchEvent(new CustomEvent(NAV_ACTIVE_EVENT, { detail: href }));
    return () => { window.dispatchEvent(new CustomEvent(NAV_ACTIVE_EVENT, { detail: null })); };
  }, [href]);
  return null;
}
