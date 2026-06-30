"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export function FeedTabs({ feedId }: { feedId: string }) {
  const pathname = usePathname() ?? "";
  const tabs = [
    { href: `/feeds/${feedId}`, label: "Ayarlar" },
    { href: `/feeds/${feedId}/mappings`, label: "Alan Eşleştirmeleri" },
    { href: `/feeds/${feedId}/rules`, label: "Filtre Kuralları" },
    { href: `/feeds/${feedId}/products`, label: "Ürün Havuzu" },
    { href: `/feeds/${feedId}/operations`, label: "İşlemler" },
    { href: `/feeds/${feedId}/logs`, label: "Loglar" },
  ];
  return (
    <div className="mb-4 flex flex-wrap gap-1 border-b">
      {tabs.map((t) => {
        const active = pathname === t.href;
        return (
          <Link key={t.href} href={t.href}
            className={cn("-mb-px border-b-2 px-3 py-2 text-sm font-medium", active ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>
            {t.label}
          </Link>
        );
      })}
    </div>
  );
}
