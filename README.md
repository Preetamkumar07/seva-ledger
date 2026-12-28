# SEVA-LEDGER — NGO Donation & Resource Management System

> **"Every Rupee Has a Purpose. Every Resource Creates an Impact."**

SEVA-LEDGER is a full-stack NGO Donation, FEFO Resource Inventory, Geolocation Volunteer Coordination, and SHA-256 Cryptographic Audit Ledger platform built with **React + TypeScript + Tailwind CSS**, **FastAPI + SQLAlchemy + Alembic + PostgreSQL**, **ReportLab**, and a **C99 FEFO Engine**.

---

## Key Technical Innovations

1. **SHA-256 Hash-Chained Audit Ledger (`/admin/ledger`)**: Append-only transaction ledger computing `SHA256(previous_hash + canonical_json)` from a `GENESIS` hash, with one-click full chain verification and a **controlled tampering demonstration on an isolated disposable copy** (never corrupting the real database).
2. **C99 FEFO Inventory Engine (`c_modules/fefo/fefo.c`)**: Allocates earliest-expiring non-expired stock batches first via Python `ctypes` (with an identical verified Python fallback), supporting multi-batch splits, negative-stock prevention, QR code generation/scanning, and expiry alerts.
3. **Intelligent Volunteer Matching & Haversine Attendance (`/volunteer`)**: Scores volunteers across skill overlap, proficiency, location proximity, availability, and task urgency; verifies field check-ins via HTML5 Geolocation + OpenStreetMap/Leaflet geofencing (with Demo Location Mode for presentations).
4. **Public 6-Stage Donation Tracker & Transparency Portal (`/track-donation`, `/transparency`)**: Traces sandbox donations from payment confirmation to campaign spend and privacy-masked beneficiary cohort distributions.
5. **Data-Grounded AI NGO Assistant**: Answers operational queries strictly from live database aggregations (with optional `LLM_API_KEY` enrichment).

---

## Documentation Index
- [System Architecture](docs/ARCHITECTURE.md)
- [ER Diagram (20 Tables)](docs/ER_DIAGRAM.md)
- [PostgreSQL Schema DDL](database/schema.sql)
- [REST API Reference](docs/API_REFERENCE.md)
- [C99 FEFO Module Guide](c_modules/fefo/README.md)

---

## Local Setup & Execution

### Option 1: Docker Compose (Recommended — Includes PostgreSQL 16 + C99 `libfefo.so`)
```bash
cp .env.example .env
docker compose up --build
```
- Frontend: `http://localhost:5173`
- Backend API & Swagger Docs: `http://localhost:8000/docs`

### Option 2: Manual Local Development (Windows / Linux / macOS)

#### 1. Compile the C99 FEFO Module
On Linux/macOS (64-bit `ctypes`):
```bash
gcc -O2 -Wall -Wextra -std=c99 -fPIC -shared c_modules/fefo/fefo.c -o c_modules/fefo/libfefo.so
gcc -O2 -Wall -Wextra -std=c99 -DFEFO_CLI c_modules/fefo/fefo.c -o c_modules/fefo/fefo_cli
```
On Windows (MinGW):
```powershell
gcc -O2 -Wall -Wextra -std=c99 -shared c_modules/fefo/fefo.c -o c_modules/fefo/fefo.dll
gcc -O2 -Wall -Wextra -std=c99 -DFEFO_CLI c_modules/fefo/fefo.c -o c_modules/fefo/fefo_cli.exe
```
> Note: If Python is 64-bit and MinGW `gcc` is 32-bit (`mingw32`), `ctypes` automatically activates the verified Python fallback in `backend/app/services/fefo_engine.py`, while `fefo_cli.exe` can still be executed directly for C verification.

#### 2. Backend Setup (FastAPI + Alembic + Demo Seeder)
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```
Set `DATABASE_URL` in `.env` to PostgreSQL (`postgresql+psycopg://...`) when PostgreSQL is installed, or omit it to use the zero-config SQLite dev fallback (`seva_ledger_dev.db`).
```powershell
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe scripts\seed.py --reset
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

#### 3. Frontend Setup (React + Vite + Tailwind)
```powershell
cd frontend
npm.cmd install
npm.cmd run dev
```

#### 4. Run Automated Tests
```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```

---

## Documented Demo Credentials (Local Educational Use Only)

| Role | Email | Password | Portal |
|---|---|---|---|
| **Super Admin** | `superadmin@sevaledger.org` | `SevaAdmin@2026` | `/admin` |
| **NGO Admin** | `admin@sevaledger.org` | `SevaAdmin@2026` | `/admin` |
| **Inventory Manager** | `inventory@sevaledger.org` | `SevaInventory@2026` | `/inventory` |
| **Volunteer** | `volunteer@sevaledger.org` | `SevaVolunteer@2026` | `/volunteer` |
| **Public Donor** | `donor@sevaledger.org` | `SevaDonor@2026` | `/` |

---

## Ethical & Compliance Disclaimers
- **Sandbox Payments**: Payment flows are simulated (`SANDBOX_GATEWAY`). Never enter real card or UPI credentials.
- **Demonstration PDFs**: Receipts and PDF reports are watermarked for educational project evaluation and are **not** valid statutory Section 80G or Form 10BE tax documents.
- **Audit Ledger vs Blockchain**: SHA-256 hash chaining detects unauthorized tampering within the relational database, which is distinct from a decentralized public blockchain.
- **Geolocation**: HTML5 Geolocation assists attendance verification by proximity and is not foolproof identity verification.
