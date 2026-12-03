import { Router } from 'express';
import multer from 'multer';
import type { GameService } from '../services/gameService.js';
import type { RealtimeHub } from '../socket.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

export function createPublicRoutes(gameService: GameService, hub: RealtimeHub): Router {
  const router = Router();

  router.get('/health', (_req, res) => {
    res.json({ ok: true, updatedAt: gameService.getMeta().updatedAt });
  });

  router.get('/api/state', (_req, res) => {
    res.json(gameService.getPublicState());
  });

  router.get('/api/uploads/:id', (req, res) => {
    const id = String(req.params.id || '').trim();
    const record = gameService.getUpload(id);
    if (!record) {
      res.status(404).json({ error: 'Image not found' });
      return;
    }
    res.setHeader('Content-Type', record.mimeType);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.send(record.data);
  });

  router.post('/api/public/teams', upload.single('image'), (req, res, next) => {
    try {
      const receipt = gameService.registerPublicTeam(req.body?.name, req.file);
      hub.broadcastAll(receipt.id);
      res.status(201).json({ ok: true, team: receipt });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
