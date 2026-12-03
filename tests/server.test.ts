import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { io as createClientSocket, type Socket as ClientSocket } from 'socket.io-client';
import { createApp, type AppInstance } from '../server/app.js';

const ADMIN_KEY = 'TestAdmin123!';
const BANKER_KEY = 'TestBanker123!';

describe('Bexhill Trading Simulation API & Realtime Security', () => {
  let instance: AppInstance;
  let baseUrl: string;

  beforeEach(async () => {
    instance = createApp({
      dbPath: ':memory:',
      port: 0,
      adminPassword: ADMIN_KEY,
      bankerPassword: BANKER_KEY,
      nodeEnv: 'test',
    });

    await new Promise<void>((resolve) => {
      instance.httpServer.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = instance.httpServer.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterEach(async () => {
    await instance.close();
  });

  it('returns health and hides cash/PINs in public state before winner reveal', async () => {
    const health = await request(instance.app).get('/health').expect(200);
    expect(health.body.ok).toBe(true);

    // Create a team with cash via admin
    const created = await request(instance.app)
      .post('/api/admin/teams')
      .set('x-admin-key', ADMIN_KEY)
      .send({ name: 'Atlantis', pin: '4321' })
      .expect(201);

    await request(instance.app)
      .post(`/api/admin/teams/${created.body.team.id}/adjust-cash`)
      .set('x-admin-key', ADMIN_KEY)
      .send({ amount: 750, reason: 'Seed' })
      .expect(200);

    // Public state must NOT include pin or cash while revealWinner is false
    const pubBefore = await request(instance.app).get('/api/state').expect(200);
    expect(pubBefore.body.teams).toHaveLength(1);
    expect(pubBefore.body.teams[0].name).toBe('Atlantis');
    expect(pubBefore.body.teams[0].pin).toBeUndefined();
    expect(pubBefore.body.teams[0].cash).toBeUndefined();
    expect(pubBefore.body.winner).toBeNull();

    // After winner reveal, cash & rank are exposed (still NEVER pin)
    await request(instance.app)
      .post('/api/admin/reveal-winner')
      .set('x-admin-key', ADMIN_KEY)
      .expect(200);

    const pubAfter = await request(instance.app).get('/api/state').expect(200);
    expect(pubAfter.body.teams[0].cash).toBe(750);
    expect(pubAfter.body.teams[0].rank).toBe(1);
    expect(pubAfter.body.teams[0].pin).toBeUndefined();
    expect(pubAfter.body.winner.name).toBe('Atlantis');
  });

  it('does NOT leak admin:update or PINs to unauthenticated Socket.IO clients', async () => {
    await request(instance.app)
      .post('/api/admin/teams')
      .set('x-admin-key', ADMIN_KEY)
      .send({ name: 'Secretia', pin: '9988' })
      .expect(201);

    const publicSocket: ClientSocket = createClientSocket(baseUrl, { transports: ['websocket'] });
    const adminSocket: ClientSocket = createClientSocket(baseUrl, { transports: ['websocket'] });

    let publicSawAdminEvent = false;
    let adminReceivedPins = false;

    publicSocket.on('admin:update', () => {
      publicSawAdminEvent = true;
    });

    await new Promise<void>((resolve) => {
      publicSocket.once('state:update', () => resolve());
    });

    await new Promise<void>((resolve) => {
      adminSocket.once('admin:update', (payload) => {
        if (payload?.teams?.[0]?.pin === '9988') {
          adminReceivedPins = true;
        }
        resolve();
      });
      adminSocket.emit('auth:admin', { key: ADMIN_KEY });
    });

    // Trigger a broadcast and wait briefly
    await request(instance.app)
      .post('/api/admin/rounds/2/activate')
      .set('x-admin-key', ADMIN_KEY)
      .expect(200);

    await new Promise((r) => setTimeout(r, 150));

    publicSocket.disconnect();
    adminSocket.disconnect();

    expect(publicSawAdminEvent).toBe(false);
    expect(adminReceivedPins).toBe(true);
  });

  it('supports public registration with flag upload, team login, banker approvals, and upload cleanup', async () => {
    const fakePng = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');

    const reg = await request(instance.app)
      .post('/api/public/teams')
      .field('name', 'Solaria')
      .attach('image', fakePng, { filename: 'flag.png', contentType: 'image/png' })
      .expect(201);

    const { id: teamId, pin, flagUrl } = reg.body.team;
    expect(pin).toMatch(/^\d{4}$/);
    expect(flagUrl).toMatch(/^\/api\/uploads\/flag_/);

    // Uploaded flag is served cleanly from SQLite
    const imgRes = await request(instance.app).get(flagUrl).expect(200);
    expect(imgRes.headers['content-type']).toBe('image/png');

    // Team login & deposit request
    await request(instance.app).post('/api/team/login').send({ teamId, pin }).expect(200);

    const depositReq = await request(instance.app)
      .post(`/api/team/${teamId}/transaction`)
      .set('x-team-id', teamId)
      .set('x-team-pin', pin)
      .send({ action: 'deposit', amount: 500, note: 'Circle sale' })
      .expect(200);

    const reqId = depositReq.body.request.id;

    // Banker approves deposit
    await request(instance.app)
      .post(`/api/banker/requests/${reqId}/approve`)
      .set('x-banker-key', BANKER_KEY)
      .expect(200);

    // Team requests overdraft withdrawal
    const badWithdraw = await request(instance.app)
      .post(`/api/team/${teamId}/transaction`)
      .set('x-team-id', teamId)
      .set('x-team-pin', pin)
      .send({ action: 'withdraw', amount: 900 })
      .expect(200);

    await request(instance.app)
      .post(`/api/banker/requests/${badWithdraw.body.request.id}/approve`)
      .set('x-banker-key', BANKER_KEY)
      .expect(400);

    // Banker rejects it instead
    await request(instance.app)
      .post(`/api/banker/requests/${badWithdraw.body.request.id}/reject`)
      .set('x-banker-key', BANKER_KEY)
      .expect(200);

    const teamState = await request(instance.app)
      .get(`/api/team/${teamId}/state`)
      .set('x-team-id', teamId)
      .set('x-team-pin', pin)
      .expect(200);
    expect(teamState.body.team.bankBalance).toBe(500);

    // Full reset cleans up uploaded flag blobs from SQLite
    await request(instance.app)
      .post('/api/admin/reset')
      .set('x-admin-key', ADMIN_KEY)
      .send({ keepTeams: false, keepShapes: false })
      .expect(200);

    await request(instance.app).get(flagUrl).expect(404);
  });

  it('supports CSV bulk import, Excel results export, and full JSON backup/restore', async () => {
    const csv = Buffer.from('name,pin\nAlpha,1111\nBeta,2222\nAlpha,3333\n', 'utf8');
    const imported = await request(instance.app)
      .post('/api/admin/teams/import')
      .set('x-admin-key', ADMIN_KEY)
      .attach('file', csv, { filename: 'teams.csv', contentType: 'text/csv' })
      .expect(201);

    expect(imported.body.imported).toBe(2);
    expect(imported.body.skipped).toBe(1);

    // Export Excel results workbook
    const xlsxRes = await request(instance.app)
      .get('/api/admin/export/results.xlsx')
      .set('x-admin-key', ADMIN_KEY)
      .expect(200);
    expect(xlsxRes.headers['content-type']).toContain('spreadsheetml.sheet');

    // Download JSON backup snapshot
    const backupRes = await request(instance.app)
      .get('/api/admin/backup')
      .set('x-admin-key', ADMIN_KEY)
      .expect(200);
    const snapshot = backupRes.body;
    expect(snapshot.version).toBe(2);
    expect(snapshot.teams).toHaveLength(2);

    // Wipe everything, then restore snapshot
    await request(instance.app)
      .post('/api/admin/reset')
      .set('x-admin-key', ADMIN_KEY)
      .send({ keepTeams: false, keepShapes: false })
      .expect(200);

    const emptyState = await request(instance.app).get('/api/state').expect(200);
    expect(emptyState.body.teams).toHaveLength(0);

    await request(instance.app)
      .post('/api/admin/restore')
      .set('x-admin-key', ADMIN_KEY)
      .send(snapshot)
      .expect(200);

    const restoredState = await request(instance.app).get('/api/state').expect(200);
    expect(restoredState.body.teams).toHaveLength(2);
  });
});
