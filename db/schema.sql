CREATE TABLE IF NOT EXISTS users (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE,
  phone TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  recovery_pin_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer','agent','admin','owner')),
  referral_code TEXT NOT NULL UNIQUE,
  referred_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
  balance NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (balance >= 0),
  has_deposit BOOLEAN NOT NULL DEFAULT FALSE,
  suspended BOOLEAN NOT NULL DEFAULT FALSE,
  must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS email_otps (
  email TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS financial_requests (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL CHECK (kind IN ('deposit','withdrawal')),
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  fee NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (fee >= 0),
  method TEXT NOT NULL,
  transaction_reference TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','agent_reviewed','approved','rejected')),
  decided_by BIGINT REFERENCES users(id),
  reviewed_by BIGINT REFERENCES users(id),
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_at TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS ledger_entries (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id),
  request_id BIGINT REFERENCES financial_requests(id),
  entry_type TEXT NOT NULL,
  amount NUMERIC(14,2) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS audit_events (
  id BIGSERIAL PRIMARY KEY,
  actor_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  details JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE users ALTER COLUMN email DROP NOT NULL;
ALTER TABLE financial_requests ADD COLUMN IF NOT EXISTS transaction_reference TEXT;
ALTER TABLE financial_requests ADD COLUMN IF NOT EXISTS decided_by BIGINT REFERENCES users(id);
ALTER TABLE financial_requests ADD COLUMN IF NOT EXISTS decided_at TIMESTAMPTZ;
ALTER TABLE financial_requests ADD COLUMN IF NOT EXISTS reviewed_by BIGINT REFERENCES users(id);
ALTER TABLE financial_requests ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('customer','agent','admin','owner'));
ALTER TABLE financial_requests DROP CONSTRAINT IF EXISTS financial_requests_status_check;
ALTER TABLE financial_requests ADD CONSTRAINT financial_requests_status_check CHECK (status IN ('pending','agent_reviewed','approved','rejected'));
CREATE INDEX IF NOT EXISTS financial_requests_pending_idx ON financial_requests(status, created_at);
CREATE INDEX IF NOT EXISTS financial_requests_user_idx ON financial_requests(user_id, id DESC);
CREATE INDEX IF NOT EXISTS ledger_user_idx ON ledger_entries(user_id, id DESC);
CREATE INDEX IF NOT EXISTS audit_created_idx ON audit_events(created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS financial_tx_reference_unique ON financial_requests(method, upper(transaction_reference)) WHERE kind='deposit' AND transaction_reference IS NOT NULL;

CREATE OR REPLACE FUNCTION apply_ledger_balance() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE updated_count INTEGER;
BEGIN
  UPDATE users SET balance = balance + NEW.amount
   WHERE id = NEW.user_id AND balance + NEW.amount >= 0;
  GET DIAGNOSTICS updated_count = ROW_COUNT;
  IF updated_count <> 1 THEN RAISE EXCEPTION 'Ledger entry would make balance negative or user is missing'; END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS ledger_balance_after_insert ON ledger_entries;
CREATE TRIGGER ledger_balance_after_insert AFTER INSERT ON ledger_entries FOR EACH ROW EXECUTE FUNCTION apply_ledger_balance();

CREATE OR REPLACE FUNCTION reject_immutable_row_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% rows are append-only', TG_TABLE_NAME;
END;
$$;
DROP TRIGGER IF EXISTS ledger_no_mutation ON ledger_entries;
CREATE TRIGGER ledger_no_mutation BEFORE UPDATE OR DELETE ON ledger_entries FOR EACH ROW EXECUTE FUNCTION reject_immutable_row_mutation();
DROP TRIGGER IF EXISTS audit_no_mutation ON audit_events;
CREATE TRIGGER audit_no_mutation BEFORE UPDATE OR DELETE ON audit_events FOR EACH ROW EXECUTE FUNCTION reject_immutable_row_mutation();

-- Staff without an email use the browser's reserved internal marker only in transit;
-- persist an actual SQL NULL so the staff account has no email address on record.
CREATE OR REPLACE FUNCTION normalize_staff_email() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.role IN ('agent','admin') AND NEW.email LIKE 'staff-%@no-email.invalid' THEN
    NEW.email := NULL;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS users_normalize_staff_email ON users;
CREATE TRIGGER users_normalize_staff_email BEFORE INSERT OR UPDATE OF email, role ON users FOR EACH ROW EXECUTE FUNCTION normalize_staff_email();

-- The first registered user becomes the initial Owner; later staff are owner-created only.
CREATE OR REPLACE FUNCTION assign_initial_owner() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE owner_exists BOOLEAN;
BEGIN
  PERFORM pg_advisory_xact_lock(20261201);
  SELECT EXISTS (SELECT 1 FROM users WHERE role = 'owner') INTO owner_exists;
  IF NOT owner_exists THEN NEW.role := 'owner'; END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS users_initial_owner ON users;
CREATE TRIGGER users_initial_owner BEFORE INSERT ON users FOR EACH ROW EXECUTE FUNCTION assign_initial_owner();
