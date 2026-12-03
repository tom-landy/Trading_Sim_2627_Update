# Bexhill Trading Simulation (2026/27 Core Update)

A modernized, real-time classroom trading simulation platform built for Bexhill 6th Form College.

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, React Router, Lucide Icons
- **Backend:** Modular Express + Socket.IO (room-authenticated), TypeScript
- **Database:** Node.js built-in SQLite (`node:sqlite`, WAL mode) — zero native compilation and zero external database cost, with uploaded/drawn team flags stored inside SQLite and 1-click JSON Backup/Restore in Admin.
- **Testing:** Vitest + Supertest

## Views

- `/` — Projected Live Board (shape prices, country cards, live announcement banner, buzzer overlay, winner reveal & leaderboard)
- `/countries` — iPad-friendly Country Cards directory with search
- `/team/:teamId` — PIN-protected Team Portal (live balance, deposit/withdraw requests, real-time status)
- `/register` — Public Team Registration + touch-friendly Canvas Flag Maker (draw, shapes, text, undo, server-reset aware)
- `/seating-plan` — Balanced Student Check-In & Seating Plan (`?kiosk=1` full-screen iPad kiosk mode, configurable max group size)
- `/banker` — Banker Approval Queue (real-time pending requests, approve/reject with overdraft protection)
- `/admin` — Control Center (game settings, buzzer/resume, round 1–5 pricing, team CRUD + CSV/XLSX import, Excel audit export, JSON backup/restore, resets)

## Local Development

```bash
npm install
npm run dev
```

- Vite dev server: `http://localhost:5173` (proxies `/api`, `/health`, and `/socket.io` to Express on port `3000`)
- Express server: `http://localhost:3000`

## Production Build & Run

```bash
npm run build
ADMIN_PASSWORD="your-admin-password" BANKER_PASSWORD="your-banker-password" npm start
```

## Run Tests & Typecheck

```bash
npm run typecheck
npm test
```

## Deploy to Render (Free Tier)

This repository includes `render.yaml`:

1. Connect this repository in Render as a **Blueprint** or **Web Service**.
2. Build Command: `npm ci && npm run build`
3. Start Command: `npm start`
4. Set environment variables:
   - `ADMIN_PASSWORD`
   - `BANKER_PASSWORD`
   - `NODE_ENV=production`

> **Free Tier Persistence Tip:** Render's free web service filesystem resets on redeploy or idle sleep. Use **Backup Snapshot** / **Restore Snapshot** in `/admin` at any time to save or restore the complete game state (including drawn team flags) in one click.
