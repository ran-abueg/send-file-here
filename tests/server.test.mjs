import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { request } from 'node:http';
import path from 'node:path';
import { createApp, isShopRequest, networkAddresses } from '../server/app.mjs';
import { createStore } from '../server/store.mjs';
import { LIMITS } from '../shared/config.mjs';

async function fixture(t, options = {}) {
  const parent = path.resolve('.test-data');
  await mkdir(parent, { recursive: true });
  const dataDir = await mkdtemp(path.join(parent, 'server-'));
  const result = await createApp({ dataDir, ...options });
  result.app.use(result.errorHandler);
  const server = result.app.listen(0, '0.0.0.0');
  await once(server, 'listening');
  const port = server.address().port;
  const url = `http://127.0.0.1:${port}`;
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    assert.equal(path.dirname(dataDir), parent);
    await rm(dataDir, { recursive: true, force: true });
  });
  return { ...result, url, port, dataDir };
}

function form({ name = 'Mika', filename = 'document.pdf', content = '%PDF-1.7\nPrint test\n%%EOF', notes = 'Pages 1–3 only', copies = '2' } = {}) {
  const data = new FormData();
  data.append('name', name);
  data.append('notes', notes);
  data.append('copies', copies);
  data.append('files', new Blob([content]), filename);
  return data;
}

function rawStatus(url, headers, method = 'GET') {
  return new Promise((resolve, reject) => {
    const req = request(url, { headers, method }, (res) => { res.resume(); resolve(res.statusCode); });
    req.on('error', reject);
    req.end();
  });
}

test('receives a file, persists its receipt, downloads exact bytes, completes, and deletes it', async (t) => {
  const { url, store, dataDir } = await fixture(t);
  const id = randomUUID();
  const response = await fetch(`${url}/api/submissions/${id}`, { method: 'POST', body: form() });
  assert.equal(response.status, 201);
  const receipt = await response.json();
  assert.match(receipt.reference, /^[A-F0-9]{6}$/);
  const jobs = await (await fetch(`${url}/api/admin/jobs`)).json();
  assert.equal(jobs.jobs.length, 1);
  assert.equal(jobs.jobs[0].name, 'Mika');
  assert.equal(jobs.jobs[0].copies, 2);
  const job = store.get(id);
  const download = await fetch(`${url}/api/admin/jobs/${id}/files/${job.files[0].id}`);
  assert.equal(await download.text(), '%PDF-1.7\nPrint test\n%%EOF');
  assert.match(download.headers.get('content-disposition'), /^attachment/);
  const retry = await fetch(`${url}/api/submissions/${id}`, { method: 'POST', body: form() });
  assert.deepEqual(await retry.json(), receipt);
  assert.equal(store.list().length, 1);
  const restarted = await createStore(dataDir);
  assert.equal(restarted.get(id).reference, receipt.reference);
  const updated = await fetch(`${url}/api/admin/jobs/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'completed' }) });
  assert.equal((await updated.json()).status, 'completed');
  const removed = await fetch(`${url}/api/admin/jobs/${id}`, { method: 'DELETE' });
  assert.equal(removed.status, 204);
  assert.equal((await fetch(`${url}/api/admin/jobs/${id}/files/${job.files[0].id}`)).status, 404);
  assert.deepEqual(await readdir(path.join(dataDir, 'jobs')), []);
});

test('rejects unsupported, empty, oversized, and too many files and cleans partial uploads', async (t) => {
  const { url, dataDir, store } = await fixture(t);
  const invalid = [
    form({ filename: 'program.exe' }),
    form({ filename: 'empty.pdf', content: '' }),
    form({ name: '' }),
    form({ copies: '0' }),
    form({ copies: '1.5' }),
    form({ notes: 'x'.repeat(1001) }),
    form({ content: new Uint8Array(LIMITS.maxFileBytes + 1) }),
  ];
  const tooMany = form();
  for (let i = 0; i < 10; i++) tooMany.append('files', new Blob(['pdf']), `extra-${i}.pdf`);
  invalid.push(tooMany);
  for (const body of invalid) {
    const result = await fetch(`${url}/api/submissions/${randomUUID()}`, { method: 'POST', body });
    assert.equal(result.status, 400, await result.text());
    assert.deepEqual(await readdir(path.join(dataDir, 'staging')), []);
  }
  assert.equal(store.list().length, 0);
});

test('checks overall request limit and available inbox capacity before accepting files', async (t) => {
  const { url } = await fixture(t, { maxStorageBytes: 1 });
  assert.equal(await rawStatus(`${url}/api/submissions/${randomUUID()}`, { 'Content-Length': String(LIMITS.maxTotalBytes + 65537) }, 'POST'), 413);
  assert.equal((await fetch(`${url}/api/submissions/${randomUUID()}`, { method: 'POST', body: form() })).status, 507);
});

test('preserves international filenames and strips directory paths', async (t) => {
  const { url, store } = await fixture(t);
  const id = randomUUID();
  const response = await fetch(`${url}/api/submissions/${id}`, { method: 'POST', body: form({ filename: '../résumé-李.pdf' }) });
  assert.equal(response.status, 201);
  assert.equal(store.get(id).files[0].name, 'résumé-李.pdf');
});

test('staff routes only accept the shop computer and ignore forged proxy headers', async (t) => {
  assert.equal(isShopRequest({ socket: { remoteAddress: '192.168.1.20' }, hostname: 'localhost' }), false);
  assert.equal(isShopRequest({ socket: { remoteAddress: '127.0.0.1' }, hostname: '192.168.1.20' }), false);
  assert.equal(isShopRequest({ socket: { remoteAddress: '::ffff:127.0.0.1' }, hostname: 'localhost' }), true);
  const { url, port } = await fixture(t);
  const wrongHost = await rawStatus(`${url}/api/admin/jobs`, { Host: 'untrusted.example' });
  assert.equal(wrongHost, 403);
  const address = networkAddresses()[0]?.address;
  if (address) {
    const customer = await fetch(`http://${address}:${port}/api/info`);
    assert.equal((await customer.json()).isShopComputer, false);
    const admin = await rawStatus(`http://${address}:${port}/api/admin/jobs`, { 'X-Forwarded-For': '127.0.0.1', Host: `localhost:${port}` });
    assert.equal(admin, 403);
  }
});

test('rejects requests from another origin and never exposes files through public paths', async (t) => {
  const { url, store } = await fixture(t);
  const id = randomUUID();
  const badOrigin = await fetch(`${url}/api/submissions/${id}`, { method: 'POST', headers: { Origin: 'https://another-site.example' }, body: form() });
  assert.equal(badOrigin.status, 403);
  assert.equal(store.list().length, 0);
  assert.equal((await fetch(`${url}/api/submissions/${id}`)).status, 404);
  assert.equal((await fetch(`${url}/data/jobs`)).status, 404);
  assert.equal((await fetch(`${url}/api/admin/jobs/not-a-job`, { method: 'DELETE' })).status, 404);
});

test('expires received files and removes incomplete uploads when restarted', async (t) => {
  const { url, store, dataDir } = await fixture(t);
  const id = randomUUID();
  await fetch(`${url}/api/submissions/${id}`, { method: 'POST', body: form() });
  await store.stage(randomUUID());
  const restarted = await createStore(dataDir);
  assert.deepEqual(await readdir(path.join(dataDir, 'staging')), []);
  await restarted.cleanup(Date.now() + 25 * 60 * 60 * 1000);
  assert.equal(restarted.list().length, 0);
  assert.deepEqual(await readdir(path.join(dataDir, 'jobs')), []);
});
