"use client";

import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { PROVIDER_NAME, type AiFeature, type AiKey, type AiModel, type AiSecret, type Provider } from "./types";
import { Switch } from "./ui";

const priceText = (m: AiModel) => `$${Number(m.input_usd)} / $${Number(m.output_usd)} per M tokens`;

export default function AiFeatureRow({
  feature,
  keys,
  secrets,
  models,
  onChange,
  onModelsChanged,
}: {
  feature: AiFeature;
  keys: AiKey[];
  secrets: AiSecret[] | null;
  models: AiModel[];
  onChange: (f: AiFeature) => void;
  onModelsChanged: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const update = async (patch: Partial<Pick<AiFeature, "enabled" | "key_id" | "model">>) => {
    setBusy(true);
    setError(null);
    const { data, error } = await getSupabase()
      .from("ai_features")
      .update(patch)
      .eq("feature", feature.feature)
      .select("feature, label, description, enabled, key_id, model")
      .single();
    setBusy(false);
    if (error) setError(error.message);
    else if (data) onChange(data as AiFeature);
  };

  // A function secret picked before any of its provider's models: saved once a model is chosen.
  const [pendingSecret, setPendingSecret] = useState<Provider | null>(null);
  const selectedKey = pendingSecret ? undefined : keys.find((k) => k.id === feature.key_id);
  const currentModel = models.find((m) => m.model === feature.model);
  // No key_id means the function secret for the model's provider.
  const secretProvider = pendingSecret ?? (feature.key_id ? undefined : currentModel?.provider);
  const provider = selectedKey?.provider ?? secretProvider;
  const secretMissing = !!secretProvider && !!secrets && !secrets.some((s) => s.provider === secretProvider);
  const secretChoices = (["anthropic", "openai"] as Provider[]).filter(
    (p) => p === secretProvider || secrets?.some((s) => s.provider === p)
  );
  // Only the chosen key's provider makes sense.
  const choices = models.filter(
    (m) => (m.selectable || m.model === feature.model) && (!provider || m.provider === provider)
  );

  // Everything the selected key can use, so a model can be picked here directly.
  const [available, setAvailable] = useState<string[]>([]);
  const [listFailed, setListFailed] = useState(false);
  const usableKeyId = selectedKey?.enabled ? selectedKey.id : undefined;
  const usableSecret = secrets?.find((s) => s.provider === secretProvider)?.provider;
  useEffect(() => {
    setAvailable([]);
    setListFailed(false);
    if (!usableKeyId && !usableSecret) return;
    let stale = false; // the key was changed before this list arrived
    getSupabase()
      .functions.invoke("ai-keys", {
        body: { action: "models", ...(usableKeyId ? { key_id: usableKeyId } : { provider: usableSecret }) },
      })
      .then(({ data, error }) => {
        if (stale) return;
        setAvailable((data as { models?: string[] } | null)?.models ?? []);
        setListFailed(!!error);
      });
    return () => {
      stale = true;
    };
  }, [usableKeyId, usableSecret]);
  const extra = available.filter((id) => !models.some((m) => m.model === id));
  const currentValid = choices.some((m) => m.model === feature.model);

  // Picking a model that isn't in AI models & prices yet adds it (prices 0 until set below).
  const pickModel = async (id: string) => {
    if (!id) return;
    if (!models.some((m) => m.model === id) && provider) {
      setBusy(true);
      const { error } = await getSupabase()
        .from("ai_models")
        .insert({ model: id, provider, label: id });
      setBusy(false);
      if (error) return setError(error.message);
      onModelsChanged();
    }
    await update(pendingSecret ? { key_id: null, model: id } : { model: id });
    setPendingSecret(null);
  };

  // value is a key's id, or "secret:<provider>" for a function secret.
  const pickKey = (value: string) => {
    const key = keys.find((k) => k.id === value);
    const nextProvider = key?.provider ?? (value.replace("secret:", "") as Provider);
    const patch: Partial<AiFeature> = { key_id: key?.id ?? null };
    setPendingSecret(null);
    if (currentModel?.provider !== nextProvider) {
      const first = models.find((m) => m.provider === nextProvider && m.selectable);
      // A function secret is chosen through its model's provider, so it needs one.
      if (!first && !key) return setPendingSecret(nextProvider);
      if (first) patch.model = first.model;
    }
    update(patch);
  };

  return (
    <div className="glass !rounded-2xl p-4 space-y-3">
      <div className="flex items-start gap-4">
        <div className="flex-1">
          <p className="font-bold">{feature.label}</p>
          <p className="text-white/50 text-sm mt-1">{feature.description}</p>
        </div>
        <Switch on={feature.enabled} label={feature.label} disabled={busy} onClick={() => update({ enabled: !feature.enabled })} />
      </div>
      <div className="grid sm:grid-cols-2 gap-2">
        <label className="block">
          <span className="label">Key</span>
          <select
            className="field !text-sm !py-2.5"
            value={selectedKey?.id ?? (secretProvider ? `secret:${secretProvider}` : "")}
            disabled={busy}
            onChange={(e) => pickKey(e.target.value)}
          >
            {!selectedKey && !secretProvider && <option value="" disabled>Choose a key…</option>}
            {secretChoices.map((p) => {
              const hint = secrets?.find((s) => s.provider === p)?.key_hint;
              return (
                <option key={p} value={`secret:${p}`}>
                  {PROVIDER_NAME[p]} · Function secret{hint ? ` ${hint}` : secrets ? " (not set)" : ""}
                </option>
              );
            })}
            {keys.map((k) => (
              <option key={k.id} value={k.id}>
                {PROVIDER_NAME[k.provider]} · {k.label} {k.key_hint}{k.enabled ? "" : " (disabled)"}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="label">Model</span>
          <select
            className="field !text-sm !py-2.5"
            value={currentValid ? feature.model : ""}
            disabled={busy}
            onChange={(e) => pickModel(e.target.value)}
          >
            {!currentValid && <option value="">Choose a model…</option>}
            {choices.map((m) => (
              <option key={m.model} value={m.model}>
                {m.label} · {priceText(m)}
              </option>
            ))}
            {extra.length > 0 && (
              <optgroup label="Also available on this key">
                {extra.map((id) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </label>
      </div>
      {currentModel && Number(currentModel.input_usd) === 0 && Number(currentModel.output_usd) === 0 && (
        <p className="text-white/45 text-xs">
          No prices set for {currentModel.label}, so its cost shows as $0. Add them under <b>AI models &amp; prices</b>.
        </p>
      )}
      {currentModel && selectedKey && currentModel.provider !== selectedKey.provider && (
        <p className="text-amber-300 text-xs">
          ! {currentModel.label} is an {PROVIDER_NAME[currentModel.provider]} model but this key is for {PROVIDER_NAME[selectedKey.provider]}, so this feature won&apos;t run until you pick a matching model.
        </p>
      )}
      {pendingSecret && !secretMissing && (
        <p className="text-amber-300 text-xs">Choose a model to finish switching to the {PROVIDER_NAME[pendingSecret]} function secret.</p>
      )}
      {secretMissing && secretProvider && (
        <p className="text-amber-300 text-xs">
          ! No {PROVIDER_NAME[secretProvider]} function secret is set, so this feature can&apos;t make AI calls. Pick another key or add one under AI keys.
        </p>
      )}
      {listFailed && (
        <p className="text-amber-300 text-xs">! Couldn&apos;t load this key&apos;s other models. Test the key under AI keys.</p>
      )}
      {selectedKey && !selectedKey.enabled && (
        <p className="text-amber-300 text-xs">! The selected key is disabled, so this feature won&apos;t make AI calls.</p>
      )}
      {error && <p className="text-rose-400 text-xs">{error}</p>}
    </div>
  );
}
