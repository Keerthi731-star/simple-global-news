export default function Loading() {
  return (
    <main className="min-h-screen bg-slate-950 text-slate-100">
      <div className="mx-auto max-w-3xl space-y-4 px-4 py-10">
        <div className="h-8 w-56 animate-pulse rounded-lg bg-slate-900" />
        <div className="h-32 animate-pulse rounded-xl bg-slate-900/70" />
        <div className="h-32 animate-pulse rounded-xl bg-slate-900/70" />
      </div>
    </main>
  );
}