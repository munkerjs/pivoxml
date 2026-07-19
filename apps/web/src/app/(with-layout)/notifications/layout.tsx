import type { ReactNode } from "react";

// Sayfa "use client" olduğu için metadata export edemez → başlığı layout'tan veriyoruz.
export const metadata = { title: "Bildirimler" };

export default function NotificationsLayout({ children }: { children: ReactNode }) {
  return children;
}
