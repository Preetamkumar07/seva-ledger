-- SEVA-LEDGER: PostgreSQL 16 Normalized Schema (Single Source of Truth)
-- 20 Normalized Tables | UTC Timestamps | Foreign Keys | Unique & Check Constraints

CREATE TABLE IF NOT EXISTS roles (
    id SERIAL PRIMARY KEY,
    name VARCHAR(40) NOT NULL UNIQUE,
    description VARCHAR(255) NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
    email VARCHAR(255) NOT NULL UNIQUE,
    full_name VARCHAR(150) NOT NULL,
    phone VARCHAR(30) DEFAULT '',
    password_hash VARCHAR(255) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_users_role_id ON users(role_id);

CREATE TABLE IF NOT EXISTS donors (
    id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    full_name VARCHAR(150) NOT NULL,
    email VARCHAR(255) NOT NULL,
    phone VARCHAR(30) DEFAULT '',
    city VARCHAR(100) DEFAULT '',
    is_anonymous_default BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_donors_email ON donors(email);

CREATE TABLE IF NOT EXISTS campaigns (
    id SERIAL PRIMARY KEY,
    slug VARCHAR(120) NOT NULL UNIQUE,
    title VARCHAR(200) NOT NULL,
    category VARCHAR(80) NOT NULL,
    description TEXT NOT NULL,
    image_url VARCHAR(500) DEFAULT '',
    location VARCHAR(150) NOT NULL,
    target_amount NUMERIC(14, 2) NOT NULL CHECK (target_amount > 0),
    raised_amount NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (raised_amount >= 0),
    beneficiaries_target INTEGER NOT NULL DEFAULT 0 CHECK (beneficiaries_target >= 0),
    beneficiaries_reached INTEGER NOT NULL DEFAULT 0 CHECK (beneficiaries_reached >= 0),
    status VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
    start_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    end_date TIMESTAMPTZ,
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_campaigns_status ON campaigns(status);

CREATE TABLE IF NOT EXISTS donations (
    id SERIAL PRIMARY KEY,
    donation_code VARCHAR(40) NOT NULL UNIQUE,
    donor_id INTEGER NOT NULL REFERENCES donors(id) ON DELETE RESTRICT,
    campaign_id INTEGER NOT NULL REFERENCES campaigns(id) ON DELETE RESTRICT,
    amount NUMERIC(14, 2) NOT NULL CHECK (amount > 0),
    currency VARCHAR(10) NOT NULL DEFAULT 'INR',
    is_anonymous BOOLEAN NOT NULL DEFAULT FALSE,
    status VARCHAR(30) NOT NULL DEFAULT 'INITIATED',
    source_type VARCHAR(30) NOT NULL DEFAULT 'SANDBOX_DEMO',
    message VARCHAR(500) DEFAULT '',
    verified_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    verified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_donations_campaign_id ON donations(campaign_id);
CREATE INDEX IF NOT EXISTS ix_donations_status ON donations(status);
CREATE INDEX IF NOT EXISTS ix_donations_created_at ON donations(created_at);

CREATE TABLE IF NOT EXISTS payments (
    id SERIAL PRIMARY KEY,
    donation_id INTEGER NOT NULL UNIQUE REFERENCES donations(id) ON DELETE CASCADE,
    provider VARCHAR(40) NOT NULL DEFAULT 'SANDBOX_GATEWAY',
    sandbox_order_id VARCHAR(80) NOT NULL UNIQUE,
    sandbox_payment_ref VARCHAR(80),
    payment_method VARCHAR(40) NOT NULL DEFAULT 'UPI_SIM',
    amount NUMERIC(14, 2) NOT NULL CHECK (amount > 0),
    status VARCHAR(30) NOT NULL DEFAULT 'CREATED',
    raw_metadata_json TEXT NOT NULL DEFAULT '{}',
    confirmed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS expenses (
    id SERIAL PRIMARY KEY,
    expense_code VARCHAR(40) NOT NULL UNIQUE,
    campaign_id INTEGER NOT NULL REFERENCES campaigns(id) ON DELETE RESTRICT,
    category VARCHAR(80) NOT NULL,
    amount NUMERIC(14, 2) NOT NULL CHECK (amount > 0),
    vendor_name VARCHAR(150) NOT NULL,
    description TEXT NOT NULL,
    document_ref VARCHAR(255) DEFAULT '',
    transaction_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    recorded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    is_simulated BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_expenses_campaign_id ON expenses(campaign_id);
CREATE INDEX IF NOT EXISTS ix_expenses_transaction_date ON expenses(transaction_date);

CREATE TABLE IF NOT EXISTS beneficiaries (
    id SERIAL PRIMARY KEY,
    beneficiary_code VARCHAR(40) NOT NULL UNIQUE,
    full_name VARCHAR(150) NOT NULL,
    support_category VARCHAR(80) NOT NULL,
    location VARCHAR(150) NOT NULL,
    district VARCHAR(100) NOT NULL,
    household_size INTEGER NOT NULL DEFAULT 1 CHECK (household_size >= 1),
    status VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
    notes TEXT DEFAULT '',
    privacy_level VARCHAR(30) NOT NULL DEFAULT 'MASKED_PUBLIC',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS inventory_items (
    id SERIAL PRIMARY KEY,
    sku VARCHAR(50) NOT NULL UNIQUE,
    name VARCHAR(150) NOT NULL,
    category VARCHAR(80) NOT NULL,
    unit VARCHAR(30) NOT NULL,
    reorder_threshold NUMERIC(12, 2) NOT NULL DEFAULT 10 CHECK (reorder_threshold >= 0),
    storage_requirements VARCHAR(150) DEFAULT 'Dry Ambient',
    description TEXT DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS inventory_batches (
    id SERIAL PRIMARY KEY,
    batch_code VARCHAR(50) NOT NULL UNIQUE,
    item_id INTEGER NOT NULL REFERENCES inventory_items(id) ON DELETE RESTRICT,
    campaign_id INTEGER REFERENCES campaigns(id) ON DELETE SET NULL,
    quantity_initial NUMERIC(12, 2) NOT NULL CHECK (quantity_initial > 0),
    quantity_available NUMERIC(12, 2) NOT NULL CHECK (quantity_available >= 0),
    received_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expiry_date TIMESTAMPTZ,
    storage_location VARCHAR(150) NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'AVAILABLE',
    qr_payload VARCHAR(255) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_batches_item_expiry ON inventory_batches(item_id, expiry_date);

CREATE TABLE IF NOT EXISTS distribution_records (
    id SERIAL PRIMARY KEY,
    distribution_code VARCHAR(40) NOT NULL UNIQUE,
    campaign_id INTEGER NOT NULL REFERENCES campaigns(id) ON DELETE RESTRICT,
    beneficiary_id INTEGER NOT NULL REFERENCES beneficiaries(id) ON DELETE RESTRICT,
    item_id INTEGER NOT NULL REFERENCES inventory_items(id) ON DELETE RESTRICT,
    requested_quantity NUMERIC(12, 2) NOT NULL CHECK (requested_quantity > 0),
    allocated_quantity NUMERIC(12, 2) NOT NULL CHECK (allocated_quantity >= 0),
    location VARCHAR(150) NOT NULL,
    notes TEXT DEFAULT '',
    distributed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    distributed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS inventory_allocations (
    id SERIAL PRIMARY KEY,
    distribution_id INTEGER NOT NULL REFERENCES distribution_records(id) ON DELETE CASCADE,
    batch_id INTEGER NOT NULL REFERENCES inventory_batches(id) ON DELETE RESTRICT,
    allocated_quantity NUMERIC(12, 2) NOT NULL CHECK (allocated_quantity > 0),
    algorithm_used VARCHAR(40) NOT NULL DEFAULT 'PYTHON_FALLBACK',
    batch_expiry_snapshot TIMESTAMPTZ,
    allocated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_allocations_distribution ON inventory_allocations(distribution_id);

CREATE TABLE IF NOT EXISTS volunteers (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    availability VARCHAR(40) NOT NULL DEFAULT 'WEEKENDS',
    preferred_location VARCHAR(150) NOT NULL,
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    total_hours NUMERIC(8, 2) NOT NULL DEFAULT 0 CHECK (total_hours >= 0),
    status VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
    bio TEXT DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS volunteer_skills (
    id SERIAL PRIMARY KEY,
    volunteer_id INTEGER NOT NULL REFERENCES volunteers(id) ON DELETE CASCADE,
    skill_name VARCHAR(80) NOT NULL,
    proficiency_level INTEGER NOT NULL DEFAULT 3 CHECK (proficiency_level BETWEEN 1 AND 5),
    UNIQUE (volunteer_id, skill_name)
);

CREATE TABLE IF NOT EXISTS events (
    id SERIAL PRIMARY KEY,
    title VARCHAR(200) NOT NULL,
    campaign_id INTEGER REFERENCES campaigns(id) ON DELETE SET NULL,
    description TEXT NOT NULL,
    location_name VARCHAR(150) NOT NULL,
    latitude DOUBLE PRECISION NOT NULL,
    longitude DOUBLE PRECISION NOT NULL,
    allowed_radius_meters INTEGER NOT NULL DEFAULT 500 CHECK (allowed_radius_meters > 0),
    start_time TIMESTAMPTZ NOT NULL,
    end_time TIMESTAMPTZ NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'UPCOMING',
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS volunteer_tasks (
    id SERIAL PRIMARY KEY,
    event_id INTEGER REFERENCES events(id) ON DELETE SET NULL,
    campaign_id INTEGER REFERENCES campaigns(id) ON DELETE SET NULL,
    title VARCHAR(200) NOT NULL,
    description TEXT NOT NULL,
    required_skills_json TEXT NOT NULL DEFAULT '[]',
    preferred_location VARCHAR(150) NOT NULL,
    priority VARCHAR(20) NOT NULL DEFAULT 'MEDIUM',
    assigned_volunteer_id INTEGER REFERENCES volunteers(id) ON DELETE SET NULL,
    match_score DOUBLE PRECISION,
    match_explanation TEXT DEFAULT '',
    estimated_hours NUMERIC(6, 2) NOT NULL DEFAULT 4,
    status VARCHAR(30) NOT NULL DEFAULT 'OPEN',
    due_date TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS volunteer_attendance (
    id SERIAL PRIMARY KEY,
    volunteer_id INTEGER NOT NULL REFERENCES volunteers(id) ON DELETE CASCADE,
    event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    check_in_time TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    check_out_time TIMESTAMPTZ,
    recorded_lat DOUBLE PRECISION NOT NULL,
    recorded_lng DOUBLE PRECISION NOT NULL,
    distance_meters DOUBLE PRECISION NOT NULL,
    within_radius BOOLEAN NOT NULL DEFAULT FALSE,
    is_demo_location BOOLEAN NOT NULL DEFAULT FALSE,
    status VARCHAR(30) NOT NULL DEFAULT 'PRESENT',
    notes TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS audit_ledger (
    id SERIAL PRIMARY KEY,
    ledger_code VARCHAR(50) NOT NULL UNIQUE,
    sequence_no INTEGER NOT NULL UNIQUE,
    transaction_id VARCHAR(80) NOT NULL,
    transaction_type VARCHAR(50) NOT NULL,
    amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
    description TEXT NOT NULL,
    actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    canonical_payload TEXT NOT NULL,
    previous_hash CHAR(64) NOT NULL,
    current_hash CHAR(64) NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_audit_ledger_sequence ON audit_ledger(sequence_no);

CREATE TABLE IF NOT EXISTS notifications (
    id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    role_target VARCHAR(40),
    title VARCHAR(180) NOT NULL,
    message TEXT NOT NULL,
    severity VARCHAR(20) NOT NULL DEFAULT 'INFO',
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    link_path VARCHAR(255) DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS receipt_records (
    id SERIAL PRIMARY KEY,
    receipt_number VARCHAR(50) NOT NULL UNIQUE,
    donation_id INTEGER NOT NULL UNIQUE REFERENCES donations(id) ON DELETE CASCADE,
    issued_to_name VARCHAR(150) NOT NULL,
    amount NUMERIC(14, 2) NOT NULL,
    is_demo_receipt BOOLEAN NOT NULL DEFAULT TRUE,
    verification_code VARCHAR(64) NOT NULL,
    generated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS item_donations (
    id SERIAL PRIMARY KEY,
    donation_code VARCHAR(40) NOT NULL UNIQUE,
    donor_id INTEGER NOT NULL REFERENCES donors(id) ON DELETE RESTRICT,
    campaign_id INTEGER REFERENCES campaigns(id) ON DELETE SET NULL,
    category VARCHAR(80) NOT NULL,
    item_name VARCHAR(150) NOT NULL,
    quantity NUMERIC(12, 2) NOT NULL CHECK (quantity > 0),
    unit VARCHAR(30) NOT NULL DEFAULT 'pieces',
    accepted_quantity NUMERIC(12, 2),
    condition VARCHAR(40) NOT NULL DEFAULT 'New',
    notes TEXT NOT NULL DEFAULT '',
    donation_method VARCHAR(30) NOT NULL DEFAULT 'DROP_OFF',
    pickup_address TEXT NOT NULL DEFAULT '',
    pickup_contact VARCHAR(40) NOT NULL DEFAULT '',
    status VARCHAR(30) NOT NULL DEFAULT 'PENDING_REVIEW',
    reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMPTZ,
    collected_at TIMESTAMPTZ,
    inventory_batch_id INTEGER REFERENCES inventory_batches(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_item_donations_status ON item_donations(status);

CREATE TABLE IF NOT EXISTS delivery_proofs (
    id SERIAL PRIMARY KEY,
    proof_code VARCHAR(40) NOT NULL UNIQUE,
    item_donation_id INTEGER NOT NULL REFERENCES item_donations(id) ON DELETE CASCADE,
    distribution_id INTEGER REFERENCES distribution_records(id) ON DELETE SET NULL,
    volunteer_task_id INTEGER REFERENCES volunteer_tasks(id) ON DELETE SET NULL,
    volunteer_id INTEGER REFERENCES volunteers(id) ON DELETE SET NULL,
    beneficiary_id INTEGER REFERENCES beneficiaries(id) ON DELETE SET NULL,
    beneficiary_reference_id VARCHAR(40) NOT NULL DEFAULT '',
    item_name VARCHAR(150) NOT NULL,
    assigned_quantity NUMERIC(12, 2) NOT NULL CHECK (assigned_quantity > 0),
    delivered_quantity NUMERIC(12, 2),
    unit VARCHAR(30) NOT NULL DEFAULT 'pieces',
    delivery_location VARCHAR(150) NOT NULL DEFAULT '',
    proof_type VARCHAR(40) NOT NULL DEFAULT 'ITEM_HANDOVER_PHOTO',
    beneficiary_consent_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
    image_storage_path VARCHAR(255) NOT NULL DEFAULT '',
    image_mime_type VARCHAR(60) NOT NULL DEFAULT '',
    delivery_description TEXT NOT NULL DEFAULT '',
    assigned_at TIMESTAMPTZ,
    delivered_at TIMESTAMPTZ,
    submitted_at TIMESTAMPTZ,
    status VARCHAR(30) NOT NULL DEFAULT 'PENDING_DELIVERY',
    admin_remarks TEXT NOT NULL DEFAULT '',
    verified_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    verified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_delivery_proofs_donation ON delivery_proofs(item_donation_id);
CREATE INDEX IF NOT EXISTS ix_delivery_proofs_volunteer ON delivery_proofs(volunteer_id);
CREATE INDEX IF NOT EXISTS ix_delivery_proofs_status ON delivery_proofs(status);
