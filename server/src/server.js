import 'dotenv/config';
import { createApp } from './app.js';
import { createStore } from './store.js';

const port = Number(process.env.PORT || 5000);
const store = await createStore();

// Hourly check concept: run the same gated check the dashboard exposes.
setInterval(async () => {
  const data = await store.dashboard();
  data.settings.lastAutoCheckAt = new Date().toISOString();
  data.settings.lastAutoCheckSummary = data.settings.automationPaused
    ? 'Automation is paused. Nothing was uploaded.'
    : 'Hourly check completed. Upload remains gated until verification passes.';
  await store.saveSettings(data.settings);
}, 60 * 60 * 1000).unref();

createApp(store).listen(port, () => {
  console.log(`YT Studio API listening on http://localhost:${port}`);
});
