# RecoverIQ — AI-Powered Intelligent Debt Recovery & Management Platform

**Tagline:** *One Case. One Trail. Full Visibility.*  
**Vision:** *Smarter Recovery. Fairer Actions. Verified Outcomes.*

RecoverIQ is an enterprise-grade, light-theme FinTech debt recovery platform connecting **React + TypeScript + Tailwind CSS (PWA)**, **Node.js + Express + Prisma + PostgreSQL + Socket.IO + BullMQ/Redis**, and a **Python FastAPI AI Intelligence Service**.

---

## Demo Credentials (Local Demonstration Only)

All seeded accounts share the demo password: **`RecoverIQ@2026`**

| Role | Name | Email | Default Workspace |
| --- | --- | --- | --- |
| **Executive / Admin** | Aarav Kulkarni | `exec@recoveriq.demo` | `/executive` |
| **Level-1 Manager** | Meenakshi Iyer | `l1manager@recoveriq.demo` | `/manager` |
| **Level-2 Manager** | Raghavendra Rao | `l2manager@recoveriq.demo` | `/manager` |
| **Field Agent (PWA)** | Vikram Desai | `agent@recoveriq.demo` | `/agent` |

*(Additional seeded field agents: `ananya.agent@recoveriq.demo`, `rohan.agent@recoveriq.demo`, `karthik.agent@recoveriq.demo`, `neha.agent@recoveriq.demo`)*

---

## Architecture & Tech Stack

- **Frontend (`frontend/`)**: React 19, Vite, TypeScript, Tailwind CSS v4, Lucide React, React Router, TanStack Query, React Hook Form + Zod, Recharts, Zustand, Socket.IO Client, IndexedDB + Service Worker PWA.
- **Backend (`backend/`)**: Node.js, Express 5, TypeScript, Prisma ORM, PostgreSQL, JWT + Refresh Tokens, bcrypt, Zod validation, Helmet, Rate Limiting, Socket.IO, BullMQ/Redis (with safe local fallback).
- **AI Service (`ai-service/`)**: Python 3.11, FastAPI, Pydantic, NumPy, Pandas, Scikit-learn (transparent configurable baseline risk scoring, multilingual EN/HI/MR sentiment analysis, simulated AI voice interaction & PTP extraction).

---

## Quick Start (Local Development)

### Option A: Docker Compose (PostgreSQL + Redis + AI + Backend + Frontend)
```bash
cp .env.example .env
docker compose up --build
```

### Option B: Local Node + Python Runtime (No external PostgreSQL required)
RecoverIQ includes an embedded local PostgreSQL wire-protocol server (`backend/src/scripts/localPostgres.ts`) powered by PGlite so the full Prisma schema runs seamlessly out-of-the-box.

1. **Install dependencies:**
   ```bash
   npm install --prefix backend
   npm install --prefix frontend
   python -m pip install -r ai-service/requirements.txt
   ```
2. **Start local PostgreSQL server (Terminal 1):**
   ```bash
   npm run db:local --prefix backend
   ```
3. **Push Prisma schema & seed 132 synthetic Indian FinTech accounts (Terminal 2):**
   ```bash
   cd backend
   npx prisma db push
   npx tsx prisma/seed.ts
   ```
4. **Start Python AI Service (Terminal 3):**
   ```bash
   python -m uvicorn app.main:app --app-dir ai-service --host 0.0.0.0 --port 8000
   ```
5. **Start Express Backend API (Terminal 4):**
   ```bash
   npm run dev --prefix backend
   ```
6. **Start React Vite Frontend (Terminal 5):**
   ```bash
   npm run dev --prefix frontend
   ```
   Open `http://localhost:5173`.

---

## Running Tests

```bash
# Python AI Service tests (pytest)
python -m pytest ai-service/tests -v

# Backend unit & integration tests (vitest + supertest)
npm test --prefix backend

# Frontend unit tests (vitest)
npm test --prefix frontend
```

---

## Production Deployment (Vercel + Render + Supabase + Upstash)

RecoverIQ is configured for managed cloud deployment via:
- **Vercel** (`frontend/vercel.json`): React + Vite + PWA frontend (`VITE_API_URL`, `VITE_SOCKET_URL`, `VITE_APP_NAME`)
- **Render** (`render.yaml`): `recoveriq-backend` (Node Express + Socket.IO), `recoveriq-ai` (Python FastAPI), `recoveriq-worker` (BullMQ background worker)
- **Supabase**: Managed PostgreSQL (`DATABASE_URL` pooled + `DIRECT_URL` direct for `npx prisma migrate deploy`)
- **Upstash**: TLS Redis (`rediss://`) for BullMQ

See [Deployment Guide](docs/deployment-guide.md) for complete setup instructions.

---

## Documentation

- [Deployment Guide (Vercel + Render + Supabase + Upstash)](docs/deployment-guide.md)
- [System Architecture](docs/architecture.md)
- [API Documentation](docs/api-documentation.md)
- [Database Schema](docs/database-schema.md)
- [Hackathon End-to-End Demo Guide](docs/demo-guide.md)
