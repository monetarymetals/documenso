import {
  CONTENT_META_DEFAULT_VALUES,
  CONTENT_SHAPE_META_DEFAULT_VALUES_BY_SHAPE,
  EnvelopeContentShapeType,
  EnvelopeContentType,
  type TEnvelopeContentMeta,
} from '@documenso/lib/types/envelope-content-meta';
import type { PercentageBox, Size } from '@documenso/lib/utils/geometry';
import type { ContentDragDropItem } from '../envelope-editor-content-drag-drop';
import type { Offset } from './field-layout';

const ANGLE_STEP = (15 * Math.PI) / 180;

export const lineEndpoint = (start: Offset, pointer: Offset, page: Size, snap: boolean): Offset => {
  if (!snap) {
    return {
      x: Math.max(0, Math.min(page.width, pointer.x)),
      y: Math.max(0, Math.min(page.height, pointer.y)),
    };
  }
  const dx = pointer.x - start.x;
  const dy = pointer.y - start.y;
  const angle = Math.round(Math.atan2(dy, dx) / ANGLE_STEP) * ANGLE_STEP;
  const x = Math.cos(angle);
  const y = Math.sin(angle);
  const distanceToEdge = (origin: number, direction: number, size: number) => {
    if (Math.abs(direction) < Number.EPSILON) {
      return Infinity;
    }
    return direction > 0 ? (size - origin) / direction : -origin / direction;
  };
  const length = Math.min(
    Math.hypot(dx, dy),
    distanceToEdge(start.x, x, page.width),
    distanceToEdge(start.y, y, page.height),
  );
  return { x: start.x + length * x, y: start.y + length * y };
};

export const drawBox = (start: Offset, pointer: Offset, page: Size, square: boolean) => {
  let end = lineEndpoint(start, pointer, page, false);
  if (square) {
    const dx = pointer.x - start.x;
    const dy = pointer.y - start.y;
    const side = Math.min(
      Math.max(Math.abs(dx), Math.abs(dy)),
      dx < 0 ? start.x : page.width - start.x,
      dy < 0 ? start.y : page.height - start.y,
    );
    end = { x: start.x + (dx < 0 ? -side : side), y: start.y + (dy < 0 ? -side : side) };
  }
  const width = Math.max(1, Math.abs(end.x - start.x));
  const height = Math.max(1, Math.abs(end.y - start.y));
  return {
    x: Math.min(start.x, end.x, page.width - width),
    y: Math.min(start.y, end.y, page.height - height),
    width,
    height,
  };
};

export const buildContentMetaFromBox = (
  item: ContentDragDropItem,
  page: number,
  box: PercentageBox,
): TEnvelopeContentMeta => {
  const defaultMeta =
    item.type === EnvelopeContentType.SHAPE
      ? CONTENT_SHAPE_META_DEFAULT_VALUES_BY_SHAPE[item.shape ?? EnvelopeContentShapeType.RECTANGLE]
      : CONTENT_META_DEFAULT_VALUES[item.type];
  const meta = { ...structuredClone(defaultMeta), page };
  if (meta.type === EnvelopeContentType.LINE) {
    return { ...meta, x1: box.positionX, y1: box.positionY, x2: box.positionX + box.width, y2: box.positionY };
  }
  return { ...meta, ...box };
};
