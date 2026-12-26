import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('@openmouse/protocol')) {
            return 'openmouse-mouse-protocols';
          }
          if (id.includes('@openmouse/keyboard-protocol')) {
            return 'openmouse-keyboard-protocols';
          }
          return undefined;
        },
      },
    },
  },
});
