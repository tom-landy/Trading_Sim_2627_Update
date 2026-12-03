import * as XLSX from 'xlsx';
import type {
  BankerRequest,
  RoundConfig,
  TeamAdmin,
  TransactionRecord,
} from '../../shared/types.js';

export interface ImportedTeamRow {
  name: string;
  flagUrl: string;
  pin: string;
}

function parseCsvLine(line = ''): string[] {
  const values: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      values.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  values.push(current.trim());
  return values.map((value) => value.replace(/^"|"$/g, '').trim());
}

function rowsFromCsvBuffer(buffer: Buffer): Record<string, string>[] {
  const text = buffer.toString('utf8').replace(/\r/g, '');
  const lines = text.split('\n').filter((line) => line.trim() !== '');
  if (!lines.length) return [];

  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
  return lines.slice(1).map((line) => {
    const cols = parseCsvLine(line);
    return headers.reduce<Record<string, string>>((row, header, idx) => {
      row[header] = cols[idx] || '';
      return row;
    }, {});
  });
}

function rowsFromSpreadsheetBuffer(buffer: Buffer): Record<string, unknown>[] {
  const workbook = XLSX.read(buffer, { type: 'buffer' });
  if (!workbook.SheetNames.length) return [];
  const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
  return XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: '' });
}

function candidateTeamName(row: Record<string, unknown>): string {
  return String(
    row.name ||
      row.team ||
      row.team_name ||
      row.country ||
      row.country_name ||
      row.Name ||
      row.Team ||
      row.Country ||
      '',
  ).trim();
}

function candidateFlagUrl(row: Record<string, unknown>): string {
  return String(
    row.flagUrl ||
      row.flagurl ||
      row.flag_url ||
      row.flag ||
      row.image ||
      row.logo ||
      row.FlagURL ||
      row.Flag ||
      row.Image ||
      '',
  ).trim();
}

export function parseTeamImportBuffer(fileName: string, buffer: Buffer): ImportedTeamRow[] {
  const lower = fileName.toLowerCase();
  const isCsv = lower.endsWith('.csv');
  const isXlsx = lower.endsWith('.xlsx') || lower.endsWith('.xls');

  if (!isCsv && !isXlsx) {
    throw new Error('File must be .csv, .xls, or .xlsx');
  }

  const rawRows = isCsv ? rowsFromCsvBuffer(buffer) : rowsFromSpreadsheetBuffer(buffer);
  return rawRows.map((rawRow) => {
    const normalized = Object.fromEntries(
      Object.entries(rawRow).map(([k, v]) => [String(k).trim(), v]),
    );
    return {
      name: candidateTeamName(normalized),
      flagUrl: candidateFlagUrl(normalized),
      pin: String(normalized.pin || normalized.PIN || '').trim(),
    };
  });
}

export function buildResultsWorkbookBuffer(params: {
  teams: TeamAdmin[];
  transactions: TransactionRecord[];
  bankerRequests: BankerRequest[];
  rounds: RoundConfig[];
}): Buffer {
  const teamsSheet = params.teams.map((team) => ({
    Rank: team.rank,
    Team: team.name,
    Cash: team.cash,
    ShapesTraded: team.traded || 0,
    Accepted: team.accepted || 0,
    Rejected: team.rejected || 0,
  }));

  const txSheet = params.transactions.map((txn) => ({
    Timestamp: txn.timestamp || '',
    Type: txn.type || '',
    Team: txn.teamName || '',
    TeamId: txn.teamId || '',
    Shape: txn.shapeName || '',
    Amount: txn.amount ?? '',
    QuantityAccepted: txn.quantityAccepted ?? '',
    QuantityRejected: txn.quantityRejected ?? '',
    QuantityTraded: txn.quantityTraded ?? '',
    UnitPrice: txn.unitPrice ?? '',
    Total: txn.total ?? '',
    Note: txn.note || '',
  }));

  const bankerSheet = params.bankerRequests.map((request) => ({
    RequestId: request.id || '',
    Team: request.teamName || '',
    TeamId: request.teamId || '',
    Action: request.action || '',
    Amount: request.amount ?? '',
    Status: request.status || '',
    RequestedAt: request.requestedAt || '',
    DecidedAt: request.decidedAt || '',
    DecidedBy: request.decidedBy || '',
    Note: request.note || '',
  }));

  const roundsSheet = params.rounds.map((round) => ({
    Round: round.round,
    Label: round.label,
    Rectangle: round.prices.square,
    Circle: round.prices.circle,
    Triangle: round.prices.equilateral_triangle,
    IsoscelesTriangle: round.prices.isosceles_triangle,
    Semicircle: round.prices.semi_circle,
  }));

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(teamsSheet), 'Teams');
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(txSheet), 'Transactions');
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(bankerSheet), 'Banker Requests');
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(roundsSheet), 'Rounds');

  return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}
