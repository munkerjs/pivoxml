"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";

export default function AdminToggleButton() {
  const { data } = useSession();
  const isPlatformAdmin = (data?.user as { isPlatformAdmin?: boolean } | undefined)?.isPlatformAdmin;
  const pathname = usePathname() ?? "";
  if (!isPlatformAdmin) return null;

  const inAdmin = pathname.startsWith("/admin");
  const href = inAdmin ? "/dashboard" : "/admin/tenants";
  const label = inAdmin ? "Panele Geri Dön" : "Yönetim";

  return (
    <div className="header-item d-flex align-items-center">
      <Link href={href} className="btn btn-soft-primary btn-sm">
        <i className="ri-shield-user-line align-middle me-1"></i>
        {label}
      </Link>
    </div>
  );
}
