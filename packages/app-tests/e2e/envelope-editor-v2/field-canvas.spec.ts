import path from 'node:path';
import { prisma } from '@documenso/prisma';
import { expect, type Page, test } from '@playwright/test';
import {
  clickAddMyselfButton,
  clickEnvelopeEditorStep,
  createFieldSettingsGroup,
  getEnvelopeItemReplaceButtons,
  getFieldsCanvas,
  openDocumentEnvelopeEditor,
  placeFieldOnCanvas,
} from '../fixtures/envelope-editor';
import { getKonvaElementCountForPage, getKonvaTransformerNodeCountForPage } from '../fixtures/konva';

const setup = async (page: Page) => {
  const { envelopeId } = await openDocumentEnvelopeEditor(page);
  await clickAddMyselfButton(page);
  await clickEnvelopeEditorStep(page, 'addFields');
  const canvas = getFieldsCanvas(page);
  await placeFieldOnCanvas(page, 'Text', { x: 160, y: 140 });
  const count = () => getKonvaElementCountForPage(page, 1, '.field-group');
  await expect.poll(count).toBe(1);
  if (!envelopeId) {
    throw new Error('Missing test envelope');
  }
  const saved = () =>
    prisma.field.findMany({
      where: {
        envelopeId,
      },
      orderBy: {
        id: 'asc',
      },
    });
  return { canvas, count, saved };
};

test('Field rules follow a multi-selection and keep individual requirements when sharing visibility', async ({
  page,
}) => {
  const { canvas, saved } = await setup(page);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const combo = (name: string) => page.getByRole('combobox', { name, exact: true });
  const choose = async (name: string, option: string) => {
    await combo(name).click();
    await page.getByRole('option', { name: option, exact: true }).click();
  };
  const middle = { x: 160, y: 250 };
  const bottom = { x: 160, y: 360 };
  await placeFieldOnCanvas(page, 'Text', middle);
  await page.getByTestId('field-form-required').check();
  await expect.poll(async () => (await saved())[1]?.fieldMeta?.required).toBe(true);
  await placeFieldOnCanvas(page, 'Text', bottom);
  await page.getByTestId('field-form-required').uncheck();
  await canvas.click({ position: middle, modifiers: ['Shift'] });
  await button('Field rules').click();
  const heading = page.getByRole('heading', { name: '2 fields selected' });
  await expect(heading).toBeVisible();
  await expect(page.getByText('Mixed requirements')).toBeVisible();
  await button('Edit Visibility').click();
  await expect(combo('Visibility')).toHaveText('Keep as is');
  await expect(button('Apply to 2 fields')).toBeDisabled();
  await choose('Visibility', 'Show when');
  const section = combo('Shared section');
  await section.click();
  const search = page.getByPlaceholder('Find or create a section');
  await search.fill('Owners');
  await page.getByRole('option', { name: 'Create “Owners”' }).click();
  await expect(section).toHaveText('Owners');
  await button('Pick on canvas').click();
  await canvas.click({ position: { x: 160, y: 140 } });
  await choose('Comparison', 'has a value');
  await button('Apply to 2 fields').click();
  await expect(heading).toBeVisible();
  await expect(page.getByText('Owners', { exact: true })).toBeVisible();
  await expect
    .poll(async () =>
      (await saved())
        .slice(1)
        .map((f) => [
          f.fieldMeta?.conditions?.section,
          f.fieldMeta?.conditions?.show?.groups[0].tests[0].op,
          Boolean(f.fieldMeta?.required),
        ]),
    )
    .toEqual([
      ['Owners', 'filled', true],
      ['Owners', 'filled', false],
    ]);
  await button('Edit Requirement').click();
  await expect(combo('Requirement')).toHaveText('Keep as is');
  await button('Cancel').click();
  await canvas.click({ position: bottom });
  await expect(heading).toHaveCount(0);
  await button('Edit Visibility').click();
  await expect(button('Apply to 2 fields')).toBeVisible();
  await section.click();
  await page.getByRole('option', { name: 'No shared section' }).click();
  await expect(button('Apply rules')).toBeVisible();
  await section.click();
  await search.fill('own');
  await page.getByRole('option', { name: 'Owners', exact: true }).click();
  await expect(button('Apply to 2 fields')).toBeVisible();
  await choose('Visibility', 'Always visible');
  await expect(button('Apply rules')).toBeVisible();
  await button('Apply rules').click();
  await canvas.click({ position: middle, modifiers: ['Shift'] });
  await expect(heading).toBeVisible();
  await expect(page.getByText('Mixed visibility rules')).toBeVisible();
  await button('Edit Visibility').click();
  await choose('Visibility', 'Show when');
  await expect(section).toHaveText('No shared section');
  await button('Cancel').click();
  await button('All rules').click();
  await expect(heading).toHaveCount(0);
  await expect.poll(() => getKonvaTransformerNodeCountForPage(page, 1)).toBe(0);
});

test('Rule-aware settings explain each restriction and link to its editor', async ({ page }) => {
  const { canvas, saved } = await setup(page);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const combo = (name: string) => page.getByRole('combobox', { name, exact: true });
  const choose = async (name: string, option: string) => {
    await combo(name).click();
    await page.getByRole('option', { name: option, exact: true }).click();
  };
  const required = page.getByTestId('field-form-required');
  const readOnly = page.getByTestId('field-form-readOnly');
  await expect(required).toBeEnabled();
  await expect(readOnly).toBeEnabled();
  await placeFieldOnCanvas(page, 'Text', { x: 175, y: 280 });
  await button('Field rules').click();
  await button('Edit Visibility').click();
  await choose('Visibility', 'Show when');
  await button('Pick on canvas').click();
  await canvas.click({ position: { x: 160, y: 140 } });
  await choose('Comparison', 'has a value');
  await button('Apply rules').click();
  await button('Close field rules').click();
  await expect(required).toHaveAccessibleName('Required when visible');
  await expect(required).toBeEnabled();
  await expect(readOnly).toBeDisabled();
  await expect(readOnly).toHaveAccessibleDescription(/visibility rule/i);
  await required.check();
  await expect.poll(async () => (await saved())[1]?.fieldMeta?.required).toBe(true);
  await button('Change when this field appears').click();
  await expect(combo('Visibility')).toHaveText('Show when');
  await button('Cancel').click();
  await button('Field rules').click();
  await button('Edit Requirement').click();
  await choose('Requirement', 'Require when');
  await button('Pick on canvas').click();
  await canvas.click({ position: { x: 160, y: 140 } });
  await choose('Comparison', 'has a value');
  await button('Apply rules').click();
  await button('Close field rules').click();
  await expect(required).toHaveCount(0);
  await expect(page.getByText('Conditionally required', { exact: true })).toBeVisible();
  await expect(button('Change when signers must answer')).toBeVisible();
  await expect(readOnly).toBeDisabled();
  await expect(readOnly).toHaveAccessibleDescription(/visibility rule.*requirement rule/i);
  await button('visibility rule').click();
  await choose('Visibility', 'Always visible');
  await button('Apply rules').click();
  await expect(required).toHaveCount(0);
  await expect(readOnly).toBeDisabled();
  await expect(readOnly).toHaveAccessibleDescription(/requirement rule/i);
  await expect(button('visibility rule')).toHaveCount(0);
  await button('requirement rule').click();
  await expect(combo('Requirement')).toHaveText('Require when');
  await choose('Requirement', 'Required when visible');
  await button('Apply rules').click();
  await expect(required).toBeChecked();
  await expect(readOnly).toBeEnabled();
  await expect(required).toHaveAccessibleName('Required Field');
  await expect.poll(async () => (await saved())[1]?.fieldMeta?.required).toBe(true);
});

test('Field rules distinguish the selected field from fields it controls after reload', async ({ page }) => {
  const { canvas, saved } = await setup(page);
  const choose = async (name: string, option: string) => {
    await page.getByRole('combobox', { name, exact: true }).click();
    await page.getByRole('option', { name: option, exact: true }).click();
  };
  const addRule = async (name: string, y: number, sourceY: number) => {
    await placeFieldOnCanvas(page, 'Text', { x: 160, y });
    await page.getByRole('button', { name: 'Field rules', exact: true }).click();
    await page.getByRole('button', { name: 'Edit Visibility' }).click();
    await expect(page.getByRole('combobox', { name: 'Requirement' })).toHaveCount(0);
    await page.getByLabel('Field name for rules').fill(name);
    await choose('Visibility', 'Show when');
    await page.getByRole('button', { name: 'Pick on canvas' }).click();
    await canvas.click({ position: { x: 160, y: sourceY } });
    await choose('Comparison', 'has a value');
    await page.getByRole('button', { name: 'Apply rules' }).click();
    await page.getByRole('button', { name: 'Close field rules' }).click();
  };
  await addRule('Owner', 250, 140);
  await addRule('Address', 360, 250);
  await expect.poll(async () => (await saved()).filter((f) => f.fieldMeta?.conditions?.show)).toHaveLength(2);
  await page.reload();
  await canvas.click({ position: { x: 160, y: 140 } });
  await expect(page.getByRole('img', { name: 'Rules configured' })).toBeVisible();
  await page.getByRole('button', { name: 'Field rules', exact: true }).click();
  const owner = page.getByRole('button', { name: /Owner p\. 1/ });
  const address = page.getByRole('button', { name: /Address p\. 1/ });
  await expect(address).toHaveCount(0);
  await owner.click();
  await expect(address).toBeVisible();
  await address.click();
  await expect(page.getByRole('heading', { name: 'p. 1 · Address' })).toBeVisible();
  await page.getByRole('button', { name: 'Owner', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'p. 1 · Owner' })).toBeVisible();
  await canvas.click({ position: { x: 160, y: 360 } });
  await expect(page.getByText('Controls other fields (0)')).toBeVisible();
  await page.getByRole('button', { name: 'Edit Requirement' }).click();
  await expect(page.getByLabel('Field name for rules')).toHaveValue('Address');
  await expect(page.getByRole('combobox', { name: 'Visibility' })).toHaveCount(0);
  await choose('Requirement', 'Required when visible');
  await page.getByRole('button', { name: 'Apply rules' }).click();
  const requirement = page.locator('section').filter({ has: page.getByRole('button', { name: 'Edit Requirement' }) });
  await expect(requirement.getByText('Required when visible', { exact: true })).toBeVisible();
  await expect
    .poll(async () => (await saved()).find((f) => f.fieldMeta?.conditions?.name === 'Address')?.fieldMeta?.required)
    .toBe(true);
  await page.getByRole('button', { name: 'Control another field' }).click();
  await choose('Action', 'Require when');
  await canvas.click({ position: { x: 160, y: 140 } });
  await expect(page.getByRole('combobox', { name: 'Source field' })).toHaveText(/Address/);
  await choose('Comparison', 'has a value');
  await page.getByRole('button', { name: 'Apply rules' }).click();
  await expect(page.getByText('Controls other fields (1)')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Owner', exact: true })).toBeVisible();
  await expect.poll(async () => (await saved()).filter((f) => f.fieldMeta?.conditions?.require)).toHaveLength(1);
  await page.getByRole('button', { name: 'All rules' }).click();
  await expect(address).toBeVisible();
  await page.getByRole('button', { name: 'Owner', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'p. 1 · Owner' })).toBeVisible();
});

test('Alt and Shift copy a linked field in a straight line and repeat its spacing after save', async ({ page }) => {
  const { canvas, count, saved } = await setup(page);
  const groupId = await createFieldSettingsGroup(page);
  const box = await canvas.boundingBox();
  if (!box) {
    throw new Error('Missing canvas');
  }
  await page.mouse.move(box.x + 160, box.y + 140);
  await page.keyboard.down('Alt');
  await page.mouse.down();
  await page.mouse.move(box.x + 182, box.y + 240, { steps: 6 });
  await page.keyboard.down('Shift');
  await page.mouse.up();
  await page.keyboard.up('Shift');
  await page.keyboard.up('Alt');
  await expect.poll(count).toBe(2);
  await expect.poll(() => getKonvaTransformerNodeCountForPage(page, 1)).toBe(1);
  await page.keyboard.press('ControlOrMeta+d');
  await expect.poll(count).toBe(3);
  await expect.poll(saved).toHaveLength(3);
  const fields = await saved();
  const original = fields[0];
  for (const [i, field] of fields.entries()) {
    expect(field.groupId).toBe(groupId);
    expect(field.recipientId).toBe(original.recipientId);
    expect(field.positionX.toNumber()).toBeCloseTo(original.positionX.toNumber(), 3);
    expect(((field.positionY.toNumber() - original.positionY.toNumber()) * box.height) / 100).toBeCloseTo(i * 100, 0);
  }
  await page.reload();
  await expect.poll(count).toBe(3);
});

test('cut moves a linked field to the last click and supports undo', async ({ page }) => {
  const { canvas, count, saved } = await setup(page);
  const groupId = await createFieldSettingsGroup(page);
  await canvas.click({ position: { x: 160, y: 140 } });
  await page.keyboard.press('ControlOrMeta+x');
  await expect.poll(count).toBe(0);
  await expect.poll(saved).toHaveLength(0);
  await canvas.click({ position: { x: 315, y: 252 } });
  await page.keyboard.press('ControlOrMeta+v');
  await expect.poll(saved).toHaveLength(1);
  const [pasted] = await saved();
  const box = await canvas.boundingBox();
  if (!box) {
    throw new Error('Missing canvas');
  }
  expect(pasted.groupId).toEqual(groupId);
  expect((pasted.positionX.toNumber() * box.width) / 100).toBeCloseTo(315, 0);
  expect((pasted.positionY.toNumber() * box.height) / 100).toBeCloseTo(252, 0);
  await canvas.click({ button: 'right', position: { x: 360, y: 267 } });
  await page.getByRole('menuitem', { name: /^Cut/ }).click();
  await expect.poll(count).toBe(0);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(count).toBe(1);
  await expect.poll(async () => (await saved())[0]?.groupId).toBe(groupId);
});

test('right click deletion survives autosave and can be undone and redone', async ({ page }) => {
  const { canvas, count, saved } = await setup(page);
  await expect.poll(saved).toHaveLength(1);
  await canvas.click({ button: 'right', position: { x: 160, y: 140 } });
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await expect.poll(count).toBe(0);
  await expect.poll(saved).toHaveLength(0);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(count).toBe(1);
  await expect.poll(saved).toHaveLength(1);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect.poll(saved).toHaveLength(0);
});

test('cancel a drag, nudge, paste and shift-select fields without stealing input keys', async ({ page }) => {
  const { canvas, count, saved } = await setup(page);
  const box = await canvas.boundingBox();
  if (!box) {
    throw new Error('Missing canvas');
  }
  await page.mouse.move(box.x + 160, box.y + 140);
  await page.mouse.down();
  await page.mouse.move(box.x + 290, box.y + 250, { steps: 5 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await canvas.click({ position: { x: 160, y: 140 } });
  await expect.poll(saved).toHaveLength(1);
  const [before] = await saved();
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await saved())[0].positionX.toNumber()).toBeGreaterThan(before.positionX.toNumber());
  const [afterSmall] = await saved();
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('ControlOrMeta+c');
  await page.keyboard.press('ControlOrMeta+v');
  await expect.poll(count).toBe(2);
  await expect.poll(saved).toHaveLength(2);
  const [original] = await saved();
  expect(original.positionY.toNumber()).toBeCloseTo(before.positionY.toNumber(), 3);
  expect(original.positionX.toNumber() - afterSmall.positionX.toNumber()).toBeCloseTo(
    10 * (afterSmall.positionX.toNumber() - before.positionX.toNumber()),
    3,
  );
  await canvas.click({ position: { x: 171, y: 134 }, modifiers: ['Shift'] });
  await expect.poll(() => getKonvaTransformerNodeCountForPage(page, 1)).toBe(2);
  await page.getByRole('textbox', { name: 'Envelope Title' }).press('Backspace');
  await expect.poll(count).toBe(2);
});

test('horizontal lock, grouping and alignment apply to the whole selection', async ({ page }) => {
  const { canvas, count, saved } = await setup(page);
  const box = await canvas.boundingBox();
  if (!box) {
    throw new Error('Missing canvas');
  }
  await page.mouse.move(box.x + 160, box.y + 140);
  await page.mouse.down();
  await page.keyboard.down('Shift');
  await page.mouse.move(box.x + 335, box.y + 165, { steps: 5 });
  await page.mouse.up();
  await page.keyboard.up('Shift');
  await expect.poll(async () => (await saved())[0]?.positionX.toNumber()).toBeCloseTo((100 * 290) / box.width, 1);
  const [moved] = await saved();
  expect(((moved.positionY.toNumber() + moved.height.toNumber() / 2) * box.height) / 100).toBeCloseTo(140, 0);
  expect(((moved.positionX.toNumber() + moved.width.toNumber() / 2) * box.width) / 100).toBeCloseTo(335, 0);
  await placeFieldOnCanvas(page, 'Text', { x: 180, y: 280 });
  await canvas.click({ position: { x: 335, y: 140 }, modifiers: ['Shift'] });
  await expect.poll(() => getKonvaTransformerNodeCountForPage(page, 1)).toBe(2);
  const context = () => canvas.click({ position: { x: 335, y: 140 }, button: 'right' });
  await context();
  await page.getByRole('menuitem', { name: 'Group fields' }).click();
  await expect
    .poll(async () => (await saved()).map((f) => f.groupId))
    .toEqual([expect.stringMatching(/^grp_/), expect.stringMatching(/^grp_/)]);
  await context();
  await page.getByRole('menuitem', { name: 'Align and distribute' }).hover();
  await page.getByRole('menuitem', { name: 'Align left' }).click();
  await expect
    .poll(async () => (await saved()).map((f) => f.positionX.toNumber()))
    .toEqual([expect.closeTo((100 * 135) / box.width, 1), expect.closeTo((100 * 135) / box.width, 1)]);
  const [a, b] = await saved();
  expect(a.groupId).toBe(b.groupId);
  await page.keyboard.press('Delete');
  await expect.poll(count).toBe(0);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(count).toBe(2);
});

const openMultiPageDocument = async (page: Page) => {
  const { envelopeId } = await openDocumentEnvelopeEditor(page);
  const replace = getEnvelopeItemReplaceButtons(page).first();
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), replace.click()]);
  await chooser.setFiles(path.join(__dirname, '../../../../assets/field-font-alignment.pdf'));
  await expect(replace).toBeDisabled();
  await expect(replace).toBeEnabled();
  await clickAddMyselfButton(page);
  await clickEnvelopeEditorStep(page, 'addFields');
  if (!envelopeId) {
    throw new Error('Missing document');
  }
  return envelopeId;
};

test('blank canvas offers shortcuts without a divider and paste appears after copying between pages', async ({
  page,
}) => {
  const envelopeId = await openMultiPageDocument(page);
  const first = getFieldsCanvas(page);
  await first.click({ button: 'right', position: { x: 275, y: 160 } });
  const menu = page.getByRole('menu');
  await expect(menu.getByRole('menuitem')).toHaveCount(1);
  await expect(menu.getByRole('separator')).toHaveCount(0);
  await menu.getByText('Keyboard shortcuts').click();
  await expect(page.getByRole('heading', { name: 'Field shortcuts' })).toBeVisible();
  await page.keyboard.press('Escape');
  await placeFieldOnCanvas(page, 'Text', { x: 160, y: 140 });
  await expect.poll(() => getKonvaElementCountForPage(page, 1, '.field-group')).toBe(1);
  await first.click({ button: 'right', position: { x: 160, y: 140 } });
  await menu.getByRole('menuitem', { name: /^Copy/ }).click();
  const second = page.getByRole('application', { name: 'Form fields, page 2' });
  await second.scrollIntoViewIfNeeded();
  await second.locator('canvas').click({ button: 'right', position: { x: 240, y: 200 } });
  await expect(menu.getByRole('menuitem')).toHaveCount(2);
  await expect(menu.getByRole('separator')).toHaveCount(1);
  await menu.getByText('Paste here').click();
  await expect.poll(() => getKonvaElementCountForPage(page, 2, '.field-group')).toBe(1);
  await expect
    .poll(() =>
      prisma.field.count({
        where: {
          envelopeId,
          page: 2,
        },
      }),
    )
    .toBe(1);
});

test('drag between pages, cancel outside the sheet and paste at the last click', async ({ page }) => {
  const envelopeId = await openMultiPageDocument(page);
  await placeFieldOnCanvas(page, 'Text', { x: 160, y: 140 });
  const sheet = (n: number) => page.getByRole('application', { name: `Form fields, page ${n}` });
  const positions = () =>
    prisma.field.findMany({
      where: {
        envelopeId,
      },
      orderBy: {
        id: 'asc',
      },
    });
  await expect.poll(positions).toHaveLength(1);
  const first = await sheet(1).boundingBox();
  if (!first) {
    throw new Error('Missing first page');
  }
  const grab = async (x: number, y: number) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 12, y + 10, { steps: 3 });
  };
  await grab(first.x + 160, first.y + 140);
  await page.mouse.move(first.x - 10, first.y + 190);
  await page.mouse.up();
  await grab(first.x + 160, first.y + 140);
  await sheet(2).scrollIntoViewIfNeeded();
  const second = await sheet(2).boundingBox();
  if (!second) {
    throw new Error('Missing second page');
  }
  await page.mouse.move(second.x + 198, second.y + 420, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => (await positions()).map((f) => f.page)).toEqual([2]);
  await expect.poll(() => getKonvaTransformerNodeCountForPage(page, 2)).toBe(1);
  await page.keyboard.press('ControlOrMeta+c');
  await sheet(2).click({ position: { x: 420, y: 415 } });
  await page.keyboard.press('ControlOrMeta+v');
  await expect.poll(positions).toHaveLength(2);
  const [moved, pasted] = await positions();
  expect((moved.positionX.toNumber() * second.width) / 100).toBeCloseTo(153, 0);
  expect((pasted.positionX.toNumber() * second.width) / 100).toBeCloseTo(420, 0);
  expect((pasted.positionY.toNumber() * second.height) / 100).toBeCloseTo(415, 0);
  const now = await sheet(2).boundingBox();
  if (!now) {
    throw new Error('Missing pasted field');
  }
  await grab(now.x + 465, now.y + 430);
  await page.keyboard.down('Alt');
  await sheet(1).scrollIntoViewIfNeeded();
  const top = await sheet(1).boundingBox();
  if (!top) {
    throw new Error('Missing first page');
  }
  await page.mouse.move(top.x + 340, top.y + 490, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.up('Alt');
  await expect.poll(async () => (await positions()).map((f) => f.page)).toEqual([2, 2, 1]);
});

test('validation controls stay aligned while the count is missing and the canvas can pan', async ({ page }) => {
  const { canvas } = await setup(page);
  await placeFieldOnCanvas(page, 'Checkbox', { x: 240, y: 255 });
  const rule = page.getByTestId('field-form-validationRule');
  const count = page.getByTestId('field-form-validationLength');
  await rule.click();
  await page.getByRole('option', { name: 'Select exactly' }).click();
  const error = page.getByText('Choose the number of options.');
  await expect(error).toBeVisible();
  const [a, b, c] = await Promise.all([rule.boundingBox(), count.boundingBox(), error.boundingBox()]);
  if (!a || !b || !c) {
    throw new Error('Missing validation controls');
  }
  expect(a.y).toBe(b.y);
  await expect.poll(async () => (await error.boundingBox())?.y).toBeGreaterThanOrEqual(b.y + b.height);
  expect(
    await count
      .locator('span')
      .first()
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
  await count.click();
  await page.getByRole('option', { name: '1', exact: true }).click();
  await expect(error).toBeHidden();
  await canvas.click({ position: { x: 320, y: 320 } });
  const before = await canvas.boundingBox();
  if (!before) {
    throw new Error('Missing canvas');
  }
  await page.keyboard.down('Space');
  await page.mouse.down();
  await page.mouse.move(before.x + 320, before.y + 220, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.up('Space');
  await expect.poll(async () => (await canvas.boundingBox())?.y).toBeLessThan(before.y - 40);
  await page.keyboard.press('Shift+?');
  await expect(page.getByRole('heading', { name: 'Field shortcuts' })).toBeVisible();
});
