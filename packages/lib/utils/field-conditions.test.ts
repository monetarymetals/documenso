import { describe, expect, it } from 'vitest';
import type { ConditionTest, Rule } from '../types/field-conditions';
import { effectiveFields, type RuleField, validateConditions } from './field-conditions';

const test = (source: string, op: ConditionTest['op'] = 'filled', ...values: string[]): ConditionTest => ({
  source,
  op,
  values,
});
const when = (...tests: ConditionTest[]): Rule => ({ match: 'all', groups: [{ match: 'all', tests }] });
const field = (key: string, customText = '', show?: Rule, require?: Rule): RuleField => ({
  type: 'TEXT',
  recipientId: 1,
  customText,
  inserted: !!customText,
  fieldMeta: { type: 'text', conditions: { key, show, require } },
});
const root = field('root');
const hidden = field('hidden', 'old', when(test('root')));
const toggle: RuleField = {
  ...field('toggle', '[0]'),
  type: 'CHECKBOX',
  fieldMeta: {
    type: 'checkbox',
    direction: 'vertical',
    conditions: { key: 'toggle', show: when(test('root')) },
    values: [{ id: 30, value: 'First', checked: false }],
  },
};
describe('Conditional signing', () => {
  it.each(['checked', 'unchecked', 'empty', 'filled', 'isNot'] as const)('hidden answers cannot satisfy %s', (op) => {
    const child = field('child', '', when(test('toggle', op, '30')));
    expect(effectiveFields([child, toggle, root])).toEqual([root]);
  });
  it('evaluates nested any/all in either field order, including hidden sources', () => {
    const fallback = field('fallback', 'available');
    const show: Rule = {
      match: 'any',
      groups: [
        ...when(test('hidden', 'empty')).groups,
        { match: 'all', tests: [test('fallback', 'contains', 'ail'), test('root', 'empty')] },
      ],
    };
    const child = field('child', '', show);
    validateConditions([hidden, root, child, fallback]);
    expect(effectiveFields([child, hidden, root, fallback])).toEqual([child, root, fallback]);
    expect(effectiveFields([hidden, root, child, field('fallback', 'wrong')])).not.toContain(child);
  });
  it('retains answers and matches stable option IDs when the source returns', () => {
    const choice = field('choice', 'old answer', when(test('toggle', 'checked', '30')));
    const values = [choice, toggle, root];
    validateConditions(values);
    expect(effectiveFields(values)).toEqual([root]);
    const enabled = field('root', 'yes');
    expect(effectiveFields([choice, toggle, enabled])).toEqual([choice, toggle, enabled]);
  });
  it('supports optional rows with reciprocal requiredness without mutating the template', () => {
    const name = field('name', 'Acme', undefined, when(test('address')));
    const address = field('address', '', undefined, when(test('name')));
    validateConditions([name, address]);
    const result = effectiveFields([name, address]);
    expect(result.map((f) => f.fieldMeta?.required)).toEqual([false, true]);
    expect(address.fieldMeta?.required).toBeUndefined();
  });
  it('evaluates zero and inclusive numeric boundaries', () => {
    const number: RuleField = {
      ...field('number', '0'),
      type: 'NUMBER',
      fieldMeta: { type: 'number', conditions: { key: 'number' } },
    };
    const result = field('result', '', when(test('number', 'between', '0', '9'), test('number', 'lt', '1')));
    expect(effectiveFields([number, result])).toContain(result);
  });
  it('rejects missing, cyclic and cross-recipient rules', () => {
    expect(() => validateConditions([hidden])).toThrow();
    expect(() => validateConditions([hidden, { ...root, recipientId: 2 }])).toThrow();
    expect(() => validateConditions([hidden, field('root', '', when(test('hidden')))])).toThrow(/itself/);
  });
  it('prevents a removed option from silently changing a rule', () => {
    expect(() => validateConditions([root, toggle, field('child', '', when(test('toggle', 'checked', '1')))])).toThrow(
      /option/,
    );
  });
  it('leaves ordinary fields untouched', () => {
    const plain = [{ recipientId: 1, type: 'TEXT' }];
    expect(effectiveFields(plain)).toBe(plain);
  });
});
