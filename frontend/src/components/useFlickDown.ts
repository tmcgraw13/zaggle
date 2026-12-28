import { useEffect, useRef, type RefObject } from "react";

const FLICK_SPEED = 0.4; // px per ms on release that closes the sheet
const FLICK_DISTANCE = 20; // px a flick has to cover, so a wobbly tap doesn't count
const FAR_ENOUGH = 0.3; // share of the sheet's height that closes it at any speed
const SLIDE_MS = 200;

/** Is the touched content scrolled down? Then pulling down scrolls it back up first. */
function isScrolled(target: Element, panel: Element): boolean {
  for (let el: Element | null = target; el && el !== panel; el = el.parentElement) {
    if (el.scrollTop > 0) return true;
  }
  return false;
}

/** Lets a bottom sheet follow a finger down, and closes it on a flick or a long enough pull. */
export function useFlickDown(
  panelRef: RefObject<HTMLElement>,
  backdropRef: RefObject<HTMLElement>,
  onClose?: () => void
) {
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });

  useEffect(() => {
    const panel = panelRef.current;
    const backdrop = backdropRef.current;
    if (!panel || !backdrop) return;

    let start: { x: number; y: number } | null = null;
    let dragging = false;
    let closing = false;
    let y = 0;
    let speed = 0;
    let last = { y: 0, at: 0 };
    let timer: ReturnType<typeof setTimeout> | undefined;

    const place = (offset: number, slide: boolean) => {
      const ms = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : SLIDE_MS;
      panel.style.transition = slide ? `transform ${ms}ms ease-out` : "none";
      backdrop.style.transition = slide ? `opacity ${ms}ms ease-out` : "none";
      panel.style.transform = offset > 0 ? `translateY(${offset}px)` : "";
      backdrop.style.opacity = offset > 0 ? String(Math.max(0, 1 - offset / panel.offsetHeight)) : "";
      return ms;
    };

    const onStart = (e: TouchEvent) => {
      if (closing) return;
      if (e.touches.length > 1) return onCancel();
      const target = e.target as Element;
      start = null;
      if (!close.current) return;
      // From 640px it's a centered card, not a bottom sheet.
      if (window.matchMedia("(min-width: 640px)").matches) return;
      // Dragging in a text field moves the cursor.
      if (target.closest("input, textarea, select") || isScrolled(target, panel)) return;
      start = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    };

    const onMove = (e: TouchEvent) => {
      if (!start || closing) return;
      const touch = e.touches[0];
      const dy = touch.clientY - start.y;
      if (!dragging) {
        const dx = Math.abs(touch.clientX - start.x);
        if (dx < 4 && Math.abs(dy) < 4) return;
        // Up or sideways, or the browser is already scrolling: leave this touch alone.
        if (dy <= dx || !e.cancelable) {
          start = null;
          return;
        }
        dragging = true;
        speed = 0;
        last = { y: touch.clientY, at: e.timeStamp };
      }
      e.preventDefault(); // no scrolling, and no tap when the finger lifts
      const ms = e.timeStamp - last.at;
      if (ms > 0) {
        speed = (touch.clientY - last.y) / ms;
        last = { y: touch.clientY, at: e.timeStamp };
      }
      y = Math.max(0, dy);
      place(y, false);
    };

    const onEnd = (e: TouchEvent) => {
      const dragged = dragging;
      start = null;
      dragging = false;
      if (!dragged || closing) return;
      const held = e.timeStamp - last.at > 100; // stopped before letting go
      const flicked = !held && speed > FLICK_SPEED && y > FLICK_DISTANCE;
      const pulled = y > panel.offsetHeight * FAR_ENOUGH && (held || speed >= 0);
      if (!flicked && !pulled) {
        place(0, true);
        return;
      }
      closing = true;
      timer = setTimeout(() => close.current?.(), place(panel.offsetHeight, true));
    };

    const onCancel = () => {
      start = null;
      if (dragging && !closing) place(0, true);
      dragging = false;
    };

    // React's own touchmove listeners are passive, so they can't stop the scroll.
    panel.addEventListener("touchstart", onStart, { passive: true });
    panel.addEventListener("touchmove", onMove, { passive: false });
    panel.addEventListener("touchend", onEnd);
    panel.addEventListener("touchcancel", onCancel);
    return () => {
      clearTimeout(timer);
      panel.removeEventListener("touchstart", onStart);
      panel.removeEventListener("touchmove", onMove);
      panel.removeEventListener("touchend", onEnd);
      panel.removeEventListener("touchcancel", onCancel);
    };
  }, [panelRef, backdropRef]);
}
