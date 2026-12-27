"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import Navbar from "./Navbar";
import { AuthProvider } from "./auth/AuthProvider";
import { OnlineProvider } from "./social/OnlineProvider";
import NewYearTheme from "./NewYearTheme";
import { FlagsProvider } from "@/lib/flags";
import { usePurchaseRecovery } from "@/lib/store";

function PurchaseRecovery() {
  usePurchaseRecovery();
  return null;
}

/** Fixed top navbar on every page except home, which already shows the big logo. */
export default function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const showNavbar = path !== "/";
  const main = useRef<HTMLElement>(null);
  useEffect(() => { main.current?.scrollTo(0, 0); }, [path]);

  return (
    <AuthProvider>
      <PurchaseRecovery />
      <FlagsProvider>
        <NewYearTheme />
        {showNavbar && (
          <div className="shell-nav relative z-50 shrink-0" style={{ paddingTop: "env(safe-area-inset-top)" }}>
            <Navbar />
          </div>
        )}
        {/* main is the single scroll container: body is fixed (for the game), so
            long pages like /admin scroll here; game screens fit and don't move. */}
        <main
          ref={main}
          className={`flex-1 min-h-0 overflow-y-auto overscroll-contain ${showNavbar ? "play-space" : ""}`}
          style={{
            paddingTop: showNavbar ? 0 : "env(safe-area-inset-top)",
          }}
        >
          <OnlineProvider>{children}</OnlineProvider>
        </main>
      </FlagsProvider>
    </AuthProvider>
  );
}
