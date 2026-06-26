import ClientProviders from "@/components/ClientProviders";
import { Metadata } from "next";
import React from "react";
// import { hkGrotesk } from '@/config/fonts';
import "../assets/scss/themes.scss";
// ApexCharts default styles
import "apexcharts/dist/apexcharts.css";
// Swiper styles
import "swiper/css";
import "swiper/css/navigation";
import "swiper/css/pagination";
import "react-toastify/dist/ReactToastify.css";

export const metadata: Metadata = {
  title: "Velocity",
  description: "Çok tedarikçili e-ticaret orkestrasyon platformu",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    // Fixed product theme: Classic skin, Horizontal layout, light mode. Setting
    // these statically here applies the Velzon theme CSS variables (incl. the
    // Poppins font) on EVERY page — public, auth, and panel — from first paint,
    // independent of the Redux Layout component (which only mounts in the panel).
    <html
      lang="tr"
      suppressHydrationWarning
      data-qb-installed="true"
      data-layout="horizontal"
      data-theme="classic"
      data-bs-theme="light"
      data-topbar="dark"
    >
      <head>
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Poppins:wght@300;400;500;600;700&display=swap" />
      </head>
      <body suppressHydrationWarning={true}>
        <ClientProviders>{children}</ClientProviders>
      </body>
    </html>
  );
}
