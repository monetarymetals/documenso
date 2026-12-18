import { useLatestRef } from '@documenso/lib/client-only/hooks/use-latest-ref';
import { useCurrentEnvelopeEditor } from '@documenso/lib/client-only/providers/envelope-editor-provider';
import { useCurrentOrganisation } from '@documenso/lib/client-only/providers/organisation';
import {
  CONTENT_LINE_META_DEFAULT_VALUES,
  DEFAULT_CONTENT_HIGHLIGHT_COLOR,
  DEFAULT_CONTENT_HIGHLIGHT_FILL_OPACITY,
  DEFAULT_CONTENT_STROKE_COLOR,
  EnvelopeContentShapeType,
  EnvelopeContentType,
} from '@documenso/lib/types/envelope-content-meta';
import { resolveLineMetaFromPoints } from '@documenso/lib/universal/content-renderer/content-geometry';
import { CONTENT_IMAGE_DEFAULT_SIZE } from '@documenso/lib/universal/content-renderer/content-image-box';
import { canContentBeChanged } from '@documenso/lib/utils/envelope';
import { resolveEnvelopeContentLimits } from '@documenso/lib/utils/envelope-content';
import { type Rect, type Size, toPercentageBox } from '@documenso/lib/utils/geometry';
import { Alert, AlertDescription } from '@documenso/ui/primitives/alert';
import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Plural, Trans, useLingui } from '@lingui/react/macro';
import { DocumentStatus } from '@prisma/client';
import { type LetterKey, useHotkeys } from '@tanstack/react-hotkeys';
import type { LucideIcon } from 'lucide-react';
import { HighlighterIcon, ImageIcon, ScanLineIcon, SquareIcon, TextIcon } from 'lucide-react';
import { type RefObject, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { match } from 'ts-pattern';
import { buildContentMetaFromBox, drawBox, lineEndpoint } from './canvas/content-drawing';
import type { Offset } from './canvas/field-layout';

const MIN_HEIGHT_PX = 12;
const MIN_WIDTH_PX = 36;

const DEFAULT_HEIGHT_PX = MIN_HEIGHT_PX * 2.5;
const DEFAULT_WIDTH_PX = MIN_WIDTH_PX * 2.5;

export type ContentDragDropItem = {
  key: string;
  type: EnvelopeContentType;
  shape?: EnvelopeContentShapeType;
  icon: LucideIcon;
  name: MessageDescriptor;
  shortcut: LetterKey;
};

export const contentButtonList: ContentDragDropItem[] = [
  {
    key: EnvelopeContentType.TEXT,
    type: EnvelopeContentType.TEXT,
    icon: TextIcon,
    name: msg`Text`,
    shortcut: 'T',
  },
  {
    key: EnvelopeContentType.LINE,
    type: EnvelopeContentType.LINE,
    icon: ScanLineIcon,
    name: msg`Line`,
    shortcut: 'L',
  },
  {
    key: `${EnvelopeContentType.SHAPE}:${EnvelopeContentShapeType.RECTANGLE}`,
    type: EnvelopeContentType.SHAPE,
    shape: EnvelopeContentShapeType.RECTANGLE,
    icon: SquareIcon,
    name: msg`Rectangle`,
    shortcut: 'R',
  },
  {
    key: EnvelopeContentType.HIGHLIGHT,
    type: EnvelopeContentType.HIGHLIGHT,
    icon: HighlighterIcon,
    name: msg`Highlight`,
    shortcut: 'H',
  },
  {
    key: EnvelopeContentType.IMAGE,
    type: EnvelopeContentType.IMAGE,
    icon: ImageIcon,
    name: msg`Image`,
    shortcut: 'I',
  },
];

type EnvelopeEditorContentDragDropProps = {
  selectedEnvelopeItemId: string | null;
  editorRef: RefObject<HTMLDivElement | null>;
};

export const EnvelopeEditorContentDragDrop = ({
  selectedEnvelopeItemId,
  editorRef,
}: EnvelopeEditorContentDragDropProps) => {
  const { envelope, editorContents, setIsPlacingItem, selectedEditorTab } = useCurrentEnvelopeEditor();

  const organisation = useCurrentOrganisation();

  const { t } = useLingui();

  const contentLimits = resolveEnvelopeContentLimits(
    editorContents.localContents.map((content) => content.contentMeta.type),
    organisation.organisationClaim,
  );

  const [selectedContent, setSelectedContent] = useState<ContentDragDropItem | null>(null);

  // Lets the canvas get its selection out of the way of the placement click.
  useLayoutEffect(() => {
    setIsPlacingItem(selectedContent !== null);

    return () => {
      setIsPlacingItem(false);
    };
  }, [selectedContent, setIsPlacingItem]);

  const addContent = useLatestRef(editorContents.addContent);
  const [preview, setPreview] = useState<PlacementPreview | null>(null);
  const canPlace =
    canContentBeChanged(envelope) && !contentLimits.isContentLimitReached && !contentLimits.isImageLimitReached;

  useHotkeys(
    contentButtonList.map((content) => ({
      hotkey: content.shortcut,
      callback: () => {
        setPreview(null);
        setSelectedContent(content);
      },
      options: { requireReset: true },
    })),
    {
      target: editorRef,
      enabled: canPlace && !!selectedEnvelopeItemId && selectedEditorTab === 'contents',
      ignoreInputs: true,
    },
  );

  useLayoutEffect(() => {
    if (!selectedContent || !selectedEnvelopeItemId || !canPlace) {
      return;
    }

    const controller = new AbortController();
    const options = { signal: controller.signal, capture: true };
    const drawingPage = (event: MouseEvent) =>
      event.target instanceof Element ? event.target.closest<HTMLElement>('[data-content-page]') : null;
    let origin: { page: HTMLElement; start: Offset } | undefined;
    let lastMove: MouseEvent | undefined;
    const cancel = () => {
      controller.abort();
      setPreview(null);
      setSelectedContent(null);
    };
    const startDrawing = (event: MouseEvent) => {
      if (event.button !== 0) {
        cancel();
        return;
      }
      const page = drawingPage(event);
      if (!page) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      page.focus({ preventScroll: true });
      const bounds = page.getBoundingClientRect();
      origin = { page, start: { x: event.clientX - bounds.left, y: event.clientY - bounds.top } };
      lastMove = event;
      setPreview(null);
    };

    const placement = (event: MouseEvent, shiftKey: boolean): PlacementPreview | null => {
      const page = origin?.page ?? drawingPage(event);
      if (!page?.isConnected) {
        return null;
      }
      const bounds = page.getBoundingClientRect();
      const pointer = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
      const base = { bounds, page };
      if (origin) {
        const { start } = origin;
        if (Math.hypot(pointer.x - start.x, pointer.y - start.y) >= 4) {
          if (selectedContent.type === EnvelopeContentType.LINE) {
            return { ...base, line: { start, end: lineEndpoint(start, pointer, bounds, shiftKey) } };
          }
          return {
            ...base,
            box: drawBox(start, pointer, bounds, shiftKey && selectedContent.type === EnvelopeContentType.SHAPE),
          };
        }
      }
      const { width, height } = resolveDragBounds(selectedContent, bounds);
      const x = Math.max(0, Math.min(bounds.width - width, pointer.x - width / 2));
      const y = Math.max(0, Math.min(bounds.height - height, pointer.y - height / 2));
      if (selectedContent.type === EnvelopeContentType.LINE) {
        return { ...base, line: { start: { x, y: y + height / 2 }, end: { x: x + width, y: y + height / 2 } } };
      }
      return { ...base, box: { x, y, width, height } };
    };

    const move = (event: MouseEvent) => {
      lastMove = event;
      setPreview(placement(event, event.shiftKey));
    };
    const onKey = (event: KeyboardEvent) => {
      if (origin && contentButtonList.some((item) => item.shortcut === event.key.toUpperCase())) {
        event.stopPropagation();
        return;
      }
      if (event.key === 'Escape') {
        cancel();
      } else if (event.key === 'Shift' && origin && lastMove) {
        setPreview(placement(lastMove, event.shiftKey));
      }
    };
    const finish = (event: MouseEvent) => {
      if (event.button !== 0) {
        return;
      }
      if (origin) {
        event.stopPropagation();
      }
      const result = placement(event, event.shiftKey);
      cancel();
      if (!result) {
        return;
      }
      const { bounds, page } = result;
      const pageNumber = Number(page.dataset.contentPage);
      page.focus({ preventScroll: true });
      const contentMeta =
        'line' in result
          ? resolveLineMetaFromPoints(
              { ...CONTENT_LINE_META_DEFAULT_VALUES, page: pageNumber },
              0,
              0,
              [result.line.start.x, result.line.start.y, result.line.end.x, result.line.end.y],
              bounds.width,
              bounds.height,
            )
          : buildContentMetaFromBox(selectedContent, pageNumber, toPercentageBox(result.box, bounds));
      addContent.current({ envelopeItemId: selectedEnvelopeItemId, contentMeta });
    };
    window.addEventListener('mousedown', startDrawing, options);
    window.addEventListener('mousemove', move, options);
    window.addEventListener('mouseup', finish, options);
    window.addEventListener('keyup', onKey, options);
    window.addEventListener('keydown', onKey, options);
    window.addEventListener('blur', cancel, { signal: controller.signal });
    return () => controller.abort();
  }, [selectedContent, selectedEnvelopeItemId, canPlace, addContent]);

  if (!canContentBeChanged(envelope)) {
    return (
      <Alert variant="warning">
        <AlertDescription className="text-sm">
          {match(envelope.status)
            .with(DocumentStatus.COMPLETED, () => (
              <Trans>This document has been completed, so its content can no longer be changed.</Trans>
            ))
            .with(DocumentStatus.REJECTED, () => (
              <Trans>This document has been rejected, so its content can no longer be changed.</Trans>
            ))
            .otherwise(() => (
              <Trans>Content cannot be changed because the document has already been sent.</Trans>
            ))}
        </AlertDescription>
      </Alert>
    );
  }

  // Only adding is blocked: existing contents stay editable and removable so an
  // envelope which went over its plan limit can be brought back down.
  if (contentLimits.isContentLimitReached || contentLimits.isImageLimitReached) {
    return (
      <Alert variant="warning" data-testid="content-limit-reached-alert">
        <AlertDescription className="text-sm">
          {contentLimits.isContentLimitReached ? (
            <Plural
              value={contentLimits.contentLimit}
              one="This envelope cannot have more than # content. Remove some, or contact support if you need more."
              other="This envelope cannot have more than # contents. Remove some, or contact support if you need more."
            />
          ) : (
            <Plural
              value={contentLimits.imageLimit}
              one="This envelope cannot have more than # image content. Remove some, or contact support if you need more."
              other="This envelope cannot have more than # image contents. Remove some, or contact support if you need more."
            />
          )}
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <>
      <div className="grid grid-cols-2 gap-x-2 gap-y-2.5">
        {contentButtonList.map((content) => (
          <button
            key={content.key}
            type="button"
            onClick={() => setSelectedContent(content)}
            onMouseDown={(event) => {
              if (event.button === 0) {
                setSelectedContent(content);
              }
            }}
            aria-label={t(content.name)}
            aria-keyshortcuts={content.shortcut}
            aria-pressed={selectedContent?.key === content.key}
            data-selected={selectedContent?.key === content.key ? true : undefined}
            className="group flex h-12 min-w-0 cursor-pointer items-center gap-1 rounded-lg border border-border px-2 text-muted-foreground text-sm transition-colors aria-pressed:border-primary aria-pressed:bg-primary/5 aria-pressed:text-foreground"
          >
            <content.icon className="size-4 shrink-0" />
            <span className="truncate font-noto">{t(content.name)}</span>
            <kbd className="ml-auto flex h-5 w-4 shrink-0 items-center justify-center rounded border bg-muted/50 font-mono text-xs group-aria-pressed:bg-background">
              {content.shortcut}
            </kbd>
          </button>
        ))}
      </div>

      {selectedContent && preview && <ContentPreview item={selectedContent} preview={preview} />}
    </>
  );
};

type PlacementPreview = { bounds: DOMRect; page: HTMLElement } & (
  | { line: { start: Offset; end: Offset } }
  | { box: Rect }
);

const ContentPreview = ({ item, preview }: { item: ContentDragDropItem; preview: PlacementPreview }) => {
  const container = preview.page.parentElement;
  if (!container) {
    return null;
  }
  const highlight = item.type === EnvelopeContentType.HIGHLIGHT;
  const placeholder = item.type === EnvelopeContentType.TEXT || item.type === EnvelopeContentType.IMAGE;
  return createPortal(
    <svg
      aria-hidden="true"
      data-testid="content-drawing-preview"
      className="pointer-events-none absolute inset-0 z-20 size-full text-primary"
    >
      {'line' in preview ? (
        <line
          x1={preview.line.start.x}
          y1={preview.line.start.y}
          x2={preview.line.end.x}
          y2={preview.line.end.y}
          stroke={CONTENT_LINE_META_DEFAULT_VALUES.strokeColor}
          strokeWidth={CONTENT_LINE_META_DEFAULT_VALUES.strokeWidth}
        />
      ) : (
        <rect
          {...preview.box}
          stroke={placeholder ? 'currentColor' : highlight ? 'none' : DEFAULT_CONTENT_STROKE_COLOR}
          strokeDasharray={placeholder ? '5 3' : undefined}
          fill={highlight ? DEFAULT_CONTENT_HIGHLIGHT_COLOR : 'none'}
          fillOpacity={DEFAULT_CONTENT_HIGHLIGHT_FILL_OPACITY}
        />
      )}
    </svg>,
    container,
  );
};

const resolveDragBounds = (item: ContentDragDropItem, page: Size) => {
  if (item.type === EnvelopeContentType.IMAGE) {
    return {
      width: (page.width * CONTENT_IMAGE_DEFAULT_SIZE.width) / 100,
      height: (page.height * CONTENT_IMAGE_DEFAULT_SIZE.height) / 100,
    };
  }
  return { width: Math.min(DEFAULT_WIDTH_PX, page.width), height: Math.min(DEFAULT_HEIGHT_PX, page.height) };
};
