import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { Server as SocketIOServer } from 'socket.io';
import type { DatabaseSync } from 'node:sqlite';
import { loadConfig, type AppConfig } from './config.js';
import { openDatabase } from './db/database.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { GameService, HttpError } from './services/gameService.js';
import { attachSocketHandlers } from './socket.js';
import { createPublicRoutes } from './routes/publicRoutes.js';
import { createTeamRoutes } from './routes/teamRoutes.js';
import { createBankerRoutes } from './routes/bankerRoutes.js';
import { createAdminRoutes } from './routes/adminRoutes.js';

export interface AppInstance {
  app: express.Express;
  httpServer: http.Server;
  io: SocketIOServer;
  db: DatabaseSync;
  gameService: GameService;
  config: AppConfig;
  close: () => Promise<void>;
}

export function createApp(overrides: Partial<AppConfig> = {}): AppInstance {
  const config = loadConfig(overrides);
  const db = openDatabase(config.dbPath);
  const gameService = new GameService(db);

  const app = express();
  const httpServer = http.createServer(app);
  const io = new SocketIOServer(httpServer, {
    cors: config.nodeEnv === 'development' ? { origin: true } : undefined,
  });

  app.use(express.json({ limit: '15mb' }));

  const hub = attachSocketHandlers(io, {
    gameService,
    adminPassword: config.adminPassword,
    bankerPassword: config.bankerPassword,
  });

  const { requireAdmin, requireBanker, requireTeamPin } = createAuthMiddleware({
    adminPassword: config.adminPassword,
    bankerPassword: config.bankerPassword,
    gameService,
  });

  // Mount API routes
  app.use(createPublicRoutes(gameService, hub));
  app.use(createTeamRoutes(gameService, hub, requireTeamPin));
  app.use(createBankerRoutes(gameService, hub, config.bankerPassword, requireBanker));
  app.use(createAdminRoutes(gameService, hub, config.adminPassword, requireAdmin));

  // Serve shape images and built React SPA in production
  if (fs.existsSync(config.publicImagesDir)) {
    app.use('/images', express.static(config.publicImagesDir));
  }

  if (fs.existsSync(config.clientDistDir)) {
    app.use(express.static(config.clientDistDir));

    // SPA fallback for client routes (never swallow /api or /socket.io)
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/socket.io')) {
        next();
        return;
      }
      res.sendFile(path.join(config.clientDistDir, 'index.html'));
    });
  }

  // Central error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    if (err && typeof err === 'object' && 'code' in err && (err as { code?: string }).code === 'LIMIT_FILE_SIZE') {
      res.status(400).json({ error: 'Uploaded file is too large (max 5 MB)' });
      return;
    }
    console.error('Unhandled error:', err);
    res.status(500).json({ error: 'Internal server error' });
  });

  async function close(): Promise<void> {
    await new Promise<void>((resolve) => {
      io.close(() => {
        if (httpServer.listening) {
          httpServer.close(() => resolve());
        } else {
          resolve();
        }
      });
    });
    db.close();
  }

  return { app, httpServer, io, db, gameService, config, close };
}
