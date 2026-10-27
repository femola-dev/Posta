import {expect, test} from '@playwright/test';
import {openPosta, setSlideCount, slideEditor, insertVector, commitField, slidesPanel, selectionPanel, fixtures, openExportMenu, setGuides, selectSlide, revealSlide} from './posta-test-helpers';

test('empty slide surface selects the whole slide; elements still select independently', async ({page}) => {
  await openPosta(page);
  await setSlideCount(page, 2);
  await insertVector(page, 'Shapes', 'Rectangle');
  const editor = slideEditor(page, 1);
  await editor.click({position:{x:5,y:5}});
  await expect(editor).toHaveAttribute('data-slide-selected','');
  await expect(page.getByRole('button',{name:'Select slide 1',exact:true})).toHaveAttribute('aria-pressed','true');
  await page.locator('[data-posta-vector]').first().click();
  await expect(page.locator('[data-posta-vector]').first()).toHaveAttribute('data-selected','');
  await expect(editor).not.toHaveAttribute('data-slide-selected','');
  await editor.click({position:{x:5,y:5}});
  await page.keyboard.press('Delete');
  // Slide 1 holds the rectangle, so Delete asks first.
  await page.getByRole('alertdialog').getByRole('button', {name: 'Confirm Delete'}).click();
  await expect(page.locator('[data-posta-slide]')).toHaveCount(1);
});

test('background edits live in Slides and section titles have no help buttons', async ({page}) => {
  await openPosta(page);
  await setSlideCount(page, 2);
  await page.getByRole('button',{name:'Select slide 2',exact:true}).click();
  await expect(selectionPanel(page).getByRole('textbox',{name:/background hex/})).toHaveCount(0);
  await commitField(page, slidesPanel(page), 'Slide 2 background hex', '#AA2211');
  await page.getByRole('button',{name:'Select slide 1',exact:true}).click();
  await expect(slidesPanel(page).getByRole('textbox',{name:'Slide 1 background hex'})).toHaveValue('#000000');
  await expect(page.locator('[data-slot="control-section-header"]').getByRole('button',{name:/help/i})).toHaveCount(0);
  await page.getByRole('combobox',{name:'Export format'}).click();
  await page.getByRole('option',{name:'Video',exact:true}).click();
  await expect(page.locator('[data-toolcraft-control-target="export.video.resolution"]')).toContainText('Match slide');
  const items = await openExportMenu(page);
  await expect(items).toContainText(['PNG','MP4','GIF','All slides']);
});

test('uploaded media is a compact popover beside Insert and Escape dismisses it', async ({page}, testInfo) => {
  await openPosta(page);
  await page.locator('input[data-posta-media-input]').setInputFiles(fixtures.photo);
  const popup = page.getByRole('dialog',{name:'Uploaded media'});
  await expect(popup).toBeVisible();
  const insert = (await page.getByRole('group',{name:'Insert',exact:true}).boundingBox())!;
  const box = (await popup.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(16);
  expect(box.x + box.width).toBeLessThanOrEqual(insert.x);
  expect(box.height).toBeLessThanOrEqual(480);
  expect(Math.abs(box.y - insert.y)).toBeLessThan(2);
  await page.screenshot({path: `/tmp/posta-media-popup-${testInfo.project.name}.png`});
  await page.keyboard.press('Escape');
  await expect(popup).toHaveCount(0);
});

test('deleting a slide with content asks first; an empty slide goes at once', async ({page}) => {
  await openPosta(page);
  await setGuides(page, false);
  await setSlideCount(page, 3);
  await selectSlide(page, 2);
  await insertVector(page, 'Shapes', 'Rectangle');
  const dialog = page.getByRole('alertdialog');
  // Slide 2 has a shape: its ⋯ menu Delete asks, and Cancel keeps it.
  await revealSlide(page, 2);
  await page.getByRole('button', {exact: true, name: 'Slide 2 options'}).click();
  await page.getByRole('menuitem', {name: 'Delete slide'}).click();
  await expect(dialog).toContainText('Delete slide 2?');
  await dialog.getByRole('button', {name: 'Cancel'}).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('[data-posta-slide]')).toHaveCount(3);
  // The Delete key on the selected slide asks too; Escape keeps it.
  await page.getByRole('button', {exact: true, name: 'Select slide 2'}).click();
  await page.keyboard.press('Delete');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('[data-posta-slide]')).toHaveCount(3);
  // Confirming deletes it.
  await page.getByRole('button', {exact: true, name: 'Select slide 2'}).click();
  await page.keyboard.press('Delete');
  await dialog.getByRole('button', {name: 'Confirm Delete'}).click();
  await expect(page.locator('[data-posta-slide]')).toHaveCount(2);
  // An empty slide is deleted without asking.
  await page.getByRole('button', {exact: true, name: 'Slide 2 options'}).click();
  await page.getByRole('menuitem', {name: 'Delete slide'}).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('[data-posta-slide]')).toHaveCount(1);
});

test('with nothing selected on the slide, Selection shows its controls disabled', async ({page}) => {
  await openPosta(page);
  const selection = selectionPanel(page);
  await expect(selection.getByRole('textbox', {exact: true, name: 'X'})).toBeDisabled();
  await expect(selection.getByRole('button', {name: 'Align left edges'})).toBeDisabled();
  await expect(selection.getByRole('textbox', {exact: true, name: 'Color Picker hex'})).toBeDisabled();
  await expect(selection.locator('[data-posta-typography="placeholder"]')).toBeVisible();
  await insertVector(page, 'Shapes', 'Rectangle');
  await expect(selection.getByRole('textbox', {exact: true, name: 'X'})).toBeEnabled();
  await expect(selection.getByRole('textbox', {exact: true, name: 'Color Picker hex'})).toBeEnabled();
  // A shape has no text controls.
  await expect(selection.locator('[data-posta-typography]')).toHaveCount(0);
});
