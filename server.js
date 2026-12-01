app.post('/api/auth/register', async (req, res) => {
  const name = String(req.body.name || '').trim();
  let email = String(req.body.email || '').trim().toLowerCase();
  const phone = normalizePhone(req.body.phone);
  const { password, recoveryPin, otp } = req.body;
  const isPlaceholderEmail = !email || String(email).endsWith('@lovinghands.com');
  if (!email) email = `${phone.replace(/^\+/, '')}@lovinghands.com`;
  if (!name || name.length > 120 || (!isPlaceholderEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) || phone.length < 8 || phone.length > 20 || !/^\+?[0-9]+$/.test(phone)) return res.status(400).json({ error: 'Enter your name, valid email and international-format phone number.' });
  if (typeof password !== 'string' || password.length < 12) return res.status(400).json({ error: 'Use a password of at least 12 characters.' });
  if (!/^\d{4}$/.test(String(recoveryPin || ''))) return res.status(400).json({ error: 'Recovery PIN must be exactly four digits.' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (!isPlaceholderEmail) {
      const otpRow = await client.query('SELECT * FROM email_otps WHERE email=$1 FOR UPDATE', [email]);
      if (!otpRow.rowCount || otpRow.rows[0].expires_at < new Date() || otpRow.rows[0].attempts >= 5 || otpRow.rows[0].code_hash !== digest(otp || '')) {
        if (otpRow.rowCount) await client.query('UPDATE email_otps SET attempts=attempts+1 WHERE email=$1', [email]);
        const failure = new Error('Invalid or expired email code.'); failure.status = 400; throw failure;
      }
    }
    let referrer = null;
    if (req.body.referralCode) {
      const referral = await client.query('SELECT id FROM users WHERE referral_code=$1 AND suspended=false', [String(req.body.referralCode).trim().toUpperCase()]);
      if (!referral.rowCount) { const failure = new Error('Referral code not found.'); failure.status = 400; throw failure; }
      referrer = referral.rows[0].id;
    }
    const user = await client.query('INSERT INTO users(name,email,phone,password_hash,recovery_pin_hash,referral_code,referred_by) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *', [name,email,phone,await hashSecret(password),await hashSecret(recoveryPin),newReferralCode(),referrer]);
    if (!isPlaceholderEmail) await client.query('DELETE FROM email_otps WHERE email=$1', [email]);
    await audit(client, { id: user.rows[0].id, role: 'customer' }, 'account.register', 'user', user.rows[0].id);
    await client.query('COMMIT');
    req.session.regenerate(error => { if (error) return res.status(500).json({ error: 'Could not create session.' }); req.session.user = { id: user.rows[0].id, role: 'customer' }; res.status(201).json({ user: safeUser(user.rows[0]) }); });
  } catch (error) { await client.query('ROLLBACK'); res.status(error.status || (error.code === '23505' ? 409 : 400)).json({ error: error.code === '23505' ? 'Email or phone already registered.' : error.message }); }
  finally { client.release(); }
});
