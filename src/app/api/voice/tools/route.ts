import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { sha256 } from "@/lib/auth";
import { json, readJson } from "@/lib/http";
import { limit } from "@/lib/rate-limit";
import { callerFrom, isToolName, runTool } from "@/lib/voice";
import { handleCallEnded } from "@/lib/reminders";

export const dynamic = "force-dynamic";

/**
 * Sesli AI platformunun arac (tool / function) cagrilari icin uc nokta.
 *
 * Kimlik dogrulama: salona ozel API anahtari
 *   Authorization: Bearer bvk_...   veya   x-vapi-secret: bvk_...
 *
 * Desteklenen govde bicimleri:
 *   Vapi:     { message: { type: "tool-calls", toolCallList: [{ id, function: { name, arguments } }], call: { customer: { number } } } }
 *             -> { results: [{ toolCallId, result }] }
 *   Genel:    { name | tool, args | arguments, caller? , call?: { from_number } }   (Retell vb.)
 *             -> { result }
 */
export async function POST(req: Request) {
  const ip = (req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown").slice(0, 64);
  if (!(await limit("voiceAuthPerIp", ip))) return json({ error: "rate_limited" }, 429);

  const auth = req.headers.get("authorization");
  const key = (auth?.startsWith("Bearer ") ? auth.slice(7) : req.headers.get("x-vapi-secret"))?.trim();
  if (!key || !key.startsWith("bvk_") || key.length > 100) return json({ error: "unauthorized" }, 401);

  const keyHash = sha256(key);
  const rows = await db.execute<{ id: string }>(sql`select id from voice_find_tenant(${keyHash})`);
  const tenant = rows[0];
  // Anahtar 256 bit rastgele; veritabaninda sadece SHA-256 ozeti var, ozetle arama zamanlama saldirisina acik degil.
  if (!tenant) return json({ error: "unauthorized" }, 401);

  if (!(await limit("voicePerTenant", tenant.id))) return json({ error: "rate_limited" }, 429);

  let body: Record<string, unknown>;
  try {
    body = (await readJson(req, 256_000)) as Record<string, unknown>;
    if (!body || typeof body !== "object") throw new Error();
  } catch {
    return json({ error: "bad_request" }, 400);
  }

  // ---- Vapi bicimi ----
  const msg = body.message as
    | { type?: string; toolCallList?: { id: string; function?: { name?: string; arguments?: unknown } }[]; call?: { customer?: { number?: string } } }
    | undefined;
  if (msg && typeof msg === "object") {
    // Giden hatirlatma aramasi bitti: sonucu kaydet (yanitlanmadi / ulasildi / hata)
    if (msg.type === "end-of-call-report") {
      const m = msg as { call?: { id?: unknown }; endedReason?: unknown };
      if (typeof m.call?.id === "string" && m.call.id.length <= 100) {
        await handleCallEnded(tenant.id, m.call.id, typeof m.endedReason === "string" ? m.endedReason.slice(0, 100) : "");
      }
      return json({});
    }
    if (msg.type !== "tool-calls" || !Array.isArray(msg.toolCallList)) return json({}); // diger olaylari yoksay
    const ctx = { tenantId: tenant.id, callerPhone: callerFrom(msg.call?.customer?.number) };
    const results = [];
    for (const tc of msg.toolCallList.slice(0, 5)) {
      const name = String(tc.function?.name ?? "");
      const result = isToolName(name) ? await runTool(ctx, name, parseArgs(tc.function?.arguments)) : `HATA: bilinmeyen arac ${name.slice(0, 40)}`;
      results.push({ toolCallId: String(tc.id).slice(0, 100), result });
    }
    return json({ results });
  }

  // ---- Genel bicim ----
  const name = String(body.name ?? body.tool ?? "");
  if (!isToolName(name)) return json({ error: "unknown_tool" }, 400);
  const call = body.call as { from_number?: string } | undefined;
  const ctx = { tenantId: tenant.id, callerPhone: callerFrom(body.caller ?? call?.from_number) };
  const result = await runTool(ctx, name, parseArgs(body.args ?? body.arguments));
  return json({ result });
}

function parseArgs(a: unknown): unknown {
  if (typeof a === "string") {
    try { return JSON.parse(a); } catch { return {}; }
  }
  return a ?? {};
}
