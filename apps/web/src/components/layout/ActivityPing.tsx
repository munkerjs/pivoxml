"use client";
// Aktif oturum izi: rota değiştikçe (en fazla 30 sn'de bir) sunucuya ping atar.
import React from "react";
import { usePathname } from "next/navigation";
import { pingActivity } from "@/app/(with-layout)/activityActions";

export function ActivityPing() {
  const pathname = usePathname() ?? "";
  const last = React.useRef(0);

  React.useEffect(() => {
    const now = Date.now();
    if (now - last.current < 30_000 && last.current !== 0) return;
    last.current = now;
    pingActivity(pathname).catch(() => {});
  }, [pathname]);

  return null;
}
