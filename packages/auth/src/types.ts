export type Role = "owner" | "admin" | "operator" | "viewer";

export type Permission =
  | "tenant:manage"
  | "users:manage"
  | "suppliers:manage"
  | "rules:manage"
  | "matching:approve"
  | "channels:manage"
  | "channels:publish"
  | "products:read";

export interface MembershipInfo {
  tenantId: string;
  tenantSlug: string;
  role: Role;
}

export interface Principal {
  userId: string;
  email: string;
  isPlatformAdmin: boolean;
  memberships: MembershipInfo[];
}
