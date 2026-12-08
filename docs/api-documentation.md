# RecoverIQ API Documentation

## Backend REST API (`http://localhost:4000/api`)

| Module | Endpoints | Auth / Roles |
| --- | --- | --- |
| **Auth** | `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me`, `POST /auth/forgot-password` | Public login / Authenticated |
| **Users** | `GET /users`, `POST /users`, `PATCH /users/:id`, `GET /users/:id` | Exec / L1 / L2 (Write: Exec) |
| **Customers** | `GET /customers`, `POST /customers`, `GET /customers/:id`, `PATCH /customers/:id` | Scoped by role |
| **Loans** | `GET /loans`, `POST /loans`, `GET /loans/:id` | Scoped by role |
| **Imports** | `GET /imports/template`, `GET /imports`, `POST /imports/upload`, `POST /imports/:id/validate`, `POST /imports/:id/confirm`, `GET /imports/:id/errors` | Exec / Managers |
| **Cases** | `GET /cases`, `POST /cases`, `GET /cases/:id`, `PATCH /cases/:id`, `POST /cases/:id/assign`, `POST /cases/:id/escalate`, `POST /cases/:id/escalations/:escId/review`, `GET /cases/:id/timeline` | Agents see assigned only |
| **Risk & Models** | `POST /risk/assess`, `POST /risk/bulk-assess`, `GET /risk/:customerId`, `POST /risk/:assessmentId/override`, `GET /risk/models/overview`, `POST /risk/models/:id/activate` | Exec / Managers |
| **Routing** | `POST /routing/decide`, `GET /routing/rules`, `PATCH /routing/rules/:id` | Exec / Managers |
| **Agents** | `GET /agents`, `POST /agents`, `PATCH /agents/:id`, `GET /agents/:id/performance` | Scoped |
| **Field Visits** | `GET /visits`, `POST /visits/check-in`, `POST /visits/check-out`, `POST /visits/:id/notes`, `POST /visits/sync` | Agent / Managers |
| **Promises** | `GET /promises`, `POST /promises`, `PATCH /promises/:id`, `POST /promises/:id/confirm` | All authenticated |
| **Payments** | `GET /payments`, `POST /payments/create-order`, `POST /payments/verify`, `POST /payments/webhook`, `POST /payments/:id/reconcile`, `GET /payments/:id/receipt` | Signed webhook / Auth |
| **Comms** | `GET /communications`, `GET /communications/templates`, `POST /communications/send`, `GET /communications/:id` | Policy-gated |
| **Voice & NLP** | `GET /voice/history`, `POST /voice/simulate`, `POST /voice/transcribe`, `POST /voice/analyze` | Authenticated |
| **Analytics** | `GET /analytics/executive`, `GET /analytics/manager`, `GET /analytics/agents`, `GET /analytics/sentiment`, `GET /analytics/regions` | Role-scoped |
| **Compliance** | `GET /compliance/audit-logs`, `GET /compliance/violations`, `PATCH /compliance/violations/:id/resolve`, `GET /compliance/policies`, `PATCH /compliance/policies/:id` | Exec / Managers |

## Python AI FastAPI Service (`http://localhost:8000/api/ai`)
- `GET /api/ai/health`
- `POST /api/ai/risk/assess`
- `POST /api/ai/risk/bulk-assess`
- `GET /api/ai/risk/customer/{customerId}`
- `GET /api/ai/risk/model-info`
- `POST /api/ai/sentiment/analyze`
- `POST /api/ai/voice/simulate`
- `POST /api/ai/voice/transcribe`
