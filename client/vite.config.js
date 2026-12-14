import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Proxy API calls to Express during development.
export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api': 'http://localhost:5000' } }
});
