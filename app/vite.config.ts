import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          mui: ['@mui/material', '@mui/icons-material', '@emotion/react', '@emotion/styled'],
          ethers: ['ethers'],
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      // Avoid CORS issues when calling public BSC RPC from the browser during dev.
      '/rpc': {
        target: 'https://bsc-dataseed.binance.org',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/rpc/, ''),
      },
    },
  },
  // Same proxy for `pnpm preview` of a production build (dogfood sin dev server).
  preview: {
    port: 4173,
    proxy: {
      '/rpc': {
        target: 'https://bsc-dataseed.binance.org',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/rpc/, ''),
      },
    },
  },
});
