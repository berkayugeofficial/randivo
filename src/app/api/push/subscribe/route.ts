import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { withTenant } from "@/db/client";
import { pushSubscriptions } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { json, readJson, sameOrigin } from "@/lib/http";
import { limit } from "@/lib/rate-limit";
import { isAllowedPushEndpoint } from "@/lib/push-endpoint";

const subSchema = z.object({
  endpoint: z.string().max(1000).refine(isAllowedPushEndpoint, "Bilinmeyen push servisi"),
  keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(10).max(100) }),
});

export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const user = await getSession();
  if (!user) return json({ error: "unauthorized" }, 401);
  if (!(await limit("pushSubscribePerUser", user.userId))) return json({ error: "rate_limited" }, 429);
  let body: unknown;
  try { body = await readJson(req, 4000); } catch { return json({ error: "bad_request" }, 400); }
  const p = subSchema.safeParse(body);
  if (!p.success) return json({ error: "invalid" }, 400);

  await withTenant(user.tenantId, async (tx) => {
    // Ayni cihaz baska kullaniciya kayitliysa (ayni salonda) devral
    await tx.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, p.data.endpoint));
    await tx.insert(pushSubscriptions).values({
      tenantId: user.tenantId, userId: user.userId, endpoint: p.data.endpoint, p256dh: p.data.keys.p256dh, auth: p.data.keys.auth,
    });
  }).catch((err) => {
    // Baska bir salona ait endpoint (RLS nedeniyle gorunmez) -> benzersizlik hatasi
    if ((err as { code?: string })?.code !== "23505") throw err;
  });
  return json({ ok: true });
}

export async function DELETE(req: Request) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const user = await getSession();
  if (!user) return json({ error: "unauthorized" }, 401);
  let body: unknown;
  try { body = await readJson(req, 2000); } catch { return json({ error: "bad_request" }, 400); }
  const p = z.object({ endpoint: z.string().max(1000) }).safeParse(body);
  if (!p.success) return json({ error: "invalid" }, 400);
  await withTenant(user.tenantId, (tx) =>
    tx.delete(pushSubscriptions).where(and(eq(pushSubscriptions.endpoint, p.data.endpoint), eq(pushSubscriptions.userId, user.userId))),
  );
  return json({ ok: true });
}
