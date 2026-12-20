import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@utils': path.resolve(__dirname, './src/utils'),
    },
    extensions: ['.mjs', '.js', '.ts', '.jsx', '.tsx', '.json'],
    // The @travel-crm/* packages are `file:` links to Services/shared/*. Vite
    // follows the link to the real folder and would look for their own imports
    // (contracts imports `zod`) from Services/shared/..., where nothing is
    // installed on a clean build (Vercel, CI). Resolve those from Management's
    // node_modules instead, which also keeps a single copy of zod in the bundle.
    dedupe: ['zod'],
  },
  server: {
    open: !process.env.CI,
    proxy: {
      "/api": "https://api.lushtravelcloud.com",
    },
    hmr: {
      overlay: false,
    },
    port: 5174,
  },
  define: {
    'process.env.NODE_ENV': JSON.stringify(process.env.NODE_ENV || 'production'),
  },
});
