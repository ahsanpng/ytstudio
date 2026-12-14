// API safety tests using the in-memory store.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { MemoryStore } from '../src/store.js';
import { buildYouTubeMetadata, nextDailySlot, validateVideo } from '../src/utils.js';

async function withServer(run) {
  const server = createApp(new MemoryStore()).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await run(base);
  } finally {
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
    assert.equal(data.settings.connectionStatus, 'login_done');
    assert.equal(data.settings.testUploadStatus, 'not_done');
    assert.equal(data.pipeline.length, 30);
  });
});

test('upload stays locked before approval and verification', async () => {
  await withServer(async base => {
    const response = await fetch(`${base}/api/videos/day-1/upload`, { method: 'POST' });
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
    assert.equal(data.video.id, 'day-1');
  });
});
