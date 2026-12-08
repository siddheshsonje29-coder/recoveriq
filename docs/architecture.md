# RecoverIQ System Architecture

## 1. High-Level Topology

```
[ React 19 + Vite + PWA (Port 5173) ]
        |  REST (JWT + Refresh) & Socket.IO (Scoped Rooms)
        v
[ Node.js + Express + Prisma Backend (Port 4000) ]
   |                  |                     |
   v                  v                     v
[ PostgreSQL ]   [ Redis / BullMQ ]   [ Python FastAPI AI Service (Port 8000) ]
(32 Entities)    (Async Jobs/Retries) (Explainable Risk, EN/HI/MR Sentiment, Voice)
```

## 2. Security & Compliance Design
- **RBAC Enforcement**: Four roles (`FIELD_AGENT`, `LEVEL2_MANAGER`, `LEVEL1_MANAGER`, `EXECUTIVE_ADMIN`) enforced in Express middleware (`requireRoles`) and query-level scoping (`FIELD_AGENT` restricted strictly to `assignedAgentId`).
- **Policy Engine**: Evaluates `DISPUTE_FREEZE`, `HARDSHIP_PROTECTION`, `CONSENT_OPT_OUT`, `QUIET_HOURS` (08:00–19:00 IST), and `CONTACT_FREQUENCY_CAP` before allowing communications, routing actions, or field visits. Violations are blocked, logged in `ComplianceViolation`, and broadcast via `compliance.alert`.
- **Payment Integrity**: Orders use idempotency keys; settlements run inside atomic `prisma.$transaction` blocks after HMAC-SHA256 signature verification. Promises-to-Pay are fulfilled only on verified payment settlement.
- **Offline-First Agent PWA**: Service Worker (`sw.js`) caches the application shell; IndexedDB caches assigned cases and queues offline notes/PTPs with idempotent `offlineClientEventId` deduplication on sync. Offline GPS verification and offline payment confirmation are intentionally disallowed.
