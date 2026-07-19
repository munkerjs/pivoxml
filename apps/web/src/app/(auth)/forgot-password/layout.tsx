import type { ReactNode } from "react";

// Sayfa "use client" olduğu için metadata export edemez → başlığı layout'tan veriyoruz.
export const metadata = { title: "Şifremi Unuttum" };

export default function ForgotPasswordLayout({ children }: { children: ReactNode }) {
  return children;
}
