import { eq } from "drizzle-orm";
import { getDb, closeDb } from "./client";
import * as schema from "./schema";

/** Dev seed: one tenant (acme) + an owner user (boss@acme.com / pw12345). Idempotent. */
async function seed(): Promise<void> {
  const db = getDb();
  const { hashPassword } = await import("@velocity/auth");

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
