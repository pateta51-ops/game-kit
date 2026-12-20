import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Ports come from game-kit ports.json (entry "{{id}}"): dev = block, preview = block + 1. Change them there first.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/node_modules/three/') || id.includes('\\node_modules\\three\\')) return 'three';
          if (id.includes('/node_modules/zod/') || id.includes('\\node_modules\\zod\\')) return 'zod';
          return undefined;
        },
      },
    },
  },
  server: { port: {{dev}}, strictPort: true },
  preview: { port: {{preview}}, strictPort: true, allowedHosts: ['.ts.net'], headers: { 'Cache-Control': 'no-cache' } },
});
