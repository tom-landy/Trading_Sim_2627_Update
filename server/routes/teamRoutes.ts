import { Router } from 'express';
import type { GameService } from '../services/gameService.js';
import type { RealtimeHub } from '../socket.js';
import { safeEqual, type TeamRequest } from '../middleware/auth.js';

export function createTeamRoutes(
  gameService: GameService,
  hub: RealtimeHub,
  requireTeamPin: (req: TeamRequest, res: import('express').Response, next: import('express').NextFunction) => void,
): Router {
  const router = Router();

  router.post('/api/team/login', (req, res, next) => {
    try {
      const teamId = String(req.body?.teamId || '').trim();
      const pin = String(req.body?.pin || '').trim();
      const team = gameService.getTeamById(teamId);
      if (!team) {
        res.status(404).json({ error: 'Team not found' });
        return;
      }
      if (!pin || !safeEqual(pin, team.pin)) {
        res.status(401).json({ error: 'Invalid PIN' });
        return;
      }

      const portalState = gameService.recordTeamLogin(team);
      hub.broadcastAll(team.id);
      res.json({ ok: true, team: portalState });
    } catch (err) {
      next(err);
    }
  });

  router.get('/api/team/:teamId/state', requireTeamPin, (req: TeamRequest, res) => {
    res.json({ ok: true, team: gameService.getTeamPortalState(req.team!) });
  });

  router.post('/api/team/:teamId/transaction', requireTeamPin, (req: TeamRequest, res, next) => {
    try {
      const result = gameService.createTeamTransactionRequest(req.team!, {
        action: req.body?.action,
        amount: req.body?.amount,
        note: req.body?.note,
      });
      hub.broadcastAll(req.team!.id);
      res.json({ ok: true, request: result.request, team: result.team });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/api/team/:teamId/self-delete', requireTeamPin, (req: TeamRequest, res, next) => {
    try {
      const removed = gameService.deleteTeam(req.team!.id);
      hub.broadcastAll(removed.id);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
