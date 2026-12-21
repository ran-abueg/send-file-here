import express from 'express';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { createApp, networkAddresses } from './app.mjs';

if (existsSync(path.resolve('.env'))) process.loadEnvFile(path.resolve('.env'));

const port = Number(process.env.PORT || 8787);
const retentionHours = Number(process.env.RETENTION_HOURS || 24);
const maxStorageBytes = Number(process.env.MAX_STORAGE_MB || 1024) * 1024 * 1024;
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be between 1 and 65535.');
if (!Number.isFinite(retentionHours) || retentionHours <= 0) throw new Error('RETENTION_HOURS must be positive.');
if (!Number.isFinite(maxStorageBytes) || maxStorageBytes < 250 * 1024 * 1024) throw new Error('MAX_STORAGE_MB must be at least 250.');

const { app, store, errorHandler } = await createApp({
  dataDir: process.env.DATA_DIR || path.resolve('data'),
  shopName: process.env.SHOP_NAME || 'The print counter',
  wifiName: process.env.WIFI_NAME || '',
  retentionHours, maxStorageBytes, port,
});

let vite;
if (process.argv.includes('--dev')) {
  const { createServer } = await import('vite');
  vite = await createServer({ server: { middlewareMode: true }, appType: 'spa' });
  app.use((_req, res, next) => {
    // Vite's development-only React refresh preamble is inline.
    res.set('Content-Security-Policy', "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self' blob: ws:; worker-src 'self'; frame-src 'self'; object-src 'none'; frame-ancestors 'none'");
    next();
  });
  app.use(vite.middlewares);
} else {
  const dist = path.resolve('dist');
  if (!existsSync(path.join(dist, 'index.html'))) throw new Error('Run npm run build before npm start.');
  app.use(express.static(dist, { index: false }));
  app.get(['/', '/shop', '/poster'], (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}
app.use((_req, res) => res.status(404).send('Page not found. Open the QR link from the print counter.'));
app.use(errorHandler);

const server = app.listen(port, '0.0.0.0', () => {
  console.log(`\nSend file here is ready.\nShop dashboard: http://localhost:${port}/shop`);
  for (const { name, address } of networkAddresses()) console.log(`Customer link (${name}): http://${address}:${port}`);
  console.log(`Files are kept locally for ${retentionHours} hours. Press Ctrl+C to stop.\n`);
});
server.requestTimeout = 10 * 60 * 1000;
const cleanup = setInterval(() => store.cleanup().catch(() => console.error('Could not clean up expired submissions.')), 60_000);
cleanup.unref();

async function stop() {
  clearInterval(cleanup);
  await vite?.close();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
