import { expect, test } from '@playwright/test';
import { allowLeavingPage, chooseFormat, editSavedWorkspace, expandSections, fixtures, insertPanel, readSavedWorkspace, slidesPanel } from './posta-test-helpers';

test('starts paused at 25%, preserves zoom across formats, and reloads paused', async ({ page }) => {
  // Do not use openPosta: that helper pauses playback, adjusts zoom and opens sections itself.
  allowLeavingPage(page);
  const panel = page.locator('[data-toolcraft-controls-panel-shell]');
  // Every load starts with only Insert open, whatever was open before.
  const expectOnlyInsertOpen = async () => {
    for (const section of ['Slides', 'Selection', 'Settings']) {
      await expect(panel.getByRole('button', { exact: true, name: `Expand ${section} section` })).toBeVisible();
    }
    await expect(insertPanel(page).getByRole('button', { exact: true, name: 'Shapes' })).toBeVisible();
  };
  await page.goto('/app/');
  const play = page.getByRole('button', { name: 'Play playback', exact: true });
  await expect(page.getByText('25%', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pause playback', exact: true })).toHaveCount(0);
  await expectOnlyInsertOpen();
  await expandSections(page);
  await chooseFormat(page, 'Carousel');
  await expect(page.getByText('25%', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
  await expect(page.getByText('35%', { exact: true })).toBeVisible();
  await chooseFormat(page, 'Story');
  await expect(page.getByText('35%', { exact: true })).toBeVisible();
  await slidesPanel(page).getByRole('button', { name: 'Custom', exact: true }).click();
  const width = page.getByRole('textbox', { name: 'Slide width', exact: true });
  await width.fill('1600');
  await width.press('Enter');
  await expect(page.getByText('35%', { exact: true })).toBeVisible();
  await page.locator('[data-posta-media-input]').setInputFiles(fixtures.clip);
  await expect(page.locator('[data-posta-media-frame]')).toHaveCount(1, { timeout: 15_000 });
  await page.getByRole('button', { name: 'Close media library' }).click();
  await expect(page.getByRole('button', { name: 'Pause playback', exact: true })).toHaveCount(0);
  await play.click();
  await expect(page.getByRole('button', { name: 'Pause playback', exact: true })).toBeVisible();
  await expect.poll(() => readSavedWorkspace(page)).toContain('"zoom":35');
  await page.reload();
  await expect(page.getByText('35%', { exact: true })).toBeVisible();
  await expectOnlyInsertOpen();
  await expect(play).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pause playback', exact: true })).toHaveCount(0);
  // Older projects may save a playing timeline and a centered 100% view.
  await editSavedWorkspace(page, (saved) => {
    saved.state.timeline.isPlaying = true;
    saved.state.canvas.zoom = 100;
    saved.state.canvas.offset = { x: 0, y: 0 };
  });
  await page.reload();
  await expect(page.locator('span[data-panel-drag-ignore]').filter({ hasText: /^100%$/ })).toBeVisible();
  await expect(play).toBeVisible();
});
