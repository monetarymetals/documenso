import type { TLocalContent } from '@documenso/lib/client-only/hooks/use-editor-contents';
import type { TLocalField } from '@documenso/lib/client-only/hooks/use-editor-fields';
import { EnvelopeContentType, getContentRotation } from '@documenso/lib/types/envelope-content-meta';
import type { PercentageBox } from '@documenso/lib/utils/geometry';
import type { EnvelopeCanvas } from './envelope-canvas-types';

type Viewport = EnvelopeCanvas['unscaledViewport'];
type ContentItem = PercentageBox & {
  content: TLocalContent;
  formId: string;
  envelopeItemId: string;
  page: number;
};
export type CanvasItem = TLocalField | ContentItem;

export const isContentItem = (item: CanvasItem): item is ContentItem => 'content' in item;

const contentBounds = (content: TLocalContent, viewport: Viewport): PercentageBox => {
  const meta = content.contentMeta;
  if (meta.type === EnvelopeContentType.LINE) {
    return {
      positionX: Math.min(meta.x1, meta.x2),
      positionY: Math.min(meta.y1, meta.y2),
      width: Math.abs(meta.x2 - meta.x1),
      height: Math.abs(meta.y2 - meta.y1),
    };
  }
  const { positionX, positionY, width, height } = meta;
  const angle = (getContentRotation(meta) * Math.PI) / 180;
  const aspect = viewport.width / viewport.height;
  const horizontal = width * Math.cos(angle);
  const vertical = height * Math.cos(angle);
  const skewX = (-height * Math.sin(angle)) / aspect;
  const skewY = width * Math.sin(angle) * aspect;
  return {
    positionX: positionX + Math.min(0, horizontal) + Math.min(0, skewX),
    positionY: positionY + Math.min(0, vertical) + Math.min(0, skewY),
    width: Math.abs(horizontal) + Math.abs(skewX),
    height: Math.abs(vertical) + Math.abs(skewY),
  };
};

export const contentItem = (content: TLocalContent, viewport: Viewport): ContentItem => ({
  content,
  formId: content.formId,
  envelopeItemId: content.envelopeItemId,
  page: content.contentMeta.page,
  ...contentBounds(content, viewport),
});

export const positionedContent = (item: ContentItem, viewport: Viewport): TLocalContent => {
  const { content, page, envelopeItemId } = item;
  const bounds = contentBounds(content, viewport);
  const dx = item.positionX - bounds.positionX;
  const dy = item.positionY - bounds.positionY;
  const meta = content.contentMeta;
  return {
    ...content,
    envelopeItemId,
    contentMeta:
      meta.type === EnvelopeContentType.LINE
        ? { ...meta, page, x1: meta.x1 + dx, x2: meta.x2 + dx, y1: meta.y1 + dy, y2: meta.y2 + dy }
        : { ...meta, page, positionX: meta.positionX + dx, positionY: meta.positionY + dy },
  };
};
