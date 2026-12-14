import { createApp } from '../server/src/app.js';
import { createStore } from '../server/src/store.js';

// Reuse one app/store across warm serverless invocations.
let appPromise;

async function getApp() {
  if (!appPromise) {
    appPromise = createStore().then(store => createApp(store));
  }
  return appPromise;
}

export default async function handler(req, res) {
  const app = await getApp();
  return app(req, res);
}
