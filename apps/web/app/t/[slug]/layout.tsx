import type { ReactNode } from "react";
import { auth, signOut } from "@/auth";
import { redirect } from "next/navigation";
import { resolveTenantAccess, type MembershipInfo } from "@velocity/auth";

export default async function TenantLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params; // Next.js 15: params is a Promise.
  const session = await auth();
  if (!session) redirect("/login");
  const memberships = (session.user as { memberships?: MembershipInfo[] }).memberships ?? [];
  const access = resolveTenantAccess(memberships, slug);
  if (!access) redirect("/");

  return (
    <div className="min-h-screen flex flex-col">
      <header className="flex items-center justify-between border-b px-4 py-2">
        <div className="flex items-center gap-3">
          <span className="font-bold">Velocity</span>
          <select defaultValue={slug} className="border rounded px-2 py-1 text-sm">
            {memberships.map((m) => (
              <option key={m.tenantSlug} value={m.tenantSlug}>{m.tenantSlug}</option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-3 text-sm">
          <span className="text-gray-600">{session.user?.email} · {access.role}</span>
          <form action={async () => { "use server"; await signOut({ redirectTo: "/login" }); }}>
            <button className="underline">Çıkış</button>
          </form>
        </div>
      </header>
      <main className="p-6">{children}</main>
    </div>
  );
}
