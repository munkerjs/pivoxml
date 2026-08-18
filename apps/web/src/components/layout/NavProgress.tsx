"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

/** Sayfa geçişi ince üst çubuğu. App Router'da geçiş 4-5 sn sürebiliyor ve tıklama "tepkisiz" hissettiriyordu.
 *  İç bir link'e TIKLANIR tıklanmaz çubuk belirir (anında geri bildirim); pathname değişince (geçiş bitti) kaybolur.
 *  Harici link / yeni sekme / indirme / aynı sayfa / hash atlanır. Güvenlik zaman aşımıyla takılı kalmaz. */
export function NavProgress() {
  const pathname = usePathname();
  const [active, setActive] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // pathname değişti → geçiş tamamlandı, çubuğu kapat.
  useEffect(() => {
    setActive(false);
    if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
  }, [pathname]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement | null)?.closest?.("a");
      if (!a) return;
      const href = a.getAttribute("href");
      if (!href || href.startsWith("#") || a.target === "_blank" || a.hasAttribute("download")) return;
      try {
        const u = new URL(href, window.location.href);
        if (u.origin !== window.location.origin) return;            // dış link
        if (u.pathname === window.location.pathname && u.search === window.location.search) return; // aynı sayfa
      } catch { return; }
      setActive(true);
      // Güvenlik ağı: pathname bir şekilde değişmezse (iptal/aynı segment) 8 sn sonra gizle.
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setActive(false), 8000);
    };
    document.addEventListener("click", onClick, true);
    return () => { document.removeEventListener("click", onClick, true); if (timerRef.current) clearTimeout(timerRef.current); };
  }, []);

  if (!active) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[200] h-0.5 overflow-hidden bg-primary/15" aria-hidden>
      <div className="h-full w-2/5 rounded-full bg-primary [animation:vt-navbar_1.1s_ease-in-out_infinite]" />
      <style>{`@keyframes vt-navbar{0%{transform:translateX(-100%)}50%{transform:translateX(120%)}100%{transform:translateX(260%)}}`}</style>
    </div>
  );
}
