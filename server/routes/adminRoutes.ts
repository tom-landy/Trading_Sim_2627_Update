import { Router, type RequestHandler } from 'express';
import multer from 'multer';
import type { GameService } from '../services/gameService.js';
import type { RealtimeHub } from '../socket.js';
import { safeEqual } from '../middleware/auth.js';
import { buildResultsWorkbookBuffer, parseTeamImportBuffer } from '../services/spreadsheet.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

export function createAdminRoutes(
  gameService: GameService,
  hub: RealtimeHub,
  adminPassword: string,
  requireAdmin: RequestHandler,
): Router {
  const router = Router();

  router.post('/api/admin/login', (req, res) => {
    const password = String(req.body?.password || '');
    if (!password || !safeEqual(password, adminPassword)) {
      res.status(401).json({ error: 'Invalid password' });
      return;
    }
    res.json({ ok: true });
  });

  router.get('/api/admin/state', requireAdmin, (_req, res) => {
    res.json(gameService.getAdminState());
  });

  router.get('/api/admin/export/results.xlsx', requireAdmin, (_req, res) => {
    const buffer = buildResultsWorkbookBuffer({
      teams: gameService.rankTeams(gameService.getTeams()),
      transactions: gameService.getTransactions(),
      bankerRequests: gameService.getBankerRequests(),
      rounds: gameService.getRounds(),
    });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="trading-sim-results-${new Date().toISOString().slice(0, 10)}.xlsx"`,
    );
    res.send(buffer);
  });

  router.get('/api/admin/backup', requireAdmin, (_req, res) => {
    const snapshot = gameService.exportBackupSnapshot();
    res.setHeader('Content-Type', 'application/json');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="trading-sim-backup-${new Date().toISOString().slice(0, 10)}.json"`,
    );
    res.send(JSON.stringify(snapshot, null, 2));
  });

  router.post('/api/admin/restore', requireAdmin, (req, res, next) => {
    try {
      gameService.restoreBackupSnapshot(req.body);
      hub.broadcastAll();
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.put('/api/admin/meta', requireAdmin, (req, res, next) => {
    try {
      const meta = gameService.updateMeta(req.body || {});
      hub.broadcastAll();
      res.json({ ok: true, meta });
    } catch (err) {
      next(err);
    }
  });

  router.put('/api/admin/rounds/:roundNumber/prices', requireAdmin, (req, res, next) => {
    try {
      const round = gameService.updateRoundPrices(Number(req.params.roundNumber), req.body?.prices || {});
      hub.broadcastAll();
      res.json({ ok: true, round });
    } catch (err) {
      next(err);
    }
  });

  router.post('/api/admin/rounds/:roundNumber/activate', requireAdmin, (req, res, next) => {
    try {
      const currentRound = gameService.activateRound(Number(req.params.roundNumber));
      hub.broadcastAll();
      res.json({ ok: true, currentRound });
    } catch (err) {
      next(err);
    }
  });

  router.post('/api/admin/teams', requireAdmin, (req, res, next) => {
    try {
      const team = gameService.createTeamAdmin(req.body || {});
      hub.broadcastAll(team.id);
      res.status(201).json({ ok: true, team });
    } catch (err) {
      next(err);
    }
  });

  router.post('/api/admin/teams/import', requireAdmin, upload.single('file'), (req, res, next) => {
    try {
      if (!req.file || !req.file.buffer) {
        res.status(400).json({ error: 'Upload a CSV or XLSX file' });
        return;
      }
      let rows;
      try {
        rows = parseTeamImportBuffer(req.file.originalname || '', req.file.buffer);
      } catch (parseError) {
        res.status(400).json({ error: `Unable to read file: ${(parseError as Error).message}` });
        return;
      }
      const result = gameService.importTeams(rows);
      hub.broadcastAll();
      res.status(201).json({ ok: true, ...result });
    } catch (err) {
      next(err);
    }
  });

  router.put('/api/admin/teams/:teamId', requireAdmin, (req, res, next) => {
    try {
      const team = gameService.updateTeamAdmin(String(req.params.teamId), req.body || {});
      hub.broadcastAll(team.id);
      res.json({ ok: true, team });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/api/admin/teams/:teamId/flag', requireAdmin, (req, res, next) => {
    try {
      const team = gameService.removeTeamFlag(String(req.params.teamId));
      hub.broadcastAll(team.id);
      res.json({ ok: true, team });
    } catch (err) {
      next(err);
    }
  });

  router.post('/api/admin/teams/:teamId/adjust-cash', requireAdmin, (req, res, next) => {
    try {
      const team = gameService.adjustTeamCash(
        String(req.params.teamId),
        req.body?.amount,
        req.body?.reason,
      );
      hub.broadcastAll(team.id);
      res.json({ ok: true, team });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/api/admin/teams/:teamId', requireAdmin, (req, res, next) => {
    try {
      const removed = gameService.deleteTeam(String(req.params.teamId));
      hub.broadcastAll(removed.id);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.post('/api/admin/shapes', requireAdmin, (req, res, next) => {
    try {
      const shape = gameService.createShape(req.body || {});
      hub.broadcastAll();
      res.status(201).json({ ok: true, shape });
    } catch (err) {
      next(err);
    }
  });

  router.put('/api/admin/shapes/:shapeId', requireAdmin, (req, res, next) => {
    try {
      const shape = gameService.updateShape(String(req.params.shapeId), req.body || {});
      hub.broadcastAll();
      res.json({ ok: true, shape });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/api/admin/shapes/:shapeId', requireAdmin, (req, res, next) => {
    try {
      gameService.deleteShape(String(req.params.shapeId));
      hub.broadcastAll();
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.post('/api/admin/transactions', requireAdmin, (req, res, next) => {
    try {
      const result = gameService.recordShapeSale(req.body || {});
      hub.broadcastAll(result.team.id);
      res.status(201).json({ ok: true, ...result });
    } catch (err) {
      next(err);
    }
  });

  router.post('/api/admin/buzzer', requireAdmin, (req, res, next) => {
    try {
      const meta = gameService.triggerBuzzer(req.body?.message);
      hub.broadcastAll();
      res.json({ ok: true, meta });
    } catch (err) {
      next(err);
    }
  });

  router.post('/api/admin/resume', requireAdmin, (req, res, next) => {
    try {
      const meta = gameService.resumeTrading(req.body?.message);
      hub.broadcastAll();
      res.json({ ok: true, meta });
    } catch (err) {
      next(err);
    }
  });

  router.post('/api/admin/reveal-winner', requireAdmin, (_req, res, next) => {
    try {
      const winner = gameService.revealWinner();
      hub.broadcastAll();
      res.json({ ok: true, winner });
    } catch (err) {
      next(err);
    }
  });

  router.post('/api/admin/hide-winner', requireAdmin, (_req, res, next) => {
    try {
      gameService.hideWinner();
      hub.broadcastAll();
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.post('/api/admin/reset', requireAdmin, (req, res, next) => {
    try {
      gameService.resetGame({
        keepTeams: Boolean(req.body?.keepTeams),
        keepShapes: Boolean(req.body?.keepShapes),
      });
      hub.broadcastAll();
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
