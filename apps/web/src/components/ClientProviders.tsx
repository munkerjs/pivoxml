"use client";

import type { ReactNode } from "react";
import { SessionProvider } from "next-auth/react";
import { ThemeProvider } from "next-themes";

/** defaultTheme: platform varsayılan görünüm modu (Yönetim > Tema); kullanıcı seçimi tarayıcıda saklanır ve önceliklidir. */
export default function ClientProviders({ children, defaultTheme = "light" }: { children: ReactNode; defaultTheme?: "light" | "dark" | "system" }) {
  return (
    <SessionProvider>
      <ThemeProvider attribute="class" defaultTheme={defaultTheme} enableSystem={defaultTheme === "system"} disableTransitionOnChange>
        {children}
      </ThemeProvider>
    </SessionProvider>
  );
}
