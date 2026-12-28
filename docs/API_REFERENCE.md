# SEVA-LEDGER — REST API Reference (`/api/v1`)

Interactive OpenAPI/Swagger docs are served live by FastAPI at `/docs` and `/redoc`.

| Portal | Method & Endpoint | Auth / Role | Purpose |
|---|---|---|---|
| Auth | `POST /auth/register` | Public | Register `PUBLIC_DONOR` account |
| Auth | `POST /auth/login` | Public | Authenticate and receive JWT |
| Auth | `GET /auth/me` | Authenticated | Current user profile |
| Public | `GET /public/impact` | Public | Live DB landing page KPIs |
| Public | `GET /public/campaigns` | Public | List active/completed campaigns |
| Public | `GET /public/campaigns/{id}` | Public | Campaign details & expenses |
| Public | `POST /public/donations` | Public/Optional | Initiate sandbox donation order |
| Public | `POST /public/payments/sandbox/confirm` | Public | Confirm or fail sandbox payment |
| Public | `GET /public/donations/{code}/track` | Public | 6-stage verified timeline |
| Public | `GET /public/donations/{code}/receipt.pdf` | Public | Demonstration receipt PDF |
| Public | `GET /public/transparency` | Public | Rupee-to-Impact transparency data |
| Admin | `GET /admin/dashboard` | `NGO_ADMIN`, `SUPER_ADMIN` | Executive KPIs & analytics |
| Admin | `GET /admin/donations` & `POST /admin/donations/{id}/verify` | Admin | Search/filter/verify donations |
| Admin | `GET /admin/donations/export` | Admin | Export donations CSV |
| Admin | `GET/POST/PATCH/DELETE /admin/campaigns` | Admin | Campaign CRUD & safe archive |
| Admin | `GET/POST /admin/expenses` | Admin | Record campaign expenses + ledger |
| Admin | `GET/POST/PATCH /admin/beneficiaries` | Admin / Inventory | Beneficiary registry |
| Admin | `GET /admin/reports/{type}.pdf` | Admin | 6 ReportLab PDF reports |
| Admin | `GET/PATCH /admin/users` | Admin / `SUPER_ADMIN` | RBAC user governance |
| Admin | `POST /admin/ai/ask` | Admin | Data-grounded AI NGO Assistant |
| Admin | `POST /admin/settings/reset-demo` | `SUPER_ADMIN` | Reset & re-seed demo DB |
| Inventory | `GET /inventory/dashboard` | `INVENTORY_MANAGER`, Admin | Stock & expiry KPIs |
| Inventory | `GET/POST /inventory/items` | Inventory / Admin | Catalog items |
| Inventory | `GET/POST /inventory/batches` | Inventory / Admin | Batch intake & listing |
| Inventory | `POST /inventory/batches/{id}/adjust` | Inventory / Admin | Audited stock adjustment |
| Inventory | `GET /inventory/batches/{id}/qr.png` | Inventory / Admin | Batch QR PNG |
| Inventory | `GET /inventory/batches/scan/{code}` | Inventory / Admin | QR payload lookup |
| Inventory | `GET /inventory/alerts` | Inventory / Admin | Expired, expiring, low-stock alerts |
| Inventory | `POST /inventory/fefo/preview` | Inventory / Admin | Dry-run FEFO batch split |
| Inventory | `POST /inventory/distribute` | Inventory / Admin | Atomic FEFO distribution |
| Volunteer | `POST /volunteers/register` | Public | Volunteer onboarding + JWT |
| Volunteer | `GET /volunteers/dashboard` | Volunteer / Admin | Tasks, matched ops, attendance |
| Volunteer | `GET /volunteers/tasks/{id}/matches` | Admin | Ranked volunteer match scores |
| Volunteer | `POST /volunteers/tasks/{id}/claim` | Volunteer | Self-claim open task |
| Volunteer | `POST /volunteers/attendance/check-in` | Volunteer | Haversine geo check-in |
| Ledger | `GET /ledger`, `POST /ledger/verify` | Admin | SHA-256 chain explorer & verify |
| Ledger | `POST /ledger/tamper-demo` | Admin | Controlled disposable copy tamper demo |
