"use client";

import { useEffect, useRef } from "react";

const PAD = 4;
/** The shuffle button has a price tag sticking out of its corner. */
const WIDE_PAD: Record<string, number> = { shuffle: 10 };

/**
 * A glowing box around the element marked data-tour={target}. It follows the
 * element every frame, because the rack moves when the tip above it changes size.
 */
export default function TourBox({ target }: { target: string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let frame = 0;
    const follow = () => {
      frame = requestAnimationFrame(follow);
      const node = box.current;
      if (!node) return;
      const at = document.querySelector(`[data-tour="${target}"]`)?.getBoundingClientRect();
      // Out of the way while a sheet is open on top.
      const show = at && at.width > 0 && !document.querySelector('[role="dialog"], dialog[open]');
      node.style.visibility = show ? "visible" : "hidden";
      if (!show) return;
      const pad = WIDE_PAD[target] ?? PAD;
      const left = Math.max(2, at.left - pad);
      const top = Math.max(2, at.top - pad);
      node.style.left = `${left}px`;
      node.style.top = `${top}px`;
      node.style.width = `${Math.min(window.innerWidth - 2, at.right + pad) - left}px`;
      node.style.height = `${at.bottom + pad - top}px`;
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return <div ref={box} aria-hidden className="tour-box" style={{ visibility: "hidden" }} />;
}
