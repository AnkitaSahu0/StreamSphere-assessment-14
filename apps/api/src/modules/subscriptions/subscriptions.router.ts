import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { getDb, type DbRunner } from '../../db/index.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { queueNotification, recordAuditLog } from '../../utils/audit.js';
import { signWebhookPayload, verifyWebhookSignature } from '../../utils/crypto.js';
import { badRequest, notFound, unauthorized } from '../../utils/errors.js';

export const subscriptionsRouter = Router();

const checkoutSchema = z.object({
  planId: z.enum(['free', 'basic', 'plus', 'ultra']),
  idempotencyKey: z.string().min(6).max(128).optional()
});

const supportGrantSchema = z.object({
  userId: z.string().uuid(),
  planId: z.enum(['free', 'basic', 'plus', 'ultra']),
  daysValid: z.number().int().min(1).max(365).default(30),
  reason: z.string().min(3).max(240)
});

const webhookSchema = z.object({
  idempotencyKey: z.string().min(6).max(128),
  eventType: z.enum(['invoice.paid', 'subscription.expired', 'subscription.canceled']),
  userId: z.string().uuid(),
  planId: z.enum(['free', 'basic', 'plus', 'ultra']),
  amountCents: z.number().int().min(0)
});

async function applySubscriptionTransition(
  tx: DbRunner,
  params: {
    userId: string;
    planId: string;
    status: 'active' | 'expired' | 'canceled';
    daysValid: number;
    actorUserId?: string | null;
    reason: string;
  }
) {
  const planRes = await tx.query<{
    id: string;
    name: string;
    tier_rank: number;
    max_resolution: string;
    max_concurrent_devices: number;
    price_cents: number;
  }>('SELECT * FROM subscription_plans WHERE id = $1', [params.planId]);
  const plan = planRes.rows[0];
  if (!plan) throw notFound('Subscription plan not found');

  await tx.query(
    `UPDATE subscriptions SET status = 'expired', updated_at = NOW()
     WHERE user_id = $1 AND status = 'active'`,
    [params.userId]
  );
  await tx.query(
    `UPDATE entitlements SET status = 'revoked', updated_at = NOW()
     WHERE user_id = $1 AND status = 'active'`,
    [params.userId]
  );

  const subId = uuidv4();
  const periodEnd =
    params.status === 'active'
      ? new Date(Date.now() + params.daysValid * 24 * 60 * 60 * 1000).toISOString()
      : new Date(Date.now() - 1000).toISOString();

  await tx.query(
    `INSERT INTO subscriptions (id, user_id, plan_id, status, current_period_start, current_period_end, external_sub_ref)
     VALUES ($1, $2, $3, $4, NOW(), $5, $6)`,
    [subId, params.userId, plan.id, params.status, periodEnd, `sandbox_${subId.slice(0, 8)}`]
  );

  if (params.status === 'active') {
    await tx.query(
      `INSERT INTO entitlements (
         id, user_id, subscription_id, tier_rank, max_resolution, max_concurrent_devices,
         status, valid_until, granted_by, reason
       ) VALUES ($1, $2, $3, $4, $5, $6, 'active', $7, $8, $9)`,
      [
        uuidv4(),
        params.userId,
        subId,
        plan.tier_rank,
        plan.max_resolution,
        plan.max_concurrent_devices,
        periodEnd,
        params.actorUserId ?? null,
        params.reason
      ]
    );
  } else {
    // Terminate active playback sessions immediately when subscription expires/cancels
    await tx.query(
      `UPDATE playback_sessions SET status = 'revoked', ended_at = NOW()
       WHERE user_id = $1 AND status = 'active'`,
      [params.userId]
    );
  }

  return { subId, plan, periodEnd };
}

subscriptionsRouter.get('/plans', async (_req, res, next) => {
  try {
    const db = getDb();
    const plans = await db.query('SELECT * FROM subscription_plans ORDER BY tier_rank ASC');
    res.json({ plans: plans.rows });
  } catch (err) {
    next(err);
  }
});

subscriptionsRouter.get('/me', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const subRes = await db.query(
      `SELECT s.*, p.name AS plan_name, p.tagline, p.price_cents, p.max_resolution, p.max_concurrent_devices, p.tier_rank
       FROM subscriptions s
       JOIN subscription_plans p ON p.id = s.plan_id
       WHERE s.user_id = $1
       ORDER BY s.created_at DESC
       LIMIT 1`,
      [req.user!.id]
    );
    const entRes = await db.query(
      `SELECT * FROM entitlements
       WHERE user_id = $1 AND status = 'active' AND valid_until > NOW()
       ORDER BY tier_rank DESC LIMIT 1`,
      [req.user!.id]
    );
    const invoicesRes = await db.query(
      `SELECT pe.*, p.name AS plan_name
       FROM payment_events pe
       JOIN subscription_plans p ON p.id = pe.plan_id
       WHERE pe.user_id = $1
       ORDER BY pe.created_at DESC
       LIMIT 20`,
      [req.user!.id]
    );

    res.json({
      subscription: subRes.rows[0] ?? null,
      entitlement: entRes.rows[0] ?? null,
      invoices: invoicesRes.rows
    });
  } catch (err) {
    next(err);
  }
});

subscriptionsRouter.post('/checkout', requireAuth, async (req, res, next) => {
  try {
    const body = checkoutSchema.parse(req.body);
    const db = getDb();
    const idempotencyKey = body.idempotencyKey ?? `chk_${req.user!.id}_${body.planId}_${Date.now()}`;

    const existingEvent = await db.query('SELECT * FROM payment_events WHERE idempotency_key = $1', [idempotencyKey]);
    if (existingEvent.rows.length > 0) {
      res.json({ deduplicated: true, paymentEvent: existingEvent.rows[0] });
      return;
    }

    const result = await db.transaction(async (tx) => {
      const transition = await applySubscriptionTransition(tx, {
        userId: req.user!.id,
        planId: body.planId,
        status: 'active',
        daysValid: 30,
        actorUserId: req.user!.id,
        reason: 'Sandbox checkout completed'
      });

      const eventId = uuidv4();
      const webhookPayload = JSON.stringify({
        idempotencyKey,
        eventType: 'invoice.paid',
        userId: req.user!.id,
        planId: body.planId,
        amountCents: transition.plan.price_cents
      });
      const webhookSig = signWebhookPayload(webhookPayload);

      await tx.query(
        `INSERT INTO payment_events (id, idempotency_key, user_id, plan_id, amount_cents, event_type, status, payload_json)
         VALUES ($1, $2, $3, $4, $5, 'invoice.paid', 'succeeded', $6)`,
        [
          eventId,
          idempotencyKey,
          req.user!.id,
          body.planId,
          transition.plan.price_cents,
          JSON.stringify({ webhookVerified: true, signaturePrefix: webhookSig.slice(0, 12) })
        ]
      );

      await queueNotification(
        {
          userId: req.user!.id,
          recipientEmail: req.user!.email,
          template: 'subscription_activated',
          subject: `Your StreamSphere ${transition.plan.name} plan is active`,
          metadata: { planId: body.planId, periodEnd: transition.periodEnd }
        },
        tx
      );

      await recordAuditLog(
        {
          actorUserId: req.user!.id,
          action: 'subscription.activated',
          entityType: 'subscription',
          entityId: transition.subId,
          details: { planId: body.planId, amountCents: transition.plan.price_cents },
          requestId: req.requestId
        },
        tx
      );

      return transition;
    });

    res.status(201).json({
      activated: true,
      subscriptionId: result.subId,
      plan: result.plan,
      validUntil: result.periodEnd
    });
  } catch (err) {
    next(err);
  }
});

subscriptionsRouter.post('/cancel', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    await db.transaction(async (tx) => {
      await applySubscriptionTransition(tx, {
        userId: req.user!.id,
        planId: 'free',
        status: 'expired',
        daysValid: 0,
        actorUserId: req.user!.id,
        reason: 'User canceled subscription'
      });

      await queueNotification(
        {
          userId: req.user!.id,
          recipientEmail: req.user!.email,
          template: 'subscription_canceled',
          subject: 'Your StreamSphere subscription has ended',
          metadata: {}
        },
        tx
      );

      await recordAuditLog(
        {
          actorUserId: req.user!.id,
          action: 'subscription.canceled',
          entityType: 'user',
          entityId: req.user!.id,
          requestId: req.requestId
        },
        tx
      );
    });

    res.json({ canceled: true });
  } catch (err) {
    next(err);
  }
});

subscriptionsRouter.post('/webhooks/payments', async (req, res, next) => {
  try {
    const signature = req.header('x-streamsphere-signature') ?? '';
    const raw = JSON.stringify(req.body);
    if (!verifyWebhookSignature(raw, signature)) {
      throw unauthorized('Invalid webhook HMAC signature', 'INVALID_WEBHOOK_SIGNATURE');
    }

    const body = webhookSchema.parse(req.body);
    const db = getDb();

    const dup = await db.query('SELECT id FROM payment_events WHERE idempotency_key = $1', [body.idempotencyKey]);
    if (dup.rows.length > 0) {
      res.json({ received: true, deduplicated: true });
      return;
    }

    await db.transaction(async (tx) => {
      const status = body.eventType === 'invoice.paid' ? 'active' : 'expired';
      await applySubscriptionTransition(tx, {
        userId: body.userId,
        planId: body.planId,
        status,
        daysValid: status === 'active' ? 30 : 0,
        reason: `Webhook ${body.eventType}`
      });

      await tx.query(
        `INSERT INTO payment_events (id, idempotency_key, user_id, plan_id, amount_cents, event_type, status, payload_json)
         VALUES ($1, $2, $3, $4, $5, $6, 'processed', $7)`,
        [uuidv4(), body.idempotencyKey, body.userId, body.planId, body.amountCents, body.eventType, JSON.stringify(body)]
      );
    });

    res.json({ received: true, deduplicated: false });
  } catch (err) {
    next(err);
  }
});

subscriptionsRouter.get(
  '/support/users',
  requireAuth,
  requireRole('subscription_support', 'administrator'),
  async (req, res, next) => {
    try {
      const db = getDb();
      const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      const params: unknown[] = [];
      const where = q ? ((params.push(`%${q}%`), 'WHERE u.email ILIKE $1 OR u.full_name ILIKE $1')) : '';

      const rows = await db.query(
        `SELECT u.id, u.email, u.full_name, u.role, u.is_active, u.created_at,
                (SELECT s.plan_id FROM subscriptions s WHERE s.user_id = u.id ORDER BY s.created_at DESC LIMIT 1) AS plan_id,
                (SELECT s.status FROM subscriptions s WHERE s.user_id = u.id ORDER BY s.created_at DESC LIMIT 1) AS subscription_status,
                (SELECT e.tier_rank FROM entitlements e WHERE e.user_id = u.id AND e.status = 'active' AND e.valid_until > NOW() ORDER BY e.tier_rank DESC LIMIT 1) AS active_tier_rank,
                (SELECT e.valid_until FROM entitlements e WHERE e.user_id = u.id AND e.status = 'active' AND e.valid_until > NOW() ORDER BY e.tier_rank DESC LIMIT 1) AS valid_until
         FROM users u
         ${where}
         ORDER BY u.created_at DESC
         LIMIT 50`,
        params
      );

      res.json({ users: rows.rows });
    } catch (err) {
      next(err);
    }
  }
);

subscriptionsRouter.post(
  '/support/grant-entitlement',
  requireAuth,
  requireRole('subscription_support', 'administrator'),
  async (req, res, next) => {
    try {
      const body = supportGrantSchema.parse(req.body);
      const db = getDb();

      const userRes = await db.query<{ id: string; email: string }>('SELECT id, email FROM users WHERE id = $1', [
        body.userId
      ]);
      if (userRes.rows.length === 0) throw notFound('User not found');

      const result = await db.transaction(async (tx) => {
        const transition = await applySubscriptionTransition(tx, {
          userId: body.userId,
          planId: body.planId,
          status: 'active',
          daysValid: body.daysValid,
          actorUserId: req.user!.id,
          reason: body.reason
        });

        await recordAuditLog(
          {
            actorUserId: req.user!.id,
            action: 'support.entitlement_granted',
            entityType: 'user',
            entityId: body.userId,
            details: { planId: body.planId, daysValid: body.daysValid, reason: body.reason },
            requestId: req.requestId
          },
          tx
        );

        await queueNotification(
          {
            userId: body.userId,
            recipientEmail: userRes.rows[0].email,
            template: 'support_entitlement_update',
            subject: 'Your StreamSphere access has been updated',
            metadata: { planId: body.planId, reason: body.reason }
          },
          tx
        );

        return transition;
      });

      res.json({ updated: true, validUntil: result.periodEnd, plan: result.plan });
    } catch (err) {
      next(err);
    }
  }
);

subscriptionsRouter.post(
  '/support/expire-user',
  requireAuth,
  requireRole('subscription_support', 'administrator'),
  async (req, res, next) => {
    try {
      const schema = z.object({ userId: z.string().uuid(), reason: z.string().min(3).max(200) });
      const body = schema.parse(req.body);
      const db = getDb();

      const userRes = await db.query('SELECT id FROM users WHERE id = $1', [body.userId]);
      if (userRes.rows.length === 0) throw notFound('User not found');

      await db.transaction(async (tx) => {
        await applySubscriptionTransition(tx, {
          userId: body.userId,
          planId: 'free',
          status: 'expired',
          daysValid: 0,
          actorUserId: req.user!.id,
          reason: body.reason
        });
        await recordAuditLog(
          {
            actorUserId: req.user!.id,
            action: 'support.subscription_expired',
            entityType: 'user',
            entityId: body.userId,
            details: { reason: body.reason },
            requestId: req.requestId
          },
          tx
        );
      });

      res.json({ expired: true });
    } catch (err) {
      next(err);
    }
  }
);
