// Scrambles every password still kept as typed (owner asked 2026-10-14: passwords were stored as plain text).
//   npm run hash-passwords
// Run it once on each system, after a backup of the database: it cannot be undone, the backup is the way back.
// Nobody's password changes - each account signs in with the same password as before. Passwords that are already
// scrambled are left alone, so running it again does nothing.
const path = require('path');
const passwords = require('../passwords');

async function run() {
  require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
  const connection = await require('../database').openConnection(); // (the database file: data/hr.sqlite, or .env DB_FILE)
  try {
    const [rows] = await connection.query('SELECT id, password FROM users');
    // (a new account's one-time password, "first:...", is already scrambled inside - first-password.js)
    const plain = rows.filter((row) => row.password && !passwords.isHashed(row.password) && !String(row.password).startsWith('first:'));
    for (const row of plain) await connection.query('UPDATE users SET password = ? WHERE id = ? AND password = ?', [await passwords.hash(row.password), row.id, row.password]);
    const empty = rows.filter((row) => !row.password).length;
    console.log(`Accounts: ${rows.length}. Scrambled now: ${plain.length}. Already scrambled: ${rows.length - plain.length - empty}.${empty ? ` Without a password (cannot sign in): ${empty}.` : ''}`);
  } finally {
    await connection.end();
  }
}

run().catch((error) => { console.error('Passwords were not converted:', error.message); process.exit(1); });
