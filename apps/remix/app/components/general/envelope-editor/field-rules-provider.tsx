import type { TLocalField } from '@documenso/lib/client-only/hooks/use-editor-fields';
import { useCurrentEnvelopeEditor } from '@documenso/lib/client-only/providers/envelope-editor-provider';
import { conditionalTypes, effectiveFields, getOptions } from '@documenso/lib/utils/field-conditions';
import { parseCheckboxCustomText } from '@documenso/lib/utils/fields';
import { createContext, type ReactNode, useContext, useMemo, useState } from 'react';

export const fieldKey = (f: TLocalField) => f.fieldMeta?.conditions?.key ?? f.formId;
export const fieldName = (f: TLocalField) =>
  f.fieldMeta?.conditions?.name ||
  f.externalId ||
  f.fieldMeta?.label ||
  getOptions(f)[0]?.label ||
  `${f.type.toLowerCase()} · ${Math.round(f.positionX)}%, ${Math.round(f.positionY)}%`;
export const supportsRules = (field: TLocalField) =>
  conditionalTypes.includes(field.type) && !field.fieldMeta?.readOnly;
export const toggleChoice = (value: string, index: number) => {
  const selected = parseCheckboxCustomText(value);
  const next = selected.includes(index)
    ? selected.filter((i) => i !== index)
    : [...selected, index].sort((a, b) => a - b);
  return next.length ? JSON.stringify(next) : '';
};
type NewCondition = { source?: TLocalField; effect: 'show' | 'require' };
type PickSource = {
  effect?: NewCondition['effect'];
  accept: (field: TLocalField) => boolean;
  choose: (field: TLocalField) => void;
};
type MultiSelection = { ids: string[]; clear: () => void };
type View = 'edit' | 'visibility' | 'requirement' | 'list' | 'test' | null;
const useRulesState = () => {
  const { editorFields } = useCurrentEnvelopeEditor();
  const [multiSelection, setMultiSelection] = useState<MultiSelection>();
  const [view, setView] = useState<View>(null);
  const [ids, setIds] = useState<string[]>([]);
  const [destination, setDestination] = useState<TLocalField>();
  const [fromList, setFromList] = useState(false);
  const [addition, setAddition] = useState<NewCondition>();
  const [pick, setPick] = useState<PickSource>();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const fields = editorFields.localFields;
  const preview = useMemo(() => {
    if (view !== 'test') {
      return;
    }
    return effectiveFields(
      fields
        .filter((f) => f.recipientId === editorFields.selectedRecipient?.id)
        .map((f) => {
          const m = f.fieldMeta;
          let initial = '';
          if (m?.type === 'radio') {
            const i = m.values?.findIndex((v) => v.checked) ?? -1;
            initial = i < 0 ? '' : String(i);
          }
          if (m?.type === 'checkbox') {
            const vals = m.values?.flatMap((v, i) => (v.checked ? [i] : [])) ?? [];
            initial = vals.length ? JSON.stringify(vals) : '';
          }
          if (m?.type === 'text') {
            initial = m.text ?? '';
          }
          if (m?.type === 'number') {
            initial = m.value ?? '';
          }
          if (m?.type === 'dropdown') {
            initial = m.defaultValue ?? '';
          }
          const customText = answers[f.formId] ?? initial;
          return { ...f, customText, inserted: !!customText.trim() };
        }),
    );
  }, [answers, fields, view, editorFields.selectedRecipient?.id]);
  const answer = (id: string, value: string) => setAnswers((old) => ({ ...old, [id]: value }));
  const open = (mode: View, targets: TLocalField[] = [], condition?: NewCondition) => {
    setDestination(undefined);
    setFromList(view === 'list' && (mode === 'edit' || mode === 'visibility' || mode === 'requirement'));
    setAddition(condition);
    setPick(undefined);
    setIds(targets.map((f) => f.formId));
    if (mode === 'test') {
      multiSelection?.clear();
      editorFields.setSelectedField(null);
      setAnswers({});
    }
    setView(mode);
  };
  const targets = ids.flatMap((id) => fields.filter((f) => f.formId === id));
  const finish = () => open(fromList ? 'list' : null);
  return {
    view,
    selectedField: editorFields.selectedField,
    multiSelection,
    setMultiSelection,
    open,
    finish,
    destination,
    setDestination,
    addition,
    pick,
    setPick,
    preview,
    answer,
    reset: () => setAnswers({}),
    targets,
  };
};
const RulesContext = createContext<ReturnType<typeof useRulesState> | null>(null);
export const RulesProvider = ({ children }: { children: ReactNode }) => (
  <RulesContext.Provider value={useRulesState()}>{children}</RulesContext.Provider>
);
export const useFieldRules = () => useContext(RulesContext);
