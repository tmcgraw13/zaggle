export interface Dashboard {
  totals: {
    players: number;
    with_profile: number;
    new_today: number;
    new_7d: number;
    active_today: number;
    active_7d: number;
    games_7d: number;
    ai_calls_month: number;
    ai_cost_month: number;
  };
  daily: { day: string; signups: number; active: number; games: number; ai_calls: number; ai_cost: number }[];
  recent_players: { display_name: string; icon: string; created_at: string }[];
  recent_ai: {
    created_at: string;
    feature: string;
    model: string | null;
    input_tokens: number;
    output_tokens: number;
    cost_usd: number;
    status: string;
    error: string | null;
    latency_ms: number | null;
  }[];
}

export interface Flag {
  key: string;
  enabled: boolean;
  description: string;
  updated_at: string;
}

export type Provider = "anthropic" | "openai";
export const PROVIDER_NAME: Record<Provider, string> = { anthropic: "Anthropic", openai: "OpenAI" };

export interface AiKey {
  id: string;
  label: string;
  provider: Provider;
  key_hint: string;
  enabled: boolean;
  last_checked_at: string | null;
  last_check_ok: boolean | null;
  last_check_note: string | null;
  created_at: string;
}

/** A provider key set as an Edge Function secret (`make secrets-prod`) instead of in this panel. */
export interface AiSecret {
  provider: Provider;
  key_hint: string;
  last_checked_at: string | null;
  last_check_ok: boolean | null;
  last_check_note: string | null;
}

export interface AiFeature {
  feature: string;
  label: string;
  description: string;
  enabled: boolean;
  key_id: string | null;
  model: string;
}

export interface AiModel {
  model: string;
  provider: Provider;
  label: string;
  input_usd: number;
  output_usd: number;
  cache_read_usd: number;
  selectable: boolean;
}

export interface Challenge {
  challenge_date: string;
  letters: string;
  status: "pending" | "needs_attention" | "approved" | "rejected";
  ai_review: {
    skipped?: string;
    candidates_reviewed?: number;
    rounds?: number;
    fallback?: string;
    verdict?: string;
    opening_hand_score?: number;
    issues?: { kind: string; detail: string }[];
    summary?: string;
    model?: string;
    error?: string;
  } | null;
  reviewed_by: string | null;
}

export interface DailyRetention {
  profiles: number;
  activated: number;
  starts: number;
  finished: number;
  eligible1: number;
  returned1: number;
  eligible7: number;
  returned7: number;
}

export interface DailyStat {
  challenge_date: string;
  players: number;
  avg_score: number;
  top_score: number;
}

/** For panels that load their own rows: reload when `refreshes` changes, and report how many are waiting. */
export interface QueueProps {
  refreshes: number;
  onCount: (waiting: number) => void;
}
