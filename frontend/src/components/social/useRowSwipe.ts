import { useRef } from "react";

const DISTANCE = 36; // px of sideways movement that counts as a swipe

/**
 * Touch handlers for a list's rows: swiping right to left opens a row's
 * options, left to right closes them. Mostly vertical drags still scroll.
 * Pair with the `touch-pan-y` class so the browser leaves sideways drags to us.
 */
export function useRowSwipe() {
  const start = useRef<{ x: number; y: number } | null>(null);
  const end = () => {
    start.current = null;
  };

  return (onOpen: () => void, onClose: () => void) => ({
    onTouchStart: (e: React.TouchEvent) => {
      start.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
    },
    onTouchMove: (e: React.TouchEvent) => {
      if (!start.current) return;
      const dx = e.touches[0].clientX - start.current.x;
      const dy = e.touches[0].clientY - start.current.y;
      if (Math.abs(dx) < DISTANCE || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      end(); // once per swipe
      if (dx < 0) onOpen();
      else onClose();
    },
    onTouchEnd: end,
    onTouchCancel: end,
  });
}
