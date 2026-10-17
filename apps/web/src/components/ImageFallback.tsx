"use client";
// Panel genelinde kırık görsel yedeği: yüklenemeyen her <img> (tedarikçi linki ölmüş, 404, engelli host) "Görsel yok"
// çizimiyle değiştirilir. Tek yerden (kök layout) — tablo/kart/modal bileşenlerine tek tek dokunmaya gerek yok.
// İstisna: data-no-fallback taşıyan görseller (kullanıcının kendi kırık önizlemesini görmesi gereken yerler).
import * as React from "react";

export const NO_IMAGE_SRC = "/images/no-image.svg";

export function ImageFallback() {
  React.useEffect(() => {
    const onError = (e: Event) => {
      const img = e.target;
      if (!(img instanceof HTMLImageElement)) return;
      if (img.dataset.noFallback !== undefined || img.dataset.fallbackApplied) return;
      if (img.src.endsWith(NO_IMAGE_SRC)) return;
      img.dataset.fallbackApplied = "1";
      img.dataset.originalSrc = img.currentSrc || img.src;
      img.removeAttribute("srcset");
      img.src = NO_IMAGE_SRC;
      img.title = img.title || "Görsel yüklenemedi";
    };
    // error olayı kabarcıklanmaz → yakalama (capture) aşamasında dinlenir.
    document.addEventListener("error", onError, true);
    // Dinleyici kurulmadan önce kırılmış görseller (sunucudan gelen ilk boyama).
    document.querySelectorAll("img").forEach((img) => {
      if (img.complete && img.naturalWidth === 0 && img.src && !img.src.startsWith("data:")) img.dispatchEvent(new Event("error"));
    });
    return () => document.removeEventListener("error", onError, true);
  }, []);
  return null;
}
