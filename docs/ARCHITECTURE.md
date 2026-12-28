# SEVA-LEDGER — System Architecture

> **"Every Rupee Has a Purpose. Every Resource Creates an Impact."**

## High-Level Architecture Diagram

```mermaid
flowchart TB
    subgraph Client["Frontend (React 18 + TypeScript + Vite + Tailwind)"]
        P1["Public Portal\n/, /campaigns, /donate, /track-donation, /transparency"]
        P2["Admin Portal\n/admin/* (KPIs, Ledger Explorer, Reports, AI)"]
        P3["Inventory Portal\n/inventory/* (Batches, QR, FEFO Allocator)"]
        P4["Volunteer Portal\n/volunteer/* (Skill Matching, Geo Attendance)"]
    end

    subgraph API["Backend (FastAPI + Pydantic v2 + JWT RBAC)"]
        R_AUTH["/api/v1/auth"]
        R_PUB["/api/v1/public"]
        R_ADM["/api/v1/admin"]
        R_INV["/api/v1/inventory"]
        R_VOL["/api/v1/volunteers"]
        R_LDG["/api/v1/ledger"]
    end

    subgraph Core["Core Engines & Integrations"]
        FEFO["FEFO Engine\nC99 ctypes (fefo.c) + Python Fallback"]
        LEDGER["SHA-256 Hash-Chained Ledger\nSHA256(prev_hash + canonical_json)"]
        GEO["Geolocation & Matching\nHaversine + Multi-Factor Scorer"]
        PDF["ReportLab PDF + QR PNG"]
        AI["Data-Grounded AI Assistant\n(Live SQL + Optional LLM API)"]
    end

    DB[("PostgreSQL 16\n(20 Normalized Tables via SQLAlchemy 2.0 + Alembic)\n[Dev SQLite fallback if Postgres absent]")]

    Client -->|HTTPS / REST + Bearer JWT| API
    API --> Core
    API --> DB
    Core --> DB
```

## Security & Trust Boundaries
- **Backend RBAC**: Every protected endpoint verifies JWT signatures and role permissions (`SUPER_ADMIN`, `NGO_ADMIN`, `INVENTORY_MANAGER`, `VOLUNTEER`, `PUBLIC_DONOR`) on the server.
- **Password Hashing**: PBKDF2-HMAC-SHA256 (`310,000` iterations, random 16-byte salt, constant-time comparison).
- **Tamper-Evident Ledger**: Financial & stock movements are append-only in the API, hashing deterministic canonical JSON payloads from `GENESIS`. Note: hash chaining detects unauthorized DB edits/deletions, though it is not equivalent to a decentralized blockchain.
- **Sandbox & Compliance**: Sandbox payments never collect real credentials; generated PDF receipts are clearly labeled as demonstration documents and not statutory 80G / Form 10BE certificates.
