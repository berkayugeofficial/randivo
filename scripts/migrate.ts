// SQL migration calistirici. Yonetici baglantisiyla calisir ve kisitli app_user rolunu hazirlar.
import { config } from "dotenv";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import postgres from "postgres";

config({ path: ".env.local", quiet: true });
const adminUrl = process.env.DATABASE_URL_ADMIN;
const appPw = process.env.APP_DB_PASSWORD;
if (!adminUrl || !appPw) throw new Error("DATABASE_URL_ADMIN ve APP_DB_PASSWORD gerekli (npm run setup)");

const sql = postgres(adminUrl, { max: 1, onnotice: () => {} });
const quoteLiteral = (s: string) => "'" + s.replace(/'/g, "''") + "'";

async function main() {
  const [role] = await sql`select 1 from pg_roles where rolname = 'app_user'`;
  const verb = role ? "alter" : "create";
  await sql.unsafe(
    `${verb} role app_user with login password ${quoteLiteral(appPw!)} nosuperuser nocreatedb nocreaterole nobypassrls`,
  );

  await sql`create table if not exists _migrations (name text primary key, applied_at timestamptz not null default now())`;
  await sql`revoke all on _migrations from public`;

  const dir = path.join(process.cwd(), "db", "migrations");
  const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  for (const f of files) {
    const [done] = await sql`select 1 from _migrations where name = ${f}`;
    if (done) continue;
    const body = readFileSync(path.join(dir, f), "utf8");
    await sql.begin(async (tx) => {
      await tx.unsafe(body);
      await tx`insert into _migrations (name) values (${f})`;
    });
    console.log("uygulandi:", f);
  }
  console.log("migration tamam");
}

main().finally(() => sql.end());
