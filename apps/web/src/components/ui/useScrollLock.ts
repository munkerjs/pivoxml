"use client";
import { useEffect } from "react";
let locks = 0;
let savedBody = "", savedHtml = "";
export function useScrollLock(open: boolean) {
  useEffect(() => {
    if (!open) return;
    if (locks++ === 0) {
      savedBody = document.body.style.overflow;
      savedHtml = document.documentElement.style.overflow;
      document.body.style.overflow = "hidden";
      document.documentElement.style.overflow = "hidden";
    }
    return () => {
      if (--locks === 0) {
        document.body.style.overflow = savedBody;
        document.documentElement.style.overflow = savedHtml;
      }
    };
  }, [open]);
}
