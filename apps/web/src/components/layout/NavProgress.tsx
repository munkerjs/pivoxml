"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";

/** Programatik geçişlerde (router.push) çubuğu başlatmak için: window.dispatchEvent(new Event(NAV_START_EVENT)). */
export const NAV_START_EVENT = "velocity:nav-start";

/** Sayfa geçiş geri bildirimi (v1 + v2):
 *  - İç linke tıklanınca başlar; hızlı geçişte yanıp sönmesin diye 120 ms sonra 3px marka renkli çubuk görünür ve
 *    %90'a doğru yavaşça dolar; geçiş bitince (yol VEYA sorgu değişince) %100'e tamamlanıp kaybolur.
 *  - 700 ms'yi aşarsa üst ortada "Yükleniyor…" hapı.
 *  - Harici link / yeni sekme / indirme / aynı adres / hash atlanır; güvenlik zaman aşımıyla takılı kalmaz. */
export function NavProgress() {
  const pathname = usePathname();
  const search = useSearchParams();
  const routeKey = `${pathname}?${search?.toString() ?? ""}`;
  const [phase, setPhase] = useState<"idle" | "loading" | "done">("idle");
  const [progress, setProgress] = useState(0);
  const [slow, setSlow] = useState(false);
  const t = useRef<{ show?: ReturnType<typeof setTimeout>; slow?: ReturnType<typeof setTimeout>; safety?: ReturnType<typeof setTimeout>; trickle?: ReturnType<typeof setInterval>; hide?: ReturnType<typeof setTimeout> }>({});
  const pending = useRef(false);

  const clearAll = () => {
    const x = t.current;
    if (x.show) clearTimeout(x.show); if (x.slow) clearTimeout(x.slow); if (x.safety) clearTimeout(x.safety);
    if (x.trickle) clearInterval(x.trickle); if (x.hide) clearTimeout(x.hide);
    t.current = {};
  };
  const finish = useCallback(() => {
    if (!pending.current) return;
    pending.current = false;
    const shown = !!t.current.trickle;
    clearAll();
    setSlow(false);
    if (!shown) { setPhase("idle"); setProgress(0); return; } // çubuk hiç görünmeden bitti
    setProgress(100); setPhase("done");
    t.current.hide = setTimeout(() => { setPhase("idle"); setProgress(0); }, 350);
  }, []);
  const start = useCallback(() => {
    if (pending.current) return;
    pending.current = true;
    clearAll();
    t.current.show = setTimeout(() => {
      setPhase("loading"); setProgress(8);
      t.current.trickle = setInterval(() => setProgress((p) => (p < 90 ? p + (90 - p) * 0.07 + 0.3 : p)), 250);
    }, 120);
    t.current.slow = setTimeout(() => setSlow(true), 700);
    t.current.safety = setTimeout(finish, 15000); // geçiş iptal/aynı segment → takılı kalmasın
  }, [finish]);

  // Yol ya da sorgu değişti → geçiş tamamlandı.
  useEffect(() => { finish(); }, [routeKey, finish]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement | null)?.closest?.("a");
      if (!a) return;
      const href = a.getAttribute("href");
      if (!href || href.startsWith("#") || a.target === "_blank" || a.hasAttribute("download")) return;
      try {
        const u = new URL(href, window.location.href);
        if (u.origin !== window.location.origin) return;
        if (u.pathname === window.location.pathname && u.search === window.location.search) return;
        if (u.pathname.startsWith("/api/")) return; // dosya/indirme uçları sayfa geçişi değil
      } catch { return; }
      start();
    };
    const onStart = () => start();
    document.addEventListener("click", onClick, true);
    window.addEventListener(NAV_START_EVENT, onStart);
    window.addEventListener("popstate", onStart);
    return () => { document.removeEventListener("click", onClick, true); window.removeEventListener(NAV_START_EVENT, onStart); window.removeEventListener("popstate", onStart); clearAll(); };
  }, [start]);

  if (phase === "idle") return null;
  return (
    <>
      <div className="pointer-events-none fixed inset-x-0 top-0 z-[200] h-[3px]" aria-hidden>
        <div className="h-full rounded-r-full bg-brand shadow-[0_0_8px_var(--brand)] transition-[width,opacity] duration-200 ease-out"
          style={{ width: `${progress}%`, opacity: phase === "done" ? 0 : 1, transitionDuration: phase === "done" ? "300ms" : undefined }} />
      </div>
      {slow && phase === "loading" && (
        <div role="status" aria-live="polite" className="pointer-events-none fixed top-14 left-1/2 z-[200] -translate-x-1/2 animate-in fade-in slide-in-from-top-1">
          <span className="inline-flex items-center gap-2 rounded-full border bg-popover px-3 py-1.5 text-[13px] font-medium text-popover-foreground shadow-lg">
            <Loader2 className="size-3.5 animate-spin text-brand" /> Yükleniyor…
          </span>
        </div>
      )}
    </>
  );
}
