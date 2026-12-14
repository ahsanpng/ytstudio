import mongoose from 'mongoose';
import { CATEGORIES, FORMATS, PIPELINE_STAGES, VIDEO_STATUSES } from './utils.js';

const scoresSchema = new mongoose.Schema({
  curiosity: Number, clarity: Number, visualPotential: Number, factRisk: Number, overall: Number
}, { _id: false });

const checklistSchema = new mongoose.Schema({
  script: Boolean, sources: Boolean, visuals: Boolean, voice: Boolean, captions: Boolean, selfCheck: Boolean
}, { _id: false });

const videoSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  reference: { type: String, required: true },
  ownerId: { type: String, index: true },
  fileName: String, filePath: String, fileUrl: String, blobUrl: String, fileSize: Number, fileType: String,
  title: { type: String, required: true, maxlength: 100 },
  description: { type: String, default: '' }, tags: { type: [String], default: [] },
  category: { type: String, enum: CATEGORIES, default: 'History' },
  format: { type: String, enum: FORMATS, default: 'Why?' },
  thumbnailText: String, script: String,
  source1: String, source2: String,
  factCheckStatus: { type: String, enum: ['not_started', 'one_source', 'two_sources', 'needs_revision'], default: 'not_started' },
  scores: scoresSchema, checklist: checklistSchema,
  privacy: { type: String, enum: ['public', 'unlisted', 'private'], default: 'private' },
  publishAt: Date, status: { type: String, enum: VIDEO_STATUSES, default: 'draft' },
  youtubeId: String, youtubeUrl: String, error: String, views: Number, notes: String,
  approvedAt: Date, uploadedAt: Date,
  scheduleBatchId: String, scheduleRule: mongoose.Schema.Types.Mixed, claimId: String, claimedAt: Date
}, { timestamps: { createdAt: true, updatedAt: true } });

const pipelineSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  dayNumber: { type: Number, required: true },
  ownerId: { type: String, index: true },
  title: String, hook: String, script: { type: String, default: '' },
  category: { type: String, enum: CATEGORIES, default: 'Science' },
  format: { type: String, enum: FORMATS, default: 'Why?' },
  visualNotes: String, thumbnailText: String, targetSeconds: { type: Number, default: 26 },
  source1: { type: String, default: '' }, source2: { type: String, default: '' },
  factCheckStatus: { type: String, enum: ['not_started', 'one_source', 'two_sources', 'needs_revision'], default: 'not_started' },
  scores: scoresSchema, checklist: checklistSchema,
  stage: { type: String, enum: PIPELINE_STAGES, default: 'idea' },
  notes: String, videoId: String
}, { timestamps: { createdAt: true, updatedAt: true } });

const settingsSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  ownerId: { type: String, index: true },
  dailyTime: String, timezone: String, category: String, language: String,
  defaultPrivacy: String, madeForKids: Boolean, syntheticMedia: Boolean,
  approvalRequired: Boolean, automationPaused: Boolean,
  channelName: String, channelHandle: String, channelUrl: String, channelId: String,
  connectionStatus: { type: String, enum: ['not_connected', 'login_done', 'verified'] },
  channelConfirmed: { type: Boolean, default: false },
  testUploadStatus: { type: String, enum: ['not_done', 'passed', 'failed'] },
  lastAutoCheckAt: Date, lastAutoCheckSummary: String,
  postsPerDay: { type: Number, default: 1 }, spacingHours: { type: Number, default: 4 },
  scheduleStartDate: String, shuffleOrder: { type: Boolean, default: false }
}, { timestamps: true, strict: false });

const eventSchema = new mongoose.Schema({
  _id: { type: String, required: true }, ownerId: { type: String, index: true }, videoId: String,
  event: { type: String, required: true }, detail: String
}, { timestamps: { createdAt: true, updatedAt: false } });

const youtubeConnectionSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  ownerId: { type: String, index: true },
  channelId: String, channelTitle: String, channelHandle: String, avatarUrl: String,
  subscriberCount: Number, videoCount: Number, viewCount: Number,
  encryptedRefreshToken: String, scopes: [String],
  status: { type: String, enum: ['connected', 'needs_reconnect'], default: 'connected' },
  connectedAt: Date, lastRefreshAt: Date
}, { timestamps: true });

const appSecretSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  ownerId: { type: String, index: true }, key: String,
  encryptedValue: String, maskedLast4: String
}, { timestamps: true });
const userSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  name: String, email: { type: String, required: true, unique: true, lowercase: true },
  passwordHash: { type: String, required: true }
}, { timestamps: true });
const sessionSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  userId: { type: String, index: true }, tokenHash: { type: String, unique: true },
  expiresAt: Date
}, { timestamps: true });
export const User = mongoose.models.User || mongoose.model('User', userSchema);
export const Session = mongoose.models.Session || mongoose.model('Session', sessionSchema);
export const AppSecret = mongoose.models.AppSecret || mongoose.model('AppSecret', appSecretSchema);
export const YouTubeConnection = mongoose.models.YouTubeConnection || mongoose.model('YouTubeConnection', youtubeConnectionSchema);
export const Video = mongoose.models.Video || mongoose.model('Video', videoSchema);
export const PipelineItem = mongoose.models.PipelineItem || mongoose.model('PipelineItem', pipelineSchema);
export const Settings = mongoose.models.Settings || mongoose.model('Settings', settingsSchema);
export const Event = mongoose.models.Event || mongoose.model('Event', eventSchema);

videoSchema.index({ ownerId: 1, reference: 1 }, { unique: true });
pipelineSchema.index({ ownerId: 1, dayNumber: 1 }, { unique: true });
