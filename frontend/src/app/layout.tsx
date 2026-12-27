import type { Metadata, Viewport } from "next";
import { Outfit } from "next/font/google";
import "../styles/globals.css";
import "../styles/title.css";
import AppShell from "@/components/AppShell";

const outfit = Outfit({ subsets: ["latin"], variable: "--font-display", display: "swap" });

export const metadata: Metadata = {
  title: "Zaggle - Word Game",
  description: "Fast-paced multiplayer word game. Create words, score points, beat your friends!",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Zaggle",
  },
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
