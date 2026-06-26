import { eq } from "drizzle-orm";
import { hash } from "@node-rs/argon2";
import { getDb, closeDb } from "./client";
import * as schema from "./schema";

// Hash directly with argon2 (same algorithm @velocity/auth uses) to avoid a
// workspace dependency cycle between @velocity/db and @velocity/auth.
const hashPassword = (plain: string): Promise<string> => hash(plain);

/** Dev seed: one tenant (acme) + an owner user (boss@acme.com / pw12345). Idempotent. */
async function seed(): Promise<void> {
  const db = getDb();

  let tenant = await db.query.tenants.findFirst({ where: eq(schema.tenants.slug, "acme") });
  if (!tenant) {
    [tenant] = await db.insert(schema.tenants).values({ name: "Acme", slug: "acme" }).returning();
  }

  let user = await db.query.users.findFirst({ where: eq(schema.users.email, "boss@acme.com") });
  if (!user) {
    [user] = await db.insert(schema.users).values({
      email: "boss@acme.com",
      name: "Boss",
      passwordHash: await hashPassword("pw12345"),
    }).returning();
  }

  if (user && !user.isPlatformAdmin) {
    await db.update(schema.users).set({ isPlatformAdmin: true }).where(eq(schema.users.id, user.id));
  }

  const membership = await db.query.memberships.findFirst({
    where: eq(schema.memberships.userId, user.id),
  });
  if (!membership) {
    await db.insert(schema.memberships).values({
      tenantId: tenant.id, userId: user.id, role: "owner",
    });
  }

  console.log("seeded: tenant=acme user=boss@acme.com password=pw12345");
}

seed().then(() => closeDb()).then(() => process.exit(0)).catch((e) => {
  console.error(e); process.exit(1);
});
