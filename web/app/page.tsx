import { Suspense } from "react";

const CITIES = [
  "Karachi",
  "Lahore",
  "Islamabad",
  "Rawalpindi",
  "Faisalabad",
  "Multan",
  "Peshawar",
  "Quetta",
  "Remote",
];

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-4 py-12 sm:py-20">
      <header className="text-center">
        <h1 className="text-4xl font-bold tracking-tight text-emerald-700 sm:text-5xl">
          JobMate
        </h1>
        <p className="mt-3 text-base text-zinc-600 sm:text-lg">
          Every job in Pakistan, in one place. See how well you match and apply
          with a tailored application.
        </p>
      </header>

      {/* Only the URL-dependent part waits for searchParams; the header above is prerendered. */}
      <Suspense fallback={<SearchForm />}>
        <SearchArea searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function SearchArea({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  const { q, city } = await searchParams;
  const query = typeof q === "string" ? q.trim() : "";
  const selectedCity = typeof city === "string" ? city : "";

  return (
    <>
      <SearchForm query={query} city={selectedCity} />
      {query && (
        <p className="mt-8 rounded-xl border border-dashed border-zinc-300 p-4 text-center text-zinc-600">
          Searching for <strong>{query}</strong>
          {selectedCity && (
            <>
              {" "}in <strong>{selectedCity}</strong>
            </>
          )}
          . Job results are coming soon.
        </p>
      )}
    </>
  );
}

// Plain GET form: the search lives in the URL (/?q=...&city=...), so results can be shared and bookmarked.
function SearchForm({ query = "", city = "" }: { query?: string; city?: string }) {
  return (
    <form action="/" method="get" className="mt-8 flex flex-col gap-3 sm:flex-row">
      <input
        type="search"
        name="q"
        defaultValue={query}
        placeholder="Search any job, e.g. React developer, accountant"
        aria-label="Job title or keyword"
        className="h-12 flex-1 rounded-xl border border-zinc-300 bg-white px-4 text-base outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
      />
      <select
        name="city"
        defaultValue={city}
        aria-label="City"
        className="h-12 rounded-xl border border-zinc-300 bg-white px-3 text-base outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100 sm:w-40"
      >
        <option value="">All cities</option>
        {CITIES.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>
      <button
        type="submit"
        className="h-12 rounded-xl bg-emerald-700 px-6 text-base font-semibold text-white hover:bg-emerald-800"
      >
        Search
      </button>
    </form>
  );
}
