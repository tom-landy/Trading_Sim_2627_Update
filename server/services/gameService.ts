import type { DatabaseSync } from 'node:sqlite';
import {
  ALLOWED_SHAPE_KINDS,
  ROUND_SHAPE_ORDER,
  type AdminState,
  type BackupSnapshot,
  type BankerAction,
  type BankerRequest,
  type BankerState,
  type GameMeta,
  type PublicState,
  type RegisteredTeamReceipt,
  type RoundConfig,
  type RoundPrices,
  type Shape,
  type ShapeKind,
  type TeamAdmin,
  type TeamPortalState,
  type TeamPublic,
  type TeamRecord,
  type TransactionRecord,
} from '../../shared/types.js';
import {
  defaultMeta,
  defaultRounds,
  defaultShapes,
  generateTeamPin,
  inferShapeKind,
  makeId,
  nowIso,
  pricesFromRoundRow,
  validateRoundPrices,
} from '../db/database.js';
import type { ImportedTeamRow } from './spreadsheet.js';

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);

function inferImageMime(fileName = '', mimeType = ''): string {
  if (ALLOWED_IMAGE_MIMES.has(mimeType)) return mimeType;
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.webp')) return 'image/webp';
  return '';
}

function extractUploadId(flagUrl: string): string | null {
  const trimmed = String(flagUrl || '').trim();
  const match = trimmed.match(/^\/api\/uploads\/([a-zA-Z0-9_-]+)$/);
  return match ? match[1] : null;
}

export class GameService {
  constructor(private readonly db: DatabaseSync) {
    // Ensure shape prices match the active round on boot
    const meta = this.getMeta();
    this.applyRoundPrices(meta.currentRound || 1);
  }

  private tx<T>(fn: () => T): () => T {
    return () => {
      this.db.exec('BEGIN IMMEDIATE');
      try {
        const result = fn();
        this.db.exec('COMMIT');
        return result;
      } catch (err) {
        this.db.exec('ROLLBACK');
        throw err;
      }
    };
  }

  private touchUpdatedAt(): string {
    const ts = nowIso();
    this.db.prepare('UPDATE meta SET updated_at = ? WHERE id = 1').run(ts);
    return ts;
  }

  getMeta(): GameMeta {
    const row = this.db.prepare('SELECT * FROM meta WHERE id = 1').get() as Record<string, unknown>;
    return {
      title: String(row.title),
      subtitle: String(row.subtitle),
      roundLabel: String(row.round_label),
      announcement: String(row.announcement),
      currentRound: Number(row.current_round),
      paused: Boolean(row.paused),
      buzzerCount: Number(row.buzzer_count),
      revealWinner: Boolean(row.reveal_winner),
      winnerTeamId: String(row.winner_team_id || ''),
      winnerName: String(row.winner_name || ''),
      registrationResetAt: String(row.registration_reset_at),
      updatedAt: String(row.updated_at),
    };
  }

  getShapes(): Shape[] {
    const rows = this.db
      .prepare('SELECT id, name, kind, price, color FROM shapes ORDER BY sort_order ASC, rowid ASC')
      .all() as Array<{ id: string; name: string; kind: ShapeKind; price: number; color: string }>;
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      kind: ALLOWED_SHAPE_KINDS.has(r.kind) ? r.kind : inferShapeKind(r.name),
      price: Number(r.price),
      color: r.color,
    }));
  }

  getRounds(): RoundConfig[] {
    const rows = this.db.prepare('SELECT * FROM rounds ORDER BY round ASC').all() as Array<{
      round: number;
      label: string;
      square: number;
      circle: number;
      equilateral_triangle: number;
      isosceles_triangle: number;
      semi_circle: number;
    }>;
    return rows.map((row) => ({
      round: Number(row.round),
      label: row.label,
      prices: pricesFromRoundRow(row),
    }));
  }

  getTeams(): TeamRecord[] {
    const rows = this.db.prepare('SELECT * FROM teams ORDER BY created_at ASC, rowid ASC').all() as Array<
      Record<string, unknown>
    >;
    return rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      flagUrl: String(r.flag_url || ''),
      pin: String(r.pin),
      cash: Number(r.cash || 0),
      accepted: Number(r.accepted || 0),
      rejected: Number(r.rejected || 0),
      traded: Number(r.traded || 0),
    }));
  }

  getTeamById(teamId: string): TeamRecord | null {
    const r = this.db.prepare('SELECT * FROM teams WHERE id = ?').get(teamId) as
      | Record<string, unknown>
      | undefined;
    if (!r) return null;
    return {
      id: String(r.id),
      name: String(r.name),
      flagUrl: String(r.flag_url || ''),
      pin: String(r.pin),
      cash: Number(r.cash || 0),
      accepted: Number(r.accepted || 0),
      rejected: Number(r.rejected || 0),
      traded: Number(r.traded || 0),
    };
  }

  rankTeams(teams: TeamRecord[]): TeamAdmin[] {
    return [...teams]
      .sort((a, b) => {
        if (b.cash !== a.cash) return b.cash - a.cash;
        if (b.traded !== a.traded) return b.traded - a.traded;
        return a.name.localeCompare(b.name);
      })
      .map((team, index) => ({ ...team, rank: index + 1 }));
  }

  getTransactions(limit?: number): TransactionRecord[] {
    const sql = limit
      ? 'SELECT * FROM transactions ORDER BY timestamp DESC, rowid DESC LIMIT ?'
      : 'SELECT * FROM transactions ORDER BY timestamp DESC, rowid DESC';
    const rows = (limit ? this.db.prepare(sql).all(limit) : this.db.prepare(sql).all()) as Array<
      Record<string, unknown>
    >;

    return rows.map((r) => ({
      id: String(r.id),
      timestamp: String(r.timestamp),
      type: String(r.type),
      ...(r.team_id ? { teamId: String(r.team_id) } : {}),
      ...(r.team_name ? { teamName: String(r.team_name) } : {}),
      ...(r.shape_id ? { shapeId: String(r.shape_id) } : {}),
      ...(r.shape_name ? { shapeName: String(r.shape_name) } : {}),
      ...(r.amount !== null && r.amount !== undefined ? { amount: Number(r.amount) } : {}),
      ...(r.quantity_accepted !== null && r.quantity_accepted !== undefined
        ? { quantityAccepted: Number(r.quantity_accepted) }
        : {}),
      ...(r.quantity_rejected !== null && r.quantity_rejected !== undefined
        ? { quantityRejected: Number(r.quantity_rejected) }
        : {}),
      ...(r.quantity_traded !== null && r.quantity_traded !== undefined
        ? { quantityTraded: Number(r.quantity_traded) }
        : {}),
      ...(r.unit_price !== null && r.unit_price !== undefined ? { unitPrice: Number(r.unit_price) } : {}),
      ...(r.total !== null && r.total !== undefined ? { total: Number(r.total) } : {}),
      note: String(r.note || ''),
    }));
  }

  getBankerRequests(): BankerRequest[] {
    const rows = this.db.prepare('SELECT * FROM banker_requests ORDER BY requested_at ASC').all() as Array<
      Record<string, unknown>
    >;
    return rows.map((r) => ({
      id: String(r.id),
      teamId: String(r.team_id),
      teamName: String(r.team_name),
      action: r.action === 'withdraw' ? 'withdraw' : 'deposit',
      amount: Number(r.amount),
      note: String(r.note || ''),
      status: r.status === 'approved' || r.status === 'rejected' ? r.status : 'pending',
      requestedAt: String(r.requested_at),
      decidedAt: String(r.decided_at || ''),
      decidedBy: String(r.decided_by || ''),
    }));
  }

  getPublicState(): PublicState {
    const meta = this.getMeta();
    const shapes = this.getShapes();
    const rounds = this.getRounds();
    const teamsRaw = this.getTeams();
    const ranked = this.rankTeams(teamsRaw);

    // Security fix: hide cash, rank, and trade totals from /api/state until revealWinner is enabled
    const teams: TeamPublic[] = meta.revealWinner
      ? ranked.map(({ pin: _pin, ...rest }) => rest)
      : [...teamsRaw]
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((t) => ({ id: t.id, name: t.name, flagUrl: t.flagUrl }));

    const winner =
      meta.revealWinner && ranked.length > 0
        ? {
            id: ranked[0].id,
            name: ranked[0].name,
            cash: ranked[0].cash,
            traded: ranked[0].traded,
          }
        : null;

    return { meta, shapes, rounds, teams, winner };
  }

  getAdminState(): AdminState {
    const meta = this.getMeta();
    const shapes = this.getShapes();
    const rounds = this.getRounds();
    const teams = this.rankTeams(this.getTeams());
    const winner =
      meta.revealWinner && teams.length > 0
        ? {
            id: teams[0].id,
            name: teams[0].name,
            cash: teams[0].cash,
            traded: teams[0].traded,
          }
        : null;
    const pendingBankerCount = (
      this.db.prepare("SELECT COUNT(*) as count FROM banker_requests WHERE status = 'pending'").get() as {
        count: number;
      }
    ).count;

    return {
      meta,
      shapes,
      rounds,
      teams,
      winner,
      transactions: this.getTransactions(100),
      pendingBankerCount,
    };
  }

  getBankerState(): BankerState {
    const all = this.getBankerRequests();
    const pending = all
      .filter((r) => r.status === 'pending')
      .sort((a, b) => a.requestedAt.localeCompare(b.requestedAt));
    const recent = all
      .filter((r) => r.status !== 'pending')
      .sort((a, b) => b.decidedAt.localeCompare(a.decidedAt))
      .slice(0, 50);

    return { ok: true, pending, recent };
  }

  getTeamPortalState(team: TeamRecord): TeamPortalState {
    const meta = this.getMeta();
    const rows = this.db
      .prepare('SELECT * FROM banker_requests WHERE team_id = ? ORDER BY requested_at DESC LIMIT 20')
      .all(team.id) as Array<Record<string, unknown>>;

    const requests: BankerRequest[] = rows.map((r) => ({
      id: String(r.id),
      teamId: String(r.team_id),
      teamName: String(r.team_name),
      action: r.action === 'withdraw' ? 'withdraw' : 'deposit',
      amount: Number(r.amount),
      note: String(r.note || ''),
      status: r.status === 'approved' || r.status === 'rejected' ? r.status : 'pending',
      requestedAt: String(r.requested_at),
      decidedAt: String(r.decided_at || ''),
      decidedBy: String(r.decided_by || ''),
    }));

    return {
      id: team.id,
      name: team.name,
      flagUrl: team.flagUrl,
      bankBalance: team.cash,
      assets: {
        shapesTraded: team.traded,
        accepted: team.accepted,
        rejected: team.rejected,
      },
      requests,
      meta: {
        currentRound: meta.currentRound,
        roundLabel: meta.roundLabel,
        paused: meta.paused,
        announcement: meta.announcement,
      },
    };
  }

  saveUpload(file?: Express.Multer.File): string {
    if (!file || !file.buffer) return '';
    const mimeType = inferImageMime(file.originalname, file.mimetype);
    if (!mimeType) {
      throw new HttpError(400, 'Image must be PNG, JPG, GIF, or WEBP');
    }

    const id = makeId('flag');
    this.db
      .prepare('INSERT INTO uploads (id, mime_type, data, created_at) VALUES (?, ?, ?, ?)')
      .run(id, mimeType, file.buffer, nowIso());
    return `/api/uploads/${id}`;
  }

  getUpload(id: string): { mimeType: string; data: Buffer } | null {
    const row = this.db
      .prepare('SELECT mime_type, data FROM uploads WHERE id = ?')
      .get(id) as { mime_type: string; data: Buffer } | undefined;
    if (!row) return null;
    return { mimeType: row.mime_type, data: Buffer.from(row.data) };
  }

  private removeUploadIfLocal(flagUrl: string): void {
    const uploadId = extractUploadId(flagUrl);
    if (!uploadId) return;
    this.db.prepare('DELETE FROM uploads WHERE id = ?').run(uploadId);
  }

  private insertTransaction(entry: Omit<TransactionRecord, 'id' | 'timestamp'>): void {
    this.db
      .prepare(`
        INSERT INTO transactions (
          id, timestamp, type, team_id, team_name, shape_id, shape_name,
          amount, quantity_accepted, quantity_rejected, quantity_traded,
          unit_price, total, note
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        makeId('txn'),
        nowIso(),
        entry.type,
        entry.teamId ?? null,
        entry.teamName ?? null,
        entry.shapeId ?? null,
        entry.shapeName ?? null,
        entry.amount ?? null,
        entry.quantityAccepted ?? null,
        entry.quantityRejected ?? null,
        entry.quantityTraded ?? null,
        entry.unitPrice ?? null,
        entry.total ?? null,
        entry.note || '',
      );
  }

  registerPublicTeam(name: string, file?: Express.Multer.File): RegisteredTeamReceipt {
    const trimmed = String(name || '').trim();
    if (!trimmed) throw new HttpError(400, 'Team name is required');
    if (trimmed.length > 60) throw new HttpError(400, 'Team name must be 60 characters or fewer');

    const duplicate = this.db
      .prepare('SELECT id FROM teams WHERE LOWER(name) = LOWER(?)')
      .get(trimmed);
    if (duplicate) {
      throw new HttpError(400, 'A team with that name already exists');
    }

    const flagUrl = this.saveUpload(file);
    const id = makeId('team');
    const pin = generateTeamPin();

    this.db
      .prepare(
        'INSERT INTO teams (id, name, flag_url, pin, cash, accepted, rejected, traded, created_at) VALUES (?, ?, ?, ?, 0, 0, 0, 0, ?)',
      )
      .run(id, trimmed, flagUrl, pin, nowIso());
    this.touchUpdatedAt();

    return { id, name: trimmed, flagUrl, pin };
  }

  recordTeamLogin(team: TeamRecord): TeamPortalState {
    this.insertTransaction({
      type: 'team_portal_login',
      teamId: team.id,
      teamName: team.name,
      note: 'Team portal login',
    });
    this.touchUpdatedAt();
    return this.getTeamPortalState(team);
  }

  createTeamTransactionRequest(
    team: TeamRecord,
    input: { action: string; amount: unknown; note?: unknown },
  ): { request: BankerRequest; team: TeamPortalState } {
    const action = String(input.action || '').trim().toLowerCase() as BankerAction;
    const amount = Number(input.amount);
    const note = typeof input.note === 'string' ? input.note.trim().slice(0, 200) : '';

    if (action !== 'deposit' && action !== 'withdraw') {
      throw new HttpError(400, 'action must be deposit or withdraw');
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new HttpError(400, 'amount must be a positive number');
    }

    const request: BankerRequest = {
      id: makeId('req'),
      teamId: team.id,
      teamName: team.name,
      action,
      amount,
      note,
      status: 'pending',
      requestedAt: nowIso(),
      decidedAt: '',
      decidedBy: '',
    };

    const txn = this.tx(() => {
      this.db
        .prepare(`
          INSERT INTO banker_requests (id, team_id, team_name, action, amount, note, status, requested_at, decided_at, decided_by)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', '')
        `)
        .run(
          request.id,
          request.teamId,
          request.teamName,
          request.action,
          request.amount,
          request.note,
          request.status,
          request.requestedAt,
        );

      this.insertTransaction({
        type: 'team_portal_request_created',
        teamId: team.id,
        teamName: team.name,
        amount: action === 'deposit' ? amount : -amount,
        note: note || `Request ${action}`,
      });
      this.touchUpdatedAt();
    });
    txn();

    const updatedTeam = this.getTeamById(team.id) || team;
    return { request, team: this.getTeamPortalState(updatedTeam) };
  }

  approveBankerRequest(requestId: string): BankerRequest {
    const run = this.tx(() => {
      const row = this.db.prepare('SELECT * FROM banker_requests WHERE id = ?').get(requestId) as
        | Record<string, unknown>
        | undefined;
      if (!row) throw new HttpError(404, 'Request not found');
      if (row.status !== 'pending') throw new HttpError(400, 'Request already processed');

      const team = this.getTeamById(String(row.team_id));
      if (!team) throw new HttpError(404, 'Team not found');

      const action: BankerAction = row.action === 'withdraw' ? 'withdraw' : 'deposit';
      const amount = Number(row.amount);
      const signedAmount = action === 'deposit' ? amount : -amount;
      const newBalance = team.cash + signedAmount;
      if (newBalance < 0) {
        throw new HttpError(400, 'Insufficient team balance for withdrawal');
      }

      const decidedAt = nowIso();
      this.db.prepare('UPDATE teams SET cash = ? WHERE id = ?').run(newBalance, team.id);
      this.db
        .prepare("UPDATE banker_requests SET status = 'approved', decided_at = ?, decided_by = 'banker' WHERE id = ?")
        .run(decidedAt, requestId);

      this.insertTransaction({
        type: action === 'deposit' ? 'team_portal_deposit_approved' : 'team_portal_withdraw_approved',
        teamId: team.id,
        teamName: team.name,
        amount: signedAmount,
        note: String(row.note || ''),
      });
      this.touchUpdatedAt();

      return {
        id: String(row.id),
        teamId: team.id,
        teamName: team.name,
        action,
        amount,
        note: String(row.note || ''),
        status: 'approved' as const,
        requestedAt: String(row.requested_at),
        decidedAt,
        decidedBy: 'banker',
      };
    });

    return run();
  }

  rejectBankerRequest(requestId: string): BankerRequest {
    const run = this.tx(() => {
      const row = this.db.prepare('SELECT * FROM banker_requests WHERE id = ?').get(requestId) as
        | Record<string, unknown>
        | undefined;
      if (!row) throw new HttpError(404, 'Request not found');
      if (row.status !== 'pending') throw new HttpError(400, 'Request already processed');

      const action: BankerAction = row.action === 'withdraw' ? 'withdraw' : 'deposit';
      const amount = Number(row.amount);
      const decidedAt = nowIso();

      this.db
        .prepare("UPDATE banker_requests SET status = 'rejected', decided_at = ?, decided_by = 'banker' WHERE id = ?")
        .run(decidedAt, requestId);

      this.insertTransaction({
        type: action === 'deposit' ? 'team_portal_deposit_rejected' : 'team_portal_withdraw_rejected',
        teamId: String(row.team_id),
        teamName: String(row.team_name),
        amount: action === 'deposit' ? amount : -amount,
        note: String(row.note || ''),
      });
      this.touchUpdatedAt();

      return {
        id: String(row.id),
        teamId: String(row.team_id),
        teamName: String(row.team_name),
        action,
        amount,
        note: String(row.note || ''),
        status: 'rejected' as const,
        requestedAt: String(row.requested_at),
        decidedAt,
        decidedBy: 'banker',
      };
    });

    return run();
  }

  updateMeta(input: {
    title?: unknown;
    subtitle?: unknown;
    roundLabel?: unknown;
    announcement?: unknown;
    paused?: unknown;
  }): GameMeta {
    const current = this.getMeta();
    const nextTitle =
      typeof input.title === 'string' && input.title.trim() ? input.title.trim() : current.title;
    const nextSubtitle = typeof input.subtitle === 'string' ? input.subtitle.trim() : current.subtitle;
    const nextRoundLabel =
      typeof input.roundLabel === 'string' && input.roundLabel.trim()
        ? input.roundLabel.trim()
        : current.roundLabel;
    const nextAnnouncement =
      typeof input.announcement === 'string' ? input.announcement.trim() : current.announcement;
    const nextPaused = typeof input.paused === 'boolean' ? input.paused : current.paused;

    this.db
      .prepare(`
        UPDATE meta
        SET title = ?, subtitle = ?, round_label = ?, announcement = ?, paused = ?, updated_at = ?
        WHERE id = 1
      `)
      .run(nextTitle, nextSubtitle, nextRoundLabel, nextAnnouncement, nextPaused ? 1 : 0, nowIso());

    return this.getMeta();
  }

  applyRoundPrices(roundNumber: number): boolean {
    const roundRow = this.db.prepare('SELECT * FROM rounds WHERE round = ?').get(roundNumber) as
      | {
          round: number;
          label: string;
          square: number;
          circle: number;
          equilateral_triangle: number;
          isosceles_triangle: number;
          semi_circle: number;
        }
      | undefined;

    if (!roundRow) return false;

    const prices = pricesFromRoundRow(roundRow);
    const txn = this.tx(() => {
      const updateShape = this.db.prepare('UPDATE shapes SET price = ? WHERE kind = ?');
      for (const kind of ROUND_SHAPE_ORDER) {
        updateShape.run(prices[kind], kind);
      }
      this.db
        .prepare('UPDATE meta SET current_round = ?, round_label = ?, updated_at = ? WHERE id = 1')
        .run(roundNumber, roundRow.label || `Round ${roundNumber}`, nowIso());
    });
    txn();
    return true;
  }

  updateRoundPrices(roundNumber: number, inputPrices: Partial<Record<ShapeKind, unknown>>): RoundConfig {
    if (!Number.isInteger(roundNumber) || roundNumber < 1 || roundNumber > 5) {
      throw new HttpError(400, 'roundNumber must be between 1 and 5');
    }
    const existing = this.db.prepare('SELECT * FROM rounds WHERE round = ?').get(roundNumber) as
      | {
          round: number;
          label: string;
          square: number;
          circle: number;
          equilateral_triangle: number;
          isosceles_triangle: number;
          semi_circle: number;
        }
      | undefined;
    if (!existing) throw new HttpError(404, 'Round not found');

    const prices: RoundPrices = validateRoundPrices(inputPrices, pricesFromRoundRow(existing));
    this.db
      .prepare(`
        UPDATE rounds
        SET square = ?, circle = ?, equilateral_triangle = ?, isosceles_triangle = ?, semi_circle = ?
        WHERE round = ?
      `)
      .run(
        prices.square,
        prices.circle,
        prices.equilateral_triangle,
        prices.isosceles_triangle,
        prices.semi_circle,
        roundNumber,
      );

    if (this.getMeta().currentRound === roundNumber) {
      this.applyRoundPrices(roundNumber);
    } else {
      this.touchUpdatedAt();
    }

    return { round: roundNumber, label: existing.label, prices };
  }

  activateRound(roundNumber: number): number {
    if (!Number.isInteger(roundNumber) || roundNumber < 1 || roundNumber > 5) {
      throw new HttpError(400, 'roundNumber must be between 1 and 5');
    }
    if (!this.applyRoundPrices(roundNumber)) {
      throw new HttpError(404, 'Round not found');
    }
    return roundNumber;
  }

  createTeamAdmin(input: { name?: unknown; flagUrl?: unknown; pin?: unknown }): TeamRecord {
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    if (!name) throw new HttpError(400, 'Team name is required');

    const flagUrl = typeof input.flagUrl === 'string' ? input.flagUrl.trim() : '';
    const pin = String(input.pin || '').trim() || generateTeamPin();
    const id = makeId('team');

    this.db
      .prepare(
        'INSERT INTO teams (id, name, flag_url, pin, cash, accepted, rejected, traded, created_at) VALUES (?, ?, ?, ?, 0, 0, 0, 0, ?)',
      )
      .run(id, name, flagUrl, pin, nowIso());
    this.touchUpdatedAt();

    return this.getTeamById(id)!;
  }

  importTeams(rows: ImportedTeamRow[]): { imported: number; skipped: number; teams: TeamRecord[] } {
    const existing = new Set(this.getTeams().map((t) => t.name.toLowerCase()));
    const seen = new Set<string>();
    const created: TeamRecord[] = [];
    let skipped = 0;

    const run = this.tx(() => {
      const insert = this.db.prepare(
        'INSERT INTO teams (id, name, flag_url, pin, cash, accepted, rejected, traded, created_at) VALUES (?, ?, ?, ?, 0, 0, 0, 0, ?)',
      );
      for (const row of rows) {
        const name = row.name.trim();
        if (!name) {
          skipped += 1;
          continue;
        }
        const key = name.toLowerCase();
        if (existing.has(key) || seen.has(key)) {
          skipped += 1;
          continue;
        }
        seen.add(key);
        const id = makeId('team');
        const pin = row.pin.trim() || generateTeamPin();
        const flagUrl = row.flagUrl.trim();
        insert.run(id, name, flagUrl, pin, nowIso());
        created.push({
          id,
          name,
          flagUrl,
          pin,
          cash: 0,
          accepted: 0,
          rejected: 0,
          traded: 0,
        });
      }
      if (created.length > 0) {
        this.touchUpdatedAt();
      }
    });
    run();

    if (created.length === 0 && rows.length > 0) {
      throw new HttpError(400, 'No valid new teams found. Check columns like name/team/country.');
    }

    return { imported: created.length, skipped, teams: created };
  }

  updateTeamAdmin(
    teamId: string,
    input: { name?: unknown; flagUrl?: unknown; pin?: unknown },
  ): TeamRecord {
    const team = this.getTeamById(teamId);
    if (!team) throw new HttpError(404, 'Team not found');

    const nextName = typeof input.name === 'string' && input.name.trim() ? input.name.trim() : team.name;
    const nextFlagUrl = typeof input.flagUrl === 'string' ? input.flagUrl.trim() : team.flagUrl;
    const nextPin =
      input.pin !== undefined && String(input.pin).trim() ? String(input.pin).trim() : team.pin;

    const run = this.tx(() => {
      if (nextFlagUrl !== team.flagUrl) {
        this.removeUploadIfLocal(team.flagUrl);
      }
      this.db
        .prepare('UPDATE teams SET name = ?, flag_url = ?, pin = ? WHERE id = ?')
        .run(nextName, nextFlagUrl, nextPin, teamId);
      if (nextName !== team.name) {
        this.db.prepare('UPDATE banker_requests SET team_name = ? WHERE team_id = ?').run(nextName, teamId);
      }
      this.touchUpdatedAt();
    });
    run();

    return this.getTeamById(teamId)!;
  }

  removeTeamFlag(teamId: string): TeamRecord {
    const team = this.getTeamById(teamId);
    if (!team) throw new HttpError(404, 'Team not found');

    const run = this.tx(() => {
      this.removeUploadIfLocal(team.flagUrl);
      this.db.prepare("UPDATE teams SET flag_url = '' WHERE id = ?").run(teamId);
      this.touchUpdatedAt();
    });
    run();

    return this.getTeamById(teamId)!;
  }

  adjustTeamCash(teamId: string, amountInput: unknown, reasonInput?: unknown): TeamRecord {
    const team = this.getTeamById(teamId);
    if (!team) throw new HttpError(404, 'Team not found');

    const amount = Number(amountInput);
    const reason =
      typeof reasonInput === 'string' && reasonInput.trim() ? reasonInput.trim() : 'Manual adjustment';
    if (!Number.isFinite(amount) || amount === 0) {
      throw new HttpError(400, 'amount must be a non-zero number');
    }

    const run = this.tx(() => {
      this.db.prepare('UPDATE teams SET cash = cash + ? WHERE id = ?').run(amount, teamId);
      this.insertTransaction({
        type: 'manual_adjustment',
        teamId: team.id,
        teamName: team.name,
        amount,
        note: reason,
      });
      this.touchUpdatedAt();
    });
    run();

    return this.getTeamById(teamId)!;
  }

  deleteTeam(teamId: string): TeamRecord {
    const team = this.getTeamById(teamId);
    if (!team) throw new HttpError(404, 'Team not found');

    const run = this.tx(() => {
      this.removeUploadIfLocal(team.flagUrl);
      this.db.prepare('DELETE FROM teams WHERE id = ?').run(teamId);
      this.db.prepare('DELETE FROM transactions WHERE team_id = ?').run(teamId);
      this.db.prepare('DELETE FROM banker_requests WHERE team_id = ?').run(teamId);

      const meta = this.getMeta();
      if (meta.winnerTeamId === teamId) {
        this.db
          .prepare("UPDATE meta SET winner_team_id = '', winner_name = '', reveal_winner = 0 WHERE id = 1")
          .run();
      }
      this.touchUpdatedAt();
    });
    run();

    return team;
  }

  private syncActiveRoundFromShapes(): void {
    const meta = this.getMeta();
    const shapes = this.getShapes();
    const map: Record<string, number> = {};
    for (const kind of ROUND_SHAPE_ORDER) {
      const shape = shapes.find((s) => s.kind === kind);
      if (shape) map[kind] = shape.price;
    }
    if (Object.keys(map).length === 5) {
      this.db
        .prepare(`
          UPDATE rounds
          SET square = ?, circle = ?, equilateral_triangle = ?, isosceles_triangle = ?, semi_circle = ?
          WHERE round = ?
        `)
        .run(
          map.square,
          map.circle,
          map.equilateral_triangle,
          map.isosceles_triangle,
          map.semi_circle,
          meta.currentRound,
        );
    }
  }

  createShape(input: { name?: unknown; price?: unknown; color?: unknown; kind?: unknown }): Shape {
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    const price = Number(input.price);
    if (!name) throw new HttpError(400, 'Shape name is required');
    if (!Number.isFinite(price) || price < 0) {
      throw new HttpError(400, 'Shape price must be 0 or higher');
    }
    const kind =
      typeof input.kind === 'string' && ALLOWED_SHAPE_KINDS.has(input.kind as ShapeKind)
        ? (input.kind as ShapeKind)
        : inferShapeKind(name);
    const color =
      typeof input.color === 'string' && input.color.trim() ? input.color.trim() : '#1f6f8b';
    const id = makeId('shape');
    const maxOrder = (
      this.db.prepare('SELECT COALESCE(MAX(sort_order), -1) as m FROM shapes').get() as { m: number }
    ).m;

    this.db
      .prepare('INSERT INTO shapes (id, name, kind, price, color, sort_order) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, name, kind, price, color, maxOrder + 1);
    this.syncActiveRoundFromShapes();
    this.touchUpdatedAt();

    return { id, name, kind, price, color };
  }

  updateShape(
    shapeId: string,
    input: { name?: unknown; price?: unknown; color?: unknown; kind?: unknown },
  ): Shape {
    const existing = this.getShapes().find((s) => s.id === shapeId);
    if (!existing) throw new HttpError(404, 'Shape not found');

    const name =
      typeof input.name === 'string' && input.name.trim() ? input.name.trim() : existing.name;
    let price = existing.price;
    if (input.price !== undefined) {
      const parsed = Number(input.price);
      if (!Number.isFinite(parsed) || parsed < 0) {
        throw new HttpError(400, 'Shape price must be 0 or higher');
      }
      price = parsed;
    }
    const color =
      typeof input.color === 'string' && input.color.trim() ? input.color.trim() : existing.color;
    const kind =
      typeof input.kind === 'string' && ALLOWED_SHAPE_KINDS.has(input.kind as ShapeKind)
        ? (input.kind as ShapeKind)
        : existing.kind;

    this.db
      .prepare('UPDATE shapes SET name = ?, kind = ?, price = ?, color = ? WHERE id = ?')
      .run(name, kind, price, color, shapeId);
    this.syncActiveRoundFromShapes();
    this.touchUpdatedAt();

    return { id: shapeId, name, kind, price, color };
  }

  deleteShape(shapeId: string): void {
    const result = this.db.prepare('DELETE FROM shapes WHERE id = ?').run(shapeId);
    if (result.changes === 0) throw new HttpError(404, 'Shape not found');
    this.syncActiveRoundFromShapes();
    this.touchUpdatedAt();
  }

  recordShapeSale(input: {
    teamId?: unknown;
    shapeId?: unknown;
    quantityAccepted?: unknown;
    quantityRejected?: unknown;
    note?: unknown;
  }): { total: number; team: TeamRecord } {
    const team = this.getTeamById(String(input.teamId || ''));
    if (!team) throw new HttpError(400, 'Valid teamId is required');

    const shape = this.getShapes().find((s) => s.id === String(input.shapeId || ''));
    if (!shape) throw new HttpError(400, 'Valid shapeId is required');

    const accepted = Number(input.quantityAccepted || 0);
    const rejected = Number(input.quantityRejected || 0);
    if (!Number.isFinite(accepted) || !Number.isFinite(rejected) || accepted < 0 || rejected < 0) {
      throw new HttpError(400, 'Quantities must be 0 or higher');
    }
    if (accepted === 0 && rejected === 0) {
      throw new HttpError(400, 'At least one quantity must be greater than 0');
    }

    const traded = accepted + rejected;
    const total = accepted * shape.price;
    const note = typeof input.note === 'string' ? input.note.trim() : '';

    const run = this.tx(() => {
      this.db
        .prepare(
          'UPDATE teams SET cash = cash + ?, accepted = accepted + ?, rejected = rejected + ?, traded = traded + ? WHERE id = ?',
        )
        .run(total, accepted, rejected, traded, team.id);

      this.insertTransaction({
        type: 'sale',
        teamId: team.id,
        teamName: team.name,
        shapeId: shape.id,
        shapeName: shape.name,
        unitPrice: shape.price,
        quantityAccepted: accepted,
        quantityRejected: rejected,
        quantityTraded: traded,
        total,
        note,
      });
      this.touchUpdatedAt();
    });
    run();

    return { total, team: this.getTeamById(team.id)! };
  }

  triggerBuzzer(message?: unknown): GameMeta {
    const meta = this.getMeta();
    const nextCount = meta.buzzerCount + 1;
    const trimmed = typeof message === 'string' ? message.trim() : '';
    const announcement =
      trimmed || `Buzzer #${nextCount}: Stop and listen for instructions.`;

    const run = this.tx(() => {
      this.db
        .prepare('UPDATE meta SET paused = 1, buzzer_count = ?, announcement = ?, updated_at = ? WHERE id = 1')
        .run(nextCount, announcement, nowIso());
      this.insertTransaction({ type: 'buzzer', note: announcement });
    });
    run();

    return this.getMeta();
  }

  resumeTrading(message?: unknown): GameMeta {
    const trimmed = typeof message === 'string' ? message.trim() : '';
    const announcement = trimmed || 'Trading resumed. Continue building and selling.';

    const run = this.tx(() => {
      this.db
        .prepare('UPDATE meta SET paused = 0, announcement = ?, updated_at = ? WHERE id = 1')
        .run(announcement, nowIso());
      this.insertTransaction({ type: 'resume', note: announcement });
    });
    run();

    return this.getMeta();
  }

  revealWinner(): { id: string; name: string; cash: number; traded: number } {
    const ranked = this.rankTeams(this.getTeams());
    if (!ranked.length) {
      throw new HttpError(400, 'No teams available to reveal a winner');
    }
    const winner = ranked[0];
    const announcement = `Winner reveal: ${winner.name} with £${winner.cash.toLocaleString()}!`;

    const run = this.tx(() => {
      this.db
        .prepare(
          'UPDATE meta SET reveal_winner = 1, winner_team_id = ?, winner_name = ?, announcement = ?, updated_at = ? WHERE id = 1',
        )
        .run(winner.id, winner.name, announcement, nowIso());
      this.insertTransaction({
        type: 'winner_reveal',
        teamId: winner.id,
        teamName: winner.name,
        note: announcement,
      });
    });
    run();

    return { id: winner.id, name: winner.name, cash: winner.cash, traded: winner.traded };
  }

  hideWinner(): void {
    this.db
      .prepare("UPDATE meta SET reveal_winner = 0, winner_team_id = '', winner_name = '', updated_at = ? WHERE id = 1")
      .run(nowIso());
  }

  resetGame(options: { keepTeams: boolean; keepShapes: boolean }): void {
    const currentMeta = this.getMeta();
    const ts = nowIso();

    const run = this.tx(() => {
      this.db.prepare('DELETE FROM transactions').run();
      this.db.prepare('DELETE FROM banker_requests').run();

      if (options.keepTeams) {
        this.db.prepare('UPDATE teams SET cash = 0, accepted = 0, rejected = 0, traded = 0').run();
      } else {
        this.db.prepare('DELETE FROM teams').run();
        this.db.prepare('DELETE FROM uploads').run();
      }

      if (!options.keepShapes) {
        this.db.prepare('DELETE FROM shapes').run();
        const insertShape = this.db.prepare(
          'INSERT INTO shapes (id, name, kind, price, color, sort_order) VALUES (?, ?, ?, ?, ?, ?)',
        );
        defaultShapes().forEach((s, idx) => insertShape.run(s.id, s.name, s.kind, s.price, s.color, idx));

        this.db.prepare('DELETE FROM rounds').run();
        const insertRound = this.db.prepare(`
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

      const fresh = defaultMeta();
      const targetRound = options.keepShapes ? currentMeta.currentRound : 1;
      this.db
        .prepare(`
          UPDATE meta
          SET title = ?, subtitle = ?, round_label = ?, announcement = ?, current_round = ?,
              paused = 0, buzzer_count = 0, reveal_winner = 0, winner_team_id = '', winner_name = '',
              registration_reset_at = ?, updated_at = ?
          WHERE id = 1
        `)
        .run(
          fresh.title,
          fresh.subtitle,
          `Round ${targetRound}`,
          fresh.announcement,
          targetRound,
          ts,
          ts,
        );
    });
    run();
    this.applyRoundPrices(options.keepShapes ? currentMeta.currentRound : 1);
  }

  exportBackupSnapshot(): BackupSnapshot {
    const uploadsRows = this.db
      .prepare('SELECT id, mime_type, data, created_at FROM uploads')
      .all() as Array<{ id: string; mime_type: string; data: Buffer; created_at: string }>;

    return {
      version: 2,
      exportedAt: nowIso(),
      meta: this.getMeta(),
      shapes: this.getShapes(),
      rounds: this.getRounds(),
      teams: this.getTeams(),
      uploads: uploadsRows.map((u) => ({
        id: u.id,
        mimeType: u.mime_type,
        dataBase64: Buffer.from(u.data).toString('base64'),
        createdAt: u.created_at,
      })),
      bankerRequests: this.getBankerRequests(),
      transactions: this.getTransactions(),
    };
  }

  restoreBackupSnapshot(snapshot: BackupSnapshot): void {
    if (!snapshot || snapshot.version !== 2 || !snapshot.meta || !Array.isArray(snapshot.teams)) {
      throw new HttpError(400, 'Invalid backup snapshot format');
    }

    const run = this.tx(() => {
      this.db.prepare('DELETE FROM transactions').run();
      this.db.prepare('DELETE FROM banker_requests').run();
      this.db.prepare('DELETE FROM teams').run();
      this.db.prepare('DELETE FROM uploads').run();
      this.db.prepare('DELETE FROM shapes').run();
      this.db.prepare('DELETE FROM rounds').run();

      const m = snapshot.meta;
      this.db
        .prepare(`
          UPDATE meta
          SET title = ?, subtitle = ?, round_label = ?, announcement = ?, current_round = ?,
              paused = ?, buzzer_count = ?, reveal_winner = ?, winner_team_id = ?, winner_name = ?,
              registration_reset_at = ?, updated_at = ?
          WHERE id = 1
        `)
        .run(
          String(m.title || 'Global Trading Simulation'),
          String(m.subtitle || ''),
          String(m.roundLabel || 'Round 1'),
          String(m.announcement || ''),
          Number(m.currentRound || 1),
          m.paused ? 1 : 0,
          Number(m.buzzerCount || 0),
          m.revealWinner ? 1 : 0,
          String(m.winnerTeamId || ''),
          String(m.winnerName || ''),
          String(m.registrationResetAt || nowIso()),
          nowIso(),
        );

      const insertShape = this.db.prepare(
        'INSERT INTO shapes (id, name, kind, price, color, sort_order) VALUES (?, ?, ?, ?, ?, ?)',
      );
      (snapshot.shapes || defaultShapes()).forEach((s, idx) => {
        insertShape.run(s.id, s.name, s.kind, Number(s.price), s.color, idx);
      });

      const insertRound = this.db.prepare(`
        INSERT INTO rounds (round, label, square, circle, equilateral_triangle, isosceles_triangle, semi_circle)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      (snapshot.rounds || defaultRounds()).forEach((r) => {
        insertRound.run(
          Number(r.round),
          r.label,
          Number(r.prices.square),
          Number(r.prices.circle),
          Number(r.prices.equilateral_triangle),
          Number(r.prices.isosceles_triangle),
          Number(r.prices.semi_circle),
        );
      });

      const insertUpload = this.db.prepare(
        'INSERT INTO uploads (id, mime_type, data, created_at) VALUES (?, ?, ?, ?)',
      );
      (snapshot.uploads || []).forEach((u) => {
        insertUpload.run(u.id, u.mimeType, Buffer.from(u.dataBase64, 'base64'), u.createdAt || nowIso());
      });

      const insertTeam = this.db.prepare(
        'INSERT INTO teams (id, name, flag_url, pin, cash, accepted, rejected, traded, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      );
      snapshot.teams.forEach((t) => {
        insertTeam.run(
          t.id,
          t.name,
          t.flagUrl || '',
          t.pin || generateTeamPin(),
          Number(t.cash || 0),
          Number(t.accepted || 0),
          Number(t.rejected || 0),
          Number(t.traded || 0),
          nowIso(),
        );
      });

      const insertReq = this.db.prepare(`
        INSERT INTO banker_requests (id, team_id, team_name, action, amount, note, status, requested_at, decided_at, decided_by)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      (snapshot.bankerRequests || []).forEach((r) => {
        insertReq.run(
          r.id,
          r.teamId,
          r.teamName,
          r.action,
          Number(r.amount),
          r.note || '',
          r.status,
          r.requestedAt,
          r.decidedAt || '',
          r.decidedBy || '',
        );
      });

      const insertTxn = this.db.prepare(`
        INSERT INTO transactions (
          id, timestamp, type, team_id, team_name, shape_id, shape_name,
          amount, quantity_accepted, quantity_rejected, quantity_traded,
          unit_price, total, note
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      (snapshot.transactions || []).forEach((t) => {
        insertTxn.run(
          t.id,
          t.timestamp,
          t.type,
          t.teamId ?? null,
          t.teamName ?? null,
          t.shapeId ?? null,
          t.shapeName ?? null,
          t.amount ?? null,
          t.quantityAccepted ?? null,
          t.quantityRejected ?? null,
          t.quantityTraded ?? null,
          t.unitPrice ?? null,
          t.total ?? null,
          t.note || '',
        );
      });
    });
    run();
  }
}
