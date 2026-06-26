"use client";

import React from "react";
import { SessionProvider } from "next-auth/react";
import { Providers } from "@/providers";
import { Toaster } from "react-hot-toast";

export default function ClientProviders({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <SessionProvider>
      <Providers>
        {children}
        <Toaster position="top-right" />
      </Providers>
    </SessionProvider>
  );
}
