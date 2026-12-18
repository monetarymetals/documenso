import {
  FIELD_MAX_LETTER_SPACING,
  FIELD_MAX_LINE_HEIGHT,
  FIELD_MIN_LETTER_SPACING,
  FIELD_MIN_LINE_HEIGHT,
} from '@documenso/lib/types/field-meta';
import { cn } from '@documenso/ui/lib/utils';
import { Checkbox } from '@documenso/ui/primitives/checkbox';
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from '@documenso/ui/primitives/form/form';
import { Input } from '@documenso/ui/primitives/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@documenso/ui/primitives/select';
import { Trans, useLingui } from '@lingui/react/macro';
import { GitBranchIcon } from 'lucide-react';
import { type ReactNode, useEffect, useId } from 'react';
import { type Control, useFormContext } from 'react-hook-form';
import { useFieldRules } from '~/components/general/envelope-editor/field-rules-provider';

// Can't seem to get the non-any type to work with correct types.
// Eg Control<{ fontSize?: number } doesn't seem to work when there are required items.
// biome-ignore lint/suspicious/noExplicitAny: See above
type FormControlType = Control<any>;

export const EditorGenericFontSizeField = ({
  formControl,
  className,
}: {
  formControl: FormControlType;
  className?: string;
}) => {
  const { t } = useLingui();

  return (
    <FormField
      control={formControl}
      name="fontSize"
      render={({ field }) => (
        <FormItem className={className}>
          <FormLabel>
            <Trans>Font Size</Trans>
          </FormLabel>
          <FormControl>
            <Input
              data-testid="field-form-fontSize"
              type="number"
              min={8}
              max={96}
              className="bg-background"
              placeholder={t`Field font size`}
              {...field}
              onChange={(e) => {
                field.onChange(Number(e.target.value));
              }}
            />
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  );
};

export const EditorGenericTextAlignField = ({
  formControl,
  className,
}: {
  formControl: FormControlType;
  className?: string;
}) => {
  const { t } = useLingui();

  return (
    <FormField
      control={formControl}
      name="textAlign"
      render={({ field }) => (
        <FormItem className={className}>
          <FormLabel>
            <Trans>Text Align</Trans>
          </FormLabel>
          <FormControl>
            <Select {...field} onValueChange={field.onChange}>
              <SelectTrigger data-testid="field-form-textAlign">
                <SelectValue placeholder={t`Select text align`} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="left">
                  <Trans>Left</Trans>
                </SelectItem>
                <SelectItem value="center">
                  <Trans>Center</Trans>
                </SelectItem>
                <SelectItem value="right">
                  <Trans>Right</Trans>
                </SelectItem>
              </SelectContent>
            </Select>
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  );
};

export const EditorGenericVerticalAlignField = ({
  formControl,
  className,
}: {
  formControl: FormControlType;
  className?: string;
}) => {
  const { t } = useLingui();

  return (
    <FormField
      control={formControl}
      name="verticalAlign"
      render={({ field }) => (
        <FormItem className={className}>
          <FormLabel>
            <Trans>Vertical Align</Trans>
          </FormLabel>
          <FormControl>
            <Select {...field} onValueChange={field.onChange}>
              <SelectTrigger data-testid="field-form-verticalAlign">
                <SelectValue placeholder={t`Select vertical align`} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="top">
                  <Trans>Top</Trans>
                </SelectItem>
                <SelectItem value="middle">
                  <Trans>Middle</Trans>
                </SelectItem>
                <SelectItem value="bottom">
                  <Trans>Bottom</Trans>
                </SelectItem>
              </SelectContent>
            </Select>
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  );
};

export const EditorGenericLineHeightField = ({
  formControl,
  className,
}: {
  formControl: FormControlType;
  className?: string;
}) => {
  const { t } = useLingui();

  return (
    <FormField
      control={formControl}
      name="lineHeight"
      render={({ field }) => (
        <FormItem className={className}>
          <FormLabel>
            <Trans>Line Height</Trans>
          </FormLabel>
          <FormControl>
            <Input
              data-testid="field-form-lineHeight"
              type="number"
              min={FIELD_MIN_LINE_HEIGHT}
              max={FIELD_MAX_LINE_HEIGHT}
              className="bg-background"
              placeholder={t`Line height`}
              {...field}
            />
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  );
};

export const EditorGenericLetterSpacingField = ({
  formControl,
  className,
}: {
  formControl: FormControlType;
  className?: string;
}) => {
  const { t } = useLingui();

  return (
    <FormField
      control={formControl}
      name="letterSpacing"
      render={({ field }) => (
        <FormItem className={className}>
          <FormLabel>
            <Trans>Letter Spacing</Trans>
          </FormLabel>
          <FormControl>
            <Input
              data-testid="field-form-letterSpacing"
              type="number"
              min={FIELD_MIN_LETTER_SPACING}
              max={FIELD_MAX_LETTER_SPACING}
              className="bg-background"
              placeholder={t`Letter spacing`}
              {...field}
            />
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  );
};

const RuleLink = ({ rule, children }: { rule: 'visibility' | 'requirement'; children: ReactNode }) => {
  const rules = useFieldRules();
  const selected = rules?.selectedField;
  if (!rules || !selected) {
    return null;
  }
  return (
    <button
      type="button"
      className="rounded-sm text-left font-medium text-foreground underline decoration-muted-foreground/50 underline-offset-2 hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-ring"
      onClick={() => rules.open(rule, [selected])}
    >
      {children}
    </button>
  );
};

export const EditorGenericRequiredField = ({
  formControl,
  className,
}: {
  formControl: FormControlType;
  className?: string;
}) => {
  const { watch, setValue, getValues } = useFormContext();
  const meta = useFieldRules()?.selectedField?.fieldMeta;
  const conditions = meta?.conditions;
  const hintId = useId();
  const readOnly = watch('readOnly');
  const savedRequired = meta?.required;

  useEffect(() => {
    if (savedRequired !== undefined && savedRequired !== getValues('required')) {
      setValue('required', savedRequired);
    }
  }, [savedRequired, getValues, setValue]);

  useEffect(() => {
    if (readOnly) {
      setValue('required', false);
    }
  }, [readOnly]);

  if (conditions?.require) {
    return (
      <div className={cn('space-y-1 text-xs', className)}>
        <div className="flex items-center gap-2 font-medium">
          <GitBranchIcon className="size-4 text-muted-foreground" aria-hidden="true" />
          <Trans>Conditionally required</Trans>
        </div>
        <p className="pl-6 text-muted-foreground leading-5">
          <RuleLink rule="requirement">
            <Trans>Change when signers must answer</Trans>
          </RuleLink>
        </p>
      </div>
    );
  }

  return (
    <FormField
      control={formControl}
      name="required"
      render={({ field }) => (
        <FormItem className={cn('space-y-1', className)}>
          <FormControl>
            <div className="flex items-center">
              <Checkbox
                data-testid="field-form-required"
                id="field-required"
                aria-describedby={conditions?.show ? hintId : undefined}
                checked={field.value}
                onCheckedChange={field.onChange}
              />

              <label className="ml-2 text-muted-foreground text-sm" htmlFor="field-required">
                {conditions?.show ? <Trans>Required when visible</Trans> : <Trans>Required Field</Trans>}
              </label>
            </div>
          </FormControl>
          {conditions?.show && (
            <p id={hintId} className="pl-6 text-muted-foreground text-xs leading-5">
              <RuleLink rule="visibility">
                <Trans>Change when this field appears</Trans>
              </RuleLink>
            </p>
          )}
          <FormMessage />
        </FormItem>
      )}
    />
  );
};

export const EditorGenericReadOnlyField = ({
  formControl,
  className,
}: {
  formControl: FormControlType;
  className?: string;
}) => {
  const { watch, setValue } = useFormContext();

  const required = watch('required');
  const conditions = useFieldRules()?.selectedField?.fieldMeta?.conditions;
  const hintId = useId();
  const locked = Boolean(conditions?.show || conditions?.require);

  useEffect(() => {
    if (required) {
      setValue('readOnly', false);
    }
  }, [required]);

  return (
    <FormField
      control={formControl}
      name="readOnly"
      render={({ field }) => (
        <FormItem className={cn('space-y-1', className)}>
          <FormControl>
            <div className="flex items-center">
              <Checkbox
                data-testid="field-form-readOnly"
                id="field-read-only"
                disabled={locked}
                aria-describedby={locked ? hintId : undefined}
                checked={field.value}
                onCheckedChange={field.onChange}
              />

              <label
                className="ml-2 text-muted-foreground text-sm peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
                htmlFor="field-read-only"
              >
                <Trans>Read Only</Trans>
              </label>
            </div>
          </FormControl>
          {locked && (
            <p id={hintId} className="pl-6 text-muted-foreground text-xs leading-5">
              {conditions?.show && conditions.require ? (
                <Trans>
                  Read-only fields can’t have a <RuleLink rule="visibility">visibility rule</RuleLink> or a{' '}
                  <RuleLink rule="requirement">requirement rule</RuleLink>.
                </Trans>
              ) : conditions?.show ? (
                <Trans>
                  Read-only fields can’t have a <RuleLink rule="visibility">visibility rule</RuleLink>.
                </Trans>
              ) : (
                <Trans>
                  Read-only fields can’t have a <RuleLink rule="requirement">requirement rule</RuleLink>.
                </Trans>
              )}
            </p>
          )}
          <FormMessage />
        </FormItem>
      )}
    />
  );
};

/**
 * Toggle to hide the text next to each option of a checkbox or radio field.
 */
export const EditorGenericHideLabelField = ({
  formControl,
  className,
}: {
  formControl: FormControlType;
  className?: string;
}) => {
  return (
    <FormField
      control={formControl}
      name="hideLabel"
      render={({ field }) => (
        <FormItem className={cn('flex items-center space-x-2', className)}>
          <FormControl>
            <div className="flex items-center">
              <Checkbox
                data-testid="field-form-hideLabel"
                id="field-hide-label"
                checked={field.value ?? false}
                onCheckedChange={field.onChange}
              />

              <label className="ml-2 text-muted-foreground text-sm" htmlFor="field-hide-label">
                <Trans>Hide Option Labels</Trans>
              </label>
            </div>
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  );
};

export const EditorGenericLabelField = ({
  formControl,
  className,
}: {
  formControl: FormControlType;
  className?: string;
}) => {
  const { t } = useLingui();

  return (
    <FormField
      control={formControl}
      name="label"
      render={({ field }) => (
        <FormItem className={className}>
          <FormLabel>
            <Trans>Label</Trans>
          </FormLabel>
          <FormControl>
            <Input data-testid="field-form-label" placeholder={t`Field label`} {...field} />
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  );
};
