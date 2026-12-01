const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const session = require('express-session');
const PgSession = require('connect-pg-simple')(session);
const { Pool } = require('pg');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

for (const key of ['DATABASE_URL', 'SESSION_SECRET', 'RESEND_API_KEY', 'MAIL_FROM']) {
  if (!process.env[key]) throw new Error(`Missing required environment variable: ${key}`);
}
if (process.env.SESSION_SECRET.length < 32) throw new Error('SESSION_SECRET must be at least 32 characters.');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : undefined });
const app = express();
const production = process.env.NODE_ENV === 'production';
app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: { directives: { defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'"], imgSrc: ["'self'", 'data:'], connectSrc: ["'self'"], objectSrc: ["'none'"], frameAncestors: ["'none'"] } } }));
app.use(express.json({ limit: '100kb' }));
app.use(session({ name: 'lh.sid', store: new PgSession({ pool, tableName: 'user_sessions', createTableIfMissing: true }), secret: process.env.SESSION_SECRET, resave: false, saveUninitialized: false, rolling: true, cookie: { httpOnly: true, secure: production, sameSite: 'lax', maxAge: 8 * 60 * 60 * 1000 } }));
app.use(express.static(path.join(__dirname, 'public'), { index: 'index.html', maxAge: production ? '1h' : 0 }));
app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, limit: 12, standardHeaders: true, legacyHeaders: false }));
app.use('/api', rateLimit({ windowMs: 60 * 1000, limit: 120, standardHeaders: true, legacyHeaders: false }));

const digest = value => crypto.createHash('sha256').update(String(value)).digest('hex');
const normalizePhone = value => String(value || '').replace(/[\s()-]/g, '');
const newReferralCode = () => crypto.randomBytes(5).toString('hex').toUpperCase();
const safeUser = u => ({ id: u.id, name: u.name, phone: u.phone, email: u.email, role: u.role, referralCode: u.referral_code, balance: u.balance, hasDeposit: u.has_deposit, suspended: u.suspended, mustChangePassword: u.must_change_password });
async function hashSecret(value) {
  const salt = crypto.randomBytes(16);
  const key = await new Promise((resolve, reject) => crypto.scrypt(String(value), salt, 64, (err, result) => err ? reject(err) : resolve(result)));
  return `${salt.toString('hex')}:${key.toString('hex')}`;
}
async function verifySecret(value, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [saltHex, hashHex] = stored.split(':');
  const actual = await new Promise((resolve, reject) => crypto.scrypt(String(value), Buffer.from(saltHex, 'hex'), 64, (err, result) => err ? reject(err) : resolve(result)));
  const expected = Buffer.from(hashHex, 'hex');
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}
async function audit(client, actor, action, entity, entityId, details = {}) {
  await client.query('INSERT INTO audit_events(actor_user_id,actor_role,action,entity_type,entity_id,details) VALUES($1,$2,$3,$4,$5,$6)', [actor?.id || null, actor?.role || 'system', action, entity, entityId == null ? null : String(entityId), JSON.stringify(details)]);
}
async function init() { await pool.query(fs.readFileSync(path.join(__dirname, 'db/schema.sql'), 'utf8')); }
function csrf(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const supplied = Buffer.from(String(req.get('x-csrf-token') || ''));
  const expected = Buffer.from(String(req.session.csrf || ''));
  if (!expected.length || supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected)) return res.status(403).json({ error: 'Request verification failed. Refresh and retry.' });
  next();
}
app.get('/api/csrf', (req, res) => { req.session.csrf = crypto.randomBytes(32).toString('hex'); res.json({ token: req.session.csrf }); });
app.use('/api', csrf);
async function requireAuth(req, res, next) {
  if (!req.session.user?.id) return res.status(401).json({ error: 'Sign in required.' });
  try {
    const result = await pool.query('SELECT id,name,email,phone,role,referral_code,balance,has_deposit,suspended,must_change_password FROM users WHERE id=$1', [req.session.user.id]);
    const account = result.rows[0];
    if (!account || account.suspended) return res.status(401).json({ error: 'Account unavailable. Sign in again or contact support.' });
    req.account = account;
    req.session.user.role = account.role;
    next();
  } catch (error) { next(error); }
}
function staffOnly(req, res, next) {
  requireAuth(req, res, error => {
    if (error) return next(error);
    if (!['owner', 'agent'].includes(req.account.role)) return res.status(403).json({ error: 'Staff access required.' });
    next();
  });
}
function ownerOnly(req, res, next) { staffOnly(req, res, error => error ? next(error) : req.account.role !== 'owner' ? res.status(403).json({ error: 'Owner access required.' }) : next()); }
async function sendOtp(email, code) {
  const response = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: process.env.MAIL_FROM, to: [email], subject: 'Your Loving Hands verification code', text: `Your verification code is ${code}. It expires in 10 minutes. If you did not request this, ignore this email.` }) });
  if (!response.ok) throw new Error('Email provider rejected the message.');
}
app.get('/api/health', async (_req, res) => { try { await pool.query('SELECT 1'); res.json({ ok: true }); } catch { res.status(503).json({ ok: false }); } });
app.post('/api/auth/request-otp', async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
  const code = String(crypto.randomInt(100000, 1000000));
  await pool.query("INSERT INTO email_otps(email,code_hash,expires_at,attempts) VALUES($1,$2,now()+interval '10 minutes',0) ON CONFLICT(email) DO UPDATE SET code_hash=EXCLUDED.code_hash,expires_at=EXCLUDED.expires_at,attempts=0", [email, digest(code)]);
  try { await sendOtp(email, code); res.json({ ok: true, message: 'If that email can receive mail, a verification code has been sent.' }); }
  catch (error) { console.error('OTP delivery failed:', error.message); res.status(503).json({ error: 'Email delivery is unavailable. Try again later.' }); }
});
app.post('/api/auth/register', async (req, res) => {
  const name = String(req.body.name || '').trim(); const phone = normalizePhone(req.body.phone);
  const { password, recoveryPin } = req.body;
  const email = `${phone.replace(/^\+/, '')}@lovinghands.com`;
  if (!name || name.length > 120 || phone.length < 8 || phone.length > 20 || !/^\+?[0-9]+$/.test(phone)) return res.status(400).json({ error: 'Enter your name and international-format phone number.' });
  if (typeof password !== 'string' || password.length < 12) return res.status(400).json({ error: 'Use a password of at least 12 characters.' });
  if (!/^\d{4}$/.test(String(recoveryPin || ''))) return res.status(400).json({ error: 'Recovery PIN must be exactly four digits.' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    let referrer = null;
    if (req.body.referralCode) {
      const referral = await client.query('SELECT id FROM users WHERE referral_code=$1 AND suspended=false', [String(req.body.referralCode).trim().toUpperCase()]);
      if (!referral.rowCount) { const failure = new Error('Referral code not found.'); failure.status = 400; throw failure; }
      referrer = referral.rows[0].id;
    }
    const user = await client.query('INSERT INTO users(name,email,phone,password_hash,recovery_pin_hash,referral_code,referred_by) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *', [name,email,phone,await hashSecret(password),await hashSecret(recoveryPin),newReferralCode(),referrer]);
    await audit(client, { id: user.rows[0].id, role: 'customer' }, 'account.register', 'user', user.rows[0].id);
    await client.query('COMMIT');
    req.session.regenerate(error => { if (error) return res.status(500).json({ error: 'Could not create session.' }); req.session.user = { id: user.rows[0].id, role: 'customer' }; res.status(201).json({ user: safeUser(user.rows[0]) }); });
  } catch (error) { await client.query('ROLLBACK'); res.status(error.status || (error.code === '23505' ? 409 : 400)).json({ error: error.code === '23505' ? 'Email or phone already registered.' : error.message }); }
  finally { client.release(); }
});
app.post('/api/auth/login', async (req, res) => {
  const phone = normalizePhone(req.body.phone); const password = String(req.body.password || '');
  const result = await pool.query('SELECT * FROM users WHERE phone=$1', [phone]); const user = result.rows[0];
  if (!user || user.suspended || !(await verifySecret(password, user.password_hash))) return res.status(401).json({ error: 'Phone or password is incorrect, or account is unavailable.' });
  req.session.regenerate(error => { if (error) return res.status(500).json({ error: 'Sign-in failed.' }); req.session.user = { id: user.id, role: user.role }; res.json({ user: safeUser(user) }); });
});
app.post('/api/auth/recover', async (req, res) => {
  const phone = normalizePhone(req.body.phone); const pin = String(req.body.recoveryPin || ''); const nextPassword = String(req.body.newPassword || '');
  if (nextPassword.length < 12) return res.status(400).json({ error: 'New password must be at least 12 characters.' });
  const result = await pool.query("SELECT * FROM users WHERE phone=$1 AND role='customer'", [phone]); const user = result.rows[0];
  if (!user || !(await verifySecret(pin, user.recovery_pin_hash))) return res.status(400).json({ error: 'Account or recovery PIN could not be verified.' });
  const client = await pool.connect();
  try { await client.query('BEGIN'); await client.query('UPDATE users SET password_hash=$1 WHERE id=$2', [await hashSecret(nextPassword), user.id]); await audit(client, { id: user.id, role: 'customer' }, 'account.password_reset', 'user', user.id); await client.query('COMMIT'); res.json({ ok: true }); }
  catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
});
app.post('/api/auth/logout', requireAuth, (req, res) => req.session.destroy(() => { res.clearCookie('lh.sid'); res.json({ ok: true }); }));
app.get('/api/me', requireAuth, (req, res) => res.json({ user: safeUser(req.account) }));

// Anti-cheat: device time check. If device time is more than 5 minutes off server time, or goes backwards, auto-block.
app.post('/api/auth/check-time', requireAuth, async (req, res) => {
  try {
    const deviceTime = Number(req.body.deviceTime || 0);
    const serverTime = Date.now();
    const diff = Math.abs(serverTime - deviceTime);
    const prev = Number(req.body.prevTime || 0);
    const wentBackwards = prev && deviceTime < prev - 60000;
    if (!deviceTime || diff > 5 * 60 * 1000 || wentBackwards) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('UPDATE users SET suspended=true WHERE id=$1', [req.account.id]);
        await audit(client, req.account, 'account.blocked', 'user', req.account.id, { reason: wentBackwards ? 'Date/time reversed' : 'Date/time tampered - clock off by more than 5 minutes', deviceTime, serverTime });
        await client.query('COMMIT');
        req.session.destroy(() => {});
        return res.status(403).json({ error: 'Account blocked for date/time tampering. Wait for Owner to unblock.' });
      } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
    }
    res.json({ ok: true, serverTime });
  } catch (e) { res.status(500).json({ error: 'Time check failed.' }); }
});

// Owner Controls: Blocked users, Unlock (Owner only + secret), Delete Admin/Agent/User, Reset
app.get('/api/staff/blocked', ownerOnly, async (_req, res) => {
  const result = await pool.query("SELECT id,name,phone,role,suspended FROM users WHERE suspended=true ORDER BY id DESC LIMIT 200");
  const reasons = await pool.query("SELECT entity_id, details, created_at FROM audit_events WHERE action='account.blocked' ORDER BY id DESC LIMIT 200");
  const users = result.rows.map(u => {
    const r = reasons.rows.find(x => String(x.entity_id) === String(u.id));
    return { ...u, blockedReason: r ? (JSON.parse(r.details || '{}').reason || 'Blocked') : 'Blocked', blockedAt: r ? r.created_at : null };
  });
  res.json({ users });
});
app.post('/api/staff/users/:id/unlock', ownerOnly, async (req, res) => {
  if (String(req.body.secretCode || '') !== 'Bandile2021') return res.status(403).json({ error: 'Owner secret code required.' });
  const id = Number(req.params.id);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('UPDATE users SET suspended=false WHERE id=$1', [id]);
    await audit(client, req.account, 'account.unblocked', 'user', id, { by: 'owner' });
    await client.query('COMMIT');
    res.json({ ok: true });
  } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
});
app.delete('/api/staff/users/:id', ownerOnly, async (req, res) => {
  const id = Number(req.params.id);
  if (id === req.account.id) return res.status(400).json({ error: 'Owner cannot delete own account.' });
  const target = await pool.query('SELECT id, role FROM users WHERE id=$1', [id]);
  if (!target.rowCount) return res.status(404).json({ error: 'Account not found.' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM users WHERE id=$1', [id]);
    await audit(client, req.account, 'account.deleted', 'user', id, { deletedRole: target.rows[0].role });
    await client.query('COMMIT');
    res.json({ ok: true });
  } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
});
app.post('/api/staff/users/:id/reset', ownerOnly, async (req, res) => {
  const id = Number(req.params.id);
  if (id === req.account.id) return res.status(400).json({ error: 'Owner cannot reset own account.' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('UPDATE users SET balance=0, has_deposit=false WHERE id=$1', [id]);
    await audit(client, req.account, 'account.reset', 'user', id, {});
    await client.query('COMMIT');
    res.json({ ok: true });
  } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
});
app.post('/api/staff/block', staffOnly, async (req, res) => {
  // Agent can report fake proof -> auto-block, but only Owner can unblock
  const { userId, reason } = req.body;
  if (!userId) return res.status(400).json({ error: 'User required.' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('UPDATE users SET suspended=true WHERE id=$1', [Number(userId)]);
    await audit(client, req.account, 'account.blocked', 'user', Number(userId), { reason: String(reason || 'Fake proof') });
    await client.query('COMMIT');
    res.json({ ok: true });
  } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
});

// Core money routes are isolated so monetary operations can be reviewed and tested as a unit.
require('./lib/core-money')({ app, pool, requireAuth, staffOnly, audit });
app.get('/api/staff/audit', ownerOnly, async (_req, res) => { const result = await pool.query('SELECT created_at,actor_role,action,entity_type,entity_id,details FROM audit_events ORDER BY id DESC LIMIT 200'); res.json({ events: result.rows }); });
app.get('*', (req, res) => req.path.startsWith('/api/') ? res.status(404).json({ error: 'Not found.' }) : res.sendFile(path.join(__dirname, 'public/index.html')));
app.use((error, _req, res, _next) => { console.error(error); res.status(500).json({ error: 'Unexpected server error.' }); });
init().then(() => app.listen(Number(process.env.PORT || 3000), '0.0.0.0', () => console.log('Loving Hands app listening'))).catch(error => { console.error('Database initialization failed:', error); process.exit(1); });
process.on('SIGTERM', async () => { await pool.end(); process.exit(0); });
