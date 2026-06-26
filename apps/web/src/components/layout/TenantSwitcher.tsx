"use client";
import { useSession } from "next-auth/react";

type Membership = { tenantId: string; tenantSlug: string; role: string };

export default function TenantSwitcher() {
  const { data } = useSession();
  const memberships =
    ((data?.user as { memberships?: Membership[] } | undefined)?.memberships) ?? [];
  if (memberships.length === 0) return null;
  return (
    <div className="ms-1 header-item d-flex align-items-center">
      <select
        className="form-select form-select-sm"
        defaultValue={memberships[0].tenantSlug}
        aria-label="Tenant"
      >
        {memberships.map((m) => (
          <option key={m.tenantSlug} value={m.tenantSlug}>
            {m.tenantSlug}
          </option>
        ))}
      </select>
    </div>
  );
}
