// Files attached to a request (owner asked 2026-10-12: "add a file attachments on the requests on the leave requests").
// An employee can attach up to five files (three until 2026-11-03) - a medical certificate, a photo, a letter - to a leave
// request, when they file it. HR sees them with the request; the employee sees them in their Leave history. (A Saturday
// pay filing's files - kind 'saturday' - went with that filing on 2026-12-09: scripts/pay-old-saturdays.js deletes them.)
// An incident report's evidence (a photo, a document) is kept the same way since 2026-10-16 (kind 'incident'; the form
// sent it inside the report and the server dropped it). It gets no office copy below: those are for leave filings.
//
// Where they are kept: data/employee-files/requests/, beside the employee's other documents, so they travel with the
// data folder and leave with the employee (employee-removal.js finds any '/employee-files/...' path in a record).
// Unlike the rest of that folder, this part is NOT open to anyone with the address: guard() answers only the employee
// who attached the file, and HR.
//
// Kept strict because these files are handed back to HR's browser: only pictures, PDF, Word and plain text; the type
// is told from the file's own first bytes, never from its name; the stored name's ending is ours.
const fs = require('fs');
const path = require('path');
const { identity } = require('./notifications');

//
// The office's copy (owner asked 2026-10-12: "add in on the folder of the test so we have a local copy of it, add a
// folder on it so it can be identified immediately"). Beside the system's own copy, every attached file is also copied to
//     leave-attachments/<Employee name> (ID n)/<dates> <Leave type> (No. n)/<the file's own name>
// in the project folder, so a certificate can be found by employee and by request without opening the system.
// They are copies: moving, renaming or deleting one changes nothing in the system (a missing one is made again when the
// server starts, or when that employee attaches a file). That folder is never served by the web server. Each copy's
// place is kept in copy_path, written like a served path ('/leave-attachments/...') so that removing an employee takes
// the copies along with their other files, and putting them back returns them (employee-removal.js).
const DIR = path.join(__dirname, 'data', 'employee-files', 'requests');
const PUBLIC = '/employee-files/requests/';
const COPY_DIR = path.join(__dirname, 'leave-attachments');
const COPY_PUBLIC = '/leave-attachments/';
const MAX_BYTES = 5 * 1024 * 1024, MAX_FILES = 5, NAME_MAX = 120;
const TABLE = `CREATE TABLE IF NOT EXISTS request_attachments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  employee_id INT NOT NULL,
  kind VARCHAR(12) NOT NULL,
  ref VARCHAR(20) NOT NULL,
  file_name VARCHAR(160) NOT NULL,
  file_path VARCHAR(255) NOT NULL,
  mime VARCHAR(100) NOT NULL,
  size INT NOT NULL,
  copy_path VARCHAR(500) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  KEY request_file (kind, ref, employee_id),
  UNIQUE KEY request_file_path (file_path)
)`;
// what a file is, from its own first bytes: [type, the ending it is stored with, shown in the browser (true) or downloaded]
const starts = (bytes, hex) => bytes.subarray(0, hex.length / 2).toString('hex') === hex;
function typeOf(bytes, claimed) {
  if (starts(bytes, 'ffd8ff')) return ['image/jpeg', '.jpg', true];
  if (starts(bytes, '89504e470d0a1a0a')) return ['image/png', '.png', true];
  if (starts(bytes, '52494646') && bytes.subarray(8, 12).toString('latin1') === 'WEBP') return ['image/webp', '.webp', true];
  if (starts(bytes, '25504446')) return ['application/pdf', '.pdf', true];
  if (starts(bytes, '504b0304') && /wordprocessingml|msword|officedocument/.test(claimed)) return ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.docx', false];
  if (starts(bytes, 'd0cf11e0a1b11ae1') && /msword/.test(claimed)) return ['application/msword', '.doc', false];
  // plain text: said to be text, and nothing in it but text
  if (/^text\/plain/.test(claimed) && !bytes.subarray(0, 4096).some((byte) => byte === 0 || (byte < 9) || (byte > 13 && byte < 32))) return ['text/plain', '.txt', false];
  return null;
}
const safe = (text) => String(text || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'file';
// the name as the employee's file had it, tidied for showing (no path, no odd characters)
const shownName = (name, ending) => { const base = String(name || '').split(/[\\/]/).pop().replace(/[\u0000-\u001f<>:"|?*]/g, '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX) || 'file'; return /\.[a-z0-9]{1,5}$/i.test(base) ? base : base + ending; };
// The endings each type's files go by (the first is the one a file is given).
const ENDINGS = { 'image/jpeg': ['.jpg', '.jpeg', '.jpe', '.jfif'], 'image/png': ['.png'], 'image/webp': ['.webp'], 'application/pdf': ['.pdf'], 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'], 'application/msword': ['.doc'], 'text/plain': ['.txt'] };
// A name ends the way its file really is (2026-10-16: a test file "test.pdf.vbs", plain text, was copied into
// leave-attachments/ as a VBScript program that Windows showed as "test.pdf", and a double-click would have run it).
// An ending that does not fit is replaced ("x.pdf.vbs" -> "x.pdf.txt"); a name without one gets one ("Scan 12.10.2026" -> "Scan 12.10.2026.pdf").
const fitName = (name, mime) => {
  const endings = ENDINGS[mime] || ['.bin'], own = (/\.[a-z0-9]{1,5}$/i.exec(name) || [''])[0];
  if (endings.includes(own.toLowerCase())) return name;
  return ((/^\.[a-z]/i.test(own) ? name.slice(0, name.length - own.length) : name) || 'file') + endings[0];
};

let ready = null;
// (a table made before the office's copies existed gets its copy_path column)
const ensureTable = (pool) => {
  if (!ready) ready = pool.query(TABLE)
    .then(() => pool.query('ALTER TABLE request_attachments ADD COLUMN copy_path VARCHAR(500) NULL').catch((error) => { if (!error || error.code !== 'ER_DUP_FIELDNAME') throw error; }))
    .catch((error) => { ready = null; throw error; });
  return ready;
};

// ---- the office's copies: leave-attachments/<Employee name> (ID n)/<request>/<file name>
// a name Windows takes for a folder or a file: readable, not too long, nothing that means something in a path
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;
const plain = (text, max) => { const out = String(text || '').normalize('NFC').replace(/[\u0000-\u001f<>:"/\\|?*#]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max).replace(/[. ]+$/, ''); return RESERVED.test(out) ? '_' + out : out; };
const personFolder = (id, who) => `${plain((who && (who.full_name || who.username)) || '', 50) || 'Employee'} (ID ${id})`;
// "2026-10-29 to 2026-10-30 Sick Leave (No. 45)", "2026-11-03 Half Day (No. 46)"
const requestFolder = (row) => `${row.start_date ? row.start_date + (row.end_date && row.end_date !== row.start_date ? ' to ' + row.end_date : '') + ' ' : ''}${plain(row.leave_type, 30) || 'Leave'} (No. ${row.ref})`;
const copyName = (fileName) => { const ending = (/\.[a-z0-9]{1,5}$/i.exec(fileName) || [''])[0]; return (plain(String(fileName).slice(0, String(fileName).length - ending.length), 80) || 'file') + ending; };
const foldersIn = (dir) => { try { return fs.readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name); } catch { return []; } };
// a name no other file of that folder has: "scan.pdf", then "scan (2).pdf"
const freeName = (dir, taken, wanted) => {
  const ending = path.extname(wanted), base = wanted.slice(0, wanted.length - ending.length);
  for (let n = 1; n < 500; n += 1) { const name = n === 1 ? wanted : `${base} (${n})${ending}`; if (!taken.has(name.toLowerCase()) && !fs.existsSync(path.join(dir, name))) return name; }
  return `${base} ${Date.now()}${ending}`;
};

// (left in the folder once, for whoever opens it)
const COPY_NOTE = [
  'LEAVE ATTACHMENTS - copies kept by the HR system',
  '',
  'One folder per employee. Inside it, one folder per request, named by its dates and its leave type.',
  'The files are the ones the employee attached when filing that request.',
  '',
  'These are copies. The HR system keeps its own, so moving, renaming or deleting a file here changes',
  'nothing in the system. A copy that goes missing is made again the next time the server starts.',
  '',
  'When an employee is removed from the system, their folder here goes with them into their backup',
  'copy (the removed-employees folder).',
  ''
].join('\r\n');

// the folder itself, with its note (made when the server starts, so it is there to be found before the first file comes)
const openCopies = () => { fs.mkdirSync(COPY_DIR, { recursive: true }); if (!fs.existsSync(path.join(COPY_DIR, '_READ ME.txt'))) fs.writeFileSync(path.join(COPY_DIR, '_READ ME.txt'), COPY_NOTE); };

// Makes one employee's copies match the records: their folder carries their current name, every attachment has its copy
// in its request's folder, ending the way the file really is (fitName). A file that is already there is never replaced,
// and nothing is deleted.
async function copyFor(pool, employeeId) {
  const [rows] = await pool.query(
    `SELECT a.id, a.kind, a.ref, a.file_name, a.file_path, a.mime, a.copy_path, l.leave_type,
            DATE_FORMAT(l.start_date, '%Y-%m-%d') AS start_date, DATE_FORMAT(l.end_date, '%Y-%m-%d') AS end_date
     FROM request_attachments a
     LEFT JOIN leave_requests l ON a.kind = 'leave' AND l.id = CAST(a.ref AS UNSIGNED) AND l.employee_id = a.employee_id
     WHERE a.employee_id = ? AND a.kind = 'leave' ORDER BY a.id`, [employeeId]); // (a leave's files only: incident evidence has no office copy)
  if (!rows.length) return;
  const [[who]] = await pool.query('SELECT full_name, username FROM users WHERE id = ?', [employeeId]);
  if (!who) return;
  openCopies();
  const person = personFolder(employeeId, who), personDir = path.join(COPY_DIR, person);
  // the employee was renamed since: their folder is renamed with them, not made a second time
  if (!fs.existsSync(personDir)) {
    const earlier = foldersIn(COPY_DIR).find((name) => name.endsWith(` (ID ${employeeId})`));
    if (earlier) { try { fs.renameSync(path.join(COPY_DIR, earlier), personDir); } catch { /* in use: a new folder is made beside it */ } }
  }
  const taken = new Map(); // request folder -> the names given in it during this pass
  for (const row of rows) {
    try {
      const folder = requestFolder(row), dir = path.join(personDir, folder);
      const names = taken.get(folder) || taken.set(folder, new Set()).get(folder);
      // where the record says its copy is: [their folder, the request's folder, the file]
      const kept = typeof row.copy_path === 'string' && row.copy_path.startsWith(COPY_PUBLIC) ? row.copy_path.slice(COPY_PUBLIC.length).split('/') : [];
      const now = kept.length === 3 ? path.join(personDir, kept[1], kept[2]) : '';
      let name = '';
      if (now && fs.existsSync(now) && kept[1] === folder && !names.has(kept[2].toLowerCase()) && fitName(kept[2], row.mime) === kept[2]) name = kept[2]; // in its place
      else {
        fs.mkdirSync(dir, { recursive: true });
        name = freeName(dir, names, kept.length === 3 && kept[1] === folder ? fitName(kept[2], row.mime) : copyName(fitName(row.file_name, row.mime)));
        if (now && fs.existsSync(now)) fs.renameSync(now, path.join(dir, name)); // its request's folder is named differently now, or its ending did not fit
        else {
          const own = path.join(DIR, path.basename(row.file_path));
          if (!fs.existsSync(own)) continue; // the system's own file is gone: nothing to copy
          fs.copyFileSync(own, path.join(dir, name), fs.constants.COPYFILE_EXCL);
        }
      }
      names.add(name.toLowerCase());
      const place = COPY_PUBLIC + person + '/' + folder + '/' + name;
      if (place !== row.copy_path) await pool.query('UPDATE request_attachments SET copy_path = ? WHERE id = ?', [place, row.id]);
    } catch (error) { console.error('Leave attachments copy:', error.message); }
  }
}
// Folders left with nothing in them (a removed employee's, a request's) are taken away; a folder with anything in it stays.
function prune() {
  for (const person of foldersIn(COPY_DIR)) {
    if (!/ \(ID \d+\)$/.test(person)) continue;
    const at = path.join(COPY_DIR, person);
    for (const request of foldersIn(at)) { try { fs.rmdirSync(path.join(at, request)); } catch { /* something is in it */ } }
    try { fs.rmdirSync(at); } catch { /* something is in it */ }
  }
}
// (one at a time: two passes never work in the same folder together)
let copying = Promise.resolve(), copiedAll = false;
const inTurn = (work) => { copying = copying.then(work, work).catch((error) => { console.error('Leave attachments copy:', error.message); }); return copying; };
// once after the server starts: every attachment has its copy (one deleted by hand, or made before this existed)
const copyAll = (pool) => {
  if (copiedAll) return copying;
  copiedAll = true;
  return inTurn(async () => {
    openCopies();
    const [people] = await pool.query("SELECT DISTINCT employee_id FROM request_attachments WHERE kind = 'leave'");
    for (const { employee_id: id } of people) await copyFor(pool, id);
    prune();
  });
};
const outOf = (row) => ({ id: row.id, employee_id: row.employee_id, kind: row.kind, ref: row.ref, name: fitName(row.file_name, row.mime), mime: row.mime, size: Number(row.size) || 0, url: row.file_path, created_at: row.created_at });

// Only the employee who attached a file, and HR, may open it. Mounted in front of the folder (server.js).
function guard(getPool) {
  return async (req, res, next) => {
    const user = identity(req);
    if (!user) return res.status(401).type('text/plain').send('Please sign in to open this file.');
    let asked = '';
    try { asked = decodeURIComponent(req.path || '').replace(/^\/+/, ''); } catch { return res.sendStatus(400); }
    const name = path.basename(asked);
    if (!name || name !== asked || name.startsWith('.')) return res.sendStatus(404);
    try {
      const pool = getPool();
      if (!pool) return res.sendStatus(503);
      await ensureTable(pool);
      const [[row]] = await pool.query('SELECT employee_id, file_name, mime FROM request_attachments WHERE file_path = ? LIMIT 1', [PUBLIC + name]);
      if (!row) return res.sendStatus(404);
      if (user.role !== 'admin' && String(user.id) !== String(row.employee_id)) return res.sendStatus(403);
      // sent from here (not left to the open folder): its own type, never guessed by the browser, never kept by it
      const inline = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(row.mime), saveAs = encodeURIComponent(fitName(row.file_name, row.mime));
      res.type(row.mime).sendFile(path.join(DIR, name), { cacheControl: false, headers: { 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store', 'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${saveAs}"; filename*=UTF-8''${saveAs}` } }, (error) => { if (error && !res.headersSent) res.sendStatus(404); });
    } catch (error) { console.error('Request file:', error.message); if (!res.headersSent) res.sendStatus(503); }
  };
}

function registerRequestAttachments(app, getPool) {
  const start = (req, res) => {
    const user = identity(req);
    if (!user) { res.status(401).json({ message: 'Please sign in again.' }); return null; }
    const pool = getPool();
    if (!pool) { res.status(503).json({ message: 'Attachments are unavailable. Connect the database and try again.' }); return null; }
    return { user, pool };
  };
  const fail = (res, error) => { console.error('Request attachments:', error.message); res.status(503).json({ message: 'The file could not be attached. Try again in a moment.' }); };
  // shortly after the server starts (or, if the database was not up yet, the first time attachments are listed):
  // the office's copies are checked once
  setTimeout(() => { const pool = getPool(); if (pool) ensureTable(pool).then(() => copyAll(pool)).catch(() => {}); }, 8000).unref();

  // HR: every attachment. The employee: their own.
  app.get('/api/request-attachments', async (req, res) => {
    const ctx = start(req, res); if (!ctx) return;
    try {
      await ensureTable(ctx.pool);
      copyAll(ctx.pool);
      const [rows] = ctx.user.role === 'admin'
        ? await ctx.pool.query("SELECT * FROM request_attachments WHERE kind IN ('leave', 'incident') ORDER BY id DESC LIMIT 2000")
        : await ctx.pool.query("SELECT * FROM request_attachments WHERE employee_id = ? AND kind IN ('leave', 'incident') ORDER BY id DESC LIMIT 500", [ctx.user.id]);
      res.set('Cache-Control', 'no-store').json({ items: rows.map(outOf), max_files: MAX_FILES, max_bytes: MAX_BYTES });
    } catch (error) { fail(res, error); }
  });

  // The employee attaches one file to a request of their own that HR has not decided yet:
  // { kind: 'leave' | 'incident', ref: the leave's or report's number, name, data: 'data:...;base64,...' }
  app.post('/api/request-attachments', async (req, res) => {
    const ctx = start(req, res); if (!ctx) return;
    const { kind, name, data } = req.body || {}, ref = String((req.body || {}).ref ?? '');
    if (kind !== 'leave' && kind !== 'incident') return res.status(400).json({ message: 'Choose the request this file belongs to.' });
    if (!/^[1-9]\d{0,9}$/.test(ref)) return res.status(400).json({ message: 'Choose the request this file belongs to.' });
    const match = typeof data === 'string' ? /^data:([^;,]*)(?:;[^;,]*)*;base64,([A-Za-z0-9+/]+=*)$/.exec(data) : null;
    if (!match) return res.status(400).json({ message: 'That file could not be read. Choose it again.' });
    const bytes = Buffer.from(match[2], 'base64');
    if (!bytes.length) return res.status(400).json({ message: 'That file is empty.' });
    if (bytes.length > MAX_BYTES) return res.status(400).json({ message: 'A file can be 5 MB at most.' });
    const type = typeOf(bytes, String(match[1] || '').toLowerCase());
    if (!type) return res.status(400).json({ message: 'Attach a photo (JPG, PNG), a PDF, a Word document or a text file.' });
    try {
      await ensureTable(ctx.pool);
      // the request must be the employee's own and still waiting for HR
      if (kind === 'leave') {
        const [[leave]] = await ctx.pool.query('SELECT employee_id, status FROM leave_requests WHERE id = ?', [Number(ref)]);
        if (!leave || String(leave.employee_id) !== String(ctx.user.id)) return res.status(404).json({ message: 'That request was not found.' });
        if (String(leave.status || '').trim().toLowerCase() !== 'pending') return res.status(409).json({ message: 'Your admin has already decided this request, so a file can no longer be added.' });
      } else {
        const [[report]] = await ctx.pool.query('SELECT employee_id, status FROM incident_reports WHERE id = ?', [Number(ref)]);
        if (!report || String(report.employee_id) !== String(ctx.user.id)) return res.status(404).json({ message: 'That report was not found.' });
        if (String(report.status || 'Submitted').trim().toLowerCase() !== 'submitted') return res.status(409).json({ message: 'Your admin has already decided this report, so a file can no longer be added.' });
      }
      const [[{ n }]] = await ctx.pool.query('SELECT COUNT(*) AS n FROM request_attachments WHERE kind = ? AND ref = ? AND employee_id = ?', [kind, ref, ctx.user.id]);
      if (Number(n) >= MAX_FILES) return res.status(409).json({ message: `A request can have ${MAX_FILES} files at most.` });
      const [[who]] = await ctx.pool.query('SELECT username FROM users WHERE id = ?', [ctx.user.id]);
      const shown = fitName(shownName(name, type[1]), type[0]);
      const stored = `${safe(who && who.username)}-${kind}-${safe(ref)}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safe(shown.replace(/\.[a-z0-9]{1,5}$/i, ''))}${type[1]}`;
      fs.mkdirSync(DIR, { recursive: true });
      fs.writeFileSync(path.join(DIR, stored), bytes);
      try {
        const [made] = await ctx.pool.query('INSERT INTO request_attachments (employee_id, kind, ref, file_name, file_path, mime, size) VALUES (?, ?, ?, ?, ?, ?, ?)', [ctx.user.id, kind, ref, shown, PUBLIC + stored, type[0], bytes.length]);
        await inTurn(() => copyFor(ctx.pool, ctx.user.id)); // the office's copy, in leave-attachments/ (the attachment stands even if that copy fails)
        const [[row]] = await ctx.pool.query('SELECT * FROM request_attachments WHERE id = ?', [made.insertId]);
        res.status(201).json({ success: true, attachment: outOf(row) });
      } catch (error) { try { fs.unlinkSync(path.join(DIR, stored)); } catch { /* nothing was kept */ } throw error; }
    } catch (error) { fail(res, error); }
  });
}

module.exports = { registerRequestAttachments, guard, ensureTable, prune, DIR, COPY_DIR, MAX_BYTES, MAX_FILES };
