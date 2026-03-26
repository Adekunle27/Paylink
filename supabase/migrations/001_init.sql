
-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- =====================
-- USERS
-- =====================
CREATE TABLE users (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name          TEXT NOT NULL,
  phone         TEXT UNIQUE NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('trader', 'customer')),
  reputation_score FLOAT DEFAULT 100.0,
  created_at    TIMESTAMPTZ DEFAULT NOW()
);

-- =====================
-- STORES
-- =====================
CREATE TABLE stores (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  owner_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  store_name    TEXT NOT NULL,
  bank_account  TEXT NOT NULL,
  bank_name     TEXT NOT NULL,
  created_at    TIMESTAMPTZ DEFAULT NOW()
);

-- =====================
-- PAYMENT REQUESTS
-- =====================
CREATE TABLE payment_requests (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  store_id        UUID NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  amount          NUMERIC(12, 2) NOT NULL,
  description     TEXT,
  reference_code  TEXT UNIQUE NOT NULL,
  status          TEXT NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'paid', 'risky', 'expired', 'not_found')),
  expires_at      TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '30 minutes'),
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- =====================
-- TRANSACTIONS
-- =====================
CREATE TABLE transactions (
  id                    UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  payment_request_id    UUID NOT NULL REFERENCES payment_requests(id) ON DELETE CASCADE,
  payer_phone           TEXT,
  payer_name            TEXT,
  verified              BOOLEAN DEFAULT FALSE,
  risk_score            FLOAT DEFAULT 0,
  risk_label            TEXT DEFAULT 'UNKNOWN' CHECK (risk_label IN ('SAFE', 'RISKY', 'UNKNOWN')),
  verification_source   TEXT DEFAULT 'api' CHECK (verification_source IN ('api', 'manual')),
  interswitch_ref       TEXT,
  attempt_count         INT DEFAULT 1,
  created_at            TIMESTAMPTZ DEFAULT NOW()
);

-- =====================
-- FRAUD EVENTS
-- =====================
CREATE TABLE fraud_events (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  transaction_id  UUID NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  reason          TEXT NOT NULL,
  confidence      FLOAT NOT NULL,
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- =====================
-- INDEXES
-- =====================
CREATE INDEX idx_payment_requests_reference ON payment_requests(reference_code);
CREATE INDEX idx_payment_requests_store ON payment_requests(store_id);
CREATE INDEX idx_transactions_request ON transactions(payment_request_id);
CREATE INDEX idx_stores_owner ON stores(owner_id);

-- =====================
-- REALTIME (enable for seller dashboard)
-- =====================
ALTER TABLE payment_requests REPLICA IDENTITY FULL;
ALTER TABLE transactions REPLICA IDENTITY FULL;

-- =====================
-- ROW LEVEL SECURITY
-- =====================
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE fraud_events ENABLE ROW LEVEL SECURITY;

-- Service role bypasses RLS (backend uses service role key)
-- Public read on payment_requests for buyers (by reference code)
CREATE POLICY "Anyone can view payment request by reference"
  ON payment_requests FOR SELECT
  USING (true);

-- Traders can manage their own stores
CREATE POLICY "Traders manage own stores"
  ON stores FOR ALL
  USING (owner_id::text = auth.uid()::text);

-- =====================
-- SEED DEMO DATA
-- =====================
INSERT INTO users (id, name, phone, role, reputation_score)
VALUES
  ('a1b2c3d4-0000-0000-0000-000000000001', 'Mama Tunde', '08012345678', 'trader', 98.5),
  ('a1b2c3d4-0000-0000-0000-000000000002', 'Chukwuemeka Obi', '08098765432', 'customer', 87.0),
  ('a1b2c3d4-0000-0000-0000-000000000003', 'Fake Alert Guy', '08111111111', 'customer', 12.5);

INSERT INTO stores (id, owner_id, store_name, bank_account, bank_name)
VALUES
  ('b1b2c3d4-0000-0000-0000-000000000001', 'a1b2c3d4-0000-0000-0000-000000000001', 'Mama Tunde Provisions', '0123456789', 'GTBank');

INSERT INTO payment_requests (id, store_id, amount, description, reference_code, status)
VALUES
  ('c1000000-0000-0000-0000-000000000001', 'b1b2c3d4-0000-0000-0000-000000000001', 15000.00, 'Bag of rice + tomatoes', 'PLT-DEMO-001', 'paid'),
  ('c1000000-0000-0000-0000-000000000002', 'b1b2c3d4-0000-0000-0000-000000000001', 45000.00, 'Carton of noodles x5', 'PLT-DEMO-002', 'risky'),
  ('c1000000-0000-0000-0000-000000000003', 'b1b2c3d4-0000-0000-0000-000000000001', 8500.00,  'Cooking oil x2',      'PLT-DEMO-003', 'pending');

INSERT INTO transactions (payment_request_id, payer_phone, payer_name, verified, risk_score, risk_label, verification_source)
VALUES
  ('c1000000-0000-0000-0000-000000000001', '08098765432', 'Chukwuemeka Obi', TRUE,  8.0,  'SAFE',  'api'),
  ('c1000000-0000-0000-0000-000000000002', '08111111111', 'Fake Alert Guy',  TRUE,  87.5, 'RISKY', 'api');

INSERT INTO fraud_events (transaction_id, reason, confidence)
SELECT t.id, 'Multiple failed attempts before success — 4 attempts detected', 0.91
FROM transactions t
JOIN payment_requests pr ON pr.id = t.payment_request_id
WHERE pr.reference_code = 'PLT-DEMO-002';
