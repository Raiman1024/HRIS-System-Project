// Accounts still on their starter password: sql/schema.sql makes "admin" / admin123 and "employee" / employee123 on a
// system that has none yet. Checked when the server starts and when a password is changed; the admin's bell names
// them (owner, 2026-10-20: the warning was only in the server window, which nobody watches).
const passwords = require('./passwords');

let names = [];
async function check(pool) {
  const [rows] = await pool.query("SELECT username, password FROM users WHERE username IN ('admin', 'employee')");
  const still = [];
  for (const row of rows) if (await passwords.verify(row.username + '123', row.password)) still.push(row.username);
  names = still;
  return still;
}

module.exports = { check, list: () => names.slice() };
