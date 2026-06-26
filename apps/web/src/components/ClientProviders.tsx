"use client";

import React from "react";
import { SessionProvider } from "next-auth/react";
import { ToastContainer } from "react-toastify";
import { Providers } from "@/providers";

export default function ClientProviders({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <Providers>
        {children}
        <ToastContainer position="top-right" autoClose={3000} newestOnTop />
      </Providers>
    </SessionProvider>
  );
}
