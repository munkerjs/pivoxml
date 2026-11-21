"use client";
// Panel v2 kabuğu (PivoSEO deseni): 48px lacivert üst çubuk (logo · sayfa yolu · ⌘K arama · tema · bildirim · hesap)
// + 220px açık mavi daraltılabilir kenar menü (menüde ara, katlanır gruplar, ⌘B) + tuval zemini. Menü/başlık/rozet
// mantığı v1 ile ortak (useShellModel); sayfalar aynı.
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signOut } from "next-auth/react";
import {
  ArrowLeft, ChevronDown, ChevronRight, ChevronsDownUp, CornerDownLeft, Loader2, LogOut, Menu, PanelLeftOpen, Rows3, Search, ShieldCheck, Undo2, X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { NotificationBell } from "@/components/layout/notification-bell";
import type { NavGroup, NavItem } from "@/components/layout/nav-data";
import { NavProgress } from "./NavProgress";
import { useShellModel, type AppBrand } from "./app-shell";
import { switchUi, switchDensity } from "./ui-version";
import { ShortcutsMenu } from "./ShortcutsMenu";
import { NAV_START_EVENT } from "./NavProgress";
import { quickSearchAction } from "@/lib/search/actions";
import type { ProductSearchHit } from "@velocity/db";

const COLLAPSE_KEY = "velocity:v2:sidebar-collapsed";
// Grup aç/kapa tercihleri: { "Ürünler": true, "Müşteriler": false } — yalnız kullanıcının AÇIKÇA seçtikleri.
// Seçim yapılmamış grupta varsayılan: aktif sayfanın grubu açık, diğerleri kapalı. (Eski anahtar "sidebar-open"
// aktif grubu da kalıcı yazdığı için kapatılan grup yenileyince geri açılıyordu.)
const OPEN_KEY = "velocity:v2:sidebar-groups";
const norm = (s: string) => s.toLocaleLowerCase("tr-TR");

export function AppShellV2({ children, navCounts, brand, portalEnabled, density = "compact" }: {
  children: React.ReactNode; navCounts?: Record<string, number>; brand?: AppBrand; portalEnabled?: boolean; density?: "compact" | "comfortable";
}) {
  const m = useShellModel({ navCounts, brand, portalEnabled });
  const [collapsed, setCollapsed] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [cmdOpen, setCmdOpen] = React.useState(false);
  // "Tümünü kapat": her basışta artan sayaç → SideNav açık grupları kapatır.
  const [closeAllSignal, setCloseAllSignal] = React.useState(0);
  React.useEffect(() => { try { setCollapsed(localStorage.getItem(COLLAPSE_KEY) === "1"); } catch { /* yoksay */ } }, []);
  const toggleCollapsed = React.useCallback(() => setCollapsed((c) => { try { localStorage.setItem(COLLAPSE_KEY, c ? "0" : "1"); } catch { /* yoksay */ } return !c; }), []);
  // Kısayollar: ⌘K / Ctrl+K komut araması, ⌘B / Ctrl+B kenar menüyü daralt.
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      const k = e.key.toLowerCase();
      if (k === "k") { e.preventDefault(); setCmdOpen((o) => !o); }
      else if (k === "b") { e.preventDefault(); toggleCollapsed(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggleCollapsed]);
  React.useEffect(() => { setMobileOpen(false); }, [m.pathname]);

  const homeHref = m.inAdmin ? "/admin" : "/dashboard";
  const sideW = collapsed ? "md:w-14" : "md:w-[220px]";
  const contentPad = collapsed ? "md:pl-14" : "md:pl-[220px]";

  return (
    <div data-shell="v2" className="min-h-screen bg-canvas text-foreground">
      <NavProgress />
      <a href="#v2-main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[300] focus:rounded focus:bg-background focus:px-3 focus:py-2">İçeriğe geç</a>

      {/* ── Üst çubuk ── */}
      <header className="fixed inset-x-0 top-0 z-40 flex h-12 items-center gap-2 border-b border-topbar-border bg-topbar px-2 text-topbar-foreground md:px-3">
        <button type="button" onClick={() => (window.matchMedia("(min-width: 768px)").matches ? toggleCollapsed() : setMobileOpen(true))}
          className="grid size-8 place-items-center rounded-md text-topbar-muted hover:bg-topbar-hover hover:text-topbar-foreground focus-visible:outline-2 focus-visible:outline-white/60"
          title="Menüyü daralt/aç (⌘B)" aria-label="Menü">
          <Menu className="size-[18px]" />
        </button>
        <Link href={homeHref} className="flex min-w-0 items-center gap-2 rounded-md px-1 font-semibold text-topbar-foreground">
          {brand?.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- ayarlardan gelen harici URL
            <img src={brand.logoUrl} alt={m.brandName} className="h-7 max-w-[150px] rounded bg-white object-contain px-1.5 py-0.5" />
          ) : (
            <>
              <span className="grid size-6 shrink-0 place-items-center rounded-md bg-brand text-[13px] font-bold text-white">{m.brandName[0]?.toUpperCase() ?? "V"}</span>
              <span className="hidden truncate text-[14px] sm:inline">{m.brandName}</span>
            </>
          )}
        </Link>
        {m.title !== m.brandName && (
          <span className="hidden min-w-0 items-center gap-1 truncate text-[13px] text-topbar-muted lg:flex">
            <ChevronRight className="size-3.5 shrink-0" /><span className="truncate">{m.title}</span>
          </span>
        )}

        <button type="button" onClick={() => setCmdOpen(true)}
          className="mx-auto hidden h-8 w-full max-w-md items-center gap-2 rounded-md border border-topbar-border bg-topbar-input px-2.5 text-left text-[13px] text-topbar-muted hover:text-topbar-foreground focus-visible:outline-2 focus-visible:outline-white/60 sm:flex">
          <Search className="size-4 shrink-0" />
          <span className="flex-1 truncate">Ürün ara (ad, SKU, barkod) veya sayfaya git…</span>
          <kbd className="rounded border border-topbar-border px-1.5 font-sans text-[11px]">⌘K</kbd>
        </button>
        <button type="button" onClick={() => setCmdOpen(true)} className="ml-auto grid size-8 place-items-center rounded-md text-topbar-muted hover:bg-topbar-hover sm:hidden" aria-label="Ara"><Search className="size-[18px]" /></button>

        {/* Kısayollar: topbar düğme stilinin ([&_button]) dışında — panel içi düğmeler etkilenmesin. */}
        <ShortcutsMenu portalEnabled={portalEnabled} triggerClassName="text-topbar-muted hover:bg-topbar-hover hover:text-topbar-foreground" />
        <div className="flex items-center gap-1 sm:ml-0 [&_button]:text-topbar-muted [&_button:hover]:bg-topbar-hover [&_button:hover]:text-topbar-foreground [&_a]:text-topbar-muted">
          {m.user?.isPlatformAdmin && (
            <Link href={m.inAdmin ? "/dashboard" : "/admin"} className="hidden h-8 items-center gap-1.5 rounded-md px-2 text-[13px] hover:bg-topbar-hover hover:!text-topbar-foreground md:flex">
              {m.inAdmin ? <ArrowLeft className="size-4" /> : <ShieldCheck className="size-4" />}{m.inAdmin ? "Panele dön" : "Yönetim"}
            </Link>
          )}
          <button type="button" onClick={() => switchUi("v1")} className="hidden h-8 items-center gap-1.5 rounded-md px-2 text-[13px] md:flex" title="Eski panel tasarımına dön">
            <Undo2 className="size-4" /> Eski tasarım
          </button>
          <NotificationBell />
          <ThemeToggle />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className="ml-1 grid size-8 place-items-center rounded-full" aria-label="Hesap menüsü">
                <span className="grid size-7 place-items-center rounded-full bg-brand text-[12px] font-semibold !text-white">{m.initials}</span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuLabel className="truncate">{m.email}<span className="block text-xs font-normal text-muted-foreground">{m.role || "—"}</span></DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild><Link href="/settings">Hesap Bilgileri</Link></DropdownMenuItem>
              <DropdownMenuItem asChild><Link href="/settings?tab=abonelik">Abonelik & Yükseltme</Link></DropdownMenuItem>
              <DropdownMenuItem asChild><Link href="/settings?tab=satinalimlar">Satın Alımlar</Link></DropdownMenuItem>
              <DropdownMenuItem asChild><Link href="/settings?tab=iletisim">İletişim & Bildirim Tercihleri</Link></DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => switchDensity(density === "compact" ? "comfortable" : "compact")}>
                <Rows3 className="size-4" /> Yoğunluk: {density === "compact" ? "Sıkı → Rahat yap" : "Rahat → Sıkı yap"}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => switchUi("v1")}><Undo2 className="size-4" /> Eski tasarıma dön</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onClick={() => signOut({ callbackUrl: "/login" })}><LogOut className="size-4" /> Çıkış</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      {/* ── Kenar menü (masaüstü) ── */}
      <aside className={cn("fixed bottom-0 left-0 top-12 z-30 hidden flex-col border-r border-sidebar-border bg-sidebar transition-[width] duration-200 md:flex", sideW)}>
        <div className="min-h-0 flex-1">
          <SideNav groups={m.groups} activeHref={m.activeHref} counts={m.inAdmin ? undefined : m.counts} collapsed={collapsed} closeAllSignal={closeAllSignal} onExpand={() => { if (collapsed) toggleCollapsed(); }} />
        </div>
        {/* Alt şerit menünün ALTINDA ayrı satır (eskiden üstüne biniyordu → "Siteler" ile çakışıyordu). */}
        <div className={cn("shrink-0 border-t border-sidebar-border bg-sidebar p-2", collapsed && "flex justify-center")}>
          {collapsed ? (
            <button type="button" onClick={toggleCollapsed} title="Menüyü genişlet (⌘B)" aria-label="Menüyü genişlet"
              className="grid size-8 place-items-center rounded-md text-sidebar-foreground/60 hover:bg-sidebar-accent hover:text-sidebar-foreground">
              <PanelLeftOpen className="size-4" />
            </button>
          ) : (
            <CloseAllButton onClick={() => setCloseAllSignal((n) => n + 1)} />
          )}
        </div>
      </aside>

      {/* ── Kenar menü (mobil çekmece) ── */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-[280px] max-w-[85vw] flex-col border-r border-sidebar-border bg-sidebar">
            <div className="flex h-12 shrink-0 items-center justify-between border-b border-sidebar-border px-3">
              <span className="text-[13px] font-semibold text-sidebar-foreground">Menü</span>
              <button type="button" onClick={() => setMobileOpen(false)} className="grid size-8 place-items-center rounded-md hover:bg-sidebar-accent" aria-label="Kapat"><X className="size-4" /></button>
            </div>
            <div className="min-h-0 flex-1">
              <SideNav groups={m.groups} activeHref={m.activeHref} counts={m.inAdmin ? undefined : m.counts} collapsed={false} closeAllSignal={closeAllSignal} onExpand={() => {}} />
            </div>
            <div className="shrink-0 border-t border-sidebar-border bg-sidebar p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
              <CloseAllButton onClick={() => setCloseAllSignal((n) => n + 1)} />
            </div>
          </aside>
        </div>
      )}

      <div className={cn("pt-12 transition-[padding] duration-200", contentPad)}>
        <main id="v2-main" className="min-w-0 px-3 py-3 md:px-5 md:py-4">
          {/* Geçiş yüzeyi: v1 sayfaları beyaz zemine göre tasarlandı → v2 tuvalinde beyaz, kenarlıklı bir yüzey içinde
              açılır. v2 desenine taşınan sayfa kökünde data-v2-page kullanır → yüzey kalkar (tuval + Panel'ler). */}
          <div data-v2-surface className="min-h-[calc(100dvh-5rem)] min-w-0 rounded-lg border bg-card p-3 md:p-5">{children}</div>
        </main>
      </div>

      <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} groups={m.groups} />
    </div>
  );
}

function CloseAllButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} title="Açık menü gruplarının hepsini kapat"
      className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-[12px] text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground">
      <ChevronsDownUp className="size-4 shrink-0" /> Tümünü kapat
    </button>
  );
}

type GroupPrefs = Record<string, boolean>;
const readPrefs = (): GroupPrefs => {
  try {
    const v = JSON.parse(localStorage.getItem(OPEN_KEY) ?? "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? (v as GroupPrefs) : {};
  } catch { return {}; }
};
const writePrefs = (p: GroupPrefs) => { try { localStorage.setItem(OPEN_KEY, JSON.stringify(p)); } catch { /* yoksay */ } };

// ── Kenar menü ─────────────────────────────────────────────────────────────────
function SideNav({ groups, activeHref, counts, collapsed, closeAllSignal, onExpand }: {
  groups: NavGroup[]; activeHref: string | null; counts?: Record<string, number>; collapsed: boolean; closeAllSignal: number; onExpand: () => void;
}) {
  const [q, setQ] = React.useState("");
  const activeGroup = groups.find((g) => !g.href && g.items.some((i) => i.href === activeHref))?.label ?? null;
  // Kullanıcının açıkça seçtikleri (kalıcı). Seçim yoksa: aktif sayfanın grubu açık.
  const [prefs, setPrefs] = React.useState<GroupPrefs>({});
  React.useEffect(() => { setPrefs(readPrefs()); }, []);
  const isGroupOpen = (label: string) => prefs[label] ?? label === activeGroup;
  // "Tümünü kapat" (ilk render'da çalışmaz: sayaç 0): aktif grup dahil hepsi kapalı olarak kaydedilir.
  React.useEffect(() => {
    if (!closeAllSignal) return;
    const n: GroupPrefs = {};
    for (const g of groups) if (!g.href) n[g.label] = false;
    setPrefs(n); writePrefs(n);
  }, [closeAllSignal, groups]);
  const setGroup = (label: string, value: boolean) => {
    const n = { ...readPrefs(), [label]: value };
    setPrefs(n); writePrefs(n);
  };
  const toggle = (label: string) => setGroup(label, !isGroupOpen(label));
  const qn = norm(q.trim());
  const hits: { item: NavItem; group: string }[] = qn
    ? groups.flatMap((g) => (g.href ? [{ item: { label: g.label, href: g.href, icon: g.icon } as NavItem, group: "" }] : g.items.map((i) => ({ item: i, group: g.label }))))
      .filter(({ item, group }) => norm(item.label).includes(qn) || norm(group).includes(qn))
    : [];

  const itemCls = (active: boolean) => cn(
    "relative flex h-[30px] items-center gap-2 rounded-md px-2 text-[13px] transition-colors",
    active ? "bg-sidebar-accent font-semibold text-sidebar-accent-foreground before:absolute before:inset-y-1 before:-left-2 before:w-[3px] before:rounded-r before:bg-brand"
      : "text-sidebar-foreground/85 hover:bg-sidebar-accent/70 hover:text-sidebar-foreground",
  );
  const badge = (href: string) => {
    const n = counts?.[href];
    if (n === undefined) return null;
    return <span className={cn("ml-auto rounded px-1.5 text-[11px] font-semibold tabular-nums", n === 0 ? "bg-sev-success-soft text-sev-success-fg" : "bg-brand-soft text-brand-strong")}>{n > 100 ? "100+" : n}</span>;
  };

  if (collapsed) {
    return (
      <nav className="flex h-full flex-col items-center gap-1 overflow-y-auto px-2 pt-2 pb-2">
        {groups.map((g) => {
          const Icon = g.icon;
          const active = g.href ? g.href === activeHref : g.items.some((i) => i.href === activeHref);
          const cls = cn("grid size-9 place-items-center rounded-md", active ? "bg-sidebar-accent text-sidebar-accent-foreground" : "text-sidebar-foreground/75 hover:bg-sidebar-accent/70");
          return g.href
            ? <Link key={g.label} href={g.href} title={g.label} className={cls}><Icon className="size-4" /></Link>
            : <button key={g.label} type="button" title={g.label} className={cls} onClick={() => { setGroup(g.label, true); onExpand(); }}><Icon className="size-4" /></button>;
        })}
      </nav>
    );
  }
  return (
    <div className="flex h-full flex-col">
      <div className="p-2">
        <div className="relative">
          <Search className="pointer-events-none absolute top-2 left-2 size-3.5 text-sidebar-foreground/50" />
          <input type="search" name="nav-filter" autoComplete="off" data-1p-ignore data-lpignore="true" aria-label="Menüde ara"
            value={q} onChange={(e) => setQ(e.target.value)} placeholder="Menüde ara…"
            className="h-7 w-full rounded-md border border-sidebar-border bg-white/70 pr-2 pl-7 text-[12px] text-sidebar-foreground outline-none placeholder:text-sidebar-foreground/50 focus:border-[var(--link)] dark:bg-white/5" />
        </div>
      </div>
      <nav className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 pb-2">
        {qn ? (
          hits.length ? hits.map(({ item, group }) => {
            const Icon = item.icon;
            return (
              <Link key={item.href} href={item.href} className={itemCls(item.href === activeHref)}>
                <Icon className="size-4 shrink-0 opacity-80" /><span className="truncate">{item.label}</span>
                {group && <span className="ml-auto truncate text-[11px] text-sidebar-foreground/50">{group}</span>}
              </Link>
            );
          }) : <p className="px-2 py-3 text-[12px] text-sidebar-foreground/60">Eşleşen menü yok.</p>
        ) : groups.map((g) => {
          const GIcon = g.icon;
          if (g.href) return (
            <Link key={g.label} href={g.href} className={itemCls(g.href === activeHref)}>
              <GIcon className="size-4 shrink-0 opacity-80" /><span className="truncate">{g.label}</span>
            </Link>
          );
          const isOpen = isGroupOpen(g.label);
          const hasActive = g.items.some((i) => i.href === activeHref);
          return (
            <div key={g.label}>
              <button type="button" onClick={() => toggle(g.label)} aria-expanded={isOpen}
                className={cn("flex h-[30px] w-full items-center gap-2 rounded-md px-2 text-[13px] font-medium transition-colors hover:bg-sidebar-accent/70 hover:text-sidebar-foreground",
                  hasActive && !isOpen ? "text-sidebar-foreground" : "text-sidebar-foreground/85")}>
                <GIcon className={cn("size-4 shrink-0", hasActive ? "text-brand" : "opacity-80")} />
                <span className="flex-1 truncate text-left">{g.label}</span>
                <ChevronDown className={cn("size-3.5 shrink-0 opacity-60 transition-transform", !isOpen && "-rotate-90")} />
              </button>
              {isOpen && (
                <div className="mt-0.5 mb-1 ml-[15px] space-y-0.5 border-l border-sidebar-border pl-2">
                  {g.items.map((i) => {
                    const Icon = i.icon;
                    return (
                      <Link key={i.href} href={i.href} className={itemCls(i.href === activeHref)}>
                        <Icon className="size-4 shrink-0 opacity-80" /><span className="truncate">{i.label}</span>{badge(i.href)}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>
    </div>
  );
}

// ── ⌘K komut araması: sayfalar + canlı ürün araması; Enter → arama sayfası ─────────────────────────────────
type CmdEntry =
  | { kind: "all"; q: string }
  | { kind: "page"; item: NavItem; group: string }
  | { kind: "product"; hit: ProductSearchHit };
const fmtTRY = (n: number) => "₺" + n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function CommandPalette({ open, onClose, groups }: { open: boolean; onClose: () => void; groups: NavGroup[] }) {
  const router = useRouter();
  const [q, setQ] = React.useState("");
  const [idx, setIdx] = React.useState(0);
  const [products, setProducts] = React.useState<{ rows: ProductSearchHit[]; total: number }>({ rows: [], total: 0 });
  const [searching, setSearching] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => { if (open) { setQ(""); setIdx(0); setProducts({ rows: [], total: 0 }); setTimeout(() => inputRef.current?.focus(), 0); } }, [open]);
  const all = React.useMemo(() => groups.flatMap((g) => (g.href ? [{ item: { label: g.label, href: g.href, icon: g.icon } as NavItem, group: "" }] : g.items.map((i) => ({ item: i, group: g.label })))), [groups]);
  const qt = q.trim(), qn = norm(qt);
  // Canlı ürün araması (2+ karakter, 250 ms gecikmeli; bayat yanıt yok sayılır).
  React.useEffect(() => {
    if (!open || qt.length < 2) { setProducts({ rows: [], total: 0 }); setSearching(false); return; }
    let live = true; setSearching(true);
    const t = setTimeout(() => {
      quickSearchAction(qt).then((r) => { if (live) setProducts(r); }).catch(() => {}).finally(() => { if (live) setSearching(false); });
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [qt, open]);
  const pages = (qn ? all.filter(({ item, group }) => norm(item.label).includes(qn) || norm(group).includes(qn) || norm(item.href).includes(qn)) : all).slice(0, qn ? 6 : 40);
  const list: CmdEntry[] = [
    ...(qt ? [{ kind: "all", q: qt } as CmdEntry] : []),
    ...products.rows.map((hit) => ({ kind: "product", hit }) as CmdEntry),
    ...pages.map((p) => ({ kind: "page", item: p.item, group: p.group }) as CmdEntry),
  ];
  React.useEffect(() => { setIdx(0); }, [q, products.rows.length]);
  if (!open) return null;
  const go = (href: string) => { onClose(); window.dispatchEvent(new Event(NAV_START_EVENT)); router.push(href); };
  const run = (e: CmdEntry) => go(e.kind === "all" ? `/search?q=${encodeURIComponent(e.q)}` : e.kind === "product" ? `/msc/${e.hit.id}?from=sold` : e.item.href);
  const firstProduct = list.findIndex((e) => e.kind === "product");
  const firstPage = list.findIndex((e) => e.kind === "page");
  return (
    <div className="fixed inset-0 z-[160] flex items-start justify-center bg-black/40 px-3 pt-[10vh]" onMouseDown={onClose}>
      <div className="w-full max-w-xl overflow-hidden rounded-lg border bg-popover text-popover-foreground shadow-2xl" onMouseDown={(e) => e.stopPropagation()}
        role="dialog" aria-label="Arama">
        <div className="flex items-center gap-2 border-b px-3">
          {searching ? <Loader2 className="size-4 animate-spin text-muted-foreground" /> : <Search className="size-4 text-muted-foreground" />}
          <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ürün (ad, SKU, barkod, marka…) ya da sayfa ara"
            className="h-11 flex-1 bg-transparent text-[14px] outline-none placeholder:text-muted-foreground"
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              else if (e.key === "ArrowDown") { e.preventDefault(); setIdx((i) => Math.min(list.length - 1, i + 1)); }
              else if (e.key === "ArrowUp") { e.preventDefault(); setIdx((i) => Math.max(0, i - 1)); }
              else if (e.key === "Enter" && list[idx]) { e.preventDefault(); run(list[idx]); }
            }} />
          <kbd className="rounded border px-1.5 text-[11px] text-muted-foreground">Esc</kbd>
        </div>
        <ul className="max-h-[60vh] overflow-y-auto p-1" role="listbox">
          {list.map((e, i) => {
            const sel = i === idx;
            const cls = cn("flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-[13px]", sel ? "bg-accent text-accent-foreground" : "");
            const heading = i === firstProduct ? `Ürünler${products.total > products.rows.length ? ` · ${products.total.toLocaleString("tr-TR")} sonuç` : ""}` : i === firstPage ? "Sayfalar" : null;
            return (
              <li key={e.kind === "all" ? "all" : e.kind === "product" ? e.hit.id : e.item.href} role="option" aria-selected={sel}>
                {heading && <div className="px-2.5 pt-2 pb-1 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">{heading}</div>}
                <button type="button" onMouseEnter={() => setIdx(i)} onClick={() => run(e)} className={cls}>
                  {e.kind === "all" ? (
                    <><Search className="size-4 shrink-0 text-brand" /><span className="flex-1 truncate">“<b>{e.q}</b>” için tüm ürün sonuçları</span></>
                  ) : e.kind === "product" ? (
                    <>
                      {e.hit.image
                        // eslint-disable-next-line @next/next/no-img-element -- ürün görseli harici URL
                        ? <img src={e.hit.image} alt="" className="size-8 shrink-0 rounded border bg-white object-contain" />
                        : <span className="grid size-8 shrink-0 place-items-center rounded border bg-muted"><Search className="size-3.5 text-muted-foreground" /></span>}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{e.hit.name}</span>
                        <span className="block truncate text-[11px] text-muted-foreground">{[e.hit.sku, e.hit.barcode, e.hit.brand].filter(Boolean).join(" · ")}</span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block text-[12px] font-semibold tabular-nums">{fmtTRY(e.hit.salePrice)}</span>
                        <span className={cn("block text-[10px]", e.hit.publishedCount ? "text-emerald-600" : "text-muted-foreground")}>{e.hit.publishedCount ? `${e.hit.publishedCount} sitede` : "Yayında değil"} · stok {e.hit.stock}</span>
                      </span>
                    </>
                  ) : (
                    <>
                      <e.item.icon className="size-4 shrink-0 text-muted-foreground" />
                      <span className="truncate">{e.item.label}</span>
                      {e.group && <span className="ml-auto truncate text-[11px] text-muted-foreground">{e.group}</span>}
                    </>
                  )}
                  {sel && <CornerDownLeft className="size-3.5 shrink-0 text-muted-foreground" />}
                </button>
              </li>
            );
          })}
          {!list.length && <li className="px-3 py-6 text-center text-[13px] text-muted-foreground">Aramak için yazın.</li>}
          {qt.length >= 2 && !searching && !products.rows.length && <li className="px-3 py-2 text-center text-[12px] text-muted-foreground">Ürün bulunamadı.</li>}
        </ul>
        <div className="flex items-center gap-3 border-t bg-muted/40 px-3 py-1.5 text-[11px] text-muted-foreground">
          <span>↑↓ seç</span><span>↵ aç</span><span>Esc kapat</span><span className="ml-auto">İlk satır: tüm sonuçlar sayfası</span>
        </div>
      </div>
    </div>
  );
}
