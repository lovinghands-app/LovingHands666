const crypto = require('node:crypto');
const currencyMethods = ['EcoCash', 'Mukuru', 'Binance', 'SA eWallet', 'Cash Send', 'USDT_BEP20', 'USDT_TRC20'];
const withdrawalMethods = ['EcoCash', 'Mukuru', 'Bank', 'SA eWallet', 'Cash Send'];

function cents(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const input = String(value).trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(input)) return null;
  const [whole, fraction = ''] = input.split('.');
  const result = Number(whole) * 100 + Number((fraction + '00').slice(0, 2));
  return Number.isSafeInteger(result) ? result : null;
}
function money(value) { return (value / 100).toFixed(2); }
function isWithinWithdrawHours(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: process.env.BUSINESS_TIMEZONE || 'Africa/Harare', weekday: 'short', hour: '2-digit', hourCycle: 'h23' }).formatToParts(date);
  const local = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return !['Sat', 'Sun'].includes(local.weekday) && Number(local.hour) >= 10 && Number(local.hour) < 16;
}
const bad = (res, status, error) => res.status(status).json({ error });
async function hashSecret(value) {
  const salt = crypto.randomBytes(16);
  const key = await new Promise((resolve, reject) => crypto.scrypt(String(value), salt, 64, (err, result) => err ? reject(err) : resolve(result)));
  return `${salt.toString('hex')}:${key.toString('hex')}`;
}
function newReferralCode() { return crypto.randomBytes(5).toString('hex').toUpperCase(); }

module.exports = function registerCoreMoneyRoutes({ app, pool, requireAuth, staffOnly, audit }) {
  const ownerOnly = (req, res, next) => staffOnly(req, res, error => error ? next(error) : req.account.role !== 'owner' ? bad(res, 403, 'Owner access required.') : next());
  const staffRoles = ['owner', 'admin', 'agent'];
  app.get('/api/wallet', requireAuth, async (req, res) => {
    const [account, ledger, requests] = await Promise.all([
      pool.query('SELECT balance,has_deposit FROM users WHERE id=$1', [req.account.id]),
      pool.query('SELECT id,entry_type,amount,request_id,created_at FROM ledger_entries WHERE user_id=$1 ORDER BY id DESC LIMIT 100', [req.account.id]),
      pool.query('SELECT id,kind,amount,fee,method,transaction_reference,status,created_at,decided_at,reviewed_at FROM financial_requests WHERE user_id=$1 ORDER BY id DESC LIMIT 50', [req.account.id])
    ]);
    res.json({ balance: account.rows[0]?.balance || '0.00', hasDeposit: account.rows[0]?.has_deposit || false, ledger: ledger.rows, requests: requests.rows });
  });

  app.post('/api/deposits', requireAuth, async (req, res) => {
    const amountCents = cents(req.body.amount); const method = String(req.body.method || ''); const reference = String(req.body.transactionReference || '').trim();
    const proofImageUrl = String(req.body.proofImageUrl || '').trim();
    if (amountCents === null || amountCents < 500 || amountCents > 10000000) return bad(res, 400, 'Minimum deposit is $5.00; amount must have no more than two decimal places.');
    if (!currencyMethods.includes(method)) return bad(res, 400, 'Choose a supported deposit method.');
    if (reference.length < 3 || reference.length > 120) return bad(res, 400, 'Enter the payment proof or transaction reference.');
    if ((method === 'USDT_BEP20' || method === 'USDT_TRC20') && (!proofImageUrl || proofImageUrl.length < 10)) return bad(res, 400, 'For USDT, select BEP20 or TRC20 and upload screenshot proof.');
    try {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await client.query("INSERT INTO financial_requests(user_id,kind,amount,method,transaction_reference,status) VALUES($1,'deposit',$2,$3,$4,'pending') RETURNING id,kind,amount,status", [req.account.id, money(amountCents), method, reference]);
        await audit(client, req.account, 'financial.deposit.requested', 'financial_request', result.rows[0].id, { amount: money(amountCents), method, proofImageUrl: proofImageUrl || null });
        await client.query('COMMIT'); res.status(201).json({ request: result.rows[0], message: 'Deposit proof submitted for staff review. Funds are not credited until the Owner approves.' });
      } catch (error) { await client.query('ROLLBACK'); if (error.code === '23505') return bad(res, 409, 'This transaction reference has already been submitted.'); throw error; }
      finally { client.release(); }
    } catch (error) { console.error(error); res.status(500).json({ error: 'Could not submit deposit proof.' }); }
  });

  app.post('/api/withdrawals', requireAuth, async (req, res) => {
    const amountCents = cents(req.body.amount); const method = String(req.body.method || '');
    if (amountCents === null || amountCents < 250 || amountCents > 10000000) return bad(res, 400, 'Minimum withdrawal is $2.50; amount must have no more than two decimal places.');
    if (!withdrawalMethods.includes(method)) return bad(res, 400, 'Choose a supported withdrawal method.');
    if (!isWithinWithdrawHours()) return bad(res, 400, 'Withdrawal requests are accepted Monday-Friday, 10:00-16:00 Africa/Harare time.');
    const feeCents = Math.round(amountCents / 10); const payoutCents = amountCents - feeCents;
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const user = await client.query('SELECT balance,has_deposit FROM users WHERE id=$1 FOR UPDATE', [req.account.id]);
      if (!user.rowCount || !user.rows[0].has_deposit) { const error = new Error('An approved deposit is required before withdrawing.'); error.status = 400; throw error; }
      const availableCents = cents(user.rows[0].balance);
      if (availableCents === null || availableCents < amountCents) { const error = new Error('Insufficient available balance.'); error.status = 400; throw error; }
      const request = await client.query("INSERT INTO financial_requests(user_id,kind,amount,fee,method,status) VALUES($1,'withdrawal',$2,$3,$4,'pending') RETURNING id,kind,amount,fee,method,status", [req.account.id, money(amountCents), money(feeCents), method]);
      await client.query("INSERT INTO ledger_entries(user_id,request_id,entry_type,amount) VALUES($1,$2,'withdrawal_hold',$3)", [req.account.id, request.rows[0].id, money(-amountCents)]);
      await audit(client, req.account, 'financial.withdrawal.requested', 'financial_request', request.rows[0].id, { amount: money(amountCents), fee: money(feeCents), payout: money(payoutCents), method });
      await client.query('COMMIT'); res.status(201).json({ request: { ...request.rows[0], payout: money(payoutCents) }, message: 'Withdrawal request recorded for Owner review.' });
    } catch (error) { await client.query('ROLLBACK'); res.status(error.status || 500).json({ error: error.status ? error.message : 'Could not submit withdrawal request.' }); }
    finally { client.release(); }
  });

  app.get('/api/requests', staffOnly, async (req, res) => {
    const result = await pool.query("SELECT fr.id,fr.kind,fr.amount,fr.fee,fr.method,fr.transaction_reference,fr.status,fr.created_at,fr.reviewed_at,u.id AS customer_id,u.name,u.phone,u.email FROM financial_requests fr JOIN users u ON u.id=fr.user_id WHERE fr.status IN ('pending','agent_reviewed') ORDER BY fr.created_at");
    res.json({ requests: result.rows.map(row => ({ ...row, payout: row.kind === 'withdrawal' ? money(cents(row.amount) - cents(row.fee)) : null })) });
  });

  // Agents/Admins may attest that deposit evidence was checked; only Owner can decide or credit funds.
  app.post('/api/requests/:id/review', staffOnly, async (req, res) => {
    if (!['agent', 'admin'].includes(req.account.role)) return bad(res, 403, 'Agent review access required.');
    if (!/^\d+$/.test(String(req.params.id))) return bad(res, 400, 'Invalid request identifier.');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query("SELECT * FROM financial_requests WHERE id=$1 AND kind='deposit' FOR UPDATE", [req.params.id]);
      if (!result.rowCount || result.rows[0].status !== 'pending') { const error = new Error('Pending deposit review not found.'); error.status = 404; throw error; }
      await client.query("UPDATE financial_requests SET status='agent_reviewed',reviewed_by=$1,reviewed_at=now() WHERE id=$2", [req.account.id, result.rows[0].id]);
      await audit(client, req.account, 'financial.deposit.proof_submitted_to_owner', 'financial_request', result.rows[0].id, { userId: result.rows[0].user_id });
      await client.query('COMMIT'); res.json({ ok: true, status: 'agent_reviewed' });
    } catch (error) { await client.query('ROLLBACK'); res.status(error.status || 500).json({ error: error.status ? error.message : 'Could not submit proof to Owner.' }); }
    finally { client.release(); }
  });

  app.post('/api/requests/:id/decision', staffOnly, async (req, res) => {
    if (req.account.role !== 'owner') return bad(res, 403, 'Only the Owner can give final approval or rejection.');
    if (!/^\d+$/.test(String(req.params.id))) return bad(res, 400, 'Invalid request identifier.');
    const decision = String(req.body.decision || '');
    if (!['approve', 'reject'].includes(decision)) return bad(res, 400, 'Decision must be approve or reject.');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query('SELECT * FROM financial_requests WHERE id=$1 FOR UPDATE', [req.params.id]);
      if (!result.rowCount) { const error = new Error('Request not found.'); error.status = 404; throw error; }
      const request = result.rows[0];
      if (request.kind === 'deposit' && request.status !== 'agent_reviewed') { const error = new Error('An Agent must submit checked deposit proof to the Owner before a final decision.'); error.status = 409; throw error; }
      if (request.kind === 'withdrawal' && request.status !== 'pending') { const error = new Error('Pending withdrawal not found.'); error.status = 404; throw error; }
      if (request.kind === 'deposit' && decision === 'approve') {
        const userRow = await client.query('SELECT id, has_deposit, referred_by FROM users WHERE id=$1 FOR UPDATE', [request.user_id]);
        const wasFirstDeposit = userRow.rowCount && !userRow.rows[0].has_deposit;
        await client.query("INSERT INTO ledger_entries(user_id,request_id,entry_type,amount) VALUES($1,$2,'deposit_credit',$3)", [request.user_id, request.id, request.amount]);
        await client.query('UPDATE users SET has_deposit=true WHERE id=$1', [request.user_id]);
        if (wasFirstDeposit && userRow.rows[0].referred_by) {
          const lockCheck = await client.query("SELECT id FROM ledger_entries WHERE request_id=$1 AND entry_type='referral_commission' LIMIT 1", [request.id]);
          if (!lockCheck.rowCount) {
            const rates = [0.07, 0.03, 0.01];
            let currentReferrerId = userRow.rows[0].referred_by;
            for (let i = 0; i < 3; i++) {
              if (!currentReferrerId) break;
              const refRow = await client.query('SELECT id, referred_by FROM users WHERE id=$1 FOR UPDATE', [currentReferrerId]);
              if (!refRow.rowCount) break;
              const commissionCents = Math.round(cents(request.amount) * rates[i]);
              if (commissionCents > 0) {
                await client.query("INSERT INTO ledger_entries(user_id,request_id,entry_type,amount) VALUES($1,$2,'referral_commission',$3)", [currentReferrerId, request.id, money(commissionCents)]);
              }
              currentReferrerId = refRow.rows[0].referred_by;
            }
          }
        }
      } else if (request.kind === 'withdrawal' && decision === 'reject') {
        await client.query("INSERT INTO ledger_entries(user_id,request_id,entry_type,amount) VALUES($1,$2,'withdrawal_refund',$3)", [request.user_id, request.id, request.amount]);
      } else if (request.kind === 'withdrawal' && decision === 'approve') {
        await client.query("INSERT INTO ledger_entries(user_id,request_id,entry_type,amount) VALUES($1,$2,'withdrawal_settlement',0)", [request.user_id, request.id]);
      }
      const status = decision === 'approve' ? 'approved' : 'rejected';
      await client.query('UPDATE financial_requests SET status=$1,decided_by=$2,decided_at=now() WHERE id=$3', [status, req.account.id, request.id]);
      await audit(client, req.account, `financial.${request.kind}.${decision}`, 'financial_request', request.id, { userId: request.user_id, amount: request.amount, fee: request.fee, method: request.method });
      await client.query('COMMIT'); res.json({ ok: true, status });
    } catch (error) { await client.query('ROLLBACK'); res.status(error.status || 500).json({ error: error.status ? error.message : 'Could not record Owner decision.' }); }
    finally { client.release(); }
  });

  // 1. BUY LEVEL - ATOMIC
  app.post('/api/levels/buy', requireAuth, async (req, res) => {
    const levelId = String(req.body.levelId || '');
    const priceCents = cents(req.body.price);
    const allowedLevels = ['LH1', 'LH2', 'LH3'];
    if (!allowedLevels.includes(levelId)) return bad(res, 400, 'Invalid level.');
    if (priceCents === null || priceCents <= 0) return bad(res, 400, 'Invalid price.');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const userRow = await client.query('SELECT id, balance, current_level FROM users WHERE id=$1 FOR UPDATE', [req.account.id]);
      if (!userRow.rowCount) { const e = new Error('User not found.'); e.status = 404; throw e; }
      const user = userRow.rows[0];
      if (user.current_level === levelId) { const e = new Error('Level already owned.'); e.status = 409; throw e; }
      const availableCents = cents(user.balance);
      if (availableCents === null || availableCents < priceCents) { const e = new Error('Insufficient balance.'); e.status = 400; throw e; }
      const newBalanceCents = availableCents - priceCents;
      await client.query('UPDATE users SET balance=$1, current_level=$2 WHERE id=$3', [money(newBalanceCents), levelId, req.account.id]);
      await client.query("INSERT INTO ledger_entries(user_id,request_id,entry_type,amount) VALUES($1,NULL,'level_buy',$2)", [req.account.id, money(-priceCents)]);
      await audit(client, req.account, 'level.bought', 'user', req.account.id, { levelId, price: money(priceCents) });
      await client.query('COMMIT');
      res.json({ ok: true, levelId, newBalance: money(newBalanceCents) });
    } catch (error) { await client.query('ROLLBACK'); res.status(error.status || 500).json({ error: error.status ? error.message : 'Could not buy level.' }); }
    finally { client.release(); }
  });

  app.get('/api/staff/users', ownerOnly, async (_req, res) => {
    const result = await pool.query("SELECT id,name,email,phone,role,suspended,created_at FROM users WHERE role IN ('agent','admin') ORDER BY created_at,id");
    res.json({ users: result.rows });
  });
  app.post('/api/staff/users', ownerOnly, async (req, res) => {
    const name = String(req.body.name || '').trim(); const email = String(req.body.email || '').trim().toLowerCase(); const phone = String(req.body.phone || '').replace(/[\s()-]/g, '');
    const password = String(req.body.password || ''); const role = String(req.body.role || 'agent');
    if (!name || name.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^\+?[0-9]{8,20}$/.test(phone) || password.length < 12 || !['agent','admin'].includes(role)) return bad(res, 400, 'Provide a name, valid email and phone, a password of at least 12 characters, and role Agent or Admin.');
    try {
      const result = await pool.query('INSERT INTO users(name,email,phone,password_hash,recovery_pin_hash,referral_code,role,must_change_password) VALUES($1,$2,$3,$4,$5,$6,$7,true) RETURNING id,name,email,phone,role,suspended,created_at', [name,email,phone,await hashSecret(password),await hashSecret(crypto.randomBytes(32).toString('hex')),newReferralCode(),role]);
      await audit(pool, req.account, 'staff.created', 'user', result.rows[0].id, { role });
      res.status(201).json({ user: result.rows[0] });
    } catch (error) { res.status(error.code === '23505' ? 409 : 500).json({ error: error.code === '23505' ? 'Email or phone already belongs to an account.' : 'Could not create staff account.' }); }
  });
  app.post('/api/staff/users/:id/:action', ownerOnly, async (req, res) => {
    if (!/^\d+$/.test(String(req.params.id)) || !['disable','enable'].includes(req.params.action)) return bad(res, 400, 'Invalid staff action.');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query("SELECT id,role,suspended FROM users WHERE id=$1 AND role IN ('agent','admin') FOR UPDATE", [req.params.id]);
      if (!result.rowCount) { const error = new Error('Agent or Admin account not found.'); error.status = 404; throw error; }
      const disabled = req.params.action === 'disable';
      await client.query('UPDATE users SET suspended=$1 WHERE id=$2', [disabled, result.rows[0].id]);
      await audit(client, req.account, `staff.${req.params.action}d`, 'user', result.rows[0].id, { role: result.rows[0].role });
      await client.query('COMMIT'); res.json({ ok: true, suspended: disabled });
    } catch (error) { await client.query('ROLLBACK'); res.status(error.status || 500).json({ error: error.status ? error.message : 'Could not update staff account.' }); }
    finally { client.release(); }
  });
};

module.exports.cents = cents;
module.exports.isWithinWithdrawHours = isWithinWithdrawHours;
