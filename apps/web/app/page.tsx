import Link from 'next/link';

export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-6 p-6">
      <h1 className="text-3xl font-bold">Live Bus Tracker</h1>
      <p className="text-lg text-muted">
        See your bus move live and know when it reaches your stop. Riders open the link their transport office
        shares, like <code className="rounded bg-surface-2 px-1">/t/your-college</code>.
      </p>
      <div className="flex flex-wrap gap-3">
        <Link className="rounded-lg bg-primary px-4 py-3 font-medium text-primary-text" href="/admin">
          Transport office sign in
        </Link>
        <Link className="rounded-lg border border-border px-4 py-3 font-medium" href="/drive">
          Driver (browser)
        </Link>
      </div>
    </main>
  );
}
