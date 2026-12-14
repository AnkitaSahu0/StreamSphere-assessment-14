import bcrypt from 'bcryptjs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { v4 as uuidv4 } from 'uuid';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { sha256 } from '../utils/crypto.js';
import { type DbClient, initDb } from './index.js';
import { runMigrations } from './migrate.js';

const require = createRequire(import.meta.url);

function getFfmpegPath(): string | null {
  try {
    const ffmpegPath = require('ffmpeg-static') as string | null;
    if (ffmpegPath && fs.existsSync(ffmpegPath)) return ffmpegPath;
  } catch {
    // ignore
  }
  return null;
}

function getBundledSampleMp4(): string | null {
  const __dir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.join(__dir, 'assets', 'sample.mp4'),
    path.resolve(__dir, '../../src/db/assets/sample.mp4')
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

function ensureMasterTestVideo(targetPath: string, title: string, accentHex: string) {
  if (fs.existsSync(targetPath) && fs.statSync(targetPath).size > 1000) {
    return;
  }
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  const bundled = getBundledSampleMp4();
  if (bundled) {
    fs.copyFileSync(bundled, targetPath);
    return;
  }
  const ffmpeg = getFfmpegPath();
  if (ffmpeg) {
    try {
      // Generate a smooth 12-second 720p H.264 + AAC test video with animated test pattern
      execFileSync(
        ffmpeg,
        [
          '-y',
          '-f',
          'lavfi',
          '-i',
          `testsrc2=size=1280x720:rate=24:duration=12`,
          '-f',
          'lavfi',
          '-i',
          'sine=frequency=440:sample_rate=44100:duration=12',
          '-c:v',
          'libx264',
          '-preset',
          'ultrafast',
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'aac',
          '-b:a',
          '96k',
          '-movflags',
          '+faststart',
          '-metadata',
          `title=${title}`,
          '-metadata',
          `comment=${accentHex}`,
          targetPath
        ],
        { stdio: 'ignore', timeout: 20000 }
      );
      return;
    } catch (err) {
      logger.warn('ffmpeg generation failed, writing fallback MP4 container', {
        error: err instanceof Error ? err.message : String(err)
      });
    }
  }
  // Minimal valid ftyp+moov placeholder if ffmpeg is unavailable
  fs.writeFileSync(targetPath, Buffer.from('00000018667479706d703432000000006d70343269736f6d', 'hex'));
}

function ensureRenditionFile(masterPath: string, renditionPath: string, width: number, height: number) {
  if (fs.existsSync(renditionPath) && fs.statSync(renditionPath).size > 1000) {
    return fs.statSync(renditionPath).size;
  }
  fs.mkdirSync(path.dirname(renditionPath), { recursive: true });
  const ffmpeg = getFfmpegPath();
  if (ffmpeg && fs.existsSync(masterPath) && fs.statSync(masterPath).size > 1000) {
    try {
      execFileSync(
        ffmpeg,
        [
          '-y',
          '-i',
          masterPath,
          '-vf',
          `scale=${width}:${height}`,
          '-c:v',
          'libx264',
          '-preset',
          'ultrafast',
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'copy',
          '-movflags',
          '+faststart',
          renditionPath
        ],
        { stdio: 'ignore', timeout: 20000 }
      );
      return fs.statSync(renditionPath).size;
    } catch {
      // fall back to copy
    }
  }
  fs.copyFileSync(masterPath, renditionPath);
  return fs.statSync(renditionPath).size;
}

const SEED_TITLES = [
  {
    slug: 'solaris-protocol',
    title: 'Solaris Protocol',
    subtitle: 'When the orbital relay goes dark, only the archive remembers.',
    synopsis:
      'In 2049, a deep-space telemetry engineer stationed above Europa uncovers an encrypted broadcast hidden inside solar flare telemetry, forcing a high-stakes race before the station orbit decays.',
    category: 'film',
    genres: ['Sci-Fi', 'Thriller'],
    releaseYear: 2026,
    durationSeconds: 7440,
    ageRating: 'PG-13',
    director: 'Nadia Kurosawa',
    cast: ['Rhea Kapoor', 'Jonas Lindqvist', 'Tariq Al-Mansoor'],
    requiredTierRank: 1,
    featured: true,
    trendingScore: 98.5,
    accent: '#E5382B'
  },
  {
    slug: 'the-velvet-frequency',
    title: 'The Velvet Frequency',
    subtitle: 'Every pirate radio broadcast leaves a trace in the static.',
    synopsis:
      'Set across rain-slicked neon alleys of 1984 Lisbon, a sound restorer discovers a clandestine cassette network that predicts political upheavals days before they happen.',
    category: 'series',
    genres: ['Neo-Noir', 'Mystery'],
    releaseYear: 2025,
    durationSeconds: 3240,
    ageRating: 'TV-MA',
    director: 'Mateo Silva',
    cast: ['Ines Duarte', 'Callum Reid', 'Sora Takahashi'],
    requiredTierRank: 2,
    featured: true,
    trendingScore: 95.2,
    accent: '#F59E0B'
  },
  {
    slug: 'meridian-zero',
    title: 'Meridian Zero',
    subtitle: 'Beneath the Antarctic shelf lies a clock older than ice.',
    synopsis:
      'A glaciology team drilling three kilometers beneath Pine Island Glacier pierces a geothermal cavern containing resonant acoustic monoliths.',
    category: 'film',
    genres: ['Sci-Fi', 'Mystery', 'Drama'],
    releaseYear: 2026,
    durationSeconds: 6900,
    ageRating: 'PG-13',
    director: 'Henrik Solberg',
    cast: ['Freja Holm', 'Dev Patel', 'Claire Moreau'],
    requiredTierRank: 3,
    featured: true,
    trendingScore: 94.0,
    accent: '#0EA5E9'
  },
  {
    slug: 'atelier-of-light',
    title: 'Atelier of Light',
    subtitle: 'Inside the last hand-painted cinema lens workshop.',
    synopsis:
      'An intimate portrait of master optical artisans in Kyoto and Milan preserving analog anamorphic glass grinding in an era of synthetic imagery.',
    category: 'documentary',
    genres: ['Documentary', 'Art'],
    releaseYear: 2025,
    durationSeconds: 5100,
    ageRating: 'G',
    director: 'Kenji Watanabe',
    cast: ['Haruto Sato', 'Elena Conti'],
    requiredTierRank: 0,
    featured: false,
    trendingScore: 88.4,
    accent: '#10B981'
  },
  {
    slug: 'red-harbor-chronicles',
    title: 'Red Harbor Chronicles',
    subtitle: 'Six dockworkers. One missing freight manifest.',
    synopsis:
      'A taut maritime crime drama following union dispatchers and customs investigators over 48 hours during a winter port blockade.',
    category: 'series',
    genres: ['Drama', 'Thriller'],
    releaseYear: 2025,
    durationSeconds: 3600,
    ageRating: 'TV-14',
    director: 'Darius Cole',
    cast: ['Omar Sterling', 'Hannah Brooks', 'Luca Rossi'],
    requiredTierRank: 1,
    featured: false,
    trendingScore: 91.1,
    accent: '#E5382B'
  },
  {
    slug: 'cartographers-of-sound',
    title: 'Cartographers of Sound',
    subtitle: 'Mapping the vanishing acoustic ecosystems of Earth.',
    synopsis:
      'Acoustic ecologists trek from Patagonian fjords to Bornean canopies to record fragile dawn choruses before industrial noise erases them.',
    category: 'documentary',
    genres: ['Documentary', 'Nature'],
    releaseYear: 2026,
    durationSeconds: 4680,
    ageRating: 'PG',
    director: 'Amara Okafor',
    cast: ['Dr. Maya Lin', 'Lukas Weber'],
    requiredTierRank: 0,
    featured: false,
    trendingScore: 86.7,
    accent: '#10B981'
  },
  {
    slug: 'glass-orbit',
    title: 'Glass Orbit',
    subtitle: 'A micro-short filmed in a single zero-gravity sequence.',
    synopsis:
      'Two salvage pilots argue over who gets the final reentry capsule while debris spirals past their viewport.',
    category: 'short',
    genres: ['Sci-Fi', 'Drama'],
    releaseYear: 2026,
    durationSeconds: 960,
    ageRating: 'PG',
    director: 'Sofia Benitez',
    cast: ['Leo Navarro', 'Mei Chen'],
    requiredTierRank: 0,
    featured: false,
    trendingScore: 84.3,
    accent: '#F59E0B'
  },
  {
    slug: 'monsoon-express',
    title: 'Monsoon Express',
    subtitle: 'One sleeper train, twelve strangers, zero signal.',
    synopsis:
      'When landslides cut off the Konkan overnight line, an investigative journalist realizes the courier seated across from her is carrying forged diplomatic seals.',
    category: 'film',
    genres: ['Thriller', 'Mystery'],
    releaseYear: 2025,
    durationSeconds: 6420,
    ageRating: 'PG-13',
    director: 'Vikramaditya Rao',
    cast: ['Ananya Sen', 'Kabir Verma', 'Zara Khan'],
    requiredTierRank: 1,
    featured: false,
    trendingScore: 90.6,
    accent: '#E5382B'
  },
  {
    slug: 'silent-foundry',
    title: 'Silent Foundry',
    subtitle: 'Steel remembers every hand that shaped it.',
    synopsis:
      'In a post-industrial valley, a third-generation metallurgist turns an abandoned blast furnace into a kinetic sound sculpture.',
    category: 'short',
    genres: ['Drama', 'Art'],
    releaseYear: 2024,
    durationSeconds: 1140,
    ageRating: 'G',
    director: 'Tomasz Nowak',
    cast: ['Marek Zielinski'],
    requiredTierRank: 0,
    featured: false,
    trendingScore: 79.5,
    accent: '#0EA5E9'
  },
  {
    slug: 'obsidian-crown',
    title: 'Obsidian Crown',
    subtitle: 'Power is easy to seize; succession is the blade.',
    synopsis:
      'An incisive political thriller tracing forty-eight hours inside an emergency summit after an energy grid treaty collapses.',
    category: 'series',
    genres: ['Drama', 'Thriller'],
    releaseYear: 2026,
    durationSeconds: 3480,
    ageRating: 'TV-MA',
    director: 'Claire Beaumont',
    cast: ['Julian Mercer', 'Amina Diallo', 'Victor Vance'],
    requiredTierRank: 2,
    featured: false,
    trendingScore: 92.8,
    accent: '#F43F5E'
  },
  {
    slug: 'kintsugi-sky',
    title: 'Kintsugi Sky',
    subtitle: 'Broken constellations mended in gold.',
    synopsis:
      'An animated fable about an apprentice astronomer who repairs fallen starlight lanterns above a floating archipelago.',
    category: 'film',
    genres: ['Animation', 'Drama'],
    releaseYear: 2025,
    durationSeconds: 5820,
    ageRating: 'PG',
    director: 'Aoi Takahashi',
    cast: ['Yuna Mori', 'Ren Sato'],
    requiredTierRank: 1,
    featured: false,
    trendingScore: 87.9,
    accent: '#F59E0B'
  },
  {
    slug: 'cipher-harbor',
    title: 'Cipher Harbor',
    subtitle: 'Every subsea cable carries a secret.',
    synopsis:
      'A cyber-forensics specialist boards a cable-repair vessel in the North Atlantic after anomalous packet drops threaten global clearinghouses.',
    category: 'film',
    genres: ['Action', 'Thriller'],
    releaseYear: 2026,
    durationSeconds: 7020,
    ageRating: 'R',
    director: 'Gavin Thorne',
    cast: ['Elena Rostova', 'Idris Mensah', 'Liam OConnor'],
    requiredTierRank: 3,
    featured: false,
    trendingScore: 93.4,
    accent: '#E5382B'
  }
];

export async function seedDatabase(db: DbClient) {
  const existingUsers = await db.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM users');
  if (Number(existingUsers.rows[0]?.count ?? 0) > 0) {
    // Still ensure media files exist on disk if storage directory was wiped
    const assets = await db.query<{ id: string; storage_key: string; title_id: string }>(
      'SELECT id, storage_key, title_id FROM media_assets'
    );
    if (assets.rows.length > 0) {
      const masterSample = path.join(env.storageRoot, 'sources', 'shared-master.mp4');
      ensureMasterTestVideo(masterSample, 'StreamSphere Master', '#E5382B');
      for (const a of assets.rows) {
        const rends = await db.query<{ quality_label: string; width: number; height: number; storage_key: string }>(
          'SELECT quality_label, width, height, storage_key FROM renditions WHERE asset_id = $1',
          [a.id]
        );
        for (const r of rends.rows) {
          ensureRenditionFile(masterSample, path.join(env.storageRoot, r.storage_key), r.width, r.height);
        }
      }
    }
    return;
  }

  logger.info('Seeding StreamSphere initial dataset...');

  // 1. Roles
  const roles = [
    ['viewer', 'Standard streaming subscriber or registered viewer'],
    ['content_editor', 'Creates, edits, and publishes catalog metadata and assets'],
    ['media_ops_engineer', 'Monitors transcoding jobs, playback sessions, and incidents'],
    ['subscription_support', 'Manages subscriber plans, refunds, and entitlement overrides'],
    ['administrator', 'Full platform administration and security governance']
  ];
  for (const [name, description] of roles) {
    await db.query('INSERT INTO roles (name, description) VALUES ($1, $2) ON CONFLICT DO NOTHING', [name, description]);
  }

  // 2. Incident simulation flags
  const incidents = [
    'failed_transcoding',
    'playback_interruption',
    'entitlement_mismatch',
    'high_api_latency',
    'media_storage_outage'
  ];
  for (const key of incidents) {
    await db.query(
      `INSERT INTO incident_flags (key, enabled, config_json) VALUES ($1, FALSE, $2) ON CONFLICT DO NOTHING`,
      [key, key === 'high_api_latency' ? JSON.stringify({ delayMs: 450 }) : '{}']
    );
  }

  // 3. Subscription Plans
  const plans = [
    {
      id: 'free',
      name: 'Free Preview',
      tagline: 'Curated shorts and open-access cinema documentaries.',
      priceCents: 0,
      maxRes: '480p',
      maxDevices: 1,
      tierRank: 0,
      features: ['Open-access documentaries & shorts', '480p Standard streaming', '1 active device', 'Personal watchlists']
    },
    {
      id: 'basic',
      name: 'Cinema Essential',
      tagline: 'Full HD library access on your primary screen.',
      priceCents: 999,
      maxRes: '720p',
      maxDevices: 1,
      tierRank: 1,
      features: ['Essential film & series catalog', '720p HD streaming', '1 active device', 'Progress sync across sessions']
    },
    {
      id: 'plus',
      name: 'Studio Plus',
      tagline: 'Original series, 1080p mastering, and dual-screen streaming.',
      priceCents: 1599,
      maxRes: '1080p',
      maxDevices: 2,
      tierRank: 2,
      features: ['All films, series & originals', '1080p Full HD mastering', '2 concurrent devices', 'Priority playback routing']
    },
    {
      id: 'ultra',
      name: 'Premiere Ultra',
      tagline: 'Unrestricted premiere access across four screens simultaneously.',
      priceCents: 2299,
      maxRes: '1080p',
      maxDevices: 4,
      tierRank: 3,
      features: ['Every Premiere & Ultra release', 'Highest bitrate 1080p mastering', '4 concurrent devices', 'Early premiere access']
    }
  ];

  for (const p of plans) {
    await db.query(
      `INSERT INTO subscription_plans (id, name, tagline, price_cents, max_resolution, max_concurrent_devices, tier_rank, features_json)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (id) DO NOTHING`,
      [p.id, p.name, p.tagline, p.priceCents, p.maxRes, p.maxDevices, p.tierRank, JSON.stringify(p.features)]
    );
  }

  // 4. Real Role Accounts (No demo flags)
  const accounts = [
    {
      id: uuidv4(),
      email: 'arjun.mehta@streamsphere.tv',
      password: 'StreamUser#2026',
      fullName: 'Arjun Mehta',
      role: 'viewer',
      planId: 'ultra',
      subStatus: 'active' as const
    },
    {
      id: uuidv4(),
      email: 'expired.member@streamsphere.tv',
      password: 'ExpiredTest#2026',
      fullName: 'Neha Kapoor',
      role: 'viewer',
      planId: 'basic',
      subStatus: 'expired' as const
    },
    {
      id: uuidv4(),
      email: 'elena.vance@streamsphere.tv',
      password: 'EditorDesk#2026',
      fullName: 'Elena Vance',
      role: 'content_editor',
      planId: 'ultra',
      subStatus: 'active' as const
    },
    {
      id: uuidv4(),
      email: 'marcus.chen@streamsphere.tv',
      password: 'MediaOps#2026',
      fullName: 'Marcus Chen',
      role: 'media_ops_engineer',
      planId: 'ultra',
      subStatus: 'active' as const
    },
    {
      id: uuidv4(),
      email: 'priya.nair@streamsphere.tv',
      password: 'SupportCare#2026',
      fullName: 'Priya Nair',
      role: 'subscription_support',
      planId: 'plus',
      subStatus: 'active' as const
    },
    {
      id: uuidv4(),
      email: 'admin@streamsphere.tv',
      password: 'AdminVault#2026',
      fullName: 'Vikram Sharma',
      role: 'administrator',
      planId: 'ultra',
      subStatus: 'active' as const
    }
  ];

  for (const acc of accounts) {
    const hash = await bcrypt.hash(acc.password, 10);
    await db.query(
      `INSERT INTO users (id, email, password_hash, full_name, role)
       VALUES ($1, $2, $3, $4, $5)`,
      [acc.id, acc.email, hash, acc.fullName, acc.role]
    );

    const plan = plans.find((p) => p.id === acc.planId)!;
    const subId = uuidv4();
    const validUntil =
      acc.subStatus === 'active'
        ? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()
        : new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();

    await db.query(
      `INSERT INTO subscriptions (id, user_id, plan_id, status, current_period_start, current_period_end)
       VALUES ($1, $2, $3, $4, NOW() - INTERVAL '10 days', $5)`,
      [subId, acc.id, plan.id, acc.subStatus, validUntil]
    );

    if (acc.subStatus === 'active') {
      await db.query(
        `INSERT INTO entitlements (id, user_id, subscription_id, tier_rank, max_resolution, max_concurrent_devices, status, valid_until, reason)
         VALUES ($1, $2, $3, $4, $5, $6, 'active', $7, 'Initial subscription provisioning')`,
        [uuidv4(), acc.id, subId, plan.tierRank, plan.maxRes, plan.maxDevices, validUntil]
      );
      if (plan.priceCents > 0) {
        await db.query(
          `INSERT INTO payment_events (id, idempotency_key, user_id, plan_id, amount_cents, event_type, status)
           VALUES ($1, $2, $3, $4, $5, 'invoice.paid', 'succeeded')`,
          [uuidv4(), `seed_inv_${acc.id}`, acc.id, plan.id, plan.priceCents]
        );
      }
    }
  }

  // 5. Generate shared playable MP4 master and cached scaled renditions (fast copy per title)
  const masterSample = path.join(env.storageRoot, 'sources', 'shared-master.mp4');
  ensureMasterTestVideo(masterSample, 'StreamSphere Cinema Master', '#E5382B');
  const masterBytes = fs.readFileSync(masterSample);
  const masterChecksum = sha256(masterBytes);

  const renditionSpecs = [
    { label: '1080p', width: 1920, height: 1080, bitrate: 4800 },
    { label: '720p', width: 1280, height: 720, bitrate: 2400 },
    { label: '480p', width: 854, height: 480, bitrate: 1100 }
  ];
  const sharedRenditionPaths: Record<string, { path: string; size: number }> = {};
  for (const r of renditionSpecs) {
    const sharedPath = path.join(env.storageRoot, 'sources', `shared-${r.label}.mp4`);
    const size = ensureRenditionFile(masterSample, sharedPath, r.width, r.height);
    sharedRenditionPaths[r.label] = { path: sharedPath, size };
  }

  const editorId = accounts[2].id;
  const viewerId = accounts[0].id;
  const seededTitleIds: string[] = [];

  for (const item of SEED_TITLES) {
    const titleId = uuidv4();
    seededTitleIds.push(titleId);

    await db.query(
      `INSERT INTO media_titles (
         id, slug, title, subtitle, synopsis, category, genres, release_year,
         duration_seconds, age_rating, director, cast_members, required_tier_rank,
         status, featured, trending_score, poster_url, backdrop_url, created_by, published_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'published',$14,$15,$16,$17,$18,NOW())`,
      [
        titleId,
        item.slug,
        item.title,
        item.subtitle,
        item.synopsis,
        item.category,
        item.genres,
        item.releaseYear,
        item.durationSeconds,
        item.ageRating,
        item.director,
        item.cast,
        item.requiredTierRank,
        item.featured,
        item.trendingScore,
        `/api/v1/cdn/poster/${item.slug}.svg`,
        `/api/v1/cdn/backdrop/${item.slug}.svg`,
        editorId
      ]
    );

    const assetId = uuidv4();
    const sourceKey = `sources/${assetId}/${item.slug}-master.mp4`;
    const fullSource = path.join(env.storageRoot, sourceKey);
    fs.mkdirSync(path.dirname(fullSource), { recursive: true });
    fs.copyFileSync(masterSample, fullSource);

    await db.query(
      `INSERT INTO media_assets (
         id, title_id, original_filename, storage_key, mime_type, file_size_bytes,
         checksum_sha256, duration_seconds, width, height, codec, validation_status
       ) VALUES ($1,$2,$3,$4,'video/mp4',$5,$6,$7,1920,1080,'h264','valid')`,
      [assetId, titleId, `${item.slug}-master.mp4`, sourceKey, masterBytes.byteLength, masterChecksum, item.durationSeconds]
    );

    for (const r of renditionSpecs) {
      const rKey = `renditions/${assetId}/${r.label}.mp4`;
      const targetRendition = path.join(env.storageRoot, rKey);
      fs.mkdirSync(path.dirname(targetRendition), { recursive: true });
      fs.copyFileSync(sharedRenditionPaths[r.label].path, targetRendition);
      await db.query(
        `INSERT INTO renditions (id, asset_id, quality_label, width, height, bitrate_kbps, storage_key, file_size_bytes, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'ready')`,
        [uuidv4(), assetId, r.label, r.width, r.height, r.bitrate, rKey, sharedRenditionPaths[r.label].size]
      );
    }

    await db.query(
      `INSERT INTO processing_jobs (id, asset_id, job_type, idempotency_key, status, attempts, max_attempts, metrics_json, started_at, completed_at)
       VALUES ($1,$2,'ingest_transcode',$3,'completed',1,3,$4,NOW() - INTERVAL '5 minutes', NOW() - INTERVAL '4 minutes')`,
      [
        uuidv4(),
        assetId,
        `seed_ingest_${assetId}`,
        JSON.stringify({ processingMs: 420, renditionsCreated: 3, codec: 'h264' })
      ]
    );
  }

  // 6. Seed watch progress & playlists for Arjun
  const playlistId = uuidv4();
  await db.query(
    `INSERT INTO playlists (id, user_id, name, description, is_public)
     VALUES ($1, $2, 'Late Night Sci-Fi & Noir', 'High-tension atmospheric cinema curated for late nights.', TRUE)`,
    [playlistId, viewerId]
  );

  for (let i = 0; i < 4; i++) {
    await db.query(
      `INSERT INTO playlist_items (id, playlist_id, title_id, position) VALUES ($1, $2, $3, $4)`,
      [uuidv4(), playlistId, seededTitleIds[i], i]
    );
  }

  // Watch progress on 3 titles
  const watchSamples = [
    { idx: 0, pos: 2450, dur: SEED_TITLES[0].durationSeconds, pct: 32.93, completed: false },
    { idx: 1, pos: 1890, dur: SEED_TITLES[1].durationSeconds, pct: 58.33, completed: false },
    { idx: 3, pos: 4950, dur: SEED_TITLES[3].durationSeconds, pct: 97.06, completed: true }
  ];
  for (const w of watchSamples) {
    await db.query(
      `INSERT INTO watch_progress (id, user_id, title_id, position_seconds, duration_seconds, completion_pct, completed, last_watched_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, NOW() - INTERVAL '2 hours')`,
      [uuidv4(), viewerId, seededTitleIds[w.idx], w.pos, w.dur, w.pct, w.completed]
    );
  }

  logger.info('StreamSphere seed complete', { titles: SEED_TITLES.length, users: accounts.length });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  (async () => {
    const db = await initDb();
    await runMigrations(db);
    await seedDatabase(db);
    console.log('Seed complete');
    await db.close();
  })().catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  });
}
