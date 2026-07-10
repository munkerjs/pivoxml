import { redirect } from "next/navigation";
import { LogOut, Store } from "lucide-react";
import { currentSupplier } from "@/lib/tenant";
import { getShop } from "@velocity/db";
import { signOut } from "@/auth";
import { PortalNav } from "./portal/PortalNav";
import { PortalNotifications } from "./portal/PortalNotifications";

// Tedarikçi/Dükkân Portalı — sade layout (ana panel sidebar'ı YOK).
export default async function SupplierPortalLayout({ children }: { children: React.ReactNode }) {
  const s = await currentSupplier();
  if (!s) redirect("/login");
  const shop = await getShop(s.tenantId, s.supplierId);

  return (
    <div className="min-h-screen bg-muted/20">
      <header className="sticky top-0 z-10 border-b bg-card">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3 px-4 py-2.5">
          <div className="flex items-center gap-2 font-semibold">
            <Store className="size-5 text-primary" />
            <span className="max-w-[40vw] truncate">{shop?.name ?? "Dükkân Paneli"}</span>
          </div>
          <div className="mx-auto sm:mx-0"><PortalNav /></div>
          <div className="ml-auto flex items-center gap-1">
            <PortalNotifications />
            <form action={async () => { "use server"; await signOut({ redirectTo: "/login" }); }}>
              <button type="submit" className="flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-accent">
                <LogOut className="size-4" /> Çıkış
              </button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-5">{children}</main>
    </div>
  );
}
