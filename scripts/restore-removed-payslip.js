// Puts back a payslip that HR removed (payslips.js keeps a copy of it, and of its signatures, in removed_payslips).
//   node scripts/restore-removed-payslip.js        lists the removed payslips, newest first, each with its number
//   node scripts/restore-removed-payslip.js 12     puts back the one with that number
// Nothing is replaced: it stops if the employee has a payslip for that payroll again, or is no longer in the system.
const path = require('path');

const ROOT = path.join(__dirname, '..');
const when = (value) => { const date = new Date(value); return isNaN(date) ? String(value || '') : date.toLocaleString('en-US', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }); };
const payrollOf = (row) => `${Number(row.period) === 2 ? '30th' : '15th'} payroll, ${row.month}`;
// a date kept as text in the copy goes back in as a date
const asDate = (value) => { const date = new Date(value); return isNaN(date) ? null : date; };

async function insertRow(connection, table, row, skip = []) {
  const [columns] = await connection.query('SHOW COLUMNS FROM ??', [table]);
  const known = new Set(columns.map((column) => column.Field));
  const keys = Object.keys(row).filter((key) => known.has(key) && !skip.includes(key));
  await connection.query('INSERT INTO ?? (??) VALUES (?)', [table, keys, keys.map((key) => row[key])]);
}

async function main(number) {
  require('dotenv').config({ path: path.join(ROOT, '.env'), quiet: true });
  const connection = await require('../database').openConnection(); // (the database file: data/hr.sqlite, or .env DB_FILE)
  try {
    if (number === undefined) {
      const [rows] = await connection.query('SELECT r.id, r.employee_id, r.month, r.period, r.reason, r.removed_by_name, r.removed_at, r.restored_at, u.full_name FROM removed_payslips r LEFT JOIN users u ON u.id = r.employee_id ORDER BY r.removed_at DESC, r.id DESC LIMIT 100');
      if (!rows.length) { console.log('No payslip has been removed.'); return; }
      console.log('Removed payslips (newest first):');
      rows.forEach((row) => console.log(`  ${String(row.id).padStart(4)}  ${row.full_name || 'Employee ' + row.employee_id} · ${payrollOf(row)} · removed ${when(row.removed_at)} by ${row.removed_by_name || 'admin'}${row.reason ? ' · "' + row.reason + '"' : ''}${row.restored_at ? ' · put back ' + when(row.restored_at) : ''}`));
      console.log('To put one back:  node scripts/restore-removed-payslip.js <number>');
      return;
    }
    if (!/^[1-9]\d{0,9}$/.test(String(number))) throw new Error('Give the number of the removed payslip (run this with no number to see the list).');
    const [[copy]] = await connection.query('SELECT * FROM removed_payslips WHERE id = ?', [Number(number)]);
    if (!copy) throw new Error(`No removed payslip has the number ${number}.`);
    if (copy.restored_at) throw new Error(`That payslip was already put back on ${when(copy.restored_at)}.`);
    const [[person]] = await connection.query('SELECT id, full_name, username FROM users WHERE id = ?', [copy.employee_id]);
    if (!person) throw new Error('That employee is no longer in the system, so the payslip cannot be put back.');
    const [[now]] = await connection.query('SELECT 1 AS found FROM employee_payslips WHERE employee_id = ? AND month = ? AND period = ?', [copy.employee_id, copy.month, copy.period]);
    if (now) throw new Error(`${person.full_name || person.username} has a payslip for the ${payrollOf(copy)} again. Nothing was changed - remove that one first if the old one should return.`);
    const payslip = JSON.parse(copy.payslip), signatures = copy.signatures ? JSON.parse(copy.signatures) : [];
    if (payslip.updated_at) payslip.updated_at = asDate(payslip.updated_at);
    await connection.beginTransaction();
    try {
      await insertRow(connection, 'employee_payslips', payslip, payslip.updated_at ? [] : ['updated_at']);
      for (const signature of signatures) {
        if (signature.signed_at) signature.signed_at = asDate(signature.signed_at);
        // its own number again when that number is free (notices point at it), a new one otherwise
        const [[taken]] = await connection.query('SELECT 1 AS found FROM payslip_signatures WHERE id = ?', [signature.id]);
        await insertRow(connection, 'payslip_signatures', signature, [...(taken ? ['id'] : []), ...(signature.signed_at ? [] : ['signed_at'])]);
      }
      await connection.query('UPDATE removed_payslips SET restored_at = CURRENT_TIMESTAMP WHERE id = ?', [copy.id]);
      await connection.commit();
    } catch (error) { await connection.rollback(); throw error; }
    console.log(`Put back: ${person.full_name || person.username} · ${payrollOf(copy)}${signatures.length ? ` · with ${signatures.length} ${signatures.length === 1 ? 'signature' : 'signatures'}` : ''}.`);
  } finally { await connection.end(); }
}

main(process.argv[2]).catch((error) => { console.error(error.message); process.exitCode = 1; });
