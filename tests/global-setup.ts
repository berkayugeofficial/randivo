/**
 * Testler gercek yerel veritabaninda salon olusturur (sahip e-postasi @test.local).
 * Test oncesi ve sonrasi bu salonlar silinir ki yonetici panelinde yuzlerce deneme salonu birikmesin.
 * Yonetici baglantisi (DATABASE_URL_ADMIN) ile calisir; @test.local disindaki salonlara dokunmaz.
 */
import { config } from "dotenv";
import postgres from "postgres";

let startedAt: Date | null = null;

async function cleanTestSalons() {
  config({ path: ".env.local", quiet: true });
  const url = process.env.DATABASE_URL_ADMIN;
  if (!url) return;
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    await sql`
      delete from tenants t
      where exists (select 1 from users u where u.tenant_id = t.id and u.role = 'owner' and u.email::text like '%@test.local')`;
    await sql`delete from platform_invites where note like 'Test %'`;
    await sql`delete from system_logs where code like 'test.%'`;
    await sql`delete from platform_admins where email::text like '%@test.local'`;
    // Testlerin yonetici olmadan yazdigi denetim kayitlari (gercek yonetici islemlerinde admin_id hep dolu)
    if (startedAt) await sql`delete from platform_audit where admin_id is null and created_at >= ${startedAt}`;
  } finally {
    await sql.end();
  }
}

export async function setup() {
  await cleanTestSalons();
  startedAt = new Date(Date.now() - 1000);
}

export async function teardown() {
  await cleanTestSalons();
}
