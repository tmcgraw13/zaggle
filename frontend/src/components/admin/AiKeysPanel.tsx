"use client";

import { useState } from "react";
import { FiEye, FiEyeOff, FiTrash2 } from "react-icons/fi";
import { readClipboardText } from "@/lib/clipboard";
import { getSupabase } from "@/lib/supabase";
import { ago, usd } from "./format";
import { PROVIDER_NAME, type AiKey, type AiSecret, type Provider } from "./types";
import { Switch } from "./ui";

export default function AiKeysPanel({
  keys,
  secrets,
  usage,
  onChanged,
}: {
  keys: AiKey[];
  secrets: AiSecret[];
  usage: Record<string, { calls: number; cost: number }>;
  onChanged: () => void;
}) {
  const [label, setLabel] = useState("");
  const [secret, setSecret] = useState("");
  const [showSecret, setShowSecret] = useState(false);
  const [pasteError, setPasteError] = useState<string | null>(null);
  const [provider, setProvider] = useState<Provider>("anthropic");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const run = async (id: string, fn: () => PromiseLike<{ error: { message: string } | null }>) => {
    setBusy(id);
    setError(null);
    const { error } = await fn();
    setBusy(null);
    if (error) setError(error.message);
    onChanged();
  };

  const paste = async () => {
    setPasteError(null);
    try {
      const text = (await readClipboardText()).trim();
      if (text) setSecret(text);
      else setPasteError("There's no text on the clipboard. Copy the key first.");
    } catch {
      setPasteError("Couldn't read the clipboard. Copy the key again, then allow pasting if you're asked.");
    }
  };

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim() || !secret.trim()) return;
    // Save, then verify right away with a free call to the provider's models list.
    run("add", async () => {
      const supabase = getSupabase();
      const { data: id, error } = await supabase.rpc("admin_add_ai_key", { p_label: label, p_secret: secret, p_provider: provider });
      if (error || !id) return { error };
      setLabel("");
      setSecret("");
      setShowSecret(false);
      const { error: testError } = await supabase.functions.invoke("ai-keys", { body: { action: "test", key_id: id } });
      return { error: testError ? { message: "Saved, but the test couldn't run. Press Test to retry." } : null };
    });
  };

  const envUsage = usage["env"];

  return (
    <div className="space-y-3">
      <p className="text-white/50 text-sm">
        Keys are stored encrypted in Supabase Vault. Only the last 4 characters are ever shown here.
      </p>
      {error && <p className="text-rose-400 text-sm">{error}</p>}

      {keys.map((k) => {
        const u = usage[k.id];
        return (
          <div key={k.id} className={`glass !rounded-2xl p-4 space-y-3 ${k.enabled ? "" : "opacity-60"}`}>
            <div className="flex items-start gap-4">
              <div className="flex-1 min-w-0">
                <p className="font-bold truncate">
                  {k.label} <span className="font-mono text-white/40 text-sm font-normal">{k.key_hint}</span>{" "}
                  <span className="chip bg-white/10 text-white/60 align-middle">{PROVIDER_NAME[k.provider]}</span>
                </p>
                <p className="text-xs mt-1">
                  {k.last_check_ok == null ? (
                    <span className="chip bg-white/10 text-white/60">• not tested</span>
                  ) : k.last_check_ok ? (
                    <span className="chip bg-zap/15 text-zap">✓ {k.last_check_note}</span>
                  ) : (
                    <span className="chip bg-amber-300/15 text-amber-300">! {k.last_check_note}</span>
                  )}
                  {k.last_checked_at && <span className="text-white/30 ml-2">{ago(k.last_checked_at)}</span>}
                </p>
                <p className="text-white/40 text-xs mt-1 tabular-nums">
                  This month: {u?.calls ?? 0} calls · {usd(u?.cost ?? 0)}
                </p>
              </div>
              <Switch
                on={k.enabled}
                label={k.label}
                disabled={!!busy}
                onClick={() => run(k.id, () => getSupabase().from("ai_keys").update({ enabled: !k.enabled }).eq("id", k.id))}
              />
            </div>
            <div className="flex gap-2">
              <button
                className="btn-ghost py-2 px-4 text-sm"
                disabled={!!busy}
                onClick={() => run(k.id, () => getSupabase().functions.invoke("ai-keys", { body: { action: "test", key_id: k.id } }))}
              >
                {busy === k.id ? "Testing…" : "Test"}
              </button>
              {confirmDelete === k.id ? (
                <>
                  <button
                    className="btn py-2 px-4 text-sm bg-rose-500 text-white"
                    disabled={!!busy}
                    onClick={() => run(k.id, () => getSupabase().rpc("admin_delete_ai_key", { p_id: k.id })).then(() => setConfirmDelete(null))}
                  >
                    Delete for good
                  </button>
                  <button className="btn-ghost py-2 px-4 text-sm" onClick={() => setConfirmDelete(null)}>
                    Keep
                  </button>
                </>
              ) : (
                <button className="btn-ghost py-2 px-3 text-sm text-rose-300" onClick={() => setConfirmDelete(k.id)} aria-label={`Delete ${k.label}`}>
                  <FiTrash2 size={14} />
                </button>
              )}
            </div>
          </div>
        );
      })}

      {secrets.map((s) => (
        <SecretCard key={s.provider} secret={s} />
      ))}

      {envUsage && (
        <p className="text-white/40 text-xs tabular-nums">
          Function secrets (ANTHROPIC_API_KEY / OPENAI_API_KEY) this month: {envUsage.calls} calls · {usd(envUsage.cost)}
        </p>
      )}

      <form onSubmit={add} className="glass !rounded-2xl p-4 space-y-3">
        <p className="font-bold text-sm">Add a key</p>
        <div className="flex gap-1 p-1 rounded-xl bg-white/[0.04]">
          {(["anthropic", "openai"] as Provider[]).map((p) => (
            <button
              type="button"
              key={p}
              onClick={() => setProvider(p)}
              className={`flex-1 py-2 rounded-lg text-sm font-bold ${provider === p ? "bg-white/10 text-white" : "text-white/45"}`}
            >
              {PROVIDER_NAME[p]}
            </button>
          ))}
        </div>
        <input
          className="field !text-base"
          placeholder="Label, e.g. Main or Cheap test key"
          value={label}
          maxLength={40}
          onChange={(e) => setLabel(e.target.value)}
        />
        <div className="flex items-center gap-2">
          <input
            className="field !text-base font-mono flex-1 min-w-0"
            type={showSecret ? "text" : "password"}
            aria-label="API key"
            placeholder={provider === "anthropic" ? "sk-ant-…" : "sk-…"}
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
          />
          <button
            type="button"
            className="icon-btn shrink-0"
            aria-label={showSecret ? "Hide key" : "Show key"}
            onClick={() => setShowSecret((v) => !v)}
          >
            {showSecret ? <FiEyeOff /> : <FiEye />}
          </button>
          <button type="button" className="icon-btn !w-auto px-4 shrink-0 text-sm font-bold" onClick={paste}>
            Paste
          </button>
        </div>
        {pasteError && <p className="text-amber-300 text-xs">{pasteError}</p>}
        <button type="submit" className="btn-zap w-full py-3" disabled={!label.trim() || !secret.trim() || !!busy}>
          {busy === "add" ? "Saving and testing…" : "Save and test key"}
        </button>
      </form>
    </div>
  );
}

function SecretCard({ secret }: { secret: AiSecret }) {
  const [busy, setBusy] = useState(false);
  // A test run from this card; until then, show the saved result.
  const [result, setResult] = useState<{ ok: boolean; note: string; at: string | null } | null>(null);
  const shown =
    result ??
    (secret.last_check_ok == null
      ? null
      : { ok: secret.last_check_ok, note: secret.last_check_note ?? "", at: secret.last_checked_at });

  const test = async () => {
    setBusy(true);
    const { data, error } = await getSupabase().functions.invoke("ai-keys", {
      body: { action: "test", provider: secret.provider },
    });
    setBusy(false);
    setResult(
      error || !data
        ? { ok: false, note: "The test couldn't run", at: null }
        : { ...(data as { ok: boolean; note: string }), at: new Date().toISOString() }
    );
  };

  return (
    <div className="glass !rounded-2xl p-4 space-y-3">
      <div>
        <p className="font-bold truncate">
          Function secret <span className="font-mono text-white/40 text-sm font-normal">{secret.key_hint}</span>{" "}
          <span className="chip bg-white/10 text-white/60 align-middle">{PROVIDER_NAME[secret.provider]}</span>
        </p>
        <p className="text-xs mt-1">
          {!shown ? (
            <span className="chip bg-white/10 text-white/60">• not tested</span>
          ) : shown.ok ? (
            <span className="chip bg-zap/15 text-zap">✓ {shown.note}</span>
          ) : (
            <span className="chip bg-amber-300/15 text-amber-300">! {shown.note}</span>
          )}
          {shown?.at && <span className="text-white/30 ml-2">{ago(shown.at)}</span>}
        </p>
        <p className="text-white/40 text-xs mt-1">Set on the server, so it can&apos;t be changed or deleted here.</p>
      </div>
      <button className="btn-ghost py-2 px-4 text-sm" disabled={busy} onClick={test}>
        {busy ? "Testing…" : "Test"}
      </button>
    </div>
  );
}
