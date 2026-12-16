import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Запрещаем Vite инжектировать любые переменные из .env в клиентский JS-бандл!
  envPrefix: 'PUBLIC_SINF_SAFE_',
  server: {
    fs: {
      strict: true,
      deny: ['.env', '.env.*', '*.{crt,pem,key,log}', '.git/**', 'server/**', 'data/**'],
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          three3d: ['three'],
          pdfjs: ['pdfjs-dist'],
          markdown: ['react-markdown', 'remark-gfm', 'remark-math', 'rehype-katex', 'katex'],
          icons: ['lucide-react'],
        },
      },
    },
  },
});
