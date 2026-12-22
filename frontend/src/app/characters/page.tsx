"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import SignIn from "@/components/auth/SignIn";
import { useAuth } from "@/components/auth/AuthProvider";
import { useFlags } from "@/lib/flags";
import { isNativeApp } from "@/lib/platform";
import {
  buyCharacter,
  cancelPurchase,
  confirmCheckout,
  LimitedCharacter,
  listLimitedCharacters,
  nativePrices,
  PurchaseResult,
  restorePurchases,
} from "@/lib/store";
import { getIconLabel, ICON_SRC } from "@/utils/randomIcon";

const PROBLEMS: Record<string, string> = {
  store_closed: "The store is closed right now.",
  unavailable: "Someone else is buying this one right now. If they change their mind, it'll be back.",
  too_many_tries: "Too many tries. Wait an hour, then try again.",
  already_owned: "You already own this character.",
  not_configured: "Purchases aren't set up yet.",
  not_found: "That purchase couldn't be found.",
  other_account: "This purchase belongs to a different Zaggle account.",
  store_failed: "The store couldn't finish the purchase. You haven't been given a character; check with the store if you were charged.",
};

function describe(r: PurchaseResult): { text: string; good: boolean } {
  const name = r.character ? getIconLabel(r.character) : "The character";
  switch (r.status) {
    case "paid":
      return { text: `${name} is yours! Pick it under Account.`, good: true };
    case "pending":
      return { text: "Your payment is waiting for approval. The character unlocks if it's still available then.", good: true };
    case "sold_refunded":
      return { text: `${name} sold just before your payment went through. You've been refunded.`, good: false };
    case "conflict":
      return { text: `${name} sold just before your payment went through. Get your money back at reportaproblem.apple.com.`, good: false };
    case "refunded":
      return { text: "That purchase was refunded.", good: false };
    case "unpaid":
      return { text: "That payment didn't go through. You weren't charged.", good: false };
    default:
      return { text: PROBLEMS[r.status] ?? "Something went wrong. Try again.", good: false };
  }
}

export default function CharactersPage() {
  const { status, session } = useAuth();
  const flags = useFlags();
  const storeOpen = flags.character_store;
  const [characters, setCharacters] = useState<LimitedCharacter[] | null>(null);
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ text: string; good: boolean } | null>(null);
  const returned = useRef(false);
  const native = isNativeApp();

  const refresh = useCallback(async () => {
    try {
      setCharacters(await listLimitedCharacters());
    } catch {
      setCharacters((c) => c ?? []);
      setNote({ text: "Couldn't load the characters. Check your connection.", good: false });
    }
  }, []);

  useEffect(() => {
    if (status !== "ready") return;
    refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [status, refresh]);

  // Back from Stripe Checkout.
  useEffect(() => {
    if (status !== "ready" || returned.current) return;
    const params = new URLSearchParams(window.location.search);
    const sessionId = params.get("session_id");
    if (!sessionId && !params.has("cancelled")) return;
    returned.current = true;
    window.history.replaceState(null, "", window.location.pathname);
    (sessionId ? confirmCheckout(sessionId).then((r) => setNote(describe(r))) : cancelPurchase())
      .catch((e) => sessionId && setNote(describe({ status: e.message })))
      .finally(refresh);
  }, [status, refresh]);

  useEffect(() => {
    if (!native || !characters?.length) return;
    nativePrices(characters.map((c) => c.product_id)).then(setPrices).catch(() => {});
  }, [native, characters]);

  if (status !== "ready") {
    return (
      <div className="max-w-sm mx-auto px-5 py-10">
        {status === "loading" ? (
          <div className="mx-auto w-8 h-8 rounded-full border-4 border-white/10 border-t-zap animate-spin" />
        ) : (
          <SignIn subtitle="Sign in to see the limited editions." />
        )}
      </div>
    );
  }

  const act = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    setNote(null);
    try {
      await fn();
    } catch (e) {
      const code = (e as Error).message;
      if (code !== "cancelled") setNote(describe({ status: code }));
    } finally {
      setBusy(null);
      refresh();
    }
  };

  const collections = Array.from(new Set(characters?.map((c) => c.collection)));

  return (
    <div className="max-w-md mx-auto px-5 py-8 space-y-7">
      <header className="text-center">
        <h1 className="text-3xl font-black">Limited editions</h1>
        <p className="text-white/50 font-semibold mt-1">
          Once a character is sold, it&apos;s gone. Nobody else can have it.
        </p>
      </header>

      {note && (
        <p
          role="status"
          className={`rounded-2xl border px-4 py-3 text-sm font-semibold ${
            note.good ? "border-zap/40 bg-zap/10" : "border-rose-400/30 bg-rose-500/10"
          }`}
        >
          {note.text}
        </p>
      )}
      {!characters && <div className="mx-auto w-8 h-8 rounded-full border-4 border-white/10 border-t-zap animate-spin" />}
      {characters && flags.loaded && !storeOpen && (
        <p className="text-center text-white/50 text-sm font-semibold">The store isn&apos;t open yet.</p>
      )}

      {collections.map((collection) => (
        <section key={collection}>
          <h2 className="label">{collection}</h2>
          <div className="grid grid-cols-2 gap-3">
            {characters!
              .filter((c) => c.collection === collection)
              .map((c) => {
                const price = native ? prices[c.product_id] : `$${(c.price_cents / 100).toFixed(2)}`;
                const buyable = c.state === "available" && storeOpen && Boolean(price);
                return (
                  <div
                    key={c.id}
                    className={`rounded-2xl border p-4 flex flex-col items-center gap-2 ${
                      c.state === "owned" ? "border-zap/50 bg-zap/10" : "border-white/10 bg-white/[0.04]"
                    }`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={ICON_SRC[c.id]}
                      alt=""
                      className={`w-20 h-20 object-contain ${c.state === "sold" ? "grayscale opacity-40" : ""}`}
                    />
                    <p className="font-black text-center leading-tight">{c.name}</p>
                    <p className="text-xs font-semibold text-white/45">
                      {c.supply === 1 ? "One of one" : `Only ${c.supply} made`}
                    </p>
                    {c.state === "available" ? (
                      <button
                        className="btn-zap w-full py-2.5 text-sm"
                        disabled={!buyable || busy !== null}
                        aria-label={`Buy ${c.name}${price ? ` for ${price}` : ""}`}
                        onClick={() =>
                          act(c.id, async () => setNote(describe(await buyCharacter(c, session!.user.id))))
                        }
                      >
                        {busy === c.id ? "One moment…" : price ?? "Unavailable"}
                      </button>
                    ) : (
                      <p className="py-2.5 text-sm font-bold text-white/50">
                        {{ owned: "Yours", sold: "Sold", on_hold: "Being bought" }[c.state]}
                      </p>
                    )}
                  </div>
                );
              })}
          </div>
        </section>
      ))}

      {native && (
        <button
          className="btn-ghost w-full"
          disabled={busy !== null}
          onClick={() =>
            act("restore", async () => {
              const n = await restorePurchases();
              setNote({ text: n ? `Restored ${n} character${n === 1 ? "" : "s"}.` : "No purchases to restore.", good: n > 0 });
            })
          }
        >
          {busy === "restore" ? "Restoring…" : "Restore purchases"}
        </button>
      )}
    </div>
  );
}
