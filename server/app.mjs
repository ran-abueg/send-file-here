import express from 'express';
import multer from 'multer';
import { randomUUID } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { LIMITS, EXTENSIONS, extension } from '../shared/config.mjs';
import { createStore, ID_PATTERN } from './store.mjs';

export function networkAddresses() {
  return Object.entries(networkInterfaces()).flatMap(([name, addresses]) =>
    (addresses || []).filter((a) => a.family === 'IPv4' && !a.internal).map((a) => ({ name, address: a.address })),
  );
}

export function isShopRequest(req) {
  const address = req.socket.remoteAddress;
  const local = address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1';
  return local && ['localhost', '127.0.0.1', '[::1]', '::1'].includes(req.hostname);
}

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

export async function createApp({
  dataDir = path.resolve('data'),
  retentionHours = 24,
  maxStorageBytes = 1024 * 1024 * 1024,
  shopName = 'The print counter',
  wifiName = '',
  port = 8787,
} = {}) {
  const app = express();
  const store = await createStore(dataDir, retentionHours);
  const active = new Set();
  const adminWrites = new Set();
  app.disable('x-powered-by');
  app.set('trust proxy', false);

  app.use((req, res, next) => {
    const hosts = new Set(['localhost', '127.0.0.1', '::1', '[::1]', ...networkAddresses().map((a) => a.address)]);
    if (!hosts.has(req.hostname)) return res.status(403).json({ error: 'Open the address shown on the shop computer.' });
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; connect-src 'self' blob: ws:; worker-src 'self'; frame-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
    });
    const origin = req.get('origin');
    if (origin && origin !== `${req.protocol}://${req.get('host')}`) {
      return res.status(403).json({ error: 'Open the upload page directly and try again.' });
    }
    next();
  });

  app.get('/api/info', (req, res) => res.json({
    shopName, wifiName, limits: LIMITS, extensions: EXTENSIONS, retentionHours,
    isShopComputer: isShopRequest(req),
  }));

  const upload = multer({
    defParamCharset: 'utf8',
    storage: multer.diskStorage({
      destination: (req, _file, cb) => cb(null, req.stagingPath),
      filename: (_req, _file, cb) => cb(null, randomUUID()),
    }),
    limits: { fileSize: LIMITS.maxFileBytes, files: LIMITS.maxFiles, fields: 6, fieldSize: 4096, parts: LIMITS.maxFiles + 6 },
    fileFilter: (_req, file, cb) => {
      if (!EXTENSIONS.includes(extension(file.originalname))) {
        return cb(httpError(400, 'This file type is not supported. Send a PDF, document, spreadsheet, presentation, or photo.'));
      }
      cb(null, true);
    },
  }).array('files', LIMITS.maxFiles);

  app.post('/api/submissions/:id', async (req, res, next) => {
    const { id } = req.params;
    if (!ID_PATTERN.test(id)) return next(httpError(400, 'Invalid submission. Refresh the page and try again.'));
    const previous = store.get(id);
    // The ID is an unguessable retry token. Only the receipt is exposed publicly.
    if (previous) return res.json({ reference: previous.reference, receivedAt: previous.createdAt });
    if (active.has(id)) return next(httpError(409, 'Your files are still arriving. Wait a moment and try again.'));
    if (active.size >= 4) return next(httpError(503, 'The counter is receiving other files. Please try again shortly.'));
    const requestSize = Number(req.get('content-length'));
    if (Number.isFinite(requestSize) && requestSize > LIMITS.maxTotalBytes + 65536) {
      return next(httpError(413, 'Keep each submission under 100 MB.'));
    }
    // Reserve the worst-case multipart capacity before accepting another sender.
    if (store.size() + (active.size + 1) * LIMITS.maxFileBytes * LIMITS.maxFiles > maxStorageBytes) {
      return next(httpError(507, 'The shop needs to clear some space. Please ask the staff for help.'));
    }
    active.add(id);
    try {
      req.stagingPath = await store.stage(id);
      await new Promise((resolve, reject) => upload(req, res, (error) => error ? reject(error) : resolve()));
      const files = req.files || [];
      const { name, notes = '', copies = '1', color = 'black-white', paper = 'A4' } = req.body || {};
      if (typeof name !== 'string' || !name.trim() || name.trim().length > LIMITS.maxNameLength) {
        throw httpError(400, 'Enter your name (up to 80 characters).');
      }
      if (typeof notes !== 'string' || notes.length > LIMITS.maxNotesLength) throw httpError(400, 'Keep instructions under 1,000 characters.');
      if (typeof copies !== 'string' || !/^[1-9][0-9]?$/.test(copies)) throw httpError(400, 'Choose between 1 and 99 copies.');
      if (!['black-white', 'color'].includes(color) || !['A4', 'Letter', 'Legal', 'A3'].includes(paper)) throw httpError(400, 'Choose a valid print option.');
      if (!files.length) throw httpError(400, 'Choose at least one file to send.');
      if (files.some((file) => file.size === 0)) throw httpError(400, 'One of your files is empty. Choose another file.');
      if (files.reduce((total, file) => total + file.size, 0) > LIMITS.maxTotalBytes) throw httpError(413, 'Keep each submission under 100 MB.');
      let reference;
      do { reference = randomUUID().slice(0, 6).toUpperCase(); }
      while (store.list().some((job) => job.reference === reference));
      const job = {
        id, reference, name: name.trim(), notes: notes.trim(), copies: Number(copies), color, paper,
        status: 'received', createdAt: new Date().toISOString(),
        files: files.map((file) => ({
          id: file.filename,
          name: path.posix.basename(file.originalname.replace(/\\/g, '/')).replace(/[\x00-\x1f\x7f]/g, '').slice(0, 200),
          size: file.size,
        })),
      };
      await store.commit(job);
      res.status(201).json({ reference: job.reference, receivedAt: job.createdAt });
    } catch (error) {
      await store.discard(id).catch(() => {});
      next(error);
    } finally {
      active.delete(id);
    }
  });

  const shopOnly = (req, res, next) => {
    if (!isShopRequest(req)) return res.status(403).json({ error: 'Open the shop dashboard on the shop computer using localhost.' });
    next();
  };
  app.use('/api/admin', shopOnly, express.json({ limit: '8kb' }));
  app.get('/api/admin/jobs', (_req, res) => res.json({ jobs: store.list(), usedBytes: store.size(), maxStorageBytes }));
  app.get('/api/admin/network', (_req, res) => res.json({
    addresses: networkAddresses().map((item) => ({ ...item, url: `http://${item.address}:${port}` })),
    retentionHours, shopName, wifiName,
  }));
  app.get('/api/admin/jobs/:id/files/:fileId', (req, res, next) => {
    const entry = store.filePath(req.params.id, req.params.fileId);
    if (!entry) return next(httpError(404, 'This file is no longer available.'));
    res.type('application/octet-stream');
    res.download(entry.path, entry.file.name, { dotfiles: 'allow' }, (error) => { if (error && !res.headersSent) next(error); });
  });
  app.patch('/api/admin/jobs/:id', async (req, res, next) => {
    const { id } = req.params;
    if (!['received', 'completed'].includes(req.body?.status)) return next(httpError(400, 'Invalid job status.'));
    if (!store.get(id)) return next(httpError(404, 'This submission is no longer available.'));
    if (adminWrites.has(id)) return next(httpError(409, 'This submission is being updated. Please try again.'));
    adminWrites.add(id);
    try { res.json(await store.update(id, req.body.status)); }
    catch (error) { next(error); }
    finally { adminWrites.delete(id); }
  });
  app.delete('/api/admin/jobs/:id', async (req, res, next) => {
    const { id } = req.params;
    if (!store.get(id)) return next(httpError(404, 'This submission is no longer available.'));
    if (adminWrites.has(id)) return next(httpError(409, 'This submission is being updated. Please try again.'));
    adminWrites.add(id);
    try { await store.delete(id); res.status(204).end(); }
    catch (error) { next(error); }
    finally { adminWrites.delete(id); }
  });
  app.use('/api', (_req, res) => res.status(404).json({ error: 'This page could not be found.' }));
  app.use(['/shop', '/poster'], shopOnly);

  function errorHandler(error, _req, res, _next) {
    if (res.headersSent) return;
    let status = error.status || 500;
    let message = status < 500 ? error.message : 'The shop could not receive your files. Please ask the staff for help.';
    if (error instanceof multer.MulterError) {
      status = 400;
      message = error.code === 'LIMIT_FILE_SIZE' ? 'Each file must be 25 MB or smaller.' : 'Send up to 10 files and keep your instructions short.';
    }
    if (error.code === 'ENOSPC') { status = 507; message = 'The shop needs to clear some space. Please ask the staff for help.'; }
    if ([503, 507].includes(status) && error.status) message = error.message;
    if (status >= 500) console.error(`Request failed (${error.code || status}).`);
    res.status(status).json({ error: message });
  }
  return { app, store, errorHandler };
}
