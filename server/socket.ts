import type { Server, Socket } from 'socket.io';
import type { GameService } from './services/gameService.js';
import { safeEqual } from './middleware/auth.js';

export interface RealtimeHub {
  broadcastAll: (affectedTeamId?: string) => void;
}

export function attachSocketHandlers(
  io: Server,
  options: {
    gameService: GameService;
    adminPassword: string;
    bankerPassword: string;
  },
): RealtimeHub {
  const { gameService, adminPassword, bankerPassword } = options;

  io.on('connection', (socket: Socket) => {
    // Public clients ONLY receive public state (no PINs, no hidden cash before winner reveal)
    socket.emit('state:update', gameService.getPublicState());

    socket.on('auth:admin', (payload: { key?: string } | undefined, ack?: (res: { ok: boolean }) => void) => {
      const key = String(payload?.key || '');
      if (key && safeEqual(key, adminPassword)) {
        socket.join('admin');
        socket.emit('admin:update', gameService.getAdminState());
        ack?.({ ok: true });
      } else {
        socket.leave('admin');
        ack?.({ ok: false });
      }
    });

    socket.on('auth:banker', (payload: { key?: string } | undefined, ack?: (res: { ok: boolean }) => void) => {
      const key = String(payload?.key || '');
      if (key && safeEqual(key, bankerPassword)) {
        socket.join('banker');
        socket.emit('banker:update', gameService.getBankerState());
        ack?.({ ok: true });
      } else {
        socket.leave('banker');
        ack?.({ ok: false });
      }
    });

    socket.on(
      'auth:team',
      (payload: { teamId?: string; pin?: string } | undefined, ack?: (res: { ok: boolean }) => void) => {
        const teamId = String(payload?.teamId || '').trim();
        const pin = String(payload?.pin || '').trim();
        const team = teamId ? gameService.getTeamById(teamId) : null;

        if (team && pin && safeEqual(pin, team.pin)) {
          socket.join(`team:${team.id}`);
          socket.emit('team:update', gameService.getTeamPortalState(team));
          ack?.({ ok: true });
        } else {
          ack?.({ ok: false });
        }
      },
    );
  });

  function broadcastAll(affectedTeamId?: string): void {
    io.emit('state:update', gameService.getPublicState());
    io.to('admin').emit('admin:update', gameService.getAdminState());
    io.to('banker').emit('banker:update', gameService.getBankerState());

    if (affectedTeamId) {
      const team = gameService.getTeamById(affectedTeamId);
      if (team) {
        io.to(`team:${team.id}`).emit('team:update', gameService.getTeamPortalState(team));
      } else {
        io.to(`team:${affectedTeamId}`).emit('team:deleted', { teamId: affectedTeamId });
      }
      return;
    }

    // Push targeted team updates to any connected authenticated team rooms
    for (const team of gameService.getTeams()) {
      const room = `team:${team.id}`;
      if (io.sockets.adapter.rooms.has(room)) {
        io.to(room).emit('team:update', gameService.getTeamPortalState(team));
      }
    }
  }

  return { broadcastAll };
}
