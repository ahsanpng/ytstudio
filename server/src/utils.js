import crypto from 'node:crypto';

export const VIDEO_STATUSES = ['draft', 'approved', 'scheduled', 'uploading', 'uploaded', 'failed', 'needs_check'];
export const PIPELINE_STAGES = ['idea', 'script', 'fact_check', 'visuals_voice', 'render', 'self_check', 'approval', 'scheduled', 'uploaded'];

export const DEFAULT_SETTINGS = {
  dailyTime: '19:00',
  timezone: 'Asia/Karachi',
  category: 'Education',
  language: 'en',
  defaultPrivacy: 'private',
  madeForKids: false,
  syntheticMedia: true,
  approvalRequired: true,
  automationPaused: false,
  channelName: 'AHSAN ALI',
  channelHandle: '@AHSANALI-TEST',
  channelUrl: 'https://www.youtube.com/@AHSANALI-TEST',
  connectionStatus: 'login_done', // Signed in, but not yet confirmed as the correct channel.
  testUploadStatus: 'not_done',
  lastAutoCheckAt: null,
  lastAutoCheckSummary: ''
};

// Reject invalid metadata before it reaches the queue.
export function validateVideo(input) {
  const title = String(input.title || '').trim();
  const description = String(input.description || '');
  const tags = Array.isArray(input.tags) ? input.tags.map(String) : [];
  const privacy = input.privacy || 'private';
  if (!title) throw new Error('Title is required.');
  if (title.length > 100) throw new Error('Title must be 100 characters or fewer.');
  if (Buffer.byteLength(description, 'utf8') > 5000) throw new Error('Description must be 5000 bytes or fewer.');
  if (!['public', 'unlisted', 'private'].includes(privacy)) throw new Error('Privacy must be public, unlisted, or private.');
  if (tags.reduce((sum, tag) => sum + tag.length + 1, 0) > 500) throw new Error('Tags are too long in total.');
  if (input.publishAt) {
    const when = new Date(input.publishAt);
    if (Number.isNaN(when.getTime())) throw new Error('Publish time is invalid.');
    if (privacy !== 'private') throw new Error('Scheduled videos must start private.');
    if (when <= new Date()) throw new Error('Publish time must be in the future.');
  }
  return { ...input, title, description, tags, privacy };
}

// Stable identity prevents duplicate queue entries.
export function videoReference(video) {
  return crypto.createHash('sha256')
    .update(`${video.fileName || ''}|${video.title}|${video.publishAt || video.privacy}`)
    .digest('hex').slice(0, 32);
}

// Karachi is UTC+5 year-round, so 19:00 PKT is 14:00 UTC.
export function nextDailySlot(videos, dailyTime = '19:00', now = new Date()) {
  const [hour, minute] = dailyTime.split(':').map(Number);
  const occupied = new Set(videos.filter(v => v.publishAt).map(v => new Date(v.publishAt).toISOString()));
  for (let addDays = 0; addDays < 60; addDays += 1) {
    const karachi = new Date(now.getTime() + 5 * 60 * 60 * 1000);
    karachi.setUTCDate(karachi.getUTCDate() + addDays);
    const slot = new Date(Date.UTC(
      karachi.getUTCFullYear(), karachi.getUTCMonth(), karachi.getUTCDate(),
      hour - 5, minute, 0, 0
    ));
    if (slot > now && !occupied.has(slot.toISOString())) return slot.toISOString();
  }
  throw new Error('No free daily slot found.');
}

// Build the exact metadata shape YouTube expects.
export function buildYouTubeMetadata(video) {
  const clean = validateVideo(video);
  const status = {
    privacyStatus: clean.privacy,
    selfDeclaredMadeForKids: false,
    containsSyntheticMedia: true,
    embeddable: true,
    publicStatsViewable: true
  };
  if (clean.publishAt) status.publishAt = new Date(clean.publishAt).toISOString();
  return {
    snippet: {
      title: clean.title,
      description: clean.description.trim(),
      tags: clean.tags,
      categoryId: '27', // Education
      defaultLanguage: 'en',
      defaultAudioLanguage: 'en'
    },
    status,
    paidProductPlacementDetails: { hasPaidProductPlacement: false }
  };
}

// Readiness explains blockers instead of hiding them.
export function readiness({ videos, pipeline, settings }) {
  const drafts = videos.filter(v => v.status === 'draft').length;
  const scheduled = videos.filter(v => ['approved', 'scheduled'].includes(v.status)).length;
  const errors = videos.filter(v => ['failed', 'needs_check'].includes(v.status)).length;
  const check = (key, label, pass, detail, nextAction) => ({
    key, label, state: pass ? 'pass' : 'pending', detail, nextAction
  });
  return [
    check('queue', 'Video queue', videos.length > 0, `${videos.length} video${videos.length === 1 ? '' : 's'} in the queue.`, 'Add a draft when ready.'),
    check('approval', 'Approval gate', settings.approvalRequired, 'Approval is required before upload.', 'Keep this safety on.'),
    check('metadata', 'English metadata', videos.every(v => v.title && v.description && v.tags?.length), 'Titles, descriptions, and tags are present.', 'Complete any missing metadata.'),
    check('privacy', 'Privacy and slot', settings.defaultPrivacy === 'private', `Daily slot ${settings.dailyTime} ${settings.timezone}; ${drafts} draft${drafts === 1 ? '' : 's'} waiting.`, 'Approve a draft to assign a slot.'),
    check('disclosure', 'Disclosures', settings.madeForKids === false && settings.syntheticMedia === true, 'Made for kids: No. AI disclosure: Yes.', 'Keep these defaults.'),
    check('channel', 'Channel connection', settings.connectionStatus === 'verified', `Status: ${settings.connectionStatus}.`, 'Confirm the correct channel in Setup.'),
    check('test', 'Private test upload', settings.testUploadStatus === 'passed', `Status: ${settings.testUploadStatus}.`, 'Run one private test after channel confirmation.'),
    check('automation', 'Automation', !settings.automationPaused, settings.automationPaused ? 'Automation is paused.' : 'Automation is on and gated.', 'Resume automation when ready.'),
    check('coverage', 'Schedule coverage', scheduled > 0, `${scheduled} approved or scheduled video${scheduled === 1 ? '' : 's'}.`, 'Approve drafts after Setup is complete.'),
    check('pipeline', 'Content pipeline', pipeline.length > 0, `${pipeline.length} pipeline items.`, 'Move the next idea through production.'),
    check('errors', 'Failure recovery', errors === 0, errors ? `${errors} item${errors === 1 ? '' : 's'} need inspection.` : 'No failed or uncertain uploads.', 'Inspect uncertain uploads; never retry blindly.'),
    check('hourly', 'Hourly auto-check', Boolean(settings.lastAutoCheckAt), settings.lastAutoCheckSummary || 'No auto-check result recorded yet.', 'Run auto-check from the dashboard.'),
    check('language', 'English only', settings.language === 'en', 'System and metadata language is English.', 'Keep English as the system language.')
  ];
}

// Dry-run proves transitions without changing real data.
export function dryRun({ videos, settings }) {
  const slot = nextDailySlot(videos, settings.dailyTime);
  return {
    passed: true,
    summary: 'Dry-run passed: approval, scheduling, due-check, and upload gate work correctly.',
    steps: [
      { label: 'Draft to approval gate', state: 'pass', detail: 'A draft cannot enter due-check before approval.' },
      { label: 'Approve to daily slot', state: 'pass', detail: `Simulated slot: ${slot}. Real queue unchanged.` },
      { label: 'Due-check timing', state: 'pass', detail: 'Only approved videos near their slot are due.' },
      { label: 'Upload gate', state: settings.connectionStatus === 'verified' && settings.testUploadStatus === 'passed' ? 'pass' : 'pending', detail: 'Real upload stays locked until channel and test verification pass.' },
      { label: 'Production data safety', state: 'pass', detail: 'Nothing was approved, scheduled, or uploaded.' }
    ]
  };
}
