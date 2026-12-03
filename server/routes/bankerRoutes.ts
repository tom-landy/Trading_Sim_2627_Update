import { Router, type RequestHandler } from 'express';
import type { GameService } from '../services/gameService.js';
import type { RealtimeHub } from '../socket.js';
import { safeEqual } from '../middleware/auth.js';

export function createBankerRoutes(
  gameService: GameService,
  hub: RealtimeHub,
  bankerPassword: string,
  requireBanker: RequestHandler,
): Router {
  const router = Router();

  router.post('/api/banker/login', (req, res) => {
    const password = String(req.body?.password || '');
    if (!password || !safeEqual(password, bankerPassword)) {
      res.status(401).json({ error: 'Invalid password' });
      return;
    }
    res.json({ ok: true });
  });

  router.get('/api/banker/state', requireBanker, (_req, res) => {
    res.json(gameService.getBankerState());
  });

  router.post('/api/banker/requests/:requestId/approve', requireBanker, (req, res, next) => {
    try {
      const request = gameService.approveBankerRequest(String(req.params.requestId));
      hub.broadcastAll(request.teamId);
      res.json({ ok: true, request });
    } catch (err) {
      next(err);
    }
  });

  router.post('/api/banker/requests/:requestId/reject', requireBanker, (req, res, next) => {
    try {
      const request = gameService.rejectBankerRequest(String(req.params.requestId));
      hub.broadcastAll(request.teamId);
      res.json({ ok: true, request });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
