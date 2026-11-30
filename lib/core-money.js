const currencyMethods = ['EcoCash', 'Mukuru', 'Binance', 'SA eWallet', 'Cash Send'];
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

module.exports = function registerCoreMoneyRoutes({ app, pool, requireAuth, staffOnly, audit }) {
  // All amounts are accepted in cents precision and monetary writes are transactionally tied to ledger entries.
  app.get('/api/wallet', requireAuth, async (req, res) => {
    const [account, ledger, requests] = await Promise.all([
      pool.query('SELECT balance,has_deposit FROM users WHERE id=$1', [req.account.id]),
      pool.query('SELECT id,entry_type,amount,request_id,created_at FROM ledger_entries WHERE user_id=$1 ORDER BY id DESC LIMIT 100', [req.account.id]),
      pool.query('SELECT id,kind,amount,fee,method,transaction_reference,status,created_at,decided_at FROM financial_requests WHERE user_id=$1 ORDER BY id DESC LIMIT 50', [req.account.id])
    ]);
    res.json({ balance: account.rows[0]?.balance || '0.00', hasDeposit: account.rows[0]?.has_deposit || false, ledger: ledger.rows, requests: requests.rows });
  });

  app.post('/api/deposits', requireAuth, async (req, res) => {
    const amountCents = cents(req.body.amount); const method = String(req.body.method || ''); const reference = String(req.body.transactionReference || '').trim();
    if (amountCents === null || amountCents < 500 || amountCents > 10000000) return bad(res, 400, 'Minimum deposit is $5.00; amount must have no more than two decimal places.');
    if (!currencyMethods.includes(method)) return bad(res, 400, 'Choose a supported deposit method.');
    if (reference.length < 3 || reference.length > 120) return bad(res, 400, 'Enter a valid payment transaction reference.');
    try {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await client.query("INSERT INTO financial_requests(user_id,kind,amount,method,transaction_reference,status) VALUES($1,'deposit',$2,$3,$4,'pending') RETURNING id,kind,amount,method,transaction_reference,status,created_at", [req.account.id, money(amountCents), method, reference]);
        await audit(client, req.account, 'financial.deposit.requested', 'financial_request', result.rows[0].id, { amount: money(amountCents), method });
        await client.query('COMMIT'); res.status(201).json({ request: result.rows[0], message: 'Deposit request submitted for staff review. Funds are credited only after approval.' });
      } catch (error) { await client.query('ROLLBACK'); if (error.code === '23505') return bad(res, 409, 'This transaction reference has already been submitted.'); throw error; }
      finally { client.release(); }
    } catch (error) { console.error(error); res.status(500).json({ error: 'Could not submit deposit request.' }); }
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
      const request = await client.query("INSERT INTO financial_requests(user_id,kind,amount,fee,method,status) VALUES($1,'withdrawal',$2,$3,$4,'pending') RETURNING id,kind,amount,fee,method,status,created_at", [req.account.id, money(amountCents), money(feeCents), method]);
      await client.query("INSERT INTO ledger_entries(user_id,request_id,entry_type,amount) VALUES($1,$2,'withdrawal_hold',$3)", [req.account.id, request.rows[0].id, money(-amountCents)]);
      await audit(client, req.account, 'financial.withdrawal.requested', 'financial_request', request.rows[0].id, { amount: money(amountCents), fee: money(feeCents), payout: money(payoutCents), method });
      await client.query('COMMIT');
      res.status(201).json({ request: { ...request.rows[0], payout: money(payoutCents) }, message: `Withdrawal held for staff review. Fee: $${money(feeCents)}; payout after approval: $${money(payoutCents)}.` });
    } catch (error) { await client.query('ROLLBACK'); res.status(error.status || 500).json({ error: error.status ? error.message : 'Could not submit withdrawal request.' }); }
    finally { client.release(); }
  });

  app.get('/api/requests', staffOnly, async (_req, res) => {
    const result = await pool.query("SELECT fr.id,fr.kind,fr.amount,fr.fee,fr.method,fr.transaction_reference,fr.status,fr.created_at,u.id AS customer_id,u.name,u.phone,u.email FROM financial_requests fr JOIN users u ON u.id=fr.user_id WHERE fr.status='pending' ORDER BY fr.created_at,fr.id");
    res.json({ requests: result.rows.map(row => ({ ...row, payout: row.kind === 'withdrawal' ? money(cents(row.amount) - cents(row.fee)) : null })) });
  });

  app.post('/api/requests/:id/decision', staffOnly, async (req, res) => {
    if (!/^\d+$/.test(String(req.params.id))) return bad(res, 400, 'Invalid request identifier.');
    const decision = String(req.body.decision || '');
    if (!['approve', 'reject'].includes(decision)) return bad(res, 400, 'Decision must be approve or reject.');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query('SELECT * FROM financial_requests WHERE id=$1 FOR UPDATE', [req.params.id]);
      if (!result.rowCount || result.rows[0].status !== 'pending') { const error = new Error('Pending request not found.'); error.status = 404; throw error; }
      const request = result.rows[0];
      if (request.kind === 'deposit' && decision === 'approve') {
        await client.query("INSERT INTO ledger_entries(user_id,request_id,entry_type,amount) VALUES($1,$2,'deposit_credit',$3)", [request.user_id, request.id, request.amount]);
        await client.query('UPDATE users SET has_deposit=true WHERE id=$1', [request.user_id]);
      } else if (request.kind === 'withdrawal' && decision === 'reject') {
        await client.query("INSERT INTO ledger_entries(user_id,request_id,entry_type,amount) VALUES($1,$2,'withdrawal_refund',$3)", [request.user_id, request.id, request.amount]);
      } else if (request.kind === 'withdrawal' && decision === 'approve') {
        // The funds were already held on submission; this zero-value ledger row records settlement without debiting twice.
        await client.query("INSERT INTO ledger_entries(user_id,request_id,entry_type,amount) VALUES($1,$2,'withdrawal_settlement',0)", [request.user_id, request.id]);
      }
      const status = decision === 'approve' ? 'approved' : 'rejected';
      await client.query('UPDATE financial_requests SET status=$1,decided_by=$2,decided_at=now() WHERE id=$3', [status, req.account.id, request.id]);
      await audit(client, req.account, `financial.${request.kind}.${decision}`, 'financial_request', request.id, { userId: request.user_id, amount: request.amount, fee: request.fee, method: request.method });
      await client.query('COMMIT'); res.json({ ok: true, status });
    } catch (error) { await client.query('ROLLBACK'); res.status(error.status || 500).json({ error: error.status ? error.message : 'Could not record staff decision.' }); }
    finally { client.release(); }
  });
};

module.exports.cents = cents;
module.exports.isWithinWithdrawHours = isWithinWithdrawHours;
