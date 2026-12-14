import mongoose from 'mongoose';
import { Event, PipelineItem, Settings, Video } from './models.js';
import { seedData } from './seed.js';

const plain = doc => {
  if (!doc) return null;
  const value = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  value.id = value._id || value.id;
  delete value._id;
  delete value.__v;
  return value;
};

// Memory store keeps tests fast and Mongo-free.
export class MemoryStore {
  constructor(data = seedData()) {
    this.data = structuredClone(data);
  }
  async dashboard() {
    return structuredClone({
      settings: this.data.settings,
      videos: this.data.videos,
      pipeline: this.data.pipeline,
      events: [...this.data.events].reverse()
    });
  }
  async saveVideo(video) {
    const index = this.data.videos.findIndex(item => item.id === video.id);
    if (index >= 0) this.data.videos[index] = structuredClone(video);
    else this.data.videos.push(structuredClone(video));
    return structuredClone(video);
  }
  async deleteVideo(id) {
    this.data.videos = this.data.videos.filter(item => item.id !== id);
  }
  async savePipeline(item) {
    const index = this.data.pipeline.findIndex(entry => entry.id === item.id);
    if (index >= 0) this.data.pipeline[index] = structuredClone(item);
    else this.data.pipeline.push(structuredClone(item));
    return structuredClone(item);
  }
  async deletePipeline(id) {
    this.data.pipeline = this.data.pipeline.filter(item => item.id !== id);
  }
  async saveSettings(settings) {
    this.data.settings = structuredClone(settings);
    return structuredClone(settings);
  }
  async addEvent(event) {
    this.data.events.push(structuredClone(event));
  }
}

// Mongo store is the production persistence layer.
export class MongoStore {
  async ensureSeed() {
    if (await Video.countDocuments()) return;
    const seed = seedData();
    await Settings.create({ _id: 'settings', ...seed.settings });
    await Video.insertMany(seed.videos.map(({ id, ...video }) => ({ _id: id, ...video })));
    await PipelineItem.insertMany(seed.pipeline.map(({ id, ...item }) => ({ _id: id, ...item })));
    await Event.insertMany(seed.events.map(({ id, ...event }) => ({ _id: id, ...event })));
  }
  async dashboard() {
    await this.ensureSeed();
    const [settings, videos, pipeline, events] = await Promise.all([
      Settings.findById('settings'),
      Video.find().sort({ createdAt: 1 }),
      PipelineItem.find().sort({ dayNumber: 1 }),
      Event.find().sort({ createdAt: -1 }).limit(100)
    ]);
    return {
      settings: plain(settings),
      videos: videos.map(plain),
      pipeline: pipeline.map(plain),
      events: events.map(plain)
    };
  }
  async saveVideo(video) {
    const { id, ...data } = video;
    return plain(await Video.findByIdAndUpdate(id, data, { new: true, upsert: true, runValidators: true }));
  }
  async deleteVideo(id) { await Video.findByIdAndDelete(id); }
  async savePipeline(item) {
    const { id, ...data } = item;
    return plain(await PipelineItem.findByIdAndUpdate(id, data, { new: true, upsert: true, runValidators: true }));
  }
  async deletePipeline(id) { await PipelineItem.findByIdAndDelete(id); }
  async saveSettings(settings) {
    const { id, ...data } = settings;
    return plain(await Settings.findByIdAndUpdate('settings', data, { new: true, upsert: true, runValidators: true }));
  }
  async addEvent(event) {
    const { id, ...data } = event;
    await Event.create({ _id: id, ...data });
  }
}

export async function createStore() {
  // Without Mongo configured, run with seeded memory data for local review.
  if (!process.env.MONGODB_URI) return new MemoryStore();
  await mongoose.connect(process.env.MONGODB_URI);
  return new MongoStore();
}
