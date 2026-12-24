// Payslip records (owner, 2026-11-19: "can we make a window in hris which we can put what date on payslip"; chose
// "Payslip Records"): every payslip made, of everyone, found by its payday - any dates, across months - with its sign
// state, gross, deductions and take-home, and its signed PDF (signed-payslips.js). The list goes out as an Excel file in
// the attendance report's look (attendance-export.js), and the signed PDFs as one ZIP. The admin's: the Payroll page's
// "Payslip records" window (public/payslip-records.js). A developer account sees the amounts as ********* and gets no
// file (developer.js hides payroll's amounts by their names: gross_pay, take_home_pay, deductions ...).
// (The Payroll page shows one payroll at a time; its window of every payslip, "Payroll history", was removed on
// 2026-11-09 - this one is for looking back by date and taking the files out.)
const fs = require('fs');
const zlib = require('zlib');
const ExcelJS = require('exceljs');
const { identity } = require('./notifications');
const { schedule } = require('./public/payroll-calendar.js');
const { fingerprint } = require('./payslips');
const { paydayRows } = require('./payroll-dates');
const { earningsOf } = require('./payroll-check');
const { look } = require('./attendance-export');
const { withoutHidden } = require('./viewer');
const signed = require('./signed-payslips');

const YMD = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const MAX_DAYS = 400; // (about a year at a time: the list stays quick, and an Excel file stays readable)
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const none = (error) => { if (error && error.code === 'ER_NO_SUCH_TABLE') return [[]]; throw error; };
const cents = (value) => Math.round((Number(value) || 0) * 100);
const pesos = (c) => Math.round(c) / 100;
const ymd = (date) => date.toISOString().slice(0, 10);
const plusMonths = (month, n) => { const [y, m] = month.split('-').map(Number), k = y * 12 + (m - 1) + n; return `${Math.floor(k / 12)}-${String((k % 12) + 1).padStart(2, '0')}`; };
const payrollName = (period) => (Number(period) === 2 ? '30th payroll' : '15th payroll');
const monthWords = (month) => { const [y, m] = String(month).split('-').map(Number); return m >= 1 && m <= 12 ? `${MONTHS[m - 1]} ${y}` : String(month); };
const dayWords = (day, year = true) => (YMD.test(String(day)) ? new Date(day + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', ...(year ? { year: 'numeric' } : {}) }) : '');
const isOpen = (slip) => { try { const d = typeof slip.attendance_detail === 'string' ? JSON.parse(slip.attendance_detail) : slip.attendance_detail; return !!d && d.open === true; } catch { return false; } };
const plain = (text, max) => String(text || '').normalize('NFC').replace(/[\u0000-\u001f<>:"/\\|?*#]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max).replace(/[. ]+$/, '');
const refused = (message) => Object.assign(new Error(message), { status: 400 });

// the parts of a payslip's pay, as the payslip itself adds them up (payroll-check.js: earnings minus the total deductions)
const ALLOWANCES = ['allowance', 'transport_allowance', 'medical_allowance'], EXTRA_HOURS = ['overtime', 'night_diff', 'excess_pay'], HOLIDAY = ['holiday_regular_pay', 'holiday_special_pay'];
const LOANS = ['salary_loan', 'calamity_loan', 'pagibig_salary_loan', 'pagibig_calamity_loan', 'company_loan', 'cash_advance'];
const sum = (slip, keys) => keys.reduce((total, key) => total + cents(slip[key]), 0);
function amountsOf(slip) {
  const gross = Math.round(earningsOf(slip) * 100), deductions = cents(slip.deductions);
  const basic = cents(slip.basic), allowances = sum(slip, ALLOWANCES), extraHours = sum(slip, EXTRA_HOURS), holiday = sum(slip, HOLIDAY);
  const absent = cents(slip.absent_deduction), late = cents(slip.late_deduction), sss = cents(slip.sss), philhealth = cents(slip.philhealth), pagibig = cents(slip.pagibig), loans = sum(slip, LOANS);
  return { gross, deductions, takeHome: gross - deductions, basic, allowances, extraHours, holiday, otherPay: gross - basic - allowances - extraHours - holiday,
    absent, late, sss, philhealth, pagibig, loans, otherDeductions: Math.max(0, deductions - absent - late - sss - philhealth - pagibig - loans),
    sssEr: cents(slip.sss_er), philhealthEr: cents(slip.philhealth_er), pagibigEr: cents(slip.pagibig_er) };
}

// The payslips whose payday is in from..to (and the employee / payroll / state asked for), newest payday first
async function findRecords(pool, query) {
  const from = String(query.from || ''), to = String(query.to || '');
  if (!YMD.test(from) || !YMD.test(to)) throw refused('Choose the payday dates: From and To.');
  if (to < from) throw refused('The To date can’t be before the From date.');
  if ((Date.parse(to) - Date.parse(from)) / 864e5 + 1 > MAX_DAYS) throw refused('Choose a year or less at a time.');
  const who = /^[1-9]\d{0,9}$/.test(String(query.employee_id || '')) ? Number(query.employee_id) : 0;
  const period = ['1', '2'].includes(String(query.period || '')) ? Number(query.period) : 0;
  const state = ['signed', 'waiting', 'changed', 'open'].includes(String(query.state || '')) ? String(query.state) : '';
  // a payday falls in its own month, or just before or after it when it was moved early or late: one month either side
  const first = plusMonths(from.slice(0, 7), -1), last = plusMonths(to.slice(0, 7), 1);
  const [slips] = await pool.query(`SELECT * FROM employee_payslips WHERE month >= ? AND month <= ?${who ? ' AND employee_id = ?' : ''}${period ? ' AND period = ?' : ''}`,
    [first, last, ...(who ? [who] : []), ...(period ? [period] : [])]).catch(none);
  const ids = [...new Set(slips.map((slip) => slip.employee_id))];
  if (!ids.length) return { from, to, rows: [] };
  const [[people], [signs], [copies], [cutoffs], moved] = await Promise.all([
    pool.query('SELECT id, full_name, username, employee_number, position, is_hidden FROM users WHERE id IN (?)', [ids]),
    pool.query('SELECT id, employee_id, month, period, fingerprint, signed_at FROM payslip_signatures WHERE employee_id IN (?) AND month >= ? AND month <= ? ORDER BY id DESC', [ids, first, last]).catch(none),
    pool.query('SELECT signature_id FROM signed_payslips WHERE employee_id IN (?) AND month >= ? AND month <= ?', [ids, first, last]).catch(none),
    pool.query('SELECT employee_id, month, period, cutoff, release_date FROM payroll_dates WHERE employee_id IN (?) AND month >= ? AND month <= ?', [[0, ...ids], plusMonths(first, -1), last]).catch(none),
    paydayRows(pool)
  ]);
  const whoIs = new Map(withoutHidden(people).map((person) => [String(person.id), person]));
  const withPdf = new Set(copies.map((copy) => Number(copy.signature_id)));
  const signsOf = new Map();
  for (const sign of signs) { const key = `${sign.employee_id}|${sign.month}|${Number(sign.period)}`; if (!signsOf.has(key)) signsOf.set(key, []); signsOf.get(key).push(sign); }
  // each payroll's dates, as the payslip has them: the employee's own cutoff, else the company's, and the payday (the same
  // for everyone: the 15th / 30th off a rest day, or the day the admin moved it to)
  const calendars = new Map();
  const datesOf = (employeeId, month, p) => {
    const key = `${employeeId}|${month}`;
    if (!calendars.has(key)) {
      const [y, m] = month.split('-').map(Number), mine = cutoffs.filter((row) => Number(row.employee_id) === Number(employeeId) || Number(row.employee_id) === 0);
      calendars.set(key, schedule(y, m, mine.concat(moved)));
    }
    const cut = calendars.get(key)[p - 1];
    // (the cutoff from its first paid day, as the payslip shows it - payslip-attendance.js period_start)
    return { start: ymd(cut.payStart || cut.start || cut.periodStart), end: ymd(cut.end), payday: ymd(cut.release) };
  };
  const rows = [];
  for (const slip of slips) {
    const person = whoIs.get(String(slip.employee_id));
    if (!person) continue; // (an account that is not listed)
    const p = Number(slip.period) === 2 ? 2 : 1, dates = datesOf(slip.employee_id, slip.month, p);
    if (dates.payday < from || dates.payday > to) continue;
    const mine = signsOf.get(`${slip.employee_id}|${slip.month}|${p}`) || [], fp = fingerprint(slip), current = mine.find((sign) => sign.fingerprint === fp) || null;
    const st = isOpen(slip) ? 'open' : current ? 'signed' : mine.length ? 'changed' : 'waiting';
    if (state && st !== state) continue;
    rows.push({ employee_id: slip.employee_id, name: person.full_name || person.username || 'Employee', employee_number: person.employee_number || '', position: person.position || '',
      month: slip.month, period: p, cutoff_start: dates.start, cutoff_end: dates.end, payday: dates.payday, state: st,
      signed_at: current ? current.signed_at : null, pdf: !!current && withPdf.has(Number(current.id)), slip, amounts: amountsOf(slip) });
  }
  rows.sort((a, b) => (a.payday < b.payday ? 1 : a.payday > b.payday ? -1 : a.name.localeCompare(b.name) || a.period - b.period));
  return { from, to, rows };
}

// the window's list: what each row shows (amounts named so that developer.js hides them from a developer account)
const listed = (row) => ({ employee_id: row.employee_id, name: row.name, employee_number: row.employee_number, position: row.position, month: row.month, period: row.period,
  cutoff_start: row.cutoff_start, cutoff_end: row.cutoff_end, payday: row.payday, state: row.state, signed_at: row.signed_at, pdf: row.pdf,
  gross_pay: pesos(row.amounts.gross), deductions: pesos(row.amounts.deductions), take_home_pay: pesos(row.amounts.takeHome) });
const totalsOf = (rows) => rows.reduce((t, row) => { t.payslips += 1; t[row.state] += 1; t.gross += row.amounts.gross; t.deductions += row.amounts.deductions; t.takeHome += row.amounts.takeHome; return t; },
  { payslips: 0, signed: 0, waiting: 0, changed: 0, open: 0, gross: 0, deductions: 0, takeHome: 0 });
const stateWords = (row) => (row.state === 'signed' ? 'Signed ' + new Date(row.signed_at).toLocaleDateString('en-US', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric' })
  : row.state === 'changed' ? 'Sign again (changed after signing)' : row.state === 'open' ? 'Not final yet' : 'Waiting for signature');
const rangeWords = (from, to) => (from === to ? dayWords(from) : `${dayWords(from, from.slice(0, 4) !== to.slice(0, 4))} – ${dayWords(to)}`);
// the dates as the window shows them: a whole month ("November 2026") or year ("2026"), else from and to
const spanName = (from, to) => { const [y, m] = from.split('-').map(Number), last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  if (from.endsWith('-01-01') && to === `${y}-12-31`) return String(y);
  if (from.endsWith('-01') && to === `${from.slice(0, 7)}-${String(last).padStart(2, '0')}`) return monthWords(from.slice(0, 7));
  return `${from} to ${to}`; };

// ---- the Excel file
const MONEY = '#,##0.00';
const COLUMNS = [
  { header: 'Employee ID', key: 'number', width: 15 }, { header: 'Employee', key: 'name', width: 26 }, { header: 'Position', key: 'position', width: 20 },
  { header: 'Payroll', key: 'payroll', width: 24 }, { header: 'Cutoff', key: 'cutoff', width: 22 }, { header: 'Payday', key: 'payday', width: 16, numFmt: 'mmm d, yyyy' },
  { header: 'Basic pay', key: 'basic', width: 14, right: true, numFmt: MONEY }, { header: 'Allowances', key: 'allowances', width: 14, right: true, numFmt: MONEY },
  { header: 'Overtime & extra hours', key: 'extraHours', width: 15, right: true, numFmt: MONEY }, { header: 'Holiday pay', key: 'holiday', width: 14, right: true, numFmt: MONEY },
  { header: 'Other pay', key: 'otherPay', width: 13, right: true, numFmt: MONEY }, { header: 'Gross pay', key: 'gross', width: 15, right: true, numFmt: MONEY },
  { header: 'Absences', key: 'absent', width: 13, right: true, numFmt: MONEY }, { header: 'Late', key: 'late', width: 12, right: true, numFmt: MONEY },
  { header: 'SSS', key: 'sss', width: 12, right: true, numFmt: MONEY }, { header: 'PhilHealth', key: 'philhealth', width: 13, right: true, numFmt: MONEY },
  { header: 'Pag-IBIG', key: 'pagibig', width: 12, right: true, numFmt: MONEY }, { header: 'Loans & cash advance', key: 'loans', width: 15, right: true, numFmt: MONEY },
  { header: 'Other deductions', key: 'otherDeductions', width: 15, right: true, numFmt: MONEY }, { header: 'Total deductions', key: 'deductions', width: 15, right: true, numFmt: MONEY },
  { header: 'Take-home pay', key: 'takeHome', width: 16, right: true, numFmt: MONEY },
  { header: 'SSS (employer)', key: 'sssEr', width: 14, right: true, numFmt: MONEY }, { header: 'PhilHealth (employer)', key: 'philhealthEr', width: 15, right: true, numFmt: MONEY },
  { header: 'Pag-IBIG (employer)', key: 'pagibigEr', width: 14, right: true, numFmt: MONEY }, { header: 'Signature', key: 'signed', width: 30 }
];
const MONEY_KEYS = COLUMNS.filter((column) => column.right).map((column) => column.key);
async function excelOf(found, about, made) {
  const { sheetOptions, dress, table, pageFoot, logo, NAVY, BLUE, TONES } = look;
  const book = new ExcelJS.Workbook();
  book.creator = 'HRIS'; book.title = 'Payslip records'; book.created = new Date();
  const imageId = logo ? book.addImage({ buffer: logo, extension: 'png' }) : null;
  const sheet = book.addWorksheet('Payslips', sheetOptions(NAVY));
  const lines = found.rows.map((row) => {
    const a = row.amounts, values = { number: row.employee_number, name: row.name, position: row.position, payroll: `${monthWords(row.month)} · ${payrollName(row.period)}`,
      cutoff: `${dayWords(row.cutoff_start, false)} – ${dayWords(row.cutoff_end)}`, payday: new Date(row.payday + 'T00:00:00Z'), signed: stateWords(row) };
    MONEY_KEYS.forEach((key) => { values[key] = pesos(a[key]); });
    return values;
  });
  const t = totalsOf(found.rows), total = {};
  MONEY_KEYS.forEach((key) => { total[key] = pesos(found.rows.reduce((s, row) => s + row.amounts[key], 0)); });
  const peso = (c) => '₱' + pesos(c).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  dress(sheet, COLUMNS, { imageId, made, title: 'PAYSLIP RECORDS', subject: about, period: / to /.test(spanName(found.from, found.to)) ? 'Paydays ' + rangeWords(found.from, found.to) : 'Paydays in ' + spanName(found.from, found.to),
    boxes: [['Payslips', t.payslips, NAVY], ['Signed', t.signed, TONES.present[1]], ['Waiting', t.waiting + t.changed, TONES.late[1]], ['Gross pay', peso(t.gross), BLUE],
      ['Total deductions', peso(t.deductions), TONES.absent[1]], ['Take-home pay', peso(t.takeHome), NAVY]] });
  table(sheet, COLUMNS, lines, lines.length ? { total } : {});
  sheet.headerFooter = { oddFooter: pageFoot(made) };
  return Buffer.from(await book.xlsx.writeBuffer());
}

// ---- the ZIP: files as they are (stored - a PDF is already compressed), written as it goes
const CRC = (() => { if (typeof zlib.crc32 === 'function') return (data) => zlib.crc32(data) >>> 0;
  const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  return (data) => { let c = 0xffffffff; for (const byte of data) c = table[(c ^ byte) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }; })();
async function sendZip(res, files, fileName) {
  res.set({ 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="${fileName}"`, 'Cache-Control': 'private, no-store' });
  let offset = 0;
  const central = [], write = (buffer) => new Promise((resolve, reject) => { offset += buffer.length; res.write(buffer, (error) => (error ? reject(error) : resolve())); });
  const dosTime = (at) => [(at.getHours() << 11) | (at.getMinutes() << 5) | Math.floor(at.getSeconds() / 2), ((at.getFullYear() - 1980) << 9) | ((at.getMonth() + 1) << 5) | at.getDate()];
  for (const file of files) {
    const data = file.data || await fs.promises.readFile(file.disk), name = Buffer.from(file.name, 'utf8'), crc = CRC(data), [time, date] = dosTime(file.when || new Date()), at = offset;
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(0x0800, 6); head.writeUInt16LE(0, 8); head.writeUInt16LE(time, 10); head.writeUInt16LE(date, 12);
    head.writeUInt32LE(crc, 14); head.writeUInt32LE(data.length, 18); head.writeUInt32LE(data.length, 22); head.writeUInt16LE(name.length, 26); head.writeUInt16LE(0, 28);
    await write(Buffer.concat([head, name])); await write(data);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(20, 4); entry.writeUInt16LE(20, 6); entry.writeUInt16LE(0x0800, 8); entry.writeUInt16LE(0, 10); entry.writeUInt16LE(time, 12); entry.writeUInt16LE(date, 14);
    entry.writeUInt32LE(crc, 16); entry.writeUInt32LE(data.length, 20); entry.writeUInt32LE(data.length, 24); entry.writeUInt16LE(name.length, 28); entry.writeUInt32LE(at, 42);
    central.push(Buffer.concat([entry, name]));
  }
  const directory = Buffer.concat(central), start = offset, end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(central.length, 8); end.writeUInt16LE(central.length, 10); end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(start, 16);
  await write(directory); await write(end); res.end();
}

function registerPayslipRecords(app, getPool) {
  // the admin's (not a developer account's files: developer.js hides its amounts, and these send no amount-free answer)
  const start = (req, res, files) => {
    const user = identity(req);
    if (!user || user.role !== 'admin') { res.status(403).json({ message: 'Sign in as an admin to see the payslip records.' }); return null; }
    if (files && user.developer) { res.status(403).json({ message: 'A developer account can’t do this. Ask the admin.' }); return null; }
    const pool = getPool();
    if (!pool) { res.status(503).json({ message: 'The database is not connected yet. Try again in a moment.' }); return null; }
    return { user, pool };
  };
  const fail = (res, error, what) => { if (error.status === 400) return res.status(400).json({ message: error.message }); console.error('Payslip records:', error.message); res.status(503).json({ message: `The ${what} could not be made. Try again in a moment.` }); };
  const about = (found, query) => { const one = Number(query.employee_id) > 0 && found.rows[0]; return one ? found.rows[0].name : `All employees (${new Set(found.rows.map((row) => row.employee_id)).size})`; };
  const label = (found, query) => `Payslip records ${spanName(found.from, found.to)}${Number(query.employee_id) > 0 && found.rows[0] ? ' - ' + plain(found.rows[0].name, 50) : ''}`;

  // the list: GET ?from=2026-10-01&to=2026-11-30[&employee_id=][&period=1|2][&state=signed|waiting|changed|open]
  app.get('/api/payslips/records', async (req, res) => {
    const ctx = start(req, res, false); if (!ctx) return;
    try {
      const found = await findRecords(ctx.pool, req.query || {}), t = totalsOf(found.rows);
      res.set('Cache-Control', 'no-store').json({ from: found.from, to: found.to, rows: found.rows.map(listed),
        totals: { payslips: t.payslips, signed: t.signed, waiting: t.waiting, changed: t.changed, open: t.open, gross_pay: pesos(t.gross), deductions: pesos(t.deductions), take_home_pay: pesos(t.takeHome) } });
    } catch (error) { fail(res, error, 'list'); }
  });
  // the same list as an Excel file
  app.get('/api/payslips/records/excel', async (req, res) => {
    const ctx = start(req, res, true); if (!ctx) return;
    try {
      const found = await findRecords(ctx.pool, req.query || {});
      const made = 'Made ' + new Date().toLocaleString('en-US', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) + (ctx.user.name ? ' by ' + ctx.user.name : '');
      const file = await excelOf(found, about(found, req.query || {}), made);
      res.set({ 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="${label(found, req.query || {})}.xlsx"`, 'Cache-Control': 'private, no-store' });
      res.send(file);
    } catch (error) { fail(res, error, 'Excel file'); }
  });
  // the signed PDFs of the list, as one ZIP, in the folders they have on the server (signed-payslips.js: a folder per
  // payroll, in it one per employee); the signed ones whose PDF is not made yet are named in a note
  app.get('/api/payslips/records/zip', async (req, res) => {
    const ctx = start(req, res, true); if (!ctx) return;
    try {
      const found = await findRecords(ctx.pool, req.query || {}), files = [], missing = [], used = new Set();
      const signedRows = found.rows.filter((row) => row.state === 'signed');
      const [copies] = signedRows.length ? await ctx.pool.query('SELECT p.employee_id, p.month, p.period, p.pdf_path, p.signed_at, s.fingerprint FROM signed_payslips p JOIN payslip_signatures s ON s.id = p.signature_id WHERE p.employee_id IN (?) ORDER BY p.id DESC', [[...new Set(signedRows.map((row) => row.employee_id))]]).catch(none) : [[]];
      for (const row of signedRows) {
        const fp = fingerprint(row.slip), copy = copies.find((c) => Number(c.employee_id) === Number(row.employee_id) && c.month === row.month && Number(c.period) === row.period && c.fingerprint === fp);
        const disk = copy ? signed.diskOf(copy.pdf_path) : '';
        if (!disk || !fs.existsSync(disk)) { missing.push(`${row.name} - ${monthWords(row.month)} ${payrollName(row.period)}`); continue; }
        // (named as in the folder: '2026-11 - 15th payroll/Ana Times/Ana Times - November 2026 15th payroll - signed ...pdf')
        let name = String(copy.pdf_path).replace(/^\/signed-payslips\//, '');
        if (used.has(name.toLowerCase())) name = name.replace(/\.pdf$/, ` (ID ${row.employee_id}).pdf`);
        used.add(name.toLowerCase());
        files.push({ name, disk, when: new Date(copy.signed_at || Date.now()) });
      }
      if (!files.length) return res.status(404).json({ message: missing.length ? 'The signed payslips’ PDFs are still being made. Try again in a minute.' : 'There is no signed payslip with a payday in these dates.' });
      if (missing.length) files.push({ name: '_Not in this ZIP.txt', data: Buffer.from(['Signed, but the PDF was not made yet when this ZIP was made (download again in a minute):', '', ...missing, ''].join('\r\n'), 'utf8') });
      await sendZip(res, files, `Signed payslips ${spanName(found.from, found.to)}.zip`);
    } catch (error) { if (res.headersSent) { console.error('Payslip records:', error.message); res.destroy(); } else fail(res, error, 'ZIP file'); }
  });
}

module.exports = { registerPayslipRecords, findRecords };
