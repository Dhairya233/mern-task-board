import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api': 'http://localhost:4000' } }, // the browser talks to one origin, so no CORS setup is needed in development
  test: { environment: 'jsdom', globals: true, setupFiles: './test/setup.js' },
});
