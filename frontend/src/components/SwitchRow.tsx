import type { IconType } from "react-icons";

/** A setting with an on / off switch. `children` go underneath, for explanations and errors. */
export default function SwitchRow({ icon: Icon, title, on, onToggle, disabled = false, children }: {
  icon: IconType;
  title: string;
  on: boolean;
  onToggle: () => void;
  disabled?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div>
      <div className="flex items-center gap-3 font-bold">
        <Icon size={17} className="text-white/50" />
        <span className="flex-1">{title}</span>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label={title}
          disabled={disabled}
          onClick={onToggle}
          className={`relative w-12 h-7 rounded-full transition-colors disabled:opacity-50 ${on ? "bg-zap" : "bg-white/15"}`}
        >
          <span
            className={`absolute top-1 left-1 w-5 h-5 rounded-full transition-transform ${on ? "translate-x-5 bg-ink" : "bg-white"}`}
          />
        </button>
      </div>
      {children}
    </div>
  );
}
