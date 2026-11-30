const readline = require('node:readline');
const crypto = require('node:crypto');
const { Pool } = require('pg');

const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : undefined });
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
function ask(label) { return new Promise(resolve => rl.question(label, resolve)); }
function secret(label) {
  return new Promise(resolve => {
    process.stdout.write(label);
    if (!process.stdin.isTTY) return rl.question('', resolve);
    let value = ''; const stdin = process.stdin; stdin.setRawMode(true); stdin.resume();
    const done = () => { stdin.setRawMode(false); stdin.pause(); process.stdout.write('\n'); resolve(value); };
    stdin.on('data', function onData(key) { const s = key.toString(); if (s === '\u0003') process.exit(1); if (s === '\r' || s === '\n') { stdin.removeListener('data', onData); done(); } else if (s === '\u007f') value = value.slice(0, -1); else value += s; });
  });
}
function hash(value) { const salt = crypto.randomBytes(16); return new Promise((resolve, reject) => crypto.scrypt(value, salt, 64, (e, key) => e ? reject(e) : resolve(`${salt.toString('hex')}:${key.toString('hex')}`)); }
(async () => {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required. Run this from the Render Shell.');
  const count = await pool.query("SELECT count(*)::int AS n FROM users WHERE role='owner'");
  if (count.rows[0].n) throw new Error('An owner already exists. This bootstrap can only create the first owner.');
  const name = (await ask('Owner full name: ')).trim();
  const email = (await ask('Owner email: ')).trim().toLowerCase();
  const phone = (await ask('Owner phone (international format, e.g. +263...): ')).trim();
  const password = await secret('Owner password (minimum 16 characters, input hidden): ');
  const pin = await secret('Recovery PIN (4 digits, input hidden): ');
  if (!name || !/^\S+@\S+\.\S+$/.test(email) || !/^\+?[0-9]{8,20}$/.test(phone) || password.length < 16 || !/^\d{4}$/.test(pin)) throw new Error('Invalid input. Password must be at least 16 characters; PIN must be exactly four digits.');
  const code = crypto.randomBytes(5).toString('hex').toUpperCase();
  const result = await pool.query('INSERT INTO users(name,email,phone,password_hash,recovery_pin_hash,referral_code,role) VALUES($1,$2,$3,$4,$5,$6,\'owner\') RETURNING id', [name,email,phone,await hash(password),await hash(pin),code]);
  console.log(`Created first Owner account (user ID ${result.rows[0].id}). Save credentials in a password manager and enable MFA before public launch.`);
})().catch(err => { console.error(err.message); process.exitCode = 1; }).finally(async () => { rl.close(); await pool.end(); });
