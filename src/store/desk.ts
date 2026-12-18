import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { storage } from './persist';

export type WidgetId = 'clock' | 'greeting' | 'timer' | 'tasks';

export interface WidgetPos {
  /** Fractions of the viewport so layouts survive resizing. */
  x: number;
  y: number;
  visible: boolean;
}

export const DEFAULT_WIDGETS: Record<WidgetId, WidgetPos> = {
  clock: { x: 0.05, y: 0.08, visible: true },
  greeting: { x: 0.05, y: 0.3, visible: true },
  timer: { x: 0.7, y: 0.08, visible: true },
  tasks: { x: 0.7, y: 0.4, visible: true },
};

interface DeskState {
  widgets: Record<WidgetId, WidgetPos>;
  move: (id: WidgetId, x: number, y: number) => void;
  toggle: (id: WidgetId) => void;
  reset: () => void;
}

export const useDesk = create<DeskState>()(
  persist(
    (set) => ({
      widgets: DEFAULT_WIDGETS,
      move: (id, x, y) =>
        set((s) => ({ widgets: { ...s.widgets, [id]: { ...s.widgets[id], x: Math.max(0, Math.min(0.95, x)), y: Math.max(0, Math.min(0.95, y)) } } })),
      toggle: (id) => set((s) => ({ widgets: { ...s.widgets, [id]: { ...s.widgets[id], visible: !s.widgets[id].visible } } })),
      reset: () => set({ widgets: DEFAULT_WIDGETS }),
    }),
    { name: 'we-desk', storage, version: 1 },
  ),
);
