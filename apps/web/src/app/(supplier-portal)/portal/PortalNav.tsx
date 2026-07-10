"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Package, ClipboardList, Compass } from "lucide-react";

const ITEMS = [
  { href: "/portal/products", label: "Ürünler", icon: Package },
  { href: "/portal/orders", label: "Siparişler", icon: ClipboardList },
  { href: "/portal/discover", label: "Keşfet", icon: Compass },
];

export function PortalNav() {
  const pathname = usePathname();
  return (
    <nav className="flex items-center gap-1">
      {ITEMS.map((it) => {
        const active = pathname.startsWith(it.href);
        const Icon = it.icon;
        return (
          <Link key={it.href} href={it.href}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm transition-colors ${active ? "bg-primary/10 font-medium text-primary" : "text-muted-foreground hover:bg-accent"}`}>
            <Icon className="size-4" /> {it.label}
          </Link>
        );
      })}
    </nav>
  );
}
