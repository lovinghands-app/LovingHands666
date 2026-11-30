const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const session = require('express-session');
const PgSession = require('connect-pg-simple')(session);
const { Pool } = require('pg');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const required = ['DATABASE_URL', 'SESSION_SECRET', 'RESEND_API_KEY', 'MAIL_FROM'];
for (const key of required) if (!process.env[key]) throw new Error(`Missing required environment variable: ${key}`);
if (process.env.SESSION_SECRET.length < 32) throw new Error('SESSION_SECRET must be at least 32 characters.');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : undefined });
const app = express();
const isProd = process.env.NODE_ENV === 'production';
app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: { directives: { defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'"], imgSrc: ["'self'", 'data:'], connectSrc: ["'self'"], objectSrc: ["'none'"], frameAncestors: ["'none'"] } } }));
app.use(express.json({ limit: '100kb' }));
app.use(session({ name: 'lh.sid', store: new PgSession({ pool, tableName: 'user_sessions', createTableIfMissing: true }), secret: process.env.SESSION_SECRET, resave: false, saveUninitialized: false, rolling: true, cookie: { httpOnly: true, secure: isProd, sameSite: 'lax', maxAge: 1000 * 60 * 60 * 8 } }));
app.use(express.static(path.join(__dirname, 'public'), { index: 'index.html', maxAge: isProd ? '1h' : 0 }));
app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, limit: 12, standardHeaders: true, legacyHeaders: false }));
app.use('/api', rateLimit({ windowMs: 60 * 1000, limit: 120, standardHeaders: true, legacyHeaders: false }));

const q = (text, params) => pool.query(text, params);
const digest = value => crypto.createHash('sha256').update(String(value)).digest('hex');
const hashSecret = async value => {
  const salt = crypto.randomBytes(16);
  const hash = await new Promise((resolve, reject) => crypto.scrypt(String(value), salt, 64, (e, k) => e ? reject(e) : resolve(k)));
  return `${salt.toString('hex')}:${hash.toString('hex')}`;
};
const verifySecret = async (value, stored) => {
  if (!stored || !stored.includes(':')) return false;
  const [saltHex, hashHex] = stored.split(':');
  const actual = await new Promise((resolve, reject) => crypto.scrypt(String(value), Buffer.from(saltHex, 'hex'), 64, (e, k) => e ? reject(e) : resolve(k)));
  const expected = Buffer.from(hashHex, 'hex');
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
};
const normalizePhone = value => String(value || '').replace(/[\s()-]/g, '');
const makeCode = () => crypto.randomBytes(5).toString('hex').toUpperCase();
const safeUser = u => ({ id: u.id, name: u.name, phone: u.phone, email: u.email, role: u.role, referralCode: u.referral_code, balance: u.balance, hasDeposit: u.has_deposit, suspended: u.suspended, mustChangePassword: u.must_change_password });

async function init() {
  const schema = fs.readFileSync(path.join(__dirname, 'db/schema.sql'), 'utf8');
  await pool.query(schema);
}
function csrf(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const token = req.get('x-csrf-token');
  if (!req.session.csrf || !token || !crypto.timingSafeEqual(Buffer.from(String(token)), Buffer.from(String(req.session.csrf)))) return res.status(403).json({ error: 'Request verification failed. Refresh and retry.' });
  next();
}
app.get('/api/csrf', (req, res) => { req.session.csrf = crypto.randomBytes(32).toString('hex'); res.json({ token: req.session.csrf }); });
app.use('/api', csrf);
function requireAuth(req, res, next) { if (!req.session.user) return res.status(401).json({ error: 'Sign in required.' }); next(); }
function requireStaff(req, res, next) { if (!req.session.user || !['owner', 'agent'].includes(req.session.user.role)) return res.status(403).json({ error: 'Not authorized.' }); next(); }
function requireOwner(req, res, next) { if (!req.session.user || req.session.user.role !== 'owner') return res.status(403).json({ error: 'Owner access required.' }); next(); }
async function audit(client, actor, action, entity, entityId, details = {}) {
  await client.query('INSERT INTO audit_events(actor_user_id, actor_role, action, entity_type, entity_id, details) VALUES($1,$2,$3,$4,$5,$6)', [actor?.id || null, actor?.role || 'system', action, entity, entityId ? String(entityId) : null, JSON.stringify(details)]);
}
async function sendOtp(email, code) {
  const response = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: process.env.MAIL_FROM, to: [email], subject: 'Your Loving Hands verification code', text: `Your verification code is ${code}. It expires in 10 minutes. If you did not request this, ignore this email.` }) });
  if (!response.ok) throw new Error('Email provider rejected the message. Check Resend setup and sender verification.');
}

app.get('/api/health', async (_req, res) => { try { await q('SELECT 1'); res.json({ ok: true }); } catch { res.status(503).json({ ok: false }); } });
app.post('/api/auth/request-otp', async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
  const code = String(crypto.randomInt(100000, 1000000));
  await q('INSERT INTO email_otps(email, code_hash, expires_at) VALUES($1,$2,now()+interval \'10 minutes\') ON CONFLICT(email) DO UPDATE SET code_hash=EXCLUDED.code_hash, expires_at=EXCLUDED.expires_at, attempts=0', [email, digest(code)]);
  try { await sendOtp(email, code); res.json({ ok: true, message: 'Verification code sent if the address can receive email.' }); }
  catch (e) { console.error('OTP delivery failed:', e.message); res.status(503).json({ error: 'Email delivery is unavailable. Try again later.' }); }
});
app.post('/api/auth/register', async (req, res) => {
  const { name, email: rawEmail, phone: rawPhone, password, recoveryPin, otp, referralCode } = req.body;
  const email = String(rawEmail || '').trim().toLowerCase(); const phone = normalizePhone(rawPhone);
  if (!String(name || '').trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || phone.length < 8 || phone.length > 20 || !/^\+?[0-9]+$/.test(phone)) return res.status(400).json({ error: 'Enter your name, valid email and international-format phone number.' });
  if (typeof password !== 'string' || password.length < 12) return res.status(400).json({ error: 'Use a password of at least 12 characters.' });
  if (!/^\d{4}$/.test(String(recoveryPin || ''))) return res.status(400).json({ error: 'Recovery PIN must be exactly four digits. Do not reuse your account password.' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const o = await client.query('SELECT * FROM email_otps WHERE email=$1 FOR UPDATE', [email]);
    if (!o.rowCount || new Date(o.rows[0].expires_at) < new Date() || o.rows[0].attempts >= 5 || o.rows[0].code_hash !== digest(otp || '')) throw Object.assign(new Error('Invalid or expired email code.'), { status: 400 });
    let referrer = null;
    if (referralCode) { const r = await client.query('SELECT id FROM users WHERE referral_code=$1 AND suspended=false', [String(referralCode).trim().toUpperCase()]); if (!r.rowCount) throw Object.assign(new Error('Referral code not found.'), { status: 400 }); referrer = r.rows[0].id; }
    const code = makeCode();
    const result = await client.query('INSERT INTO users(name,email,phone,password_hash,recovery_pin_hash,referral_code,referred_by) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *', [String(name).trim(), email, phone, await hashSecret(password), await hashSecret(recoveryPin), code, referrer]);
    await client.query('DELETE FROM email_otps WHERE email=$1', [email]);
    await audit(client, { id: result.rows[0].id, role: 'customer' }, 'account.register', 'user', result.rows[0].id);
    await client.query('COMMIT');
    req.session.regenerate(err => { if (err) return res.status(500).json({ error: 'Could not create session.' }); req.session.user = { id: result.rows[0].id, role: 'customer' }; res.status(201).json({ user: safeUser(result.rows[0]) }); });
  } catch (e) { await client.query('ROLLBACK'); res.status(e.status || (e.code === '23505' ? 409 : 400)).json({ error: e.code === '23505' ? 'Email or phone already registered.' : e.message }); }
  finally { client.release(); }
});
app.post('/api/auth/login', async (req, res) => {
  const phone = normalizePhone(req.body.phone); const password = String(req.body.password || '');
  const r = await q('SELECT * FROM users WHERE phone=$1', [phone]); const u = r.rows[0];
  if (!u || u.suspended || !(await verifySecret(password, u.password_hash))) return res.status(401).json({ error: 'Phone or password is incorrect, or account is unavailable.' });
  req.session.regenerate(err => { if (err) return res.status(500).json({ error: 'Sign-in failed.' }); req.session.user = { id: u.id, role: u.role }; res.json({ user: safeUser(u) }); });
});
app.post('/api/auth/recover', async (req, res) => {
  const phone = normalizePhone(req.body.phone); const pin = String(req.body.recoveryPin || ''); const nextPassword = String(req.body.newPassword || '');
  if (nextPassword.length < 12) return res.status(400).json({ error: 'New password must be at least 12 characters.' });
  const r = await q('SELECT * FROM users WHERE phone=$1 AND role=\'customer\'', [phone]); const u = r.rows[0];
  if (!u || !(await verifySecret(pin, u.recovery_pin_hash))) return res.status(400).json({ error: 'Account or recovery PIN could not be verified.' });
  await q('UPDATE users SET password_hash=$1 WHERE id=$2', [await hashSecret(nextPassword), u.id]);
  await q('INSERT INTO audit_events(actor_user_id,actor_role,action,entity_type,entity_id) VALUES($1,$2,$3,$4,$5)', [u.id, 'customer', 'account.password_reset', 'user', String(u.id)]);
  res.json({ ok: true });
});
app.post('/api/auth/logout', requireAuth, (req, res) => req.session.destroy(() => { res.clearCookie('lh.sid'); res.json({ ok: true }); }));
app.get('/api/me', requireAuth, async (req, res) => { const r = await q('SELECT * FROM users WHERE id=$1', [req.session.user.id]); if (!r.rowCount) return res.status(401).json({ error: 'Account not found.' }); res.json({ user: safeUser(r.rows[0]) }); });

app.post('/api/deposits', requireAuth, async (req, res) => {
  const amount = Number(req.body.amount); const method = String(req.body.method || ''); const txRef = String(req.body.transactionReference || '').trim();
  if (!Number.isFinite(amount) || amount < 5 || amount > 100000 || !['EcoCash','Mukuru','Binance','SA eWallet','Cash Send'].includes(method) || txRef.length < 3 || txRef.length > 120) return res.status(400).json({ error: 'Check the minimum $5 amount, payment method and transaction reference.' });
  const r = await q('INSERT INTO financial_requests(user_id,kind,amount,method,transaction_reference,status) VALUES($1,\'deposit\',$2,$3,$4,\'pending\') RETURNING id,status,amount', [req.session.user.id, amount.toFixed(2), method, txRef]);
  res.status(201).json({ request: r.rows[0], message: 'Request recorded for staff review. Funds are not credited until approved.' });
});
function isWithinWithdrawHours() {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: process.env.BUSINESS_TIMEZONE || 'Africa/Harare', weekday: 'short', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
  const p = Object.fromEntries(parts.map(x => [x.type, x.value])); return !['Sat','Sun'].includes(p.weekday) && Number(p.hour) >= 10 && Number(p.hour) < 16;
}
app.post('/api/withdrawals', requireAuth, async (req, res) => {
  const amount = Number(req.body.amount); const method = String(req.body.method || '');
  if (!Number.isFinite(amount) || amount < 2.5 || amount > 100000 || !['EcoCash','Mukuru','Bank','SA eWallet','Cash Send'].includes(method)) return res.status(400).json({ error: 'Minimum withdrawal is $2.50; check the payout method.' });
  if (!isWithinWithdrawHours()) return res.status(400).json({ error: 'Withdrawal requests are accepted Monday-Friday, 10:00-16:00 local business time.' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const u = await client.query('SELECT * FROM users WHERE id=$1 FOR UPDATE', [req.session.user.id]);
    if (!u.rowCount || !u.rows[0].has_deposit) throw Object.assign(new Error('A previous approved deposit is required.'), { status: 400 });
    if (Number(u.rows[0].balance) < amount) throw Object.assign(new Error('Insufficient available balance.'), { status: 400 });
    await client.query('UPDATE users SET balance=balance-$1 WHERE id=$2', [amount.toFixed(2), req.session.user.id]);
    const result = await client.query('INSERT INTO financial_requests(user_id,kind,amount,fee,method,status) VALUES($1,\'withdrawal\',$2,$3,$4,\'pending\') RETURNING id,status,amount,fee', [req.session.user.id, amount.toFixed(2), (amount * .1).toFixed(2), method]);
    await client.query('INSERT INTO ledger_entries(user_id,request_id,entry_type,amount) VALUES($1,$2,\'withdrawal_hold\',$3)', [req.session.user.id, result.rows[0].id, (-amount).toFixed(2)]);
    await client.query('COMMIT'); res.status(201).json({ request: result.rows[0], message: 'Request held for staff review.' });
  } catch (e) { await client.query('ROLLBACK'); res.status(e.status || 500).json({ error: e.message }); } finally { client.release(); }
});
app.get('/api/requests', requireStaff, async (_req, res) => { const r = await q('SELECT fr.id,fr.kind,fr.amount,fr.fee,fr.method,fr.transaction_reference,fr.status,fr.created_at,u.name,u.phone,u.email FROM financial_requests fr JOIN users u ON u.id=fr.user_id WHERE fr.status=\'pending\' ORDER BY fr.created_at'); res.json({ requests: r.rows }); });
app.post('/api/requests/:id/decision', requireStaff, async (req, res) => {
  const decision = String(req.body.decision || ''); if (!['approve','reject'].includes(decision)) return res.status(400).json({ error: 'Decision must be approve or reject.' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const r = await client.query('SELECT * FROM financial_requests WHERE id=$1 FOR UPDATE', [req.params.id]); if (!r.rowCount || r.rows[0].status !== 'pending') throw Object.assign(new Error('Pending request not found.'), { status: 404 });
    const d = r.rows[0];
    if (d.kind === 'deposit' && decision === 'approve') {
      await client.query('UPDATE users SET balance=balance+$1,has_deposit=true WHERE id=$2', [d.amount, d.user_id]);
      await client.query('INSERT INTO ledger_entries(user_id,request_id,entry_type,amount) VALUES($1,$2,\'deposit_credit\',$3)', [d.user_id,d.id,d.amount]);
    }
    if (d.kind === 'withdrawal' && decision === 'reject') {
      await client.query('UPDATE users SET balance=balance+$1 WHERE id=$2', [d.amount,d.user_id]);
      await client.query('INSERT INTO ledger_entries(user_id,request_id,entry_type,amount) VALUES($1,$2,\'withdrawal_refund\',$3)', [d.user_id,d.id,d.amount]);
    }
    await client.query('UPDATE financial_requests SET status=$1,decided_by=$2,decided_at=now() WHERE id=$3', [decision === 'approve' ? 'approved' : 'rejected',req.session.user.id,d.id]);
    await audit(client, req.session.user, `financial.${d.kind}.${decision}`, 'financial_request', d.id, { amount: d.amount, method: d.method });
    await client.query('COMMIT'); res.json({ ok: true });
  } catch (e) { await client.query('ROLLBACK'); res.status(e.status || 500).json({ error: e.message }); } finally { client.release(); }
});
app.get('/api/staff/audit', requireOwner, async (_req, res) => { const r = await q('SELECT created_at,actor_role,action,entity_type,entity_id,details FROM audit_events ORDER BY id DESC LIMIT 200'); res.json({ events: r.rows }); });
app.get('*', (req, res, next) => req.path.startsWith('/api/') ? res.status(404).json({ error: 'Not found.' }) : res.sendFile(path.join(__dirname, 'public/index.html')));
app.use((err, _req, res, _next) => { console.error(err); res.status(500).json({ error: 'Unexpected server error.' }); });

init().then(() => app.listen(Number(process.env.PORT || 3000), '0.0.0.0', () => console.log('Loving Hands app listening'))).catch(err => { console.error('Database initialization failed:', err); process.exit(1); });
process.on('SIGTERM', async () => { await pool.end(); process.exit(0); });
