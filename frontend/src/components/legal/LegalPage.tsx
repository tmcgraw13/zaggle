import Link from "next/link";

/** Plain reading layout for the terms, privacy and support pages. */
export default function LegalPage({ title, updated, children }: { title: string; updated?: string; children: React.ReactNode }) {
  return (
    <main className="max-w-2xl mx-auto px-5 py-10 text-white/80 leading-relaxed">
      <Link href="/" className="text-zap text-sm font-bold">
        ← Zaggle
      </Link>
      <h1 className="text-3xl font-black text-white mt-4">{title}</h1>
      {updated && <p className="text-white/40 text-sm mt-1">Last updated {updated}</p>}
      <div className="mt-6 space-y-4 [&_h2]:text-white [&_h2]:font-black [&_h2]:text-lg [&_h2]:pt-4 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1 [&_a]:text-zap [&_a]:underline">
        {children}
      </div>
    </main>
  );
}

export const SUPPORT_EMAIL = "support@zaggle.io";
