import Link from "next/link";

export default function PrivacyPage() {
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
          Privacy Policy
        </h1>
        <p className="mt-1 text-xs text-slate-400">
          Last updated: December 12, 2026
        </p>

        <div className="mt-6 space-y-5 text-sm leading-relaxed text-slate-300">
          <section>
            <h2 className="text-base font-semibold text-slate-100">
              1. Information We Collect
            </h2>
            <p className="mt-1">
              You can read daily news briefings and summaries without signing in.
              If you choose to sign in with Google, we receive basic profile
              details (such as your email address and display name) from
              Supabase Authentication to sync your daily reading progress and
              streak across sessions.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-slate-100">
              2. How We Use AI &amp; News Sources
            </h2>
            <p className="mt-1">
              News headlines and snippets are sourced from third-party feeds
              (such as The Guardian and public RSS feeds) and processed via the
              Gemini API to generate concise study briefings and GD/interview
              practice feedback. Avoid entering sensitive personal data into
              practice prompts.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-slate-100">
              3. Local Storage &amp; Data Retention
            </h2>
            <p className="mt-1">
              We use browser storage (such as localStorage) to remember your
              daily completed briefings on your device. Signed-in streak records
              remain in Supabase until you sign out or request account data
              removal.
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}