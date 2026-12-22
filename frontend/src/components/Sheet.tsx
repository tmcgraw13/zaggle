"use client";

import React from "react";

interface SheetProps {
  children: React.ReactNode;
  onClose?: () => void;
  className?: string;
}

/** Bottom sheet on mobile, centered card on larger screens. */
export default function Sheet({ children, onClose, className = "" }: SheetProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-md" onClick={onClose} />
      <div
        className={`relative w-full sm:max-w-sm bg-ink-800/95 border border-white/10 rounded-t-[2rem] sm:rounded-[2rem]
                    shadow-2xl animate-slide-in max-h-[92dvh] overflow-y-auto no-scrollbar ${className}`}
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="sm:hidden flex justify-center pt-3">
          <div className="w-10 h-1 bg-white/15 rounded-full" />
        </div>
        {children}
      </div>
    </div>
  );
}
