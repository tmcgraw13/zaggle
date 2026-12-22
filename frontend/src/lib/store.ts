"use client";

import { useEffect, useState } from "react";
import { registerPlugin } from "@capacitor/core";
import { isNativeApp, platform } from "./platform";
import { getSupabase } from "./supabase";
import { useAuth } from "@/components/auth/AuthProvider";
import type { LimitedIcon } from "@/utils/randomIcon";

/**
 * Limited-edition characters. iPhone buys through Apple, Android through
 * Google Play, the web through Stripe Checkout. The `store` Edge Function
 * checks every payment with the store itself before a character unlocks.
 */
export interface LimitedCharacter {
  id: LimitedIcon;
  name: string;
  collection: string;
  price_cents: number;
  supply: number;
  product_id: string;
  state: "available" | "on_hold" | "sold" | "owned";
}

export interface PurchaseResult {
  status: string;
  character?: LimitedIcon;
}

// The parts of @capgo/native-purchases used here. Registered by name so the
// web build doesn't need the package's web shim.
interface StoreTransaction {
  transactionId: string;
  productIdentifier: string;
  purchaseToken?: string;
  purchaseState?: string;
}
interface NativePurchasesPlugin {
  getProducts(o: { productIdentifiers: string[]; productType: "inapp" }): Promise<{
    products: { identifier: string; priceString: string }[];
  }>;
  purchaseProduct(o: {
    productIdentifier: string;
    productType: "inapp";
    quantity: number;
    appAccountToken: string;
    autoAcknowledgePurchases: boolean;
  }): Promise<StoreTransaction>;
  restorePurchases(): Promise<void>;
  getPurchases(o: { productType: "inapp" }): Promise<{ purchases: StoreTransaction[] }>;
  getUnfinishedTransactions(): Promise<{ transactions: StoreTransaction[] }>;
  finishTransaction(o: { transactionId: string }): Promise<void>;
  addListener(event: "transactionUpdated", fn: (t: StoreTransaction) => void): Promise<{ remove: () => Promise<void> }>;
}
const NativePurchases = registerPlugin<NativePurchasesPlugin>("NativePurchases");

const CHANGED = "zaggle:characters-changed";
const announce = () => window.dispatchEvent(new Event(CHANGED));

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await getSupabase().functions.invoke("store", { body });
  if (error) {
    const detail = await (error as { context?: Response }).context?.json?.().catch(() => null);
    throw new Error(detail?.error ?? "server_error");
  }
  return data as T;
}

export async function listLimitedCharacters(): Promise<LimitedCharacter[]> {
  const { data, error } = await getSupabase().rpc("list_limited_characters");
  if (error) throw error;
  return data as LimitedCharacter[];
}

/** Prices from the App Store or Google Play, in the player's own currency. */
export async function nativePrices(productIds: string[]): Promise<Record<string, string>> {
  if (!isNativeApp()) return {};
  const { products } = await NativePurchases.getProducts({ productIdentifiers: productIds, productType: "inapp" });
  return Object.fromEntries(products.map((p) => [p.identifier, p.priceString]));
}

async function settleNative(t: StoreTransaction): Promise<PurchaseResult> {
  const ios = platform() === "ios";
  if (!ios && t.purchaseState === "0") return { status: "pending" };
  const result = ios
    ? await call<PurchaseResult>({ action: "verify_apple", transaction_id: t.transactionId })
    : await call<PurchaseResult>({ action: "verify_google", purchase_token: t.purchaseToken, product_id: t.productIdentifier });
  // The server has recorded the outcome, so the store can stop re-sending it.
  // On Android the server acknowledges with Google itself.
  if (ios && result.status !== "other_account") {
    await NativePurchases.finishTransaction({ transactionId: t.transactionId }).catch(() => {});
  }
  announce();
  return result;
}

/** On the web this leaves for Stripe Checkout and never resolves. */
export async function buyCharacter(c: LimitedCharacter, userId: string): Promise<PurchaseResult> {
  if (!isNativeApp()) {
    const { url } = await call<{ url: string }>({ action: "checkout", character: c.id });
    window.location.assign(url);
    return new Promise(() => {});
  }
  await call({ action: "reserve", character: c.id, provider: platform() === "ios" ? "apple" : "google" });
  let transaction: StoreTransaction;
  try {
    transaction = await NativePurchases.purchaseProduct({
      productIdentifier: c.product_id,
      productType: "inapp",
      quantity: 1,
      appAccountToken: userId,
      autoAcknowledgePurchases: false,
    });
  } catch (e) {
    await cancelPurchase().catch(() => {});
    // Closing the store sheet isn't an error worth showing.
    throw new Error(/cancel/i.test(String((e as Error)?.message)) ? "cancelled" : "store_failed");
  }
  return settleNative(transaction);
}

export const confirmCheckout = async (sessionId: string) => {
  const result = await call<PurchaseResult>({ action: "confirm", session_id: sessionId });
  announce();
  return result;
};

export const cancelPurchase = () => call({ action: "cancel" });

/** Required by Apple: brings back characters bought with this store account. */
export async function restorePurchases(): Promise<number> {
  await NativePurchases.restorePurchases();
  const { purchases } = await NativePurchases.getPurchases({ productType: "inapp" });
  let restored = 0;
  for (const t of purchases) {
    const r = await settleNative(t).catch(() => null);
    if (r?.status === "paid") restored++;
  }
  return restored;
}

/**
 * Finishes purchases that were interrupted (app closed, no signal) or approved
 * later, such as Ask to Buy. Mounted once for the whole app.
 */
export function usePurchaseRecovery() {
  const { status } = useAuth();
  useEffect(() => {
    if (status !== "ready" || !isNativeApp()) return;
    const settle = (t: StoreTransaction) =>
      settleNative(t).catch((e) => console.warn("Purchase not settled yet:", e.message));
    const listener = NativePurchases.addListener("transactionUpdated", settle);
    NativePurchases.getUnfinishedTransactions()
      .then(({ transactions }) => transactions.forEach(settle))
      .catch(() => {});
    return () => {
      listener.then((l) => l.remove()).catch(() => {});
    };
  }, [status]);
}

/** Limited characters this player owns. */
export function useOwnedCharacters(): LimitedIcon[] {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [owned, setOwned] = useState<LimitedIcon[]>([]);
  useEffect(() => {
    if (!userId) return setOwned([]);
    const load = () =>
      listLimitedCharacters()
        .then((all) => setOwned(all.filter((c) => c.state === "owned").map((c) => c.id)))
        .catch(() => {});
    load();
    window.addEventListener(CHANGED, load);
    return () => window.removeEventListener(CHANGED, load);
  }, [userId]);
  return owned;
}
