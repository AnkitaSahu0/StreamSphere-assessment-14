import { v4 as uuidv4 } from 'uuid';
import { type DbRunner, getDb } from '../db/index.js';

export async function recordAuditLog(
  params: {
    actorUserId?: string | null;
    action: string;
    entityType: string;
    entityId: string;
    details?: Record<string, unknown>;
    requestId?: string;
  },
  runner?: DbRunner
) {
  const db = runner ?? getDb();
  await db.query(
    `INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, details_json, request_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      uuidv4(),
      params.actorUserId ?? null,
      params.action,
      params.entityType,
      params.entityId,
      JSON.stringify(params.details ?? {}),
      params.requestId ?? null
    ]
  );
}

export async function queueNotification(
  params: {
    userId?: string | null;
    recipientEmail: string;
    template: string;
    subject: string;
    metadata?: Record<string, unknown>;
  },
  runner?: DbRunner
) {
  const db = runner ?? getDb();
  await db.query(
    `INSERT INTO notification_logs (id, user_id, recipient_email, template, subject, status, metadata_json)
     VALUES ($1, $2, $3, $4, $5, 'dispatched', $6)`,
    [
      uuidv4(),
      params.userId ?? null,
      params.recipientEmail,
      params.template,
      params.subject,
      JSON.stringify(params.metadata ?? {})
    ]
  );
}
