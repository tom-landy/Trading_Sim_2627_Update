import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArchiveRestore,
  ChevronLeft,
  ChevronRight,
  Download,
  EyeOff,
  FileSpreadsheet,
  ImageOff,
  LogOut,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  Trophy,
  Upload,
} from 'lucide-react';
import type { AdminState, RoundPrices, TeamAdmin } from '@shared/types';
import { ApiError, apiRequest } from '@client/lib/api';
import { getSocket } from '@client/lib/socket';
import { formatMoney, formatTime } from '@client/lib/format';
import { TeamAvatar } from '@client/components/TeamAvatar';
import { Modal } from '@client/components/Modal';

export function AdminPage() {
  const [adminKey, setAdminKey] = useState<string>(() => sessionStorage.getItem('trading-admin-key') || '');
  const [passwordInput, setPasswordInput] = useState('');
  const [loginError, setLoginError] = useState('');
  const [state, setState] = useState<AdminState | null>(null);
  const [status, setStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  // Meta form state
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const [paused, setPaused] = useState(false);

  // Round prices state
  const [selectedRound, setSelectedRound] = useState(1);
  const [prices, setPrices] = useState<RoundPrices>({
    square: 300,
    circle: 500,
    equilateral_triangle: 150,
    isosceles_triangle: 300,
    semi_circle: 200,
  });

  // Add team form
  const [newTeamName, setNewTeamName] = useState('');
  const [newTeamFlag, setNewTeamFlag] = useState('');
  const [newTeamPin, setNewTeamPin] = useState('');
  const importFileRef = useRef<HTMLInputElement | null>(null);
  const restoreFileRef = useRef<HTMLInputElement | null>(null);
  const [importing, setImporting] = useState(false);

  // Modals
  const [editTeam, setEditTeam] = useState<TeamAdmin | null>(null);
  const [editName, setEditName] = useState('');
  const [editFlag, setEditFlag] = useState('');
  const [editPin, setEditPin] = useState('');

  const [buzzerModal, setBuzzerModal] = useState<'buzzer' | 'resume' | null>(null);
  const [buzzerMessage, setBuzzerMessage] = useState('');

  const [confirmModal, setConfirmModal] = useState<{
    title: string;
    body: string;
    confirmLabel: string;
    danger?: boolean;
    onConfirm: () => Promise<void>;
  } | null>(null);

  const hydrateForms = useCallback((next: AdminState) => {
    setState(next);
    setTitle(next.meta.title || '');
    setSubtitle(next.meta.subtitle || '');
    setAnnouncement(next.meta.announcement || '');
    setPaused(Boolean(next.meta.paused));
    const active = Number(next.meta.currentRound || 1);
    setSelectedRound(active);
    const roundData = next.rounds.find((r) => r.round === active);
    if (roundData) {
      setPrices({ ...roundData.prices });
    }
  }, []);

  const adminApi = useCallback(
    async <T,>(url: string, method = 'GET', body?: unknown, isFormData = false): Promise<T> => {
      try {
        return await apiRequest<T>(url, {
          method,
          body,
          isFormData,
          headers: { 'x-admin-key': adminKey },
        });
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          sessionStorage.removeItem('trading-admin-key');
          setAdminKey('');
          setState(null);
        }
        throw err;
      }
    },
    [adminKey],
  );

  useEffect(() => {
    if (!adminKey) {
      setState(null);
      return;
    }

    adminApi<AdminState>('/api/admin/state')
      .then(hydrateForms)
      .catch(() => {});

    const socket = getSocket();
    const joinAdmin = () => {
      socket.emit('auth:admin', { key: adminKey });
    };
    const onAdminUpdate = (next: AdminState) => {
      hydrateForms(next);
    };

    joinAdmin();
    socket.on('connect', joinAdmin);
    socket.on('admin:update', onAdminUpdate);

    return () => {
      socket.off('connect', joinAdmin);
      socket.off('admin:update', onAdminUpdate);
    };
  }, [adminKey, adminApi, hydrateForms]);

  const notifyOk = (text: string) => setStatus({ kind: 'ok', text });
  const notifyErr = (err: unknown) =>
    setStatus({ kind: 'error', text: (err as Error).message || 'Action failed' });

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    try {
      const candidate = passwordInput.trim();
      await apiRequest<{ ok: true }>('/api/admin/login', {
        method: 'POST',
        body: { password: candidate },
      });
      sessionStorage.setItem('trading-admin-key', candidate);
      setAdminKey(candidate);
      setPasswordInput('');
    } catch (err) {
      setLoginError((err as Error).message || 'Invalid password');
    }
  };

  const handleLogout = () => {
    sessionStorage.removeItem('trading-admin-key');
    setAdminKey('');
    setState(null);
  };

  const handleSaveMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await adminApi('/api/admin/meta', 'PUT', { title, subtitle, announcement, paused });
      notifyOk('Game settings saved.');
    } catch (err) {
      notifyErr(err);
    }
  };

  const handleActivateRound = async (roundNumber: number) => {
    try {
      await adminApi(`/api/admin/rounds/${roundNumber}/activate`, 'POST');
      notifyOk(`Switched live board to Round ${roundNumber}.`);
    } catch (err) {
      notifyErr(err);
    }
  };

  const handleSaveRoundPrices = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await adminApi(`/api/admin/rounds/${selectedRound}/prices`, 'PUT', { prices });
      notifyOk(`Saved shape prices for Round ${selectedRound}.`);
    } catch (err) {
      notifyErr(err);
    }
  };

  const handleAddTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await adminApi('/api/admin/teams', 'POST', {
        name: newTeamName,
        flagUrl: newTeamFlag,
        pin: newTeamPin,
      });
      setNewTeamName('');
      setNewTeamFlag('');
      setNewTeamPin('');
      notifyOk('Team added.');
    } catch (err) {
      notifyErr(err);
    }
  };

  const handleImportTeams = async (e: React.FormEvent) => {
    e.preventDefault();
    const file = importFileRef.current?.files?.[0];
    if (!file) {
      notifyErr(new Error('Select a CSV or spreadsheet file first.'));
      return;
    }
    setImporting(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const data = await adminApi<{ ok: true; imported: number; skipped: number }>(
        '/api/admin/teams/import',
        'POST',
        formData,
        true,
      );
      if (importFileRef.current) importFileRef.current.value = '';
      notifyOk(
        `Imported ${data.imported} team${data.imported === 1 ? '' : 's'}${data.skipped ? ` (${data.skipped} skipped)` : ''}.`,
      );
    } catch (err) {
      notifyErr(err);
    } finally {
      setImporting(false);
    }
  };

  const handleSaveEditTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTeam) return;
    try {
      await adminApi(`/api/admin/teams/${editTeam.id}`, 'PUT', {
        name: editName,
        flagUrl: editFlag,
        pin: editPin,
      });
      setEditTeam(null);
      notifyOk('Team updated.');
    } catch (err) {
      notifyErr(err);
    }
  };

  const handleDownloadFile = async (url: string, fallbackName: string, successText: string) => {
    try {
      const response = await fetch(url, {
        headers: { 'x-admin-key': adminKey },
      });
      if (response.status === 401) {
        handleLogout();
        throw new Error('Unauthorized');
      }
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error((data as { error?: string }).error || 'Download failed');
      }
      const blob = await response.blob();
      const objUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objUrl;
      link.download = fallbackName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(objUrl);
      notifyOk(successText);
    } catch (err) {
      notifyErr(err);
    }
  };

  const handleRestoreSnapshot = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      await adminApi('/api/admin/restore', 'POST', parsed);
      notifyOk('Backup snapshot restored successfully.');
    } catch (err) {
      notifyErr(err);
    } finally {
      if (restoreFileRef.current) restoreFileRef.current.value = '';
    }
  };

  const handleSubmitBuzzerModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!buzzerModal) return;
    try {
      if (buzzerModal === 'buzzer') {
        await adminApi('/api/admin/buzzer', 'POST', { message: buzzerMessage });
        notifyOk('Buzzer activated — trading paused.');
      } else {
        await adminApi('/api/admin/resume', 'POST', { message: buzzerMessage });
        notifyOk('Trading resumed.');
      }
      setBuzzerModal(null);
    } catch (err) {
      notifyErr(err);
    }
  };

  if (!adminKey) {
    return (
      <main className="mx-auto max-w-md px-4 py-12">
        <section id="loginPanel" className="surface-card space-y-5 rounded-2xl p-7">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-slate-900 p-2.5 text-white">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <h1 className="font-display text-3xl leading-none text-slate-900">Admin Login</h1>
              <p className="mt-1 text-sm text-slate-600">
                Sign in with your <code className="font-semibold">ADMIN_PASSWORD</code>.
              </p>
            </div>
          </div>

          <form id="loginForm" onSubmit={handleLogin} className="space-y-4">
            <input
              id="passwordInput"
              type="password"
              autoFocus
              required
              value={passwordInput}
              onChange={(e) => setPasswordInput(e.target.value)}
              placeholder="Admin password"
              className="w-full rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
            />
            {loginError && (
              <p id="loginError" className="text-sm font-semibold text-red-700">
                {loginError}
              </p>
            )}
            <button
              type="submit"
              className="w-full rounded-xl bg-slate-900 px-4 py-3 text-sm font-bold text-white transition hover:bg-slate-800"
            >
              Enter Admin Panel
            </button>
          </form>
        </section>
      </main>
    );
  }

  return (
    <main id="adminPanel" className="mx-auto max-w-[1440px] space-y-6 px-4 py-6 pb-16 sm:px-6">
      {/* Header */}
      <header className="surface-card flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
        <div className="flex items-center gap-4">
          <img
            src="/bexhill-logo.svg"
            alt="Bexhill 6th Form College"
            className="h-12 w-auto rounded-lg bg-white object-contain"
          />
          <div>
            <h1 className="font-display text-3xl leading-none text-slate-900 sm:text-4xl">
              Trading Simulation Control Center
            </h1>
            <p className="mt-1 text-xs font-semibold text-slate-500">
              {state?.teams.length ?? 0} countries · {state?.meta.roundLabel ?? 'Round 1'} ·{' '}
              {state?.pendingBankerCount ?? 0} pending banker request
              {(state?.pendingBankerCount ?? 0) === 1 ? '' : 's'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/"
            target="_blank"
            className="rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-800 hover:bg-stone-100"
          >
            Public Board ↗
          </Link>
          <Link
            to="/banker"
            target="_blank"
            className="rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-800 hover:bg-stone-100"
          >
            Banker Queue ({state?.pendingBankerCount ?? 0}) ↗
          </Link>
          <button
            id="logoutBtn"
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800"
          >
            <LogOut className="h-3.5 w-3.5" />
            Logout
          </button>
        </div>
      </header>

      {status && (
        <div
          id="adminStatus"
          className={`rounded-xl px-4 py-3 text-sm font-semibold ${
            status.kind === 'ok'
              ? 'border border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {status.text}
        </div>
      )}

      {/* Top Row: Settings + Round Control */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Game Settings & Controls */}
        <section className="surface-card space-y-5 rounded-2xl p-6">
          <h2 className="font-display text-3xl text-slate-900">Game Settings</h2>

          <form id="metaForm" onSubmit={handleSaveMeta} className="space-y-3">
            <input
              id="titleInput"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Game title"
              className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-900"
            />
            <input
              id="subtitleInput"
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              placeholder="Subtitle"
              className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm text-slate-900"
            />
            <textarea
              id="announcementInput"
              rows={2}
              value={announcement}
              onChange={(e) => setAnnouncement(e.target.value)}
              placeholder="Live announcement shown on the public board"
              className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm text-slate-900"
            />
            <label className="flex items-center gap-2 text-sm font-semibold text-slate-700">
              <input
                id="pausedInput"
                type="checkbox"
                checked={paused}
                onChange={(e) => setPaused(e.target.checked)}
                className="h-4 w-4 accent-red-700"
              />
              Pause game (buzzer overlay active)
            </label>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white hover:bg-slate-800"
            >
              <Save className="h-4 w-4" />
              Save Settings
            </button>
          </form>

          <div className="flex flex-wrap gap-2 border-t border-stone-200 pt-4">
            <button
              id="buzzerBtn"
              type="button"
              onClick={() => {
                setBuzzerMessage('Buzzer: stop immediately and listen for instructions.');
                setBuzzerModal('buzzer');
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-red-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-red-800"
            >
              <AlertTriangle className="h-4 w-4" />
              Buzzer: Stop All
            </button>
            <button
              id="resumeBtn"
              type="button"
              onClick={() => {
                setBuzzerMessage('Trading resumed. Continue working.');
                setBuzzerModal('resume');
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-800"
            >
              <Play className="h-4 w-4" />
              Resume Trading
            </button>
            <button
              id="revealWinnerBtn"
              type="button"
              onClick={() =>
                adminApi('/api/admin/reveal-winner', 'POST')
                  .then(() => notifyOk('Winner reveal is now live!'))
                  .catch(notifyErr)
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-amber-700"
            >
              <Trophy className="h-4 w-4" />
              Reveal Winner
            </button>
            <button
              id="hideWinnerBtn"
              type="button"
              onClick={() =>
                adminApi('/api/admin/hide-winner', 'POST')
                  .then(() => notifyOk('Winner reveal hidden.'))
                  .catch(notifyErr)
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-800 hover:bg-stone-100"
            >
              <EyeOff className="h-4 w-4" />
              Hide Reveal
            </button>
          </div>
        </section>

        {/* Round Control */}
        <section className="surface-card space-y-4 rounded-2xl p-6">
          <h2 className="font-display text-3xl text-slate-900">Round Control</h2>

          <div className="flex items-center justify-between gap-2 rounded-xl border border-stone-200 bg-stone-50 p-2">
            <button
              id="prevRoundBtn"
              type="button"
              disabled={selectedRound <= 1}
              onClick={() => handleActivateRound(Math.max(1, selectedRound - 1))}
              className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-2 text-xs font-bold text-slate-800 shadow-xs hover:bg-stone-100 disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
              Prev
            </button>
            <div id="activeRoundLabel" className="font-display text-3xl text-slate-900">
              Round {selectedRound}
            </div>
            <button
              id="nextRoundBtn"
              type="button"
              disabled={selectedRound >= 5}
              onClick={() => handleActivateRound(Math.min(5, selectedRound + 1))}
              className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-2 text-xs font-bold text-slate-800 shadow-xs hover:bg-stone-100 disabled:opacity-40"
            >
              Next
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div id="roundButtons" className="grid grid-cols-5 gap-2">
            {[1, 2, 3, 4, 5].map((num) => (
              <button
                key={num}
                type="button"
                onClick={() => handleActivateRound(num)}
                className={`rounded-xl py-2 text-xs font-bold transition ${
                  num === selectedRound
                    ? 'bg-teal-700 text-white shadow-sm'
                    : 'border border-stone-300 bg-white text-slate-700 hover:bg-stone-100'
                }`}
              >
                Round {num}
              </button>
            ))}
          </div>

          <form id="roundPricesForm" onSubmit={handleSaveRoundPrices} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {(
                [
                  ['square', 'Rectangle'],
                  ['circle', 'Circle'],
                  ['equilateral_triangle', 'Triangle'],
                  ['isosceles_triangle', 'Isosceles Triangle'],
                  ['semi_circle', 'Semicircle'],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex flex-col gap-1 text-xs font-bold text-slate-700 uppercase"
                >
                  {label} (£)
                  <input
                    id={`rp_${key}`}
                    type="number"
                    min={0}
                    step={1}
                    required
                    value={prices[key]}
                    onChange={(e) =>
                      setPrices((prev) => ({ ...prev, [key]: Number(e.target.value) }))
                    }
                    className="tabular-nums rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm font-bold text-slate-900"
                  />
                </label>
              ))}
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-teal-800"
            >
              <Save className="h-4 w-4" />
              Save Prices for Round {selectedRound}
            </button>
          </form>
        </section>
      </div>

      {/* Teams Management */}
      <section className="surface-card space-y-5 rounded-2xl p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-3xl text-slate-900">
            Teams ({state?.teams.length ?? 0})
          </h2>
          <span className="text-xs font-medium text-slate-500">
            PINs are auto-generated if left blank and are only visible here.
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <form
            id="teamForm"
            onSubmit={handleAddTeam}
            className="space-y-3 rounded-xl border border-stone-200 bg-stone-50/70 p-4"
          >
            <h3 className="text-sm font-bold text-slate-900 uppercase">Add Single Team</h3>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <input
                id="teamNameInput"
                required
                value={newTeamName}
                onChange={(e) => setNewTeamName(e.target.value)}
                placeholder="Country name"
                className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-slate-900"
              />
              <input
                id="teamFlagInput"
                value={newTeamFlag}
                onChange={(e) => setNewTeamFlag(e.target.value)}
                placeholder="Image URL (optional)"
                className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-slate-900"
              />
              <input
                id="teamPinInput"
                value={newTeamPin}
                onChange={(e) => setNewTeamPin(e.target.value)}
                placeholder="PIN (auto if blank)"
                className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-slate-900"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
            >
              <Plus className="h-4 w-4" />
              Add Team
            </button>
          </form>

          <form
            id="teamImportForm"
            onSubmit={handleImportTeams}
            className="space-y-3 rounded-xl border border-stone-200 bg-stone-50/70 p-4"
          >
            <h3 className="text-sm font-bold text-slate-900 uppercase">
              Bulk Import (.csv, .xls, .xlsx)
            </h3>
            <input
              id="teamImportFile"
              ref={importFileRef}
              type="file"
              accept=".csv,.xls,.xlsx"
              required
              className="w-full rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm text-slate-700 file:mr-3 file:rounded-md file:border-0 file:bg-stone-100 file:px-3 file:py-1 file:text-xs file:font-bold"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-slate-500">
                Columns: <code>name</code>/<code>team</code>, optional <code>flagUrl</code> &amp;{' '}
                <code>pin</code>
              </span>
              <button
                type="submit"
                disabled={importing}
                className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-4 py-2 text-xs font-bold text-slate-800 hover:bg-stone-100 disabled:opacity-50"
              >
                <Upload className="h-4 w-4" />
                {importing ? 'Uploading...' : 'Upload Team File'}
              </button>
            </div>
          </form>
        </div>

        <div id="teamList" className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {(state?.teams || []).map((team) => (
            <article
              key={team.id}
              className="flex flex-col justify-between gap-3 rounded-xl border border-stone-200 bg-white p-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 overflow-hidden">
                  <TeamAvatar name={team.name} flagUrl={team.flagUrl} size="sm" />
                  <div className="min-w-0">
                    <div className="truncate font-bold text-slate-900">
                      #{team.rank} {team.name}
                    </div>
                    <div className="tabular-nums text-xs font-semibold text-slate-500">
                      PIN: <span className="text-slate-800">{team.pin}</span>
                    </div>
                  </div>
                </div>
                <span className="tabular-nums shrink-0 rounded-lg bg-teal-50 px-2.5 py-1 text-sm font-bold text-teal-800">
                  {formatMoney(team.cash)}
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setEditTeam(team);
                    setEditName(team.name);
                    setEditFlag(team.flagUrl || '');
                    setEditPin(team.pin || '');
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-stone-100"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Edit
                </button>
                {team.flagUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmModal({
                        title: 'Remove Team Flag?',
                        body: `Remove the image/flag for ${team.name}?`,
                        confirmLabel: 'Remove Flag',
                        onConfirm: async () => {
                          await adminApi(`/api/admin/teams/${team.id}/flag`, 'DELETE');
                          notifyOk(`Flag removed for ${team.name}.`);
                        },
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-stone-100"
                  >
                    <ImageOff className="h-3.5 w-3.5" />
                    Remove Flag
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    setConfirmModal({
                      title: 'Delete Team?',
                      body: `Delete ${team.name} and all related transactions and requests?`,
                      confirmLabel: 'Delete Team',
                      danger: true,
                      onConfirm: async () => {
                        await adminApi(`/api/admin/teams/${team.id}`, 'DELETE');
                        notifyOk(`Deleted ${team.name}.`);
                      },
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-red-50 px-2.5 py-1.5 text-xs font-bold text-red-700 hover:bg-red-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Activity, Export, Backup & Reset */}
      <section className="surface-card space-y-5 rounded-2xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-3xl text-slate-900">Audit, Backup &amp; Reset</h2>
          <div className="flex flex-wrap items-center gap-2">
            <button
              id="exportResultsBtn"
              type="button"
              onClick={() =>
                handleDownloadFile(
                  '/api/admin/export/results.xlsx',
                  `trading-sim-results-${new Date().toISOString().slice(0, 10)}.xlsx`,
                  'Results spreadsheet downloaded.',
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700"
            >
              <FileSpreadsheet className="h-4 w-4" />
              Export Results (.xlsx)
            </button>

            <button
              type="button"
              onClick={() =>
                handleDownloadFile(
                  '/api/admin/backup',
                  `trading-sim-backup-${new Date().toISOString().slice(0, 10)}.json`,
                  'Full JSON backup downloaded.',
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-4 py-2 text-xs font-bold text-slate-800 hover:bg-stone-100"
            >
              <Download className="h-4 w-4" />
              Backup Snapshot
            </button>

            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-4 py-2 text-xs font-bold text-slate-800 hover:bg-stone-100">
              <ArchiveRestore className="h-4 w-4" />
              Restore Snapshot
              <input
                ref={restoreFileRef}
                type="file"
                accept="application/json,.json"
                onChange={handleRestoreSnapshot}
                className="hidden"
              />
            </label>
          </div>
        </div>

        <div id="txList" className="max-h-80 space-y-2 overflow-y-auto pr-1">
          {(state?.transactions || []).length === 0 ? (
            <p className="text-sm text-slate-500">No recent activity yet.</p>
          ) : (
            (state?.transactions || []).map((txn) => {
              let detail = txn.note || txn.type;
              if (txn.type === 'sale') {
                detail = `${txn.teamName} sold ${txn.quantityAccepted} ${txn.shapeName} (rejected ${txn.quantityRejected}) for ${formatMoney(txn.total)}`;
              } else if (txn.type === 'manual_adjustment') {
                detail = `${txn.teamName} adjusted by ${formatMoney(txn.amount)} (${txn.note || 'manual'})`;
              } else if (txn.teamName && txn.amount !== undefined) {
                detail = `${txn.teamName}: ${formatMoney(txn.amount)}${txn.note ? ` — ${txn.note}` : ''}`;
              }

              return (
                <article
                  key={txn.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 bg-stone-50/70 px-4 py-2.5 text-sm"
                >
                  <div>
                    <span className="mr-2 rounded bg-slate-200 px-2 py-0.5 text-[11px] font-bold text-slate-800">
                      {txn.type}
                    </span>
                    <span className="text-slate-700">{detail}</span>
                  </div>
                  <span className="tabular-nums text-xs text-slate-500">
                    {formatTime(txn.timestamp)}
                  </span>
                </article>
              );
            })
          )}
        </div>

        <div className="flex flex-wrap gap-2 border-t border-stone-200 pt-4">
          <button
            id="resetKeepBtn"
            type="button"
            onClick={() =>
              setConfirmModal({
                title: 'Reset Scores Only?',
                body: 'Reset all team balances, requests, and transaction history while keeping existing teams, flags, and shape prices?',
                confirmLabel: 'Reset Scores',
                onConfirm: async () => {
                  await adminApi('/api/admin/reset', 'POST', {
                    keepTeams: true,
                    keepShapes: true,
                  });
                  notifyOk('Scores and history reset (teams & shapes kept).');
                },
              })
            }
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-800 hover:bg-stone-100"
          >
            <RotateCcw className="h-4 w-4" />
            Reset Scores (Keep Teams &amp; Shapes)
          </button>

          <button
            id="resetAllBtn"
            type="button"
            onClick={() =>
              setConfirmModal({
                title: 'Reset Everything?',
                body: 'This permanently clears all teams, uploaded flags, balances, requests, and history, and resets all student device registration locks.',
                confirmLabel: 'Reset Everything',
                danger: true,
                onConfirm: async () => {
                  await adminApi('/api/admin/reset', 'POST', {
                    keepTeams: false,
                    keepShapes: false,
                  });
                  notifyOk('Simulation completely reset.');
                },
              })
            }
            className="inline-flex items-center gap-1.5 rounded-xl bg-red-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-red-800"
          >
            <Trash2 className="h-4 w-4" />
            Reset Everything
          </button>
        </div>
      </section>

      {/* Edit Team Modal */}
      <Modal
        open={Boolean(editTeam)}
        title={`Edit ${editTeam?.name || 'Team'}`}
        onClose={() => setEditTeam(null)}
      >
        <form onSubmit={handleSaveEditTeam} className="space-y-3">
          <label className="block text-xs font-bold text-slate-700 uppercase">
            Team Name
            <input
              required
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="mt-1 w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm text-slate-900"
            />
          </label>
          <label className="block text-xs font-bold text-slate-700 uppercase">
            Flag URL (Optional)
            <input
              value={editFlag}
              onChange={(e) => setEditFlag(e.target.value)}
              className="mt-1 w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm text-slate-900"
            />
          </label>
          <label className="block text-xs font-bold text-slate-700 uppercase">
            Team PIN
            <input
              required
              value={editPin}
              onChange={(e) => setEditPin(e.target.value)}
              className="mt-1 w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm text-slate-900"
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditTeam(null)}
              className="rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-bold text-white hover:bg-teal-800"
            >
              Save Changes
            </button>
          </div>
        </form>
      </Modal>

      {/* Buzzer / Resume Message Modal */}
      <Modal
        open={Boolean(buzzerModal)}
        title={buzzerModal === 'buzzer' ? 'Activate Buzzer' : 'Resume Trading'}
        onClose={() => setBuzzerModal(null)}
      >
        <form onSubmit={handleSubmitBuzzerModal} className="space-y-4">
          <label className="block text-xs font-bold text-slate-700 uppercase">
            Announcement Message
            <textarea
              rows={3}
              value={buzzerMessage}
              onChange={(e) => setBuzzerMessage(e.target.value)}
              className="mt-1 w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm text-slate-900"
            />
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setBuzzerModal(null)}
              className="rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className={`rounded-xl px-4 py-2 text-sm font-bold text-white ${
                buzzerModal === 'buzzer'
                  ? 'bg-red-700 hover:bg-red-800'
                  : 'bg-emerald-700 hover:bg-emerald-800'
              }`}
            >
              {buzzerModal === 'buzzer' ? 'Stop Trading' : 'Resume Now'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Generic Confirmation Modal */}
      <Modal
        open={Boolean(confirmModal)}
        title={confirmModal?.title || 'Confirm'}
        onClose={() => setConfirmModal(null)}
      >
        <p className="text-sm text-slate-600">{confirmModal?.body}</p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setConfirmModal(null)}
            className="rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={async () => {
              const fn = confirmModal?.onConfirm;
              setConfirmModal(null);
              if (fn) {
                try {
                  await fn();
                } catch (err) {
                  notifyErr(err);
                }
              }
            }}
            className={`rounded-xl px-4 py-2 text-sm font-bold text-white ${
              confirmModal?.danger
                ? 'bg-red-700 hover:bg-red-800'
                : 'bg-slate-900 hover:bg-slate-800'
            }`}
          >
            {confirmModal?.confirmLabel || 'Confirm'}
          </button>
        </div>
      </Modal>
    </main>
  );
}
