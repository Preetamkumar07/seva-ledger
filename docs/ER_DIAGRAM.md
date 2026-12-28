# SEVA-LEDGER — Entity Relationship Diagram (20 Normalized Tables)

```mermaid
erDiagram
    roles ||--o{ users : assigns
    users ||--o| volunteers : profile
    users ||--o{ donors : links
    users ||--o{ campaigns : creates
    users ||--o{ audit_ledger : acts_on
    users ||--o{ notifications : receives

    donors ||--o{ donations : makes
    campaigns ||--o{ donations : receives
    campaigns ||--o{ expenses : incurs
    campaigns ||--o{ distribution_records : funds
    campaigns ||--o{ events : hosts

    donations ||--|| payments : settles_via
    donations ||--o| receipt_records : issues

    inventory_items ||--o{ inventory_batches : stocked_in
    inventory_items ||--o{ distribution_records : distributed_for
    beneficiaries ||--o{ distribution_records : receives
    distribution_records ||--|{ inventory_allocations : splits_into
    inventory_batches ||--o{ inventory_allocations : drawn_from

    volunteers ||--o{ volunteer_skills : possesses
    volunteers ||--o{ volunteer_tasks : assigned_to
    volunteers ||--o{ volunteer_attendance : logs
    events ||--o{ volunteer_tasks : contains
    events ||--o{ volunteer_attendance : geofences
```

## Table Inventory (20 Tables)
1. `roles` — Role definitions (`SUPER_ADMIN`, `NGO_ADMIN`, `INVENTORY_MANAGER`, `VOLUNTEER`, `PUBLIC_DONOR`)
2. `users` — Authenticated user accounts
3. `donors` — Donor profiles
4. `campaigns` — Fundraising campaigns
5. `donations` — Contribution records (`SL-DON-...`)
6. `payments` — Sandbox/bank payment state machine
7. `expenses` — Campaign expenditure entries
8. `beneficiaries` — Privacy-protected beneficiary cohorts (`SL-BEN-...`)
9. `inventory_items` — Item catalog & reorder thresholds
10. `inventory_batches` — Batch stock, expiry dates, QR payloads
11. `distribution_records` — Distribution headers
12. `inventory_allocations` — FEFO per-batch allocation slices
13. `volunteers` — Volunteer availability, location, hours
14. `volunteer_skills` — Normalized skills & proficiency
15. `events` — Field events with coordinates & radius
16. `volunteer_tasks` — Field tasks with skill match scores
17. `volunteer_attendance` — Haversine-verified check-in records
18. `audit_ledger` — Append-only SHA-256 hash chain
19. `notifications` — Role/user operational alerts
20. `receipt_records` — Demonstration receipt verification codes
