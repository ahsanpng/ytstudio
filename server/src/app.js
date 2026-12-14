import crypto from 'node:crypto';
import cors from 'cors';
import express from 'express';
import { MemoryStore } from './store.js';
import {
  PIPELINE_STAGES,
  buildYouTubeMetadata,
  dryRun,
  nextDailySlot,
  readiness,
  validateVideo,
  videoReference
} from './utils.js';

const id = prefix => `${prefix}-${crypto.randomUUID()}`;
const now = () => new Date().toISOString();

// Wrap async routes so validation errors return clean JSON.
const route = handler => async (req, res) => {
  try {
    await handler(req, res);
  } catch (error) {
    res.status(error.status || 400).json({ ok: false, error: error.message });
  }
};

export function createApp(store = new MemoryStore()) {
  const app = express();
  app.use(cors({ origin: process.env.CLIENT_ORIGIN || true }));
  app.use(express.json({ limit: '1mb' }));

  const event = async (videoId, name, detail) => {
    await store.addEvent({ id: id('event'), videoId, event: name, detail, createdAt: now() });
  };
  const dashboard = async () => {
    const data = await store.dashboard();
    return { ...data, readiness: readiness(data), dryRun: dryRun(data) };
  };
  const findVideo = async videoId => {
    const data = await store.dashboard();
    const video = data.videos.find(item => item.id === videoId);
    if (!video) {
      const error = new Error('Video not found.');
      error.status = 404;
      throw error;
    }
    return { data, video };
  };

  app.get('/api/health', route(async (_req, res) => {
    const data = await dashboard();
    res.json({ ok: true, readiness: data.readiness, dryRun: data.dryRun });
  }));

  app.get('/api/dashboard', route(async (_req, res) => {
    res.json({ ok: true, ...(await dashboard()) });
  }));

  app.post('/api/videos', route(async (req, res) => {
    const data = await store.dashboard();
    const clean = validateVideo({
      fileName: '', filePath: '', description: '', tags: [], privacy: data.settings.defaultPrivacy,
      publishAt: null, notes: '', ...req.body
    });
    const video = {
      ...clean,
      id: id('video'),
      status: 'draft',
      youtubeId: null,
      youtubeUrl: null,
      error: null,
      views: null,
      createdAt: now(),
      approvedAt: null,
      uploadedAt: null
    };
    video.reference = videoReference(video);
    const existing = data.videos.find(item => item.reference === video.reference);
    if (existing) return res.json({ ok: true, alreadyExists: true, video: existing });
    await store.saveVideo(video);
    await event(video.id, 'draft_created', video.title);
    return res.status(201).json({ ok: true, video });
  }));

  app.put('/api/videos/:id', route(async (req, res) => {
    const { video } = await findVideo(req.params.id);
    const updated = validateVideo({ ...video, ...req.body, id: video.id, status: video.status });
    updated.reference = videoReference(updated);
    await store.saveVideo(updated);
    await event(video.id, 'video_updated', updated.title);
    res.json({ ok: true, video: updated });
  }));

  app.delete('/api/videos/:id', route(async (req, res) => {
    const { video } = await findVideo(req.params.id);
    await store.deleteVideo(video.id);
    await event(video.id, 'video_deleted', video.title);
    res.json({ ok: true });
  }));

  app.post('/api/videos/:id/approve', route(async (req, res) => {
    const { data, video } = await findVideo(req.params.id);
    buildYouTubeMetadata(video); // Validate before approval unlocks anything.
    video.status = req.body.schedule === false ? 'approved' : 'scheduled';
    video.approvedAt = now();
    video.error = null;
    if (video.status === 'scheduled' && !video.publishAt) {
      video.privacy = 'private';
      video.publishAt = nextDailySlot(data.videos, data.settings.dailyTime);
    }
    await store.saveVideo(video);
    await event(video.id, 'approved', video.title);
    res.json({ ok: true, video });
  }));

  app.post('/api/videos/:id/schedule', route(async (req, res) => {
    const { data, video } = await findVideo(req.params.id);
    if (!['approved', 'scheduled'].includes(video.status)) throw new Error('Approve the video before scheduling it.');
    video.privacy = 'private';
    video.publishAt = nextDailySlot(data.videos.filter(item => item.id !== video.id), data.settings.dailyTime);
    video.status = 'scheduled';
    await store.saveVideo(video);
    await event(video.id, 'scheduled', video.publishAt);
    res.json({ ok: true, video });
  }));

  app.post('/api/videos/:id/back-to-draft', route(async (req, res) => {
    const { video } = await findVideo(req.params.id);
    video.status = 'draft';
    video.publishAt = null;
    video.approvedAt = null;
    video.error = null;
    await store.saveVideo(video);
    await event(video.id, 'back_to_draft', video.title);
    res.json({ ok: true, video });
  }));

  app.post('/api/videos/:id/duplicate', route(async (req, res) => {
    const { video } = await findVideo(req.params.id);
    const copy = {
      ...video,
      id: id('video'),
      title: `${video.title} (copy)`.slice(0, 100),
      status: 'draft',
      publishAt: null,
      youtubeId: null,
      youtubeUrl: null,
      approvedAt: null,
      uploadedAt: null,
      createdAt: now()
    };
    copy.reference = videoReference(copy);
    await store.saveVideo(copy);
    await event(copy.id, 'draft_created', copy.title);
    res.status(201).json({ ok: true, video: copy });
  }));

  app.post('/api/videos/:id/upload', route(async (req, res) => {
    const { data, video } = await findVideo(req.params.id);
    // Hard gate: never fake a real upload or bypass verification.
    if (!['approved', 'scheduled'].includes(video.status)) {
      return res.status(423).json({ ok: false, error: 'Upload is locked until this exact video is approved.' });
    }
    if (data.settings.connectionStatus !== 'verified' || data.settings.testUploadStatus !== 'passed') {
      return res.status(423).json({ ok: false, error: 'Upload is locked until the channel is confirmed and the private test upload passes.' });
    }
    return res.status(501).json({
      ok: false,
      error: 'YouTube upload adapter is not configured in this repo. No upload was attempted.'
    });
  }));

  app.post('/api/videos/:id/result', route(async (req, res) => {
    const { video } = await findVideo(req.params.id);
    const { status, youtubeId, youtubeUrl, error } = req.body;
    if (!['uploaded', 'failed', 'needs_check'].includes(status)) throw new Error('Invalid upload result.');
    video.status = status;
    video.youtubeId = youtubeId || null;
    video.youtubeUrl = youtubeUrl || null;
    video.error = error || null;
    video.uploadedAt = status === 'uploaded' ? now() : null;
    await store.saveVideo(video);
    await event(video.id, status, youtubeUrl || error || video.title);
    res.json({ ok: true, video });
  }));

  app.post('/api/pipeline', route(async (req, res) => {
    const data = await store.dashboard();
    const item = {
      id: id('pipeline'),
      dayNumber: Math.max(0, ...data.pipeline.map(entry => entry.dayNumber)) + 1,
      title: String(req.body.title || ''),
      hook: String(req.body.hook || ''),
      stage: PIPELINE_STAGES.includes(req.body.stage) ? req.body.stage : 'idea',
      notes: String(req.body.notes || ''),
      videoId: null,
      updatedAt: now()
    };
    await store.savePipeline(item);
    res.status(201).json({ ok: true, item });
  }));

  app.put('/api/pipeline/:id', route(async (req, res) => {
    const data = await store.dashboard();
    const item = data.pipeline.find(entry => entry.id === req.params.id);
    if (!item) throw new Error('Pipeline item not found.');
    Object.assign(item, req.body, { id: item.id, updatedAt: now() });
    if (!PIPELINE_STAGES.includes(item.stage)) throw new Error('Invalid pipeline stage.');
    await store.savePipeline(item);
    res.json({ ok: true, item });
  }));

  app.delete('/api/pipeline/:id', route(async (req, res) => {
    await store.deletePipeline(req.params.id);
    res.json({ ok: true });
  }));

  app.post('/api/pipeline/:id/to-draft', route(async (req, res) => {
    const data = await store.dashboard();
    const item = data.pipeline.find(entry => entry.id === req.params.id);
    if (!item?.title) throw new Error('Add a title before creating a draft.');
    if (item.videoId) {
      const existing = data.videos.find(video => video.id === item.videoId);
      if (existing) return res.json({ ok: true, alreadyExists: true, video: existing });
    }
    const video = validateVideo({
      id: id('video'),
      fileName: '',
      filePath: '',
      title: item.title,
      description: item.hook,
      tags: ['history facts', 'science facts', 'shorts'],
      privacy: 'private',
      publishAt: null,
      status: 'draft',
      youtubeId: null,
      youtubeUrl: null,
      error: null,
      views: null,
      notes: item.notes,
      createdAt: now(),
      approvedAt: null,
      uploadedAt: null
    });
    video.reference = videoReference(video);
    await store.saveVideo(video);
    item.videoId = video.id;
    item.stage = 'approval';
    item.updatedAt = now();
    await store.savePipeline(item);
    await event(video.id, 'draft_created', video.title);
    return res.status(201).json({ ok: true, video });
  }));

  app.put('/api/settings', route(async (req, res) => {
    const data = await store.dashboard();
    const settings = { ...data.settings, ...req.body, id: 'settings', language: 'en' };
    await store.saveSettings(settings);
    await event(null, 'settings_updated', 'Settings saved.');
    res.json({ ok: true, settings });
  }));

  app.put('/api/connection', route(async (req, res) => {
    const data = await store.dashboard();
    const settings = { ...data.settings, ...req.body, id: 'settings' };
    // Verified status requires a passed test; do not allow shortcuts.
    if (settings.connectionStatus === 'verified' && settings.testUploadStatus !== 'passed') {
      throw new Error('Channel cannot be verified before the test upload passes.');
    }
    await store.saveSettings(settings);
    await event(null, 'connection_updated', `${settings.channelName} ${settings.channelHandle}`);
    res.json({ ok: true, settings });
  }));

  app.post('/api/auto-check', route(async (_req, res) => {
    const data = await store.dashboard();
    const due = data.videos.filter(video =>
      ['approved', 'scheduled'].includes(video.status) &&
      video.publishAt && new Date(video.publishAt) <= new Date(Date.now() + 60 * 60 * 1000)
    );
    let summary;
    if (data.settings.automationPaused) summary = 'Automation is paused. Nothing was uploaded.';
    else if (data.settings.connectionStatus !== 'verified') summary = 'Channel is not confirmed yet. Nothing was uploaded.';
    else if (data.settings.testUploadStatus !== 'passed') summary = 'Test upload has not passed yet. Nothing was uploaded.';
    else summary = `${due.length} due video${due.length === 1 ? '' : 's'} found. Upload adapter must be configured before real uploading.`;
    data.settings.lastAutoCheckAt = now();
    data.settings.lastAutoCheckSummary = summary;
    await store.saveSettings(data.settings);
    await event(null, 'auto_check', summary);
    res.json({ ok: true, due: due.length, summary });
  }));

  app.post('/api/dry-run', route(async (_req, res) => {
    const data = await store.dashboard();
    res.json({ ok: true, dryRun: dryRun(data) });
  }));

  return app;
}
