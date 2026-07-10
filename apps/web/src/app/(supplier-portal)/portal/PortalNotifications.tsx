"use client";
import React from "react";
import Link from "next/link";
import { Bell, CheckCheck, Volume2, VolumeX } from "lucide-react";
import type { NotificationRow } from "@velocity/db";
import { myNotifications, markNotif, markAllNotifs } from "./notifActions";

const LEVEL_DOT: Record<string, string> = { info: "bg-sky-500", success: "bg-emerald-500", warning: "bg-amber-500", error: "bg-red-500" };

/** Yeni bildirim geldiğinde kısa bir "bip" çalar (Web Audio, dosya gerektirmez). */
function beep() {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AC();
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = "sine"; o.frequency.value = 880;
    o.connect(g); g.connect(ctx.destination);
    g.gain.setValueAtTime(0.001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.3, ctx.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    o.start(); o.stop(ctx.currentTime + 0.36);
    o.onended = () => ctx.close();
  } catch { /* ses engellenebilir */ }
}

const fmtTime = (d: Date | string) => new Date(d).toLocaleString("tr-TR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export function PortalNotifications() {
  const [open, setOpen] = React.useState(false);
  const [rows, setRows] = React.useState<NotificationRow[]>([]);
  const [unread, setUnread] = React.useState(0);
  const [sound, setSound] = React.useState(true);
  const prev = React.useRef<number | null>(null);
  const soundRef = React.useRef(true);
  soundRef.current = sound;

  const load = React.useCallback(async (playIfNew: boolean) => {
    const r = await myNotifications();
    setRows(r.rows); setUnread(r.unread);
    if (playIfNew && prev.current !== null && r.unread > prev.current && soundRef.current) beep();
    prev.current = r.unread;
  }, []);

  React.useEffect(() => {
    void load(false);
    const t = setInterval(() => void load(true), 20000); // 20 sn'de bir yokla
    return () => clearInterval(t);
  }, [load]);

  React.useEffect(() => {
    if (typeof localStorage !== "undefined") setSound(localStorage.getItem("portalSound") !== "0");
  }, []);
  const toggleSound = () => { setSound((s) => { const n = !s; try { localStorage.setItem("portalSound", n ? "1" : "0"); } catch { /* */ } return n; }); };

  const openItem = async (n: NotificationRow) => {
    if (!n.read) { await markNotif(n.id); void load(false); }
  };
  const markAll = async () => { await markAllNotifs(); void load(false); };

  return (
    <div className="relative">
      <button onClick={() => { setOpen((o) => !o); if (!open) void load(false); }} className="relative flex size-9 items-center justify-center rounded-md text-muted-foreground hover:bg-accent" aria-label="Bildirimler">
        <Bell className="size-5" />
        {unread > 0 && <span className="absolute -right-0.5 -top-0.5 flex min-w-[18px] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold text-white">{unread > 99 ? "99+" : unread}</span>}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-50 mt-1 w-[min(92vw,22rem)] overflow-hidden rounded-lg border bg-popover shadow-xl">
            <div className="flex items-center justify-between border-b px-3 py-2">
              <span className="text-sm font-semibold">Bildirimler {unread > 0 && <span className="text-muted-foreground">({unread})</span>}</span>
              <div className="flex items-center gap-1">
                <button onClick={toggleSound} title={sound ? "Sesi kapat" : "Sesi aç"} className="rounded p-1 text-muted-foreground hover:bg-accent">{sound ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}</button>
                {unread > 0 && <button onClick={markAll} title="Tümünü okundu yap" className="rounded p-1 text-muted-foreground hover:bg-accent"><CheckCheck className="size-4" /></button>}
              </div>
            </div>
            <div className="max-h-[70vh] overflow-y-auto">
              {rows.length === 0 ? (
                <p className="px-3 py-8 text-center text-sm text-muted-foreground">Bildirim yok.</p>
              ) : rows.map((n) => {
                const body = (
                  <div className={`flex gap-2 px-3 py-2.5 ${n.read ? "" : "bg-primary/5"}`}>
                    <span className={`mt-1 size-2 shrink-0 rounded-full ${LEVEL_DOT[n.level] ?? "bg-muted-foreground"}`} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-medium">{n.title}</span>
                        <span className="shrink-0 text-[11px] text-muted-foreground">{fmtTime(n.createdAt)}</span>
                      </div>
                      {n.body && <p className="text-xs text-muted-foreground">{n.body}</p>}
                    </div>
                  </div>
                );
                return n.link ? (
                  <Link key={n.id} href={n.link} onClick={() => { void openItem(n); setOpen(false); }} className="block border-b last:border-0 hover:bg-accent/50">{body}</Link>
                ) : (
                  <button key={n.id} onClick={() => void openItem(n)} className="block w-full border-b text-left last:border-0 hover:bg-accent/50">{body}</button>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
