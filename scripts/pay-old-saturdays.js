// Saturday pay taken out of the system (owner, 2026-12-09: "removed the saturday pay from the system all the function of
// it and the code"; chose "Delete them" for the old filings and "Pay them in full now" for the Saturdays that payslips
// already made did not pay in full). From Sep 28 to Dec 5, 2026 a Saturday was a paid rest day, but until 2026-12-09 an
// absence on that week's Monday or Friday could cost it - not paid, or paid half - unless the admin approved a filing.
// This puts a copy's database right:
//   - every saved payslip with a Saturday not paid in full: that Saturday is paid in full. Its pay days and its basic pay
//     go up by the daily rate for each such day (half a day for one paid half); nothing else on the payslip changes
//     (allowances, deductions, contributions, loans stay as saved). Its saved time stays too, so the employee gets no new
//     "Payslip ready" notice. A payslip whose basic pay is not daily rate x pay days (changed by hand) is listed and left.
//   - the Saturday pay filings (saturday_pay_requests) and the files attached to one (request_attachments kind 'saturday',
//     with the file and the office's copy in leave-attachments/) are deleted. The empty table stays.
//
//   node scripts/pay-old-saturdays.js           lists what it would change; nothing is changed
//   node scripts/pay-old-saturdays.js --write   changes it - stop the server first and back up the database
//                                               (README-DB-SETUP.md); run it again after and it finds nothing to do
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const cents = (value) => Math.round((Number(value) || 0) * 100);
const peso = (value) => '₱' + (cents(value) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const payrollOf = (row) => `${Number(row.period) === 2 ? '30th' : '15th'} payroll, ${row.month}`;
const dayOf = (ymd) => { const date = new Date(ymd + 'T00:00:00Z'); return isNaN(date) ? ymd : date.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }); };
const many = (n, one, more) => `${n} ${n === 1 ? one : more}`;
// (the database gives the payslip's attendance as text or, from MySQL, already read)
const detailOf = (raw) => { if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw; try { const detail = JSON.parse(raw || 'null'); return detail && typeof detail === 'object' && !Array.isArray(detail) ? detail : null; } catch { return null; } };
const missingTable = (error) => error && error.code === 'ER_NO_SUCH_TABLE';
// a file of a Saturday filing: the system's own (/employee-files/requests/...) and the office's copy (/leave-attachments/...),
// only ever inside those two folders
const placeOf = (served) => {
  const value = String(served || '');
  for (const [start, folder] of [['/employee-files/requests/', path.join(ROOT, 'data', 'employee-files', 'requests')], ['/leave-attachments/', path.join(ROOT, 'leave-attachments')]]) {
    if (!value.startsWith(start)) continue;
    const place = path.resolve(folder, ...value.slice(start.length).split('/'));
    return place.startsWith(folder + path.sep) ? place : null;
  }
  return null;
};

async function main(write) {
  require('dotenv').config({ path: path.join(ROOT, '.env'), quiet: true });
  const database = require('../database');
  console.log(`Database: ${database.databaseName()}`);
  const connection = await database.openConnection();
  try {
    // 1. the payslips
    const [rows] = await connection.query(
      `SELECT p.employee_id, p.month, p.period, p.basic, p.daily_rate, p.attendance_detail,
              DATE_FORMAT(p.updated_at, '%Y-%m-%d %H:%i:%s') AS saved_at, u.full_name, u.username
       FROM employee_payslips p LEFT JOIN users u ON u.id = p.employee_id
       ORDER BY p.month, p.period, p.employee_id`);
    const fixes = [], left = [];
    for (const row of rows) {
      const detail = detailOf(row.attendance_detail);
      if (!detail || !Array.isArray(detail.saturdays)) continue;
      const short = detail.saturdays.filter((saturday) => saturday && saturday.date && saturday.paid !== true && !saturday.upcoming);
      if (!short.length) continue;
      const who = `${row.full_name || row.username || 'Employee'} (ID ${row.employee_id})`;
      const lost = short.reduce((sum, saturday) => sum + (saturday.half ? 0.5 : 1), 0);
      const rate = Number(row.daily_rate) || 0, days = Number(detail.pay_days);
      const what = short.map((saturday) => dayOf(saturday.date) + (saturday.half ? ' (paid half)' : '')).join(', ');
      if (!(rate > 0) || !Number.isFinite(days) || cents(rate * days) !== cents(row.basic)) { left.push(`${who} · ${payrollOf(row)} · ${what}`); continue; }
      const saturdays = detail.saturdays.map((saturday) => (short.includes(saturday) ? { date: saturday.date, paid: true } : saturday));
      fixes.push({ row, who, what, lost, days, rate, basic: (cents(row.basic) + cents(rate * lost)) / 100, detail: { ...detail, saturdays, pay_days: days + lost } });
    }
    // 2. the filings and their files
    let filings = 0, files = [];
    try { const [[count]] = await connection.query('SELECT COUNT(*) AS n FROM saturday_pay_requests'); filings = Number(count.n) || 0; } catch (error) { if (!missingTable(error)) throw error; }
    try { [files] = await connection.query("SELECT id, file_path, copy_path FROM request_attachments WHERE kind = 'saturday'"); } catch (error) { if (!missingTable(error)) throw error; }

    if (fixes.length) {
      console.log(`Saturdays to pay in full: ${many(fixes.length, 'payslip', 'payslips')}`);
      for (const fix of fixes) console.log(`  ${fix.who} · ${payrollOf(fix.row)} · ${fix.what} · pay days ${fix.days} -> ${fix.days + fix.lost} · basic pay ${peso(fix.row.basic)} -> ${peso(fix.basic)}`);
      const people = new Set(fixes.map((fix) => fix.row.employee_id)).size;
      const more = fixes.reduce((sum, fix) => sum + cents(fix.basic) - cents(fix.row.basic), 0) / 100;
      console.log(`  In all: ${many(fixes.reduce((sum, fix) => sum + fix.lost, 0), 'day', 'days')}, ${peso(more)} more basic pay for ${many(people, 'person', 'people')}.`);
    } else console.log('Saturdays to pay in full: none');
    if (left.length) {
      console.log(`Left as they are (their basic pay is not daily rate x pay days - check them by hand): ${left.length}`);
      for (const line of left) console.log(`  ${line}`);
    }
    console.log(`Saturday pay filings to delete: ${filings}`);
    console.log(`Files attached to one to delete: ${files.length}`);

    if (!write) { console.log('Nothing was changed. To change it: stop the server, back up the database, then run  node scripts/pay-old-saturdays.js --write'); return; }
    if (!fixes.length && !filings && !files.length) { console.log('Nothing to change.'); return; }
    await connection.beginTransaction();
    try {
      for (const fix of fixes) {
        const key = [fix.row.employee_id, fix.row.month, fix.row.period];
        // (the saved time stays: the first change gives it a stand-in, so the database adds no "changed now" time of its
        // own, and the second puts the saved one back)
        await connection.query("UPDATE employee_payslips SET basic = ?, attendance_detail = ?, updated_at = '2000-01-01 00:00:00' WHERE employee_id = ? AND month = ? AND period = ?", [fix.basic, JSON.stringify(fix.detail), ...key]);
        await connection.query('UPDATE employee_payslips SET updated_at = ? WHERE employee_id = ? AND month = ? AND period = ?', [fix.row.saved_at, ...key]);
      }
      if (filings) await connection.query('DELETE FROM saturday_pay_requests');
      if (files.length) await connection.query("DELETE FROM request_attachments WHERE kind = 'saturday'");
      await connection.commit();
    } catch (error) { await connection.rollback(); throw error; }
    // the files go once their records are gone (a file that is already gone is fine)
    let removed = 0;
    for (const file of files) for (const served of [file.file_path, file.copy_path]) {
      const place = placeOf(served);
      if (!place || !fs.existsSync(place)) continue;
      fs.unlinkSync(place); removed++;
      // (the office's copy: its request's folder, then the employee's, once nothing is left in them)
      if (served === file.copy_path) for (const folder of [path.dirname(place), path.dirname(path.dirname(place))]) { try { fs.rmdirSync(folder); } catch { break; } }
    }
    console.log(`Done: ${many(fixes.length, 'payslip', 'payslips')} paid in full, ${many(filings, 'filing', 'filings')} and ${many(files.length, 'attached file', 'attached files')} deleted (${many(removed, 'file', 'files')} taken off the disk).`);
  } finally { await connection.end(); }
}

const args = process.argv.slice(2);
if (args.some((arg) => arg !== '--write')) { console.error('Run it with nothing to see what it would change, or with --write to change it.'); process.exitCode = 1; }
else main(args.includes('--write')).catch((error) => { console.error(error.message); process.exitCode = 1; });
