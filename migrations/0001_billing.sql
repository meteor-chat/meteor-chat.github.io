CREATE TABLE IF NOT EXISTS licenses (
    id TEXT PRIMARY KEY,
    code_hash TEXT UNIQUE NOT NULL,
    code_hint TEXT NOT NULL,
    email TEXT,
    plan TEXT NOT NULL,
    pro_until INTEGER NOT NULL,
    created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_licenses_pro_until ON licenses(pro_until);

CREATE TABLE IF NOT EXISTS payments (
    order_id TEXT PRIMARY KEY,
    plan TEXT NOT NULL,
    amount INTEGER NOT NULL,
    email TEXT,
    status TEXT NOT NULL,
    payment_type TEXT,
    snap_token TEXT,
    redirect_url TEXT,
    license_id TEXT,
    issued_code_enc TEXT,
    created_at INTEGER NOT NULL,
    paid_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status);

CREATE TABLE IF NOT EXISTS usage_daily (
    subject_key TEXT NOT NULL,
    day TEXT NOT NULL,
    req_count INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (subject_key, day)
);
