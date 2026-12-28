"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { FiArrowLeft, FiLock } from "react-icons/fi";
import { useAuth } from "./AuthProvider";
import CharacterPicker from "@/components/CharacterPicker";
import { getRandomIcon, IconType } from "@/utils/randomIcon";
import { formatAsTyped, prettyPhone, toE164 } from "@/lib/phone";
import { NAME_MAX, nameProblem, normalizeUsername, profileErrorMessage, usernameProblem } from "@/lib/profileNames";

const RESEND_SECONDS = 30;

function friendlyError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (/expired|invalid/i.test(msg)) return "That code didn't work. Check it, or send a new one.";
  if (/rate|too many|security purposes/i.test(msg)) return "Too many tries. Wait a minute and try again.";
  if (/phone/i.test(msg)) return "We couldn't text that number. Double-check it?";
  return "Something went wrong. Try again.";
}

/**
 * Phone sign-in: number → 6-digit code → (first time only) name + character.
 * Renders whichever step the player is on, based on auth status.
 * `onNewPlayer` runs once, when someone finishes creating their account.
 */
export default function SignIn({ subtitle, onNewPlayer }: { subtitle?: string; onNewPlayer?: () => void }) {
  const { status } = useAuth();
  if (status === "needs-profile") return <ProfileStep onNewPlayer={onNewPlayer} />;
  return <PhoneSteps subtitle={subtitle} />;
}

function PhoneSteps({ subtitle }: { subtitle?: string }) {
  const { sendCode, verifyCode } = useAuth();
  const [step, setStep] = useState<"phone" | "code">("phone");
  const [phoneInput, setPhoneInput] = useState("");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resendIn, setResendIn] = useState(0);
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  const e164 = toE164(phoneInput);

  const submitPhone = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!e164 || busy) return;
    setBusy(true);
    setError(null);
    try {
      await sendCode(e164);
      setPhone(e164);
      setCode("");
      setStep("code");
      setResendIn(RESEND_SECONDS);
      setTimeout(() => codeRef.current?.focus(), 50);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  const submitCode = async (value: string) => {
    if (value.length !== 6 || busy) return;
    setBusy(true);
    setError(null);
    try {
      await verifyCode(phone, value);
    } catch (err) {
      setError(friendlyError(err));
      setCode("");
      codeRef.current?.focus();
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    if (resendIn > 0 || busy) return;
    setBusy(true);
    setError(null);
    try {
      await sendCode(phone);
      setResendIn(RESEND_SECONDS);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  if (step === "code") {
    return (
      <div className="w-full animate-fade-up">
        <button
          type="button"
          onClick={() => {
            setStep("phone");
            setError(null);
          }}
          className="inline-flex items-center gap-1 text-white/70 text-sm font-semibold mb-4 active:text-white"
        >
          <FiArrowLeft size={14} /> Change number
        </button>
        <h2 className="text-2xl font-black">Enter your code</h2>
        <p className="text-white/70 text-sm mt-1 mb-5">
          Sent to <span className="text-white font-semibold">{prettyPhone(phone)}</span>
        </p>
        <input
          ref={codeRef}
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]*"
          maxLength={6}
          value={code}
          onChange={(e) => {
            const v = e.target.value.replace(/\D/g, "").slice(0, 6);
            setCode(v);
            if (v.length === 6) submitCode(v);
          }}
          placeholder="••••••"
          aria-label="6-digit code"
          className="field text-center text-3xl tracking-[0.32em] font-black max-[379px]:text-2xl"
          disabled={busy}
        />
        {error && <p role="alert" className="text-rose-300 text-sm font-semibold mt-3">{error}</p>}
        <button
          type="button"
          onClick={() => submitCode(code)}
          disabled={code.length !== 6 || busy}
          className="btn-zap w-full text-lg mt-4"
        >
          {busy ? "Checking…" : "Continue"}
        </button>
        <button
          type="button"
          onClick={resend}
          disabled={resendIn > 0 || busy}
          className="w-full text-center text-sm font-semibold mt-4 text-white/70 disabled:text-white/55"
        >
          {resendIn > 0 ? `Resend code in ${resendIn}s` : "Resend code"}
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={submitPhone} className="w-full animate-fade-up">
      <h2 className="text-2xl font-black">Sign in to Zaggle</h2>
      <p className="text-white/70 text-sm mt-1 mb-5">
        {subtitle ?? "Use your phone to sign in or create an account."}
      </p>
      <label htmlFor="auth-phone" className="label">Phone number</label>
      <input
        id="auth-phone"
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        value={phoneInput}
        onChange={(e) => setPhoneInput(formatAsTyped(e.target.value))}
        placeholder="(555) 555-0100"
        aria-label="Phone number"
        className="field text-center text-xl tracking-wider"
      />
      {error && <p role="alert" className="text-rose-300 text-sm font-semibold mt-3">{error}</p>}
      <button type="submit" disabled={!e164 || busy} className="btn-zap w-full text-lg mt-4">
        {busy ? "Sending…" : "Text me a code"}
      </button>
      <p className="flex gap-1.5 justify-center items-center text-white/80 text-xs mt-5">
        <FiLock size={13} /> Other players never see your number.
      </p>
      <p className="text-white/65 text-xs text-center mt-3 leading-relaxed">
        Message and data rates may apply. By continuing you agree to the{" "}
        <Link href="/terms" className="underline">Terms</Link> and{" "}
        <Link href="/privacy" className="underline">Privacy Policy</Link>.
      </p>
    </form>
  );
}

function ProfileStep({ onNewPlayer }: { onNewPlayer?: () => void }) {
  const { saveProfile, profile } = useAuth();
  const returning = !!profile; // signed up before usernames existed
  const [name, setName] = useState(profile?.display_name ?? "");
  const [username, setUsername] = useState("");
  const [icon, setIcon] = useState<IconType>(() => profile?.icon ?? getRandomIcon());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handle = normalizeUsername(username);
  const handleIssue = usernameProblem(handle);
  const nameIssue = nameProblem(name);
  const canSave = Boolean(name.trim()) && !nameIssue && !handleIssue && !busy;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSave) return;
    setBusy(true);
    setError(null);
    try {
      await saveProfile(name, icon, handle);
      if (!returning) onNewPlayer?.();
    } catch (err) {
      setError(profileErrorMessage(err));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="w-full flex flex-col gap-6 animate-fade-up">
      <div>
        <h2 className="text-2xl font-black">{returning ? "Pick a username" : "You're in! Who are you?"}</h2>
        <p className="text-white/70 text-sm mt-1">
          {returning
            ? "Friends find you by your username. Your phone number stays private."
            : "Friends see your name and character, and find you by your username."}
        </p>
      </div>
      <div>
        <label className="label" htmlFor="display-name">Name</label>
        <input
          id="display-name"
          type="text"
          className="field"
          placeholder="Your name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-invalid={Boolean(nameIssue)}
          aria-describedby="display-name-hint"
          autoFocus={!returning}
          autoComplete="nickname"
        />
        <p id="display-name-hint" className={`text-xs mt-1.5 ${nameIssue ? "text-amber-300" : "text-white/60"}`}>
          {nameIssue ?? `Up to ${NAME_MAX} characters`}
        </p>
      </div>
      <div>
        <label className="label" htmlFor="username">Username</label>
        <div className="relative">
          <span className="absolute left-4 top-1/2 -translate-y-1/2 text-white/40 font-bold">@</span>
          <input
            id="username"
            type="text"
            className="field !pl-9"
            placeholder="speller99"
            value={username}
            onChange={(e) => setUsername(e.target.value.replace(/\s/g, ""))}
            aria-invalid={Boolean(username && handleIssue)}
            aria-describedby="username-hint"
            autoFocus={returning}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
          />
        </div>
        <p id="username-hint" className={`text-xs mt-1.5 ${username && handleIssue ? "text-amber-300" : "text-white/60"}`}>
          {(username && handleIssue) || "3–15 letters, numbers or _"}
        </p>
      </div>
      {!returning && (
        <div>
          <span className="label">Character</span>
          <CharacterPicker value={icon} onChange={setIcon} />
        </div>
      )}
      {error && <p role="alert" className="text-rose-300 text-sm font-semibold -mt-2">{error}</p>}
      <button type="submit" disabled={!canSave} className="btn-zap w-full text-lg">
        {busy ? "Saving…" : "Let's play"}
      </button>
    </form>
  );
}
