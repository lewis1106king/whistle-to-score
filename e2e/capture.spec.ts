import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';

test('화면을 문서용으로 남긴다 @visual', async ({ page }) => {
  mkdirSync('docs', { recursive: true });
  mkdirSync('docs/frames', { recursive: true });
  await page.setViewportSize({ width: 1280, height: 1080 });
  await page.goto('/');
  await page.screenshot({ path: 'docs/frames/01-start.png' });

  await page.getByRole('button', { name: '학교종' }).click();
  await expect(page.locator('#score svg')).toBeVisible();
  await page.waitForTimeout(250);
  await page.screenshot({ path: 'docs/hero.png' });
  await page.screenshot({ path: 'docs/frames/02-score.png' });

  await page.getByRole('button', { name: /도 · C4/ }).first().click();
  await page.waitForTimeout(200);
  await page.screenshot({ path: 'docs/frames/03-select.png' });

  await page.getByRole('button', { name: '반음 올리기' }).click();
  await page.waitForTimeout(200);
  await page.screenshot({ path: 'docs/frames/04-edit.png' });

  await page.getByRole('button', { name: '재생' }).click();
  await expect(page.getByRole('button', { name: '정지' })).toBeVisible();
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'docs/frames/05-play.png' });
  await page.getByRole('button', { name: '정지' }).click();
});
