import type { CapacitorConfig } from "@capacitor/cli";

// CAP_ENV=local is set by the Makefile's *-local targets. It allows plain-http
// traffic to the local Supabase stack (simulator/emulator only).
// Release builds never set it, so they only talk to HTTPS.
const local = process.env.CAP_ENV === "local";

const config: CapacitorConfig = {
  appId: "com.tek19.zaggle",
  appName: "Zaggle",
  webDir: "out",
  backgroundColor: "#0B0B12",
  ios: {
    contentInset: "never",
    backgroundColor: "#0B0B12",
  },
  android: {
    backgroundColor: "#0B0B12",
    allowMixedContent: local,
  },
  server: local ? { cleartext: true } : undefined,
  plugins: {
    // Purchases are finished only after our server has verified them (src/lib/store.ts).
    NativePurchases: { autoFinishTransactions: false },
    // Show reminders and nudges even while the app is open. No "badge": the number
    // on the app icon is for notifications that arrive while it's closed.
    PushNotifications: { presentationOptions: ["sound", "banner", "list"] },
  },
};

export default config;
