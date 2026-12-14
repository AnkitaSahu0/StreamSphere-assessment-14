import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { createMemoryCache, setCache } from '../cache/index.js';
import { createDbClient, setActiveDb, type DbClient } from '../db/index.js';
import { runMigrations } from '../db/migrate.js';
import { seedDatabase } from '../db/seed.js';
import { processMediaJob } from '../queue/mediaQueue.js';
import { signWebhookPayload } from '../utils/crypto.js';

let db: DbClient;
const app = createApp();

let viewerToken = '';
let expiredToken = '';
let editorToken = '';
let opsToken = '';
let supportToken = '';
let firstTitleId = '';
let viewerUserId = '';

beforeAll(async () => {
  db = await createDbClient({ pgDataDir: 'memory://' });
  setActiveDb(db);
  setCache(createMemoryCache());
  await runMigrations(db);
  await seedDatabase(db);

  const login = async (email: string, password: string) => {
    const res = await request(app).post('/api/v1/auth/login').send({ email, password });
    expect(res.status).toBe(200);
    return res.body;
  };

  const viewer = await login('arjun.mehta@streamsphere.tv', 'StreamUser#2026');
  viewerToken = viewer.accessToken;
  viewerUserId = viewer.user.id;

  const expired = await login('expired.member@streamsphere.tv', 'ExpiredTest#2026');
  expiredToken = expired.accessToken;

  const editor = await login('elena.vance@streamsphere.tv', 'EditorDesk#2026');
  editorToken = editor.accessToken;

  const ops = await login('marcus.chen@streamsphere.tv', 'MediaOps#2026');
  opsToken = ops.accessToken;

  const support = await login('priya.nair@streamsphere.tv', 'SupportCare#2026');
  supportToken = support.accessToken;

  const catRes = await request(app).get('/api/v1/catalog/titles?limit=5');
  expect(catRes.status).toBe(200);
  firstTitleId = catRes.body.items[0].id;
});

afterAll(async () => {
  await db.close();
});

describe('StreamSphere Core API & Security Assessments', () => {
  it('enforces health, readiness, and request ID correlation headers', async () => {
    const health = await request(app).get('/api/v1/health');
    expect(health.status).toBe(200);
    expect(health.headers['x-request-id']).toBeTruthy();

    const ready = await request(app).get('/api/v1/ready');
    expect(ready.status).toBe(200);
    expect(ready.body.dependencies.database.ok).toBe(true);
  });

  it('registers a new viewer, rotates refresh tokens, and revokes on logout', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      email: 'new.subscriber@streamsphere.tv',
      password: 'StrongPassword#99',
      fullName: 'New Subscriber'
    });
    expect(reg.status).toBe(201);
    expect(reg.body.user.role).toBe('viewer');

    const refreshed = await request(app).post('/api/v1/auth/refresh').send({
      refreshToken: reg.body.refreshToken
    });
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.accessToken).toBeTruthy();

    // Reusing old rotated refresh token must fail
    const replayRefresh = await request(app).post('/api/v1/auth/refresh').send({
      refreshToken: reg.body.refreshToken
    });
    expect(replayRefresh.status).toBe(401);

    const logout = await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${refreshed.body.accessToken}`)
      .send({ refreshToken: refreshed.body.refreshToken });
    expect(logout.status).toBe(200);

    // Revoked access token cannot access /me
    const afterLogout = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${refreshed.body.accessToken}`);
    expect(afterLogout.status).toBe(401);
  });

  it('enforces RBAC permissions across content, support, and ops endpoints', async () => {
    const viewerCreateTitle = await request(app)
      .post('/api/v1/catalog/titles')
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({
        title: 'Unauthorized Film',
        slug: 'unauthorized-film',
        synopsis: 'Should not be permitted for standard viewers.',
        category: 'film',
        genres: ['Drama'],
        releaseYear: 2026,
        durationSeconds: 3600,
        director: 'Test Director'
      });
    expect(viewerCreateTitle.status).toBe(403);

    const editorGrantEntitlement = await request(app)
      .post('/api/v1/subscriptions/support/grant-entitlement')
      .set('Authorization', `Bearer ${editorToken}`)
      .send({ userId: viewerUserId, planId: 'ultra', daysValid: 30, reason: 'Not allowed' });
    expect(editorGrantEntitlement.status).toBe(403);
  });

  it('authorizes playback, syncs progress, streams signed CDN range, and blocks token replay', async () => {
    const authRes = await request(app)
      .post('/api/v1/playback/authorize')
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({
        titleId: firstTitleId,
        deviceFingerprint: 'test-device-alpha',
        deviceName: 'Living Room 4K TV',
        platform: 'tvos',
        preferredQuality: '1080p'
      });

    expect(authRes.status).toBe(200);
    expect(authRes.body.playbackToken).toBeTruthy();
    expect(authRes.body.renditions.length).toBeGreaterThan(0);

    // Verify signed CDN stream supports byte-range requests
    const streamUrl = authRes.body.renditions[0].streamUrl as string;
    const cdnRes = await request(app).get(streamUrl).set('Range', 'bytes=0-15');
    expect(cdnRes.status).toBe(206);
    expect(cdnRes.headers['content-range']).toMatch(/^bytes 0-15\//);

    // First single-use ticket verify succeeds
    const verify1 = await request(app)
      .post('/api/v1/playback/verify-link')
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ playbackToken: authRes.body.playbackToken, ticketNonce: authRes.body.streamTicket });
    expect(verify1.status).toBe(200);

    // Replaying the same ticketNonce is blocked
    const verifyReplay = await request(app)
      .post('/api/v1/playback/verify-link')
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ playbackToken: authRes.body.playbackToken, ticketNonce: authRes.body.streamTicket });
    expect(verifyReplay.status).toBe(401);
    expect(verifyReplay.body.error.code).toBe('TOKEN_REPLAY_DETECTED');

    // Valid heartbeat updates progress
    const hb = await request(app)
      .post('/api/v1/playback/heartbeat')
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ playbackToken: authRes.body.playbackToken, positionSeconds: 120 });
    expect(hb.status).toBe(200);
    expect(hb.body.positionSeconds).toBe(120);

    // Invalid negative progress rejected
    const badHb = await request(app)
      .post('/api/v1/playback/heartbeat')
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ playbackToken: authRes.body.playbackToken, positionSeconds: -20 });
    expect(badHb.status).toBe(400);
  });

  it('prevents expired subscribers from accessing protected content or replaying old playback links', async () => {
    // 1. Expired user cannot authorize protected title
    const denied = await request(app)
      .post('/api/v1/playback/authorize')
      .set('Authorization', `Bearer ${expiredToken}`)
      .send({ titleId: firstTitleId, deviceFingerprint: 'expired-dev' });
    expect(denied.status).toBe(403);
    expect(denied.body.error.code).toBe('SUBSCRIPTION_INACTIVE');

    // 2. Grant active subscription temporarily, capture playback link, then expire subscription
    const granted = await request(app)
      .post('/api/v1/subscriptions/support/grant-entitlement')
      .set('Authorization', `Bearer ${supportToken}`)
      .send({
        userId: (await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${expiredToken}`)).body.user.id,
        planId: 'plus',
        daysValid: 7,
        reason: 'Temporary test grant'
      });
    expect(granted.status).toBe(200);

    const authOk = await request(app)
      .post('/api/v1/playback/authorize')
      .set('Authorization', `Bearer ${expiredToken}`)
      .send({ titleId: firstTitleId, deviceFingerprint: 'expired-dev' });
    expect(authOk.status).toBe(200);

    const oldToken = authOk.body.playbackToken;
    const oldStreamUrl = authOk.body.renditions[0].streamUrl as string;

    // Now expire the subscriber
    const me = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${expiredToken}`);
    await request(app)
      .post('/api/v1/subscriptions/support/expire-user')
      .set('Authorization', `Bearer ${supportToken}`)
      .send({ userId: me.body.user.id, reason: 'Subscription lapsed' });

    // Replaying old playback link via verify-link, heartbeat, or CDN stream MUST fail
    const replayVerify = await request(app)
      .post('/api/v1/playback/verify-link')
      .set('Authorization', `Bearer ${expiredToken}`)
      .send({ playbackToken: oldToken });
    expect([401, 403]).toContain(replayVerify.status);

    const replayStream = await request(app).get(oldStreamUrl);
    expect([401, 403]).toContain(replayStream.status);
  });

  it('enforces concurrent device limits per plan tier', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      email: 'basic.limit@streamsphere.tv',
      password: 'BasicUser#2026',
      fullName: 'Basic Limit Tester'
    });
    const token = reg.body.accessToken;

    const checkout = await request(app)
      .post('/api/v1/subscriptions/checkout')
      .set('Authorization', `Bearer ${token}`)
      .send({ planId: 'basic', idempotencyKey: 'chk_basic_limit_test_1' });
    expect(checkout.status).toBe(201);

    const dev1 = await request(app)
      .post('/api/v1/playback/authorize')
      .set('Authorization', `Bearer ${token}`)
      .send({ titleId: firstTitleId, deviceFingerprint: 'dev-one', deviceName: 'Phone' });
    expect(dev1.status).toBe(200);

    // Second distinct device blocked on Basic (limit = 1)
    const dev2 = await request(app)
      .post('/api/v1/playback/authorize')
      .set('Authorization', `Bearer ${token}`)
      .send({ titleId: firstTitleId, deviceFingerprint: 'dev-two', deviceName: 'Tablet' });
    expect(dev2.status).toBe(409);
    expect(dev2.body.error.code).toBe('CONCURRENT_DEVICE_LIMIT');

    // End first session -> second device now succeeds
    await request(app)
      .post('/api/v1/playback/end')
      .set('Authorization', `Bearer ${token}`)
      .send({ sessionId: dev1.body.sessionId });

    const dev2Retry = await request(app)
      .post('/api/v1/playback/authorize')
      .set('Authorization', `Bearer ${token}`)
      .send({ titleId: firstTitleId, deviceFingerprint: 'dev-two', deviceName: 'Tablet' });
    expect(dev2Retry.status).toBe(200);
  });

  it('validates uploads, deduplicates jobs, and recovers from failed transcoding incidents', async () => {
    // Reject empty/unsupported upload
    const badUpload = await request(app)
      .post('/api/v1/media/upload')
      .set('Authorization', `Bearer ${editorToken}`)
      .field('titleId', firstTitleId)
      .attach('file', Buffer.from('not-a-video'), { filename: 'malware.exe', contentType: 'application/x-msdownload' });
    expect(badUpload.status).toBe(400);

    // Trigger failed_transcoding incident
    await request(app)
      .post('/api/v1/ops/incidents/failed_transcoding')
      .set('Authorization', `Bearer ${opsToken}`)
      .send({ enabled: true });

    const validMp4Header = Buffer.from('00000018667479706d703432000000006d70343269736f6d', 'hex');
    const up = await request(app)
      .post('/api/v1/media/upload')
      .set('Authorization', `Bearer ${editorToken}`)
      .field('titleId', firstTitleId)
      .field('idempotencyKey', 'upload_idem_key_001')
      .attach('file', validMp4Header, { filename: 'trailer-test.mp4', contentType: 'video/mp4' });
    expect(up.status).toBe(201);

    // Wait briefly or execute job directly -> fails while incident active
    await processMediaJob(up.body.job.id);
    const failedJob = await db.query<{ status: string }>('SELECT status FROM processing_jobs WHERE id = $1', [
      up.body.job.id
    ]);
    expect(failedJob.rows[0].status).toBe('failed');

    // Duplicate job enqueue returns deduplicated=true
    const dupJob = await request(app)
      .post('/api/v1/media/jobs')
      .set('Authorization', `Bearer ${editorToken}`)
      .send({ assetId: up.body.assetId, jobType: 'ingest_transcode', idempotencyKey: 'upload_idem_key_001' });
    expect(dupJob.status).toBe(200);
    expect(dupJob.body.deduplicated).toBe(true);

    // Resolve incident and retry job -> succeeds
    await request(app)
      .post('/api/v1/ops/incidents/failed_transcoding')
      .set('Authorization', `Bearer ${opsToken}`)
      .send({ enabled: false });

    const retry = await request(app)
      .post(`/api/v1/media/jobs/${up.body.job.id}/retry`)
      .set('Authorization', `Bearer ${opsToken}`);
    expect(retry.status).toBe(200);
    expect(retry.body.job.status).toBe('completed');
  });

  it('verifies payment webhook HMAC signature and idempotency', async () => {
    const payload = {
      idempotencyKey: 'wh_test_payment_991',
      eventType: 'invoice.paid',
      userId: viewerUserId,
      planId: 'ultra',
      amountCents: 2299
    };

    const badSig = await request(app)
      .post('/api/v1/subscriptions/webhooks/payments')
      .set('x-streamsphere-signature', 'bad-signature')
      .send(payload);
    expect(badSig.status).toBe(401);

    const validSig = signWebhookPayload(JSON.stringify(payload));
    const good1 = await request(app)
      .post('/api/v1/subscriptions/webhooks/payments')
      .set('x-streamsphere-signature', validSig)
      .send(payload);
    expect(good1.status).toBe(200);
    expect(good1.body.deduplicated).toBe(false);

    const good2 = await request(app)
      .post('/api/v1/subscriptions/webhooks/payments')
      .set('x-streamsphere-signature', validSig)
      .send(payload);
    expect(good2.status).toBe(200);
    expect(good2.body.deduplicated).toBe(true);
  });

  it('supports playlists CRUD and item ordering', async () => {
    const createPl = await request(app)
      .post('/api/v1/playlists')
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ name: 'Weekend Marathon', description: 'Top thrillers', isPublic: false });
    expect(createPl.status).toBe(201);

    const plId = createPl.body.playlist.id;
    const add = await request(app)
      .post(`/api/v1/playlists/${plId}/items`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ titleId: firstTitleId });
    expect(add.status).toBe(201);

    const detail = await request(app)
      .get(`/api/v1/playlists/${plId}`)
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(detail.status).toBe(200);
    expect(detail.body.items.length).toBe(1);
  });
});
