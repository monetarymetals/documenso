import { z } from 'zod';

export const ZTest = z.object({
  source: z.string().min(1).max(128),
  op: z.enum(['is', 'isNot', 'checked', 'unchecked', 'empty', 'filled', 'contains', 'gt', 'lt', 'between', 'oneOf']),
  values: z.array(z.string().max(1024)).max(150),
});
const join = z.enum(['all', 'any']);
export const ZRule = z.object({
  match: join,
  groups: z
    .array(z.object({ match: join, tests: z.array(ZTest).min(1).max(50) }))
    .min(1)
    .max(30),
});
export const ZFieldConditions = z.object({
  key: z.string().min(1).max(128),
  name: z.string().max(100).optional(),
  section: z.string().max(100).optional(),
  show: ZRule.optional(),
  require: ZRule.optional(),
});
export type FieldConditions = z.infer<typeof ZFieldConditions>;
export type Rule = z.infer<typeof ZRule>;
export type ConditionTest = z.infer<typeof ZTest>;
