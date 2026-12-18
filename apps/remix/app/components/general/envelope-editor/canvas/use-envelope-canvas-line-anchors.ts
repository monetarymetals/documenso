import type { TLocalContent } from '@documenso/lib/client-only/hooks/use-editor-contents';
import { useCurrentEnvelopeEditor } from '@documenso/lib/client-only/providers/envelope-editor-provider';
import { EnvelopeContentType } from '@documenso/lib/types/envelope-content-meta';
import { resolveLineMetaFromPoints } from '@documenso/lib/universal/content-renderer/content-geometry';
import {
  CONTENT_LINE_NODE_NAME,
  calculateContentLineGeometry,
} from '@documenso/lib/universal/content-renderer/content-renderer';
import { getRecipientColorStyles } from '@documenso/ui/lib/recipient-colors';
import Konva from 'konva';
import { useEffect, useMemo, useState } from 'react';

import { lineEndpoint } from './content-drawing';
import type { EnvelopeCanvas } from './envelope-canvas-types';
import type { EnvelopeCanvasSelectionApi } from './use-envelope-canvas-selection';

const LINE_ANCHOR_NODE_NAME = 'content-line-anchor';

const LINE_ANCHOR_RADIUS = 5;

type UseEnvelopeCanvasLineAnchorsOptions = {
  canvas: EnvelopeCanvas;
  selection: EnvelopeCanvasSelectionApi;
  isEditable: boolean;
  localPageContents: TLocalContent[];
};

/**
 * Lines are move-only within the shared transformer, so the endpoints are
 * edited through these custom anchors instead.
 */
export const useEnvelopeCanvasLineAnchors = ({
  canvas,
  selection,
  isEditable,
  localPageContents,
}: UseEnvelopeCanvasLineAnchorsOptions) => {
  const { editorContents } = useCurrentEnvelopeEditor();

  const { pageLayer, scale, unscaledViewport, scaledViewport } = canvas;
  const { contentGroups: selectedGroups, isTransforming } = selection;

  /**
   * Tracked separately from the selection's `isTransforming` since that would
   * destroy the anchors mid drag (this effect depends on it), whereas this only
   * needs to hide the floating action bar.
   */
  const [isDragging, setIsDragging] = useState(false);

  const selectedLineContent = useMemo((): TLocalContent | null => {
    if (selectedGroups.length !== 1) {
      return null;
    }

    const content = editorContents.getContentByFormId(selectedGroups[0].id());

    return content?.contentMeta.type === EnvelopeContentType.LINE ? content : null;
    // Depends on the contents themselves rather than the getter, which is
    // stable, so the anchors follow the line as its coordinates change.
  }, [selectedGroups, localPageContents, editorContents.getContentByFormId]);

  useEffect(() => {
    const layer = pageLayer.current;

    if (!layer) {
      return;
    }

    const destroyAnchors = () => {
      for (const node of layer.find(`.${LINE_ANCHOR_NODE_NAME}`)) {
        node.destroy();
      }
    };

    destroyAnchors();

    const contentMeta = selectedLineContent?.contentMeta;

    if (!selectedLineContent || contentMeta?.type !== EnvelopeContentType.LINE || !isEditable || isTransforming) {
      layer.batchDraw();
      return;
    }

    const geometry = calculateContentLineGeometry(contentMeta, unscaledViewport.width, unscaledViewport.height);

    const findLineNodes = () => {
      const lineGroup = layer.findOne(`#${selectedLineContent.formId}`);

      if (!(lineGroup instanceof Konva.Group)) {
        return null;
      }

      const contentLine = lineGroup.findOne(`.${CONTENT_LINE_NODE_NAME}`);

      if (!(contentLine instanceof Konva.Line)) {
        return null;
      }

      return { lineGroup, contentLine };
    };

    const endpoints = [
      { pointIndex: 0, x: geometry.x + geometry.points[0], y: geometry.y + geometry.points[1] },
      { pointIndex: 2, x: geometry.x + geometry.points[2], y: geometry.y + geometry.points[3] },
    ];

    const controller = new AbortController();
    for (const [index, endpoint] of endpoints.entries()) {
      const anchor = new Konva.Circle({
        name: LINE_ANCHOR_NODE_NAME,
        x: endpoint.x,
        y: endpoint.y,
        // Compensate for the stage scale so the anchors keep a constant
        // screen size, mirroring the transformer anchors.
        radius: LINE_ANCHOR_RADIUS / scale,
        fill: '#ffffff',
        stroke: getRecipientColorStyles('green').baseRing,
        strokeWidth: 1.5,
        strokeScaleEnabled: false,
        draggable: true,
      });
      const opposite = endpoints[1 - index];
      let pointer = anchor.position();
      const update = (shiftKey: boolean) => {
        const lineNodes = findLineNodes();
        if (!lineNodes) {
          return;
        }
        const point = lineEndpoint(opposite, pointer, unscaledViewport, shiftKey);
        anchor.position(point);
        const points = [...lineNodes.contentLine.points()];
        points[endpoint.pointIndex] = point.x - lineNodes.lineGroup.x();
        points[endpoint.pointIndex + 1] = point.y - lineNodes.lineGroup.y();
        lineNodes.contentLine.points(points);
        layer.batchDraw();
      };
      const onShift = (event: KeyboardEvent) => {
        if (event.key === 'Shift') {
          update(event.shiftKey);
        }
      };
      anchor.on('dragstart', () => {
        setIsDragging(true);
        window.addEventListener('keydown', onShift, { signal: controller.signal });
        window.addEventListener('keyup', onShift, { signal: controller.signal });
      });
      anchor.on('dragmove', ({ evt }) => {
        pointer = anchor.position();
        update('shiftKey' in evt && evt.shiftKey === true);
      });

      // The reconcile effect re-renders the normalized geometry and recreates
      // the anchors.
      anchor.on('dragend', () => {
        window.removeEventListener('keydown', onShift);
        window.removeEventListener('keyup', onShift);
        setIsDragging(false);

        const lineNodes = findLineNodes();

        if (!lineNodes) {
          return;
        }

        editorContents.updateContentByFormId(selectedLineContent.formId, {
          contentMeta: resolveLineMetaFromPoints(
            contentMeta,
            lineNodes.lineGroup.x(),
            lineNodes.lineGroup.y(),
            lineNodes.contentLine.points(),
            unscaledViewport.width,
            unscaledViewport.height,
          ),
        });
      });

      layer.add(anchor);
      anchor.moveToTop();
    }

    layer.batchDraw();

    return () => {
      controller.abort();
      destroyAnchors();
    };
  }, [selectedLineContent, isEditable, isTransforming, localPageContents, scale, scaledViewport]);

  return { isDragging };
};
