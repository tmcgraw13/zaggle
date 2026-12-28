"use client";

import React, { useRef } from "react";
import { FiX } from "react-icons/fi";
import { useFlickDown } from "./useFlickDown";

interface SheetProps {
  children: React.ReactNode;
  onClose?: () => void;
  /** Shown with a close button above the content, where neither scrolls away. */
  title?: string;
  className?: string;
}

/** Bottom sheet on mobile, closed by flicking it down. Centered card on larger screens. */
export default function Sheet({ children, onClose, title, className = "" }: SheetProps) {
  const panel = useRef<HTMLDivElement>(null);
  const backdrop = useRef<HTMLDivElement>(null);
  useFlickDown(panel, backdrop, onClose);

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" aria-label={title}>
      <div ref={backdrop} className="absolute inset-0 bg-black/60 backdrop-blur-md" onClick={onClose} />
      <div
        ref={panel}
        className={`relative w-full sm:max-w-sm bg-ink-800/95 border border-white/10 rounded-t-[2rem] sm:rounded-[2rem]
                    shadow-2xl animate-slide-in max-h-[92dvh] flex flex-col overflow-hidden ${className}`}
      >
        <div className="flex-shrink-0 touch-none">
          <div className="sm:hidden flex justify-center pt-3 pb-1">
            <div className="w-10 h-1 bg-white/25 rounded-full" />
          </div>
          {title && (
            <div className="flex items-center justify-between px-5 pt-2 sm:pt-4 pb-3">
              <h2 className="text-xl font-black">{title}</h2>
              {onClose && (
                <button type="button" className="icon-btn w-9 h-9" onClick={onClose} aria-label="Close"><FiX size={18} /></button>
              )}
            </div>
          )}
        </div>
        <div
          className="min-h-0 overflow-y-auto overscroll-contain no-scrollbar"
          style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
