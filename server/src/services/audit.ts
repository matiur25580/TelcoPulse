import { Types } from "mongoose";
import { AuditEvent } from "../models/AuditEvent.js";

export async function recordAudit(input: {
  organizationId: string;
  actorId: string;
  action: string;
  entityType: string;
  entityId: Types.ObjectId | string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  await AuditEvent.create({
    organizationId: new Types.ObjectId(input.organizationId),
    actorId: new Types.ObjectId(input.actorId),
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    metadata: input.metadata ?? {}
  });
}
