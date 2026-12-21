import { expect, type Page, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

export const previewFiles = [
  { name: 'preview.pdf', mimeType: 'application/pdf', buffer: readFileSync('tests/fixtures/preview.pdf') },
  { name: 'preview.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: readFileSync('tests/fixtures/preview.docx') },
  { name: 'preview.png', mimeType: 'image/png', buffer: readFileSync('tests/fixtures/preview.png') },
  { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('<script>window.previewInjected = true</script>\nPrint two copies.') },
  { name: 'legacy.doc', mimeType: 'application/msword', buffer: Buffer.from('Unsupported legacy format') },
  { name: 'damaged.pdf', mimeType: 'application/pdf', buffer: Buffer.from('Not a valid PDF') },
];

export async function checkPreviews(shop: Page) {
  await shop.getByRole('button', { name: 'View preview.pdf', exact: true }).click();
  const dialog = shop.getByRole('dialog');
  await expect(dialog.getByText('Page 1 of 2')).toBeVisible();
  await expect(dialog.getByRole('img', { name: 'PDF page 1', exact: true })).toBeVisible();
  // Verify actual text marks were painted, beyond an empty white canvas.
  expect(await dialog.locator('canvas').evaluate((canvas: HTMLCanvasElement) => {
    const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
    return pixels.some((value, index) => index % 4 !== 3 && value < 100);
  })).toBe(true);
  await expect(dialog.getByRole('button', { name: 'Previous page' })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Next page' }).click();
  await expect(dialog.getByRole('img', { name: 'PDF page 2', exact: true })).toBeVisible();
  await expect(dialog.getByText('Page 2 of 2')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Next page' })).toBeDisabled();
  await shop.screenshot({ path: test.info().outputPath('pdf-preview.png') });
  await shop.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(shop.getByRole('button', { name: 'View preview.pdf', exact: true })).toBeFocused();

  await shop.getByRole('button', { name: 'View preview.docx', exact: true }).click();
  const word = shop.frameLocator('iframe[title="Word document preview"]');
  await expect(word.getByText('Word preview works locally.')).toBeVisible();
  await expect(word.getByText('Copies: 2')).toBeVisible();
  await shop.screenshot({ path: test.info().outputPath('word-preview.png') });
  await dialog.getByRole('button', { name: 'Close preview' }).click();

  await shop.getByRole('button', { name: 'View preview.png', exact: true }).click();
  await expect(dialog.getByRole('img', { name: 'preview.png' })).toBeVisible();
  await expect.poll(() => dialog.locator('img').evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(1);
  await dialog.getByRole('button', { name: 'Close preview' }).click();

  await shop.getByRole('button', { name: 'View notes.txt', exact: true }).click();
  await expect(dialog.locator('pre')).toContainText('<script>');
  expect(await shop.evaluate(() => 'previewInjected' in window)).toBe(false);
  await dialog.getByRole('button', { name: 'Close preview' }).click();

  await shop.getByRole('button', { name: 'View damaged.pdf', exact: true }).click();
  await expect(dialog.getByText("Couldn't preview this PDF.")).toBeVisible();
  await expect(dialog.getByRole('link', { name: 'Download', exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Close preview' }).click();

  await shop.setViewportSize({ width: 390, height: 844 });
  await shop.getByRole('button', { name: 'View legacy.doc', exact: true }).click();
  await expect(dialog.getByText("Preview isn't available for this format.")).toBeVisible();
  expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await shop.screenshot({ path: test.info().outputPath('preview-mobile.png') });
  await dialog.getByRole('button', { name: 'Close preview' }).click();
}
