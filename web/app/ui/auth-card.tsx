/** The centered card used by the log-in, sign-up and password pages. */
export function AuthCard({ title, intro, children }: { title: string; intro?: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-4 py-10 sm:py-16">
      <div className="rounded-2xl border border-zinc-200 bg-white p-6 sm:p-8">
        <h1 className="text-2xl font-bold tracking-tight text-zinc-900">{title}</h1>
        {intro && <p className="mt-2 text-sm text-zinc-600">{intro}</p>}
        <div className="mt-6">{children}</div>
      </div>
    </main>
  );
}
