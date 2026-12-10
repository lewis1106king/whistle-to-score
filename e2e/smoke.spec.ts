import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

test('예시 곡으로 악보를 그리고 고치고 저장한다', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '휘파람 악보' })).toBeVisible();
  await expect(page.getByText('소리는 이 브라우저 안에만 남아요')).toBeVisible();

  await page.getByRole('button', { name: '학교종' }).click();
  const score = page.locator('#score svg');
  await expect(score).toBeVisible();
  const box = await score.boundingBox();
  expect(box?.width ?? 0).toBeGreaterThan(240);
  expect(box?.height ?? 0).toBeGreaterThan(80);

  const notes = page.getByRole('button', { name: /도 · C4|레 · D4|미 · E4|파 · F4|솔 · G4|라 · A4|시 · B4/ });
  await expect(notes.first()).toBeVisible();
  expect(await notes.count()).toBeGreaterThanOrEqual(14);

  await notes.first().click();
  await page.getByRole('button', { name: '반음 올리기' }).click();
  await expect(page.getByRole('button', { name: /올림도 · C♯4/ }).first()).toBeVisible();

  await page.getByLabel('조', { exact: true }).selectOption('G');
  await expect(score).toBeVisible();
  await page.getByRole('button', { name: '다시 채보' }).click();
  await expect(page.getByRole('button', { name: /도 · C4/ }).first()).toBeVisible();

  await page.getByRole('button', { name: '재생' }).click();
  await expect(page.getByRole('button', { name: '정지' })).toBeVisible();
  await page.getByRole('button', { name: '정지' }).click();
  await expect(page.getByRole('button', { name: '재생' })).toBeVisible();

  const midiDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'MIDI로 저장' }).click();
  const midi = await midiDownload;
  expect(midi.suggestedFilename()).toContain('.mid');
  expect(readFileSync(await midi.path()).subarray(0, 4).toString()).toBe('MThd');

  const xmlDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'MusicXML로 저장' }).click();
  const xml = await xmlDownload;
  const xmlText = readFileSync(await xml.path(), 'utf8');
  expect(xml.suggestedFilename()).toContain('.musicxml');
  expect(xmlText).toContain('<step>C</step>');
  expect(xmlText).toContain('<fifths>1</fifths>');

  const pngDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: '그림으로 저장' }).click();
  const png = await pngDownload;
  expect(png.suggestedFilename()).toContain('.png');
  expect(readFileSync(await png.path()).length).toBeGreaterThan(5_000);
});

test('마이크 녹음을 시작했다가 멈출 수 있다', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '녹음 시작' }).click();
  await expect(page.getByRole('button', { name: '녹음 멈추기' })).toBeVisible();
  await expect(page.getByText('녹음 중')).toBeVisible();
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: '녹음 멈추기' }).click();
  await expect(page.getByRole('button', { name: '녹음 시작' })).toBeVisible();
});

test('좁은 화면에서도 가로로 넘치지 않는다', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: '다장조 음계' }).click();
  await expect(page.locator('#score svg')).toBeVisible();
  await page.getByRole('button', { name: '쉼표' }).first().click();
  await expect(page.getByRole('button', { name: '소리 내기' })).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  );
  expect(overflow).toBe(false);
});
