import { auth } from "@/auth";

export interface AdminSession {
  userId: string;
  email: string;
}

/** Throws unless the current session user is a platform admin. */
export async function requirePlatformAdmin(): Promise<AdminSession> {
  const session = await auth();
  const user = session?.user as
    | { id?: string; email?: string; isPlatformAdmin?: boolean }
    | undefined;
  if (!user?.isPlatformAdmin) throw new Error("FORBIDDEN");
  return { userId: user.id ?? "", email: user.email ?? "" };
}
