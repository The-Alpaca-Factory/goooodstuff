import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  nextSnapFromDrag,
  nextSnapFromKey,
  SNAP_TOP_PERCENT,
  type SheetSnap,
} from '../../utils/resultsSheetSnap';

interface ResultsSheetProps {
  snap: SheetSnap;
  onSnapChange: (snap: SheetSnap) => void;
  selectedSlug: string | null;
  scrollRequest: number;
  children: ReactNode;
}

export function ResultsSheet({
  snap,
  onSnapChange,
  selectedSlug,
  scrollRequest,
  children,
}: ResultsSheetProps) {
  const [dragOffset, setDragOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const startY = useRef<number | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const snapRef = useRef(snap);
  useEffect(() => {
    snapRef.current = snap;
  }, [snap]);

  // Only a selection change or a pin tap scrolls; a snap change alone must not move the list (it would hide the Sort menu).
  useEffect(() => {
    if (!selectedSlug || snapRef.current === 'collapsed') return;
    const card = scrollRef.current?.querySelector<HTMLElement>(
      `[data-listing-slug="${CSS.escape(selectedSlug)}"]`
    );
    card?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [selectedSlug, scrollRequest]);

  const resetDrag = () => {
    startY.current = null;
    setDragging(false);
    setDragOffset(0);
  };

  const finishDrag = (clientY: number) => {
    const start = startY.current;
    resetDrag();
    if (start === null) return;
    onSnapChange(nextSnapFromDrag(snap, clientY - start));
  };

  return (
    <section
      aria-label="Activity results"
      style={{
        top: `max(0px, calc(${SNAP_TOP_PERCENT[snap]}% + ${dragOffset}px))`,
      }}
      className={`absolute inset-x-0 bottom-0 z-20 flex flex-col rounded-t-[28px] border-t border-border bg-background shadow-2xl ${
        dragging ? '' : 'transition-[top] duration-300 ease-out'
      }`}
    >
      <div
        role="button"
        tabIndex={0}
        aria-label="Drag to resize the activity list"
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          startY.current = e.clientY;
          setDragging(true);
        }}
        onPointerMove={(e) => {
          if (startY.current === null) return;
          setDragOffset(e.clientY - startY.current);
        }}
        onPointerUp={(e) => finishDrag(e.clientY)}
        // Some browsers report clientY 0 on cancel, so never snap from it.
        onPointerCancel={resetDrag}
        onKeyDown={(e) => {
          const next = nextSnapFromKey(snap, e.key);
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            onSnapChange(next);
          }
        }}
        className="flex h-8 shrink-0 cursor-grab touch-none items-center justify-center rounded-t-[28px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] active:cursor-grabbing"
      >
        <span className="h-1.5 w-10 rounded-full bg-border" aria-hidden="true" />
      </div>

      <div
        ref={scrollRef}
        className="min-h-0 flex-1 overflow-y-auto px-4 pb-8 pt-1"
      >
        {children}
      </div>
    </section>
  );
}
