import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  CheckCircle2,
  Clock,
  KeyRound,
  LogOut,
  XCircle,
} from 'lucide-react';
import type { BankerAction, BankerRequest, TeamPortalState } from '@shared/types';
import { apiRequest } from '@client/lib/api';
import { getSocket } from '@client/lib/socket';
import { formatMoney, formatTime } from '@client/lib/format';
import { TeamAvatar } from '@client/components/TeamAvatar';

const QUICK_AMOUNTS = [50, 100, 200, 500, 1000];

export function TeamPortalPage() {
  const { teamId = '' } = useParams();
  const navigate = useNavigate();

  const storageKey = `team-pin-${teamId}`;
  const [pin, setPin] = useState<string>(() => sessionStorage.getItem(storageKey) || '');
  const [pinInput, setPinInput] = useState('');
  const [loginError, setLoginError] = useState('');
  const [team, setTeam] = useState<TeamPortalState | null>(null);
  const [loading, setLoading] = useState<boolean>(Boolean(pin));

  const [action, setAction] = useState<BankerAction>('deposit');
  const [amount, setAmount] = useState<string>('100');
  const [note, setNote] = useState('');
  const [txStatus, setTxStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadState = useCallback(
    async (activePin: string) => {
      const data = await apiRequest<{ ok: true; team: TeamPortalState }>(
        `/api/team/${teamId}/state`,
        {
          headers: {
            'x-team-id': teamId,
            'x-team-pin': activePin,
          },
        },
      );
      setTeam(data.team);
    },
    [teamId],
  );

  // Initial load if PIN already in sessionStorage
  useEffect(() => {
    if (!pin || !teamId) {
      setLoading(false);
      return;
    }
    let active = true;
    loadState(pin)
      .catch(() => {
        if (!active) return;
        sessionStorage.removeItem(storageKey);
        setPin('');
        setTeam(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [pin, teamId, storageKey, loadState]);

  // Authenticated Socket.IO team room subscription
  useEffect(() => {
    if (!pin || !teamId) return;
    const socket = getSocket();

    const joinRoom = () => {
      socket.emit('auth:team', { teamId, pin });
    };

    const handleTeamUpdate = (updated: TeamPortalState) => {
      if (updated.id === teamId) {
        setTeam(updated);
      }
    };

    const handleTeamDeleted = (payload: { teamId: string }) => {
      if (payload.teamId === teamId) {
        sessionStorage.removeItem(storageKey);
        setPin('');
        setTeam(null);
        navigate('/countries');
      }
    };

    joinRoom();
    socket.on('connect', joinRoom);
    socket.on('team:update', handleTeamUpdate);
    socket.on('team:deleted', handleTeamDeleted);

    return () => {
      socket.off('connect', joinRoom);
      socket.off('team:update', handleTeamUpdate);
      socket.off('team:deleted', handleTeamDeleted);
    };
  }, [pin, teamId, storageKey, navigate]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    try {
      const candidate = pinInput.trim();
      const data = await apiRequest<{ ok: true; team: TeamPortalState }>('/api/team/login', {
        method: 'POST',
        body: { teamId, pin: candidate },
      });
      sessionStorage.setItem(storageKey, candidate);
      setPin(candidate);
      setTeam(data.team);
      setPinInput('');
    } catch (err) {
      setLoginError((err as Error).message || 'Invalid PIN');
    }
  };

  const handleSubmitTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    setTxStatus(null);
    setSubmitting(true);
    try {
      const numericAmount = Number(amount);
      const data = await apiRequest<{ ok: true; request: BankerRequest; team: TeamPortalState }>(
        `/api/team/${teamId}/transaction`,
        {
          method: 'POST',
          headers: {
            'x-team-id': teamId,
            'x-team-pin': pin,
          },
          body: { action, amount: numericAmount, note },
        },
      );
      setTeam(data.team);
      setNote('');
      setTxStatus({
        kind: 'ok',
        text: `${action === 'deposit' ? 'Deposit' : 'Withdrawal'} request for ${formatMoney(numericAmount)} sent to the Banker.`,
      });
    } catch (err) {
      setTxStatus({ kind: 'error', text: (err as Error).message || 'Transaction failed' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = () => {
    sessionStorage.removeItem(storageKey);
    setPin('');
    setTeam(null);
    navigate('/countries');
  };

  if (loading) {
    return (
      <main className="mx-auto max-w-lg px-4 py-12">
        <div className="surface-card rounded-2xl p-8 text-center text-slate-600">
          Opening team portal...
        </div>
      </main>
    );
  }

  if (!team) {
    return (
      <main className="mx-auto max-w-md px-4 py-12">
        <section id="teamLogin" className="surface-card space-y-5 rounded-2xl p-7">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-teal-50 p-2.5 text-teal-700">
              <KeyRound className="h-6 w-6" />
            </div>
            <div>
              <h1 className="font-display text-3xl leading-none text-slate-900">
                Team Portal Login
              </h1>
              <p className="mt-1 text-sm text-slate-600">Enter your 4-digit team PIN to continue.</p>
            </div>
          </div>

          <form id="teamLoginForm" onSubmit={handleLogin} className="space-y-4">
            <input
              id="teamPinInput"
              type="password"
              inputMode="numeric"
              autoFocus
              required
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="Team PIN"
              className="w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-center text-xl font-bold tracking-[0.25em] text-slate-900 focus:border-teal-600 focus:outline-none"
            />
            {loginError && (
              <p id="teamLoginError" className="text-sm font-semibold text-red-700">
                {loginError}
              </p>
            )}
            <button
              type="submit"
              className="w-full rounded-xl bg-teal-700 px-4 py-3 text-base font-bold text-white transition hover:bg-teal-800"
            >
              Open Team Portal
            </button>
          </form>

          <div className="text-center">
            <Link to="/countries" className="text-sm font-semibold text-slate-600 hover:underline">
              ← Back to All Countries
            </Link>
          </div>
        </section>
      </main>
    );
  }

  const pendingCount = team.requests.filter((r) => r.status === 'pending').length;
  const approvedCount = team.requests.filter((r) => r.status === 'approved').length;
  const rejectedCount = team.requests.filter((r) => r.status === 'rejected').length;

  return (
    <main id="teamPanel" className="mx-auto max-w-4xl space-y-5 px-4 py-6 pb-16 sm:px-6">
      {/* Header */}
      <header className="surface-card flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
        <div className="flex items-center gap-4">
          <TeamAvatar name={team.name} flagUrl={team.flagUrl} size="sm" />
          <div>
            <h1 id="teamName" className="font-display text-4xl leading-none text-slate-900">
              {team.name}
            </h1>
            <span
              id="teamRound"
              className="mt-1 inline-block rounded-lg bg-slate-900 px-2.5 py-0.5 text-xs font-bold text-white"
            >
              {team.meta.roundLabel}
            </span>
          </div>
        </div>

        <button
          id="teamLogoutBtn"
          type="button"
          onClick={handleLogout}
          className="inline-flex items-center gap-2 rounded-xl bg-red-700 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-red-800"
        >
          <LogOut className="h-4 w-4" />
          Logout
        </button>
      </header>

      {/* Paused Warning */}
      {team.meta.paused && (
        <div className="flex items-center gap-3 rounded-2xl border-2 border-red-400 bg-red-50 px-5 py-4 text-red-900">
          <AlertTriangle className="h-6 w-6 shrink-0 text-red-700" />
          <div>
            <div className="font-bold">Buzzer Active — Trading Paused</div>
            <div className="text-sm">{team.meta.announcement}</div>
          </div>
        </div>
      )}

      {/* Balance & Request Summary */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <article className="surface-card rounded-2xl p-6">
          <h2 className="text-xs font-bold tracking-wider text-slate-500 uppercase">Bank Balance</h2>
          <div
            id="teamBalance"
            className="font-display tabular-nums mt-2 text-6xl leading-none text-teal-800"
          >
            {formatMoney(team.bankBalance)}
          </div>
        </article>

        <article className="surface-card flex flex-col justify-between rounded-2xl p-6">
          <h2 className="text-xs font-bold tracking-wider text-slate-500 uppercase">
            Request Summary
          </h2>
          <div id="teamAssets" className="mt-3 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-amber-50 p-2.5">
              <div className="tabular-nums text-2xl font-bold text-amber-800">{pendingCount}</div>
              <div className="text-xs font-semibold text-amber-700">Pending</div>
            </div>
            <div className="rounded-xl bg-emerald-50 p-2.5">
              <div className="tabular-nums text-2xl font-bold text-emerald-800">{approvedCount}</div>
              <div className="text-xs font-semibold text-emerald-700">Approved</div>
            </div>
            <div className="rounded-xl bg-red-50 p-2.5">
              <div className="tabular-nums text-2xl font-bold text-red-800">{rejectedCount}</div>
              <div className="text-xs font-semibold text-red-700">Rejected</div>
            </div>
          </div>
        </article>
      </section>

      {/* Deposit / Withdraw Form */}
      <section className="surface-card space-y-4 rounded-2xl p-6">
        <h2 className="font-display text-3xl text-slate-900">Account Actions</h2>

        <form id="teamTxForm" onSubmit={handleSubmitTransaction} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setAction('deposit')}
              className={[
                'flex items-center justify-center gap-2 rounded-xl border-2 px-4 py-3 text-base font-bold transition',
                action === 'deposit'
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                  : 'border-stone-200 bg-white text-slate-600 hover:bg-stone-50',
              ].join(' ')}
            >
              <ArrowDownCircle className="h-5 w-5" />
              Deposit
            </button>

            <button
              type="button"
              onClick={() => setAction('withdraw')}
              className={[
                'flex items-center justify-center gap-2 rounded-xl border-2 px-4 py-3 text-base font-bold transition',
                action === 'withdraw'
                  ? 'border-amber-600 bg-amber-50 text-amber-900'
                  : 'border-stone-200 bg-white text-slate-600 hover:bg-stone-50',
              ].join(' ')}
            >
              <ArrowUpCircle className="h-5 w-5" />
              Withdraw
            </button>
          </div>

          <div className="space-y-2">
            <label htmlFor="teamAmount" className="block text-xs font-bold text-slate-600 uppercase">
              Amount (£)
            </label>
            <input
              id="teamAmount"
              type="number"
              min={1}
              step={1}
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="tabular-nums w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-2xl font-bold text-slate-900 focus:border-teal-600 focus:outline-none"
            />
            <div className="flex flex-wrap gap-2">
              {QUICK_AMOUNTS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAmount(String(preset))}
                  className="tabular-nums rounded-lg border border-stone-300 bg-stone-50 px-3 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-stone-200"
                >
                  {formatMoney(preset)}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="teamNote" className="mb-1 block text-xs font-bold text-slate-600 uppercase">
              Optional Note
            </label>
            <input
              id="teamNote"
              type="text"
              maxLength={200}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. 2 circles sold, scissors rental"
              className="w-full rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-teal-700 px-5 py-3.5 text-base font-bold text-white transition hover:bg-teal-800 disabled:opacity-50"
          >
            {submitting
              ? 'Submitting...'
              : `Submit ${action === 'deposit' ? 'Deposit' : 'Withdrawal'} Request`}
          </button>
        </form>

        {txStatus && (
          <p
            id="teamStatus"
            className={`rounded-xl px-4 py-2.5 text-sm font-semibold ${
              txStatus.kind === 'ok'
                ? 'bg-emerald-50 text-emerald-900'
                : 'bg-red-50 text-red-800'
            }`}
          >
            {txStatus.text}
          </p>
        )}
      </section>

      {/* Request History */}
      <section className="surface-card space-y-4 rounded-2xl p-6">
        <h2 className="font-display text-3xl text-slate-900">Request Status</h2>
        {team.requests.length === 0 ? (
          <p className="text-sm text-slate-500">No requests submitted yet.</p>
        ) : (
          <div id="teamRequestsList" className="space-y-2.5">
            {team.requests.map((req) => (
              <article
                key={req.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 bg-white px-4 py-3"
              >
                <div>
                  <div className="tabular-nums font-bold text-slate-900">
                    {req.action.toUpperCase()} {formatMoney(req.amount)}
                  </div>
                  <div className="text-xs text-slate-500">
                    Requested {formatTime(req.requestedAt)}
                    {req.note ? ` · ${req.note}` : ''}
                  </div>
                </div>

                <span
                  className={[
                    'inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold uppercase',
                    req.status === 'approved'
                      ? 'bg-emerald-100 text-emerald-800'
                      : req.status === 'rejected'
                        ? 'bg-red-100 text-red-800'
                        : 'bg-amber-100 text-amber-800',
                  ].join(' ')}
                >
                  {req.status === 'approved' && <CheckCircle2 className="h-3.5 w-3.5" />}
                  {req.status === 'rejected' && <XCircle className="h-3.5 w-3.5" />}
                  {req.status === 'pending' && <Clock className="h-3.5 w-3.5" />}
                  {req.status}
                </span>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
