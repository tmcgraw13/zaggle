"use client";

import { useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { isoDay } from "./format";
import type { AiModel, Challenge } from "./types";
import { StatusChip } from "./ui";

export default function ChallengePanel({
  challenges,
  aiOn,
  models,
  reviewModel,
  onChanged,
}: {
  challenges: Challenge[];
  aiOn: boolean;
  models: AiModel[];
  /** The model picked for reviews under AI features. */
  reviewModel?: string;
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const today = isoDay(0);
  const tomorrow = isoDay(1);
  const days = [today, tomorrow];
  // Name the model that really did the review. Providers answer with dated
  // names ("gpt-x-2026-01-01"), so match on the longest known prefix.
  const modelName = (id?: string) =>
    (id && [...models].sort((a, b) => b.model.length - a.model.length).find((m) => id.startsWith(m.model))?.label) || id || "AI";

  const invoke = async (date: string, action: "generate" | "review") => {
    setBusy(`${date}:${action}`);
    setError(null);
    const { error } = await getSupabase().functions.invoke("daily-challenge", { body: { date, action } });
    setBusy(null);
    if (error) setError(error.message);
    onChanged();
  };

  const setStatus = async (date: string, status: "approved" | "rejected") => {
    setBusy(`${date}:${status}`);
    const { error } = await getSupabase()
      .from("daily_challenges")
      .update({ status, reviewed_by: "admin" })
      .eq("challenge_date", date);
    setBusy(null);
    if (error) setError(error.message);
    onChanged();
  };

  return (
    <div className="space-y-3">
      <p className="text-white/50 text-sm">
        Drops automatically at 4am Eastern. {aiOn
          ? `${modelName(reviewModel)} reviews 3 letter sets and the most fun clean one goes live. If none is good enough it gets 3 new sets, up to 3 calls.`
          : "AI reviews are off, so the drop publishes the best set by the dictionary checks alone."}{" "}
        The buttons below are manual overrides; each AI review they trigger is an extra, logged call.
      </p>
      {error && <p className="text-rose-400 text-sm">{error}</p>}
      {days.map((date) => {
        const c = challenges.find((x) => x.challenge_date === date);
        const live = c?.status === "approved" && date <= today;
        return (
          <div key={date} className="glass !rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="font-bold">
                {date === today ? "Today" : "Tomorrow"} <span className="text-white/40 font-normal text-sm">· {date}</span>
              </p>
              {c && <StatusChip status={c.status} />}
            </div>

            {c ? (
              <>
                <div className="flex flex-wrap gap-1">
                  {c.letters.slice(0, 7).split("").map((l, i) => (
                    <span key={i} className="ztile w-8 h-8 text-base">{l === "_" ? "★" : l}</span>
                  ))}
                  <span className="self-center text-white/40 text-xs font-mono ml-2 break-all">
                    {c.letters.slice(7, 40)}…
                  </span>
                </div>

                {c.ai_review && (
                  <div className="rounded-xl bg-white/[0.03] border border-white/[0.06] p-3 text-sm space-y-1">
                    {c.ai_review.skipped ? (
                      <p className="text-white/50">No AI review: {c.ai_review.skipped}. Published on the basic checks.</p>
                    ) : c.ai_review.error ? (
                      <p className="text-amber-300">AI review didn&apos;t run: {c.ai_review.error}</p>
                    ) : (
                      <>
                        <p>
                          <span className="font-bold">{modelName(c.ai_review.model)}: {c.ai_review.verdict}</span>
                          {c.ai_review.candidates_reviewed && (
                            <span className="text-white/50"> · picked from {c.ai_review.candidates_reviewed}</span>
                          )}
                          {(c.ai_review.rounds ?? 1) > 1 && (
                            <span className="text-white/50"> · {c.ai_review.rounds} rounds</span>
                          )}
                          {c.ai_review.opening_hand_score != null && (
                            <span className="text-white/50"> · opening hand {c.ai_review.opening_hand_score}/5</span>
                          )}
                        </p>
                        {c.ai_review.fallback === "best-available" && (
                          <p className="text-amber-300 text-xs">None of the sets scored well enough, so this is the best of them.</p>
                        )}
                        {c.ai_review.summary && <p className="text-white/60">{c.ai_review.summary}</p>}
                        {c.ai_review.issues?.map((iss, i) => (
                          <p key={i} className="text-amber-300 text-xs">! {iss.kind}: {iss.detail}</p>
                        ))}
                      </>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  {c.status !== "approved" && (
                    <button className="btn-zap py-2.5 px-4 text-sm" disabled={!!busy} onClick={() => setStatus(date, "approved")}>
                      Approve
                    </button>
                  )}
                  {!live && c.status !== "rejected" && (
                    <button className="btn-ghost py-2.5 px-4 text-sm" disabled={!!busy} onClick={() => setStatus(date, "rejected")}>
                      Reject
                    </button>
                  )}
                  {!live && (
                    <button className="btn-ghost py-2.5 px-4 text-sm" disabled={!!busy} onClick={() => invoke(date, "generate")}>
                      {busy === `${date}:generate` ? "Generating…" : "New letters"}
                    </button>
                  )}
                  {aiOn && !live && (
                    <button className="btn-ghost py-2.5 px-4 text-sm" disabled={!!busy} onClick={() => invoke(date, "review")}>
                      {busy === `${date}:review` ? "Reviewing…" : "Review again"}
                    </button>
                  )}
                </div>
              </>
            ) : (
              <button className="btn-grape py-2.5 px-4 text-sm" disabled={!!busy} onClick={() => invoke(date, "generate")}>
                {busy === `${date}:generate` ? "Generating…" : "Generate letters"}
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
