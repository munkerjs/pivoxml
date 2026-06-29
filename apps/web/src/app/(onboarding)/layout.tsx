import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import Link from "next/link";
import { Zap } from "lucide-react";
import { auth } from "@/auth";
import { ThemeToggle } from "@/components/layout/theme-toggle";

export default async function OnboardingLayout({ children }: { children: ReactNode }) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  return (
    <div className="min-h-screen bg-muted/30">
      <header className="flex h-14 items-center justify-between border-b bg-background px-4">
        <Link href="/" className="flex items-center gap-2 font-bold">
          <span className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground"><Zap className="size-4" /></span>
          Velocity
        </Link>
        <ThemeToggle />
      </header>
      <main className="mx-auto max-w-4xl px-4 py-10">{children}</main>
    </div>
  );
}
