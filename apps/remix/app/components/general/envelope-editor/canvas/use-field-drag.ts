import { useCurrentEnvelopeEditor } from '@documenso/lib/client-only/providers/envelope-editor-provider';
import { layoutOptions } from '@documenso/lib/universal/field-renderer/option-layout';
import Konva from 'konva';
import { type MouseEvent, useEffect, useRef } from 'react';
import { type CanvasItem, isContentItem } from './canvas-item';
import type { EnvelopeCanvas } from './envelope-canvas-types';
import { ENVELOPE_CANVAS_GROUP_NAMES, type EnvelopeCanvasSelectionKind } from './envelope-canvas-types';
import { type DropPage, useCanvasSession } from './field-canvas-provider';
import { boundOffset, type Offset, snapAxis, translateItems } from './field-layout';
import type { EnvelopeCanvasSelectionApi } from './use-envelope-canvas-selection';

export const getItemAt = (canvas: EnvelopeCanvas, event: MouseEvent, kind: EnvelopeCanvasSelectionKind) => {
  const stage = canvas.stage.current;
  if (!stage) {
    return;
  }
  stage.setPointersPositions(event.nativeEvent);
  const point = stage.getPointerPosition();
  const node = point && stage.getIntersection(point)?.findAncestor(`.${ENVELOPE_CANVAS_GROUP_NAMES[kind]}`, true);
  return node instanceof Konva.Group && node.draggable() ? node : undefined;
};

type DragOptions = {
  canvas: EnvelopeCanvas;
  selection: EnvelopeCanvasSelectionApi;
  kind: EnvelopeCanvasSelectionKind;
  pageItems: CanvasItem[];
  commit: (items: CanvasItem[], offset: Offset, copy: boolean) => void;
};

export const useCanvasDrag = ({ canvas, selection, kind, pageItems, commit }: DragOptions) => {
  const session = useCanvasSession();
  const { editorFields } = useCurrentEnvelopeEditor();
  const selected = kind === 'field' ? selection.fieldGroups : selection.contentGroups;
  const cancel = useRef<(() => void) | null>(null);
  useEffect(() => () => cancel.current?.(), [canvas.scale, canvas.pageNumber, kind]);

  return (event: MouseEvent, target: Konva.Group) => {
    const layer = canvas.pageLayer.current;
    if (!layer) {
      return;
    }
    event.stopPropagation();
    event.preventDefault();
    const groups = selection.isSelected(target) ? selected : [target];
    const ids = new Set(groups.map((group) => group.id()));
    const items = pageItems.filter((field) => ids.has(field.formId));
    if (!items.length || groups.some((group) => !group.draggable())) {
      return;
    }

    const field = items[0];
    const meta = isContentItem(field) ? null : field.fieldMeta;
    const freeform =
      items.length === 1 && (meta?.type === 'radio' || meta?.type === 'checkbox') && meta.optionLayout?.freeform
        ? meta
        : null;
    const point = canvas.stage.current?.getPointerPosition();
    const optionId =
      freeform && point ? canvas.stage.current?.getIntersection(point)?.findAncestor('.field-option')?.id() : null;
    let option: Konva.Group | undefined;
    let origin: Offset | undefined;
    let movingOption = false;
    const others = pageItems.filter((field) => !ids.has(field.formId));
    const { width, height } = canvas.unscaledViewport;
    const { scale } = canvas;
    const start = { x: event.clientX, y: event.clientY };
    const source = canvas.stage.current?.container();
    if (!source) {
      return;
    }
    const sourceBox = source.getBoundingClientRect();
    const grab = { x: (start.x - sourceBox.left) / sourceBox.width, y: (start.y - sourceBox.top) / sourceBox.height };
    let pointer = start;
    let destination: DropPage | undefined;
    let frame = 0;
    let valid = false;
    let offset = { x: 0, y: 0 };
    let dragging = false;
    const controller = new AbortController();
    const options = { signal: controller.signal, capture: true };
    const origins = groups.map((group) => ({ group, x: group.x(), y: group.y() }));
    const preview = new Konva.Group({ listening: false });
    const ghosts = new Konva.Group({ listening: false });
    const guides = new Konva.Group({ listening: false });
    preview.add(ghosts, guides);

    const render = (modifiers: KeyboardEvent | globalThis.MouseEvent) => {
      const scroll = session?.scrollParent.current;
      const scrollBox = scroll?.getBoundingClientRect();
      if (scroll && scrollBox && !frame && dragging && pointer.x >= scrollBox.left && pointer.x <= scrollBox.right) {
        const speed = pointer.y < scrollBox.top + 42 ? -12 : pointer.y > scrollBox.bottom - 42 ? 12 : 0;
        if (speed) {
          frame = requestAnimationFrame(() => {
            frame = 0;
            const before = scroll.scrollTop;
            scroll.scrollTop += speed;
            if (before !== scroll.scrollTop) {
              render(modifiers);
            }
          });
        }
      }
      const current = source.getBoundingClientRect();
      const dx = pointer.x - current.left - grab.x * current.width;
      const dy = pointer.y - current.top - grab.y * current.height;
      if (!dragging) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 3) {
          return;
        }
        dragging = true;
        if (optionId) {
          option = target.findOne<Konva.Group>(`#${optionId}`);
          origin = option?.position();
        }
        if (!selection.isSelected(target)) {
          selection.select(kind, [target]);
        }
        selection.setIsTransforming(true);
        for (const { group } of origins) {
          const rect = group.getClientRect({ relativeTo: layer });
          ghosts.add(new Konva.Image({ image: group.toCanvas({ pixelRatio: 1 }), ...rect }));
        }
        layer.add(preview);
      }

      const hovered = document
        .elementsFromPoint(pointer.x, pointer.y)
        .find((el) => el instanceof HTMLDivElement && session?.pages.current.has(el));
      destination =
        hovered instanceof HTMLDivElement && hovered !== source ? session?.pages.current.get(hovered) : undefined;
      valid = hovered === source || Boolean(destination);
      guides.destroyChildren();
      const lockX = modifiers.shiftKey && Math.abs(dy) > Math.abs(dx);
      const lockY = modifiers.shiftKey && !lockX;
      movingOption = Boolean(option && !modifiers.altKey);
      if (option && origin) {
        option.position(origin);
        if (movingOption) {
          valid = hovered === source;
          preview.hide();
          target.position({ x: origins[0].x, y: origins[0].y });
          offset = { x: lockX ? 0 : dx / scale, y: lockY ? 0 : dy / scale };
          if (valid) {
            option.position({ x: origin.x + offset.x, y: origin.y + offset.y });
          }
          return;
        }
      }
      if (!valid || destination) {
        for (const { group, x, y } of origins) {
          group.position({ x, y });
        }
        preview.hide();
        const targetLayer = destination?.canvas.pageLayer.current;
        if (!destination || !targetLayer || !hovered) {
          valid = false;
          return;
        }
        const rect = hovered.getBoundingClientRect();
        const target = destination.canvas.unscaledViewport;
        offset = boundOffset(items, {
          x: modifiers.shiftKey ? 0 : 100 * ((pointer.x - rect.left) / rect.width - grab.x),
          y: 100 * ((pointer.y - rect.top) / rect.height - grab.y),
        });
        preview.moveTo(targetLayer);
        preview.setAttrs({
          visible: true,
          x: (offset.x * target.width) / 100,
          y: (offset.y * target.height) / 100,
          scaleX: target.width / width,
          scaleY: target.height / height,
          opacity: 0.85,
        });
        ghosts.show();
        return;
      }
      preview.moveTo(layer);
      preview.setAttrs({ visible: true, x: 0, y: 0, scaleX: 1, scaleY: 1, opacity: 1 });
      const targets = modifiers.altKey ? pageItems : others;
      const movement = { x: lockX ? 0 : (100 * dx) / (width * scale), y: lockY ? 0 : (100 * dy) / (height * scale) };
      const x = lockX ? { delta: 0, guides: [] } : snapAxis(items, targets, 'x', movement, 400 / (width * scale));
      const y = lockY ? { delta: 0, guides: [] } : snapAxis(items, targets, 'y', movement, 400 / (height * scale));
      offset = boundOffset(items, { x: x.delta, y: y.delta });
      ghosts.visible(modifiers.altKey);
      const draw = (lines: number[], vertical: boolean) => {
        for (const line of lines) {
          const px = (line * (vertical ? width : height)) / 100;
          guides.add(
            new Konva.Line({
              points: vertical ? [px, 0, px, height] : [0, px, width, px],
              stroke: lines.length > 1 ? '#db2777' : '#2563eb',
              strokeWidth: 1,
              strokeScaleEnabled: false,
              dash: [5 / scale, 3 / scale],
            }),
          );
        }
      };
      if (offset.x === x.delta) {
        draw(x.guides, true);
      }
      if (offset.y === y.delta) {
        draw(y.guides, false);
      }
      for (const { group, x, y } of origins) {
        group.position({ x: x + (offset.x * width) / 100, y: y + (offset.y * height) / 100 });
      }
      preview.moveToTop();
      layer.batchDraw();
    };

    const finish = () => {
      cancelAnimationFrame(frame);
      controller.abort();
      cancel.current = null;
      preview.destroy();
      if (option && origin) {
        option.position(origin);
      }
      if (dragging) {
        for (const { group, x, y } of origins) {
          group.position({ x, y });
        }
        selection.setIsTransforming(false);
        layer.batchDraw();
      }
    };

    cancel.current = finish;
    window.addEventListener('blur', finish, options);
    window.addEventListener(
      'mousemove',
      (e) => {
        pointer = { x: e.clientX, y: e.clientY };
        render(e);
      },
      options,
    );
    const onModifier = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        finish();
      } else if (e.key === 'Alt' || e.key === 'Shift') {
        render(e);
      }
    };
    window.addEventListener('keydown', onModifier, options);
    window.addEventListener('keyup', onModifier, options);
    window.addEventListener(
      'mouseup',
      (e) => {
        if (e.button !== 0) {
          return;
        }
        pointer = { x: e.clientX, y: e.clientY };
        render(e);
        finish();
        if (!dragging) {
          if (e.shiftKey) {
            selection.toggle(kind, target);
          } else {
            selection.select(kind, [target]);
          }
        } else if (!isContentItem(field) && movingOption && freeform && option) {
          if (valid) {
            const updates = layoutOptions(field, freeform, canvas.unscaledViewport, {
              index: Number(option.getAttr('optionIndex')),
              delta: offset,
            });
            editorFields.updateFieldByFormId(field.formId, updates);
          }
        } else if (valid && destination) {
          const page = destination.canvas.pageNumber;
          selection.clear();
          destination.receive(
            translateItems(items, offset).map((field) => ({ ...field, page })),
            e.altKey,
          );
        } else if (valid && (offset.x || offset.y)) {
          commit(items, offset, e.altKey);
        }
      },
      options,
    );
  };
};
