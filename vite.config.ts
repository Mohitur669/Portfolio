import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { markdownPlugin } from './src/lib/vite-markdown';

export default defineConfig({
  base: '/',
  plugins: [react(), markdownPlugin()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 3000,
    open: false,
  },
  build: {
    target: 'es2022',
    sourcemap: false,
  },
});
