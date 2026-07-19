import type { ReactNode } from "react";

// Sayfa "use client" olduğu için metadata export edemez → başlığı yanı sıra layout'tan veriyoruz.
export const metadata = { title: "Kullanıcılar" };

export default function UsersLayout({ children }: { children: ReactNode }) {
  return children;
}
