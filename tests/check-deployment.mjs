import { chromium, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const base = process.argv[2];
if (!base || new URL(base).protocol !== 'https:') throw new Error('Pass the HTTPS deployment URL.');
const response = await fetch(base);
const html = await response.text();
const entry = html.match(/src="([^"]+\.js)"/)?.[1];
console.log(JSON.stringify({ pageStatus: response.status, csp: response.headers.get('content-security-policy'), entry }));
if (entry) {
  const main = await (await fetch(new URL(entry, base))).text();
  const trial = main.match(/TrialApp-[\w-]+\.js/)?.[0];
  if (trial) {
    const source = await (await fetch(new URL(`/assets/${trial}`, base))).text();
    console.log(JSON.stringify({ trialBundle: trial, hasOldChunkSize: source.includes('16384'), hasFixedChunkSize: source.includes('12288') }));
  }
}

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const shopContext = await browser.newContext();
const customerContext = await browser.newContext();
const shop = await shopContext.newPage();
const customer = await customerContext.newPage();
for (const [label, page] of [['receiver', shop], ['customer', customer]]) {
  page.on('pageerror', (error) => console.log(JSON.stringify({ page: label, error: error.message })));
  page.on('console', (message) => {
    if (message.type() === 'error') console.log(JSON.stringify({ page: label, consoleError: message.text().replace(/data:[^']+/g, 'data:[inline asset]').slice(0, 500) }));
  });
}
try {
  await shop.goto(new URL('/shop', base).href);
  await shop.getByText('Ready to receive', { exact: true }).waitFor({ timeout: 30_000 });
  console.log('Isolated receiver connected to public signaling service.');
  const link = await shop.getByLabel('Full customer link').inputValue();
  await customer.goto(link);
  await customer.getByText('Connected to the counter', { exact: true }).waitFor({ timeout: 30_000 });
  console.log('Customer connected to the verified receiver.');
  const bytes = Buffer.alloc(1024 * 1024 + 13, 0x53);
  await customer.getByLabel('Choose files', { exact: true }).setInputFiles([
    { name: 'deployment-test.pdf', mimeType: 'application/pdf', buffer: bytes },
    { name: 'preview.pdf', mimeType: 'application/pdf', buffer: await readFile('tests/fixtures/preview.pdf') },
    { name: 'preview.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: await readFile('tests/fixtures/preview.docx') },
    { name: 'preview.png', mimeType: 'image/png', buffer: await readFile('tests/fixtures/preview.png') },
  ]);
  await customer.getByLabel('Your name').fill('Deployment verification');
  await customer.getByRole('button', { name: 'Send to print counter' }).click();
  await customer.getByRole('heading', { name: 'Your files are here.' }).waitFor({ timeout: 30_000 });
  const event = shop.waitForEvent('download');
  await shop.getByRole('link', { name: 'Download deployment-test.pdf' }).click();
  const download = await event;
  const received = await readFile(await download.path());
  if (!received.equals(bytes)) throw new Error('Received bytes differ from the sent file.');
  console.log('PASS: 1 MB file sent through deployed pages, received, and downloaded with identical bytes.');
  await shop.getByRole('button', { name: 'View preview.pdf', exact: true }).click();
  await expect(shop.getByRole('img', { name: 'PDF page 1', exact: true })).toBeVisible({ timeout: 15000 });
  await shop.getByRole('button', { name: 'Next page' }).click();
  await expect(shop.getByRole('img', { name: 'PDF page 2', exact: true })).toBeVisible();
  await shop.getByRole('button', { name: 'Close preview' }).click();
  await shop.getByRole('button', { name: 'View preview.docx', exact: true }).click();
  await expect(shop.frameLocator('iframe[title="Word document preview"]').getByText('Word preview works locally.')).toBeVisible({ timeout: 15000 });
  await shop.screenshot({ path: '.test-data/deployment-word-preview.png' });
  await shop.getByRole('button', { name: 'Close preview' }).click();
  await shop.getByRole('button', { name: 'View preview.png', exact: true }).click();
  await expect(shop.getByRole('dialog').getByRole('img', { name: 'preview.png' })).toBeVisible();
  console.log('PASS: Published PDF pagination, Word rendering, and image previews work after direct file transfer.');
} catch (error) {
  for (const [label, page] of [['receiver', shop], ['customer', customer]]) {
    console.log(JSON.stringify({ page: label, status: await page.locator('.connection-badge').allTextContents(), errors: await page.getByRole('alert').allTextContents() }));
  }
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await browser.close();
}
