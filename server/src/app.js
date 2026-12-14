import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import cors from 'cors';
import express from 'express';
import { MemoryStore } from './store.js';
import {
  CATEGORIES, CHECKLIST_KEYS, DEFAULT_SETTINGS, FORMATS, PIPELINE_STAGES, PRODUCTION_SPEC,
  assignSlots, buildCalendar, buildInsights, buildYouTubeMetadata, bulkStats, checklistProgress, dryRun,
  ideaVariations, metadataPack, metadataQuality, nextBestAction, nextDailySlot, parseCsv,
  readiness, scoreIdea, scriptMetrics, validateVideo, videoReference
} from './utils.js';
import {
  buildAuthUrl, decryptToken, encryptToken, exchangeCode, fetchChannel,
  refreshAccessToken, resumableUpload, revokeToken, verifyOAuthState,
  youtubeConfig, youtubeConfigStatus
} from './youtube.js';

const id = prefix => `${prefix}-${crypto.randomUUID()}`;
const now = () => new Date().toISOString();
const route = handler => async (req, res) => {
  try { await handler(req, res); }
  catch (error) { res.status(error.status || 400).json({ ok: false, error: error.message }); }
};
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const cleanChecklist = (input = {}, base = {}) => Object.fromEntries(
  CHECKLIST_KEYS.map(key => [key, Boolean(input[key] ?? base[key])])
);
const factStatus = (source1, source2, requested) => {
  if (requested === 'needs_revision') return requested;
  if (source1 && source2) return 'two_sources';
  if (source1 || source2) return 'one_source';
  return 'not_started';
};


export function createApp(baseStore = new MemoryStore(), options = {}) {
  const env = options.env || process.env;
  const fetchImpl = options.fetchImpl || fetch;
  const app = express();
  app.use(cors({ origin: process.env.CLIENT_ORIGIN || true }));
  app.use(express.json({ limit: '1mb' }));

  // --- User accounts (no admin role) ---
  const hashPassword = password => new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(password, salt, 64, (err, key) => err ? reject(err) : resolve(`${salt}:${key.toString('hex')}`));
  });
  const verifyPassword = (password, stored) => new Promise(resolve => {
    const [salt, hash] = String(stored || '').split(':');
    if (!salt || !hash) return resolve(false);
    crypto.scrypt(password, salt, 64, (err, key) => {
      if (err) return resolve(false);
      const expected = Buffer.from(hash, 'hex');
      resolve(key.length === expected.length && crypto.timingSafeEqual(key, expected));
    });
  });
  const publicUser = user => user ? { id: user.id, name: user.name, email: user.email, createdAt: user.createdAt } : null;
  const sessionCookie = (req, token, maxAge) => {
    const secure = env.VERCEL || req.protocol === 'https';
    return `ytstudio_session=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
  };
  const readCookie = req => Object.fromEntries(String(req.headers.cookie || '').split(';')
    .map(part => part.trim().split('=').map(decodeURIComponent)).filter(part => part[0]));
  const startSession = async (req, res, user) => {
    const token = crypto.randomBytes(32).toString('base64url');
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    await baseStore.createSession({
      id: id('session'), userId: user.id, tokenHash,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
    });
    res.setHeader('Set-Cookie', sessionCookie(req, token, 7 * 24 * 60 * 60));
    return token;
  };
  // Scoped store: every query is bound to the logged-in owner.
  const scopedStore = ownerId => ({
    dashboard: () => baseStore.dashboard(ownerId),
    saveVideo: video => baseStore.saveVideo(ownerId, video),
    deleteVideo: videoId => baseStore.deleteVideo(ownerId, videoId),
    savePipeline: item => baseStore.savePipeline(ownerId, item),
    deletePipeline: itemId => baseStore.deletePipeline(ownerId, itemId),
    saveSettings: settings => baseStore.saveSettings(ownerId, settings),
    addEvent: event => baseStore.addEvent(ownerId, event),
    getYouTubeConnection: () => baseStore.getYouTubeConnection(ownerId),
    saveYouTubeConnection: c => baseStore.saveYouTubeConnection(ownerId, c),
    deleteYouTubeConnection: () => baseStore.deleteYouTubeConnection(ownerId),
    listSecrets: () => baseStore.listSecrets(ownerId),
    getSecret: key => baseStore.getSecret(ownerId, key),
    saveSecret: secret => baseStore.saveSecret(ownerId, secret),
    deleteSecret: key => baseStore.deleteSecret(ownerId, key),
    claimVideo: (videoId, claimId) => baseStore.claimVideo(ownerId, videoId, claimId)
  });

  // --- Write-only secrets, encrypted at rest ---
  const SECRET_KEYS = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'MONGODB_URI',
    'TOKEN_ENCRYPTION_KEY', 'BLOB_READ_WRITE_TOKEN', 'CRON_SECRET'];
  const bootstrapKey = () => env.SECRET_MASTER_KEY || env.TOKEN_ENCRYPTION_KEY || '';
  const ephemeralKey = crypto.randomBytes(32).toString('base64');
  const secretMasterKey = () => bootstrapKey() || ephemeralKey;
  const secretsPersistent = () => Boolean(env.MONGODB_URI && bootstrapKey());
  const resolveEnv = async ownerId => {
    const resolved = { ...env };
    const sources = {};
    if (ownerId) {
      for (const secret of await baseStore.listSecrets(ownerId)) {
        try {
          const value = decryptToken(secret.encryptedValue, secretMasterKey());
          if (!resolved[secret.key]) { resolved[secret.key] = value; sources[secret.key] = 'Saved in app'; }
          else sources[secret.key] = 'Environment';
        } catch { sources[secret.key] = 'Saved in app (cannot decrypt)'; }
      }
    }
    for (const key of SECRET_KEYS) if (!sources[key]) sources[key] = resolved[key] ? 'Environment' : 'Missing';
    return { resolved, sources };
  };
  const publicSecrets = async ownerId => {
    const { sources } = await resolveEnv(ownerId);
    const saved = ownerId ? await baseStore.listSecrets(ownerId) : [];
    return SECRET_KEYS.map(key => {
      const record = saved.find(secret => secret.key === key);
      return {
        key, configured: sources[key] !== 'Missing', source: sources[key],
        masked: record ? `••••${record.maskedLast4 || ''}` : (env[key] ? '•••• (environment)' : ''),
        updatedAt: record?.updatedAt || null, persistent: secretsPersistent()
      };
    });
  };

  const requestOrigin = req => {
    if (!req) return '';
    const host = req.get('host');
    const forwarded = String(req.get('x-forwarded-proto') || '').split(',')[0].trim();
    const local = /^(localhost|127\.0\.0\.1)(:|$)/.test(host || '');
    const protocol = forwarded || (local ? req.protocol : 'https');
    return `${protocol}://${host}`;
  };
  const systemStatus = async req => {
    const { resolved, sources } = await resolveEnv(req?.user?.id);
    const youtube = youtubeConfigStatus(resolved, requestOrigin(req));
    return {
      authRequired: true, user: publicUser(req?.user),
      demoMode: !resolved.MONGODB_URI,
      mongoConfigured: Boolean(resolved.MONGODB_URI),
      environment: env.VERCEL ? 'Vercel' : 'Local',
      productionSpec: PRODUCTION_SPEC,
      youtube,
      env: { ...youtube.env, BLOB_READ_WRITE_TOKEN: Boolean(resolved.BLOB_READ_WRITE_TOKEN), CRON_SECRET: Boolean(resolved.CRON_SECRET) },
      secretSources: sources, secretsPersistent: secretsPersistent(),
      storage: { blobConfigured: Boolean(resolved.BLOB_READ_WRITE_TOKEN), fileUrlsSupported: true },
      warnings: [
        ...(!secretsPersistent() ? ['Saved secrets are temporary until MONGODB_URI and a bootstrap TOKEN_ENCRYPTION_KEY are set in Vercel.'] : []),
        ...(!resolved.MONGODB_URI ? ['MongoDB is not configured. Data and secrets are temporary demo data and can reset.'] : []),
        ...(youtube.missing.length ? [`YouTube connection needs: ${youtube.missing.join(', ')}.`] : [])
      ]
    };
  };
  const publicConnection = connection => {
    if (!connection) return null;
    const { encryptedRefreshToken, ...safe } = connection;
    return { ...safe, hasRefreshToken: Boolean(encryptedRefreshToken) };
  };

  // Public: health, auth, OAuth callback, cron. Everything else needs a user session.
  app.use('/api', async (req, res, next) => {
    const publicPaths = ['/health', '/auth/signup', '/auth/login', '/youtube/callback', '/cron/auto-check'];
    const token = req.headers.authorization?.replace(/^Bearer\s+/i, '') || readCookie(req).ytstudio_session;
    if (token) {
      const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
      const session = await baseStore.findSession(tokenHash);
      if (session && new Date(session.expiresAt) > new Date()) {
        req.user = await baseStore.findUserById(session.userId);
        req.sessionTokenHash = tokenHash;
        if (req.user) req.store = scopedStore(req.user.id);
      }
    }
    if (publicPaths.includes(req.path)) return next();
    if (!req.user) return res.status(401).json({ ok: false, error: 'Log in to continue.', authRequired: true });
    // Cookie-auth mutations need a custom header (CSRF defence with SameSite=Lax).
    if (!['GET', 'HEAD'].includes(req.method) && !req.headers.authorization &&
        req.headers['x-requested-with'] !== 'ytstudio') {
      return res.status(403).json({ ok: false, error: 'Missing request header. Refresh the page and try again.' });
    }
    return next();
  });

  const event = async (req, videoId, name, detail) => req.store.addEvent({ id: id('event'), videoId, event: name, detail, createdAt: now() });
  const enrichVideo = video => ({ ...video, quality: metadataQuality(video), checklistProgress: checklistProgress(video.checklist) });
  const enrichPipeline = item => ({
    ...item, scores: item.scores || scoreIdea(item),
    scriptMetrics: scriptMetrics(item.script, item.hook),
    checklistProgress: checklistProgress(item.checklist)
  });
  const dashboard = async req => {
    const raw = await req.store.dashboard();
    const data = {
      ...raw,
      settings: { channelConfirmed: false, ...raw.settings },
      videos: raw.videos.map(enrichVideo),
      pipeline: raw.pipeline.map(enrichPipeline)
    };
    return {
      ...data, youtubeConnection: publicConnection(raw.youtubeConnection),
      readiness: readiness(data), dryRun: dryRun(data),
      insights: buildInsights(data), bulk: bulkStats(data), calendar: buildCalendar(data.videos, data.settings.dailyTime, 14, new Date(), data.settings.timezone),
      nextAction: nextBestAction(data), system: await systemStatus(req)
    };
  };
  const findVideo = async (req, videoId) => {
    const data = await req.store.dashboard();
    const video = data.videos.find(item => item.id === videoId);
    if (!video) throw fail('Video not found.', 404);
    return { data, video };
  };
  const findPipeline = async (req, itemId) => {
    const data = await req.store.dashboard();
    const item = data.pipeline.find(entry => entry.id === itemId);
    if (!item) throw fail('Pipeline item not found.', 404);
    return { data, item };
  };
  const approveVideo = async (req, video, data, schedule = true) => {
    buildYouTubeMetadata(video, data.settings); // Validate before approval unlocks anything.
    video.status = schedule ? 'scheduled' : 'approved';
    video.approvedAt = now(); video.error = null;
    if (schedule && !video.publishAt) {
      video.privacy = 'private';
      video.publishAt = nextDailySlot(data.videos, data.settings.dailyTime, new Date(), data.settings.timezone, data.settings.skipWeekdays || []);
      data.videos.push(video); // Reserve the slot during bulk actions.
    }
    await req.store.saveVideo(video);
    await event(req, video.id, 'approved', video.title);
    return enrichVideo(video);
  };

  app.get('/api/health', route(async (req, res) => {
    if (!req.user) return res.json({ ok: true, system: await systemStatus(req) });
    const data = await dashboard(req);
    res.json({ ok: true, system: data.system, readiness: data.readiness, dryRun: data.dryRun });
  }));
  app.post('/api/auth/signup', route(async (req, res) => {
    const name = String(req.body.name || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    if (!name) throw new Error('Enter your name.');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Enter a valid email address.');
    if (password.length < 8) throw new Error('Password must be at least 8 characters.');
    if (await baseStore.findUserByEmail(email)) throw fail('An account with this email already exists. Log in instead.', 409);
    const user = await baseStore.createUser({
      id: id('user'), name, email, passwordHash: await hashPassword(password),
      createdAt: now()
    });
    const token = await startSession(req, res, user);
    res.status(201).json({ ok: true, user: publicUser(user), token });
  }));
  app.post('/api/auth/login', route(async (req, res) => {
    const email = String(req.body.email || '').trim().toLowerCase();
    const user = await baseStore.findUserByEmail(email);
    if (!user || !(await verifyPassword(String(req.body.password || ''), user.passwordHash))) {
      throw fail('Email or password is incorrect.', 401);
    }
    const token = await startSession(req, res, user);
    res.json({ ok: true, user: publicUser(user), token });
  }));
  app.post('/api/auth/logout', route(async (req, res) => {
    if (req.sessionTokenHash) await baseStore.deleteSession(req.sessionTokenHash);
    res.setHeader('Set-Cookie', sessionCookie(req, '', 0));
    res.json({ ok: true });
  }));
  app.get('/api/auth/me', route(async (req, res) => {
    res.json({ ok: true, user: publicUser(req.user), system: await systemStatus(req) });
  }));
  app.put('/api/auth/profile', route(async (req, res) => {
    const name = String(req.body.name || '').trim();
    if (!name) throw new Error('Enter your name.');
    const user = await baseStore.updateUser(req.user.id, { name });
    await event(req, null, 'profile_updated', 'Profile name updated.');
    res.json({ ok: true, user: publicUser(user) });
  }));
  app.post('/api/auth/change-password', route(async (req, res) => {
    const current = String(req.body.currentPassword || '');
    const next = String(req.body.newPassword || '');
    if (!(await verifyPassword(current, req.user.passwordHash))) throw fail('Current password is incorrect.', 401);
    if (next.length < 8) throw new Error('New password must be at least 8 characters.');
    await baseStore.updateUser(req.user.id, { passwordHash: await hashPassword(next) });
    await baseStore.deleteUserSessions(req.user.id);
    const token = await startSession(req, res, req.user);
    await event(req, null, 'password_changed', 'Password changed. Other sessions were signed out.');
    res.json({ ok: true, token });
  }));
  app.delete('/api/auth/account', route(async (req, res) => {
    if (req.body.confirm !== 'DELETE') throw new Error('Type DELETE to confirm account deletion.');
    if (!(await verifyPassword(String(req.body.password || ''), req.user.passwordHash))) {
      throw fail('Password is incorrect.', 401);
    }
    await baseStore.deleteUser(req.user.id);
    res.setHeader('Set-Cookie', sessionCookie(req, '', 0));
    res.json({ ok: true, deleted: true });
  }));
  app.get('/api/auth/export', route(async (req, res) => {
    const data = await dashboard(req);
    const { youtubeConnection, system, ...safe } = data;
    res.json({
      ok: true, exportedAt: now(), user: publicUser(req.user),
      videos: safe.videos, pipeline: safe.pipeline, settings: safe.settings, events: safe.events,
      note: 'Secrets and tokens are never included in exports.'
    });
  }));

  // --- Secrets control (write-only, masked, audited without values) ---
  const validateSecretValue = (key, value) => {
    const clean = String(value || '').trim();
    if (!clean) throw new Error('Enter a value first.');
    if (key === 'GOOGLE_CLIENT_ID' && !/\.apps\.googleusercontent\.com$/.test(clean)) {
      throw new Error('Google Client ID should end with .apps.googleusercontent.com.');
    }
    if (key === 'MONGODB_URI' && !/^mongodb(\+srv)?:\/\//.test(clean)) {
      throw new Error('MongoDB URI must start with mongodb:// or mongodb+srv://.');
    }
    if (key === 'TOKEN_ENCRYPTION_KEY') {
      const ok = /^[a-f0-9]{64}$/i.test(clean) || Buffer.from(clean, 'base64').length === 32;
      if (!ok) throw new Error('Encryption key must be 32 bytes: 64 hex characters or base64 from the generator.');
    }
    if (clean.length < 8) throw new Error('That value looks too short. Check and try again.');
    return clean;
  };
  app.get('/api/secrets', route(async (req, res) => {
    res.json({
      ok: true, secrets: await publicSecrets(req.user.id),
      persistent: secretsPersistent(),
      note: secretsPersistent()
        ? 'Secrets are encrypted in MongoDB and never shown again.'
        : 'Temporary demo storage: set MONGODB_URI and a bootstrap TOKEN_ENCRYPTION_KEY in Vercel so saved secrets persist.'
    });
  }));
  app.put('/api/secrets/:key', route(async (req, res) => {
    const key = req.params.key;
    if (!SECRET_KEYS.includes(key)) throw fail('Unknown secret name.', 404);
    if (req.body.confirm !== true) throw new Error('Confirm replacement before saving this secret.');
    const value = validateSecretValue(key, req.body.value);
    if (env.VERCEL && !secretsPersistent()) {
      throw new Error('Cannot persist secrets yet. Set MONGODB_URI and TOKEN_ENCRYPTION_KEY in Vercel first, redeploy, then save secrets here.');
    }
    // Changing the encryption key re-encrypts the YouTube refresh token safely.
    if (key === 'TOKEN_ENCRYPTION_KEY') {
      const connection = await req.store.getYouTubeConnection();
      if (connection?.encryptedRefreshToken) {
        const { resolved } = await resolveEnv(req.user.id);
        let refreshToken;
        try {
          refreshToken = decryptToken(connection.encryptedRefreshToken, resolved.TOKEN_ENCRYPTION_KEY);
        } catch {
          throw new Error('Existing YouTube token cannot be decrypted with the current key. Reconnect YouTube before changing the key.');
        }
        connection.encryptedRefreshToken = encryptToken(refreshToken, value);
        await req.store.saveYouTubeConnection(connection);
      }
    }
    await req.store.saveSecret({
      id: `${req.user.id}:${key}`, key,
      encryptedValue: encryptToken(value, secretMasterKey()),
      maskedLast4: value.slice(-4), updatedAt: now()
    });
    await event(req, null, 'secret_saved', `${key} saved (value hidden).`);
    res.json({
      ok: true, secrets: await publicSecrets(req.user.id),
      note: key === 'MONGODB_URI'
        ? 'Saved. MongoDB URI changes need the same value in Vercel env and a redeploy to become the live database.'
        : 'Secret saved. It will not be shown again.'
    });
  }));
  app.delete('/api/secrets/:key', route(async (req, res) => {
    const key = req.params.key;
    if (!SECRET_KEYS.includes(key)) throw fail('Unknown secret name.', 404);
    if (req.body.confirm !== true) throw new Error('Confirm deletion before removing this secret.');
    await req.store.deleteSecret(key);
    await event(req, null, 'secret_deleted', `${key} deleted (value hidden).`);
    res.json({ ok: true, secrets: await publicSecrets(req.user.id) });
  }));
  app.post('/api/secrets/:key/test', route(async (req, res) => {
    const key = req.params.key;
    if (!SECRET_KEYS.includes(key)) throw fail('Unknown secret name.', 404);
    let value = req.body.value ? validateSecretValue(key, req.body.value) : '';
    if (!value) {
      const { resolved } = await resolveEnv(req.user.id);
      value = resolved[key] || '';
      if (!value) throw new Error(`${key} is not configured yet.`);
    }
    if (key === 'MONGODB_URI') {
      const mongoose = (await import('mongoose')).default;
      const connection = mongoose.createConnection(value, { serverSelectionTimeoutMS: 5000 });
      try {
        await connection.asPromise();
        await connection.close();
        return res.json({ ok: true, result: 'MongoDB connection works.' });
      } catch {
        await connection.close().catch(() => null);
        throw new Error('MongoDB connection failed. Check the URI, database user, password, and Atlas network access.');
      }
    }
    if (key === 'GOOGLE_CLIENT_ID') return res.json({ ok: true, result: 'Client ID format looks correct. Full proof happens during Connect YouTube.' });
    if (key === 'GOOGLE_CLIENT_SECRET') return res.json({ ok: true, result: 'Client secret is present. It is verified during Connect YouTube.' });
    if (key === 'TOKEN_ENCRYPTION_KEY') {
      const probe = decryptToken(encryptToken('probe', value), value);
      return res.json({ ok: probe === 'probe', result: 'Encryption key works for AES-256-GCM.' });
    }
    if (key === 'BLOB_READ_WRITE_TOKEN') return res.json({ ok: true, result: 'Storage token is present. It is verified on first file upload.' });
    return res.json({ ok: true, result: 'Cron secret is present. Vercel Cron must send it as a Bearer token.' });
  }));
  app.get('/api/system', route(async (req, res) => res.json({ ok: true, system: await systemStatus(req) })));
  app.get('/api/dashboard', route(async (req, res) => res.json({ ok: true, ...(await dashboard(req)) })));
  app.get('/api/insights', route(async (req, res) => {
    const data = await dashboard(req);
    res.json({ ok: true, insights: data.insights, readiness: data.readiness });
  }));
  app.get('/api/calendar', route(async (req, res) => {
    const data = await dashboard(req);
    res.json({ ok: true, calendar: data.calendar, coverage: data.insights.coverage });
  }));

  app.post('/api/ideas/variations', route(async (req, res) => {
    const category = CATEGORIES.includes(req.body.category) ? req.body.category : 'Science';
    const format = FORMATS.includes(req.body.format) ? req.body.format : 'Why?';
    res.json({ ok: true, variations: ideaVariations(req.body.topic, category, format) });
  }));
  app.post('/api/ideas/score', route(async (req, res) => {
    res.json({ ok: true, scores: scoreIdea(req.body), scriptMetrics: scriptMetrics(req.body.script, req.body.hook) });
  }));

  app.post('/api/videos', route(async (req, res) => {
    const data = await req.store.dashboard();
    const clean = validateVideo({
      fileName: '', filePath: '', description: '', tags: [], privacy: data.settings.defaultPrivacy,
      publishAt: null, notes: '', category: 'Science', format: 'Why?', thumbnailText: '',
      script: '', source1: '', source2: '', ...req.body
    });
    const video = {
      ...clean, id: id('video'), status: 'draft', youtubeId: null, youtubeUrl: null,
      error: null, views: null, createdAt: now(), approvedAt: null, uploadedAt: null,
      category: CATEGORIES.includes(clean.category) ? clean.category : 'Science',
      format: FORMATS.includes(clean.format) ? clean.format : 'Why?',
      factCheckStatus: factStatus(clean.source1, clean.source2, clean.factCheckStatus),
      scores: scoreIdea(clean), checklist: cleanChecklist(clean.checklist)
    };
    video.reference = videoReference(video);
    const existing = data.videos.find(item => item.reference === video.reference);
    if (existing) return res.json({ ok: true, alreadyExists: true, video: enrichVideo(existing) });
    await req.store.saveVideo(video);
    await event(req, video.id, 'draft_created', video.title);
    return res.status(201).json({ ok: true, video: enrichVideo(video) });
  }));

  app.put('/api/videos/:id', route(async (req, res) => {
    const { video } = await findVideo(req, req.params.id);
    const updated = validateVideo({ ...video, ...req.body, id: video.id, status: video.status });
    updated.reference = videoReference(updated);
    updated.scores = scoreIdea(updated);
    updated.checklist = cleanChecklist(req.body.checklist, video.checklist);
    updated.factCheckStatus = factStatus(updated.source1, updated.source2, updated.factCheckStatus);
    await req.store.saveVideo(updated);
    await event(req, video.id, 'video_updated', updated.title);
    res.json({ ok: true, video: enrichVideo(updated) });
  }));
  app.delete('/api/videos/:id', route(async (req, res) => {
    const { video } = await findVideo(req, req.params.id);
    await req.store.deleteVideo(video.id);
    await event(req, video.id, 'video_deleted', video.title);
    res.json({ ok: true });
  }));
  app.post('/api/videos/bulk', route(async (req, res) => {
    const ids = Array.isArray(req.body.ids) ? [...new Set(req.body.ids.map(String))] : [];
    if (!ids.length) throw new Error('Select at least one video.');
    const action = req.body.action;
    if (!['approve_schedule', 'approve', 'back_to_draft', 'delete', 'retry_failed'].includes(action)) throw new Error('Invalid bulk action.');
    const data = await req.store.dashboard();
    const results = [];
    for (const videoId of ids) {
      const video = data.videos.find(item => item.id === videoId);
      if (!video) { results.push({ id: videoId, ok: false, error: 'Not found.' }); continue; }
      if (action === 'delete') {
        await req.store.deleteVideo(video.id); await event(req, video.id, 'video_deleted', video.title);
        results.push({ id: videoId, ok: true });
      } else if (action === 'back_to_draft') {
        Object.assign(video, { status: 'draft', publishAt: null, approvedAt: null, error: null });
        await req.store.saveVideo(video); await event(req, video.id, 'back_to_draft', video.title);
        results.push({ id: videoId, ok: true, video: enrichVideo(video) });
      } else if (action === 'retry_failed') {
        // Only clear failures retry. Uncertain uploads need Studio inspection.
        if (video.status === 'needs_check' || video.status === 'uploading') {
          results.push({ id: videoId, ok: false, error: 'Uncertain upload. Check YouTube Studio first; never blind-retry.' });
        } else if (video.status !== 'failed') {
          results.push({ id: videoId, ok: false, error: 'Only failed videos can be retried.' });
        } else {
          video.status = video.publishAt && new Date(video.publishAt) > new Date() ? 'scheduled' : 'approved';
          video.publishAt = video.status === 'scheduled' ? video.publishAt : null;
          video.error = null; video.claimId = null;
          await req.store.saveVideo(video); await event(req, video.id, 'retry_queued', video.title);
          results.push({ id: videoId, ok: true, video: enrichVideo(video) });
        }
      } else if (video.status !== 'draft') {
        results.push({ id: videoId, ok: false, error: 'Only drafts can be bulk approved.' });
      } else {
        results.push({ id: videoId, ok: true, video: await approveVideo(req, video, data, action === 'approve_schedule') });
      }
    }
    res.json({ ok: true, results });
  }));

  // --- Bulk import and auto-scheduler ---
  const importRows = async (req, rows, dryRunOnly) => {
    const data = await req.store.dashboard();
    const seen = new Set(data.videos.map(v => v.reference));
    const results = [];
    for (const [index, row] of rows.entries()) {
      try {
        if (!row || typeof row !== 'object') throw new Error('Row must be an object.');
        const tags = Array.isArray(row.tags) ? row.tags : String(row.tags || '').split(/[;|,]/).map(t => t.trim()).filter(Boolean);
        const clean = validateVideo({
          fileName: row.fileName || '', filePath: '', fileUrl: row.fileUrl || '', blobUrl: row.blobUrl || '',
          title: row.title || '', description: row.description || '', tags,
          privacy: 'private', publishAt: row.publishAt || null, notes: row.notes || '',
          category: CATEGORIES.includes(row.category) ? row.category : 'Science',
          format: FORMATS.includes(row.format) ? row.format : 'Why?',
          thumbnailText: row.thumbnailText || '', script: row.script || '',
          source1: row.source1 || '', source2: row.source2 || ''
        });
        if (clean.fileName && !/\.(mp4|mov|webm)$/i.test(clean.fileName)) throw new Error('File name must end in .mp4, .mov, or .webm.');
        if (clean.fileUrl && !/^https:\/\//.test(clean.fileUrl)) throw new Error('File URL must use HTTPS.');
        const video = {
          ...clean, id: id('video'), status: 'draft', youtubeId: null, youtubeUrl: null,
          error: null, views: null, createdAt: now(), approvedAt: null, uploadedAt: null,
          factCheckStatus: factStatus(clean.source1, clean.source2), scores: scoreIdea(clean),
          checklist: cleanChecklist(row.checklist)
        };
        video.reference = videoReference(video);
        if (seen.has(video.reference)) {
          results.push({ row: index + 1, ok: false, duplicate: true, title: video.title, error: 'Duplicate of an existing video.' });
          continue;
        }
        seen.add(video.reference);
        if (!dryRunOnly) {
          await req.store.saveVideo(video);
          await event(req, video.id, 'bulk_imported', video.title);
        }
        results.push({ row: index + 1, ok: true, title: video.title, video: dryRunOnly ? null : enrichVideo(video) });
      } catch (error) {
        results.push({ row: index + 1, ok: false, title: row?.title || '', error: error.message });
      }
    }
    return results;
  };
  app.post('/api/videos/import', route(async (req, res) => {
    let rows = Array.isArray(req.body.rows) ? req.body.rows : [];
    if (req.body.csv) rows = parseCsv(req.body.csv);
    if (req.body.json) {
      try { rows = JSON.parse(req.body.json); } catch { throw new Error('JSON import is not valid JSON.'); }
      if (!Array.isArray(rows)) throw new Error('JSON import must be an array of video objects.');
    }
    if (!rows.length) throw new Error('Add at least one video row to import.');
    if (rows.length > 200) throw new Error('Bulk import limit is 200 videos at a time.');
    const dryRunOnly = Boolean(req.body.dryRun);
    const results = await importRows(req, rows, dryRunOnly);
    res.json({
      ok: true, dryRun: dryRunOnly, results,
      saved: dryRunOnly ? 0 : results.filter(r => r.ok).length,
      errors: results.filter(r => !r.ok).length
    });
  }));
  const schedulePlan = async (req, ids, rules = {}) => {
    const data = await req.store.dashboard();
    let videos = ids.map(videoId => data.videos.find(v => v.id === videoId)).filter(Boolean);
    if (!videos.length) throw fail('Select at least one video to schedule.', 404);
    const blocked = videos.filter(v => ['uploaded', 'uploading', 'needs_check'].includes(v.status));
    if (blocked.length) throw new Error(`Cannot schedule uncertain or uploaded videos: ${blocked.map(v => v.title).join(', ')}`);
    if (rules.shuffle) videos = [...videos].sort(() => Math.random() - 0.5);
    const others = data.videos.filter(v => !ids.includes(v.id));
    const slots = assignSlots(others, videos.length, {
      dailyTime: rules.dailyTime || data.settings.dailyTime,
      startDate: rules.startDate || data.settings.scheduleStartDate || '',
      postsPerDay: rules.postsPerDay || data.settings.postsPerDay || 1,
      spacingHours: rules.spacingHours || data.settings.spacingHours || 4,
      timezone: rules.timezone || data.settings.timezone || 'Asia/Karachi',
      skipWeekdays: rules.skipWeekdays ?? data.settings.skipWeekdays ?? []
    });
    return { data, plan: videos.map((video, index) => ({ video, publishAt: slots[index] })) };
  };
  app.post('/api/videos/schedule-preview', route(async (req, res) => {
    const ids = Array.isArray(req.body.ids) ? req.body.ids.map(String) : [];
    const { plan } = await schedulePlan(req, ids, req.body.rules || {});
    res.json({
      ok: true,
      preview: plan.map(({ video, publishAt }) => ({
        id: video.id, title: video.title, status: video.status, publishAt,
        label: new Date(publishAt).toLocaleString('en-GB', { timeZone: 'Asia/Karachi', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
      }))
    });
  }));
  app.post('/api/videos/auto-schedule', route(async (req, res) => {
    const ids = Array.isArray(req.body.ids) ? req.body.ids.map(String) : [];
    const rules = req.body.rules || {};
    const { data, plan } = await schedulePlan(req, ids, rules);
    const drafts = plan.filter(({ video }) => video.status === 'draft');
    if (drafts.length && data.settings.approvalRequired !== false && req.body.approve !== true) {
      throw new Error('Approval is required. Confirm approval to auto-schedule drafts.');
    }
    const batchId = id('batch');
    const scheduled = [];
    for (const { video, publishAt } of plan) {
      buildYouTubeMetadata({ ...video, privacy: 'private', publishAt }, data.settings);
      Object.assign(video, {
        status: 'scheduled', privacy: 'private', publishAt,
        approvedAt: video.approvedAt || now(), error: null, claimId: null,
        scheduleBatchId: batchId,
        scheduleRule: {
          dailyTime: rules.dailyTime || data.settings.dailyTime, postsPerDay: Number(rules.postsPerDay || 1),
          spacingHours: Number(rules.spacingHours || 4), startDate: rules.startDate || '', shuffle: Boolean(rules.shuffle)
        }
      });
      video.reference = videoReference(video);
      await req.store.saveVideo(video);
      await event(req, video.id, 'auto_scheduled', `${video.title} -> ${publishAt}`);
      scheduled.push(enrichVideo(video));
    }
    res.json({ ok: true, batchId, scheduled });
  }));

  app.post('/api/videos/export', route(async (req, res) => {
    const data = await req.store.dashboard();
    const ids = Array.isArray(req.body.ids) && req.body.ids.length ? req.body.ids : data.videos.map(v => v.id);
    const packs = ids.map(videoId => data.videos.find(v => v.id === videoId)).filter(Boolean).map(v => metadataPack(v, data.settings));
    if (!packs.length) throw fail('No videos found to export.', 404);
    res.json({ ok: true, pack: { exportedAt: now(), count: packs.length, videos: packs } });
  }));
  app.get('/api/videos/:id/export', route(async (req, res) => {
    const { data, video } = await findVideo(req, req.params.id);
    res.json({ ok: true, pack: metadataPack(video, data.settings) });
  }));
  app.post('/api/videos/:id/approve', route(async (req, res) => {
    const { data, video } = await findVideo(req, req.params.id);
    res.json({ ok: true, video: await approveVideo(req, video, data, req.body.schedule !== false) });
  }));
  app.post('/api/videos/:id/schedule', route(async (req, res) => {
    const { data, video } = await findVideo(req, req.params.id);
    if (!['approved', 'scheduled'].includes(video.status)) throw new Error('Approve the video before scheduling it.');
    video.privacy = 'private';
    video.publishAt = nextDailySlot(data.videos.filter(item => item.id !== video.id), data.settings.dailyTime, new Date(), data.settings.timezone, data.settings.skipWeekdays || []);
    video.status = 'scheduled';
    await req.store.saveVideo(video); await event(req, video.id, 'scheduled', video.publishAt);
    res.json({ ok: true, video: enrichVideo(video) });
  }));
  app.post('/api/videos/:id/reschedule', route(async (req, res) => {
    const { data, video } = await findVideo(req, req.params.id);
    if (!['approved', 'scheduled'].includes(video.status)) throw new Error('Only approved videos can be rescheduled.');
    const publishAt = req.body.publishAt ? new Date(req.body.publishAt).toISOString() : nextDailySlot(data.videos.filter(v => v.id !== video.id), data.settings.dailyTime, new Date(), data.settings.timezone, data.settings.skipWeekdays || []);
    const clash = data.videos.some(v => v.id !== video.id && v.publishAt && new Date(v.publishAt).toISOString() === publishAt);
    if (clash) throw new Error('That publish slot is already occupied.');
    Object.assign(video, validateVideo({ ...video, privacy: 'private', publishAt }), { status: 'scheduled' });
    video.reference = videoReference(video);
    await req.store.saveVideo(video); await event(req, video.id, 'rescheduled', publishAt);
    res.json({ ok: true, video: enrichVideo(video) });
  }));
  app.post('/api/calendar/fill', route(async (req, res) => {
    const data = await req.store.dashboard();
    const video = req.body.videoId
      ? data.videos.find(v => v.id === req.body.videoId)
      : data.videos.find(v => v.status === 'draft');
    if (!video) throw fail('No draft is available to fill the next slot.', 404);
    if (video.status !== 'draft') throw new Error('Only a draft can fill an empty slot through approval.');
    const approved = await approveVideo(req, video, data, true);
    res.json({ ok: true, video: approved, calendar: buildCalendar((await req.store.dashboard()).videos, data.settings.dailyTime, 14, new Date(), data.settings.timezone) });
  }));
  app.post('/api/videos/:id/back-to-draft', route(async (req, res) => {
    const { video } = await findVideo(req, req.params.id);
    Object.assign(video, { status: 'draft', publishAt: null, approvedAt: null, error: null });
    await req.store.saveVideo(video); await event(req, video.id, 'back_to_draft', video.title);
    res.json({ ok: true, video: enrichVideo(video) });
  }));
  app.post('/api/videos/:id/duplicate', route(async (req, res) => {
    const { video } = await findVideo(req, req.params.id);
    const copy = {
      ...video, id: id('video'), title: `${video.title} (copy)`.slice(0, 100), status: 'draft',
      publishAt: null, youtubeId: null, youtubeUrl: null, approvedAt: null, uploadedAt: null, createdAt: now()
    };
    copy.reference = videoReference(copy);
    await req.store.saveVideo(copy); await event(req, copy.id, 'draft_created', copy.title);
    res.status(201).json({ ok: true, video: enrichVideo(copy) });
  }));
  app.post('/api/videos/:id/result', route(async (req, res) => {
    const { video } = await findVideo(req, req.params.id);
    const { status, youtubeId, youtubeUrl, error } = req.body;
    if (!['uploaded', 'failed', 'needs_check'].includes(status)) throw new Error('Invalid upload result.');
    if (status === 'uploaded' && (!youtubeId || !youtubeUrl)) throw new Error('Record the verified YouTube ID and URL before marking uploaded.');
    Object.assign(video, {
      status, youtubeId: youtubeId || null, youtubeUrl: youtubeUrl || null,
      error: error || null, uploadedAt: status === 'uploaded' ? now() : null
    });
    await req.store.saveVideo(video); await event(req, video.id, status, youtubeUrl || error || video.title);
    res.json({ ok: true, video: enrichVideo(video) });
  }));

  app.post('/api/pipeline', route(async (req, res) => {
    const data = await req.store.dashboard();
    const title = String(req.body.title || '').trim();
    if (!title) throw new Error('Idea title is required.');
    const item = {
      id: id('pipeline'), dayNumber: Math.max(0, ...data.pipeline.map(entry => entry.dayNumber)) + 1,
      title, hook: String(req.body.hook || ''), script: String(req.body.script || ''),
      category: CATEGORIES.includes(req.body.category) ? req.body.category : 'Science',
      format: FORMATS.includes(req.body.format) ? req.body.format : 'Why?',
      visualNotes: String(req.body.visualNotes || '10-12 different scenes. No repeated visual.'),
      thumbnailText: String(req.body.thumbnailText || ''), targetSeconds: Number(req.body.targetSeconds || 26),
      source1: String(req.body.source1 || ''), source2: String(req.body.source2 || ''),
      stage: PIPELINE_STAGES.includes(req.body.stage) ? req.body.stage : 'idea',
      notes: String(req.body.notes || ''), videoId: null, updatedAt: now(),
      checklist: cleanChecklist(req.body.checklist)
    };
    item.factCheckStatus = factStatus(item.source1, item.source2, req.body.factCheckStatus);
    item.scores = scoreIdea(item);
    await req.store.savePipeline(item);
    res.status(201).json({ ok: true, item: enrichPipeline(item) });
  }));
  app.put('/api/pipeline/:id', route(async (req, res) => {
    const { item } = await findPipeline(req, req.params.id);
    const allowed = ['title', 'hook', 'script', 'category', 'format', 'visualNotes', 'thumbnailText', 'targetSeconds', 'source1', 'source2', 'factCheckStatus', 'stage', 'notes', 'checklist'];
    for (const key of allowed) if (key in req.body) item[key] = req.body[key];
    if (!PIPELINE_STAGES.includes(item.stage)) throw new Error('Invalid pipeline stage.');
    if (!CATEGORIES.includes(item.category)) item.category = 'Science';
    if (!FORMATS.includes(item.format)) item.format = 'Why?';
    item.checklist = cleanChecklist(req.body.checklist, item.checklist);
    item.factCheckStatus = factStatus(item.source1, item.source2, item.factCheckStatus);
    item.scores = scoreIdea(item); item.updatedAt = now();
    await req.store.savePipeline(item);
    res.json({ ok: true, item: enrichPipeline(item) });
  }));
  app.put('/api/pipeline/:id/production', route(async (req, res) => {
    const { item } = await findPipeline(req, req.params.id);
    for (const key of ['hook', 'script', 'visualNotes', 'thumbnailText', 'targetSeconds', 'source1', 'source2', 'factCheckStatus', 'notes']) {
      if (key in req.body) item[key] = req.body[key];
    }
    item.checklist = cleanChecklist(req.body.checklist, item.checklist);
    // Sources are evidence, not a checkbox shortcut.
    item.checklist.sources = Boolean(item.source1 && item.source2);
    item.checklist.script = scriptMetrics(item.script, item.hook).words >= 50;
    item.factCheckStatus = factStatus(item.source1, item.source2, item.factCheckStatus);
    item.scores = scoreIdea(item); item.updatedAt = now();
    await req.store.savePipeline(item);
    await event(req, item.videoId, 'production_updated', item.title);
    res.json({ ok: true, item: enrichPipeline(item) });
  }));
  app.delete('/api/pipeline/:id', route(async (req, res) => {
    await req.store.deletePipeline(req.params.id);
    res.json({ ok: true });
  }));
  app.post('/api/pipeline/:id/to-draft', route(async (req, res) => {
    const { data, item } = await findPipeline(req, req.params.id);
    if (!item?.title) throw new Error('Add a title before creating a draft.');
    if (item.videoId) {
      const existing = data.videos.find(video => video.id === item.videoId);
      if (existing) return res.json({ ok: true, alreadyExists: true, video: enrichVideo(existing) });
    }
    const video = validateVideo({
      id: id('video'), fileName: '', filePath: '', title: item.title,
      description: (data.settings.descriptionTemplate || '{hook}').replaceAll('{hook}', item.hook).replaceAll('{title}', item.title),
      tags: data.settings.defaultTags || ['history facts', 'science facts', 'shorts'], privacy: 'private', publishAt: null,
      status: 'draft', youtubeId: null, youtubeUrl: null, error: null, views: null,
      category: item.category, format: item.format, thumbnailText: item.thumbnailText,
      script: item.script, source1: item.source1, source2: item.source2,
      factCheckStatus: item.factCheckStatus, scores: item.scores || scoreIdea(item),
      checklist: cleanChecklist(item.checklist), notes: item.notes,
      createdAt: now(), approvedAt: null, uploadedAt: null
    });
    video.reference = videoReference(video);
    const duplicate = data.videos.find(entry => entry.reference === video.reference);
    if (duplicate) return res.json({ ok: true, alreadyExists: true, video: enrichVideo(duplicate) });
    await req.store.saveVideo(video);
    Object.assign(item, { videoId: video.id, stage: 'approval', updatedAt: now() });
    await req.store.savePipeline(item);
    await event(req, video.id, 'draft_created', video.title);
    return res.status(201).json({ ok: true, video: enrichVideo(video) });
  }));


  // --- YouTube OAuth connection ---
  const ytConfig = async req => youtubeConfig((await resolveEnv(req.user?.id)).resolved, requestOrigin(req));
  const testReadiness = async req => {
    const data = await req.store.dashboard();
    const connection = await req.store.getYouTubeConnection();
    const config = youtubeConfigStatus((await resolveEnv(req.user?.id)).resolved);
    const blockers = [];
    if (config.missing.length) blockers.push(`Missing environment variables: ${config.missing.join(', ')}.`);
    if (!connection) blockers.push('Connect the YouTube channel first.');
    if (connection?.status === 'needs_reconnect') blockers.push('YouTube access was revoked or expired. Reconnect the channel.');
    if (!data.videos.some(v => ['approved', 'scheduled'].includes(v.status) && v.privacy === 'private')) {
      blockers.push('Approve one exact video privately before the test upload.');
    }
    return {
      ready: blockers.length === 0, blockers,
      connected: Boolean(connection), channel: publicConnection(connection),
      testUploadStatus: data.settings.testUploadStatus,
      connectionStatus: data.settings.connectionStatus, config
    };
  };
  const freshAccessToken = async req => {
    const config = await ytConfig(req);
    const connection = await req.store.getYouTubeConnection();
    if (!connection?.encryptedRefreshToken) throw fail('Connect the YouTube channel first.', 423);
    try {
      const tokens = await refreshAccessToken(config, decryptToken(connection.encryptedRefreshToken, config.TOKEN_ENCRYPTION_KEY), fetchImpl);
      if (tokens.refresh_token) {
        connection.encryptedRefreshToken = encryptToken(tokens.refresh_token, config.TOKEN_ENCRYPTION_KEY);
      }
      connection.lastRefreshAt = now(); connection.status = 'connected';
      await req.store.saveYouTubeConnection(connection);
      return { config, connection, accessToken: tokens.access_token };
    } catch (error) {
      if (error.code === 'invalid_grant' || /revoked|expired/i.test(error.message)) {
        connection.status = 'needs_reconnect';
        await req.store.saveYouTubeConnection(connection);
        throw fail('YouTube access was revoked or expired. Reconnect the channel in Setup.', 423);
      }
      throw error;
    }
  };

  app.get('/api/youtube/status', route(async (req, res) => {
    const connection = await req.store.getYouTubeConnection();
    res.json({
      ok: true, config: youtubeConfigStatus((await resolveEnv(req.user?.id)).resolved, requestOrigin(req)),
      connected: Boolean(connection), channel: publicConnection(connection),
      test: await testReadiness(req)
    });
  }));
  app.get('/api/youtube/connect', route(async (req, res) => {
    const config = await ytConfig(req);
    if (!config.ready) {
      return res.status(400).json({
        ok: false, missing: config.missing, redirectUri: config.redirectUri,
        error: `Cannot connect yet. Add these Vercel environment variables first: ${config.missing.join(', ')}.`
      });
    }
    return res.json({ ok: true, url: buildAuthUrl(config, req.user.id), redirectUri: config.redirectUri, scopes: config.scopes });
  }));
  app.get('/api/youtube/callback', route(async (req, res) => {
    const statePayload = (() => {
      try { return JSON.parse(Buffer.from(String(req.query.state || '').split('.')[0], 'base64url')); }
      catch { return {}; }
    })();
    if (statePayload.userId) {
      req.user = await baseStore.findUserById(statePayload.userId);
      if (req.user) req.store = scopedStore(req.user.id);
    }
    const config = await ytConfig(req);
    const home = config.appUrl || requestOrigin(req);
    const back = params => res.redirect(`${home}/?view=setup&${params}`);
    if (req.query.error) return back(`youtube_error=${encodeURIComponent(`Google sign-in was cancelled or denied: ${req.query.error}`)}`);
    if (!config.ready) return back(`youtube_error=${encodeURIComponent(`Missing environment variables: ${config.missing.join(', ')}`)}`);
    if (!req.user || !verifyOAuthState(req.query.state, config.GOOGLE_CLIENT_SECRET)) {
      return back(`youtube_error=${encodeURIComponent('OAuth state check failed. Start Connect again from Setup.')}`);
    }
    if (!req.query.code) return back(`youtube_error=${encodeURIComponent('Google did not return an authorization code.')}`);
    try {
      const tokens = await exchangeCode(config, String(req.query.code), fetchImpl);
      const channel = await fetchChannel(tokens.access_token, fetchImpl);
      const existing = await req.store.getYouTubeConnection();
      const refreshToken = tokens.refresh_token ||
        (existing?.channelId === channel.channelId && existing.encryptedRefreshToken
          ? decryptToken(existing.encryptedRefreshToken, config.TOKEN_ENCRYPTION_KEY) : '');
      if (!refreshToken) {
        return back(`youtube_error=${encodeURIComponent('Google did not return a refresh token. Remove this app from Google Account permissions, then connect again and approve consent.')}`);
      }
      await req.store.saveYouTubeConnection({
        id: 'youtube', ...channel,
        encryptedRefreshToken: encryptToken(refreshToken, config.TOKEN_ENCRYPTION_KEY),
        scopes: config.scopes, status: 'connected', connectedAt: now(), lastRefreshAt: now()
      });
      const data = await req.store.dashboard();
      const sameChannel = data.settings.channelId === channel.channelId;
      await req.store.saveSettings({
        ...data.settings, id: 'settings',
        channelName: channel.channelTitle, channelHandle: channel.channelHandle || data.settings.channelHandle,
        channelUrl: channel.channelHandle ? `https://www.youtube.com/${channel.channelHandle}` : `https://www.youtube.com/channel/${channel.channelId}`,
        channelId: channel.channelId, channelConfirmed: true,
        connectionStatus: sameChannel && data.settings.testUploadStatus === 'passed' ? 'verified' : 'login_done',
        testUploadStatus: sameChannel ? data.settings.testUploadStatus : 'not_done'
      });
      await event(req, null, 'youtube_connected', `${channel.channelTitle} ${channel.channelHandle}`);
      return back('youtube=connected');
    } catch (error) {
      return back(`youtube_error=${encodeURIComponent(error.message)}`);
    }
  }));
  app.post('/api/youtube/refresh', route(async (req, res) => {
    const { connection, accessToken } = await freshAccessToken(req);
    const channel = await fetchChannel(accessToken, fetchImpl);
    const saved = await req.store.saveYouTubeConnection({ ...connection, ...channel, status: 'connected', lastRefreshAt: now() });
    await event(req, null, 'youtube_refreshed', channel.channelTitle);
    res.json({ ok: true, channel: publicConnection(saved) });
  }));
  app.post('/api/youtube/disconnect', route(async (req, res) => {
    const config = await ytConfig(req);
    const connection = await req.store.getYouTubeConnection();
    if (connection?.encryptedRefreshToken && config.TOKEN_ENCRYPTION_KEY) {
      try { await revokeToken(decryptToken(connection.encryptedRefreshToken, config.TOKEN_ENCRYPTION_KEY), fetchImpl); } catch { /* Still clear locally. */ }
    }
    await req.store.deleteYouTubeConnection();
    const data = await req.store.dashboard();
    await req.store.saveSettings({
      ...data.settings, id: 'settings', connectionStatus: 'not_connected',
      channelConfirmed: false, testUploadStatus: 'not_done'
    });
    await event(req, null, 'youtube_disconnected', connection?.channelTitle || 'No channel was connected.');
    res.json({ ok: true, connected: false });
  }));
  app.get('/api/youtube/test-readiness', route(async (req, res) => {
    res.json({ ok: true, test: await testReadiness(req) });
  }));

  // Shared upload path for browser file, stored URL, and Vercel Blob URL.
  const performUpload = async (req, video, buffer, contentType, isTest) => {
    const data = await req.store.dashboard();
    if (data.settings.approvalRequired !== false && !['approved', 'scheduled', 'uploading'].includes(video.status)) {
      throw fail('Upload is locked until this exact video is approved.', 423);
    }
    const connection = await req.store.getYouTubeConnection();
    if (!connection || connection.status === 'needs_reconnect') throw fail('Connect the YouTube channel in Setup first.', 423);
    if (!data.settings.channelConfirmed) throw fail('Confirm the connected channel in Setup first.', 423);
    if (isTest && video.privacy !== 'private') throw fail('Test upload must start private.', 423);
    if (!isTest && data.settings.testUploadStatus !== 'passed') {
      throw fail('Run the private test upload before normal uploading.', 423);
    }
    if (!buffer?.length) throw fail('Attach a video file or add an accessible file URL first. File storage is not configured for this video.', 400);
    if (buffer.length > 256 * 1024 * 1024) throw fail('Video file is too large for this upload path (256 MB limit).', 413);
    const { accessToken } = await freshAccessToken(req);
    const metadata = buildYouTubeMetadata(isTest ? { ...video, privacy: 'private', publishAt: null } : video, data.settings);
    try {
      const result = await resumableUpload({ accessToken, metadata, buffer, contentType, fetchImpl });
      Object.assign(video, {
        status: 'uploaded', youtubeId: result.youtubeId, youtubeUrl: result.youtubeUrl,
        uploadedAt: now(), error: null
      });
      await req.store.saveVideo(video);
      if (isTest) {
        const fresh = await req.store.dashboard();
        await req.store.saveSettings({
          ...fresh.settings, id: 'settings', testUploadStatus: 'passed', connectionStatus: 'verified'
        });
      }
      await event(req, video.id, isTest ? 'test_upload_passed' : 'uploaded', result.youtubeUrl);
      return { video: enrichVideo(video), ...result };
    } catch (error) {
      // Uncertain results need Studio inspection, never a blind retry.
      Object.assign(video, { status: error.uncertain ? 'needs_check' : 'failed', error: error.message });
      await req.store.saveVideo(video);
      await event(req, video.id, video.status, error.message);
      throw fail(error.message, error.uncertain ? 502 : 400);
    }
  };
  const bufferFromUrl = async fileUrl => {
    let url;
    try { url = new URL(fileUrl); } catch { throw new Error('File URL is invalid.'); }
    if (url.protocol !== 'https:') throw new Error('File URL must use HTTPS.');
    if (/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(url.hostname)) {
      throw new Error('File URL must be publicly accessible, not a local address.');
    }
    const response = await fetchImpl(url);
    if (!response.ok) throw new Error(`Could not fetch the video file (${response.status}). Check the file URL.`);
    return {
      buffer: Buffer.from(await response.arrayBuffer()),
      contentType: response.headers.get('content-type') || 'video/mp4'
    };
  };

  app.post('/api/videos/:id/upload', route(async (req, res) => {
    const { video } = await findVideo(req, req.params.id);
    const fileUrl = req.body.fileUrl || video.fileUrl || video.blobUrl || '';
    if (!fileUrl) {
      const data = await req.store.dashboard();
      if (!['approved', 'scheduled'].includes(video.status)) {
        return res.status(423).json({ ok: false, error: 'Upload is locked until this exact video is approved.' });
      }
      if (!data.settings.channelConfirmed || data.settings.testUploadStatus !== 'passed') {
        return res.status(423).json({ ok: false, error: 'Upload is locked until the channel is connected and the private test upload passes.' });
      }
      return res.status(400).json({ ok: false, error: 'No video file is attached. Select a file in Publish Control or add an accessible HTTPS file URL.' });
    }
    const { buffer, contentType } = await bufferFromUrl(fileUrl);
    const result = await performUpload(req, video, buffer, contentType, Boolean(req.body.testUpload));
    res.json({ ok: true, ...result });
  }));
  app.post('/api/videos/:id/upload-file', express.raw({ type: () => true, limit: '256mb' }), route(async (req, res) => {
    const { video } = await findVideo(req, req.params.id);
    const isTest = req.query.test === 'true';
    const result = await performUpload(req, video, req.body, req.headers['content-type'] || 'video/mp4', isTest);
    res.json({ ok: true, ...result });
  }));
  app.put('/api/videos/:id/file', route(async (req, res) => {
    const { video } = await findVideo(req, req.params.id);
    const { fileName, fileSize, fileType, fileUrl, blobUrl } = req.body;
    if (fileName && !/\.(mp4|mov|webm)$/i.test(fileName)) throw new Error('Use an MP4, MOV, or WebM video file.');
    if (fileSize && Number(fileSize) > 256 * 1024 * 1024) throw new Error('Video file is too large (256 MB limit).');
    if (fileUrl) await bufferFromUrl(fileUrl).then(({ buffer }) => {
      if (!buffer.length) throw new Error('File URL returned an empty file.');
    });
    Object.assign(video, {
      fileName: fileName || video.fileName || '', fileSize: Number(fileSize || video.fileSize || 0),
      fileType: fileType || video.fileType || '', fileUrl: fileUrl || video.fileUrl || '',
      blobUrl: blobUrl || video.blobUrl || ''
    });
    video.reference = videoReference(video);
    await req.store.saveVideo(video);
    await event(req, video.id, 'file_attached', video.fileName || video.fileUrl);
    res.json({ ok: true, video: enrichVideo(video) });
  }));
  // Optional Vercel Blob client-upload token endpoint.
  app.post('/api/blob/upload', route(async (req, res) => {
    const { resolved } = await resolveEnv(req.user.id);
    if (!resolved.BLOB_READ_WRITE_TOKEN) {
      return res.status(400).json({
        ok: false,
        error: 'Vercel Blob is not configured. Add BLOB_READ_WRITE_TOKEN in Vercel, or paste an accessible HTTPS file URL instead.'
      });
    }
    const { handleUpload } = await import('@vercel/blob/client').catch(() => ({}));
    if (!handleUpload) return res.status(501).json({ ok: false, error: 'Blob client package is not installed in this deployment.' });
    const json = await handleUpload({
      body: req.body, request: req, token: resolved.BLOB_READ_WRITE_TOKEN,
      onBeforeGenerateToken: async pathname => {
        if (!/\.(mp4|mov|webm)$/i.test(pathname)) throw new Error('Use an MP4, MOV, or WebM video file.');
        return { allowedContentTypes: ['video/mp4', 'video/quicktime', 'video/webm'], maximumSizeInBytes: 256 * 1024 * 1024 };
      },
      onUploadCompleted: async () => {}
    });
    return res.json(json);
  }));

  const EDITABLE_SETTINGS = [
    'dailyTime', 'timezone', 'category', 'categoryId', 'language', 'defaultPrivacy',
    'madeForKids', 'syntheticMedia', 'paidPlacement', 'approvalRequired', 'automationPaused',
    'channelName', 'channelHandle', 'channelUrl', 'postsPerDay', 'spacingHours',
    'scheduleStartDate', 'shuffleOrder', 'skipWeekdays', 'autoScheduleEnabled',
    'retryPolicy', 'maxUploadsPerRun', 'maxUploadsPerDay', 'autoCheckIntervalMinutes',
    'descriptionTemplate', 'defaultTags', 'titleTemplate', 'pinnedCommentTemplate',
    'contentCategories', 'contentFormats', 'targetDurationSeconds', 'wordsPerMinute',
    'minScenes', 'maxScenes', 'maxSceneSeconds', 'factCheckSourcesRequired',
    'qualityThreshold', 'notifyOnFailure', 'notifyOnUpload'
  ];
  const validateSettings = settings => {
    if (!/^\d{2}:\d{2}$/.test(settings.dailyTime)) throw new Error('Daily time must use HH:MM.');
    try { new Intl.DateTimeFormat('en-US', { timeZone: settings.timezone }); }
    catch { throw new Error('Timezone is invalid. Use an IANA name such as Asia/Karachi.'); }
    if (!['public', 'unlisted', 'private'].includes(settings.defaultPrivacy)) throw new Error('Default privacy is invalid.');
    if (!['manual', 'safe_auto'].includes(settings.retryPolicy)) throw new Error('Retry policy must be manual or safe_auto.');
    settings.postsPerDay = Math.max(1, Math.min(6, Number(settings.postsPerDay || 1)));
    settings.spacingHours = Math.max(1, Math.min(12, Number(settings.spacingHours || 4)));
    settings.maxUploadsPerRun = Math.max(1, Math.min(20, Number(settings.maxUploadsPerRun || 3)));
    settings.maxUploadsPerDay = Math.max(1, Math.min(50, Number(settings.maxUploadsPerDay || 6)));
    settings.skipWeekdays = Array.isArray(settings.skipWeekdays)
      ? [...new Set(settings.skipWeekdays.map(Number).filter(day => day >= 0 && day <= 6))] : [];
    settings.defaultTags = Array.isArray(settings.defaultTags)
      ? settings.defaultTags.map(String).map(t => t.trim()).filter(Boolean)
      : String(settings.defaultTags || '').split(',').map(t => t.trim()).filter(Boolean);
    for (const key of ['contentCategories', 'contentFormats']) {
      if (typeof settings[key] === 'string') settings[key] = settings[key].split(',').map(v => v.trim()).filter(Boolean);
    }
    return settings;
  };
  const saveSettingsWithAudit = async (req, next, label) => {
    const data = await req.store.dashboard();
    const changed = EDITABLE_SETTINGS.filter(key => JSON.stringify(data.settings[key]) !== JSON.stringify(next[key]));
    await req.store.saveSettings(next);
    await event(req, null, 'settings_updated', `${label}: ${changed.join(', ') || 'no changes'}`);
    return { settings: next, changed };
  };
  app.get('/api/settings/export', route(async (req, res) => {
    const data = await req.store.dashboard();
    const exported = Object.fromEntries(EDITABLE_SETTINGS.map(key => [key, data.settings[key] ?? DEFAULT_SETTINGS[key]]));
    res.json({ ok: true, settings: exported, exportedAt: now() });
  }));
  app.post('/api/settings/import', route(async (req, res) => {
    const incoming = req.body.settings || req.body;
    if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) throw new Error('Import must be a settings JSON object.');
    const unknown = Object.keys(incoming).filter(key => !EDITABLE_SETTINGS.includes(key));
    if (unknown.length) throw new Error(`Unknown or protected settings cannot be imported: ${unknown.join(', ')}`);
    const data = await req.store.dashboard();
    const settings = validateSettings({ ...DEFAULT_SETTINGS, ...data.settings, ...incoming, id: 'settings' });
    const result = await saveSettingsWithAudit(req, settings, 'Settings imported');
    res.json({ ok: true, ...result });
  }));
  app.post('/api/settings/reset', route(async (req, res) => {
    const data = await req.store.dashboard();
    const settings = validateSettings({
      ...data.settings, ...DEFAULT_SETTINGS, id: 'settings',
      channelName: data.settings.channelName, channelHandle: data.settings.channelHandle,
      channelUrl: data.settings.channelUrl, channelId: data.settings.channelId,
      connectionStatus: data.settings.connectionStatus, channelConfirmed: data.settings.channelConfirmed,
      testUploadStatus: data.settings.testUploadStatus
    });
    const result = await saveSettingsWithAudit(req, settings, 'Settings reset to defaults');
    res.json({ ok: true, ...result });
  }));
  app.put('/api/settings', route(async (req, res) => {
    const data = await req.store.dashboard();
    const settings = { ...DEFAULT_SETTINGS, ...data.settings, id: 'settings' };
    for (const key of EDITABLE_SETTINGS) if (key in req.body) settings[key] = req.body[key];
    validateSettings(settings);
    const result = await saveSettingsWithAudit(req, settings, 'Settings saved');
    res.json({ ok: true, ...result });
  }));
  app.put('/api/connection', route(async (req, res) => {
    const data = await req.store.dashboard();
    const settings = { channelConfirmed: false, ...data.settings, id: 'settings' };
    for (const key of ['channelName', 'channelHandle', 'channelUrl', 'connectionStatus', 'channelConfirmed', 'testUploadStatus']) {
      if (key in req.body) settings[key] = req.body[key];
    }
    if (!['not_connected', 'login_done', 'verified'].includes(settings.connectionStatus)) throw new Error('Invalid connection status.');
    if (!['not_done', 'passed', 'failed'].includes(settings.testUploadStatus)) throw new Error('Invalid test upload status.');
    // Verified status requires confirmation plus a passed test; no shortcuts.
    if (settings.connectionStatus === 'verified' && (!settings.channelConfirmed || settings.testUploadStatus !== 'passed')) {
      throw new Error('Channel cannot be verified before confirmation and the test upload pass.');
    }
    if (settings.channelConfirmed && settings.testUploadStatus === 'passed') settings.connectionStatus = 'verified';
    await req.store.saveSettings(settings);
    await event(req, null, 'connection_updated', `${settings.channelName} ${settings.channelHandle}`);
    res.json({ ok: true, settings });
  }));
  const runAutoCheck = async (req, processDue = false) => {
    const data = await req.store.dashboard();
    const settings = { channelConfirmed: false, ...data.settings };
    const connection = await req.store.getYouTubeConnection();
    const nowMs = Date.now();
    const due = data.videos.filter(video =>
      ['approved', 'scheduled'].includes(video.status) && video.publishAt &&
      new Date(video.publishAt).getTime() <= nowMs + 2 * 60 * 60 * 1000
    );
    const result = { due: due.length, processed: 0, uploaded: 0, failed: 0, needsCheck: 0, skipped: 0, rescheduled: 0 };
    let summary;
    if (settings.automationPaused) summary = 'Automation is paused. Nothing was uploaded.';
    else if (!connection || connection.status === 'needs_reconnect') summary = 'YouTube channel is not connected. Nothing was uploaded.';
    else if (!settings.channelConfirmed) summary = 'Channel is not confirmed yet. Nothing was uploaded.';
    else if (settings.testUploadStatus !== 'passed') summary = 'Private test upload has not passed yet. Nothing was uploaded.';
    else if (!processDue) summary = `${due.length} due video${due.length === 1 ? '' : 's'} found. Cron will upload due items with durable file storage.`;
    else {
      const maxRun = Math.max(1, Number(settings.maxUploadsPerRun || 3));
      for (const candidate of due.slice(0, maxRun)) {
        // Missed slots move forward instead of uploading with a past publish time.
        if (new Date(candidate.publishAt).getTime() <= nowMs) {
          const fresh = await req.store.dashboard();
          candidate.publishAt = nextDailySlot(fresh.videos.filter(v => v.id !== candidate.id), settings.dailyTime, new Date(), settings.timezone, settings.skipWeekdays || []);
          candidate.status = 'scheduled';
          await req.store.saveVideo(candidate);
          await event(req, candidate.id, 'slot_missed_rescheduled', candidate.publishAt);
          result.rescheduled += 1;
          continue;
        }
        const fileUrl = candidate.fileUrl || candidate.blobUrl || '';
        if (!fileUrl) { result.skipped += 1; continue; } // Durable storage required for unattended upload.
        const claimed = await req.store.claimVideo(candidate.id, id('claim'));
        if (!claimed) { result.skipped += 1; continue; } // Another run already claimed it.
        result.processed += 1;
        try {
          const { buffer, contentType } = await bufferFromUrl(fileUrl);
          await performUpload(req, claimed, buffer, contentType, false);
          result.uploaded += 1;
        } catch (error) {
          const after = (await req.store.dashboard()).videos.find(v => v.id === candidate.id);
          if (after?.status === 'needs_check') result.needsCheck += 1;
          else if (after?.status === 'uploading') {
            // File fetch failed before upload started: safe to requeue.
            after.status = 'scheduled'; after.claimId = null; after.error = error.message;
            await req.store.saveVideo(after);
            result.failed += 1;
          } else result.failed += 1;
        }
      }
      summary = `Auto-check processed ${result.processed}: ${result.uploaded} uploaded, ${result.failed} failed, ${result.needsCheck} needs check, ${result.skipped} skipped, ${result.rescheduled} rescheduled.`;
    }
    settings.lastAutoCheckAt = now(); settings.lastAutoCheckSummary = summary;
    await req.store.saveSettings(settings);
    await event(req, null, 'auto_check', summary);
    return { ...result, summary };
  };
  app.post('/api/auto-check', route(async (req, res) => {
    res.json({ ok: true, ...(await runAutoCheck(req, Boolean(req.body.processDue))) });
  }));
  // Vercel Cron calls this with CRON_SECRET. It uploads only due, approved, stored files.
  app.get('/api/cron/auto-check', route(async (req, res) => {
    const provided = req.headers.authorization?.replace(/^Bearer\s+/i, '') || '';
    if (!provided) return res.status(401).json({ ok: false, error: 'Missing cron secret.' });
    const owners = await baseStore.listOwnerIds();
    const results = [];
    for (const ownerId of owners) {
      const { resolved } = await resolveEnv(ownerId);
      if (!resolved.CRON_SECRET || provided !== resolved.CRON_SECRET) continue;
      const user = await baseStore.findUserById(ownerId);
      const scopedReq = { user, store: scopedStore(ownerId), protocol: req.protocol, get: name => req.get(name) };
      results.push({ ownerId, ...(await runAutoCheck(scopedReq, true)) });
    }
    if (!results.length) return res.status(401).json({ ok: false, error: 'Invalid cron secret, or CRON_SECRET is not set.' });
    return res.json({ ok: true, usersProcessed: results.length, results });
  }));
  app.post('/api/dry-run', route(async (req, res) => {
    const data = await dashboard(req);
    res.json({ ok: true, dryRun: data.dryRun });
  }));

  return app;
}
