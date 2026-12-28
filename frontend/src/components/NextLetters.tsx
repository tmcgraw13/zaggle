/** The first three tiles that will refill the rack. */
export default function NextLetters({ letters }: { letters: string[] }) {
  const preview = letters.slice(0, 3);
  return (
    <div className="flex items-center gap-1 flex-shrink-0" role="img" data-tour="next"
      aria-label={`Next letters: ${preview.join(", ").replace(/_/g, "wildcard")}`}>
      <span className="text-[10px] font-black uppercase tracking-[0.14em] text-white/65 mr-0.5">Next</span>
      {preview.map((letter, i) => (
        <span key={i}
          className={`ztile !rounded-md w-6 h-6 text-xs ${letter === "_" ? "ztile-wild" : ""}`}
          style={{ opacity: 1 - i * 0.2 }}
        >
          {letter === "_" ? "★" : letter}
        </span>
      ))}
    </div>
  );
}
