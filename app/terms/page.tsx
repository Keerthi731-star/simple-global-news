import Link from "next/link";

export default function TermsPage() {
  return (
    <main className="min-h-screen bg-slate-950 text-slate-100">
      <div className="mx-auto max-w-3xl px-4 py-10">
        <Link
          href="/"
          className="text-xs font-medium text-emerald-400 underline hover:text-emerald-300"
        >
          ← Back to Briefings
        </Link>

        <h1 className="mt-4 text-2xl font-bold tracking-tight sm:text-3xl">
          Terms of Service
        </h1>
        <p className="mt-1 text-xs text-slate-400">
          Last updated: December 12, 2026
        </p>

        <div className="mt-6 space-y-5 text-sm leading-relaxed text-slate-300">
          <section>
            <h2 className="text-base font-semibold text-slate-100">
              1. Educational Purpose
            </h2>
            <p className="mt-1">
              Simple Global Briefing is provided for general news awareness,
              Group Discussion (GD), and interview preparation for students.
              AI-generated summaries and feedback are study aids and should not
              be treated as official legal, financial, or career advice.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-slate-100">
              2. Third-Party Sources &amp; Accuracy
            </h2>
            <p className="mt-1">
              Articles link to external publishers; original reporting belongs
              to its respective source. Automated AI summaries may occasionally
              contain inaccuracies—always verify critical facts on the original
              article before citing them in exams or interviews.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-slate-100">
              3. Acceptable Use
            </h2>
            <p className="mt-1">
              Please use the briefing and practice tools fairly without
              attempting to abuse API limits, scrape restricted endpoints, or
              submit harmful or unlawful content.
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}