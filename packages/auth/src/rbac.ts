import type { Permission, Role } from "./types";

const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  owner: [
    "tenant:manage", "users:manage", "suppliers:manage", "rules:manage",
    "matching:approve", "channels:manage", "channels:publish", "products:read",
  ],
  admin: [
    "suppliers:manage", "rules:manage", "matching:approve",
    "channels:manage", "channels:publish", "products:read",
  ],
  operator: ["matching:approve", "products:read"],
  viewer: ["products:read"],
  // Dükkân sahibi: yalnız kendi portal ürünlerini yönetir; ana panel yetkisi yok.
  supplier: ["portal:products"],
};

export function can(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}
