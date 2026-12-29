export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="label">{title}</h2>
      {children}
    </section>
  );
}

export function Tile({ value, label, highlight }: { value: React.ReactNode; label: string; highlight?: boolean }) {
  return (
    <div className={`rounded-2xl p-3 border ${highlight ? "bg-zap/10 border-zap/40" : "bg-white/[0.04] border-white/[0.06]"}`}>
      <p className={`text-2xl font-black tabular-nums ${highlight ? "text-zap" : ""}`}>{value}</p>
      <p className="text-[10px] font-bold uppercase tracking-wider text-white/40 mt-0.5">{label}</p>
    </div>
  );
}

export function StatusChip({ status }: { status: string }) {
  const style =
    status === "ok" || status === "approved"
      ? "bg-zap/15 text-zap"
      : status === "pending"
      ? "bg-white/10 text-white/70"
      : status === "rejected"
      ? "bg-white/10 text-white/50"
      : "bg-amber-300/15 text-amber-300";
  const label = status.replace(/_/g, " ");
  const icon = status === "ok" || status === "approved" ? "✓ " : status === "pending" ? "• " : status === "rejected" ? "✕ " : "! ";
  return <span className={`chip ${style}`}>{icon}{label}</span>;
}

export function Switch({ on, label, onClick, disabled }: { on: boolean; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      role="switch"
      aria-checked={on}
      aria-label={`${label} ${on ? "on" : "off"}`}
      onClick={onClick}
      disabled={disabled}
      className={`relative w-14 h-8 rounded-full transition-colors flex-shrink-0 disabled:opacity-50 ${
        on ? "bg-zap" : "bg-white/15"
      }`}
    >
      <span className={`absolute top-1 w-6 h-6 rounded-full transition-all ${on ? "left-7 bg-ink" : "left-1 bg-white"}`} />
      <span className="sr-only">{on ? "On" : "Off"}</span>
    </button>
  );
}
