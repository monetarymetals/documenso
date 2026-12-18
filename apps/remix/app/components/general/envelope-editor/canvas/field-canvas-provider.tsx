import { createContext, type ReactNode, type RefObject, useContext, useRef } from 'react';
import type { CanvasItem } from './canvas-item';

import type { EnvelopeCanvas } from './envelope-canvas-types';

export type DropPage = {
  canvas: EnvelopeCanvas;
  receive: (items: CanvasItem[], copy: boolean) => void;
};

type CanvasSession = {
  pages: RefObject<Map<HTMLDivElement, DropPage>>;
  scrollParent: RefObject<HTMLDivElement | null>;
  clipboard: RefObject<CanvasItem[]>;
  active: RefObject<(() => void) | null>;
};

const CanvasContext = createContext<CanvasSession | null>(null);

export const EditorCanvasProvider = ({
  scrollParent,
  children,
}: {
  scrollParent: CanvasSession['scrollParent'];
  children: ReactNode;
}) => {
  const pages = useRef(new Map<HTMLDivElement, DropPage>());
  const clipboard = useRef<CanvasItem[]>([]);
  const active = useRef<(() => void) | null>(null);
  return <CanvasContext.Provider value={{ scrollParent, clipboard, active, pages }}>{children}</CanvasContext.Provider>;
};

export const useCanvasSession = () => useContext(CanvasContext);
