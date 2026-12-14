// API safety tests using the in-memory store.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { MemoryStore } from '../src/store.js';
import { buildYouTubeMetadata, nextDailySlot, validateVideo } from '../src/utils.js';

async function withServer(run, options = {}) {
  const server = createApp(new MemoryStore(), options).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const signup = await fetch(`${base}/api/auth/signup`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Test Creator', email: 'creator@example.com', password: 'test-password-1' })
  }).then(res => res.json());
  const realFetch = globalThis.fetch;
  // Test helper adds the session token to app requests.
  globalThis.fetch = (url, init = {}) => realFetch(url, {
    ...init,
    headers: { ...(init.headers || {}), Authorization: `Bearer ${signup.token}` }
  });
  try {
    await run(base, signup);
  } finally {
    globalThis.fetch = realFetch;
    server.close();
  }
}

test('metadata uses English Education defaults', () => {
  const metadata = buildYouTubeMetadata({
    title: 'Why Do We Say OK?',
    description: 'A short fact.',
    tags: ['shorts'],
    privacy: 'private',
    publishAt: new Date(Date.now() + 86400000).toISOString()
  });
  assert.equal(metadata.snippet.categoryId, '27');
  assert.equal(metadata.snippet.defaultLanguage, 'en');
  assert.equal(metadata.status.selfDeclaredMadeForKids, false);
  assert.equal(metadata.status.containsSyntheticMedia, true);
});

test('scheduled videos must start private', () => {
  assert.throws(() => validateVideo({
    title: 'Test', description: '', tags: [], privacy: 'public',
    publishAt: new Date(Date.now() + 86400000).toISOString()
  }), /start private/);
});

test('next slot uses 19:00 Asia/Karachi', () => {
  const slot = nextDailySlot([], '19:00', new Date('2026-12-15T00:00:00Z'));
  assert.equal(slot, '2026-12-15T14:00:00.000Z');
});

test('dashboard seeds Day 1 as an unapproved draft', async () => {
  await withServer(async base => {
    const data = await fetch(`${base}/api/dashboard`).then(res => res.json());
    assert.equal(data.videos[0].status, 'draft');
    assert.match(data.videos[0].id, /-day-1$/);
    assert.equal(data.settings.connectionStatus, 'login_done');
    assert.equal(data.settings.testUploadStatus, 'not_done');
    assert.equal(data.pipeline.length, 30);
  });
});

test('upload stays locked before approval and verification', async () => {
  await withServer(async base => {
    const dash = await fetch(`${base}/api/dashboard`).then(res => res.json());
    const response = await fetch(`${base}/api/videos/${dash.videos[0].id}/upload`, { method: 'POST' });
    const data = await response.json();
    assert.equal(response.status, 423);
    assert.match(data.error, /locked/);
  });
});

test('duplicate drafts return the existing video', async () => {
  await withServer(async base => {
    const body = {
      fileName: 'day1-ok-visuals-fixed.mp4',
      title: 'Why Do We Say OK? It Started as a Joke',
      description: 'Duplicate check.',
      tags: ['shorts'],
      privacy: 'private'
    };
    const data = await fetch(`${base}/api/videos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(res => res.json());
    assert.equal(data.alreadyExists, true);
    assert.match(data.video.id, /-day-1$/);
  });
});


import { ideaVariations, metadataPack, metadataQuality, scoreIdea, scriptMetrics } from '../src/utils.js';

test('idea scoring and template variations are deterministic', () => {
  const scores = scoreIdea({ title: 'Why Are Sharks Older Than Trees?', hook: 'Sharks came first.' });
  assert.ok(scores.overall > 50);
  assert.ok(scores.factRisk >= 0 && scores.factRisk <= 100);
  const variations = ideaVariations('the sky is blue', 'Earth', 'Why?');
  assert.equal(variations.length, 6);
  assert.match(variations[0].source, /Template/);
});

test('script metrics enforce the production window', () => {
  const script = Array.from({ length: 65 }, (_, i) => `word${i}`).join(' ') + '.';
  const metrics = scriptMetrics(script, 'Why does this strange fact happen?');
  assert.equal(metrics.words, 65);
  assert.ok(metrics.secondsAt150 >= 20 && metrics.secondsAt165 <= 30);
  assert.ok(metrics.score >= 60);
});

test('metadata quality and export pack keep safety defaults', () => {
  const video = {
    id: 'v1', title: 'Why Is the Sky Blue?', privacy: 'private', status: 'draft',
    description: 'Sunlight is white, but air scatters blue light toward your eyes.\n#Shorts #ScienceFacts',
    tags: ['science facts', 'sky', 'shorts']
  };
  assert.ok(metadataQuality(video).score >= 80);
  const pack = metadataPack(video);
  assert.equal(pack.youtube.status.selfDeclaredMadeForKids, false);
  assert.equal(pack.youtube.status.containsSyntheticMedia, true);
  assert.equal(pack.productionSpec.width, 1080);
});

test('bulk approve schedules drafts into private slots', async () => {
  await withServer(async base => {
    const created = await fetch(`${base}/api/pipeline`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Why Do Penguins Huddle?', hook: 'They share heat to survive.', category: 'Science', format: 'Why?' })
    }).then(res => res.json());
    const draft = await fetch(`${base}/api/pipeline/${created.item.id}/to-draft`, { method: 'POST' }).then(res => res.json());
    const bulk = await fetch(`${base}/api/videos/bulk`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: [(await fetch(`${base}/api/dashboard`).then(r => r.json())).videos[0].id, draft.video.id], action: 'approve_schedule' })
    }).then(res => res.json());
    assert.equal(bulk.results.filter(r => r.ok).length, 2);
    assert.ok(bulk.results.every(r => r.video.privacy === 'private' && r.video.publishAt));
    assert.notEqual(bulk.results[0].video.publishAt, bulk.results[1].video.publishAt);
  });
});

test('production update derives source and script checklist', async () => {
  await withServer(async base => {
    const script = Array.from({ length: 60 }, (_, i) => `fact${i}`).join(' ') + '.';
    const dash2 = await fetch(`${base}/api/dashboard`).then(res => res.json());
    const data = await fetch(`${base}/api/pipeline/${dash2.pipeline[1].id}/production`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ script, source1: 'NASA', source2: 'Britannica', checklist: { visuals: true } })
    }).then(res => res.json());
    assert.equal(data.item.factCheckStatus, 'two_sources');
    assert.equal(data.item.checklist.sources, true);
    assert.equal(data.item.checklist.script, true);
    assert.equal(data.item.checklist.visuals, true);
  });
});


test('calendar fill and export endpoints work without uploading', async () => {
  await withServer(async base => {
    const dash3 = await fetch(`${base}/api/dashboard`).then(res => res.json());
    const dayOneId = dash3.videos[0].id;
    const filled = await fetch(`${base}/api/calendar/fill`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ videoId: dayOneId })
    }).then(res => res.json());
    assert.equal(filled.video.status, 'scheduled');
    assert.equal(filled.video.privacy, 'private');
    const exported = await fetch(`${base}/api/videos/${dayOneId}/export`).then(res => res.json());
    assert.equal(exported.pack.youtube.snippet.categoryId, '27');
    const upload = await fetch(`${base}/api/videos/${dayOneId}/upload`, { method: 'POST' });
    assert.equal(upload.status, 423);
  });
});


import { buildAuthUrl, decryptToken, encryptToken, verifyOAuthState, youtubeConfig } from '../src/youtube.js';

test('signup login logout and protected routes', async () => {
  const server = createApp(new MemoryStore()).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.equal((await fetch(`${base}/api/dashboard`)).status, 401);
    const signup = await fetch(`${base}/api/auth/signup`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'A', email: 'a@example.com', password: 'password-123' })
    }).then(res => res.json());
    assert.ok(signup.token);
    assert.equal(signup.user.passwordHash, undefined);
    const wrong = await fetch(`${base}/api/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'a@example.com', password: 'wrong-password' })
    });
    assert.equal(wrong.status, 401);
    const me = await fetch(`${base}/api/auth/me`, { headers: { Authorization: `Bearer ${signup.token}` } }).then(r => r.json());
    assert.equal(me.user.email, 'a@example.com');
    await fetch(`${base}/api/auth/logout`, { method: 'POST', headers: { Authorization: `Bearer ${signup.token}` } });
    assert.equal((await fetch(`${base}/api/dashboard`, { headers: { Authorization: `Bearer ${signup.token}` } })).status, 401);
  } finally { server.close(); }
});

test('users cannot read each other data or secrets', async () => {
  const server = createApp(new MemoryStore()).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const makeUser = async email => fetch(`${base}/api/auth/signup`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: email, email, password: 'password-123' })
  }).then(res => res.json());
  try {
    const a = await makeUser('a2@example.com');
    const b = await makeUser('b2@example.com');
    const authA = { Authorization: `Bearer ${a.token}`, 'Content-Type': 'application/json' };
    const authB = { Authorization: `Bearer ${b.token}`, 'Content-Type': 'application/json' };
    await fetch(`${base}/api/videos`, {
      method: 'POST', headers: authA,
      body: JSON.stringify({ title: 'Private A Video', description: '#Shorts', tags: ['shorts'], privacy: 'private' })
    });
    const dashB = await fetch(`${base}/api/dashboard`, { headers: authB }).then(r => r.json());
    assert.ok(!dashB.videos.some(v => v.title === 'Private A Video'));
    await fetch(`${base}/api/secrets/GOOGLE_CLIENT_SECRET`, {
      method: 'PUT', headers: authA, body: JSON.stringify({ value: 'super-secret-value-1234', confirm: true })
    });
    const secretsB = await fetch(`${base}/api/secrets`, { headers: authB }).then(r => r.json());
    assert.equal(secretsB.secrets.find(s => s.key === 'GOOGLE_CLIENT_SECRET').configured, false);
    const secretsA = await fetch(`${base}/api/secrets`, { headers: authA }).then(r => r.json());
    const record = secretsA.secrets.find(s => s.key === 'GOOGLE_CLIENT_SECRET');
    assert.equal(record.configured, true);
    assert.ok(!JSON.stringify(secretsA).includes('super-secret-value'));
    assert.match(record.masked, /1234/);
  } finally { server.close(); }
});

test('oauth url scopes state and token encryption', () => {
  const config = youtubeConfig({
    GOOGLE_CLIENT_ID: 'x.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 'secret',
    APP_URL: 'https://example.com', TOKEN_ENCRYPTION_KEY: 'a'.repeat(64), MONGODB_URI: 'mongodb://x'
  });
  const url = new URL(buildAuthUrl(config, 'user-1'));
  assert.equal(url.searchParams.get('access_type'), 'offline');
  assert.match(url.searchParams.get('scope'), /youtube\.upload/);
  assert.match(url.searchParams.get('scope'), /youtube\.readonly/);
  assert.equal(url.searchParams.get('redirect_uri'), 'https://example.com/api/youtube/callback');
  assert.equal(verifyOAuthState(url.searchParams.get('state'), 'secret'), true);
  assert.equal(verifyOAuthState(url.searchParams.get('state'), 'wrong'), false);
  const encrypted = encryptToken('refresh-token', 'a'.repeat(64));
  assert.ok(!encrypted.includes('refresh-token'));
  assert.equal(decryptToken(encrypted, 'a'.repeat(64)), 'refresh-token');
});

test('bulk import validation schedule preview and settings import export', async () => {
  await withServer(async base => {
    const imported = await fetch(`${base}/api/videos/import`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        csv: 'title,description,tags,fileName,fileUrl\n"Why One?","#Shorts","shorts",one.mp4,https://example.com/one.mp4\n,"missing title","shorts",bad.txt,'
      })
    }).then(r => r.json());
    assert.equal(imported.saved, 1);
    assert.equal(imported.errors, 1);
    const dash = await fetch(`${base}/api/dashboard`).then(r => r.json());
    const ids = dash.videos.filter(v => v.status === 'draft').map(v => v.id);
    const preview = await fetch(`${base}/api/videos/schedule-preview`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids, rules: { dailyTime: '19:00', postsPerDay: 2, spacingHours: 3 } })
    }).then(r => r.json());
    assert.equal(preview.preview.length, ids.length);
    assert.notEqual(preview.preview[0].publishAt, preview.preview[1].publishAt);
    const exported = await fetch(`${base}/api/settings/export`).then(r => r.json());
    assert.equal(exported.settings.GOOGLE_CLIENT_SECRET, undefined);
    const badImport = await fetch(`${base}/api/settings/import`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ settings: { GOOGLE_CLIENT_SECRET: 'nope' } })
    });
    assert.equal(badImport.status, 400);
    const saved = await fetch(`${base}/api/settings`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dailyTime: '20:30', category: 'Science', approvalRequired: false })
    }).then(r => r.json());
    assert.equal(saved.settings.dailyTime, '20:30');
    assert.ok(saved.changed.includes('dailyTime'));
    const reset = await fetch(`${base}/api/settings/reset`, { method: 'POST' }).then(r => r.json());
    assert.equal(reset.settings.dailyTime, '19:00');
  });
});

test('cron requires secret and pause blocks processing', async () => {
  await withServer(async base => {
    assert.equal((await fetch(`${base}/api/cron/auto-check`)).status, 401);
    await fetch(`${base}/api/settings`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ automationPaused: true })
    });
    const check = await fetch(`${base}/api/auto-check`, { method: 'POST' }).then(r => r.json());
    assert.match(check.summary, /paused/);
  }, { env: { ...process.env, CRON_SECRET: 'cron-test-secret' } });
});
