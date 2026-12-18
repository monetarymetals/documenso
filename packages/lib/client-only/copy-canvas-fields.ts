import { testsOf } from '../utils/field-conditions';
import type { TLocalField } from './hooks/use-editor-fields';
import { createLocalFormId } from './hooks/use-editor-form-array';

export const copyCanvasFields = (fields: TLocalField[]) => {
  const keys = new Map<string, string>();
  const copies = fields.map((field) => {
    const copy = { ...structuredClone(field), id: undefined, formId: createLocalFormId() };
    const conditions = copy.fieldMeta?.conditions;
    if (conditions) {
      keys.set(conditions.key, copy.formId);
      conditions.key = copy.formId;
    }
    return copy;
  });
  for (const field of copies) {
    const c = field.fieldMeta?.conditions;
    if (!c) {
      continue;
    }
    for (const test of [...testsOf(c.show), ...testsOf(c.require)]) {
      test.source = keys.get(test.source) ?? test.source;
    }
    if (c.section && testsOf(c.show).some((t) => copies.some((f) => f.formId === t.source))) {
      c.section = undefined;
    }
  }
  return copies;
};
