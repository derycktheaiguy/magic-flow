import { auditLog } from "@/lib/db/schema";
import type { TenantContext, Tx } from "@/lib/db/tenant";

export async function audit(
  tx: Tx,
  ctx: TenantContext,
  action: string,
  entity?: { type: string; id: string },
  metadata: Record<string, unknown> = {},
) {
  await tx.insert(auditLog).values({
    organizationId: ctx.organizationId,
    actorId: ctx.profileId,
    action,
    entityType: entity?.type,
    entityId: entity?.id,
    metadata,
  });
}
