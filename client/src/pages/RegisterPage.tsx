import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, Eye, EyeOff, Trash2 } from 'lucide-react';
import type { PublicState, RegisteredTeamReceipt } from '@shared/types';
import { apiRequest } from '@client/lib/api';
import { formatRemaining, maskSecret } from '@client/lib/format';
import { FlagMaker, type FlagMakerHandle } from '@client/components/FlagMaker';
import { TeamAvatar } from '@client/components/TeamAvatar';
import { Modal } from '@client/components/Modal';

const STORAGE_KEY = 'trading-sim-registered-team';
const LOCK_KEY = 'trading-sim-register-lock-until';
const RESET_MARKER_KEY = 'trading-sim-registration-reset-marker';
const LOCK_MS = 2 * 60 * 1000;

function readSavedTeam(): RegisteredTeamReceipt | null {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null') as RegisteredTeamReceipt | null;
  } catch {
    return null;
  }
}

export function RegisterPage() {
  const flagRef = useRef<FlagMakerHandle | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [teamName, setTeamName] = useState('');
  const [savedTeam, setSavedTeam] = useState<RegisteredTeamReceipt | null>(() => readSavedTeam());
  const [lockUntil, setLockUntil] = useState<number>(() => Number(localStorage.getItem(LOCK_KEY) || 0));
  const [now, setNow] = useState<number>(() => Date.now());
  const [showPin, setShowPin] = useState(false);
  const [status, setStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const syncWithServer = useCallback(async () => {
    try {
      const data = await apiRequest<PublicState>('/api/state');
      const serverResetMarker = String(data.meta?.registrationResetAt || '');
      const localResetMarker = localStorage.getItem(RESET_MARKER_KEY) || '';

      if (serverResetMarker && serverResetMarker !== localResetMarker) {
        localStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem(LOCK_KEY);
        localStorage.setItem(RESET_MARKER_KEY, serverResetMarker);
        setSavedTeam(null);
        setLockUntil(0);
        return;
      }

      const localTeam = readSavedTeam();
      if (localTeam?.id) {
        const exists = (data.teams || []).some((t) => t.id === localTeam.id);
        if (!exists) {
          localStorage.removeItem(STORAGE_KEY);
          localStorage.removeItem(LOCK_KEY);
          setSavedTeam(null);
          setLockUntil(0);
        }
      }
    } catch {
      // Keep local state if server is temporarily unreachable
    }
  }, []);

  useEffect(() => {
    syncWithServer();
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    const poll = window.setInterval(syncWithServer, 15000);
    return () => {
      window.clearInterval(tick);
      window.clearInterval(poll);
    };
  }, [syncWithServer]);

  const locked = lockUntil > now;
  const formDisabled = Boolean(savedTeam) || locked || submitting;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus(null);
    setSubmitting(true);

    try {
      const formData = new FormData();
      formData.append('name', teamName.trim());

      if (flagRef.current?.isDirty()) {
        const blob = await flagRef.current.exportBlob();
        if (blob) {
          formData.append('image', blob, 'flag-maker.png');
        }
      } else {
        const file = fileInputRef.current?.files?.[0];
        if (file) {
          formData.append('image', file);
        }
      }

      const data = await apiRequest<{ ok: true; team: RegisteredTeamReceipt }>('/api/public/teams', {
        method: 'POST',
        body: formData,
        isFormData: true,
      });

      const nextLock = Date.now() + LOCK_MS;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data.team));
      localStorage.setItem(LOCK_KEY, String(nextLock));
      setSavedTeam(data.team);
      setLockUntil(nextLock);
      setShowPin(false);
      setTeamName('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      flagRef.current?.reset();
      setStatus({
        kind: 'ok',
        text: `Team created! Save the PIN for ${data.team.name}.`,
      });
    } catch (err) {
      setStatus({ kind: 'error', text: (err as Error).message || 'Unable to create team' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSelfDelete = async () => {
    if (!savedTeam) return;
    try {
      await apiRequest<{ ok: true }>(`/api/team/${savedTeam.id}/self-delete`, {
        method: 'DELETE',
        headers: {
          'x-team-id': savedTeam.id,
          'x-team-pin': savedTeam.pin,
        },
      });
      localStorage.removeItem(STORAGE_KEY);
      setSavedTeam(null);
      setConfirmDeleteOpen(false);
      setStatus({ kind: 'ok', text: 'Team deleted.' });
    } catch (err) {
      setConfirmDeleteOpen(false);
      setStatus({ kind: 'error', text: (err as Error).message || 'Delete failed' });
    }
  };

  return (
    <main className="mx-auto grid max-w-[1380px] grid-cols-1 gap-6 px-4 py-6 pb-16 sm:px-6 lg:grid-cols-[minmax(0,1.55fr)_minmax(320px,0.75fr)]">
      {/* Registration & Flag Maker */}
      <section className="surface-card space-y-5 rounded-2xl p-6">
        <div>
          <h1 className="font-display text-4xl leading-none text-slate-900">Register Your Team</h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Enter your country name and either upload a flag image or design one below. Your team PIN
            will be generated automatically.
          </p>
        </div>

        <form id="registerForm" onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-xs font-bold text-slate-700 uppercase">
              Country / Team Name
              <input
                id="registerName"
                type="text"
                required
                maxLength={60}
                disabled={formDisabled}
                value={teamName}
                onChange={(e) => setTeamName(e.target.value)}
                placeholder="e.g. Republic of Solaria"
                className="rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-900 focus:border-teal-600 focus:outline-none disabled:opacity-50"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs font-bold text-slate-700 uppercase">
              Upload Flag Image (Optional)
              <input
                id="registerImage"
                ref={fileInputRef}
                type="file"
                disabled={formDisabled}
                accept="image/png,image/jpeg,image/gif,image/webp"
                className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-stone-100 file:px-3 file:py-1 file:text-xs file:font-bold file:text-slate-800 disabled:opacity-50"
              />
            </label>
          </div>

          <FlagMaker ref={flagRef} disabled={formDisabled} />

          <button
            type="submit"
            disabled={formDisabled}
            className="w-full rounded-xl bg-teal-700 px-5 py-3.5 text-base font-bold text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? 'Creating Team...' : 'Create Team'}
          </button>
        </form>

        {status && (
          <p
            id="registerStatus"
            className={`rounded-xl px-4 py-2.5 text-sm font-semibold ${
              status.kind === 'ok'
                ? 'bg-emerald-50 text-emerald-900'
                : 'bg-red-50 text-red-800'
            }`}
          >
            {status.text}
          </p>
        )}
      </section>

      {/* Latest Submission Sidebar */}
      <aside className="surface-card h-fit space-y-4 rounded-2xl p-6">
        <h2 className="font-display text-3xl leading-none text-slate-900">Your Submission</h2>

        {savedTeam ? (
          <div id="registeredTeamCard" className="space-y-4">
            <TeamAvatar name={savedTeam.name} flagUrl={savedTeam.flagUrl} size="lg" />
            <div>
              <h3 className="font-display text-3xl text-slate-900">{savedTeam.name}</h3>
              <p className="mt-1 text-xs font-medium text-slate-500">ID: {savedTeam.id}</p>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-stone-200 bg-stone-50 px-4 py-3">
              <div>
                <div className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                  Team PIN
                </div>
                <div
                  id="savedTeamPin"
                  className="tabular-nums text-2xl font-bold tracking-widest text-slate-900"
                >
                  {showPin ? savedTeam.pin : maskSecret(savedTeam.pin)}
                </div>
              </div>
              <button
                id="toggleSavedPin"
                type="button"
                onClick={() => setShowPin((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-stone-100"
              >
                {showPin ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                {showPin ? 'Hide' : 'Show'}
              </button>
            </div>

            <div className="flex flex-col gap-2">
              <Link
                to={`/team/${savedTeam.id}`}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-slate-800"
              >
                <ExternalLink className="h-4 w-4" />
                Open Team Portal
              </Link>
              <button
                id="deleteRegisteredTeam"
                type="button"
                onClick={() => setConfirmDeleteOpen(true)}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-bold text-red-700 transition hover:bg-red-100"
              >
                <Trash2 className="h-4 w-4" />
                Delete This Team
              </button>
            </div>
          </div>
        ) : (
          <p id="registerEmpty" className="text-sm text-slate-500">
            No team registered on this device yet.
          </p>
        )}

        <p id="registerTimer" className="text-xs font-medium text-slate-600">
          {savedTeam
            ? 'This device has already registered a team. Delete it above if needed.'
            : locked
              ? `This device can register again in ${formatRemaining(lockUntil - now)}.`
              : ''}
        </p>
      </aside>

      <Modal
        open={confirmDeleteOpen}
        title="Delete Registered Team?"
        onClose={() => setConfirmDeleteOpen(false)}
      >
        <p className="text-sm text-slate-600">
          This will permanently remove <strong>{savedTeam?.name}</strong> and its flag image from
          the simulation.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setConfirmDeleteOpen(false)}
            className="rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-stone-100"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSelfDelete}
            className="rounded-xl bg-red-700 px-4 py-2 text-sm font-bold text-white hover:bg-red-800"
          >
            Delete Team
          </button>
        </div>
      </Modal>
    </main>
  );
}
