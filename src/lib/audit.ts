import "server-only";
import type { Tx } from "@/db/client";
import { auditLogs } from "@/db/schema";

/** Degistirilemez denetim kaydi. meta icine kisisel veri koymayin (maskeleyin). */
export async function audit(
  tx: Tx,
  e: { tenantId: string; userId?: string | null; action: string; entity: string; entityId?: string; meta?: Record<string, unknown> },
) {
  await tx.insert(auditLogs).values({
    tenantId: e.tenantId,
    userId: e.userId ?? null,
    action: e.action,
    entity: e.entity,
    entityId: e.entityId ?? null,
    meta: e.meta ?? {},
  });
}
