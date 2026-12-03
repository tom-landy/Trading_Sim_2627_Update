export type ShapeKind =
  | 'square'
  | 'circle'
  | 'equilateral_triangle'
  | 'isosceles_triangle'
  | 'semi_circle';

export const ROUND_SHAPE_ORDER: readonly ShapeKind[] = [
  'square',
  'circle',
  'equilateral_triangle',
  'isosceles_triangle',
  'semi_circle',
] as const;

export const ALLOWED_SHAPE_KINDS = new Set<ShapeKind>(ROUND_SHAPE_ORDER);

export type RoundPrices = Record<ShapeKind, number>;

export interface Shape {
  id: string;
  name: string;
  kind: ShapeKind;
  price: number;
  color: string;
}

export interface RoundConfig {
  round: number;
  label: string;
  prices: RoundPrices;
}

export interface GameMeta {
  title: string;
  subtitle: string;
  roundLabel: string;
  announcement: string;
  currentRound: number;
  paused: boolean;
  buzzerCount: number;
  revealWinner: boolean;
  winnerTeamId: string;
  winnerName: string;
  registrationResetAt: string;
  updatedAt: string;
}

export interface TeamRecord {
  id: string;
  name: string;
  flagUrl: string;
  pin: string;
  cash: number;
  accepted: number;
  rejected: number;
  traded: number;
}

export interface TeamAdmin extends TeamRecord {
  rank: number;
}

/**
 * Public team representation.
 * Cash, rank, and trade counts are intentionally omitted while `revealWinner` is false.
 */
export interface TeamPublic {
  id: string;
  name: string;
  flagUrl: string;
  rank?: number;
  cash?: number;
  accepted?: number;
  rejected?: number;
  traded?: number;
}

export type BankerAction = 'deposit' | 'withdraw';
export type BankerRequestStatus = 'pending' | 'approved' | 'rejected';

export interface BankerRequest {
  id: string;
  teamId: string;
  teamName: string;
  action: BankerAction;
  amount: number;
  note: string;
  status: BankerRequestStatus;
  requestedAt: string;
  decidedAt: string;
  decidedBy: string;
}

export interface TransactionRecord {
  id: string;
  timestamp: string;
  type: string;
  teamId?: string;
  teamName?: string;
  shapeId?: string;
  shapeName?: string;
  amount?: number;
  quantityAccepted?: number;
  quantityRejected?: number;
  quantityTraded?: number;
  unitPrice?: number;
  total?: number;
  note: string;
}

export interface WinnerSummary {
  id: string;
  name: string;
  cash: number;
  traded: number;
}

export interface PublicState {
  meta: GameMeta;
  shapes: Shape[];
  rounds: RoundConfig[];
  teams: TeamPublic[];
  winner: WinnerSummary | null;
}

export interface AdminState {
  meta: GameMeta;
  shapes: Shape[];
  rounds: RoundConfig[];
  teams: TeamAdmin[];
  winner: WinnerSummary | null;
  transactions: TransactionRecord[];
  pendingBankerCount: number;
}

export interface BankerState {
  ok: true;
  pending: BankerRequest[];
  recent: BankerRequest[];
}

export interface TeamPortalState {
  id: string;
  name: string;
  flagUrl: string;
  bankBalance: number;
  assets: {
    shapesTraded: number;
    accepted: number;
    rejected: number;
  };
  requests: BankerRequest[];
  meta: {
    currentRound: number;
    roundLabel: string;
    paused: boolean;
    announcement: string;
  };
}

export interface RegisteredTeamReceipt {
  id: string;
  name: string;
  flagUrl: string;
  pin: string;
}

export interface UploadBackupEntry {
  id: string;
  mimeType: string;
  dataBase64: string;
  createdAt: string;
}

export interface BackupSnapshot {
  version: 2;
  exportedAt: string;
  meta: GameMeta;
  shapes: Shape[];
  rounds: RoundConfig[];
  teams: TeamRecord[];
  uploads: UploadBackupEntry[];
  bankerRequests: BankerRequest[];
  transactions: TransactionRecord[];
}
