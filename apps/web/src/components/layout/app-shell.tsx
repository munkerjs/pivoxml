"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useSession, signOut } from "next-auth/react";
import { Menu, Search, LogOut, ShieldCheck, ArrowLeft, X, ChevronDown, Sparkles } from "lucide-react";
import { switchUi } from "./ui-version";
import { NAV_ACTIVE_EVENT } from "./NavActive";
import { ShortcutsMenu } from "./ShortcutsMenu";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuLabel, DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { NotificationBell } from "@/components/layout/notification-bell";
import { appNav, adminNav, flattenNav, type NavGroup } from "@/components/layout/nav-data";
import { getPendingMscCount } from "@/lib/nav-actions";
import { PENDING_CHANGED_EVENT } from "@/lib/pendingBadge";
import { NavProgress } from "./NavProgress";

/** href'in pathname ile eşleşme uzunluğu (yol sınırında); -1 = eşleşmiyor. Kök linkler yalnız tam eşleşir. */
export function matchLen(pathname: string, href: string): number {
  if (href === "/dashboard" || href === "/admin") return pathname === href ? href.length : -1;
  if (pathname === href || pathname.startsWith(href + "/")) return href.length;
  return -1;
}

/** Verilen href'ler içinde pathname'e en iyi (en uzun) eşleşen — yalnız o link aktif olur. */
export function bestMatchHref(pathname: string, hrefs: string[]): string | null {
  let best: string | null = null, bestLen = -1;
  for (const h of hrefs) { const l = matchLen(pathname, h); if (l > bestLen) { bestLen = l; best = h; } }
  return best;
}

export function NavBadge({ count }: { count: number }) {
  // 100'ün üstünde sayaç menüde taşıyordu (otomatik işleme alma binlerce ürün getirebiliyor) → "100+" ile kırp.
  return <Badge variant={count === 0 ? "success" : "secondary"} className="ml-auto shrink-0 tabular-nums">{count > 100 ? "100+" : count}</Badge>;
}

function NavAccordion({ groups, pathname, onNavigate, activeHrefOverride, navCounts }: { groups: NavGroup[]; pathname: string; onNavigate?: () => void; activeHrefOverride?: string; navCounts?: Record<string, number> }) {
  const activeHref = activeHrefOverride ?? bestMatchHref(pathname, groups.flatMap((g) => (g.href ? [g.href] : g.items.map((i) => i.href))));
  // Tek-açılır: aynı anda yalnız bir grup açık. Varsayılan = aktif sayfanın grubu.
  const [openLabel, setOpenLabel] = React.useState<string | null>(
    () => groups.find((g) => !g.href && g.items.some((i) => i.href === activeHref))?.label ?? null,
  );
  const toggle = (label: string) => setOpenLabel((cur) => (cur === label ? null : label));

  const itemClass = (active: boolean) =>
    cn(
      "flex items-center gap-3 whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium transition-colors",
      active
        ? "bg-primary text-primary-foreground"
        : "text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
    );

  return (
    <nav className="space-y-1 px-3 py-2">
      {groups.map((g) => {
        const GroupIcon = g.icon;

        // Alt menüsü olmayan doğrudan bağlantı (ör. Kontrol Paneli).
        if (g.href) {
          const active = g.href === activeHref;
          return (
            <Link key={g.label} href={g.href} onClick={onNavigate} className={itemClass(active)}>
              <GroupIcon className="size-4 shrink-0" />
              {g.label}
            </Link>
          );
        }

        // Açılır-kapanır alt menü (animasyonlu — grid-rows 0fr→1fr geçişi).
        const open = openLabel === g.label;
        const hasActive = g.items.some((i) => i.href === activeHref);
        return (
          <div key={g.label}>
            <button
              type="button"
              onClick={() => toggle(g.label)}
              aria-expanded={open}
              className={cn(
                "flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                hasActive && !open
                  ? "text-sidebar-foreground"
                  : "text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
              )}
            >
              <GroupIcon className="size-4 shrink-0" />
              <span className="flex-1 text-left">{g.label}</span>
              <ChevronDown className={cn("size-4 shrink-0 transition-transform duration-200", !open && "-rotate-90")} />
            </button>
            <div className={cn("grid transition-[grid-template-rows] duration-200 ease-out", open ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
              <div className="overflow-hidden">
                <div className="mt-1 ml-4 space-y-1 border-l border-sidebar-border pl-3">
                  {g.items.map((item) => {
                    const active = item.href === activeHref;
                    const Icon = item.icon;
                    const count = navCounts?.[item.href];
                    return (
                      <Link key={item.href} href={item.href} onClick={onNavigate} className={itemClass(active)}>
                        <Icon className="size-4 shrink-0" />
                        {item.label}
                        {count !== undefined && <NavBadge count={count} />}
                      </Link>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </nav>
  );
}

export interface AppBrand { name: string; logoUrl: string | null }

/** v1 + v2 kabuklarının ortak modeli: menü grupları, aktif öğe, başlık, rozet sayaçları, kullanıcı. */
export function useShellModel({ navCounts, brand, portalEnabled }: { navCounts?: Record<string, number>; brand?: AppBrand; portalEnabled?: boolean }) {
  const brandName = brand?.name || "Velocity";
  const pathname = usePathname() ?? "";
  const { data } = useSession();

  // İşlem Bekleyenler rozeti: ilk değer sunucudan; rota değiştikçe (ör. ürün işleyip
  // ayrıldıktan sonra) tazelenir ki takılı kalmasın.
  const [counts, setCounts] = React.useState<Record<string, number> | undefined>(navCounts);
  const refreshPending = React.useCallback(() => {
    getPendingMscCount().then((n) => setCounts((c) => ({ ...c, "/msc": n }))).catch(() => {});
  }, []);
  // Rota değiştikçe tazele (ürün işleyip ayrılınca takılı kalmasın).
  React.useEffect(() => { refreshPending(); }, [pathname, refreshPending]);
  // Aynı sayfada (rota değişmeden) ürün işleme alınınca da tazele.
  React.useEffect(() => {
    window.addEventListener(PENDING_CHANGED_EVENT, refreshPending);
    return () => window.removeEventListener(PENDING_CHANGED_EVENT, refreshPending);
  }, [refreshPending]);

  const searchParams = useSearchParams();
  const user = data?.user as { email?: string; isPlatformAdmin?: boolean; memberships?: { role: string }[] } | undefined;
  const inAdmin = pathname.startsWith("/admin");
  const rawGroups = inAdmin ? adminNav : appNav;
  // Dükkân Portalı üyeliği kapalıysa portal menü öğelerini gizle (üyelik-bazlı);
  // tüm öğeleri portal-gate'li olan grup (ör. Dükkanlar) böylece tamamen kaybolur.
  const groups = React.useMemo(
    () => ((inAdmin || portalEnabled) ? rawGroups : rawGroups.map((g) => ({ ...g, items: g.items.filter((i) => !i.portal) })))
      .filter((g) => g.href || g.items.length > 0),
    [rawGroups, inAdmin, portalEnabled],
  );
  // MSC detayı iki listeden de açılabilir; ?from=sold ise "Yayınlanan Ürünler" aktif sayılsın.
  const mscDetail = /^\/msc\/[^/]+$/.test(pathname) && pathname !== "/msc/sold";
  // Sipariş detayı bir siteye bağlıdır (/channels/[id]/orders/[orderId]) ama menüde "Siparişler" aktif kalsın.
  const orderDetail = /^\/channels\/[^/]+\/orders\//.test(pathname);
  const mscFrom = mscDetail ? searchParams?.get("from") : null;
  // Sayfanın bildirdiği aktif menü öğesi (NavActive) — ör. ürün detayında ürünün gerçek durumu.
  const [pageActive, setPageActive] = React.useState<string | null>(null);
  React.useEffect(() => {
    const on = (e: Event) => setPageActive((e as CustomEvent<string | null>).detail ?? null);
    window.addEventListener(NAV_ACTIVE_EVENT, on);
    return () => window.removeEventListener(NAV_ACTIVE_EVENT, on);
  }, []);
  const activeOverride = (mscDetail && !mscFrom && pageActive) ? pageActive
    : mscFrom === "manual-stock" ? "/reports/manual-stock"
    : mscFrom === "sold" ? "/msc/sold"
    : mscFrom === "manual" ? "/msc/manual"
    : orderDetail ? "/channels/orders"
    : undefined;
  const activeHref = activeOverride ?? bestMatchHref(pathname, flattenNav(groups).map((i) => i.href));
  const activeItem = flattenNav(groups).find((i) => i.href === activeHref);
  const title = activeItem?.label ?? (inAdmin ? "Yönetim" : brandName);

  // Sekme başlığı: hangi sayfadaysak o görünsün — "Sayfa | SiteAdı".
  React.useEffect(() => {
    document.title = title === brandName ? brandName : `${title} | ${brandName}`;
  }, [title, brandName]);
  const email = user?.email ?? "";
  const role = user?.memberships?.[0]?.role ?? "";
  const initials = (email[0] ?? "V").toUpperCase();
  return { brandName, pathname, user, inAdmin, groups, activeOverride, activeHref, activeItem, title, counts, email, role, initials };
}

export function AppShell({ children, navCounts, brand, portalEnabled }: { children: React.ReactNode; navCounts?: Record<string, number>; brand?: AppBrand; portalEnabled?: boolean; density?: "compact" | "comfortable" }) {
  const { brandName, pathname, user, inAdmin, groups, activeOverride, title, counts, email, role, initials } = useShellModel({ navCounts, brand, portalEnabled });
  const [mobileOpen, setMobileOpen] = React.useState(false);

  const SidebarBody = (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center gap-2 border-b border-sidebar-border px-5">
        <Link href={inAdmin ? "/admin" : "/dashboard"} className="flex min-w-0 items-center gap-2 font-bold text-lg text-sidebar-foreground">
          {brand?.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- ayarlardan gelen harici URL; next/image domain kısıtına takılmasın
            <img src={brand.logoUrl} alt={brandName} className="h-8 max-w-full object-contain" />
          ) : (
            <>
              <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground text-sm">{brandName[0]?.toUpperCase() ?? "V"}</span>
              <span className="truncate">{brandName}</span>
            </>
          )}
        </Link>
        <Button variant="ghost" size="icon" className="ml-auto md:hidden" onClick={() => setMobileOpen(false)}>
          <X className="size-5" />
        </Button>
      </div>
      <div className="flex-1 overflow-y-auto py-2">
        <NavAccordion key={inAdmin ? "admin" : "app"} groups={groups} pathname={pathname} activeHrefOverride={activeOverride} navCounts={inAdmin ? undefined : counts} onNavigate={() => setMobileOpen(false)} />
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-background">
      <NavProgress />
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-sidebar-border bg-sidebar md:block">
        {SidebarBody}
      </aside>

      {/* Mobile sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 border-r border-sidebar-border bg-sidebar">{SidebarBody}</aside>
        </div>
      )}

      <div className="md:pl-64">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b bg-background/95 px-4 backdrop-blur">
          <Button variant="ghost" size="icon" className="md:hidden" onClick={() => setMobileOpen(true)}>
            <Menu className="size-5" />
          </Button>
          <h1 className="hidden text-base font-semibold md:block">{title}</h1>

          <div className="ml-auto flex items-center gap-2">
            {/* Ürün araması: ad / SKU / barkod / model / marka / kategori → Enter ile arama sayfası. */}
            <form action="/search" className="relative hidden sm:block" role="search">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
              <Input type="search" name="q" autoComplete="off" data-1p-ignore data-lpignore="true" placeholder="Ürün ara (ad, SKU, barkod)…" className="w-56 pl-8 lg:w-72" />
            </form>

            {user?.isPlatformAdmin && (
              <Button variant={inAdmin ? "secondary" : "outline"} size="sm" asChild>
                <Link href={inAdmin ? "/dashboard" : "/admin"}>
                  {inAdmin ? <ArrowLeft className="size-4" /> : <ShieldCheck className="size-4" />}
                  {inAdmin ? "Panele Geri Dön" : "Yönetim"}
                </Link>
              </Button>
            )}

            <Button variant="outline" size="sm" onClick={() => switchUi("v2")} title="Yeni panel tasarımını dene — istediğin zaman geri dönebilirsin">
              <Sparkles className="size-4" /> <span className="hidden lg:inline">Yeni tasarım</span>
            </Button>

            <ShortcutsMenu portalEnabled={portalEnabled} triggerClassName="size-9 text-muted-foreground hover:bg-accent hover:text-accent-foreground" />

            <NotificationBell />

            <ThemeToggle />

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="gap-2 px-2">
                  <span className="flex size-7 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">{initials}</span>
                  <span className="hidden text-left text-sm leading-tight lg:block">
                    <span className="block font-medium">{email}</span>
                    <span className="block text-xs text-muted-foreground">{role || "—"}</span>
                  </span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel className="truncate">{email}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link href="/settings">Hesap Bilgileri</Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link href="/settings?tab=abonelik">Abonelik & Yükseltme</Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link href="/settings?tab=satinalimlar">Satın Alımlar</Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link href="/settings?tab=iletisim">İletişim & Bildirim Tercihleri</Link>
                </DropdownMenuItem>
                <DropdownMenuItem variant="destructive" onClick={() => signOut({ callbackUrl: "/login" })}>
                  <LogOut className="size-4" /> Çıkış
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main className="p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}
