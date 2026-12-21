import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync, readdirSync } from 'node:fs';

// Serve PDF fonts, CMaps and image decoders locally in development and production.
function pdfAssets(): Plugin {
  const assets = ['cmaps', 'standard_fonts', 'wasm'].flatMap((folder) =>
    readdirSync(`node_modules/pdfjs-dist/${folder}`).map((name) => ({
      fileName: `pdf-assets/${folder}/${name}`,
      source: readFileSync(`node_modules/pdfjs-dist/${folder}/${name}`),
    })));
  return {
    name: 'local-pdf-assets',
    configureServer(server: import('vite').ViteDevServer) {
      server.middlewares.use((request, response, next) => {
        const asset = assets.find((entry) => `/${entry.fileName}` === request.url?.split('?')[0]);
        if (!asset) return next();
        response.setHeader('Content-Type', asset.fileName.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream');
        response.end(asset.source);
      });
    },
    generateBundle() {
      for (const asset of assets) this.emitFile({ type: 'asset', ...asset });
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), pdfAssets()],
  build: { outDir: mode === 'trial' ? 'dist-trial' : 'dist' },
}));
