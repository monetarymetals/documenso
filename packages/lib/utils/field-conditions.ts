import { AppError, AppErrorCode } from '../errors/app-error';
import type { ConditionTest, Rule } from '../types/field-conditions';
import type { TFieldMetaSchema } from '../types/field-meta';
import { parseCheckboxCustomText } from './fields';

export type RuleField = {
  recipientId: number;
  type: string;
  fieldMeta?: TFieldMetaSchema | null;
  groupId?: string | null;
  customText?: string;
  inserted?: boolean;
};
export const conditionalTypes = ['TEXT', 'NUMBER', 'DROPDOWN', 'CHECKBOX', 'RADIO'];
export const getOptions = (f: RuleField) => {
  const m = f.fieldMeta;
  if (m?.type === 'radio' || m?.type === 'checkbox') {
    return m.values?.map((v, i) => ({ value: String(v.id), label: v.value || `Option ${i + 1}` })) ?? [];
  }
  if (m?.type === 'dropdown') {
    return m.values?.map((v) => ({ value: v.value, label: v.value })) ?? [];
  }
  return [];
};

export const operators = (type: string): ConditionTest['op'][] => {
  switch (type) {
    case 'CHECKBOX':
      return ['checked', 'unchecked', 'filled', 'empty'];
    case 'RADIO':
    case 'DROPDOWN':
      return ['is', 'isNot', 'oneOf', 'filled', 'empty'];
    case 'NUMBER':
      return ['is', 'isNot', 'gt', 'lt', 'between', 'filled', 'empty'];
    default:
      return ['is', 'isNot', 'contains', 'filled', 'empty'];
  }
};

export const testsOf = (rule?: Rule) => rule?.groups.flatMap((g) => g.tests) ?? [];
const fail = (message: string): never => {
  throw new AppError(AppErrorCode.INVALID_BODY, { message });
};
const indexFields = <T extends RuleField>(fields: T[]) => {
  const sources = new Map<string, T>();
  for (const field of fields) {
    const key = field.fieldMeta?.conditions?.key;
    if (key) {
      if (sources.has(key)) {
        fail('Two fields share a condition identifier.');
      }
      sources.set(key, field);
    }
  }
  return sources;
};

export const validateConditions = (fields: RuleField[]) => {
  const sources = indexFields(fields);
  const linked = new Map<string, string>();
  for (const field of fields) {
    if (field.groupId) {
      const c = field.fieldMeta?.conditions;
      const rules = JSON.stringify([c?.show, c?.require]);
      const key = `${field.recipientId}:${field.groupId}`;
      if (linked.has(key) && linked.get(key) !== rules) {
        fail('Apply the same conditions to all linked fields.');
      }
      linked.set(key, rules);
    }
  }
  const done = new Set<RuleField>(),
    visiting = new Set<RuleField>();
  const visit = (field: RuleField) => {
    if (done.has(field)) {
      return;
    }
    if (visiting.has(field)) {
      fail('A visibility condition leads back to itself. Choose a different source.');
    }
    visiting.add(field);
    const c = field.fieldMeta?.conditions;
    if (c?.show || c?.require) {
      if (!conditionalTypes.includes(field.type) || field.fieldMeta?.readOnly) {
        fail('Conditions need an editable choice, text or number field.');
      }
      for (const rule of [c.show, c.require]) {
        for (const test of testsOf(rule)) {
          const source = sources.get(test.source);
          if (
            !source ||
            source.recipientId !== field.recipientId ||
            source === field ||
            (field.groupId && source.groupId === field.groupId)
          ) {
            return fail(
              'A rule needs a different source field belonging to the same recipient. Check linked fields before removing or reassigning them.',
            );
          }
          if (!conditionalTypes.includes(source.type) || !operators(source.type).includes(test.op)) {
            fail('This comparison is not available for the selected field.');
          }
          const values = test.values;
          if (!['empty', 'filled'].includes(test.op)) {
            if (!values.length || values.some((v) => !v.trim())) {
              fail('Choose a value for each comparison.');
            }
            if (test.op === 'between' && (values.length !== 2 || Number(values[0]) > Number(values[1]))) {
              fail('Enter a valid range.');
            }
            if (source.type === 'NUMBER' && values.some((v) => !Number.isFinite(Number(v)))) {
              fail('Enter a valid number.');
            }
            if (
              ['RADIO', 'CHECKBOX', 'DROPDOWN'].includes(source.type) &&
              values.some((v) => !getOptions(source).some((o) => o.value === v))
            ) {
              fail('An option is used in a condition. Edit the rule before removing that option.');
            }
          }
          if (rule === c.show) {
            visit(source);
          }
        }
      }
    }
    visiting.delete(field);
    done.add(field);
  };
  for (const field of fields) {
    visit(field);
  }
};

const matches = (source: RuleField, test: ConditionTest) => {
  const raw = source.inserted ? (source.customText?.trim() ?? '') : '';
  const { op, values } = test;
  const opts = getOptions(source);
  const selected =
    source.type === 'CHECKBOX'
      ? parseCheckboxCustomText(raw)
          .map((i) => opts[i]?.value)
          .filter(Boolean)
      : [];
  const filled = source.type === 'CHECKBOX' ? !!selected.length : raw !== '';
  if (op === 'filled') {
    return filled;
  }
  if (op === 'empty') {
    return !filled;
  }
  if (op === 'checked' || op === 'unchecked') {
    return selected.includes(values[0]) === (op === 'checked');
  }
  if (!filled) {
    return false;
  }
  const value = source.type === 'RADIO' ? opts[Number(raw)]?.value : raw;
  if (value === undefined) {
    return false;
  }
  if (op === 'contains') {
    return value.toLowerCase().includes(values[0].toLowerCase());
  }
  if (op === 'gt') {
    return Number(value) > Number(values[0]);
  }
  if (op === 'lt') {
    return Number(value) < Number(values[0]);
  }
  if (op === 'between') {
    return Number(value) >= Number(values[0]) && Number(value) <= Number(values[1]);
  }
  const equal = values.some((v) => (source.type === 'NUMBER' ? Number(v) === Number(value) : v.trim() === value));
  return op === 'isNot' ? !equal : equal;
};

const combine = <T>(mode: Rule['match'], items: T[], test: (item: T) => boolean) =>
  mode === 'all' ? items.every(test) : items.some(test);

export const effectiveFields = <T extends RuleField>(fields: T[]): T[] => {
  if (!fields.some((f) => f.fieldMeta?.conditions)) {
    return fields;
  }
  const sources = indexFields(fields);
  const cache = new Map<T, boolean>();
  const evaluate = (target: T, rule: Rule): boolean =>
    combine(rule.match, rule.groups, (g) =>
      combine(g.match, g.tests, (test) => {
        const source = sources.get(test.source);
        return !!source && target.recipientId === source.recipientId && visible(source) && matches(source, test);
      }),
    );
  const visible = (field: T): boolean => {
    const show = field.fieldMeta?.conditions?.show;
    if (!show) {
      return true;
    }
    const known = cache.get(field);
    if (known !== undefined) {
      return known;
    }
    cache.set(field, false);
    const result = evaluate(field, show);
    cache.set(field, result);
    return result;
  };
  return fields.filter(visible).map((f) => {
    const rule = f.fieldMeta?.conditions?.require;
    if (!rule) {
      return f;
    }
    return { ...f, fieldMeta: { ...f.fieldMeta, required: evaluate(f, rule) } };
  });
};
