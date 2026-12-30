"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FaApple, FaGooglePlay } from "react-icons/fa";
import { APP_STORE, PLAY_STORE, isNativeApp, storeForThisDevice } from "@/lib/platform";

/** The right store on a phone. On a computer, both, with a code (public/get-app-qr.svg) that opens this page on a phone. */
export default function GetApp() {
  // Only the browser knows the device, so nothing is offered until it has said.
  const [device, setDevice] = useState<{ store: string | null; app: boolean } | null>(null);
  useEffect(() => setDevice({ store: storeForThisDevice(), app: isNativeApp() }), []);

  return (
    <div className="mx-auto flex min-h-full w-full max-w-sm flex-col items-center justify-center px-6 py-10 text-center">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icon-192.png" alt="" width={88} height={88} className="rounded-[1.4rem] shadow-2xl" />
      <h1 className="mt-5 text-3xl font-black">{device?.app ? "You have the app" : "Get the Zaggle app"}</h1>
      {device?.app ? (
        <Link href="/" className="btn-zap mt-6 w-full">Play</Link>
      ) : (
        <>
          <p className="mt-2 text-white/70">
            Sign in with the same phone number and your friends, streak and scores come with you.
          </p>
          {device && (
            <div className="mt-6 w-full space-y-3">
              {device.store !== PLAY_STORE && <a href={APP_STORE} className="btn-zap w-full"><FaApple size={20} aria-hidden /> App Store</a>}
              {device.store !== APP_STORE && <a href={PLAY_STORE} className="btn-zap w-full"><FaGooglePlay size={17} aria-hidden /> Google Play</a>}
            </div>
          )}
          {device && !device.store && (
            <div className="mt-8">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/get-app-qr.svg" alt="QR code for zaggle.io/get-app" width={152} height={152} className="mx-auto rounded-2xl bg-white p-2" />
              <p className="mt-3 text-sm text-white/70">Or scan this with your phone.</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
