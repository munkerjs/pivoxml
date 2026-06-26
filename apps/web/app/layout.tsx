import type { ReactNode } from "react";
import "./globals.css";

export const metadata = { title: "Velocity", description: "Multi-supplier e-commerce orchestration" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="tr">
      <body>{children}</body>
    </html>
  );
}
