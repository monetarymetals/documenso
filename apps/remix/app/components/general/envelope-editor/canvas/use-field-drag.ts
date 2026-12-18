import type { TLocalField } from '@documenso/lib/client-only/hooks/use-editor-fields';
import Konva from 'konva';
import { type MouseEvent, useEffect, useRef } from 'react';
import type { EnvelopeCanvas } from './envelope-canvas-types';
import { type DropPage, useCanvasSession } from './field-canvas-provider';
import { boundOffset, type Offset, snapAxis, translateFields } from './field-layout';
import type { EnvelopeCanvasSelectionApi } from './use-envelope-canvas-selection';

export const getFieldAt = (canvas: EnvelopeCanvas, event: MouseEvent) => {
  const stage = canvas.stage.current;
  if (!stage) {
    return;
  }
  stage.setPointersPositions(event.nativeEvent);
  const point = stage.getPointerPosition();
  const node = point && stage.getIntersection(point)?.findAncestor('.field-group', true);
  return node instanceof Konva.Group && node.draggable() ? node : undefined;
};

type DragOptions = {
  canvas: EnvelopeCanvas;
  selection: EnvelopeCanvasSelectionApi;
  pageFields: TLocalField[];
  commit: (fields: TLocalField[], offset: Offset, copy: boolean) => void;
};

export const useFieldDrag = ({ canvas, selection, pageFields, commit }: DragOptions) => {
  const session = useCanvasSession();
  const cancel = useRef<(() => void) | null>(null);
  useEffect(() => () => cancel.current?.(), [canvas.scale, canvas.pageNumber]);

  return (event: MouseEvent, target: Konva.Group) => {
    const layer = canvas.pageLayer.current;
    if (!layer) {
      return;
    }
    event.stopPropagation();
    event.preventDefault();
    const groups = selection.isSelected(target) ? selection.fieldGroups : [target];
    const ids = new Set(groups.map((group) => group.id()));
    const fields = pageFields.filter((field) => ids.has(field.formId));
    if (!fields.length || groups.some((group) => !group.draggable())) {
      return;
    }

    const others = pageFields.filter((field) => !ids.has(field.formId));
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
        if (!selection.isSelected(target)) {
          selection.select('field', [target]);
        }
        selection.setIsTransforming(true);
        for (const { group, x, y } of origins) {
          const rect = group.getClientRect({ relativeTo: layer, skipShadow: true, skipStroke: true });
          ghosts.add(
            new Konva.Image({ image: group.toCanvas({ pixelRatio: 1 }), x, y, width: rect.width, height: rect.height }),
          );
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
        offset = boundOffset(fields, {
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
      const lockX = modifiers.shiftKey && Math.abs(dy) > Math.abs(dx);
      const lockY = modifiers.shiftKey && !lockX;
      const targets = modifiers.altKey ? pageFields : others;
      const movement = { x: lockX ? 0 : (100 * dx) / (width * scale), y: lockY ? 0 : (100 * dy) / (height * scale) };
      const x = lockX ? { delta: 0, guides: [] } : snapAxis(fields, targets, 'x', movement, 400 / (width * scale));
      const y = lockY ? { delta: 0, guides: [] } : snapAxis(fields, targets, 'y', movement, 400 / (height * scale));
      offset = boundOffset(fields, { x: x.delta, y: y.delta });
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
            selection.toggle('field', target);
          } else {
            selection.select('field', [target]);
          }
        } else if (valid && destination) {
          const page = destination.canvas.pageNumber;
          selection.clear();
          destination.receive(
            translateFields(fields, offset).map((field) => ({ ...field, page })),
            e.altKey,
          );
        } else if (valid && (offset.x || offset.y)) {
          commit(fields, offset, e.altKey);
        }
      },
      options,
    );
  };
};
