import { useCallback, useEffect, useState } from 'react';
import { Check, Landmark, LogOut, RefreshCw, X } from 'lucide-react';
import type { BankerState } from '@shared/types';
import { ApiError, apiRequest } from '@client/lib/api';
import { getSocket } from '@client/lib/socket';
import { formatMoney, formatTime } from '@client/lib/format';

export function BankerPage() {
  const [bankerKey, setBankerKey] = useState<string>(() => sessionStorage.getItem('banker-key') || '');
  const [passwordInput, setPasswordInput] = useState('');
  const [loginError, setLoginError] = useState('');
  const [state, setState] = useState<BankerState | null>(null);
  const [bannerError, setBannerError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const fetchBankerState = useCallback(async (key: string) => {
    const data = await apiRequest<BankerState>('/api/banker/state', {
      headers: { 'x-banker-key': key },
    });
    setState(data);
    setBannerError('');
  }, []);

  useEffect(() => {
    if (!bankerKey) {
      setState(null);
      return;
    }

    fetchBankerState(bankerKey).catch((err) => {
      if (err instanceof ApiError && err.status === 401) {
        sessionStorage.removeItem('banker-key');
        setBankerKey('');
        setState(null);
      }
    });

    const socket = getSocket();
    const joinBanker = () => {
      socket.emit('auth:banker', { key: bankerKey });
    };
    const handleUpdate = (next: BankerState) => {
      setState(next);
    };

    joinBanker();
    socket.on('connect', joinBanker);
    socket.on('banker:update', handleUpdate);

    return () => {
      socket.off('connect', joinBanker);
      socket.off('banker:update', handleUpdate);
    };
  }, [bankerKey, fetchBankerState]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    try {
      const candidate = passwordInput.trim();
      await apiRequest<{ ok: true }>('/api/banker/login', {
        method: 'POST',
        body: { password: candidate },
      });
      sessionStorage.setItem('banker-key', candidate);
      setBankerKey(candidate);
      setPasswordInput('');
    } catch (err) {
      setLoginError((err as Error).message || 'Invalid password');
    }
  };

  const handleDecision = async (requestId: string, decision: 'approve' | 'reject') => {
    setBannerError('');
    setBusyId(requestId);
    try {
      await apiRequest<{ ok: true }>(`/api/banker/requests/${requestId}/${decision}`, {
        method: 'POST',
        headers: { 'x-banker-key': bankerKey },
      });
      await fetchBankerState(bankerKey);
    } catch (err) {
      setBannerError((err as Error).message || `${decision} failed`);
    } finally {
      setBusyId(null);
    }
  };

  const handleLogout = () => {
    sessionStorage.removeItem('banker-key');
    setBankerKey('');
    setState(null);
  };

  if (!bankerKey) {
    return (
      <main className="mx-auto max-w-md px-4 py-12">
        <section id="bankerLoginPanel" className="surface-card space-y-5 rounded-2xl p-7">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-teal-50 p-2.5 text-teal-700">
              <Landmark className="h-6 w-6" />
            </div>
            <div>
              <h1 className="font-display text-3xl leading-none text-slate-900">Banker Login</h1>
              <p className="mt-1 text-sm text-slate-600">
                Approve or reject team deposit and withdrawal requests.
              </p>
            </div>
          </div>

          <form id="bankerLoginForm" onSubmit={handleLogin} className="space-y-4">
            <input
              id="bankerPasswordInput"
              type="password"
              autoFocus
              required
              value={passwordInput}
              onChange={(e) => setPasswordInput(e.target.value)}
              placeholder="Banker password"
              className="w-full rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
            />
            {loginError && (
              <p id="bankerLoginError" className="text-sm font-semibold text-red-700">
                {loginError}
              </p>
            )}
            <button
              type="submit"
              className="w-full rounded-xl bg-slate-900 px-4 py-3 text-sm font-bold text-white transition hover:bg-slate-800"
            >
              Enter Banker Queue
            </button>
          </form>
        </section>
      </main>
    );
  }

  const pending = state?.pending || [];
  const recent = state?.recent || [];

  return (
    <main id="bankerPanel" className="mx-auto max-w-5xl space-y-6 px-4 py-6 pb-16 sm:px-6">
      <header className="surface-card flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
        <div>
          <h1 className="font-display text-4xl leading-none text-slate-900">
            Banker Approval Queue
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {pending.length} pending request{pending.length === 1 ? '' : 's'} waiting for review.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            id="bankerRefreshBtn"
            type="button"
            onClick={() => fetchBankerState(bankerKey).catch((e) => setBannerError(e.message))}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-stone-100"
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </button>
          <button
            id="bankerLogoutBtn"
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-stone-100"
          >
            <LogOut className="h-4 w-4" />
            Logout
          </button>
        </div>
      </header>

      {bannerError && (
        <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800">
          {bannerError}
        </div>
      )}

      <section className="surface-card space-y-4 rounded-2xl p-6">
        <h2 className="font-display text-3xl text-slate-900">Pending Requests</h2>

        <div id="bankerPendingList" className="space-y-3">
          {pending.length === 0 ? (
            <div className="rounded-xl border border-dashed border-stone-300 p-8 text-center text-sm text-slate-500">
              No pending requests right now.
            </div>
          ) : (
            pending.map((req) => (
              <article
                key={req.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-stone-200 bg-white p-4 shadow-xs"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong className="text-lg text-slate-900">{req.teamName}</strong>
                    <span
                      className={`tabular-nums rounded-lg px-2.5 py-0.5 text-sm font-bold ${
                        req.action === 'deposit'
                          ? 'bg-emerald-100 text-emerald-900'
                          : 'bg-amber-100 text-amber-900'
                      }`}
                    >
                      {req.action.toUpperCase()} {formatMoney(req.amount)}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500">
                    Requested {formatTime(req.requestedAt)}
                    {req.note ? ` · Note: ${req.note}` : ''}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busyId === req.id}
                    onClick={() => handleDecision(req.id, 'approve')}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-800 disabled:opacity-50"
                  >
                    <Check className="h-4 w-4" />
                    Approve
                  </button>
                  <button
                    type="button"
                    disabled={busyId === req.id}
                    onClick={() => handleDecision(req.id, 'reject')}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-red-700 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-red-800 disabled:opacity-50"
                  >
                    <X className="h-4 w-4" />
                    Reject
                  </button>
                </div>
              </article>
            ))
          )}
        </div>
      </section>

      <section className="surface-card space-y-4 rounded-2xl p-6">
        <h2 className="font-display text-3xl text-slate-900">Recently Processed</h2>
        <div id="bankerRecentList" className="space-y-2">
          {recent.length === 0 ? (
            <p className="text-sm text-slate-500">No processed requests yet.</p>
          ) : (
            recent.map((req) => (
              <article
                key={req.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 bg-stone-50/70 px-4 py-3 text-sm"
              >
                <div>
                  <strong className="text-slate-900">{req.teamName}</strong>{' '}
                  <span className="tabular-nums text-slate-600">
                    · {req.action.toUpperCase()} {formatMoney(req.amount)}
                  </span>
                  {req.note && <span className="text-xs text-slate-500"> ({req.note})</span>}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-500">{formatTime(req.decidedAt)}</span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-bold uppercase ${
                      req.status === 'approved'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-red-100 text-red-800'
                    }`}
                  >
                    {req.status}
                  </span>
                </div>
              </article>
            ))
          )}
        </div>
      </section>
    </main>
  );
}
