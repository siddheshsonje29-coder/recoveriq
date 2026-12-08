# RecoverIQ Deployment Guide (Vercel + Render + Supabase + Upstash)

This guide covers deploying the existing RecoverIQ monorepo cleanly without modifying application functionality or exposing secrets.

---

## Architecture Overview

| Component | Platform | Directory | Purpose |
| --- | --- | --- | --- |
| **React Frontend & PWA** | Vercel | `frontend/` | Vite React SPA + Offline Agent PWA |
| **Express API & Socket.IO** | Render (Web Service) | `backend/` | REST API, JWT Auth, RBAC, Policy Engine, WebSockets |
| **AI Intelligence Service** | Render (Web Service) | `ai-service/` | Python FastAPI risk scoring, sentiment NLP, voice sim |
| **BullMQ Background Worker** | Render (Background Worker) | `backend/` | Async reminder dispatch, PTP sweeps, risk jobs |
| **Managed PostgreSQL** | Supabase | `backend/prisma/` | 32-table relational database |
| **Redis Queue Store** | Upstash | — | TLS-enabled Redis (`rediss://`) for BullMQ |

---

## Step 1: Supabase PostgreSQL Setup

1. Create a new project in **Supabase**.
2. Go to **Project Settings → Database → Connection String**:
   - Copy the **Transaction Pooler** URI (port `6543`) and append `?pgbouncer=true&connection_limit=1&sslmode=require` → this is your `DATABASE_URL`.
   - Copy the **Direct Connection** URI (port `5432`) with `?sslmode=require` → this is your `DIRECT_URL`.
3. Never run `prisma migrate reset` or `prisma db push --force-reset` against production.
4. Migrations run safely via:
   ```bash
   npx prisma migrate deploy
   ```
5. *(Optional first-time demo seed)* Run once from a trusted local shell with `DATABASE_URL` and `DIRECT_URL` pointed at Supabase if you want the 132 synthetic demo borrowers:
   ```bash
   cd backend
   npx prisma migrate deploy
   npx tsx prisma/seed.ts
   ```

---

## Step 2: Upstash Redis Setup

1. Create a Redis database in **Upstash** (select a region close to your Render services).
2. Copy the **TLS Redis URL** (`rediss://default:<password>@<endpoint>.upstash.io:6379`).
3. RecoverIQ's `backend/src/config/queue.ts` automatically detects `rediss://`, enables TLS (`rejectUnauthorized: false`), disables `enableReadyCheck`, and sets `maxRetriesPerRequest: null` as required by BullMQ + Upstash.

---

## Step 3: Render Services Setup (`render.yaml` Blueprint)

You can deploy all three backend services at once using **Render Blueprints** (`render.yaml` at the repository root), or create each service manually:

### A. `recoveriq-ai` (Python Web Service)
- **Root Directory:** `ai-service`
- **Build Command:** `pip install -r requirements.txt`
- **Start Command:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
- **Health Check Path:** `/api/ai/health`

### B. `recoveriq-backend` (Node.js Web Service)
- **Root Directory:** `backend`
- **Build Command:** `npm ci && npx prisma generate && npm run build`
- **Pre-Deploy Command:** `npx prisma migrate deploy`
- **Start Command:** `npm start`
- **Health Check Path:** `/api/health`
- **Required Env Vars:**
  - `NODE_ENV=production`
  - `WORKER_MODE=separate`
  - `DATABASE_URL`, `DIRECT_URL` (from Supabase)
  - `REDIS_URL` (from Upstash)
  - `JWT_SECRET`, `JWT_REFRESH_SECRET`
  - `AI_SERVICE_URL` (URL of `recoveriq-ai` on Render)
  - `FRONTEND_URL` & `ALLOWED_ORIGINS` (your Vercel domain, e.g. `https://<your-app>.vercel.app`)
  - `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`

### C. `recoveriq-worker` (Render Background Worker)
- **Root Directory:** `backend`
- **Build Command:** `npm ci && npx prisma generate && npm run build`
- **Start Command:** `npm run start:worker`
- **Required Env Vars:** `NODE_ENV=production`, `DATABASE_URL`, `DIRECT_URL`, `REDIS_URL`, `AI_SERVICE_URL`, `RAZORPAY_*`.

---

## Step 4: Vercel Frontend Deployment

1. Import the repository in **Vercel**.
2. Set **Root Directory** to `frontend`.
3. Framework preset is **Vite** (`frontend/vercel.json` is already configured with SPA rewrites).
4. Set **Environment Variables** in Vercel (public client vars only):
   - `VITE_API_URL` = your Render backend URL (e.g., `https://<your-backend>.onrender.com`)
   - `VITE_SOCKET_URL` = your Render backend URL (e.g., `https://<your-backend>.onrender.com`)
   - `VITE_APP_NAME` = `RecoverIQ`
5. Deploy Vercel, then copy the live `https://...vercel.app` URL into `FRONTEND_URL` and `ALLOWED_ORIGINS` on Render (`recoveriq-backend` and `recoveriq-ai`) and redeploy/save env vars.

---

## Step 5: Razorpay Test Mode & Webhook

1. In Razorpay Dashboard (Test Mode), generate **Test Key ID** and **Test Key Secret** and add them to Render `recoveriq-backend` (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`).
2. Configure a webhook pointing to `<your-render-backend-url>/api/payments/webhook` with secret matching `RAZORPAY_WEBHOOK_SECRET`.

---

## Step 6: Post-Deployment Verification Checklist

1. `GET <ai-service-url>/api/ai/health` → `{"status":"ok","service":"recoveriq-ai"}`
2. `GET <backend-url>/api/health` → `{"status":"ok","database":"connected"}`
3. `GET <backend-url>/api/health/deep` → `{"status":"ok","database":"connected","aiService":"connected"}`
4. Open Vercel URL, verify login works, Socket.IO connects (no CORS errors in DevTools), CSV import + AI risk scoring work, and test payment signature verification updates balances cleanly.
