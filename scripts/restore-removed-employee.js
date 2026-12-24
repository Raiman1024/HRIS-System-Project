// Puts back an employee that HR removed, from the backup copy made at that moment (employee-removal.js).
//   node scripts/restore-removed-employee.js "2026-10-09 1432 ANA TIMES (ID 14)"
// The folder is looked for in removed-employees/ (a full path works too). Everything in the copy returns: the account
// with the same ID, attendance and its photos, leave, overtime, payslips, pay setup, documents. The password was never
// kept, so the account gets a new temporary one, printed at the end.
// Nothing is replaced: it stops if the ID or the username is in use, and a file already on disk is left as it is.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const SERVED = { 'attendance-images': path.join(ROOT, 'attendance-images'), 'employee-files': path.join(ROOT, 'data', 'employee-files'), 'leave-attachments': path.join(ROOT, 'leave-attachments'), 'payroll-photos': path.join(ROOT, 'payroll-photos'), 'signed-payslips': path.join(ROOT, 'signed-payslips') };
const fromJson = (value) => (value && typeof value === 'object' && typeof value.base64 === 'string' ? Buffer.from(value.base64, 'base64') : value);

async function insertRows(connection, table, rows) {
  if (!rows.length) return 0;
  const [columns] = await connection.query('SHOW COLUMNS FROM ??', [table]);
  const known = new Set(columns.map((column) => column.Field));
  for (const row of rows) {
    const keys = Object.keys(row).filter((key) => known.has(key));
    await connection.query('INSERT INTO ?? (??) VALUES (?)', [table, keys, keys.map((key) => fromJson(row[key]))]);
  }
  return rows.length;
}

function appendToList(file, entries, label, done) {
  if (!Array.isArray(entries) || !entries.length) return;
  let list = [];
  try { list = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
  if (!Array.isArray(list)) list = [];
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(list.concat(entries), null, 2));
  done.push(`${entries.length} in ${label}`);
}

async function restore(folderArgument) {
  const direct = path.resolve(folderArgument);
  const folder = fs.existsSync(path.join(direct, 'records.json')) ? direct : path.join(ROOT, 'removed-employees', folderArgument);
  if (!fs.existsSync(path.join(folder, 'records.json'))) throw new Error(`No backup copy found in "${folderArgument}" (looked for records.json).`);
  const record = JSON.parse(fs.readFileSync(path.join(folder, 'records.json'), 'utf8'));
  const account = record.account;
  if (!account || !account.id) throw new Error('This backup copy has no account in it.');

  require('dotenv').config({ path: path.join(ROOT, '.env') });
  const connection = await require('../database').openConnection(); // (the database file: data/hr.sqlite, or .env DB_FILE)
  const password = crypto.randomBytes(6).toString('base64url');
  const done = [];
  try {
    const [taken] = await connection.query('SELECT id, username FROM users WHERE id = ? OR username = ?', [account.id, account.username]);
    if (taken.length) throw new Error(taken[0].id === account.id ? `An account with ID ${account.id} is already in the system. Nothing was changed.` : `The username "${account.username}" is in use by another account. Nothing was changed.`);
    await connection.beginTransaction();
    try {
      await insertRows(connection, 'users', [{ ...account, password: await require('../passwords').hash(password) }]); // (kept scrambled; printed once below)
      for (const [table, saved] of Object.entries(record.tables || {})) {
        const [[exists]] = await connection.query("SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?", [table]);
        if (!exists.n) { if (saved.rows.length) done.push(`skipped ${saved.rows.length} in ${table} (that table no longer exists)`); continue; }
        const count = await insertRows(connection, table, saved.rows);
        if (count) done.push(`${count} in ${table}`);
      }
      await connection.commit();
    } catch (error) {
      await connection.rollback().catch(() => {});
      throw error;
    }
  } finally {
    await connection.end().catch(() => {});
  }

  let files = 0;
  for (const file of record.files || []) {
    const match = /^\/(attendance-images|employee-files|leave-attachments|payroll-photos|signed-payslips)\/(.+)$/.exec(file.path || '');
    const from = path.join(folder, file.copy || '');
    if (!match || !file.saved || !fs.existsSync(from)) continue;
    const target = path.resolve(SERVED[match[1]], match[2]);
    if (!target.startsWith(SERVED[match[1]] + path.sep) || fs.existsSync(target)) continue;
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(from, target);
    files += 1;
  }
  const stores = record.other_stores || {};
  appendToList(path.join(ROOT, 'data', 'employee-db', 'employees.json'), stores.employee_list, 'the employee list file', done);
  appendToList(path.join(ROOT, 'data', 'attendance-fallback.json'), stores.attendance_fallback, 'the offline attendance file', done);
  appendToList(path.join(ROOT, 'data', 'notification-replies.json'), stores.notification_replies, 'the notification replies file', done);
  fs.writeFileSync(path.join(folder, 'PUT BACK.txt'), `This employee was put back into the HR system on ${new Date().toLocaleString('en-US', { timeZone: 'Asia/Manila', dateStyle: 'long', timeStyle: 'short' })}.\r\n`);

  console.log(`${account.full_name || account.username} (ID ${account.id}) is back in the HR system.`);
  console.log(`  Records: ${done.join(', ') || 'the account only'}`);
  console.log(`  Files put back: ${files}`);
  console.log(`  Username: ${account.username}`);
  console.log(`  Temporary password: ${password}   (change it in Employees > Edit information)`);
  if ((stores.notification_replies || []).length) console.log('  Restart the HR server so it reads the notification replies again.');
}

if (require.main === module) {
  const folder = process.argv.slice(2).join(' ').trim();
  if (!folder) { console.error('Which backup? Example:  node scripts/restore-removed-employee.js "2026-10-09 1432 ANA TIMES (ID 14)"'); process.exit(1); }
  restore(folder).catch((error) => { console.error('Not put back:', error.message); process.exit(1); });
}

module.exports = { restore };
