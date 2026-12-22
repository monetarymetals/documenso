import '../../server-only/konva/skia-backend';
import Konva from 'konva';
import { assert, expect, it } from 'vitest';
import type { FieldRenderMode, FieldToRender } from './field-renderer';
import { renderCheckboxFieldElement } from './render-checkbox-field';

const render = (mode: FieldRenderMode, value: string) => {
  const pageLayer = new Konva.Layer();
  const field: FieldToRender = {
    renderId: 'certification',
    envelopeItemId: 'form',
    recipientId: 1,
    page: 1,
    positionX: 16.64,
    positionY: 86.42,
    width: 1.95,
    height: 1.48,
    type: 'CHECKBOX',
    fieldMeta: {
      type: 'checkbox',
      fontSize: 8,
      direction: 'vertical',
      values: [{ id: 1, value, checked: true }],
    },
    customText: '[0]',
    inserted: true,
  };
  const { fieldGroup } = renderCheckboxFieldElement(field, {
    mode,
    pageLayer,
    pageWidth: 612,
    pageHeight: 792,
    scale: 1,
    translations: null,
  });
  const box = fieldGroup.findOne('.field-rect');
  const square = fieldGroup.findOne('.checkbox-square');
  const mark = fieldGroup.findOne('.checkbox-checkmark');
  assert.isDefined(box);
  assert.isDefined(square);
  assert.isDefined(mark);
  const result = {
    target: box.getClientRect({ skipStroke: true }),
    square: square.getClientRect({ skipStroke: true }),
    mark: mark.getAbsolutePosition(),
    index: box.getAttr('internalCheckboxIndex'),
    label: fieldGroup.findOne<Konva.Text>('.checkbox-text')?.text(),
  };
  pageLayer.destroy();
  return result;
};

it('centers the unlabeled target on the original PDF square in the editor and signer', () => {
  const pdf = render('export', '');
  expect(pdf.mark.x).toBeCloseTo(612 * 0.1664 + 8);
  expect(pdf.mark.y).toBeCloseTo(792 * (0.8642 + 0.0148 / 2) - 4);
  for (const mode of ['edit', 'sign'] as const) {
    const { target, square, mark, index } = render(mode, '');
    expect(mark).toEqual(pdf.mark);
    expect(index).toBe(0);
    expect(target.x + target.width / 2).toBeCloseTo(square.x + square.width / 2);
    expect(target.y + target.height / 2).toBeCloseTo(square.y + square.height / 2);
  }
});

it('keeps the label and full field for a named option', () => {
  const { label, target } = render('sign', 'I agree');
  expect(label).toBe('I agree');
  expect(target.x).toBeCloseTo(612 * 0.1664);
});
