import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { kiroCountsPlugin } from './vite/kiro-counts.ts';
import { precachePlugin } from './vite/precache-plugin.ts';

// Only the quick tunnel's names may reach the dev and preview servers (Req
// 10.7). Never `true`: that would allow DNS rebinding. Cloudflare controls
// where *.trycloudflare.com resolves, so the names can't point at this machine.
const tunnelHosts = ['.trycloudflare.com'];

export default defineConfig({
  plugins: [react(), precachePlugin(), kiroCountsPlugin()],
  server: { allowedHosts: tunnelHosts },
  preview: { allowedHosts: tunnelHosts },
});
