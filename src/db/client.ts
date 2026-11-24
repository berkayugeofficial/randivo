import "server-only";
import postgres from "postgres";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { sql } from "drizzle-orm";
import * as schema from "./schema";
import { env } from "@/lib/env";

type Db = PostgresJsDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

// Gelistirmede hot-reload sirasinda baglanti havuzunun cogalmasini onle
const g = globalThis as unknown as { __pg?: postgres.Sql; __db?: Db };

export const pg = g.__pg ?? postgres(env().DATABASE_URL, { max: 10, idle_timeout: 30, prepare: true });
export const db: Db = g.__db ?? drizzle(pg, { schema });
if (process.env.NODE_ENV !== "production") {
  g.__pg = pg;
  g.__db = db;
}

/**
 * Kiraci baglaminda transaction calistirir. RLS politikalari app.tenant_id'ye bakar;
 * set_config(..., true) sadece bu transaction icin gecerlidir, baglanti havuzuna sizmaz.
 */
export async function withTenant<T>(tenantId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.tenant_id', ${tenantId}, true)`);
    return fn(tx);
  });
}
