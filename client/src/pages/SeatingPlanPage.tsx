import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Maximize2, Minimize2, Printer, RotateCcw, Undo2, UserPlus } from 'lucide-react';

interface SeatAssignment {
  student: string;
  table: number;
  seat: number;
}

interface SeatingState {
  totalStudents: number;
  maxPerTable: number;
  tables: string[][];
  remaining: SeatAssignment[];
  assigned: SeatAssignment[];
  lastAssigned: SeatAssignment | null;
}

const STORAGE_KEY = 'seating-plan-state-v2';

const GROUP_LABELS = [
  'Red 1', 'Red 2', 'Red 3', 'Red 4',
  'Blue 1', 'Blue 2', 'Blue 3', 'Blue 4',
  'Green 1', 'Green 2', 'Green 3', 'Green 4',
];

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function groupLabel(index: number): string {
  return GROUP_LABELS[index] || `Group ${index + 1}`;
}

function panelGradient(label: string): string {
  const color = label.split(' ')[0].toLowerCase();
  if (color === 'red') return 'from-red-600 to-red-900';
  if (color === 'blue') return 'from-blue-600 to-blue-900';
  if (color === 'green') return 'from-emerald-600 to-emerald-900';
  return 'from-teal-700 to-slate-900';
}

function badgeColor(label: string): string {
  const color = label.split(' ')[0].toLowerCase();
  if (color === 'red') return 'bg-red-100 text-red-800';
  if (color === 'blue') return 'bg-blue-100 text-blue-800';
  if (color === 'green') return 'bg-emerald-100 text-emerald-800';
  return 'bg-stone-200 text-slate-800';
}

function splitIntoTables(students: string[], maxPerTable: number): string[][] {
  const safeMax = Math.max(2, Math.min(20, maxPerTable));
  const tableCount = Math.max(1, Math.ceil(students.length / safeMax));
  const minPerTable = Math.floor(students.length / tableCount);
  const remainder = students.length % tableCount;

  const tables: string[][] = [];
  let cursor = 0;
  for (let i = 0; i < tableCount; i += 1) {
    const size = minPerTable + (i < remainder ? 1 : 0);
    tables.push(students.slice(cursor, cursor + size));
    cursor += size;
  }
  return tables;
}

function buildSeatQueue(tables: string[][]): SeatAssignment[] {
  const queue: SeatAssignment[] = [];
  const maxSeats = Math.max(0, ...tables.map((t) => t.length));

  for (let seatIndex = 0; seatIndex < maxSeats; seatIndex += 1) {
    const active = tables
      .map((table, tableIndex) => ({
        student: table[seatIndex],
        table: tableIndex + 1,
        seat: seatIndex + 1,
      }))
      .filter((entry) => Boolean(entry.student));

    queue.push(...shuffle(active));
  }
  return queue;
}

function createPlan(attendeeCount: number, maxPerTable: number, rawNames: string): SeatingState {
  if (!Number.isFinite(attendeeCount) || attendeeCount < 1) {
    throw new Error('Enter a valid attendee count');
  }
  const entered = rawNames
    .split('\n')
    .map((n) => n.trim())
    .filter(Boolean);

  if (entered.length > attendeeCount) {
    throw new Error('You entered more student names than the attendee count');
  }

  const roster = [...entered];
  for (let i = entered.length; i < attendeeCount; i += 1) {
    roster.push(`Student ${i + 1}`);
  }

  const tables = splitIntoTables(shuffle(roster), maxPerTable);
  return {
    totalStudents: roster.length,
    maxPerTable,
    tables,
    remaining: buildSeatQueue(tables),
    assigned: [],
    lastAssigned: null,
  };
}

function loadSavedPlan(): SeatingState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SeatingState;
      if (parsed && Array.isArray(parsed.tables) && Array.isArray(parsed.remaining)) {
        return parsed;
      }
    }
  } catch {
    // fallback to fresh plan
  }
  const fresh = createPlan(60, 10, '');
  localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
  return fresh;
}

export function SeatingPlanPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const kioskMode = searchParams.get('kiosk') === '1';

  const [plan, setPlan] = useState<SeatingState>(() => loadSavedPlan());
  const [attendeeCount, setAttendeeCount] = useState<string>(() => String(plan.totalStudents || 60));
  const [maxPerTable, setMaxPerTable] = useState<string>(() => String(plan.maxPerTable || 10));
  const [studentNames, setStudentNames] = useState('');
  const [status, setStatus] = useState<string>('');

  const persist = (next: SeatingState) => {
    setPlan(next);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  };

  const handleGenerate = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const next = createPlan(Number(attendeeCount), Number(maxPerTable), studentNames);
      persist(next);
      setStatus(`Plan ready: ${next.totalStudents} students across ${next.tables.length} balanced groups.`);
    } catch (err) {
      setStatus((err as Error).message);
    }
  };

  const handleAssignNext = () => {
    if (!plan.remaining.length) {
      setStatus('All available seats have been assigned.');
      return;
    }
    const [nextStudent, ...rest] = plan.remaining;
    const next: SeatingState = {
      ...plan,
      remaining: rest,
      assigned: [...plan.assigned, nextStudent],
      lastAssigned: nextStudent,
    };
    persist(next);
    setStatus('');
  };

  const handleUndo = () => {
    if (!plan.assigned.length) {
      setStatus('Nothing to undo.');
      return;
    }
    const last = plan.assigned[plan.assigned.length - 1];
    const nextAssigned = plan.assigned.slice(0, -1);
    const next: SeatingState = {
      ...plan,
      assigned: nextAssigned,
      remaining: [last, ...plan.remaining],
      lastAssigned: nextAssigned[nextAssigned.length - 1] || null,
    };
    persist(next);
    setStatus('');
  };

  const toggleKiosk = () => {
    const next = new URLSearchParams(searchParams);
    if (kioskMode) {
      next.delete('kiosk');
    } else {
      next.set('kiosk', '1');
    }
    setSearchParams(next, { replace: true });
  };

  const activeLabel = plan.lastAssigned ? groupLabel(plan.lastAssigned.table - 1) : '';
  const allAssigned = plan.remaining.length === 0;
  const gradient = plan.lastAssigned ? panelGradient(activeLabel) : 'from-teal-700 to-slate-900';

  const assignedCounts: Record<number, number> = {};
  for (const entry of plan.assigned) {
    assignedCounts[entry.table] = (assignedCounts[entry.table] || 0) + 1;
  }

  return (
    <main
      className={
        kioskMode
          ? 'min-h-dvh w-full'
          : 'mx-auto max-w-[1440px] space-y-6 px-4 py-6 pb-16 sm:px-6'
      }
    >
      {/* Hero Check-In Panel */}
      <section
        className={
          kioskMode
            ? `flex min-h-dvh flex-col justify-between bg-gradient-to-br ${gradient} p-8 text-white transition-colors sm:p-14`
            : `surface-card overflow-hidden rounded-3xl bg-gradient-to-br ${gradient} p-7 text-white transition-colors sm:p-10`
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-bold tracking-[0.2em] text-white/80 uppercase">
              Student Check-In
            </div>
            {!kioskMode && (
              <p className="mt-1 text-sm text-white/85">
                Each student taps once to receive a balanced colour group.
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={toggleKiosk}
            className="no-print inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3.5 py-2 text-xs font-bold text-white backdrop-blur transition hover:bg-white/25"
          >
            {kioskMode ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            {kioskMode ? 'Exit Kiosk' : 'iPad Kiosk Mode'}
          </button>
        </div>

        <div className="my-auto py-8 text-center sm:py-12">
          <div className="text-sm font-bold tracking-widest text-white/75 uppercase">
            Current Assignment
          </div>
          <div
            id="assignmentDisplay"
            className={`font-display leading-none tracking-wide ${
              kioskMode ? 'mt-3 text-[clamp(5.5rem,18vw,12rem)]' : 'mt-2 text-[clamp(4rem,11vw,8rem)]'
            }`}
          >
            {allAssigned && !plan.lastAssigned
              ? 'All students assigned'
              : plan.lastAssigned
                ? activeLabel
                : 'Tap below to begin'}
          </div>
          <p id="assignmentSubtext" className="mt-3 text-lg font-medium text-white/90 sm:text-xl">
            {plan.lastAssigned
              ? `${plan.lastAssigned.student} · Seat ${plan.lastAssigned.seat} · ${plan.remaining.length} waiting`
              : `${plan.remaining.length} students waiting`}
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center justify-center gap-3">
          <button
            id="assignStudentBtn"
            type="button"
            disabled={allAssigned}
            onClick={handleAssignNext}
            className="inline-flex items-center gap-2.5 rounded-2xl bg-white px-8 py-4 text-lg font-bold text-slate-950 shadow-lg transition hover:scale-[1.01] hover:bg-stone-100 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <UserPlus className="h-5 w-5" />
            {allAssigned ? 'All Assigned' : 'Assign Next Student'}
          </button>

          <button
            id="undoAssignBtn"
            type="button"
            disabled={!plan.assigned.length}
            onClick={handleUndo}
            className="inline-flex items-center gap-2 rounded-2xl border border-white/30 bg-white/10 px-5 py-4 text-base font-bold text-white backdrop-blur transition hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Undo2 className="h-5 w-5" />
            Undo Last
          </button>
        </div>
      </section>

      {!kioskMode && (
        <>
          {/* Setup & Summary */}
          <div className="no-print grid grid-cols-1 gap-6 lg:grid-cols-[380px_1fr]">
            <section className="surface-card space-y-4 rounded-2xl p-6">
              <div>
                <h2 className="font-display text-3xl leading-none text-slate-900">Plan Setup</h2>
                <p className="mt-1 text-sm text-slate-600">
                  Balances students evenly across colour groups (works cleanly for 50–60 or up to 120).
                </p>
              </div>

              <form id="seatingForm" onSubmit={handleGenerate} className="space-y-3.5">
                <div className="grid grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1 text-xs font-bold text-slate-700 uppercase">
                    Attendees
                    <input
                      id="attendeeCount"
                      type="number"
                      min={1}
                      max={120}
                      required
                      value={attendeeCount}
                      onChange={(e) => setAttendeeCount(e.target.value)}
                      className="tabular-nums rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm font-bold text-slate-900"
                    />
                  </label>

                  <label className="flex flex-col gap-1 text-xs font-bold text-slate-700 uppercase">
                    Max / Group
                    <input
                      id="maxPerTable"
                      type="number"
                      min={2}
                      max={20}
                      required
                      value={maxPerTable}
                      onChange={(e) => setMaxPerTable(e.target.value)}
                      className="tabular-nums rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm font-bold text-slate-900"
                    />
                  </label>
                </div>

                <label className="flex flex-col gap-1 text-xs font-bold text-slate-700 uppercase">
                  Student Names (Optional, 1 per line)
                  <textarea
                    id="studentNames"
                    rows={6}
                    value={studentNames}
                    onChange={(e) => setStudentNames(e.target.value)}
                    placeholder="Leave blank to auto-number as Student 1, Student 2..."
                    className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-slate-900"
                  />
                </label>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="submit"
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-slate-800"
                  >
                    <RotateCcw className="h-4 w-4" />
                    Reset & Generate
                  </button>
                  <button
                    id="printPlanBtn"
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-800 hover:bg-stone-100"
                  >
                    <Printer className="h-4 w-4" />
                    Print
                  </button>
                </div>
              </form>

              {status && (
                <p id="seatingStatus" className="text-xs font-semibold text-teal-800">
                  {status}
                </p>
              )}
            </section>

            <section className="surface-card space-y-4 rounded-2xl p-6">
              <h2 className="font-display text-3xl leading-none text-slate-900">Summary</h2>
              <div id="seatingSummary" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-stone-200 bg-stone-50 p-4">
                  <div className="text-xs font-bold text-slate-500 uppercase">Total Students</div>
                  <div className="font-display tabular-nums mt-1 text-4xl text-slate-900">
                    {plan.totalStudents}
                  </div>
                </div>
                <div className="rounded-xl border border-stone-200 bg-stone-50 p-4">
                  <div className="text-xs font-bold text-slate-500 uppercase">Total Groups</div>
                  <div className="font-display tabular-nums mt-1 text-4xl text-slate-900">
                    {plan.tables.length}
                  </div>
                </div>
                <div className="rounded-xl border border-stone-200 bg-stone-50 p-4">
                  <div className="text-xs font-bold text-slate-500 uppercase">Checked In</div>
                  <div className="font-display tabular-nums mt-1 text-4xl text-teal-800">
                    {plan.assigned.length} / {plan.totalStudents}
                  </div>
                </div>
              </div>
              <p className="text-sm text-slate-600">
                Group sizes: <strong>{plan.tables.map((t) => t.length).join(', ')}</strong>
              </p>
            </section>
          </div>

          {/* Groups Grid */}
          <section className="surface-card space-y-4 rounded-2xl p-6">
            <h2 className="font-display text-3xl leading-none text-slate-900">Groups</h2>
            <div
              id="tableGrid"
              className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
            >
              {plan.tables.map((table, idx) => {
                const label = groupLabel(idx);
                const count = assignedCounts[idx + 1] || 0;
                return (
                  <article
                    key={label}
                    className="rounded-2xl border border-stone-200 bg-white p-4"
                  >
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <span className={`rounded-lg px-2.5 py-1 text-xs font-bold ${badgeColor(label)}`}>
                        {label}
                      </span>
                      <span className="tabular-nums text-xs font-semibold text-slate-500">
                        {count} / {table.length} assigned
                      </span>
                    </div>
                    <ol className="list-decimal space-y-1 pl-5 text-sm">
                      {table.map((student) => {
                        const isAssigned = plan.assigned.some(
                          (a) => a.student === student && a.table === idx + 1,
                        );
                        return (
                          <li
                            key={`${idx}-${student}`}
                            className={
                              isAssigned
                                ? 'font-bold text-emerald-800'
                                : 'text-slate-600'
                            }
                          >
                            {student}
                          </li>
                        );
                      })}
                    </ol>
                  </article>
                );
              })}
            </div>
          </section>
        </>
      )}
    </main>
  );
}
