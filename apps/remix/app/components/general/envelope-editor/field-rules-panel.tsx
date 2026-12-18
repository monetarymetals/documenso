import type { TLocalField } from '@documenso/lib/client-only/hooks/use-editor-fields';
import { useCurrentEnvelopeEditor } from '@documenso/lib/client-only/providers/envelope-editor-provider';
import type { ConditionTest, FieldConditions, Rule } from '@documenso/lib/types/field-conditions';
import {
  conditionalTypes,
  getOptions,
  operators,
  testsOf,
  validateConditions,
} from '@documenso/lib/utils/field-conditions';
import { parseFieldMetaOrDefault } from '@documenso/lib/utils/field-groups';
import { parseCheckboxCustomText } from '@documenso/lib/utils/fields';
import { Button } from '@documenso/ui/primitives/button';
import { Checkbox } from '@documenso/ui/primitives/checkbox';
import { Input } from '@documenso/ui/primitives/input';
import { Label } from '@documenso/ui/primitives/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@documenso/ui/primitives/select';
import { Tooltip, TooltipContent, TooltipTrigger } from '@documenso/ui/primitives/tooltip';
import { Trans, useLingui } from '@lingui/react/macro';
import {
  ArrowUpRightIcon,
  AsteriskIcon,
  CrosshairIcon,
  EyeIcon,
  GitBranchIcon,
  type LucideIcon,
  PlayIcon,
  PlusIcon,
  XIcon,
} from 'lucide-react';
import { Fragment, type ReactNode, useState } from 'react';
import { isDeepEqual } from 'remeda';
import { FieldRuleSectionPicker } from './field-rule-section-picker';
import { fieldKey, fieldName, supportsRules, toggleChoice, useFieldRules } from './field-rules-provider';

const label = 'flex flex-col gap-2 text-foreground/70 text-xs';
const link = 'inline-flex items-center gap-1 text-xs font-medium text-foreground underline underline-offset-4';
type Local = TLocalField;
const RuleIconButton = ({ label, icon: Icon, onClick }: { label: string; icon: LucideIcon; onClick: () => void }) => (
  <Tooltip>
    <TooltipTrigger asChild>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="size-9 shrink-0 p-0"
        aria-label={label}
        onClick={onClick}
      >
        <Icon className="size-4" />
      </Button>
    </TooltipTrigger>
    <TooltipContent>{label}</TooltipContent>
  </Tooltip>
);

type RuleSelectProps = {
  name: string;
  value: string;
  options: { value: string; label: string }[];
  placeholder?: string;
  onValueChange: (value: string) => void;
};
const RuleSelect = ({ name, value, options, placeholder, onValueChange }: RuleSelectProps) => {
  const selected = options.findIndex((option) => option.value === value);
  return (
    <Select
      value={selected < 0 ? '' : String(selected)}
      onValueChange={(index) => {
        const option = options[Number(index)];
        if (option) {
          onValueChange(option.value);
        }
      }}
    >
      <SelectTrigger
        aria-label={name}
        title={options[selected]?.label}
        className="min-w-0 bg-background font-normal text-foreground [&>div]:min-w-0"
      >
        <span className="min-w-0 truncate text-left">
          <SelectValue placeholder={placeholder} />
        </span>
      </SelectTrigger>
      <SelectContent className="max-w-[min(24rem,var(--radix-select-content-available-width))]">
        {options.map((option, index) => (
          <SelectItem key={option.value} value={String(index)} className="break-words [overflow-wrap:anywhere]">
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
};
const description = (f: Local) => `p. ${f.page} · ${fieldName(f)}`;
const canEditTogether = (fields: Local[]) =>
  fields.every((field) => supportsRules(field) && field.recipientId === fields[0].recipientId);

const sharedSettings = (fields: Local[]) => {
  const first = fields[0]?.fieldMeta;
  const conditions = first?.conditions;
  const mixedVisibility = fields.some((f) => !isDeepEqual(f.fieldMeta?.conditions?.show, conditions?.show));
  const mixedRequirement = fields.some(
    (f) =>
      !isDeepEqual(f.fieldMeta?.conditions?.require, conditions?.require) ||
      (!conditions?.require && Boolean(f.fieldMeta?.required) !== Boolean(first?.required)),
  );
  return {
    mixedVisibility,
    mixedRequirement,
    show: mixedVisibility ? undefined : conditions?.show,
    require: mixedRequirement ? undefined : conditions?.require,
    section:
      !mixedVisibility && fields.every((f) => f.fieldMeta?.conditions?.section === conditions?.section)
        ? conditions?.section
        : undefined,
  };
};

export const RulesPanel = () => {
  const rules = useFieldRules();
  const { editorFields } = useCurrentEnvelopeEditor();
  const { t } = useLingui();
  if (!rules) {
    return null;
  }
  const { open, view, targets } = rules;
  const fields = editorFields.localFields;
  const selected = editorFields.selectedField;
  const selection = selected ? [selected] : fields.filter((f) => rules.multiSelection?.ids.includes(f.formId));
  const multiple = selection.length > 1;
  const canEdit = canEditTogether(selection);
  const settings = sharedSettings(selection);
  const active = [...fields]
    .sort((a, b) => a.page - b.page || a.positionY - b.positionY || a.positionX - b.positionX)
    .filter((f) => f.fieldMeta?.conditions?.show || f.fieldMeta?.conditions?.require);
  const conditions = selected?.fieldMeta?.conditions;

  const showAll = () => {
    rules.multiSelection?.clear();
    editorFields.setSelectedField(null);
    open('list');
  };
  const referencesSource = (rule?: Rule) =>
    !selected || testsOf(rule).some((test) => test.source === fieldKey(selected));
  const matchingFields = selected
    ? active.filter(
        (f) => referencesSource(f.fieldMeta?.conditions?.show) || referencesSource(f.fieldMeta?.conditions?.require),
      )
    : active;
  const hasRules = multiple
    ? selection.some((f) => active.includes(f))
    : selected
      ? !!(conditions?.show || conditions?.require || matchingFields.length)
      : active.length > 0;
  const navigate = (target: Local) => {
    rules.setPick(undefined);
    rules.multiSelection?.clear();
    rules.setDestination(target);
  };
  if (!view) {
    return (
      <div className="flex shrink-0 items-center gap-2 border-t px-4 py-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="flex-1 gap-2"
          aria-label={t`Field rules`}
          onClick={() => open('list')}
        >
          <GitBranchIcon className="size-4" />
          <Trans>Field rules</Trans>
          {hasRules && (
            <span className="size-1.5 rounded-full bg-primary" role="img" aria-label={t`Rules configured`} />
          )}
        </Button>
        <Button type="button" variant="outline" size="sm" className="flex-1 gap-2" onClick={() => open('test')}>
          <PlayIcon className="size-4" />
          <Trans>Test rules</Trans>
        </Button>
      </div>
    );
  }
  return (
    <div
      key={view === 'list' ? (selected?.formId ?? (multiple ? 'multiple' : 'all')) : view}
      className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 text-sm [scrollbar-gutter:stable]"
    >
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">{view === 'test' ? t`Test rules` : t`Field rules`}</h3>
        <div className="flex items-center gap-3">
          {view === 'list' && (selected || multiple) && (
            <button type="button" className={link} onClick={showAll}>
              <Trans>All rules</Trans>
            </button>
          )}
          <RuleIconButton
            label={view === 'test' ? t`Close test rules` : t`Close field rules`}
            icon={XIcon}
            onClick={rules.finish}
          />
        </div>
      </div>
      {view === 'test' ? (
        <TestRules />
      ) : view !== 'list' && targets.length ? (
        <EditConditions key={targets.map((f) => f.formId).join(':')} fields={fields} targets={targets} />
      ) : (
        <>
          {selected || multiple ? (
            <>
              <h4 className="break-words font-semibold">
                {selected ? description(selected) : t`${selection.length} fields selected`}
              </h4>
              {multiple && !canEdit && (
                <p className="text-muted-foreground text-xs">
                  <Trans>Choose editable text, number or choice fields for one recipient.</Trans>
                </p>
              )}
              {canEdit && (
                <div className="divide-y border-y">
                  <RuleSetting
                    title={t`Visibility`}
                    icon={<EyeIcon className="size-4" />}
                    onEdit={() => open('visibility', selection)}
                  >
                    {settings.section && <p className="font-medium text-foreground">{settings.section}</p>}
                    {settings.mixedVisibility ? (
                      t`Mixed visibility rules`
                    ) : settings.show ? (
                      <Summary title={t`Visible when`} rule={settings.show} fields={fields} navigate={navigate} />
                    ) : (
                      <Trans>Always visible</Trans>
                    )}
                  </RuleSetting>
                  <RuleSetting
                    title={t`Requirement`}
                    icon={<AsteriskIcon className="size-4" />}
                    onEdit={() => open('requirement', selection)}
                  >
                    {settings.mixedRequirement ? (
                      t`Mixed requirements`
                    ) : settings.require ? (
                      <Summary title={t`Required when`} rule={settings.require} fields={fields} navigate={navigate} />
                    ) : selection[0].fieldMeta?.required ? (
                      t`Required when visible`
                    ) : (
                      t`Optional`
                    )}
                  </RuleSetting>
                </div>
              )}
              {selected && conditionalTypes.includes(selected.type) && (
                <h4 className="flex items-center gap-2 font-medium">
                  <GitBranchIcon className="size-4 text-muted-foreground" />
                  <Trans>Controls other fields ({matchingFields.length})</Trans>
                </h4>
              )}
            </>
          ) : (
            <p className="text-muted-foreground text-xs">
              <Trans>Select a field on the PDF or choose one below to inspect its rules.</Trans>
            </p>
          )}
          {!multiple && (
            <>
              <div className={selected ? 'space-y-1' : 'divide-y'}>
                {matchingFields.map((field) => {
                  const rules = field.fieldMeta?.conditions;
                  return (
                    <div key={field.formId}>
                      <button
                        type="button"
                        className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-muted focus-visible:ring-2 focus-visible:ring-primary"
                        onClick={() => navigate(field)}
                      >
                        <span className="min-w-0 flex-1 break-words">{fieldName(field)}</span>
                        <span className="shrink-0 text-muted-foreground text-xs">
                          <Trans>p. {field.page}</Trans>
                        </span>
                        <ArrowUpRightIcon className="size-4 shrink-0 text-muted-foreground" />
                      </button>
                      {!selected && rules && (
                        <div className="space-y-1 break-words px-2 pb-3 text-muted-foreground text-xs leading-5">
                          {rules.show && (
                            <div>
                              <Summary title={t`Visible when`} rule={rules.show} fields={fields} navigate={navigate} />
                            </div>
                          )}
                          {rules.require && (
                            <div>
                              <Summary
                                title={t`Required when`}
                                rule={rules.require}
                                fields={fields}
                                navigate={navigate}
                              />
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="sticky -bottom-4 bg-background py-3">
                <TargetPicker source={selected} fields={fields} />
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
};

const RuleSetting = ({
  title,
  icon,
  onEdit,
  children,
}: {
  title: string;
  icon: ReactNode;
  onEdit: () => void;
  children: ReactNode;
}) => {
  const { t } = useLingui();
  return (
    <section className="space-y-1 py-3">
      <div className="flex items-center gap-2">
        <span className="text-muted-foreground">{icon}</span>
        <h4 className="flex-1 font-medium">{title}</h4>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-xs motion-safe:active:scale-[0.98]"
          aria-label={t`Edit ${title}`}
          onClick={onEdit}
        >
          <Trans>Edit</Trans>
        </Button>
      </div>
      <div className="break-words pl-6 text-muted-foreground text-xs leading-5">{children}</div>
    </section>
  );
};

const TargetPicker = ({ source, fields }: { source?: Local; fields: Local[] }) => {
  const rules = useFieldRules();
  const { t } = useLingui();
  if (!rules) {
    return null;
  }
  if (source && !conditionalTypes.includes(source.type)) {
    return (
      <p className="text-muted-foreground text-xs">
        <Trans>Choose a text, number or choice field to control another field.</Trans>
      </p>
    );
  }
  const candidates = fields.filter(
    (f) =>
      supportsRules(f) &&
      (!source ||
        (source.recipientId === f.recipientId &&
          source.formId !== f.formId &&
          (!f.groupId || source.groupId !== f.groupId))),
  );
  const start = (effect: 'show' | 'require') => {
    rules.setPick({
      effect,
      accept: (f) => candidates.some((target) => target.formId === f.formId),
      choose: (f) => rules.open('edit', [f], { source, effect }),
    });
  };
  if (!candidates.length) {
    return (
      <p className="text-muted-foreground text-xs">
        <Trans>Add another editable field for this recipient first.</Trans>
      </p>
    );
  }
  const pick = rules.pick;
  if (!pick?.effect) {
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="w-full gap-2 motion-safe:active:scale-[0.98]"
        onClick={() => start('show')}
      >
        <PlusIcon className="size-4" />
        {source ? t`Control another field` : t`New rule`}
      </Button>
    );
  }
  return (
    <div className="space-y-2 rounded-lg border bg-muted/50 p-3">
      <Label className={label}>
        <Trans>Action</Trans>
        <RuleSelect
          name={t`Action`}
          options={[
            { value: 'show', label: t`Show when` },
            { value: 'require', label: t`Require when` },
          ]}
          value={pick.effect}
          onValueChange={(next) => start(next === 'show' ? 'show' : 'require')}
        />
      </Label>
      <Label className={label}>
        {source ? t`Field to control` : t`Field to edit`}
        <RuleSelect
          name={source ? t`Field to control` : t`Field to edit`}
          options={candidates.map((f) => ({ value: f.formId, label: description(f) }))}
          placeholder={t`Choose a field`}
          value=""
          onValueChange={(next) => {
            const field = candidates.find((f) => f.formId === next);
            if (field) {
              pick.choose(field);
            }
          }}
        />
      </Label>
      <p className="text-muted-foreground text-xs">
        <Trans>Pick the field here or click it on the PDF.</Trans>
      </p>
      <button type="button" className={link} onClick={() => rules.setPick(undefined)}>
        <Trans>Cancel</Trans>
      </button>
    </div>
  );
};

const useOperatorLabels = () => {
  const { t } = useLingui();
  return {
    checked: t`is checked`,
    unchecked: t`is unchecked`,
    empty: t`is empty`,
    filled: t`has a value`,
    is: t`is`,
    isNot: t`is not`,
    contains: t`contains`,
    gt: t`is greater than`,
    lt: t`is less than`,
    between: t`is between`,
    oneOf: t`is one of`,
  };
};
const Summary = ({
  title,
  rule,
  fields,
  navigate,
}: {
  title: string;
  rule: Rule;
  fields: Local[];
  navigate: (field: Local) => void;
}) => {
  const { t } = useLingui();
  const labels = useOperatorLabels();
  const join = (mode: Rule['match']) => (mode === 'all' ? t` and ` : t` or `);
  return (
    <>
      {title}{' '}
      {rule.groups.map((group, i) => {
        const wrap = rule.groups.length > 1 && group.tests.length > 1;
        return (
          <Fragment key={i}>
            {i > 0 && join(rule.match)}
            {wrap && '('}
            {group.tests.map((test, j) => {
              const source = fields.find((f) => fieldKey(f) === test.source);
              return (
                <Fragment key={j}>
                  {j > 0 && join(group.match)}
                  {source ? (
                    <>
                      <button
                        type="button"
                        className="text-left font-medium text-foreground underline decoration-muted-foreground/50 underline-offset-2 hover:decoration-foreground"
                        title={description(source)}
                        onClick={() => navigate(source)}
                      >
                        {fieldName(source)}
                      </button>{' '}
                      {labels[test.op]}
                      {test.values.length > 0 && ' '}
                      {test.values
                        .map((v) => getOptions(source).find((o) => o.value === v)?.label ?? v)
                        .join(test.op === 'between' ? join('all') : ', ')}
                    </>
                  ) : (
                    t`Missing field`
                  )}
                </Fragment>
              );
            })}
            {wrap && ')'}
          </Fragment>
        );
      })}
    </>
  );
};

const newTest = (field?: Local): ConditionTest => {
  const op = field ? operators(field.type)[0] : 'filled';
  return { source: field ? fieldKey(field) : '', op, values: field ? [getOptions(field)[0]?.value ?? ''] : [] };
};
const newRule = (field?: Local): Rule => ({ match: 'all', groups: [{ match: 'all', tests: [newTest(field)] }] });

const EditConditions = ({ fields, targets }: { fields: Local[]; targets: Local[] }) => {
  const { t } = useLingui();
  const { editorFields } = useCurrentEnvelopeEditor();
  const rules = useFieldRules();
  const first = targets[0];
  const c = first.fieldMeta?.conditions;
  const single = targets.length === 1;
  const editVisibility = rules?.view !== 'requirement';
  const editRequirement = rules?.view !== 'visibility';
  const [name, setName] = useState(c?.name ?? '');
  const settings = sharedSettings(targets);
  const [section, setSection] = useState(settings.section ?? '');
  const same = fields.filter((f) => f.recipientId === first.recipientId);
  const affected = same.filter((f) =>
    targets.some((target) => target.formId === f.formId || (f.groupId && f.groupId === target.groupId)),
  );
  const sources = same.filter((f) => conditionalTypes.includes(f.type) && !affected.includes(f));
  const addition = rules?.addition;
  const initialRule = (effect: 'show' | 'require') => {
    const existing = settings[effect];
    if (addition?.effect !== effect) {
      return existing;
    }
    const source = addition.source;
    if (!existing) {
      return newRule(source);
    }
    return {
      ...existing,
      groups: existing.groups.map((group, i) =>
        i === 0 ? { ...group, tests: [...group.tests, newTest(source)] } : group,
      ),
    };
  };
  const [show, setShow] = useState(() => initialRule('show'));
  const [required, setRequired] = useState(
    single && editRequirement
      ? c?.require || addition?.effect === 'require'
        ? 'when'
        : first.fieldMeta?.required
          ? 'yes'
          : 'no'
      : 'keep',
  );
  const [requireRule, setRequireRule] = useState(() => initialRule('require'));
  const [error, setError] = useState('');
  const [changeVisibility, setChangeVisibility] = useState(single && editVisibility);
  const sections = [
    ...new Set(same.flatMap((f) => (f.fieldMeta?.conditions?.section ? [f.fieldMeta.conditions.section] : []))),
  ];
  const shared = section.trim();
  const members = shared ? same.filter((f) => f.fieldMeta?.conditions?.section === shared) : [];
  const extraMembers = changeVisibility && show ? members.filter((f) => !affected.includes(f)) : [];
  const total = affected.length + extraMembers.length;
  const apply = () => {
    const tests = [...(changeVisibility ? testsOf(show) : []), ...(required === 'when' ? testsOf(requireRule) : [])];
    if (tests.some((test) => !test.source)) {
      setError(t`Choose a source field for each comparison.`);
      return;
    }
    const overrides = new Map<string, Partial<FieldConditions>>();
    const refs = new Set(tests.map((v) => v.source));
    for (const f of same) {
      const cur = f.fieldMeta?.conditions;
      const target = affected.includes(f);
      if (!target && !(members.includes(f) && changeVisibility && show) && !refs.has(fieldKey(f))) {
        continue;
      }
      const changes: Partial<FieldConditions> = { ...cur, key: fieldKey(f) };
      if (target && single && first === f) {
        changes.name = name.trim() || undefined;
      }
      if (target && required !== 'keep') {
        changes.require = required === 'when' ? requireRule : undefined;
      }
      if (changeVisibility && (target || (show && members.includes(f)))) {
        changes.show = show;
        changes.section = show && shared ? shared : undefined;
      }
      overrides.set(f.formId, changes);
    }
    const updated = fields.map((f) => {
      const patch = overrides.get(f.formId);
      const meta = parseFieldMetaOrDefault(f.type, f.fieldMeta ?? null);
      if (!patch || !meta) {
        return f;
      }
      const conditions = { ...patch, key: fieldKey(f) };
      return {
        ...f,
        fieldMeta: {
          ...meta,
          conditions,
          ...(affected.includes(f) && required !== 'keep' ? { required: required === 'yes' } : {}),
        },
      };
    });
    try {
      validateConditions(updated);
    } catch (e) {
      setError(e instanceof Error ? e.message : t`Check your rules.`);
      return;
    }
    editorFields.updateFieldsByFormId(
      updated
        .filter((f) => overrides.has(f.formId))
        .map((f) => ({ formId: f.formId, updates: { fieldMeta: f.fieldMeta } })),
    );
    rules?.finish();
  };
  if (!canEditTogether(targets)) {
    return (
      <p>
        <Trans>Choose editable text, number or choice fields for one recipient.</Trans>
      </p>
    );
  }
  const visibility = changeVisibility ? (show ? 'when' : 'always') : 'keep';
  return (
    <>
      <div className="rounded-md bg-muted p-2 text-xs">
        {single ? (
          <div className="space-y-1">
            <p className="text-muted-foreground">
              <Trans>Editing rules for</Trans>
            </p>
            <p className="break-words font-semibold">{description(first)}</p>
          </div>
        ) : (
          t`${targets.length} fields selected`
        )}
        {affected.length > targets.length && (
          <p>
            <Trans>This change includes linked fields.</Trans>
          </p>
        )}
      </div>
      {addition && c?.[addition.effect] && (
        <p className="text-muted-foreground text-xs">
          <Trans>The new comparison is in the first group. Review how the comparisons combine before applying.</Trans>
        </p>
      )}
      {single && (
        <Label className={label}>
          <Trans>Field name for rules</Trans>
          <Input
            className="font-normal text-foreground"
            maxLength={100}
            placeholder={fieldName(first)}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Label>
      )}
      {editVisibility && (
        <Label className={label}>
          <Trans>Visibility</Trans>
          <RuleSelect
            name={t`Visibility`}
            options={[
              ...(!single ? [{ value: 'keep', label: t`Keep as is` }] : []),
              { value: 'always', label: t`Always visible` },
              { value: 'when', label: t`Show when` },
            ]}
            value={visibility}
            onValueChange={(next) => {
              setChangeVisibility(next !== 'keep');
              setShow(next === 'when' ? (show ?? newRule(addition?.source)) : undefined);
              rules?.setPick(undefined);
            }}
          />
        </Label>
      )}
      {changeVisibility && show && (
        <>
          <FieldRuleSectionPicker
            sections={sections}
            value={section}
            onChange={(value) => {
              setSection(value);
              const existing =
                value && same.find((f) => f.fieldMeta?.conditions?.section === value)?.fieldMeta?.conditions?.show;
              if (existing) {
                setShow(existing);
              }
            }}
          />
          <p className="text-muted-foreground text-xs">
            {extraMembers.length > 0 ? (
              <Trans>
                Visibility will change for all {total} fields. Choose “No shared section” to edit only your selection.
              </Trans>
            ) : shared ? (
              <Trans>Fields in this section share one visibility rule.</Trans>
            ) : (
              <Trans>Choose or create a section to manage visibility for several fields together.</Trans>
            )}
          </p>
          <RuleBuilder value={show} sources={sources} change={setShow} />
        </>
      )}
      {editRequirement && (
        <Label className={label}>
          <Trans>Requirement</Trans>
          <RuleSelect
            name={t`Requirement`}
            options={[
              ...(!single ? [{ value: 'keep', label: t`Keep as is` }] : []),
              { value: 'no', label: t`Optional` },
              { value: 'yes', label: t`Required when visible` },
              { value: 'when', label: t`Require when` },
            ]}
            value={required}
            onValueChange={(next) => {
              setRequired(next);
              setRequireRule(next === 'when' ? (requireRule ?? newRule(addition?.source)) : undefined);
              rules?.setPick(undefined);
            }}
          />
        </Label>
      )}
      {required === 'when' && requireRule && (
        <RuleBuilder value={requireRule} sources={sources} change={setRequireRule} />
      )}
      {error && (
        <div role="alert" className="text-destructive text-xs">
          {error}
        </div>
      )}
      {rules?.pick && (
        <div className="flex items-center justify-between gap-2 text-muted-foreground text-xs">
          <Trans>Pick a source field on the PDF.</Trans>
          <Button type="button" size="sm" variant="ghost" onClick={() => rules.setPick(undefined)}>
            <Trans>Stop picking</Trans>
          </Button>
        </div>
      )}
      <div className="flex gap-2">
        <Button type="button" variant="outline" onClick={() => rules?.finish()}>
          <Trans>Cancel</Trans>
        </Button>
        <Button type="button" onClick={apply} disabled={!single && !changeVisibility && required === 'keep'}>
          {total > 1 ? t`Apply to ${total} fields` : t`Apply rules`}
        </Button>
      </div>
    </>
  );
};
const RuleBuilder = ({ value, sources, change }: { value: Rule; sources: Local[]; change: (r: Rule) => void }) => {
  const { t } = useLingui();
  const labels = useOperatorLabels();
  const rules = useFieldRules();
  const join = (match: Rule['match'], set: (mode: Rule['match']) => void) => (
    <Label className="flex items-center gap-2 text-foreground/70 text-xs">
      <Trans>Match</Trans>
      <RuleSelect
        name={t`Match comparisons`}
        options={[
          { value: 'all', label: t`All` },
          { value: 'any', label: t`Any` },
        ]}
        value={match}
        onValueChange={(next) => set(next === 'all' ? 'all' : 'any')}
      />
    </Label>
  );
  if (!sources.length) {
    return (
      <p>
        <Trans>Add another field for this recipient first.</Trans>
      </p>
    );
  }
  return (
    <div className="space-y-2">
      {value.groups.length > 1 && join(value.match, (match) => change({ ...value, match }))}
      {value.groups.map((group, i) => {
        const replace = (next: typeof group) => {
          rules?.setPick(undefined);
          change({
            ...value,
            groups: value.groups.flatMap((g, j) => (j !== i ? [g] : next.tests.length ? [next] : [])),
          });
        };
        return (
          <div className="space-y-2 rounded-lg border bg-muted/50 p-2" key={i}>
            {join(group.match, (match) => replace({ ...group, match }))}
            {group.tests.map((test, k) => {
              const source = sources.find((f) => fieldKey(f) === test.source);
              const options = source ? getOptions(source) : [];
              const update = (next: ConditionTest) =>
                replace({ ...group, tests: group.tests.map((c, n) => (n === k ? next : c)) });
              const choose = (field: Local) => update(newTest(field));
              return (
                <div key={k} className="space-y-2 border-t pt-2">
                  <div className="flex items-center gap-1">
                    <RuleSelect
                      name={t`Source field`}
                      options={sources.map((f) => ({ value: fieldKey(f), label: description(f) }))}
                      placeholder={t`Choose a field`}
                      value={test.source}
                      onValueChange={(next) => {
                        const f = sources.find((f) => fieldKey(f) === next);
                        if (f) {
                          choose(f);
                        }
                      }}
                    />
                    <RuleIconButton
                      label={t`Pick on canvas`}
                      icon={CrosshairIcon}
                      onClick={() =>
                        rules?.setPick({ accept: (f) => sources.some((s) => s.formId === f.formId), choose })
                      }
                    />
                    {(value.groups.length > 1 || group.tests.length > 1) && (
                      <RuleIconButton
                        label={t`Remove comparison`}
                        icon={XIcon}
                        onClick={() => replace({ ...group, tests: group.tests.filter((_, n) => k !== n) })}
                      />
                    )}
                  </div>
                  {source && (
                    <>
                      <RuleSelect
                        name={t`Comparison`}
                        options={operators(source.type).map((op) => ({ value: op, label: labels[op] }))}
                        value={test.op}
                        onValueChange={(next) => {
                          const op = operators(source.type).find((o) => o === next);
                          if (op) {
                            update({
                              ...test,
                              op,
                              values: ['filled', 'empty'].includes(op)
                                ? []
                                : op === 'between'
                                  ? ['', '']
                                  : [options[0]?.value ?? ''],
                            });
                          }
                        }}
                      />
                      {!['filled', 'empty'].includes(test.op) &&
                        (options.length ? (
                          test.op === 'oneOf' ? (
                            <div className="max-h-40 space-y-1 overflow-auto">
                              {options.map((o) => (
                                <Label className="flex items-center gap-2 text-xs leading-5" key={o.value}>
                                  <Checkbox
                                    checked={test.values.includes(o.value)}
                                    onCheckedChange={(checked) =>
                                      update({
                                        ...test,
                                        values: checked
                                          ? [...test.values, o.value]
                                          : test.values.filter((v) => v !== o.value),
                                      })
                                    }
                                  />
                                  {o.label}
                                </Label>
                              ))}
                            </div>
                          ) : (
                            <RuleSelect
                              name={t`Option`}
                              options={options}
                              value={test.values[0]}
                              onValueChange={(next) => update({ ...test, values: [next] })}
                            />
                          )
                        ) : (
                          test.values.map((v, j) => (
                            <Input
                              key={j}
                              type={source.type === 'NUMBER' ? 'number' : 'text'}
                              aria-label={t`Comparison value`}
                              value={v}
                              onChange={(e) =>
                                update({
                                  ...test,
                                  values: test.values.map((item, n) => (j === n ? e.target.value : item)),
                                })
                              }
                            />
                          ))
                        ))}
                    </>
                  )}
                </div>
              );
            })}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="gap-1.5 px-2 text-xs"
              onClick={() => replace({ ...group, tests: [...group.tests, newTest()] })}
            >
              <PlusIcon className="size-4" />
              <Trans>Add comparison</Trans>
            </Button>
          </div>
        );
      })}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="gap-1.5 px-2 text-xs"
        onClick={() => change({ ...value, groups: [...value.groups, ...newRule().groups] })}
      >
        <PlusIcon className="size-4" />
        <Trans>Add group</Trans>
      </Button>
    </div>
  );
};

const TestRules = () => {
  const rules = useFieldRules();
  const { editorFields } = useCurrentEnvelopeEditor();
  const { t } = useLingui();
  if (!rules?.preview) {
    return null;
  }
  const fields = rules.preview.filter(supportsRules).sort((a, b) => a.page - b.page || a.positionY - b.positionY);
  const hidden =
    editorFields.localFields.filter((f) => f.recipientId === editorFields.selectedRecipient?.id && supportsRules(f))
      .length - fields.length;
  const needed = fields.filter((f) => f.fieldMeta?.required && !f.inserted).length;
  return (
    <>
      <div className="sticky top-0 z-10 space-y-2 rounded-lg border bg-background p-3 text-xs">
        <div className="flex items-center justify-between">
          <b aria-live="polite">
            <Trans>
              {needed} required left · {hidden} hidden
            </Trans>
          </b>
          <button type="button" className={link} onClick={rules.reset}>
            <Trans>Reset</Trans>
          </button>
        </div>
        <p className="text-muted-foreground">
          <Trans>Test choice, text and number fields. Answers here won’t be saved.</Trans>
        </p>
        <Button variant="outline" className="w-full" size="sm" type="button" onClick={() => rules.open(null)}>
          <Trans>Back to editing</Trans>
        </Button>
      </div>
      {fields.map((f) => {
        const update = (value: string) => rules.answer(f.formId, value);
        const options = getOptions(f);
        const title = description(f);
        return (
          <div id={`preview-${f.formId}`} key={f.formId} className="scroll-mt-40 space-y-2 border-b pb-3">
            <p className="font-semibold text-xs">
              {title} {f.fieldMeta?.required && <span className="text-destructive">*</span>}
            </p>
            {f.type === 'CHECKBOX' ? (
              options.map((o, i) => (
                <Label key={o.value} className="flex items-center gap-2 font-normal leading-5">
                  <Checkbox
                    checked={parseCheckboxCustomText(f.customText).includes(i)}
                    onCheckedChange={() => update(toggleChoice(f.customText, i))}
                  />
                  {o.label}
                </Label>
              ))
            ) : options.length ? (
              <RuleSelect
                name={title}
                options={[
                  { value: '', label: t`Choose an option` },
                  ...options.map((o, i) => ({ value: f.type === 'RADIO' ? String(i) : o.value, label: o.label })),
                ]}
                value={f.customText}
                onValueChange={(next) => update(next)}
              />
            ) : (
              <Input
                type={f.type === 'NUMBER' ? 'number' : 'text'}
                aria-label={title}
                value={f.customText}
                onChange={(e) => update(e.target.value)}
              />
            )}
          </div>
        );
      })}
    </>
  );
};
