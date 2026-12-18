import path from 'node:path';
import { prisma } from '@documenso/prisma';
import { expect, type Page, test } from '@playwright/test';
import {
  createImageFile,
  getContentCountForPage,
  getContentGroupsForPage,
  getPageCanvas,
  getPageSize,
  placeContentOnPdf,
  selectEditorTab,
  uploadImage,
  waitForUploadToLand,
} from '../fixtures/contents';
import {
  clickAddMyselfButton,
  clickEnvelopeEditorStep,
  getEnvelopeItemReplaceButtons,
  openDocumentEnvelopeEditor,
} from '../fixtures/envelope-editor';
import { getKonvaTransformerNodeCountForPage } from '../fixtures/konva';

const setup = async (page: Page, multiPage = false) => {
  const { envelopeId } = await openDocumentEnvelopeEditor(page);
  if (!envelopeId) {
    throw new Error('Missing document');
  }
  if (multiPage) {
    const replace = getEnvelopeItemReplaceButtons(page).first();
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), replace.click()]);
    await chooser.setFiles(path.join(__dirname, '../../../../assets/field-font-alignment.pdf'));
    await expect(replace).toBeDisabled();
    await expect(replace).toBeEnabled();
  }
  await clickAddMyselfButton(page);
  await clickEnvelopeEditorStep(page, 'addFields');
  await selectEditorTab(page, 'Contents');
  await placeContentOnPdf(page, 'Rectangle', { x: 150, y: 150 });
  const canvas = getPageCanvas(page);
  const groups = (n = 1) => getContentGroupsForPage(page, n);
  const count = (n = 1) => getContentCountForPage(page, n);
  const stored = async () =>
    (await prisma.envelopeContent.findMany({ where: { envelopeId } })).map((c) => c.contentMeta);
  const box = await canvas.boundingBox();
  if (!box) {
    throw new Error('Missing page');
  }
  const drag = async () => {
    await canvas.click({ position: { x: 150, y: 150 } });
    await expect.poll(() => getKonvaTransformerNodeCountForPage(page, 1)).toBe(1);
    await page.mouse.move(box.x + 150, box.y + 150);
    await page.mouse.down();
    await page.mouse.move(box.x + 165, box.y + 155, { steps: 3 });
  };
  return { canvas, groups, count, stored, box, drag, envelopeId };
};

test('Contents locks copy drags, repeats offsets, and undoes a selection as one edit', async ({ page }) => {
  await page.setViewportSize({ width: 1480, height: 1080 });
  const { groups, count, canvas, box, drag } = await setup(page);
  const { scale } = await getPageSize(page);
  const [original] = await groups();
  await drag();
  await page.keyboard.down('Alt');
  await page.keyboard.down('Shift');
  await page.mouse.move(box.x + 295, box.y + 188, { steps: 8 });
  await page.mouse.up();
  await page.keyboard.up('Shift');
  await page.keyboard.up('Alt');
  await expect.poll(count).toBe(2);
  const [first, second] = (await groups()).sort((a, b) => a.rect.x - b.rect.x);
  expect(first.rect.x).toBeCloseTo(original.rect.x, 1);
  expect(second.rect.y).toBeCloseTo(first.rect.y, 1);
  expect((second.rect.x - first.rect.x) * scale).toBeCloseTo(145, 0);
  await page.keyboard.press('ControlOrMeta+d');
  await expect.poll(count).toBe(3);
  const third = (await groups()).sort((a, b) => b.rect.x - a.rect.x)[0];
  expect(third.rect.x - second.rect.x).toBeCloseTo(second.rect.x - first.rect.x, 1);
  await canvas.click({ position: { x: 150, y: 150 }, modifiers: ['Shift'] });
  await expect.poll(() => getKonvaTransformerNodeCountForPage(page, 1)).toBe(2);
  await page.keyboard.press('Shift+ArrowDown');
  await expect.poll(async () => (await groups()).filter((g) => g.rect.y > first.rect.y + 5).length).toBe(2);
  await canvas.click({ button: 'right', position: { x: 150, y: 160 } });
  const menu = page.getByRole('menu');
  await expect(menu.getByText('Field rules')).toHaveCount(0);
  await menu.getByText('Align and distribute').hover();
  await page.getByText('Align left', { exact: true }).click();
  await expect
    .poll(async () => (await groups()).filter((g) => Math.abs(g.rect.x - original.rect.x) < 1).length)
    .toBe(2);
  await page.keyboard.press('Delete');
  await expect.poll(count).toBe(1);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(count).toBe(3);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect.poll(count).toBe(1);
});

test('Contents moves across pages, pastes at the click and persists through reload', async ({ page }) => {
  const { drag, groups, stored } = await setup(page, true);
  const sheet = page.getByRole('application', { name: 'Contents, page 2' });
  await drag();
  await sheet.scrollIntoViewIfNeeded();
  const box = await sheet.boundingBox();
  if (!box) {
    throw new Error('Missing second page');
  }
  await page.mouse.move(box.x + 190, box.y + 370, { steps: 5 });
  await page.mouse.up();
  await expect.poll(() => getKonvaTransformerNodeCountForPage(page, 2)).toBe(1);
  await expect.poll(stored).toEqual([expect.objectContaining({ page: 2 })]);
  await page.keyboard.press('ControlOrMeta+c');
  await sheet.click({ position: { x: 350, y: 380 } });
  await page.keyboard.press('ControlOrMeta+v');
  await expect.poll(() => groups(2)).toHaveLength(2);
  const { scale } = await getPageSize(page, 2);
  const pasted = (await groups(2)).sort((a, b) => b.rect.x - a.rect.x)[0];
  expect(pasted.rect.x * scale).toBeCloseTo(350, 0);
  expect(pasted.rect.y * scale).toBeCloseTo(380, 0);
  await page.keyboard.press('ControlOrMeta+x');
  await expect.poll(() => groups(2)).toHaveLength(1);
  await sheet.click({ position: { x: 340, y: 455 }, button: 'right' });
  await page.getByRole('menuitem', { name: 'Paste here' }).click();
  await expect.poll(stored).toHaveLength(2);
  await page.reload();
  await selectEditorTab(page, 'Contents');
  await sheet.scrollIntoViewIfNeeded();
  await expect.poll(() => groups(2)).toHaveLength(2);
});

test('Contents translates both line endpoints and keeps shortcuts out of the sidebar', async ({ page }) => {
  const { canvas, groups, count } = await setup(page);
  await placeContentOnPdf(page, 'Line', { x: 240, y: 340 });
  await expect.poll(count).toBe(2);
  const line = async () => (await groups()).find((g) => g.contentType === 'line')?.rect;
  const before = await line();
  if (!before) {
    throw new Error('Missing line');
  }
  await canvas.click({ position: { x: 240, y: 340 } });
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await line())?.x).toBeCloseTo(before.x + 1, 1);
  expect((await line())?.width).toBeCloseTo(before.width, 1);
  await page.getByRole('textbox', { name: 'Envelope Title' }).press('Backspace');
  await expect.poll(count).toBe(2);
  await canvas.click({ position: { x: 240, y: 340 }, button: 'right' });
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await expect.poll(count).toBe(1);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(count).toBe(2);
});

test('An image can be cut and pasted after autosave removes its last reference', async ({ page }) => {
  const { canvas, envelopeId } = await setup(page);
  await placeContentOnPdf(page, 'Image', { x: 270, y: 350 });
  await uploadImage(page, await createImageFile('logo.png', 240, 100));
  await waitForUploadToLand(page);
  const images = () => prisma.envelopeContent.count({ where: { envelopeId, dataContentId: { not: null } } });
  await expect.poll(images, { timeout: 10000 }).toBe(1);
  await page.reload();
  await selectEditorTab(page, 'Contents');
  await expect.poll(() => getContentCountForPage(page)).toBe(2);
  await canvas.click({ position: { x: 40, y: 90 } });
  const { scale } = await getPageSize(page);
  const image = (await getContentGroupsForPage(page)).find((g) => g.contentType === 'image');
  if (!image) {
    throw new Error('Missing image');
  }
  await canvas.click({
    position: { x: (image.rect.x + image.rect.width / 2) * scale, y: (image.rect.y + image.rect.height / 2) * scale },
  });
  await page.keyboard.press('ControlOrMeta+x');
  await expect.poll(images, { timeout: 10000 }).toBe(0);
  await canvas.click({ position: { x: 200, y: 380 } });
  await page.keyboard.press('ControlOrMeta+v');
  await expect.poll(images, { timeout: 12000 }).toBe(1);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(images, { timeout: 10000 }).toBe(0);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect.poll(images, { timeout: 12000 }).toBe(1);
});

test('Draw a line, toggle 15 degree snapping live and adjust either endpoint', async ({ page }) => {
  const { box, groups, stored, count } = await setup(page);
  const { scale } = await getPageSize(page);
  const move = (x: number, y: number) => page.mouse.move(box.x + x, box.y + y, { steps: 6 });
  const line = async () => {
    const item = (await groups()).find((group) => group.contentType === 'line');
    if (!item) {
      throw new Error('Missing line');
    }
    const { x, y, width, height } = item.rect;
    return {
      x: x * scale,
      y: y * scale,
      right: (x + width) * scale,
      bottom: (y + height) * scale,
      angle: (Math.atan2(height, width) * 180) / Math.PI,
    };
  };
  await page.getByRole('button', { name: 'Line', exact: true }).click();
  await move(350, 280);
  await page.mouse.down();
  await move(190, 206);
  const preview = page.getByTestId('content-drawing-preview').locator('line');
  await expect(preview).toBeVisible();
  const beforeSnap = await preview.getAttribute('x2');
  await page.keyboard.down('Shift');
  await expect.poll(() => preview.getAttribute('x2')).not.toBe(beforeSnap);
  await page.mouse.up();
  await page.keyboard.up('Shift');
  await expect.poll(count).toBe(2);
  const first = await line();
  expect(first.angle).toBeCloseTo(30, 1);
  expect(first.right).toBeCloseTo(350, 0);
  expect(first.bottom).toBeCloseTo(280, 0);
  await move(first.x, first.y);
  await page.mouse.down();
  await move(182, 244);
  await page.keyboard.down('Shift');
  await expect.poll(async () => (await line()).angle).toBeCloseTo(15, 1);
  await page.keyboard.up('Shift');
  await expect.poll(async () => (await line()).angle).toBeCloseTo((Math.atan2(36, 168) * 180) / Math.PI, 0);
  await page.keyboard.down('Shift');
  await page.mouse.up();
  await page.keyboard.up('Shift');
  const second = await line();
  expect(second.angle).toBeCloseTo(15, 1);
  expect(second.right).toBeCloseTo(350, 0);
  expect(second.bottom).toBeCloseTo(280, 0);
  await move(second.right, second.bottom);
  await page.mouse.down();
  await page.keyboard.down('Shift');
  await move(420, second.y + 9);
  await page.mouse.up();
  await page.keyboard.up('Shift');
  await expect.poll(async () => (await line()).angle).toBeCloseTo(0, 1);
  await expect
    .poll(async () => (await stored()).some((meta) => meta.type === 'line' && meta.y1 === meta.y2))
    .toBe(true);
  await page.reload();
  await selectEditorTab(page, 'Contents');
  await expect.poll(count).toBe(2);
  expect((await line()).angle).toBeCloseTo(0, 1);
});

test('Contents draws boxes in either direction, constrains rectangles and cancels without creating an item', async ({
  page,
}) => {
  const { box, groups, count } = await setup(page);
  const { scale } = await getPageSize(page);
  const draw = async (name: string, x: number, y: number, dx: number, dy: number) => {
    await page.getByRole('button', { name, exact: true }).click();
    await page.mouse.move(box.x + x, box.y + y);
    await page.mouse.down();
    await page.mouse.move(box.x + x + dx, box.y + y + dy, { steps: 6 });
  };
  await draw('Rectangle', 390, 358, -121, -80);
  await page.keyboard.down('Shift');
  await page.mouse.up();
  await page.keyboard.up('Shift');
  await expect.poll(count).toBe(2);
  const square = (await groups()).find((item) => item.rect.width * scale > 105);
  expect(square?.rect.height).toBeCloseTo(121 / scale, 0);
  expect(square?.rect.x).toBeCloseTo(269 / scale, 0);
  await expect(page.getByRole('application', { name: 'Contents, page 1', exact: true })).toBeFocused();
  await page.keyboard.press('Delete');
  await expect.poll(count).toBe(1);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(count).toBe(2);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(count).toBe(1);
  await draw('Highlight', 110, 110, 160, 52);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect.poll(count).toBe(1);
  for (const [index, name] of ['Highlight', 'Text', 'Image'].entries()) {
    await draw(name, 120, 210 + index * 85, 170, 46);
    await page.mouse.up();
    await expect.poll(count).toBe(index + 2);
    const placed = (await groups()).find((g) => g.contentType === name.toLowerCase());
    expect(placed?.rect.width).toBeCloseTo(170 / scale, 0);
    expect(placed?.rect.height).toBeCloseTo(46 / scale, 0);
  }
});

test('Drawing first or dragging a tool from the sidebar leaves shortcuts on the page', async ({ page }) => {
  const { box, count } = await setup(page);
  const move = (x: number, y: number) => page.mouse.move(box.x + x, box.y + y, { steps: 5 });
  const remove = async () => {
    await expect.poll(count).toBe(2);
    await expect(page.getByRole('application', { name: 'Contents, page 1', exact: true })).toBeFocused();
    await page.keyboard.press('Backspace');
    await expect.poll(count).toBe(1);
  };
  await page.getByRole('button', { name: 'Rectangle', exact: true }).hover();
  await page.mouse.down();
  await move(320, 310);
  await page.mouse.up();
  await remove();
  await move(164, 224);
  await page.mouse.down();
  await move(370, 299);
  await page.mouse.up();
  await page.getByTestId('envelope-canvas-action-bar').getByRole('button', { name: 'Rectangle' }).click();
  await remove();
});

test('Contents tool keys match their buttons, draw on the canvas and leave typing alone', async ({ page }) => {
  const { canvas, count, groups, box } = await setup(page);
  const tools = [
    ['Rectangle', 'R'],
    ['Line', 'L'],
    ['Highlight', 'H'],
    ['Image', 'I'],
    ['Text', 'T'],
  ];
  for (const [name, key] of tools) {
    const button = page.getByRole('button', { name, exact: true });
    await expect(button.locator('kbd')).toHaveText(key);
    await expect
      .poll(() => button.locator('span').evaluate((label) => label.scrollWidth <= label.clientWidth))
      .toBe(true);
    await expect(button).toHaveAttribute('aria-keyshortcuts', key);
    await page.keyboard.press(key.toLowerCase());
    await expect(button).toHaveAttribute('aria-pressed', 'true');
  }
  await canvas.click({ position: { x: 225, y: 310 } });
  await expect.poll(count).toBe(2);
  const text = page.getByTestId('content-form-text');
  await text.pressSequentially('right line');
  await expect(text).toHaveValue('right line');
  await expect(page.getByRole('button', { pressed: true }).and(page.locator('[aria-keyshortcuts]'))).toHaveCount(0);
  await canvas.click({ position: { x: 62, y: 110 } });
  await page.keyboard.press('r');
  await page.mouse.move(box.x + 215, box.y + 215);
  await page.mouse.down();
  await page.mouse.move(box.x + 410, box.y + 280, { steps: 5 });
  await page.keyboard.press('h');
  await page.mouse.up();
  await expect.poll(async () => (await groups()).filter((g) => g.contentType === 'shape')).toHaveLength(2);
  const { scale } = await getPageSize(page);
  const drawn = (await groups()).find((item) => item.contentType === 'shape' && item.rect.x * scale > 200);
  expect(drawn?.rect.width).toBeCloseTo(195 / scale, 0);
  expect(drawn?.rect.height).toBeCloseTo(65 / scale, 0);
  await page.keyboard.press('Delete');
  await expect.poll(count).toBe(2);
  await page.keyboard.press('l');
  await page.mouse.move(box.x + 195, box.y + 410);
  await page.mouse.down();
  await page.mouse.move(box.x + 365, box.y + 410, { steps: 4 });
  await page.mouse.up();
  await expect
    .poll(async () => (await groups()).find((item) => item.contentType === 'line')?.rect.width)
    .toBeCloseTo(170 / scale, 0);
  await page.keyboard.press('Delete');
  await expect.poll(count).toBe(2);
  await page.keyboard.press('l');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Line', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await selectEditorTab(page, 'Fields');
  await canvas.click({ position: { x: 60, y: 210 } });
  await page.keyboard.press('h');
  await canvas.click({ position: { x: 275, y: 320 } });
  await selectEditorTab(page, 'Contents');
  await expect.poll(count).toBe(2);
  await page.keyboard.press('i');
  await expect(page.getByRole('button', { name: 'Image', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
});
