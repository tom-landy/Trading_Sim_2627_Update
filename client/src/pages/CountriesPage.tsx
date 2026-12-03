import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Flag, Landmark, Search } from 'lucide-react';
import { usePublicState } from '@client/lib/socket';
import { TeamAvatar } from '@client/components/TeamAvatar';

export function CountriesPage() {
  const { state } = usePublicState();
  const [query, setQuery] = useState('');

  const teams = useMemo(() => {
    const list = state?.teams || [];
    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter((t) => t.name.toLowerCase().includes(q));
  }, [state, query]);

  return (
    <main className="mx-auto max-w-[1440px] space-y-6 px-4 py-6 pb-16 sm:px-6">
      <header className="surface-card flex flex-wrap items-center justify-between gap-4 rounded-2xl px-5 py-4 sm:px-6">
        <div className="flex items-center gap-4">
          <img
            src="/bexhill-logo.svg"
            alt="Bexhill 6th Form College"
            className="h-12 w-auto rounded-lg bg-white object-contain"
          />
          <div>
            <h1 className="font-display text-3xl leading-none text-slate-900">Country Portals</h1>
            <p className="mt-1 text-sm text-slate-600">
              Tap your country card to log in with your team PIN.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span
            id="countriesRound"
            className="rounded-xl bg-slate-900 px-4 py-2 font-display text-xl text-white"
          >
            {state?.meta.roundLabel || 'Round 1'}
          </span>
          <Link
            to="/register"
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-stone-100"
          >
            <Flag className="h-4 w-4" />
            Register Team
          </Link>
          <Link
            to="/banker"
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-stone-100"
          >
            <Landmark className="h-4 w-4" />
            Banker
          </Link>
        </div>
      </header>

      <section className="surface-card space-y-5 rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-3xl text-slate-900">
            All Countries ({teams.length})
          </h2>
          <label className="relative w-full max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search countries..."
              className="w-full rounded-xl border border-stone-300 bg-white py-2 pr-4 pl-10 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
            />
          </label>
        </div>

        {teams.length === 0 ? (
          <div className="rounded-xl border border-dashed border-stone-300 p-10 text-center text-slate-500">
            {query ? 'No matching countries found.' : 'No countries have registered yet.'}
          </div>
        ) : (
          <div
            id="countriesGrid"
            className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4"
          >
            {teams.map((team) => (
              <Link
                key={team.id}
                to={`/team/${team.id}`}
                className="group flex flex-col gap-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs transition hover:-translate-y-0.5 hover:border-teal-600 hover:shadow-md"
              >
                <TeamAvatar name={team.name} flagUrl={team.flagUrl} size="lg" />
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display truncate text-2xl text-slate-900">{team.name}</h3>
                  <span className="shrink-0 rounded-lg bg-teal-50 px-3 py-1.5 text-xs font-bold text-teal-800 group-hover:bg-teal-700 group-hover:text-white">
                    Open Portal
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
