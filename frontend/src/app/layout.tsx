import type { Metadata, Viewport } from "next";
import { Outfit } from "next/font/google";
import "../styles/globals.css";
import "../styles/title.css";
import AppShell from "@/components/AppShell";

const outfit = Outfit({ subsets: ["latin"], variable: "--font-display", display: "swap" });

export const metadata: Metadata = {
  title: "Zaggle - Word Game",
  description: "Fast-paced multiplayer word game. Create words, score points, beat your friends!",
  // Served from public/, not src/app: Next bakes app/favicon.ico into its build
  // cache and keeps serving the old one after it changes. Bump the version when
  // the icon changes, because browsers hold on to favicons too.
  icons: {
    icon: [
      { url: "/favicon.ico?v=2", sizes: "16x16 32x32 48x48" },
      { url: "/favicon.svg?v=2", type: "image/svg+xml", sizes: "any" },
    ],
    apple: { url: "/icon-180.png?v=2", sizes: "180x180" },
  },
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Zaggle",
  },
  // Safari's own "get the app" bar on iPhones and iPads. Not in the apps' build.
  ...(process.env.NEXT_OUTPUT === "export" ? {} : { itunes: { appId: "6850956039" } }),
  // Next 14 only emits the deprecated apple- tag; Chrome wants the standard one too.
  other: { "mobile-web-app-capable": "yes" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#0B0B12",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={outfit.variable}>
      <body className={`${outfit.className} min-h-[100dvh] flex flex-col`}>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
