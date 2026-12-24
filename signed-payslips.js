// Signed payslips as PDF files (owner, 2026-11-19: "on release payslip it will be downloaded and add database for it, it
// automatically downloaded when the payslip is sign and also the payslip will be downloadable to the employee"; chose a
// PDF, downloadable once signed). When an employee signs a payslip, the server makes a PDF of it as signed - in the
// background, with the hidden browser of the payslip pictures (payroll-photos.js: the payslip as HR's View shows it,
// the signature on it, one page the payslip's own size with no white border - an A4 page until 2026-11-20; the PDFs
// made before stay A4) - and keeps it in the project folder, a folder per payroll, in it a folder per
// employee (owner, 2026-11-19: "the folder should be date-15th or 30th then names then payslips"; chose "Payroll, then
// name" - until then a folder per month, then per payroll, then the files of everyone):
//     signed-payslips/2026-11 - 15th payroll/Ana Times/Ana Times - November 2026 15th payroll - signed 2026-11-19 1030.pdf
// (two employees with the same name: each one's folder ends with their ID - "Ana Times (ID 12)"). The files of before, and
// those of an employee whose name changed, are moved to their place by themselves (tidy).
// One file per signature, never written over: a payslip the admin changes after it was signed is signed again and gets a
// new file, and the earlier one stays as a record. signed_payslips lists every file (who, which payslip, which signature,
// when it was signed, the file), written like a served path ('/signed-payslips/...') so that removing an employee takes
// their files along with the rest (employee-removal.js).
// The folder is never served by itself: the employee downloads their own through /api/payslips/signed-pdf - the copy of
// the signature that counts now - and the admin anyone's (a developer account is refused payroll files: developer.js).
// Only a signature that still counts gets a PDF (the payslip is drawn as it is now), so payslips signed before this
// existed get theirs too. SIGNED_PAYSLIPS=off switches the making off.
const fs = require('fs');
const path = require('path');
const { identity, issueSession } = require('./notifications');
const { openCamera } = require('./payroll-photos');
const { fingerprint } = require('./payslips');

const DIR = path.join(__dirname, 'signed-payslips');
const PUBLIC = '/signed-payslips/';
const BATCH = 30; // PDFs per pass (a long backlog - the payslips signed before this existed - is worked off a pass at a time)
const TABLE = `CREATE TABLE IF NOT EXISTS signed_payslips (
  id INT AUTO_INCREMENT PRIMARY KEY,
  employee_id INT NOT NULL,
  month CHAR(7) NOT NULL,
  period INT NOT NULL,
  signature_id INT NOT NULL,
  signed_at TIMESTAMP NULL DEFAULT NULL,
  pdf_path VARCHAR(500) NOT NULL,
  made_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY signed_payslip_signature (signature_id),
  KEY signed_payslip_of (employee_id, month, period)
)`;
const NOTE = [
  'SIGNED PAYSLIPS - a PDF of every payslip an employee signed, made by the HR system',
  '',
  'One folder per payroll ("2026-11 - 15th payroll", "2026-11 - 30th payroll"). Inside it, one folder per',
  'employee, and in that their signed payslip: one PDF per signature, named with the employee, the month, the',
  'payroll and when it was signed. A payslip signed again (after the admin changed it) gets a new PDF; the',
  'earlier one stays here as a record. Two employees with the same name: each folder ends with their ID.',
  '',
  'Employees download their own signed payslip in the HR system; the admin can download anyone\'s there too.',
  'These are copies: moving or renaming a file here changes nothing in the system. The system keeps its files',
  'in this order: when an employee\'s name changes, their PDFs move to the folder of the new name.',
  '',
  'When an employee is removed from the system, their PDFs here go with them into their backup copy',
  '(the removed-employees folder).',
  ''
].join('\r\n');

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
// a name Windows takes for a file or a folder: readable, not too long, nothing that means something in a path
const plain = (text, max) => String(text || '').normalize('NFC').replace(/[\u0000-\u001f<>:"/\\|?*#]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max).replace(/[. ]+$/, '');
const payrollName = (period) => (Number(period) === 2 ? '30th payroll' : '15th payroll');
const monthWords = (month) => { const [year, mm] = String(month).split('-').map(Number); return mm >= 1 && mm <= 12 ? `${MONTHS[mm - 1]} ${year}` : String(month); };
// when it was signed, in Manila, for the file name: '2026-11-19 1030'
const stampOf = (when) => { const at = new Date(when); if (isNaN(at)) return ''; const part = (o) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', ...o }).format(at); return part({ year: 'numeric', month: '2-digit', day: '2-digit' }) + ' ' + part({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).replace(':', ''); };
// what a downloaded file is called: 'ANA TIMES - November 2026 15th payroll (signed).pdf'
const downloadName = (name, month, period) => `${plain(name, 60) || 'Payslip'} - ${monthWords(month)} ${payrollName(period)} (signed).pdf`;
// where a signature's PDF goes: '/signed-payslips/2026-11 - 15th payroll/Ana Times/Ana Times - November 2026 15th
// payroll - signed 2026-11-19 1030.pdf' (twins: the names, in small letters, that more than one account has)
function placeOf(item, twins = new Set()) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(item.month || '')), month = match ? Number(match[2]) : 0;
  if (!match || month < 1 || month > 12) return '';
  const name = plain(item.name, 50) || 'Employee', folder = twins.has(name.toLowerCase()) ? `${name} (ID ${item.employee_id})` : name;
  return `${PUBLIC}${match[1]}-${match[2]} - ${payrollName(item.period)}/${folder}/${name} - ${MONTHS[month - 1]} ${match[1]} ${payrollName(item.period)} - signed ${stampOf(item.signed_at) || 'S' + item.signature_id}.pdf`;
}
// (the same place with " (2)", " (3)"... - a payslip signed twice in the same minute; a file is never written over)
const numbered = (place, n) => place.replace(/\.pdf$/, ` (${n}).pdf`);
const fits = (now, place) => now === place || (now.startsWith(place.slice(0, -4) + ' (') && /^ \(\d+\)\.pdf$/.test(now.slice(place.length - 4)));
const twinsOf = async (pool) => {
  const [people] = await pool.query('SELECT full_name, username FROM users');
  const seen = new Set(), twins = new Set();
  people.forEach((person) => { const name = (plain(person.full_name || person.username, 50) || 'Employee').toLowerCase(); if (seen.has(name)) twins.add(name); seen.add(name); });
  return twins;
};
const diskOf = (place) => { const at = path.resolve(DIR, String(place || '').slice(PUBLIC.length)); return String(place || '').startsWith(PUBLIC) && at.startsWith(DIR + path.sep) ? at : ''; };
const openFolder = () => {
  fs.mkdirSync(DIR, { recursive: true });
  const note = path.join(DIR, '_READ ME.txt');
  let now = ''; try { now = fs.readFileSync(note, 'utf8'); } catch { /* none yet */ }
  if (now !== NOTE) fs.writeFileSync(note, NOTE); // (a note of the layout before is written over)
};
// the folders left empty (a file moved, an employee removed) are taken away - never the folder itself
const pruneEmpty = (dir = DIR) => {
  let left = 0, entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return 1; }
  for (const entry of entries) {
    if (!entry.isDirectory()) { left += 1; continue; }
    const inner = path.join(dir, entry.name);
    if (pruneEmpty(inner) === 0) { try { fs.rmdirSync(inner); } catch { left += 1; } } else left += 1;
  }
  return left;
};

let ready = null;
const ensureTable = (pool) => { if (!ready) ready = pool.query(TABLE).catch((error) => { ready = null; throw error; }); return ready; };
const none = (error) => { if (error && error.code === 'ER_NO_SUCH_TABLE') return [[]]; throw error; };
const keyOf = (row) => `${row.employee_id}|${row.month}|${Number(row.period)}`;
const isOpen = (slip) => { try { const detail = typeof slip.attendance_detail === 'string' ? JSON.parse(slip.attendance_detail) : slip.attendance_detail; return !!detail && detail.open === true; } catch { return false; } };

// The signatures that count now (they match the payslip as it is) and have no PDF yet
async function findWork(pool) {
  await ensureTable(pool);
  const [signs] = await pool.query('SELECT s.id, s.employee_id, s.month, s.period, s.fingerprint, s.signed_at FROM payslip_signatures s LEFT JOIN signed_payslips p ON p.signature_id = s.id WHERE p.id IS NULL ORDER BY s.id').catch(none);
  if (!signs.length) return [];
  const ids = [...new Set(signs.map((sign) => sign.employee_id))];
  const [slips] = await pool.query('SELECT * FROM employee_payslips WHERE employee_id IN (?)', [ids]).catch(none);
  const [people] = await pool.query('SELECT id, full_name, username FROM users WHERE id IN (?)', [ids]);
  const slipOf = new Map(slips.map((slip) => [keyOf(slip), slip])), whoIs = new Map(people.map((person) => [String(person.id), person]));
  const twins = await twinsOf(pool), todo = [];
  for (const sign of signs) {
    const slip = slipOf.get(keyOf(sign)), who = whoIs.get(String(sign.employee_id));
    if (!slip || !who || isOpen(slip) || fingerprint(slip) !== sign.fingerprint) continue; // (no longer counts: nothing to draw as signed)
    const item = { signature_id: sign.id, employee_id: sign.employee_id, month: sign.month, period: Number(sign.period), signed_at: sign.signed_at, name: who.full_name || who.username || 'Employee' };
    item.place = placeOf(item, twins);
    if (item.place) todo.push(item);
  }
  return todo;
}

// Every PDF made where the layout says it goes now (the files of before 2026-11-19, a renamed employee's, two employees
// who came to have the same name): moved there, its record with it, and the folders left empty taken away. A file that
// can't be moved now (open in a program) stays where it is and is tried again on the next pass; a missing one is left
// to the download, which makes it again.
async function tidy(pool, state) {
  await ensureTable(pool);
  const [rows] = await pool.query('SELECT p.id, p.employee_id, p.month, p.period, p.signature_id, p.signed_at, p.pdf_path, u.full_name, u.username FROM signed_payslips p LEFT JOIN users u ON u.id = p.employee_id ORDER BY p.id');
  if (!rows.length) return 0;
  if (!state.noted) { state.noted = true; openFolder(); } // (its note says the layout: the one of before is written over)
  const twins = await twinsOf(pool), taken = new Set(rows.map((row) => String(row.pdf_path).toLowerCase()));
  let moved = 0;
  for (const row of rows) {
    const place = placeOf({ ...row, name: row.full_name || row.username }, twins), now = String(row.pdf_path || '');
    if (!place || fits(now, place)) continue;
    const from = diskOf(now);
    if (!from || !fs.existsSync(from)) continue;
    taken.delete(now.toLowerCase()); // (its own name, in other capitals, is free for it)
    let to = place;
    for (let n = 2; taken.has(to.toLowerCase()) || (fs.existsSync(diskOf(to)) && diskOf(to).toLowerCase() !== from.toLowerCase()); n += 1) to = numbered(place, n);
    try {
      fs.mkdirSync(path.dirname(diskOf(to)), { recursive: true });
      fs.renameSync(from, diskOf(to));
    } catch (error) { taken.add(now.toLowerCase()); if (!state.tidyTold) { state.tidyTold = true; console.warn(`Signed payslips: a PDF could not be moved to its folder yet (${error.code || error.message}); tried again later.`); } continue; }
    await pool.query('UPDATE signed_payslips SET pdf_path = ? WHERE id = ?', [to, row.id]);
    taken.add(to.toLowerCase());
    moved += 1;
  }
  if (moved || !state.pruned) { state.pruned = true; pruneEmpty(); }
  if (moved) console.log(`Signed payslips: ${moved} PDF${moved === 1 ? '' : 's'} moved to the folder of their payroll and employee.`);
  return moved;
}

// One pass: every signature that counts and has no PDF gets one (BATCH at a time)
async function pass(getPool, options, state) {
  const pool = getPool();
  if (!pool) return { made: 0, waiting: 0, problem: 'The database is not connected yet.' };
  try { await tidy(pool, state); } catch (error) { console.error('Signed payslips (folders):', error.message); }
  const todo = (await findWork(pool)).filter((item) => !state.failed.has(item.signature_id));
  if (!todo.length) return { made: 0, waiting: 0, problem: '' };
  const [[admin]] = await pool.query("SELECT id FROM users WHERE role = 'admin' AND is_developer = 0 ORDER BY id LIMIT 1");
  if (!admin) return { made: 0, waiting: todo.length, problem: 'There is no administrator account to open the payslips with.' };
  // the server signs itself in as HR for its own hidden browser, as the payslip pictures do
  let token = '';
  issueSession({ cookie: (name, value) => { if (name === 'hr_notifications') token = value; } }, { id: admin.id, role: 'admin', full_name: 'Signed payslips' });
  let camera = null;
  try { camera = await openCamera(`http://localhost:${options.port || 3000}`, token); }
  catch (error) { state.problem = error.message; if (!state.told) { state.told = true; console.warn('Signed payslips:', error.message); } return { made: 0, waiting: todo.length, problem: error.message }; }
  state.problem = ''; state.told = false;
  let made = 0;
  openFolder();
  try {
    for (const item of todo.slice(0, BATCH)) {
      const base = item.place;
      for (let n = 2; fs.existsSync(diskOf(item.place)); n += 1) item.place = numbered(base, n);
      const file = diskOf(item.place);
      try {
        const pdf = await camera.print(await camera.shoot(item), `Payslip - ${item.name} - ${monthWords(item.month)} ${payrollName(item.period)} (signed)`);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file + '.part', pdf);
        fs.renameSync(file + '.part', file);
        await pool.query('INSERT INTO signed_payslips (employee_id, month, period, signature_id, signed_at, pdf_path) VALUES (?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE pdf_path = VALUES(pdf_path), made_at = CURRENT_TIMESTAMP',
          [item.employee_id, item.month, item.period, item.signature_id, item.signed_at, item.place]);
        made += 1;
      } catch (error) {
        try { fs.unlinkSync(file + '.part'); } catch { /* none was left */ }
        state.failed.add(item.signature_id); // (not tried again and again: after a restart, or when it is asked for)
        console.error(`Signed payslips: ${item.name}, ${item.month} payroll ${item.period}: ${error.message}`);
        if (/browser closed|took too long/.test(error.message)) break;
      }
    }
  } finally { await camera.close(); }
  return { made, waiting: Math.max(0, todo.length - made), problem: '' };
}

function registerSignedPayslips(app, getPool, options = {}) {
  const off = String(process.env.SIGNED_PAYSLIPS || '').trim().toLowerCase() === 'off';
  const state = { failed: new Set(), problem: '', told: false };
  let running = null, again = false, timer = null;
  const run = () => {
    if (off) return Promise.resolve({ made: 0, waiting: 0, off: true });
    if (running) { again = true; return running; }
    running = pass(getPool, options, state)
      .then((result) => { if (result.waiting > 0 && result.made > 0) again = true; return result; }, (error) => { console.error('Signed payslips:', error.message); return { made: 0, waiting: 0, problem: error.message }; })
      .finally(() => { running = null; if (again) { again = false; nudge(1500); } });
    return running;
  };
  const nudge = (ms = 2000) => { if (off) return; clearTimeout(timer); timer = setTimeout(run, ms); timer.unref(); };
  if (!off) {
    // a signature just saved: its PDF is made right after (the answer to the employee does not wait for it)
    app.use((req, res, next) => { if (req.method === 'POST' && req.path === '/api/payslips/sign') res.on('finish', () => { if (res.statusCode < 300) nudge(); }); next(); });
    // ...and every few minutes, for what was missed (a restart, a browser that was busy, payslips signed before this)
    setInterval(run, 3 * 60 * 1000).unref();
    nudge(15000);
  }

  // The signed payslip as a PDF: the employee's own (?month=2026-11&period=1), or for the admin anyone's (&employee_id=)
  app.get('/api/payslips/signed-pdf', async (req, res) => {
    const user = identity(req);
    if (!user) return res.status(401).json({ message: 'Please sign in again.' });
    const q = req.query || {}, month = String(q.month || ''), period = Number(q.period);
    const employeeId = user.role === 'admin' ? Number(q.employee_id) : Number(user.id);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || ![1, 2].includes(period) || !(employeeId > 0)) return res.status(400).json({ message: 'Choose a payslip.' });
    const pool = getPool();
    if (!pool) return res.status(503).json({ message: 'The database is not connected yet. Try again in a moment.' });
    try {
      await ensureTable(pool);
      const [[slip]] = await pool.query('SELECT * FROM employee_payslips WHERE employee_id = ? AND month = ? AND period = ?', [employeeId, month, period]).catch(none);
      if (!slip) return res.status(404).json({ message: 'This payslip was not found.' });
      const [signs] = await pool.query('SELECT id FROM payslip_signatures WHERE employee_id = ? AND month = ? AND period = ? AND fingerprint = ? ORDER BY id DESC LIMIT 1', [employeeId, month, period, fingerprint(slip)]);
      if (!signs.length) return res.status(404).json({ message: user.role === 'admin' ? 'This payslip is not signed (or it changed after it was signed).' : 'Sign this payslip first; then you can download it.' });
      const [[copy]] = await pool.query('SELECT p.pdf_path, u.full_name, u.username FROM signed_payslips p LEFT JOIN users u ON u.id = p.employee_id WHERE p.signature_id = ?', [signs[0].id]);
      const file = copy ? diskOf(copy.pdf_path) : '';
      if (!copy || !file || !fs.existsSync(file)) {
        // not made yet (just signed), or its file was taken out of the folder: made now, in the background
        if (copy) await pool.query('DELETE FROM signed_payslips WHERE signature_id = ?', [signs[0].id]);
        state.failed.delete(signs[0].id);
        nudge(300);
        return res.status(409).json({ message: off ? 'Signed payslip PDFs are switched off on this server.' : 'The PDF of this signed payslip is being made. Try again in a minute.', making: !off });
      }
      res.set('Cache-Control', 'private, no-store');
      res.download(file, downloadName(copy.full_name || copy.username, month, period));
    } catch (error) {
      console.error('Signed payslips:', error.message);
      res.status(503).json({ message: 'The signed payslip could not be read. Try again in a moment.' });
    }
  });
  return { nudge, run, DIR };
}

module.exports = { registerSignedPayslips, DIR, diskOf }; // (diskOf: the payslip records' ZIP - payslip-records.js)
