import mongoose from 'mongoose';
import { PIPELINE_STAGES, VIDEO_STATUSES } from './utils.js';

const videoSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  reference: { type: String, required: true, unique: true },
  fileName: String,
  filePath: String,
  title: { type: String, required: true, maxlength: 100 },
  description: { type: String, default: '' },
  tags: { type: [String], default: [] },
  privacy: { type: String, enum: ['public', 'unlisted', 'private'], default: 'private' },
  publishAt: Date,
  status: { type: String, enum: VIDEO_STATUSES, default: 'draft' },
  youtubeId: String,
  youtubeUrl: String,
  error: String,
  views: Number,
  notes: String,
  approvedAt: Date,
  uploadedAt: Date
}, { timestamps: { createdAt: true, updatedAt: true } });

const pipelineSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  dayNumber: { type: Number, required: true, unique: true },
  title: String,
  hook: String,
  stage: { type: String, enum: PIPELINE_STAGES, default: 'idea' },
  notes: String,
  videoId: String
}, { timestamps: { createdAt: true, updatedAt: true } });

const settingsSchema = new mongoose.Schema({
  _id: { type: String, default: 'settings' },
  dailyTime: String,
  timezone: String,
  category: String,
  language: String,
  defaultPrivacy: String,
  madeForKids: Boolean,
  syntheticMedia: Boolean,
  approvalRequired: Boolean,
  automationPaused: Boolean,
  channelName: String,
  channelHandle: String,
  channelUrl: String,
  connectionStatus: { type: String, enum: ['not_connected', 'login_done', 'verified'] },
  testUploadStatus: { type: String, enum: ['not_done', 'passed', 'failed'] },
  lastAutoCheckAt: Date,
  lastAutoCheckSummary: String
}, { timestamps: true });

const eventSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  videoId: String,
  event: { type: String, required: true },
  detail: String
}, { timestamps: { createdAt: true, updatedAt: false } });

export const Video = mongoose.models.Video || mongoose.model('Video', videoSchema);
export const PipelineItem = mongoose.models.PipelineItem || mongoose.model('PipelineItem', pipelineSchema);
export const Settings = mongoose.models.Settings || mongoose.model('Settings', settingsSchema);
export const Event = mongoose.models.Event || mongoose.model('Event', eventSchema);
