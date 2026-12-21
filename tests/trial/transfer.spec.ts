import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { checkPreviews, previewFiles } from '../preview-checks';
import vercelConfig from '../../vercel.json' with { type: 'json' };

test('previews files received directly from a separate customer browser', async ({ page: shop, browser }) => {
  // Apply the deployed preview restrictions after the development page starts.
  const csp = vercelConfig.headers[0].headers.find((header) => header.key === 'Content-Security-Policy')!.value
    .replace('https://0.peerjs.com wss://0.peerjs.com', 'http://127.0.0.1:9001 ws://127.0.0.1:9001 ws://127.0.0.1:8789')
    .replace("frame-ancestors 'none';", '');
  await shop.goto('/shop');
  await expect(shop.getByText('Ready to receive', { exact: true })).toBeVisible();
  const context = await browser.newContext();
  const customer = await context.newPage();
  await customer.goto(await shop.getByLabel('Full customer link').inputValue());
  await expect(customer.getByText('Connected to the counter')).toBeVisible({ timeout: 15000 });
  await customer.getByLabel('Choose files', { exact: true }).setInputFiles(previewFiles);
  await customer.getByLabel('Your name').fill('Preview trial');
  await customer.getByRole('button', { name: 'Send to print counter' }).click();
  await expect(customer.getByRole('heading', { name: 'Your files are here.' })).toBeVisible();
  await shop.evaluate((policy) => {
    const meta = document.createElement('meta');
    meta.httpEquiv = 'Content-Security-Policy';
    meta.content = policy;
    document.head.append(meta);
  }, csp);
  await checkPreviews(shop);
  await context.close();
});

test('transfers real bytes between separate browsers, then downloads and clears them', async ({ page: shop, browser }) => {
  await shop.goto('/shop');
  await expect(shop.getByText('Ready to receive', { exact: true })).toBeVisible({ timeout: 15000 });
  const link = await shop.getByLabel('Full customer link').inputValue();
  const customerContext = await browser.newContext();
  const customer = await customerContext.newPage();
  await customer.goto(link);
  await expect(customer.getByText('Connected to the counter')).toBeVisible({ timeout: 15000 });
  await expect(customer.getByText('Use your own data or Wi-Fi')).toBeVisible();
  const bytes = Buffer.alloc(1024 * 1024 + 13, 0x53);
  await customer.getByLabel('Choose files', { exact: true }).setInputFiles([
    { name: 'résumé.pdf', mimeType: 'application/pdf', buffer: bytes },
    { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('Second file for the print counter.') },
  ]);
  await customer.getByLabel('Your name').fill('Online trial customer');
  await customer.getByLabel('Anything else?').fill('One copy of each file.');
  await customer.getByRole('button', { name: 'Send to print counter' }).click();
  await expect(customer.getByRole('heading', { name: 'Your files are here.' })).toBeVisible({ timeout: 15000 });
  await expect(shop.getByRole('heading', { name: 'Online trial customer' })).toBeVisible();
  const reference = await customer.locator('.receipt > strong').innerText();
  await expect(shop.getByText(`#${reference}`)).toBeVisible();
  const downloadPromise = shop.waitForEvent('download');
  await shop.getByRole('link', { name: 'Download résumé.pdf' }).click();
  const download = await downloadPromise;
  expect(await download.failure()).toBeNull();
  expect(download.suggestedFilename()).toBe('résumé.pdf');
  expect(await readFile((await download.path())!)).toEqual(bytes);
  await shop.getByRole('button', { name: 'Mark completed' }).click();
  await shop.getByRole('button', { name: 'Completed', exact: true }).click();
  await expect(shop.getByRole('heading', { name: 'Online trial customer' })).toBeVisible();
  await shop.getByRole('button', { name: 'Delete files', exact: true }).click();
  await shop.getByRole('dialog').getByRole('button', { name: 'Delete files', exact: true }).click();
  await expect(shop.getByRole('heading', { name: 'Nothing completed yet' })).toBeVisible();
  await customerContext.close();
});

test('receiver identity persists across refresh and cannot be replaced by an unrelated receiver', async ({ page: shop, browser }) => {
  await shop.goto('/shop');
  await expect(shop.getByText('Ready to receive', { exact: true })).toBeVisible();
  const link = await shop.getByLabel('Full customer link').inputValue();
  await shop.goto('/');
  await shop.goto('/shop');
  await expect(shop.getByText('Ready to receive', { exact: true })).toBeVisible({ timeout: 15000 });
  expect(await shop.getByLabel('Full customer link').inputValue()).toBe(link);
  const otherContext = await browser.newContext();
  const otherReceiver = await otherContext.newPage();
  await otherReceiver.goto('/shop');
  await expect(otherReceiver.getByText('Ready to receive', { exact: true })).toBeVisible();
  const otherLink = new URL(await otherReceiver.getByLabel('Full customer link').inputValue());
  const wrongLink = new URL(link);
  const hash = new URLSearchParams(wrongLink.hash.slice(1));
  hash.set('receiver', new URLSearchParams(otherLink.hash.slice(1)).get('receiver')!);
  wrongLink.hash = hash.toString();
  const customer = await otherContext.newPage();
  await customer.goto(wrongLink.toString());
  await expect(customer.getByText('This receiver does not match your QR code.', { exact: false })).toBeVisible({ timeout: 15000 });
  await expect(customer.getByText('Connected to the counter')).not.toBeVisible();
  await expect(otherReceiver.getByRole('heading', { name: 'Ready for the first file.' })).toBeVisible();
  await otherContext.close();
});

test('offline receiver produces an error, keeps files selected, and works after the receiver returns', async ({ page: shop, browser }) => {
  await shop.goto('/shop');
  await expect(shop.getByText('Ready to receive', { exact: true })).toBeVisible();
  const link = await shop.getByLabel('Full customer link').inputValue();
  const context = await browser.newContext();
  const customer = await context.newPage();
  await customer.goto(link);
  await expect(customer.getByText('Connected to the counter')).toBeVisible({ timeout: 15000 });
  await customer.getByLabel('Choose files', { exact: true }).setInputFiles({ name: 'retry.txt', mimeType: 'text/plain', buffer: Buffer.from('A retry should preserve these bytes.') });
  await customer.getByLabel('Your name').fill('Retry trial');
  await shop.goto('/');
  await expect(customer.getByText('Check your connection', { exact: true })).toBeVisible({ timeout: 15000 });
  await customer.getByRole('button', { name: 'Send to print counter' }).click();
  await expect(customer.getByRole('alert')).toContainText('connect', { timeout: 30000 });
  await expect(customer.getByText('retry.txt')).toBeVisible();
  await shop.goto('/shop');
  await expect(shop.getByText('Ready to receive', { exact: true })).toBeVisible({ timeout: 15000 });
  await customer.getByRole('button', { name: 'Try again' }).click();
  await expect(customer.getByRole('heading', { name: 'Your files are here.' })).toBeVisible({ timeout: 15000 });
  await expect(shop.getByRole('heading', { name: 'Retry trial' })).toBeVisible();
  await context.close();
});
