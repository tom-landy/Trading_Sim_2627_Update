import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { TeamRecord } from '../../shared/types.js';
import type { GameService } from '../services/gameService.js';

export function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export interface TeamRequest extends Request {
  team?: TeamRecord;
}

export function createAuthMiddleware(options: {
  adminPassword: string;
  bankerPassword: string;
  gameService: GameService;
}) {
  const { adminPassword, bankerPassword, gameService } = options;

  function requireAdmin(req: Request, res: Response, next: NextFunction): void {
    const provided = req.header('x-admin-key') || '';
    if (!provided || !safeEqual(provided, adminPassword)) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    next();
  }

  function requireBanker(req: Request, res: Response, next: NextFunction): void {
    const provided = req.header('x-banker-key') || '';
    if (!provided || !safeEqual(provided, bankerPassword)) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    next();
  }

  function requireTeamPin(req: TeamRequest, res: Response, next: NextFunction): void {
    const teamId = String(req.params.teamId || req.body?.teamId || req.header('x-team-id') || '').trim();
    const pin = String(req.header('x-team-pin') || req.body?.pin || '').trim();

    if (!teamId) {
      res.status(400).json({ error: 'teamId is required' });
      return;
    }

    const team = gameService.getTeamById(teamId);
    if (!team) {
      res.status(404).json({ error: 'Team not found' });
      return;
    }

    if (!pin || !safeEqual(pin, team.pin)) {
      res.status(401).json({ error: 'Invalid PIN' });
      return;
    }

    req.team = team;
    next();
  }

  return { requireAdmin, requireBanker, requireTeamPin };
}
