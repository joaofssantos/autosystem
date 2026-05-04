import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@oficina/shared': path.resolve(__dirname, '../../packages/shared/src'),
      '@':               path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target:      'http://localhost:3333',
        changeOrigin: true,
      },
    },
  },
});
