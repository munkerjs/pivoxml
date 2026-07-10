export type Role = "owner" | "admin" | "operator" | "viewer" | "supplier";

export type Permission =
  | "tenant:manage"
  | "users:manage"
  | "suppliers:manage"
  | "rules:manage"
  | "matching:approve"
  | "channels:manage"
  | "channels:publish"
  | "products:read"
  | "portal:products";

export interface MembershipInfo {
  tenantId: string;
  tenantSlug: string;
  role: Role;
  /** supplier rolündeki kullanıcı için bağlı dükkân (suppliers.id); diğer rollerde null. */
  supplierId?: string | null;
}

export interface Principal {
  userId: string;
  email: string;
  isPlatformAdmin: boolean;
  memberships: MembershipInfo[];
}
