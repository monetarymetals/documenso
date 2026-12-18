import type { TLocalField } from '@documenso/lib/client-only/hooks/use-editor-fields';
import { getOtherPageNumbers } from '@documenso/lib/client-only/hooks/use-editor-form-array';
import { useCurrentEnvelopeEditor } from '@documenso/lib/client-only/providers/envelope-editor-provider';
import { EDITOR_DUPLICATE_ITEM_OFFSET } from '@documenso/lib/constants/envelope-editor';
import { canFieldTypeBeGrouped } from '@documenso/lib/constants/field-groups';
import { EnvelopeContentType } from '@documenso/lib/types/envelope-content-meta';
import type { resolveEnvelopeContentLimits } from '@documenso/lib/utils/envelope-content';
import { generateFieldGroupId } from '@documenso/lib/utils/field-groups';
import { canRecipientFieldsBeModified } from '@documenso/lib/utils/recipients';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from '@documenso/ui/primitives/context-menu';
import { Dialog, DialogContent, DialogTitle } from '@documenso/ui/primitives/dialog';
import { Trans, useLingui } from '@lingui/react/macro';
import { formatForDisplay, useHotkeys, useKeyHold } from '@tanstack/react-hotkeys';
import Konva from 'konva';
import {
  AlignStartVerticalIcon,
  ClipboardPasteIcon,
  CopyIcon,
  CopyPlusIcon,
  GitBranchIcon,
  GroupIcon,
  KeyboardIcon,
  ScissorsIcon,
  SquareStackIcon,
  TrashIcon,
  UngroupIcon,
  UserCircleIcon,
} from 'lucide-react';
import { type MouseEvent, type RefObject, useEffect, useRef, useState } from 'react';
import { contentButtonList } from '../envelope-editor-content-drag-drop';
import { toggleChoice, useFieldRules } from '../field-rules-provider';
import { type CanvasItem, contentItem, isContentItem, positionedContent } from './canvas-item';
import {
  EnvelopeCanvasActionBar,
  EnvelopeCanvasActionButton,
  EnvelopeCanvasActionButtonGroup,
} from './envelope-canvas-action-bar';
import { EnvelopeCanvasContentActions } from './envelope-canvas-content-actions';
import { EnvelopeCanvasFieldActionButtons } from './envelope-canvas-field-action-buttons';
import type { EnvelopeCanvas } from './envelope-canvas-types';
import { useCanvasSession } from './field-canvas-provider';
import { type Alignment, type Axis, boundOffset, layoutItems, type Offset, translateItems } from './field-layout';
import type { useEnvelopeCanvasContentsLayer } from './use-envelope-canvas-contents-layer';
import type { useEnvelopeCanvasFieldsLayer } from './use-envelope-canvas-fields-layer';
import type { EnvelopeCanvasSelectionApi } from './use-envelope-canvas-selection';
import { getItemAt, useCanvasDrag } from './use-field-drag';

type Props = {
  canvas: EnvelopeCanvas;
  container: RefObject<HTMLDivElement | null>;
  selection: EnvelopeCanvasSelectionApi;
  fields: ReturnType<typeof useEnvelopeCanvasFieldsLayer>;
  contents: ReturnType<typeof useEnvelopeCanvasContentsLayer>;
  limits: ReturnType<typeof resolveEnvelopeContentLimits>;
  draggingAnchor: boolean;
  enabled: boolean;
  itemId: string;
};

const defaultOffset = { x: EDITOR_DUPLICATE_ITEM_OFFSET, y: EDITOR_DUPLICATE_ITEM_OFFSET };

export const EditorCanvas = ({
  canvas,
  container,
  selection,
  fields,
  contents,
  limits,
  draggingAnchor,
  enabled,
  itemId,
}: Props) => {
  const { t } = useLingui();
  const session = useCanvasSession();
  const { envelope, editorFields, editorContents, selectedEditorTab, isPlacingItem } = useCurrentEnvelopeEditor();
  const isContent = selectedEditorTab === 'contents';
  const kind = isContent ? 'content' : 'field';
  const layer = isContent ? contents : fields;
  const history = isContent ? editorContents : editorFields;
  const fieldRules = useFieldRules();
  const rules = isContent ? null : fieldRules;
  const [help, setHelp] = useState(false);
  const pastePoint = useRef<Offset | undefined>(undefined);
  const repeat = useRef<{ ids: string[]; offset: Offset } | null>(null);
  const space = useKeyHold('Space');
  const fieldSelection = fields.getSelectedFields();
  const pageItems = isContent
    ? contents.localPageContents.map((item) => contentItem(item, canvas.unscaledViewport))
    : fields.localPageFields;
  const selectedGroups = isContent ? selection.contentGroups : selection.fieldGroups;
  const selected = isContent
    ? pageItems.filter((item) => selectedGroups.some((group) => group.id() === item.formId))
    : fieldSelection;
  const first = fieldSelection[0];
  const recipients = envelope.recipients.filter((r) => canRecipientFieldsBeModified(r, envelope.fields));
  const writable = (item: CanvasItem) =>
    isContentItem(item) ? isContent : !isContent && recipients.some((r) => r.id === item.recipientId);
  const editable = enabled && !rules?.preview && !rules?.pick && selected.every(writable);
  const showActions = selected.length > 0 && editable;
  const singleContent =
    selected.length === 1 && isContentItem(selected[0])
      ? editorContents.getContentByFormId(selected[0].formId)
      : undefined;
  const canDuplicate = (items: CanvasItem[], copies = 1) => {
    if (!isContent) {
      return true;
    }
    const images = items.filter(
      (item) => isContentItem(item) && item.content.contentMeta.type === EnvelopeContentType.IMAGE,
    ).length;
    return (
      (limits.contentLimit <= 0 || limits.contentCount + items.length * copies <= limits.contentLimit) &&
      (!images || limits.imageLimit <= 0 || limits.imageCount + images * copies <= limits.imageLimit)
    );
  };
  const clipboard = session?.clipboard.current;
  const canPaste = Boolean(clipboard?.length && clipboard.every(writable) && canDuplicate(clipboard));
  const linkedCount = fieldSelection.filter((field) => field.groupId).length;
  const canGroup =
    fieldSelection.length > 1 &&
    canFieldTypeBeGrouped(first.type) &&
    fieldSelection.every(
      (field) => field.type === first.type && field.recipientId === first.recipientId && !field.groupId,
    );

  const focus = () => {
    if (session && session.active.current !== selection.clear) {
      session.active.current?.();
      session.active.current = selection.clear;
    }
    container.current?.focus({ preventScroll: true });
  };

  useEffect(
    () => () => {
      if (session && session.active.current === selection.clear) {
        session.active.current = null;
      }
    },
    [session?.active, selection.clear],
  );

  const setMultiSelection = rules?.setMultiSelection;
  const { fieldGroups, clear: clearSelection } = selection;
  useEffect(() => {
    if (!enabled || !setMultiSelection || fieldGroups.length < 2) {
      return;
    }
    const current = { ids: fieldGroups.map((group) => group.id()), clear: clearSelection };
    setMultiSelection(current);
    return () => setMultiSelection((previous) => (previous === current ? undefined : previous));
  }, [enabled, fieldGroups, clearSelection, setMultiSelection]);

  const destination = rules?.destination;
  useEffect(() => {
    const parent = session?.scrollParent.current;
    const page = container.current;
    if (
      !enabled ||
      !page ||
      !parent ||
      !destination ||
      destination.page !== canvas.pageNumber ||
      destination.envelopeItemId !== itemId
    ) {
      return;
    }
    const bounds = page.getBoundingClientRect();
    const viewport = parent.getBoundingClientRect();
    const x = bounds.left + (destination.positionX * bounds.width) / 100;
    const y = bounds.top + (destination.positionY * bounds.height) / 100;
    const width = (destination.width * bounds.width) / 100;
    const height = (destination.height * bounds.height) / 100;
    const left =
      x < viewport.left || x + width > viewport.right ? x + width / 2 - viewport.left - viewport.width / 2 : 0;
    const top =
      y < viewport.top || y + height > viewport.bottom ? y + height / 2 - viewport.top - viewport.height / 2 : 0;
    parent.scrollBy({ top, left, behavior: 'instant' });
    focus();
    editorFields.setSelectedField(destination.formId);
    rules?.setDestination(undefined);
  }, [destination, enabled, canvas.pageNumber, itemId]);

  const place = (items: CanvasItem[], copy: boolean, acrossPages = false): string[] => {
    if (!items.length || !items.every(writable) || (copy && !canDuplicate(items))) {
      return [];
    }
    if (items.every(isContentItem)) {
      const placed = editorContents.placeContents(
        items.map((item) => positionedContent(item, canvas.unscaledViewport)),
        copy,
      );
      if (copy || acrossPages) {
        contents.selectAfterMove(placed);
      }
      return placed.map((item) => item.formId);
    }
    const moved = items.filter((item): item is TLocalField => !isContentItem(item));
    if (copy) {
      return fields.duplicate(moved);
    }
    if (acrossPages) {
      fields.selectAfterMove(moved);
    }
    editorFields.updateFieldsByFormId(
      moved.map(({ formId, page, positionX, positionY }) => ({ formId, updates: { page, positionX, positionY } })),
    );
    return [];
  };

  const applyOffset = (items: CanvasItem[], delta: Offset, copy: boolean) => {
    if (!items.length) {
      return;
    }
    const offset = boundOffset(items, delta);
    const ids = place(translateItems(items, offset), copy);
    repeat.current = copy && ids.length ? { ids, offset } : null;
  };

  const otherPages = showActions ? getOtherPageNumbers(canvas.pageNumber) : [];
  const duplicateOnAllPages = () => {
    if (!isContent) {
      fields.duplicateSelectedOnAllPages();
      return;
    }
    if (!otherPages.length || !canDuplicate(selected, otherPages.length)) {
      return;
    }
    const items = selected.filter(isContentItem);
    editorContents.placeContents(
      otherPages.flatMap((page) => items.map((item) => positionedContent({ ...item, page }, canvas.unscaledViewport))),
      true,
    );
    selection.clear();
  };

  const duplicate = () => {
    const last = repeat.current;
    const same =
      last && last.ids.length === selected.length && selected.every((field) => last.ids.includes(field.formId));
    applyOffset(selected, same ? last.offset : defaultOffset, true);
    focus();
  };

  const copy = () => {
    if (session && selected.length) {
      session.clipboard.current = structuredClone(selected);
      pastePoint.current = undefined;
    }
  };

  const cut = () => {
    if (!session || !showActions) {
      return;
    }
    copy();
    layer.deleteSelected();
  };

  const paste = (at?: Offset) => {
    const source = session?.clipboard.current;
    if (!source?.length || !source.every(writable) || !canDuplicate(source)) {
      return;
    }
    const samePage = source[0].page === canvas.pageNumber && source[0].envelopeItemId === itemId;
    const items = source.map((field) => ({ ...field, page: canvas.pageNumber, envelopeItemId: itemId }));
    const offset = at
      ? { x: at.x - Math.min(...items.map((f) => f.positionX)), y: at.y - Math.min(...items.map((f) => f.positionY)) }
      : samePage
        ? defaultOffset
        : { x: 0, y: 0 };
    applyOffset(items, offset, true);
    pastePoint.current = undefined;
    repeat.current = null;
  };

  const group = (groupId: string | null) => {
    editorFields.updateFieldsByFormId(fieldSelection.map(({ formId }) => ({ formId, updates: { groupId } })));
  };
  const align = (axis: Axis, alignment: Alignment) => {
    const positions = new Map(layoutItems(selected, axis, alignment).map(({ formId, updates }) => [formId, updates]));
    place(
      selected.map((item) => ({ ...item, ...positions.get(item.formId) })),
      false,
    );
  };
  const clear = () => {
    layer.clearPending();
    selection.clear();
    repeat.current = null;
  };
  const nudge = (x: number, y: number) => {
    applyOffset(
      selected,
      { x: (100 * x) / canvas.unscaledViewport.width, y: (100 * y) / canvas.unscaledViewport.height },
      false,
    );
  };
  useHotkeys(
    [
      { hotkey: 'Mod+D', callback: duplicate },
      { hotkey: 'Mod+X', callback: cut },
      { hotkey: 'Mod+C', callback: copy },
      { hotkey: 'Mod+V', callback: () => paste(pastePoint.current) },
      {
        hotkey: 'Mod+Z',
        callback: () => {
          clear();
          history.undo();
        },
      },
      {
        hotkey: 'Mod+Shift+Z',
        callback: () => {
          clear();
          history.redo();
        },
      },
      { hotkey: 'Delete', callback: layer.deleteSelected },
      { hotkey: 'Backspace', callback: layer.deleteSelected },
      { hotkey: 'Escape', callback: clear },
      { hotkey: '?', callback: () => setHelp(true) },
      { hotkey: 'Space', callback: () => {} },
      { hotkey: 'ArrowLeft', callback: () => nudge(-1, 0) },
      { hotkey: 'ArrowRight', callback: () => nudge(1, 0) },
      { hotkey: 'ArrowUp', callback: () => nudge(0, -1) },
      { hotkey: 'ArrowDown', callback: () => nudge(0, 1) },
      { hotkey: 'Shift+ArrowLeft', callback: () => nudge(-10, 0) },
      { hotkey: 'Shift+ArrowRight', callback: () => nudge(10, 0) },
      { hotkey: 'Shift+ArrowUp', callback: () => nudge(0, -10) },
      { hotkey: 'Shift+ArrowDown', callback: () => nudge(0, 10) },
    ],
    { target: container, enabled: editable && !selection.isTransforming && !help, preventDefault: true },
  );

  useEffect(() => {
    const element = container.current;
    if (!session || !element || !enabled) {
      return;
    }
    const pages = session.pages.current;
    pages.set(element, {
      canvas,
      receive: (items, copy) => {
        if (!items.every(writable)) {
          return;
        }
        focus();
        pastePoint.current = undefined;
        repeat.current = null;
        place(items, copy, true);
      },
    });
    return () => {
      pages.delete(element);
    };
  });

  const startDrag = useCanvasDrag({ canvas, selection, kind, pageItems, commit: applyOffset });
  const rememberPoint = (event: MouseEvent) => {
    const box = event.currentTarget.getBoundingClientRect();
    pastePoint.current = {
      x: (100 * (event.clientX - box.left)) / box.width,
      y: (100 * (event.clientY - box.top)) / box.height,
    };
  };

  const onMouseDown = (event: MouseEvent) => {
    if (!enabled) {
      return;
    }
    if (rules?.pick || rules?.preview) {
      event.preventDefault();
      event.stopPropagation();
      const stage = canvas.stage.current;
      stage?.setPointersPositions(event.nativeEvent);
      const pos = stage?.getPointerPosition();
      const hit = pos && stage?.getIntersection(pos);
      const id = hit?.findAncestor('.field-group', true)?.id();
      if (!id) {
        return;
      }
      if (rules.pick) {
        const source = editorFields.getFieldByFormId(id);
        if (source && rules.pick.accept(source)) {
          rules.pick.choose(source);
          rules.setPick(undefined);
        }
        return;
      }
      const f = rules.preview?.find((item) => item.formId === id);
      if (!f) {
        return;
      }
      const option =
        hit?.findAncestor('.field-option', true)?.getAttr('optionIndex') ??
        hit?.getAttr('internalCheckboxIndex') ??
        hit?.getAttr('internalRadioIndex');
      if (typeof option === 'number' && (f.type === 'CHECKBOX' || f.type === 'RADIO')) {
        const value =
          f.type === 'CHECKBOX'
            ? toggleChoice(f.customText, option)
            : f.customText === String(option)
              ? ''
              : String(option);
        rules.answer(id, value);
      }
      const row = document.getElementById(`preview-${id}`);
      row?.scrollIntoView({ block: 'nearest' });
      row?.querySelector<HTMLElement>('input,[role="combobox"],[role="checkbox"]')?.focus({ preventScroll: true });
      return;
    }
    focus();
    if (event.button !== 0) {
      event.stopPropagation();
      return;
    }
    const scroll = session?.scrollParent.current;
    if (space && scroll) {
      event.preventDefault();
      event.stopPropagation();
      const controller = new AbortController();
      const options = { signal: controller.signal };
      const left = scroll.scrollLeft,
        top = scroll.scrollTop;
      window.addEventListener(
        'mousemove',
        (e) => scroll.scrollTo(left + event.clientX - e.clientX, top + event.clientY - e.clientY),
        options,
      );
      const stop = () => controller.abort();
      window.addEventListener('mouseup', stop, options);
      window.addEventListener('blur', stop, options);
      return;
    }
    const target = getItemAt(canvas, event, kind);
    if (!target) {
      rememberPoint(event);
    } else {
      pastePoint.current = undefined;
      layer.clearPending();
      startDrag(event, target);
    }
  };
  const onContext = (event: MouseEvent) => {
    if (!enabled) {
      return;
    }
    focus();
    const hit = getItemAt(canvas, event, kind);
    const pointer = canvas.stage.current?.getPointerPosition();
    const node =
      hit ??
      selectedGroups.find(
        (group) =>
          group.draggable() &&
          !group.findOne('.field-option') &&
          pointer &&
          Konva.Util.haveIntersection(group.getClientRect(), { ...pointer, width: 0, height: 0 }),
      );
    layer.clearPending();
    if (!node) {
      clear();
    } else if (!selection.isSelected(node)) {
      selection.select(kind, [node]);
    }
    rememberPoint(event);
  };

  return (
    <>
      {selection.selection?.kind === 'content' && (
        <EnvelopeCanvasActionBar nodes={selection.contentGroups} hidden={selection.isTransforming || draggingAnchor}>
          <EnvelopeCanvasActionButtonGroup>
            {singleContent && <EnvelopeCanvasContentActions content={singleContent} />}
            {canDuplicate(selected) && (
              <EnvelopeCanvasActionButton title={t`Duplicate`} icon={CopyPlusIcon} onClick={duplicate} />
            )}
            <EnvelopeCanvasActionButton
              title={t`Remove`}
              icon={TrashIcon}
              onClick={() => {
                contents.deleteSelected();
                focus();
              }}
            />
          </EnvelopeCanvasActionButtonGroup>
        </EnvelopeCanvasActionBar>
      )}
      {selection.selection?.kind === 'field' && (
        <EnvelopeCanvasActionBar nodes={selection.fieldGroups} hidden={selection.isTransforming}>
          <EnvelopeCanvasFieldActionButtons
            selectedFieldFormIds={selection.fieldGroups.map((g) => g.id())}
            onDuplicate={duplicate}
            onDuplicateOnAllPages={fields.duplicateSelectedOnAllPages}
            onDelete={() => {
              layer.deleteSelected();
              focus();
            }}
            onChangeRecipient={fields.changeSelectedRecipient}
            onChangeFieldType={fields.changeSelectedType}
          />
        </EnvelopeCanvasActionBar>
      )}
      <ContextMenu>
        <ContextMenuTrigger asChild disabled={!enabled || !!rules?.preview || !!rules?.pick}>
          <div
            className="konva-container absolute inset-0 z-10 w-full focus-visible:ring-2 focus-visible:ring-primary/50"
            style={{
              cursor:
                rules?.pick || (isContent && isPlacingItem)
                  ? 'crosshair'
                  : rules?.preview
                    ? 'pointer'
                    : space
                      ? 'grab'
                      : undefined,
            }}
            ref={container}
            role="application"
            data-content-page={isContent && isPlacingItem ? canvas.pageNumber : undefined}
            aria-label={isContent ? t`Contents, page ${canvas.pageNumber}` : t`Form fields, page ${canvas.pageNumber}`}
            tabIndex={enabled ? 0 : -1}
            onMouseDownCapture={onMouseDown}
            onContextMenu={onContext}
          />
        </ContextMenuTrigger>
        <ContextMenuContent
          className="w-60 [&_svg]:mr-2 [&_svg]:size-4"
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            focus();
          }}
        >
          {showActions && (
            <>
              <ContextMenuItem onSelect={cut}>
                <ScissorsIcon />
                <Trans>Cut</Trans>
                <ContextMenuShortcut>{formatForDisplay('Mod+X')}</ContextMenuShortcut>
              </ContextMenuItem>
              <ContextMenuItem onSelect={copy}>
                <CopyIcon />
                <Trans>Copy</Trans>
                <ContextMenuShortcut>{formatForDisplay('Mod+C')}</ContextMenuShortcut>
              </ContextMenuItem>
              <ContextMenuItem disabled={!canDuplicate(selected)} onSelect={duplicate}>
                <CopyPlusIcon />
                <Trans>Duplicate</Trans>
                <ContextMenuShortcut>{formatForDisplay('Mod+D')}</ContextMenuShortcut>
              </ContextMenuItem>
              <ContextMenuItem
                disabled={!otherPages.length || !canDuplicate(selected, otherPages.length)}
                onSelect={duplicateOnAllPages}
              >
                <SquareStackIcon />
                <Trans>Duplicate on all pages</Trans>
              </ContextMenuItem>
              {!isContent && (
                <>
                  <ContextMenuItem onSelect={() => rules?.open('edit', fieldSelection)}>
                    <GitBranchIcon />
                    <Trans>Field rules</Trans>
                  </ContextMenuItem>
                  <ContextMenuSeparator />
                  <ContextMenuSub>
                    <ContextMenuSubTrigger>
                      <UserCircleIcon />
                      <Trans>Change Recipient</Trans>
                    </ContextMenuSubTrigger>
                    <ContextMenuSubContent>
                      {recipients.map((r, i) => (
                        <ContextMenuItem key={r.id} onSelect={() => fields.changeSelectedRecipient(r.id)}>
                          {r.name || r.email || t`Recipient ${i + 1}`}
                        </ContextMenuItem>
                      ))}
                    </ContextMenuSubContent>
                  </ContextMenuSub>
                </>
              )}
              {selected.length > 1 && (
                <ContextMenuSub>
                  <ContextMenuSubTrigger>
                    <AlignStartVerticalIcon />
                    <Trans>Align and distribute</Trans>
                  </ContextMenuSubTrigger>
                  <ContextMenuSubContent>
                    <ContextMenuItem onSelect={() => align('x', 'start')}>
                      <Trans>Align left</Trans>
                    </ContextMenuItem>
                    <ContextMenuItem onSelect={() => align('x', 'center')}>
                      <Trans>Align horizontal centers</Trans>
                    </ContextMenuItem>
                    <ContextMenuItem onSelect={() => align('x', 'end')}>
                      <Trans>Align right</Trans>
                    </ContextMenuItem>
                    <ContextMenuSeparator />
                    <ContextMenuItem onSelect={() => align('y', 'start')}>
                      <Trans>Align top</Trans>
                    </ContextMenuItem>
                    <ContextMenuItem onSelect={() => align('y', 'center')}>
                      <Trans>Align vertical centers</Trans>
                    </ContextMenuItem>
                    <ContextMenuItem onSelect={() => align('y', 'end')}>
                      <Trans>Align bottom</Trans>
                    </ContextMenuItem>
                    <ContextMenuSeparator />
                    <ContextMenuItem disabled={selected.length < 3} onSelect={() => align('x', 'distribute')}>
                      <Trans>Distribute horizontally</Trans>
                    </ContextMenuItem>
                    <ContextMenuItem disabled={selected.length < 3} onSelect={() => align('y', 'distribute')}>
                      <Trans>Distribute vertically</Trans>
                    </ContextMenuItem>
                  </ContextMenuSubContent>
                </ContextMenuSub>
              )}
              {canGroup && (
                <ContextMenuItem
                  onSelect={() => group(generateFieldGroupId(editorFields.localFields.map((f) => f.groupId ?? '')))}
                >
                  <GroupIcon />
                  <Trans>Group fields</Trans>
                </ContextMenuItem>
              )}
              {linkedCount > 0 && (
                <ContextMenuItem onSelect={() => group(null)}>
                  <UngroupIcon />
                  {linkedCount === selected.length ? (
                    <Trans>Ungroup fields</Trans>
                  ) : (
                    <Trans>Ungroup linked fields ({linkedCount})</Trans>
                  )}
                </ContextMenuItem>
              )}
              <ContextMenuSeparator />
              <ContextMenuItem className="text-destructive" onSelect={layer.deleteSelected}>
                <TrashIcon />
                <Trans>Delete</Trans>
                <ContextMenuShortcut>⌫</ContextMenuShortcut>
              </ContextMenuItem>
            </>
          )}
          {canPaste && (
            <ContextMenuItem onSelect={() => paste(pastePoint.current)}>
              <ClipboardPasteIcon />
              <Trans>Paste here</Trans>
            </ContextMenuItem>
          )}
          {(showActions || canPaste) && <ContextMenuSeparator />}
          <ContextMenuItem onSelect={() => setHelp(true)}>
            <KeyboardIcon />
            <Trans>Keyboard shortcuts</Trans>
            <ContextMenuShortcut>?</ContextMenuShortcut>
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
      <Dialog open={help} onOpenChange={setHelp}>
        <DialogContent className="max-h-[85vh] max-w-md overflow-y-auto">
          <DialogTitle>{isContent ? <Trans>Content shortcuts</Trans> : <Trans>Field shortcuts</Trans>}</DialogTitle>
          <dl className="grid grid-cols-[1fr_auto] items-center gap-3 text-sm">
            {[
              ...(isContent ? contentButtonList.map((content) => [t(content.name), content.shortcut]) : []),
              [t`Add to selection`, t`Shift + click`],
              [t`Lock direction`, t`Shift + drag`],
              [t`Drag a copy`, t`Alt / Option + drag`],
              [t`Repeat duplicate`, formatForDisplay('Mod+D')],
              [
                t`Cut / copy / paste`,
                [formatForDisplay('Mod+X'), formatForDisplay('Mod+C'), formatForDisplay('Mod+V')].join(' / '),
              ],
              [t`Nudge / large nudge`, t`Arrows / Shift + arrows`],
              [t`Undo / redo`, [formatForDisplay('Mod+Z'), formatForDisplay('Mod+Shift+Z')].join(' / ')],
              [t`Pan`, t`Space + drag`],
              [t`Cancel or deselect`, 'Esc'],
              [t`Delete`, t`Delete / Backspace`],
            ].map(([label, keys]) => (
              <div className="contents" key={label}>
                <dt>{label}</dt>
                <dd className="text-right">
                  <kbd className="rounded border bg-muted px-1.5 py-0.5 text-xs">{keys}</kbd>
                </dd>
              </div>
            ))}
          </dl>
        </DialogContent>
      </Dialog>
    </>
  );
};
