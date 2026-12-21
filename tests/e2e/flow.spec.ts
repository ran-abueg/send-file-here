import { expect, test } from '@playwright/test';
import { checkPreviews, previewFiles } from '../preview-checks';

test('staff previews real PDFs, Word files, images and text with useful fallbacks', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Choose files', { exact: true }).setInputFiles(previewFiles);
  await page.getByLabel('Your name').fill('Preview customer');
  await page.getByRole('button', { name: 'Send to print counter' }).click();
  await expect(page.getByRole('heading', { name: 'Your files are here.' })).toBeVisible();
  await page.goto('/shop');
  await checkPreviews(page);
});

const pdf = { name: 'sample.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7\nCustomer print test\n%%EOF') };

test.beforeEach(async ({ request }) => {
  const response = await request.get('/api/admin/jobs');
  const { jobs } = await response.json();
  for (const job of jobs) await request.delete(`/api/admin/jobs/${job.id}`);
});

test('customer sends files; staff downloads, completes, and deletes the real submission', async ({ page, context }) => {
  await page.goto('/');
  await expect(page.getByText('Connected to the counter')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('customer-desktop.png'), fullPage: true });
  await page.getByLabel('Choose files', { exact: true }).setInputFiles(pdf);
  await page.getByLabel('Your name').fill('Mika Santos');
  await page.getByLabel('Anything else?').fill('Please print the first page.');
  await page.getByRole('button', { name: 'Color', exact: true }).click();
  await page.getByRole('button', { name: 'More copies' }).click();
  await page.getByRole('button', { name: 'Send to print counter' }).click();
  await expect(page.getByRole('heading', { name: 'Your files are here.' })).toBeVisible();
  const reference = await page.locator('.receipt > strong').innerText();
  expect(reference).toMatch(/^[A-F0-9]{6}$/);
  const shop = await context.newPage();
  await shop.goto('/shop');
  await expect(shop.getByRole('heading', { name: 'Mika Santos' })).toBeVisible();
  await expect(shop.getByText(`#${reference}`)).toBeVisible();
  await expect(shop.getByText('2 copies')).toBeVisible();
  const downloadEvent = shop.waitForEvent('download');
  await shop.getByRole('link', { name: 'Download sample.pdf' }).click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toBe('sample.pdf');
  expect(await download.failure()).toBeNull();
  await shop.getByRole('button', { name: 'Mark completed' }).click();
  await expect(shop.getByRole('heading', { name: 'Mika Santos' })).not.toBeVisible();
  await shop.getByRole('button', { name: 'Completed', exact: true }).click();
  await expect(shop.getByRole('heading', { name: 'Mika Santos' })).toBeVisible();
  await shop.getByRole('button', { name: 'Delete files', exact: true }).click();
  await shop.getByRole('dialog').getByRole('button', { name: 'Delete files', exact: true }).click();
  await expect(shop.getByRole('heading', { name: 'Nothing completed yet' })).toBeVisible();
  await page.getByRole('button', { name: 'Send more files' }).click();
  await expect(page.getByRole('heading', { name: 'Send your files' })).toBeVisible();
  await expect(page.getByText('sample.pdf')).not.toBeVisible();
});

test('connection error retains selected files and retry succeeds without selecting them again', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Choose files', { exact: true }).setInputFiles(pdf);
  await page.getByLabel('Your name').fill('Retry customer');
  await page.route('**/api/submissions/*', (route) => route.abort('internetdisconnected'));
  await page.getByRole('button', { name: 'Send to print counter' }).click();
  await expect(page.getByRole('alert')).toContainText('Check your connection and try again.');
  await expect(page.getByText('sample.pdf')).toBeVisible();
  await expect(page.getByLabel('Your name')).toHaveValue('Retry customer');
  await page.unroute('**/api/submissions/*');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: 'Your files are here.' })).toBeVisible();
});

test('a lost receipt response can be retried without creating another print job', async ({ page, request }) => {
  await page.goto('/');
  await page.getByLabel('Choose files', { exact: true }).setInputFiles(pdf);
  await page.getByLabel('Your name').fill('Lost receipt customer');
  await page.route('**/api/submissions/*', async (route) => {
    await route.fetch();
    await route.abort('internetdisconnected');
  }, { times: 1 });
  await page.getByRole('button', { name: 'Send to print counter' }).click();
  await expect(page.getByRole('alert')).toContainText('Check your connection');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: 'Your files are here.' })).toBeVisible();
  const { jobs } = await (await request.get('/api/admin/jobs')).json();
  expect(jobs).toHaveLength(1);
  expect(await page.locator('.receipt > strong').innerText()).toBe(jobs[0].reference);
});

test('mobile layout, file validation, help dialog, and printable QR sign', async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByText('Connected to the counter')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('customer-mobile.png'), fullPage: true });
  await page.getByLabel('Choose files', { exact: true }).setInputFiles({ name: 'program.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('not allowed') });
  await expect(page.getByRole('alert')).toContainText('not supported');
  await page.getByRole('button', { name: 'Need help?' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).not.toBeVisible();
  const width = await page.evaluate(() => ({ document: document.documentElement.scrollWidth, viewport: window.innerWidth }));
  expect(width.document).toBeLessThanOrEqual(width.viewport);
  await page.getByLabel('Choose files', { exact: true }).setInputFiles(pdf);
  await page.getByRole('button', { name: 'Remove sample.pdf' }).click();
  await expect(page.getByText('sample.pdf')).not.toBeVisible();
  await page.goto('/shop');
  const { addresses } = await (await request.get('/api/admin/network')).json();
  if (addresses.length) {
    await expect(page.getByRole('link', { name: 'Print QR sign' })).toBeVisible();
    const url = await page.getByRole('link', { name: 'Print QR sign' }).getAttribute('href');
    await page.goto(url!);
    await expect(page.getByRole('heading', { name: 'Printing? Send your files here.' })).toBeVisible();
    await expect(page.locator('.poster-qr svg')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Print sign' })).toBeEnabled();
    await page.screenshot({ path: test.info().outputPath('qr-sign.png'), fullPage: true });
  }
});
