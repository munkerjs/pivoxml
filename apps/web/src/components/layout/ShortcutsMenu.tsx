"use client";
// Üst çubuk "Kısayollar": 2 sütunlu ikonlu kısayol kutuları; kullanıcı ekler (menüdeki tüm sayfalardan, aranabilir),
// kaldırır, sıralar, varsayılana döner. Tercih tarayıcıda (localStorage). v1 + v2 üst çubuğunda.
import * as React from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, LayoutGrid, Pencil, Plus, RotateCcw, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { appNav, type NavItem } from "./nav-data";

const KEY = "velocity:shortcuts";
/** Kullanıcının daha önce gördüğü menü sayfaları — yeni geliştirilen sayfa ekleme listesinde "Yeni" etiketiyle çıkar. */
const SEEN_KEY = "velocity:shortcuts:seen";
const MAX = 12;
const DEFAULTS = ["/channels/orders", "/msc/sold", "/publish", "/feeds", "/pricing-rules", "/channels"];
type Entry = { item: NavItem; group: string };
const norm = (s: string) => s.toLocaleLowerCase("tr-TR");

/** Menüdeki tüm sayfalar (grup adıyla) — portal öğeleri yalnız portal açıksa. */
function catalog(portalEnabled: boolean): Entry[] {
  return appNav.flatMap((g) => (g.href
    ? [{ item: { label: g.label, href: g.href, icon: g.icon }, group: "Ana menü" }]
    : g.items.filter((i) => portalEnabled || !i.portal).map((i) => ({ item: i, group: g.label }))));
}

export function ShortcutsMenu({ portalEnabled = false, triggerClassName }: { portalEnabled?: boolean; triggerClassName?: string }) {
  const all = React.useMemo(() => catalog(portalEnabled), [portalEnabled]);
  const byHref = React.useMemo(() => new Map(all.map((e) => [e.item.href, e])), [all]);
  const [hrefs, setHrefs] = React.useState<string[]>(DEFAULTS);
  const [open, setOpen] = React.useState(false);
  const [edit, setEdit] = React.useState(false);
  const [adding, setAdding] = React.useState(false);
  const [q, setQ] = React.useState("");
  const [seen, setSeen] = React.useState<Set<string> | null>(null);
  const ref = React.useRef<HTMLDivElement>(null);
  // İlk kullanımda tüm mevcut sayfalar "görülmüş" sayılır; sonradan menüye eklenen sayfalar "Yeni" görünür.
  React.useEffect(() => {
    try {
      const raw = localStorage.getItem(SEEN_KEY);
      if (raw) setSeen(new Set(JSON.parse(raw) as string[]));
      else { const s = all.map((e) => e.item.href); localStorage.setItem(SEEN_KEY, JSON.stringify(s)); setSeen(new Set(s)); }
    } catch { setSeen(new Set(all.map((e) => e.item.href))); }
  }, [all]);
  const newCount = seen ? all.filter((e) => !seen.has(e.item.href) && !hrefs.includes(e.item.href)).length : 0;
  const markSeen = () => { const s = all.map((e) => e.item.href); setSeen(new Set(s)); try { localStorage.setItem(SEEN_KEY, JSON.stringify(s)); } catch { /* yoksay */ } };

  React.useEffect(() => {
    try { const raw = localStorage.getItem(KEY); if (raw) setHrefs((JSON.parse(raw) as string[]).filter((h) => typeof h === "string")); } catch { /* yoksay */ }
  }, []);
  const save = (next: string[]) => { setHrefs(next); try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* yoksay */ } };
  React.useEffect(() => {
    if (!open) { setEdit(false); setAdding(false); setQ(""); return; }
    const onDown = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown); document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);

  const items = hrefs.map((h) => byHref.get(h)).filter((e): e is Entry => !!e);
  const move = (i: number, d: -1 | 1) => { const n = [...items.map((e) => e.item.href)]; const j = i + d; if (j < 0 || j >= n.length) return; [n[i], n[j]] = [n[j], n[i]]; save(n); };
  const qn = norm(q.trim());
  // Yeni sayfalar listenin başında.
  const isNew = (h: string) => !!seen && !seen.has(h);
  const candidates = all.filter((e) => !hrefs.includes(e.item.href) && (!qn || norm(e.item.label).includes(qn) || norm(e.group).includes(qn)))
    .sort((a, b) => Number(isNew(b.item.href)) - Number(isNew(a.item.href)));

  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label="Kısayollar" title="Kısayollar"
        className={cn("grid size-8 place-items-center rounded-md", triggerClassName)}>
        <LayoutGrid className="size-[18px]" />
      </button>
      {open && (
        <div className="absolute right-0 top-full z-50 mt-2 w-[340px] max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-xl">
          <div className="flex items-center gap-1 border-b px-4 py-3">
            <span className="flex-1 text-[15px] font-semibold">{adding ? "Kısayol ekle" : "Kısayollar"}</span>
            {adding ? (
              <button type="button" onClick={() => { setAdding(false); setQ(""); markSeen(); }} className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted" title="Geri"><ArrowLeft className="size-4" /></button>
            ) : (
              <>
                {edit && <button type="button" onClick={() => save(DEFAULTS)} className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted" title="Varsayılana dön"><RotateCcw className="size-4" /></button>}
                <button type="button" onClick={() => setEdit((e) => !e)} className={cn("grid size-8 place-items-center rounded-md hover:bg-muted", edit ? "text-brand" : "text-muted-foreground")} title={edit ? "Bitti" : "Düzenle"}>
                  {edit ? <Check className="size-4" /> : <Pencil className="size-4" />}
                </button>
                <button type="button" disabled={items.length >= MAX} onClick={() => setAdding(true)} className="relative grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted disabled:opacity-40" title={items.length >= MAX ? `En fazla ${MAX} kısayol` : newCount ? `Kısayol ekle — ${newCount} yeni sayfa` : "Kısayol ekle"}>
                  <Plus className="size-4" />{newCount > 0 && <span className="absolute top-1 right-1 size-2 rounded-full bg-brand" />}
                </button>
              </>
            )}
          </div>

          {adding ? (
            <div className="space-y-2 p-3">
              <div className="relative">
                <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
                <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Sayfa ara…" className="h-9 w-full rounded-md border border-input bg-transparent pr-2 pl-8 text-sm outline-none focus:border-[var(--link)]" />
              </div>
              <ul className="max-h-80 overflow-y-auto">
                {candidates.map((e) => {
                  const Icon = e.item.icon;
                  return (
                    <li key={e.item.href}>
                      <button type="button" onClick={() => { save([...hrefs, e.item.href].slice(0, MAX)); setAdding(false); setQ(""); markSeen(); }}
                        className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted">
                        <Icon className="size-4 shrink-0 text-muted-foreground" />
                        <span className="flex-1 truncate">{e.item.label}</span>
                        {isNew(e.item.href) && <span className="rounded bg-brand px-1.5 text-[10px] font-semibold text-white">Yeni</span>}
                        <span className="truncate text-[11px] text-muted-foreground">{e.group}</span>
                        <Plus className="size-3.5 shrink-0 text-muted-foreground" />
                      </button>
                    </li>
                  );
                })}
                {!candidates.length && <li className="px-2 py-6 text-center text-sm text-muted-foreground">Eklenecek sayfa yok.</li>}
              </ul>
            </div>
          ) : items.length ? (
            <div className="grid grid-cols-2">
              {items.map((e, i) => {
                const Icon = e.item.icon;
                const tile = (
                  <>
                    <span className="mx-auto mb-2 grid size-12 place-items-center rounded-full bg-muted text-muted-foreground transition-colors group-hover:bg-brand-soft group-hover:text-brand-strong"><Icon className="size-5" /></span>
                    <span className="block truncate text-sm font-semibold">{e.item.label}</span>
                    <span className="block truncate text-xs text-muted-foreground">{e.group}</span>
                  </>
                );
                const cell = cn("group relative block border-b px-3 py-4 text-center", i % 2 === 0 && "border-r");
                return edit ? (
                  <div key={e.item.href} className={cn(cell, "bg-muted/30")}>
                    {tile}
                    <button type="button" onClick={() => save(hrefs.filter((h) => h !== e.item.href))} className="absolute top-1.5 right-1.5 grid size-6 place-items-center rounded-full bg-background text-muted-foreground shadow-sm hover:text-destructive" title="Kaldır"><X className="size-3.5" /></button>
                    <div className="mt-2 flex justify-center gap-1">
                      <button type="button" disabled={i === 0} onClick={() => move(i, -1)} className="grid size-6 place-items-center rounded border bg-background text-muted-foreground disabled:opacity-30" title="Öne al"><ArrowLeft className="size-3" /></button>
                      <button type="button" disabled={i === items.length - 1} onClick={() => move(i, 1)} className="grid size-6 place-items-center rounded border bg-background text-muted-foreground disabled:opacity-30" title="Sona al"><ArrowRight className="size-3" /></button>
                    </div>
                  </div>
                ) : (
                  <Link key={e.item.href} href={e.item.href} onClick={() => setOpen(false)} className={cn(cell, "hover:bg-muted/40")}>{tile}</Link>
                );
              })}
            </div>
          ) : (
            <div className="px-4 py-8 text-center text-sm text-muted-foreground">
              Kısayol yok.<button type="button" onClick={() => setAdding(true)} className="ml-1 font-medium text-[var(--link)] hover:underline">Ekle</button>
            </div>
          )}
          {!adding && <p className="px-4 py-2 text-[11px] text-muted-foreground">{edit ? "Kaldır (×), sırala (← →) ya da varsayılana dön (↺)." : "Kalemle düzenle, + ile menüdeki herhangi bir sayfayı ekle — menüye yeni eklenen sayfalar listede otomatik “Yeni” olarak çıkar."}</p>}
        </div>
      )}
    </div>
  );
}
