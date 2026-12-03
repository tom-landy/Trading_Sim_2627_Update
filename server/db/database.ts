import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import {
  ROUND_SHAPE_ORDER,
  type GameMeta,
  type RoundConfig,
  type RoundPrices,
  type Shape,
  type ShapeKind,
} from '../../shared/types.js';

export function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function generateTeamPin(): string {
  return String(crypto.randomInt(1000, 10000));
}

export function defaultShapes(): Shape[] {
  return [
    { id: makeId('shape'), name: 'Rectangle', kind: 'square', price: 300, color: '#0b3c5d' },
    { id: makeId('shape'), name: 'Circle', kind: 'circle', price: 500, color: '#1d6fa5' },
    { id: makeId('shape'), name: 'Triangle', kind: 'equilateral_triangle', price: 150, color: '#0f766e' },
    { id: makeId('shape'), name: 'Isosceles Triangle', kind: 'isosceles_triangle', price: 300, color: '#b45309' },
    { id: makeId('shape'), name: 'Semicircle', kind: 'semi_circle', price: 200, color: '#9f1239' },
  ];
}

export function defaultRounds(): RoundConfig[] {
  return [
    {
      round: 1,
      label: 'Round 1',
      prices: { square: 300, circle: 500, equilateral_triangle: 150, isosceles_triangle: 300, semi_circle: 200 },
    },
    {
      round: 2,
      label: 'Round 2',
      prices: { square: 100, circle: 1000, equilateral_triangle: 50, isosceles_triangle: 150, semi_circle: 500 },
    },
    {
      round: 3,
      label: 'Round 3',
      prices: { square: 100, circle: 1000, equilateral_triangle: 50, isosceles_triangle: 150, semi_circle: 500 },
    },
    {
      round: 4,
      label: 'Round 4',
      prices: { square: 100, circle: 1000, equilateral_triangle: 50, isosceles_triangle: 150, semi_circle: 500 },
    },
    {
      round: 5,
      label: 'Round 5',
      prices: { square: 900, circle: 1500, equilateral_triangle: 450, isosceles_triangle: 900, semi_circle: 600 },
    },
  ];
}

export function defaultMeta(): GameMeta {
  const ts = nowIso();
  return {
    title: 'Global Trading Simulation',
    subtitle: "Build shapes, trade smart, and grow your country's wealth.",
    roundLabel: 'Round 1',
    announcement: 'Welcome to the trading floor.',
    currentRound: 1,
    paused: false,
    buzzerCount: 0,
    revealWinner: false,
    winnerTeamId: '',
    winnerName: '',
    registrationResetAt: ts,
    updatedAt: ts,
  };
}

export function openDatabase(dbPath: string): DatabaseSync {
  if (dbPath !== ':memory:') {
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const db = new DatabaseSync(dbPath);
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS meta (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL,
      round_label TEXT NOT NULL,
      announcement TEXT NOT NULL,
      current_round INTEGER NOT NULL,
      paused INTEGER NOT NULL DEFAULT 0,
      buzzer_count INTEGER NOT NULL DEFAULT 0,
      reveal_winner INTEGER NOT NULL DEFAULT 0,
      winner_team_id TEXT NOT NULL DEFAULT '',
      winner_name TEXT NOT NULL DEFAULT '',
      registration_reset_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS shapes (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      kind TEXT NOT NULL,
      price REAL NOT NULL,
      color TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS rounds (
      round INTEGER PRIMARY KEY,
      label TEXT NOT NULL,
      square REAL NOT NULL,
      circle REAL NOT NULL,
      equilateral_triangle REAL NOT NULL,
      isosceles_triangle REAL NOT NULL,
      semi_circle REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS teams (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      flag_url TEXT NOT NULL DEFAULT '',
      pin TEXT NOT NULL,
      cash REAL NOT NULL DEFAULT 0,
      accepted INTEGER NOT NULL DEFAULT 0,
      rejected INTEGER NOT NULL DEFAULT 0,
      traded INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS uploads (
      id TEXT PRIMARY KEY,
      mime_type TEXT NOT NULL,
      data BLOB NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS banker_requests (
      id TEXT PRIMARY KEY,
      team_id TEXT NOT NULL,
      team_name TEXT NOT NULL,
      action TEXT NOT NULL,
      amount REAL NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      requested_at TEXT NOT NULL,
      decided_at TEXT NOT NULL DEFAULT '',
      decided_by TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      timestamp TEXT NOT NULL,
      type TEXT NOT NULL,
      team_id TEXT,
      team_name TEXT,
      shape_id TEXT,
      shape_name TEXT,
      amount REAL,
      quantity_accepted INTEGER,
      quantity_rejected INTEGER,
      quantity_traded INTEGER,
      unit_price REAL,
      total REAL,
      note TEXT NOT NULL DEFAULT ''
    );

    CREATE INDEX IF NOT EXISTS idx_banker_requests_team ON banker_requests(team_id);
    CREATE INDEX IF NOT EXISTS idx_banker_requests_status ON banker_requests(status);
    CREATE INDEX IF NOT EXISTS idx_transactions_timestamp ON transactions(timestamp DESC);
    CREATE INDEX IF NOT EXISTS idx_transactions_team ON transactions(team_id);
  `);

  seedIfEmpty(db);
  return db;
}

function seedIfEmpty(db: DatabaseSync): void {
  const existingMeta = db.prepare('SELECT id FROM meta WHERE id = 1').get();
  if (!existingMeta) {
    const m = defaultMeta();
    db.prepare(`
      INSERT INTO meta (
        id, title, subtitle, round_label, announcement, current_round,
        paused, buzzer_count, reveal_winner, winner_team_id, winner_name,
        registration_reset_at, updated_at
      ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      m.title,
      m.subtitle,
      m.roundLabel,
      m.announcement,
      m.currentRound,
      m.paused ? 1 : 0,
      m.buzzerCount,
      m.revealWinner ? 1 : 0,
      m.winnerTeamId,
      m.winnerName,
      m.registrationResetAt,
      m.updatedAt,
    );
  }

  const shapeCount = (db.prepare('SELECT COUNT(*) as count FROM shapes').get() as { count: number }).count;
  if (shapeCount === 0) {
    const insertShape = db.prepare(
      'INSERT INTO shapes (id, name, kind, price, color, sort_order) VALUES (?, ?, ?, ?, ?, ?)',
    );
    defaultShapes().forEach((s, idx) => {
      insertShape.run(s.id, s.name, s.kind, s.price, s.color, idx);
    });
  }

  const roundCount = (db.prepare('SELECT COUNT(*) as count FROM rounds').get() as { count: number }).count;
  if (roundCount === 0) {
    const insertRound = db.prepare(`
      INSERT INTO rounds (round, label, square, circle, equilateral_triangle, isosceles_triangle, semi_circle)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    defaultRounds().forEach((r) => {
      insertRound.run(
        r.round,
        r.label,
        r.prices.square,
        r.prices.circle,
        r.prices.equilateral_triangle,
        r.prices.isosceles_triangle,
        r.prices.semi_circle,
      );
    });
  }
}

export function inferShapeKind(name = ''): ShapeKind {
  const normalized = String(name).toLowerCase().replace(/\s+/g, '_');
  if (normalized.includes('rectangle') || normalized.includes('square')) return 'square';
  if (normalized.includes('semi') && normalized.includes('circle')) return 'semi_circle';
  if (normalized.includes('equilateral')) return 'equilateral_triangle';
  if (normalized.includes('isosceles')) return 'isosceles_triangle';
  if (normalized.includes('circle')) return 'circle';
  if (normalized.includes('triangle')) return 'equilateral_triangle';
  return 'square';
}

export function pricesFromRoundRow(row: {
  square: number;
  circle: number;
  equilateral_triangle: number;
  isosceles_triangle: number;
  semi_circle: number;
}): RoundPrices {
  return {
    square: Number(row.square),
    circle: Number(row.circle),
    equilateral_triangle: Number(row.equilateral_triangle),
    isosceles_triangle: Number(row.isosceles_triangle),
    semi_circle: Number(row.semi_circle),
  };
}

export function validateRoundPrices(input: Partial<Record<ShapeKind, unknown>>, fallback: RoundPrices): RoundPrices {
  const next = { ...fallback };
  for (const kind of ROUND_SHAPE_ORDER) {
    const raw = input[kind];
    if (raw === undefined) continue;
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed >= 0) {
      next[kind] = parsed;
    }
  }
  return next;
}
