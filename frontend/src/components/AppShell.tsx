"use client";

import { usePathname } from "next/navigation";
import Navbar from "./Navbar";
import { AuthProvider } from "./auth/AuthProvider";
import { OnlineProvider } from "./social/OnlineProvider";
import NewYearTheme from "./NewYearTheme";
import { usePurchaseRecovery } from "@/lib/store";

function PurchaseRecovery() {
  usePurchaseRecovery();
  return null;
}

/** Fixed top navbar on every page except home, which already shows the big logo. */
export default function AppShell({ children }: { children: React.ReactNode }) {
  const showNavbar = usePathname() !== "/";

  return (
    <AuthProvider>
      <PurchaseRecovery />
      <NewYearTheme />
      {showNavbar && (
        <div className="fixed inset-x-0 top-0 z-50" style={{ paddingTop: "env(safe-area-inset-top)" }}>
          <Navbar />
        </div>
      )}
      {/* main is the single scroll container: body is fixed (for the game), so
          long pages like /admin scroll here; game screens fit and don't move. */}
      <main
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain"
        style={{
          paddingTop: showNavbar
            ? "calc(56px + env(safe-area-inset-top))"
            : "env(safe-area-inset-top)",
        }}
      >
        <OnlineProvider>{children}</OnlineProvider>
      </main>
    </AuthProvider>
  );
}
