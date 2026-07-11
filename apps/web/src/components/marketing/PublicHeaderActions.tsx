"use client";
// Public header sağ blok: tema değiştirici + oturuma göre "Hesabım" veya "Giriş/Kayıt".
import Link from "next/link";
import { LayoutDashboard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/layout/theme-toggle";

export function PublicHeaderActions({ loggedIn }: { loggedIn: boolean }) {
  return (
    <>
      <ThemeToggle />
      {loggedIn ? (
        <Button asChild size="sm"><Link href="/dashboard"><LayoutDashboard className="size-4" /> Hesabım</Link></Button>
      ) : (
        <>
          <Button asChild variant="outline" size="sm"><Link href="/login">Giriş</Link></Button>
          <Button asChild size="sm"><Link href="/register">Kayıt Ol</Link></Button>
        </>
      )}
    </>
  );
}
