'use strict';

const readline = require('node:readline');
const { Pool } = require('pg');

if (process.env.NODE_ENV !== 'production') {
  throw new Error('This account-role operation must be run from the production service shell.');
}
if (process.env.OTP_TEST_MODE === 'true') {
  throw new Error('Refusing to run while OTP_TEST_MODE is enabled.');
}
if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is required. Run this from the production service shell.');
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const ask = label => new Promise(resolve => rl.question(label, resolve));

(async () => {
  if (!process.stdin.isTTY) {
    throw new Error('An interactive production shell is required for this operation.');
  }

  const userIdInput = (await ask('Existing user ID: ')).trim();
  const name = (await ask('Exact account name: ')).trim();
  const email = (await ask('Exact account email: ')).trim().toLowerCase();
  if (!/^\d+$/.test(userIdInput) || !name || !/^\S+@\S+\.\S+$/.test(email)) {
    throw new Error('Invalid user ID, name, or email. No changes were made.');
  }

  const userId = Number(userIdInput);
  if (!Number.isSafeInteger(userId) || userId < 1) {
    throw new Error('Invalid user ID. No changes were made.');
  }
  const confirmation = await ask(`Type PROMOTE USER ${userId} TO OWNER to continue: `);
  if (confirmation !== `PROMOTE USER ${userId} TO OWNER`) {
    throw new Error('Confirmation did not match. No changes were made.');
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Use the same lock as the initial-owner trigger to prevent concurrent promotion/registration.
    await client.query('SELECT pg_advisory_xact_lock(20261201)');

    const existingOwners = await client.query("SELECT id FROM users WHERE role='owner' LIMIT 1");
    if (existingOwners.rowCount) {
      throw new Error('An Owner already exists. Promotion canceled to avoid creating an additional Owner.');
    }

    const account = await client.query(
      "SELECT id,name,email,role,suspended FROM users WHERE id=$1 FOR UPDATE",
      [userId],
    );
    const user = account.rows[0];
    if (!user || user.name !== name || user.email.toLowerCase() !== email || user.role !== 'customer' || user.suspended) {
      throw new Error('Account identity, role, or status did not match the expected active customer. No changes were made.');
    }

    await client.query("UPDATE users SET role='owner' WHERE id=$1 AND role='customer'", [userId]);
    await client.query(
      `INSERT INTO audit_events(actor_user_id,actor_role,action,entity_type,entity_id,details)
       VALUES(NULL,'system','account.role_promoted','user',$1,$2::jsonb)`,
      [String(userId), JSON.stringify({ previousRole: 'customer', newRole: 'owner', method: 'verified production shell operation' })],
    );
    await client.query('COMMIT');
    console.log(`Promoted verified account ${userId} to Owner. The original registration audit event was preserved.`);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
})()
  .catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    rl.close();
    await pool.end();
  });
