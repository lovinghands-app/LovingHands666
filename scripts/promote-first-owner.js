'use strict';

const { Pool } = require('pg');

// Promotion is opt-in through the exact account identity configured in the
// production service's private environment. It becomes a no-op once an Owner exists.
async function main() {
  if (process.env.OTP_TEST_MODE === 'true') {
    throw new Error('Refusing Owner promotion while OTP_TEST_MODE is enabled.');
  }

  const id = process.env.OWNER_PROMOTION_USER_ID;
  const name = String(process.env.OWNER_PROMOTION_NAME || '').trim();
  const email = String(process.env.OWNER_PROMOTION_EMAIL || '').trim().toLowerCase();
  if (!id && !name && !email) {
    console.log('Initial Owner promotion not configured; continuing startup.');
    return;
  }
  if (process.env.NODE_ENV !== 'production') {
    throw new Error('Initial Owner promotion is only allowed with NODE_ENV=production.');
  }
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is required for the configured Owner promotion.');
  }
  if (!/^\d+$/.test(id || '') || !name || !/^\S+@\S+\.\S+$/.test(email)) {
    throw new Error('Set OWNER_PROMOTION_USER_ID, OWNER_PROMOTION_NAME, and OWNER_PROMOTION_EMAIL to the exact account identity.');
  }

  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
  });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Serialize with the initial-owner registration trigger and other promotion attempts.
    await client.query('SELECT pg_advisory_xact_lock(20261201)');

    const owners = await client.query("SELECT id FROM users WHERE role='owner' LIMIT 1");
    if (owners.rowCount) {
      await client.query('COMMIT');
      console.log('An Owner already exists; initial promotion is disabled.');
      return;
    }

    const result = await client.query(
      'SELECT id,name,email,role,suspended FROM users WHERE id=$1 FOR UPDATE',
      [id],
    );
    const user = result.rows[0];
    if (!user || user.name !== name || user.email.toLowerCase() !== email || user.role !== 'customer' || user.suspended) {
      throw new Error('Account identity, role, or status did not match the configured active customer; no promotion was made.');
    }

    await client.query("UPDATE users SET role='owner' WHERE id=$1 AND role='customer'", [id]);
    await client.query(
      `INSERT INTO audit_events(actor_user_id,actor_role,action,entity_type,entity_id,details)
       VALUES(NULL,'system','account.role_promoted','user',$1,$2::jsonb)`,
      [String(id), JSON.stringify({ previousRole: 'customer', newRole: 'owner', method: 'approved production startup promotion' })],
    );
    await client.query('COMMIT');
    console.log(`Promoted verified account ${id} to Owner; original audit history was preserved.`);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch(error => {
  console.error('Initial Owner promotion failed:', error.message);
  process.exitCode = 1;
});
