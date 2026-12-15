import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Interface only: proxy /api to the backend deployment during development.
export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api': 'https://ytstudio-indol.vercel.app' } }
});
