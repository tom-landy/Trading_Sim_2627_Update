import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, Megaphone, Shield, Trophy } from 'lucide-react';
import { usePublicState } from '@client/lib/socket';
import { apiRequest } from '@client/lib/api';
import { formatMoney, formatTime } from '@client/lib/format';
import { ShapeGraphic } from '@client/components/ShapeGraphic';
import { TeamAvatar } from '@client/components/TeamAvatar';
import { Modal } from '@client/components/Modal';

export function LiveBoardPage() {
  const { state, error } = usePublicState();
  const navigate = useNavigate();
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [adminPassword, setAdminPassword] = useState('');
  const [adminError, setAdminError] = useState('');
  const [adminSubmitting, setAdminSubmitting] = useState(false);

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminError('');
    setAdminSubmitting(true);
    try {
      const candidate = adminPassword.trim();
      await apiRequest<{ ok: boolean }>('/api/admin/login', {
        method: 'POST',
        body: { password: candidate },
      });
      sessionStorage.setItem('trading-admin-key', candidate);
      setAdminModalOpen(false);
      setAdminPassword('');
      navigate('/admin');
    } catch (err) {
      setAdminError((err as Error).message || 'Invalid password');
    } finally {
      setAdminSubmitting(false);
    }
  };

  if (error && !state) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-12">
        <div className="surface-card rounded-2xl p-6 text-center">
          <p className="font-semibold text-red-700">{error}</p>
        </div>
      </main>
    );
  }

  if (!state) {
    return (
      <main className="mx-auto max-w-[1520px] px-4 py-12 sm:px-6">
        <div className="surface-card rounded-2xl p-10 text-center text-slate-600">
          Loading live trading board...
        </div>
      </main>
    );
  }

  const { meta, shapes, teams, winner } = state;

  return (
    <main className="mx-auto max-w-[1520px] space-y-6 px-4 py-6 pb-16 sm:px-6">
      {/* Top Bar */}
      <header className="surface-card flex flex-wrap items-center justify-between gap-4 rounded-2xl px-5 py-4 sm:px-6">
        <div className="flex flex-wrap items-center gap-4">
          <img
            src="/bexhill-logo.svg"
            alt="Bexhill 6th Form College"
            className="h-14 w-auto rounded-lg bg-white object-contain"
          />
          <div className="border-l border-stone-200 pl-4">
            <h1 className="font-display text-3xl leading-none text-slate-900 sm:text-4xl">
              {meta.title}
            </h1>
            {meta.subtitle && <p className="mt-1 text-sm text-slate-600">{meta.subtitle}</p>}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="rounded-xl bg-slate-900 px-4 py-2 text-center text-white">
            <div className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              Active Market
            </div>
            <div className="font-display text-2xl leading-tight">{meta.roundLabel}</div>
          </div>

          <button
            id="openAdminBtn"
            type="button"
            onClick={() => {
              setAdminError('');
              setAdminModalOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 transition hover:bg-stone-100"
          >
            <Shield className="h-4 w-4 text-slate-600" />
            Admin Login
          </button>
        </div>
      </header>

      {/* Live Announcement Banner */}
      {meta.announcement && (
        <section
          aria-label="Market announcement"
          className="flex items-center gap-3 rounded-xl border border-teal-200 bg-teal-50/90 px-5 py-3 text-teal-950"
        >
          <Megaphone className="h-5 w-5 shrink-0 text-teal-700" />
          <p className="text-sm font-semibold sm:text-base">{meta.announcement}</p>
        </section>
      )}

      {/* Live Shape Prices */}
      <section aria-labelledby="shape-prices-heading" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="shape-prices-heading" className="font-display text-3xl text-slate-900">
            Live Shape Prices
          </h2>
          {meta.updatedAt && (
            <span id="updatedAt" className="text-xs font-medium text-slate-500">
              Updated {formatTime(meta.updatedAt)}
            </span>
          )}
        </div>

        <div
          id="shapesGrid"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5"
        >
          {shapes.map((shape) => (
            <article
              key={shape.id}
              style={{ backgroundColor: shape.color || '#0f766e' }}
              className="flex flex-col items-center justify-between rounded-2xl p-6 text-center text-white shadow-md transition-transform duration-150 hover:-translate-y-0.5"
            >
              <div className="flex h-24 w-24 items-center justify-center rounded-2xl bg-white/12 p-2">
                <ShapeGraphic shape={shape} />
              </div>
              <h3 className="font-display mt-4 text-2xl tracking-wide text-white/95">
                {shape.name}
              </h3>
              <div className="font-display tabular-nums mt-1 text-5xl leading-none sm:text-6xl">
                {formatMoney(shape.price)}
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Country Cards */}
      <section aria-labelledby="country-cards-heading" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="country-cards-heading" className="font-display text-3xl text-slate-900">
            Country Cards ({teams.length})
          </h2>
          <Link
            to="/register"
            className="text-sm font-semibold text-teal-700 underline-offset-4 hover:underline"
          >
            Register a new country →
          </Link>
        </div>

        {teams.length === 0 ? (
          <div className="surface-card rounded-2xl p-8 text-center text-slate-500">
            No countries registered yet. Teams can join from{' '}
            <Link to="/register" className="font-semibold text-teal-700 underline">
              Register Team
            </Link>{' '}
            or be imported in Admin.
          </div>
        ) : (
          <div
            id="teamCards"
            className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6"
          >
            {teams.map((team) => (
              <Link
                key={team.id}
                to={`/team/${team.id}`}
                title={`Open ${team.name} portal`}
                className="surface-card group flex flex-col gap-2.5 rounded-2xl p-3.5 transition hover:-translate-y-0.5 hover:border-slate-400"
              >
                <TeamAvatar name={team.name} flagUrl={team.flagUrl} size="md" />
                <div className="space-y-0.5">
                  <h3 className="font-display truncate text-2xl text-slate-900 group-hover:text-teal-800">
                    {team.name}
                  </h3>
                  {meta.revealWinner && team.cash !== undefined ? (
                    <div className="tabular-nums text-base font-bold text-teal-700">
                      {formatMoney(team.cash)}
                    </div>
                  ) : (
                    <div className="text-xs font-medium text-slate-500">
                      Tap to open team portal
                    </div>
                  )}
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Revealed Leaderboard */}
      {meta.revealWinner && (
        <section id="leaderboardSection" aria-labelledby="leaderboard-heading" className="space-y-3">
          <h2 id="leaderboard-heading" className="font-display text-3xl text-slate-900">
            Final Leaderboard
          </h2>
          <div className="surface-card overflow-hidden rounded-2xl">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-stone-200 bg-stone-100/80 text-xs font-bold tracking-wider text-slate-600 uppercase">
                  <th className="px-5 py-3.5">Rank</th>
                  <th className="px-5 py-3.5">Country</th>
                  <th className="px-5 py-3.5 text-right">Cash</th>
                </tr>
              </thead>
              <tbody id="leaderboardBody" className="divide-y divide-stone-200">
                {teams.map((team) => (
                  <tr
                    key={team.id}
                    className={team.rank === 1 ? 'bg-amber-50 font-bold text-slate-950' : ''}
                  >
                    <td className="tabular-nums px-5 py-3.5 text-sm font-bold">#{team.rank}</td>
                    <td className="px-5 py-3.5 text-base font-semibold">{team.name}</td>
                    <td className="tabular-nums px-5 py-3.5 text-right text-base font-bold text-teal-800">
                      {formatMoney(team.cash)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Winner Reveal Banner / Modal */}
      {meta.revealWinner && winner && (
        <div
          id="winnerReveal"
          className="animate-pop fixed right-5 bottom-5 z-40 max-w-md rounded-2xl border-2 border-amber-400 bg-slate-950 p-5 text-white shadow-2xl"
        >
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-amber-400/20 p-2.5 text-amber-300">
              <Trophy className="h-6 w-6" />
            </div>
            <div>
              <div className="text-xs font-bold tracking-wider text-amber-300 uppercase">
                Winner Reveal
              </div>
              <p id="winnerText" className="font-display mt-0.5 text-3xl leading-tight">
                {winner.name} wins with {formatMoney(winner.cash)}!
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Buzzer Active Overlay */}
      {meta.paused && (
        <div
          id="pausedOverlay"
          className="fixed inset-0 z-50 flex items-center justify-center bg-red-950/90 p-6 text-center text-white backdrop-blur-sm"
        >
          <div className="animate-pop max-w-2xl space-y-4 rounded-3xl border-2 border-red-400/60 bg-red-900/90 px-10 py-12 shadow-2xl">
            <AlertTriangle className="mx-auto h-16 w-16 text-amber-300" />
            <h2 className="font-display text-6xl tracking-wide sm:text-7xl">Buzzer Active</h2>
            <p className="text-xl font-medium text-red-100">
              {meta.announcement || 'Stop immediately and wait for instructions.'}
            </p>
          </div>
        </div>
      )}

      {/* Admin Login Modal */}
      <Modal
        open={adminModalOpen}
        title="Admin Login"
        onClose={() => setAdminModalOpen(false)}
      >
        <form onSubmit={handleAdminLogin} className="space-y-4">
          <p className="text-sm text-slate-600">
            Enter your admin password to open the Trading Simulation Control Center.
          </p>
          <input
            type="password"
            autoFocus
            required
            value={adminPassword}
            onChange={(e) => setAdminPassword(e.target.value)}
            placeholder="Admin password"
            className="w-full rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
          />
          {adminError && <p className="text-sm font-semibold text-red-700">{adminError}</p>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAdminModalOpen(false)}
              className="rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-stone-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={adminSubmitting}
              className="rounded-xl bg-slate-900 px-5 py-2 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
            >
              {adminSubmitting ? 'Checking...' : 'Enter Admin'}
            </button>
          </div>
        </form>
      </Modal>
    </main>
  );
}
