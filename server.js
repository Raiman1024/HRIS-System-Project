// Room for 16 background jobs at once instead of Node's 4 (2026-10-19: a crowd signing in filled all 4 with password
// checks, and every page, file and photo waited behind them). Must be set before anything starts one.
process.env.UV_THREADPOOL_SIZE = process.env.UV_THREADPOOL_SIZE || '16';
require('dotenv').config();

const express = require('express');
const fs = require('fs');
const path = require('path');
const fileDatabase = require('./file-database'); // the database as a file in the folder (data/hr.sqlite, database.js)
const { databaseSettings, databaseName } = require('./database');
const { execFileSync } = require('child_process');
const starterAccounts = require('./starter-accounts'); // accounts still on their starter password
const firstPassword = require('./first-password'); // new accounts' one-time passwords
const { startAutoExport } = require('./scripts/export-db');
const { startLocalDatabaseBackup } = require('./scripts/local-database');
const { moveStoredFilesToDisk, ensureIndexes } = require('./scripts/db-maintenance');
const announcementFiles = require('./announcement-files'); // announcement attachments as files in data/announcement-files
const passwords = require('./passwords');

const app = express();
// The doors this site opens (2026-10-29): PORT=80,3000 opens both, so the office address (http://hris.example.com) works without a port while
// old :3000 bookmarks keep working. One site, one database; the first door is the main one.
const PORTS = [...new Set(String(process.env.PORT || '').split(',').map(Number).filter((port) => port > 0))];
if (!PORTS.length) PORTS.push(3000);
const PORT = PORTS[0];
// Apache on this same computer can be the front door (2026-10-29: the office address on port 80, which Apache
// shares with another program). A visit it passes on comes from 127.0.0.1, so the visitor's own address and http/https
// are read from what Apache adds (X-Forwarded-For / -Proto); otherwise every visitor would share one address and the
// sign-in tries below would lock everyone out at once. Only this computer is trusted with those; visits straight to
// the HRIS ports are not affected.
app.set('trust proxy', 'loopback');

// Uploaded document contents are only needed when a file is opened, not in every employee lookup. A password never
// leaves the server, not even for HR (owner asked 2026-10-14: the employee list showed every password).
function stripHeavyUserFields(row) {
  if (row) { delete row.nbi_clearance_data; delete row.password; }
  return row;
}
// What the employee list gives each admin page (owner asked 2026-10-14: each page gets only what it uses). An employee's
// personal details - birth date, home, contacts, family, government numbers, documents - go only to the Employees page
// (?view=full); the printed payslips also show the government numbers (?view=payslip).
const PERSONAL_FIELDS = ['birth_date', 'gender', 'civil_status', 'contact_number', 'address', 'emergency_contact', 'emergency_number', 'emergency_relationship',
  'tin', 'sss', 'philhealth', 'pagibig', 'nbi_clearance', 'nbi_clearance_name', 'barangay_clearance', 'barangay_clearance_name', 'police_clearance', 'police_clearance_name', 'resume', 'resume_name',
  'file_201', 'file_201_name'];
const GOVERNMENT_NUMBERS = ['tin', 'sss', 'philhealth', 'pagibig'];
// An account's birth date and hire date as plain days, 'YYYY-MM-DD', the way leave and overtime dates are sent (owner,
// 2026-11-09: a birth date of Feb 7 showed as Feb 6). mysql2 reads a DATE column as midnight Manila time, which reaches
// the browser as 4 pm the day before in world time ("1996-02-06T16:00:00.000Z"): the Employees page kept its first 10
// characters, showed the day before, and saving Edit information wrote that day back - one day earlier each save.
const USER_DAYS = "DATE_FORMAT(birth_date, '%Y-%m-%d') AS birth_date, DATE_FORMAT(date_hired, '%Y-%m-%d') AS date_hired";
// Pages that only need times (dashboards, overview) ask for ?photos=0 to skip the base64 photos.
// The photo is still reachable by URL (its saved file, or /api/attendance-photo/:id for records stored only in MySQL),
// so the page downloads each photo only when it is actually shown.
function withoutPhotos(req, rows) {
  if (req.query.photos !== '0') return rows;
  return rows.map(({ image_data, ...row }) => ({
    ...row,
    image_path: row.image_path || (image_data ? `/api/attendance-photo/${row.id}` : null)
  }));
}

// One failing request must not take the whole server down ("site can't be reached").
process.on('unhandledRejection', (reason) => {
  console.error('Unhandled promise rejection:', reason && reason.stack ? reason.stack : reason);
});
process.on('uncaughtException', (error) => {
  console.error('Uncaught exception:', error && error.stack ? error.stack : error);
});

app.use(express.json({ limit: '10mb' }));
// A sign-in made with a new account's one-time password (first-password.js) can do one thing: choose the account's own
// password (or sign out). Everything else is refused until then, so the window on the page can not be gone around.
const FIRST_SIGN_IN_ALLOWED = new Set(['/api/set-password', '/api/logout', '/api/login', '/api/whoami']);
app.use((req, res, next) => {
  // (in small letters: Express answers /API/... with the same routes, so that must be held back too)
  const where = req.path.toLowerCase();
  if (!where.startsWith('/api/') || FIRST_SIGN_IN_ALLOWED.has(where)) return next();
  const user = notificationService.identity(req);
  if (user && user.setPassword) return res.status(403).json({ mustSetPassword: true, message: 'Choose your own password first.' });
  next();
});
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
// A developer account sees every value as ********* and cannot open files or touch accounts (developer.js, owner
// 2026-11-09). Before everything else that answers, the file folders included.
app.use(require('./developer').developerGuard);
// Maintenance mode (maintenance.js): while the admin has it on, employees see the maintenance page and can only record
// Time In / Out there. Before the pages and the other routes, so it answers first.
require('./maintenance').registerMaintenance(app, { identity: (req) => notificationService.identity(req), broadcast: () => notificationService.broadcastUpdate() });
// Pages must always be revalidated: a cached page keeps asking for old asset
// versions, so CSS/JS updates never reach phones. Assets stay cacheable.
// Overview, Calendar and Time In / Out are one page: the tab addresses serve it directly and the page opens
// the matching tab, so switching tabs never loads a new page.
app.get(['/attendance-calendar.html', '/attendance-time.html'], (req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'public', 'employee-attendance.html'));
});
// The employees' Announcements page is not the admin's: an admin who lands on it (an old link, the sign-in page's
// "Read") goes to their own Announcements page. There the admin saw "Reply to Admin" (owner, 2026-10-19).
// (A developer account in its Employee mode - app.js, owner 2026-11-13 - stays: it is looking at the employee pages.)
app.get('/announcements.html', (req, res, next) => {
  const user = notificationService.identity(req);
  const employeeMode = !!user && !!user.developer && /(?:^|;\s*)hr-dev-employee-mode=1(?:;|$)/.test(req.headers.cookie || '');
  if (user && user.role === 'admin' && !employeeMode) return res.redirect('/admin-announcements.html');
  next();
});
// The holiday list the pages load: the built-in Philippine holidays with the days HR added on top (holidays.js).
// Before the static files, so this answers instead of the plain file.
app.get('/philippine-holidays.js', require('./holidays').script(() => pool));
// The version under the Sign in button (owner, 2026-10-21): the version tag this copy is on (CLAUDE.md "Versions"),
// read once at start. A copy with changes after its tag - a programmer's beta - shows the NEXT version as beta testing
// (owner, 2026-11-11: "2.31 is on the live server and on ours should be 2.32 (beta testing) to avoid confusion"; until
// then it showed "v0.2.31 · test build", the same number as live). Without git or a tag nothing is shown.
const appVersion = (() => {
  try {
    const found = execFileSync('git', ['describe', '--tags', '--match', 'v[0-9]*'], { cwd: __dirname, stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000 }).toString().trim();
    const [, major, minor, fix, newer] = /^v(\d+)\.(\d+)\.(\d+)(-\d+-g[0-9a-f]+)?$/.exec(found) || [];
    if (!major) return '';
    return newer ? `v${major}.${minor}.${Number(fix) + 1} · beta testing` : `v${major}.${minor}.${fix}`;
  } catch { return ''; }
})();
app.get('/version.js', (req, res) => {
  res.set({ 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-cache' });
  res.send(`(function () { var line = document.getElementById('appVersion'), version = ${JSON.stringify(appVersion)}; if (line && version) { line.textContent = version; line.hidden = false; } })();\n`);
});
app.use(express.static(path.join(__dirname, 'public'), {
  setHeaders: (res, filePath) => {
    const req = res.req;
    if (filePath.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache');
    // Versioned assets (?v=...) change URL whenever they change, so phones can keep them without
    // re-checking on every page switch. Unversioned CSS/JS keep revalidating; images keep a day.
    else if (req && req.query && req.query.v) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    else if (/\.(png|jpe?g|svg|webp|gif|ico|woff2?)$/i.test(filePath)) res.setHeader('Cache-Control', 'public, max-age=86400');
  }
}));

const attendanceImageDir = path.join(__dirname, 'attendance-images');
const employeesDataFile = path.join(__dirname, 'data', 'employee-db', 'employees.json');
const employeeFilesDir = path.join(__dirname, 'data', 'employee-files');
// A saved attendance photo never changes (one file per employee and second), so phones keep it instead of asking for
// it again each time the Time In / Out page redraws — on weak Wi-Fi that request is what left the photo box empty.
// Uploaded files are not open to anyone with the address (owner asked 2026-10-14): a profile picture opens for anyone
// signed in; a clearance, a résumé or an attendance photo only for its own employee and HR. Request attachments have
// their own guard (request-attachments.js). `ownerOf` finds whose a file is, from its address.
function filesFor(ownerOf) {
  return async (req, res, next) => {
    const user = notificationService.identity(req);
    if (!user) return res.status(401).type('text/plain').send('Please sign in to open this file.');
    let asked;
    try { asked = req.baseUrl + decodeURIComponent(req.path); } catch { return res.sendStatus(400); }
    if (user.role === 'admin' || asked.startsWith('/employee-files/profile/') || asked.startsWith('/employee-files/requests/')) return next();
    try {
      if (!pool) return res.sendStatus(503);
      const owner = await ownerOf(asked);
      return owner != null && String(owner) === String(user.id) ? next() : res.sendStatus(403);
    } catch (error) { console.error('[files]', error.message); return res.sendStatus(500); }
  };
}
const attendancePhotoOwner = async (asked) => { const [[row]] = await pool.query('SELECT employee_id FROM attendance WHERE image_path = ? LIMIT 1', [asked]); return row ? row.employee_id : null; };
const documentOwner = async (asked) => { const [[row]] = await pool.query('SELECT id FROM users WHERE ? IN (nbi_clearance, nbi_clearance_name, barangay_clearance, police_clearance, resume, file_201) LIMIT 1', [asked]); return row ? row.id : null; };
app.use('/attendance-images', filesFor(attendancePhotoOwner), express.static(attendanceImageDir, { maxAge: '30d', immutable: true }));
app.use('/employee-files', filesFor(documentOwner));
// Profile pictures have a second copy in the database (profile-image-backup.js): a picture whose file is missing is
// written back just before the folder is served, so it still loads.
const profilePictures = require('./profile-image-backup')({ dir: path.join(employeeFilesDir, 'profile'), sanitizeFileName });
app.use('/employee-files/profile', profilePictures.restoreOnMiss(() => pool));
// A profile picture never changes either (a new picture gets a new file name), so the browser keeps it, as the attendance
// photos above: asked for again on every page, the top bar's photo circle stayed empty until the server answered and the
// photo kept popping in on each refresh or module change (owner, 2026-12-09).
app.use('/employee-files/profile', express.static(path.join(employeeFilesDir, 'profile'), { maxAge: '30d', immutable: true }));
// Files attached to a request (request-attachments.js) sit in this folder too, but only their owner and HR may open them
app.use('/employee-files/requests', require('./request-attachments').guard(() => pool));
app.use('/employee-files', express.static(employeeFilesDir));

let pool = null;
let dbReady = false;
const notificationRepliesFile = path.join(__dirname, 'data', 'notification-replies.json');
const notificationReplies = fs.existsSync(notificationRepliesFile) ? JSON.parse(fs.readFileSync(notificationRepliesFile, 'utf8')) : [];
const notificationService = require('./notifications');
// Who may use a route (owner asked 2026-10-14: some answered anyone, signed in or not): the signed-in user, or null once
// the refusal is sent. adminOnly also turns away an employee.
function signedIn(req, res) {
  const user = notificationService.identity(req);
  if (!user) res.status(401).json({ message: 'Please sign in again.' });
  return user;
}
function adminOnly(req, res) {
  const user = signedIn(req, res);
  if (user && user.role !== 'admin') { res.status(403).json({ message: 'Only administrators can do this.' }); return null; }
  return user;
}
// A failure is told in plain words; its details (which show how the system is built) go only to the server's log
function failed(res, error, message = 'Something went wrong. Please try again.') {
  console.error('[api]', error && error.message ? error.message : error);
  return res.status(500).json({ message });
}
notificationService.registerNotifications(app, () => pool, notificationReplies);
// A payslip made before its cutoff is over counts the days so far and keeps itself up to date until the cutoff is final.
// (registered before the routes it watches, so it hears about every change to attendance, leave, overtime and pay dates)
require('./payslip-follow').registerPayslipFollow(app, () => pool);
// A picture of every payslip, kept in payroll-photos/ in the project folder (registered before the routes, so a payslip
// that is made, changed, signed or removed is photographed again right after)
require('./payroll-photos').registerPayrollPhotos(app, () => pool, { port: PORT });
// A PDF of every signed payslip, for the employee to download (signed-payslips.js, 2026-11-19); before the payslip routes,
// so that it hears each signature
require('./signed-payslips').registerSignedPayslips(app, () => pool, { port: PORT });
// Payslip records: every payslip by its payday, any dates - the list, an Excel file, the signed PDFs as a ZIP (2026-11-19)
require('./payslip-records').registerPayslipRecords(app, () => pool);
// 13th month pay: the basic pay earned in the year ÷ 12, with what the admin typed (2026-12-02); before PUT /api/payroll/:employeeId
require('./thirteenth-month').registerThirteenthMonth(app, () => pool);
require('./request-attachments').registerRequestAttachments(app, () => pool);
const payslipService = require('./payslips')(app, () => pool);
require('./payroll-dates')(app, () => pool);
require('./overtime').registerOvertime(app, () => pool);
require('./acknowledgements').registerAcknowledgements(app, () => pool); // (announcements: Acknowledge, in place of comments)
require('./attendance-export').registerAttendanceExport(app, () => pool); // (the admin's attendance download as an Excel file, 2026-11-11)
// Pay setup: each employee's pay items typed once, used by every payroll after that
require('./pay-setup').registerPaySetup(app, () => pool);
require('./late-rule').registerLateRule(app, () => pool); // (the admin's late deduction rule: by pay, per minute or per late; 2026-11-13)
// The admin's work schedule: Saturday office work on or off, and the shift's hours, each from a day (2026-12-09); the
// pages get it in /work-schedule-changes.js, and it is read into the rules when the database opens (initDatabase)
const workScheduleAdmin = require('./work-schedule-admin');
workScheduleAdmin.registerWorkSchedule(app, () => pool);
require('./auto-payroll').registerAutoPayroll(app, () => pool, payslipService);
// The check before payslips reach the employees (payroll-check.js): POST /api/payroll-check, used by Create payslips
require('./payroll-check').registerPayrollCheck(app, () => pool);
// Holidays HR adds on top of the built-in Philippine list (a newly declared or a local holiday)
require('./holidays').registerHolidays(app, () => pool);
// HR adjusts a day's Time In / Time Out (the recorded time is kept, with who, when and why)
require('./attendance-adjust').registerAttendanceAdjust(app, () => pool);
// A change to a day whose payslip was already made marks that payslip (status, leave decision: the routes below)
const payslipStale = require('./payslip-stale');
const { actorName } = require('./developer'); // (who made a change: an admin's name, a developer's "Dev Ryan" - 2026-12-02)
// HR removes an employee: everything of theirs leaves the system after a backup copy is written to removed-employees/
const employeeRemoval = require('./employee-removal').registerEmployeeRemoval(app, () => pool, { sanitizeFileName, replies: notificationReplies, repliesFile: notificationRepliesFile });
// The secure (https) address beside the usual one, so a phone can take its attendance photo inside the page
const secureDoor = require('./https-door');
secureDoor.registerSecureDoor(app);
// Sign-in attempts (owner asked 2026-10-14; 2026-10-21: 3 tries, then 5 minutes - it was 10 tries, then 15 minutes;
// 2026-11-03: "on the too many wrong tries 1 minute only"): after 3 wrong passwords for one username from one address,
// that pair waits 1 minute before it can try again; then it
// has 3 tries again. A wrong try older than 15 minutes is forgotten, and the right password clears them. (The built-in
// "admin / admin123" and "employee / employee123" accounts, which signed in even when no such account was in the
// database, were removed on 2026-10-14.) The puzzle that came before every sign-in (2026-10-21) was taken out on
// 2026-10-28 (owner: "we remove captcha", chose: completely), came back on 2026-10-30 (#74) and was taken out again the
// same day (the supervisor's call): these tries are the guard against guessing.
const SIGN_IN_TRIES = 3, SIGN_IN_COOLDOWN_MS = 1 * 60 * 1000, SIGN_IN_FORGET_MS = 15 * 60 * 1000;
const signInFailures = new Map(); // "address|username" -> { count, last, until }
const signInKey = (req, username) => (req.ip || '') + '|' + String(username || '').trim().toLowerCase();
// the milliseconds that pair still has to wait (0: it may try)
function signInBlocked(key) {
  const entry = signInFailures.get(key);
  if (!entry) return 0;
  const now = Date.now();
  if (entry.until > now) return entry.until - now;
  if (entry.until || now - entry.last > SIGN_IN_FORGET_MS) signInFailures.delete(key);
  return 0;
}
// a wrong password: the milliseconds to wait if that was the last try (0: it may try again)
function signInFailed(key) {
  const now = Date.now();
  let entry = signInFailures.get(key);
  if (!entry || entry.until || now - entry.last > SIGN_IN_FORGET_MS) entry = { count: 0, last: now, until: 0 };
  entry.count += 1;
  entry.last = now;
  if (entry.count >= SIGN_IN_TRIES) entry.until = now + SIGN_IN_COOLDOWN_MS;
  signInFailures.delete(key);
  signInFailures.set(key, entry);
  // (the oldest go first: it never grows without end, and a flood of made-up names cannot wipe the others' waits)
  while (signInFailures.size > 5000) signInFailures.delete(signInFailures.keys().next().value);
  return entry.until ? SIGN_IN_COOLDOWN_MS : 0;
}
// "Too many wrong tries. Try again in 4:59." and the seconds left, for the sign-in page's countdown
const signInWait = (ms) => {
  const seconds = Math.ceil(ms / 1000);
  return { message: `Too many wrong tries. Try again in ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}.`, retryAfter: seconds };
};

const attendanceFallbackFile = path.join(__dirname, 'data', 'attendance-fallback.json');

function ensureAttendanceImageDir() {
  try {
    fs.mkdirSync(attendanceImageDir, { recursive: true });
  } catch (error) {
    console.warn('Unable to create attendance image directory:', error.message);
  }
}

function sanitizeFileName(value) {
  return String(value || 'employee')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'employee';
}

// Where an attendance photo goes and its bytes: { buffer, targetDir, filePath, publicPath }, or null when there is none
function attendanceImageTarget(imageData, employeeId, employeeName, attendanceType, timestamp) {
  if (typeof imageData !== 'string' || !imageData.trim()) {
    console.warn('saveAttendanceImageFile: no image data provided');
    return null;
  }

  const match = imageData.match(/^data:(image\/([a-zA-Z0-9.+-]+));base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) {
    console.warn('saveAttendanceImageFile: image data did not match data URI pattern (len=' + String(imageData && imageData.length) + ')');
    return null;
  }

  const mimeType = match[1];
  const ext = match[2].toLowerCase() === 'jpeg' ? 'jpg' : match[2].toLowerCase();
  const base64Payload = match[3].replace(/\s+/g, '');
  const buffer = Buffer.from(base64Payload, 'base64');
  if (!buffer || buffer.length === 0) return null;

  // Normalize attendanceType to folder name: prefer 'time-in' or 'time-out'
  const typeFolder = typeof attendanceType === 'string' && /time\s*out/i.test(attendanceType) ? 'time-out' : 'time-in';

  // derive date folder (YYYY-MM-DD) from timestamp or now
  const ts = timestamp ? new Date(timestamp) : new Date();
  const year = ts.getFullYear();
  const month = String(ts.getMonth() + 1).padStart(2, '0');
  const day = String(ts.getDate()).padStart(2, '0');
  const hours = String(ts.getHours()).padStart(2, '0');
  const minutes = String(ts.getMinutes()).padStart(2, '0');
  const seconds = String(ts.getSeconds()).padStart(2, '0');
  const dateFolder = `${year}-${month}-${day}`;
  const timeStampLabel = `${year}${month}${day}-${hours}${minutes}${seconds}`;
  const employeeLabel = sanitizeFileName(employeeName || `employee-${employeeId || 'unknown'}`);

  const targetDir = path.join(attendanceImageDir, typeFolder, dateFolder);
  const fileName = `${employeeLabel}-${timeStampLabel}.${ext}`;
  // (the public path is the one express static serves)
  return { buffer, targetDir, filePath: path.join(targetDir, fileName), publicPath: `/attendance-images/${typeFolder}/${dateFolder}/${fileName}` };
}
// Saves an attendance photo and returns its public path, or null - without making the server wait while the file is
// written (2026-10-15: in the Time In rush every request waited for each photo to reach the disk). Used by a Time In
// and by the start-up tidy-up (db-maintenance.js).
async function saveAttendanceImageFile(imageData, employeeId, employeeName, attendanceType, timestamp) {
  const target = attendanceImageTarget(imageData, employeeId, employeeName, attendanceType, timestamp);
  if (!target) return null;
  try {
    await fs.promises.mkdir(target.targetDir, { recursive: true });
    await fs.promises.writeFile(target.filePath, target.buffer);
    return target.publicPath;
  } catch (error) {
    console.warn('Unable to write attendance image file:', error.message);
    return null;
  }
}

function readAttendanceFallbackEntries() {
  try {
    if (!fs.existsSync(attendanceFallbackFile)) {
      return [];
    }

    const raw = fs.readFileSync(attendanceFallbackFile, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    console.warn('Unable to read attendance fallback data:', error.message);
    return [];
  }
}

function writeAttendanceFallbackEntries(entries) {
  try {
    fs.mkdirSync(path.dirname(attendanceFallbackFile), { recursive: true });
    fs.writeFileSync(attendanceFallbackFile, JSON.stringify(entries, null, 2));
  } catch (error) {
    console.warn('Unable to write attendance fallback data:', error.message);
  }
}

function readEmployeeDataEntries() {
  try {
    if (!fs.existsSync(employeesDataFile)) {
      return [];
    }
    const raw = fs.readFileSync(employeesDataFile, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    console.warn('Unable to read employee data entries:', error.message);
    return [];
  }
}

function writeEmployeeDataEntries(entries) {
  try {
    fs.mkdirSync(path.dirname(employeesDataFile), { recursive: true });
    fs.writeFileSync(employeesDataFile, JSON.stringify(entries, null, 2));
  } catch (error) {
    console.warn('Unable to write employee data entries:', error.message);
  }
}

function appendEmployeeDataEntry(entry) {
  const entries = readEmployeeDataEntries();
  entries.push(entry);
  writeEmployeeDataEntries(entries);
  return entry;
}

function ensureEmployeeDataDirs() {
  try {
    fs.mkdirSync(employeeFilesDir, { recursive: true });
  } catch (error) {
    console.warn('Unable to ensure employee files directory:', error.message);
  }
}

function getExtensionFromMime(mime) {
  const map = {
    'application/pdf': '.pdf',
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/gif': '.gif'
  };
  return map[mime] || '';
}

function saveEmployeeFile(fileData, originalName, employeeUsername, subfolder = 'nbi') {
  if (!fileData || typeof fileData !== 'string' || !originalName) {
    return null;
  }

  const match = fileData.match(/^data:(.+?);base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) {
    console.warn('saveEmployeeFile: unsupported file data format for', originalName);
    return null;
  }

  const mimeType = match[1];
  const base64Payload = match[2].replace(/\s+/g, '');
  const extension = path.extname(originalName) || getExtensionFromMime(mimeType) || '.bin';
  const safeName = sanitizeFileName(path.basename(originalName, extension));
  const safeUser = sanitizeFileName(employeeUsername || 'employee');
  const targetDir = path.join(employeeFilesDir, subfolder);
  try {
    fs.mkdirSync(targetDir, { recursive: true });
  } catch (error) {
    console.warn('Unable to create employee file directory:', error.message);
    return null;
  }

  const fileName = `${safeUser}-${Date.now()}-${safeName}${extension}`;
  const filePath = path.join(targetDir, fileName);
  try {
    fs.writeFileSync(filePath, Buffer.from(base64Payload, 'base64'));
    return `/employee-files/${subfolder}/${fileName}`;
  } catch (error) {
    console.warn('Unable to save employee file:', error.message);
    return null;
  }
}

// Profile pictures are image files under data/employee-files/profile; the database keeps the link.
function saveProfileImageFile(dataUrl, userId, username) {
  const match = typeof dataUrl === 'string' && dataUrl.match(/^data:image\/(png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) return null;
  const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
  const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
  if (!buffer.length) return null;
  const targetDir = path.join(employeeFilesDir, 'profile');
  const fileName = `${sanitizeFileName(username || 'employee')}-${userId}-${Date.now()}.${ext}`;
  try {
    fs.mkdirSync(targetDir, { recursive: true });
    fs.writeFileSync(path.join(targetDir, fileName), buffer);
    return `/employee-files/profile/${fileName}`;
  } catch (error) {
    console.warn('Unable to save profile picture:', error.message);
    return null;
  }
}
function removeProfileImageFile(publicPath) {
  if (typeof publicPath !== 'string' || !publicPath.startsWith('/employee-files/profile/')) return;
  const target = path.join(employeeFilesDir, 'profile', path.basename(publicPath));
  fs.promises.unlink(target).catch(() => {});
}

function appendAttendanceFallbackEntry(entry) {
  const entries = readAttendanceFallbackEntries();
  const normalizedEntry = {
    id: entry.id || `local-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    employee_id: entry.employee_id || entry.employeeId || null,
    attendance_type: entry.attendance_type || entry.type || 'Time In',
    notes: entry.notes || '',
    image_data: entry.image_data || entry.imageData || null,
    image_path: entry.image_path || entry.imagePath || null,
    timestamp: entry.timestamp || new Date().toISOString(),
    full_name: entry.full_name || 'Employee',
    ...entry
  };
  entries.push(normalizedEntry);
  writeAttendanceFallbackEntries(entries);
  return normalizedEntry;
}

// An email address the system saves (owner asked 2026-10-14: a specially built address could freeze the whole
// server inside the email library, nodemailer, which sent the reset links until 2026-12-04): one plain address of at
// most 254 characters - one @, a dot after it, and nothing that makes it a list, a group or a display name (spaces,
// line breaks, commas, semicolons, colons, brackets, double quotes, backslashes). The length is checked first, so the
// pattern never works on a long text.
const PLAIN_EMAIL = /^[^\s\x00-\x1f\x7f@,;:<>()[\]"\\]+@[^\s\x00-\x1f\x7f@,;:<>()[\]"\\]+\.[^\s\x00-\x1f\x7f@,;:<>()[\]"\\]+$/;
const plainEmail = (value) => typeof value === 'string' && value.length <= 254 && PLAIN_EMAIL.test(value);
const EMAIL_REFUSED = 'Enter a valid email address, like name@company.com.';

async function initDatabase() {
  ensureEmployeeDataDirs();
  const schemaPath = path.join(__dirname, 'sql', 'schema.sql');
  const schemaSql = fs.readFileSync(schemaPath, 'utf8');

  let setupPool = null;
  // The database is a file in the folder (database.js: data/hr.sqlite, or .env DB_FILE), 2026-12-03; XAMPP's MySQL is
  // not used. A copy has a database of its own: its own file.
  const settings = databaseSettings();

  try {
    // (made on the first start: schema.sql and the table commands below build it)
    setupPool = fileDatabase.createPool({ file: settings.file });
    await setupPool.query(schemaSql);
    await setupPool.query('ALTER TABLE attendance MODIFY COLUMN image_data LONGTEXT');
    pool = setupPool;
    setupPool = null;
    // (the admin's work schedule changes into the rules, before anything counts days - work-schedule-admin.js)
    await workScheduleAdmin.load(pool);

    dbReady = true;
    console.log(`Database initialized successfully (${databaseName(settings)}).`);
    try {
      // The announcements' extra columns (2026-10-15): they were added only when the first announcement was posted, and
      // until then the list (GET /api/announcements) failed with "Unknown column 'event_date'" on every page
      // (event_end_date, 2026-11-12: the last day of an announcement that runs several days - empty for a one-day one)
      for (const column of ['poll_options LONGTEXT NULL', 'event_date DATE NULL', 'poll_option_a VARCHAR(60) NULL', 'poll_option_b VARCHAR(60) NULL', 'event_end_date DATE NULL']) {
        try { await pool.query('ALTER TABLE announcements ADD COLUMN ' + column); } catch (error) { if (error.code !== 'ER_DUP_FIELDNAME') throw error; }
      }
      // an account still on its starter password (sql/schema.sql: admin123, employee123) is named here until it is changed
      // (and on the admin's bell since 2026-10-20 - starter-accounts.js)
      for (const name of await starterAccounts.check(pool)) console.warn(`[security] The account "${name}" still has its starter password. Change it in Employees > Edit information.`);
      const createdIndexes = await ensureIndexes(pool);
      if (createdIndexes.length) console.log('[db] indexes added:', createdIndexes.join(', '));
      const moved = await moveStoredFilesToDisk(pool, { saveAttendanceImageFile, saveEmployeeFile, saveProfileImageFile });
      if (moved.attendancePhotos || moved.nbiDocuments || moved.profilePhotos || moved.keptInDatabase) console.log('[db] stored files moved to disk:', JSON.stringify(moved));
      const movedAttachments = await announcementFiles.moveFromDatabase(pool);
      if (movedAttachments) console.log('[db] announcement attachments moved to disk:', movedAttachments);
      const pictures = await profilePictures.sync(pool);
      if (pictures.copied || pictures.restored || pictures.relinked || pictures.lost.length) console.log('[profile pictures]', JSON.stringify(pictures));
    } catch (error) {
      console.warn('[db] maintenance skipped:', error.message);
    }
    // An employee removed a moment before a restart must stay signed out
    await employeeRemoval.restoreBlocks(pool).catch((error) => console.warn('[remove employee] sign-in blocks not loaded:', error.message));
    startAutoExport(pool);
    startLocalDatabaseBackup(pool);
  } catch (error) {
    // Never drop or recreate the database automatically: schema.sql runs on every start,
    // so a routine error here must not wipe production data. Leave dbReady=false (API returns 503).
    dbReady = false;
    if (setupPool) {
      await setupPool.end().catch(() => {});
    }

    // (another program holding the file: most often a second server started on the same folder)
    if (/database is locked|SQLITE_BUSY/i.test(`${error.code} ${error.message}`)) {
      console.warn(`The database file ${settings.file} is in use by another program. Stop the other server on this folder, then restart this one.`);
      console.warn(`${error.code || 'n/a'}: ${error.message}`);
      return;
    }
    // (a file that cannot be opened at all: a wrong DB_FILE in .env, a folder missing, or no right to write there)
    if (/unable to open database file|SQLITE_CANTOPEN/i.test(`${error.code} ${error.message}`)) {
      console.warn(`The database file ${settings.file} could not be opened. Check that this is the right file (.env DB_FILE), that its folder is there and that the server may write in it, then restart.`);
      console.warn(`${error.code || 'n/a'}: ${error.message}`);
      return;
    }

    console.error('==================================================================');
    console.error('DATABASE SCHEMA SETUP FAILED - the database was NOT modified or dropped.');
    console.error(`  code: ${error.code || 'n/a'}  errno: ${error.errno || 'n/a'}  sqlState: ${error.sqlState || 'n/a'}`);
    console.error(`  message: ${error.message}`);
    if (error.sql) {
      console.error(`  statement: ${String(error.sql).slice(0, 500)}`);
    }
    console.error('The API will respond with 503 until this is resolved. To recover:');
    console.error(`  1. Back up the data first: stop the server and copy ${settings.file} (and its -wal file, if there is one).`);
    console.error('  2. Fix the failing statement in sql/schema.sql, or the table command named above.');
    console.error('  Never delete the database file or its -wal file to make the error go away: the data is in them.');
    console.error('  Then restart the server.');
    console.error('==================================================================');
  }
}

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', database: dbReady ? 'ready' : 'offline' });
});

app.post('/api/login', async (req, res) => {
  const { username, password } = req.body;
  const name = String(username || '').trim(), key = signInKey(req, name);
  const waiting = signInBlocked(key);
  if (waiting) return res.status(429).json(signInWait(waiting));
  if (!pool) return res.status(503).json({ message: 'The database is not available. Check the server.' });

  try {
    const [rows] = await pool.query('SELECT id, username, full_name, email, role, employee_number, department, position, profile_image, is_developer, is_hidden, password FROM users WHERE username = ? OR email = ?', [name, name]);
    for (const row of rows) {
      // the username exactly as it is saved, capitals included; an email address in any capitals (owner, 2026-11-03: "the
      // username is SAMPLE ... if the employee input sample it will not log in"; chose "Exact username only". Any capitals
      // from 2026-10-27, exact from 2026-10-14 before that). The database still keeps one account per username whatever its
      // capitals, so "Ryan" can never be a different account from "ryan"; the password stays exact.
      if (String(row.username) !== name && String(row.email || '').toLowerCase() !== name.toLowerCase()) continue;
      // a new account's one-time password (first-password.js): it signs in only to choose the account's own password,
      // within 7 days
      const first = firstPassword.read(row.password);
      if (first) {
        if (!(await passwords.verify(String(password || ''), first.hash))) continue;
        signInFailures.delete(key);
        if (first.expires < Date.now()) return res.status(401).json({ message: 'This one-time password has expired. Ask the admin for a new one.' });
        const { password: stored, ...account } = row;
        notificationService.issueSession(res, account, { setPassword: true });
        return res.json({ success: true, user: { ...account, mustSetPassword: true } });
      }
      if (!(await passwords.verify(String(password || ''), row.password))) continue;
      const { password: stored, ...user } = row;
      // a password still kept as typed (saved before 2026-10-14) is scrambled now that it is known to be right
      if (!passwords.isHashed(stored)) await pool.query('UPDATE users SET password = ? WHERE id = ?', [await passwords.hash(String(password)), user.id]).catch((error) => console.warn('[login] password not converted:', error.message));
      signInFailures.delete(key);
      notificationService.issueSession(res, user);
      return res.json({ success: true, user });
    }
    // (the third wrong one says so at once: the wait has started)
    const wait = signInFailed(key);
    if (wait) return res.status(429).json(signInWait(wait));
    res.status(401).json({ message: 'Invalid username or password.' });
  } catch (error) {
    failed(res, error);
  }
});

// Sign out (owner asked 2026-10-14): ends the sign-in on the server too, not only on the page. Works signed in or not.
app.post('/api/logout', (req, res) => {
  notificationService.endSession(req, res);
  res.set('Cache-Control', 'no-store').json({ success: true });
});

// A new account's own password, chosen at its first sign-in (owner, 2026-10-20; first-password.js): at least 8
// characters, typed twice, not the username and not the one-time password. Only a sign-in made with the one-time
// password can use this; the account then signs in as usual.
app.post('/api/set-password', async (req, res) => {
  const user = notificationService.identity(req);
  if (!user || !user.setPassword) return res.status(403).json({ message: 'Sign in with your one-time password first.' });
  if (!pool) return res.status(503).json({ message: 'The database is not available. Check the server.' });
  const { password, confirm } = req.body || {};
  const plain = typeof password === 'string' ? password : '';
  if (plain.length < 8) return res.status(400).json({ message: 'Use at least 8 characters.' });
  if (plain.length > 200) return res.status(400).json({ message: 'Use at most 200 characters.' });
  if (plain !== confirm) return res.status(400).json({ message: 'The two passwords are not the same.' });
  try {
    const [[row]] = await pool.query('SELECT id, username, full_name, email, role, employee_number, department, position, profile_image, is_developer, is_hidden, password FROM users WHERE id = ?', [user.id]);
    if (!row) return res.status(404).json({ message: 'This account no longer exists.' });
    const first = firstPassword.read(row.password);
    if (!first) return res.status(409).json({ message: 'This account already has its own password. Sign in again.' });
    if (plain.toLowerCase() === String(row.username).toLowerCase()) return res.status(400).json({ message: 'Choose a password that is not your username.' });
    if (await passwords.verify(plain, first.hash)) return res.status(400).json({ message: 'Choose your own password, not the one-time password.' });
    await pool.query('UPDATE users SET password = ? WHERE id = ?', [await passwords.hash(plain), row.id]);
    const { password: stored, ...account } = row;
    notificationService.issueSession(res, account);
    res.json({ success: true, user: account, message: 'Your password is set.' });
  } catch (error) {
    failed(res, error);
  }
});

// A developer account's own new password (owner, 2026-11-12: "yes they can change there own password" - their own only;
// an admin changes passwords in Employees > Edit information, which a developer can't use - developer.js). The current
// password first, then the same rules as a first password: at least 8 characters, typed twice, not the username.
app.post('/api/own-password', async (req, res) => {
  const user = signedIn(req, res); if (!user) return;
  if (!user.developer) return res.status(403).json({ message: 'Only a developer account changes its password here.' });
  if (!pool) return res.status(503).json({ message: 'The database is not available. Check the server.' });
  const { current, password, confirm } = req.body || {};
  const plain = typeof password === 'string' ? password : '';
  if (typeof current !== 'string' || !current) return res.status(400).json({ message: 'Type your current password.' });
  if (plain.length < 8) return res.status(400).json({ message: 'Use at least 8 characters.' });
  if (plain.length > 200) return res.status(400).json({ message: 'Use at most 200 characters.' });
  if (plain !== confirm) return res.status(400).json({ message: 'The two new passwords are not the same.' });
  try {
    const [[row]] = await pool.query('SELECT id, username, password FROM users WHERE id = ?', [user.id]);
    if (!row) return res.status(404).json({ message: 'This account no longer exists.' });
    if (firstPassword.read(row.password)) return res.status(409).json({ message: 'Set your own password first: sign in again with your one-time password.' });
    if (!(await passwords.verify(current, row.password))) return res.status(400).json({ message: 'Your current password is not right.' });
    if (plain.toLowerCase() === String(row.username).toLowerCase()) return res.status(400).json({ message: 'Choose a password that is not your username.' });
    if (plain === current) return res.status(400).json({ message: 'Choose a new password, not the one you have now.' });
    await pool.query('UPDATE users SET password = ? WHERE id = ?', [await passwords.hash(plain), row.id]);
    res.set('Cache-Control', 'no-store').json({ success: true, message: 'Your password is changed.' });
  } catch (error) {
    failed(res, error);
  }
});

// Who the sign-in belongs to. A browser keeps "who is signed in" per address, so a phone that moves to the secure
// address asks here instead of making the employee sign in a second time.
app.get('/api/whoami', async (req, res) => {
  const user = notificationService.identity(req);
  // (the pages' cookie of who is signed in follows the answer - auth-guard.js; a sign-in from before it existed gets it here)
  if (!user) { notificationService.markWho(res, null); return res.status(401).json({ message: 'Not signed in.' }); }
  if (!pool) return res.status(503).json({ message: 'The database is not available.' });
  try {
    const [rows] = await pool.query('SELECT id, username, full_name, email, role, employee_number, department, position, profile_image, is_developer, is_hidden FROM users WHERE id = ? LIMIT 1', [user.id]);
    if (!rows.length) { notificationService.markWho(res, null); return res.status(401).json({ message: 'Not signed in.' }); }
    notificationService.markWho(res, rows[0].id);
    res.set('Cache-Control', 'no-store').json({ user: rows[0] });
  } catch (error) { failed(res, error, 'The account could not be read.'); } // (the same message; the reason goes to the log)
});

// HR only (anyone could create an account here, an admin one included)
app.post('/api/register', async (req, res) => {
  if (!adminOnly(req, res)) return;
  if (!pool) {
    return res.status(503).json({ message: 'The database is not available. Check the server.' });
  }

  const {
    fullName,
    middleName,
    suffix,
    birthDate,
    gender,
    civilStatus,
    username,
    password,
    email,
    role,
    employeeNumber,
    department,
    position,
    branchAccount,
    employmentType,
    dateHired,
    employmentStatus,
    contactNumber,
    address,
    emergencyContact,
    emergencyNumber,
    emergencyRelationship,
    tin,
    philhealth,
    nbiFileName,
    nbiFileData,
    barangayClearanceFileName,
    barangayClearanceData,
    policeClearanceFileName,
    policeClearanceData,
    resumeFileName,
    resumeFileData,
    file201FileName,
    file201FileData,
    pagibig,
    sss
  } = req.body;
  if (email && !plainEmail(String(email).trim())) return res.status(400).json({ message: EMAIL_REFUSED }); // (before any file is saved)

  // (a new account gets a one-time password, shown once to the admin; the password typed in the form, if an old page
  // still sends one, is not used - owner, 2026-10-20: the employee sets their own at the first sign-in)
  const oneTime = firstPassword.make();
  const nbiFilePath = nbiFileData && nbiFileName ? saveEmployeeFile(nbiFileData, nbiFileName, username, 'nbi') : '';
  const resumeFilePath = resumeFileData && resumeFileName ? saveEmployeeFile(resumeFileData, resumeFileName, username, 'resume') : '';
  const barangayClearancePath = barangayClearanceData && barangayClearanceFileName ? saveEmployeeFile(barangayClearanceData, barangayClearanceFileName, username, 'barangay') : '';
  const policeClearancePath = policeClearanceData && policeClearanceFileName ? saveEmployeeFile(policeClearanceData, policeClearanceFileName, username, 'police') : '';
  const file201Path = file201FileData && file201FileName ? saveEmployeeFile(file201FileData, file201FileName, username, '201') : '';

  try {
    const [result] = await pool.query(
      `INSERT INTO users (
        full_name, middle_name, suffix, birth_date, gender, civil_status,
        username, password, email, role, employee_number, department, position, branch_account,
        employment_type, date_hired, employment_status, contact_number, address,
        emergency_contact, emergency_number, emergency_relationship, tin, philhealth, nbi_clearance,
        nbi_clearance_name, nbi_clearance_data, resume, resume_name, barangay_clearance, barangay_clearance_name,
        police_clearance, police_clearance_name, file_201, file_201_name, pagibig, sss
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        fullName || '',
        middleName || '',
        suffix || '',
        birthDate || null,
        gender || '',
        civilStatus || '',
        username || '',
        await firstPassword.store(oneTime), // (a one-time password - the employee chooses their own at the first sign-in)
        email || '',
        role || 'employee',
        employeeNumber || '',
        department || '',
        position || '',
        branchAccount || '',
        employmentType || '',
        dateHired || null,
        employmentStatus || 'Active',
        contactNumber || '',
        address || '',
        emergencyContact || '',
        emergencyNumber || '',
        emergencyRelationship || '',
        tin || '',
        philhealth || '',
        nbiFileName || '',
        nbiFilePath || '',
        nbiFilePath ? '' : (nbiFileData || ''), // the saved file is the copy; keep data only if saving failed
        resumeFilePath || '',
        resumeFileName || '',
        barangayClearancePath || '',
        barangayClearanceFileName || '',
        policeClearancePath || '',
        policeClearanceFileName || '',
        file201Path || '',
        file201FileName || '',
        pagibig || '',
        sss || ''
      ]
    );
    // (a developer account: an admin account with the developer mark - developer.js; owner, 2026-11-09. Only the admin
    // gets here: a developer is refused new accounts)
    if (role === 'admin' && req.body.isDeveloper === true) await pool.query('UPDATE users SET is_developer = 1 WHERE id = ?', [result.insertId]);

    const employeeEntry = {
      id: result.insertId,
      fullName: fullName || '',
      middleName: middleName || '',
      suffix: suffix || '',
      birthDate: birthDate || '',
      gender: gender || '',
      civilStatus: civilStatus || '',
      username: username || '',
      email: email || '',
      role: role || 'employee',
      employeeNumber: employeeNumber || '',
      department: department || '',
      position: position || '',
      branchAccount: branchAccount || '',
      employmentType: employmentType || '',
      dateHired: dateHired || '',
      employmentStatus: employmentStatus || '',
      contactNumber: contactNumber || '',
      address: address || '',
      emergencyContact: emergencyContact || '',
      emergencyNumber: emergencyNumber || '',
      emergencyRelationship: emergencyRelationship || '',
      tin: tin || '',
      philhealth: philhealth || '',
      nbiFileName: nbiFileName || '',
      nbiFilePath: nbiFilePath || '',
      barangayClearanceFileName: barangayClearanceFileName || '',
      barangayClearancePath: barangayClearancePath || '',
      policeClearanceFileName: policeClearanceFileName || '',
      policeClearancePath: policeClearancePath || '',
      resumeFileName: resumeFileName || '',
      resumeFilePath: resumeFilePath || '',
      file201FileName: file201FileName || '',
      file201Path: file201Path || '',
      pagibig: pagibig || '',
      sss: sss || '',
      createdAt: new Date().toISOString()
    };

    appendEmployeeDataEntry(employeeEntry);

    res.status(201).json({ success: true, message: 'Employee registration saved.', employee: employeeEntry, firstPassword: oneTime, firstPasswordDays: firstPassword.LIFE_MS / 86400000 });
  } catch (error) {
    failed(res, error);
  }
});

// HR only; each page asks for the details it shows (PERSONAL_FIELDS above)
app.get('/api/employees', async (req, res) => {
  if (!adminOnly(req, res)) return;
  if (!pool) {
    return res.status(503).json({ message: 'The database is not available. Check the server.' });
  }

  try {
    const [all] = await pool.query(`SELECT *, ${USER_DAYS} FROM users ORDER BY full_name ASC`);
    const rows = require('./viewer').withoutHidden(all); // a hidden account is left out of the accounts list
    const keep = req.query.view === 'full' ? PERSONAL_FIELDS : req.query.view === 'payslip' ? GOVERNMENT_NUMBERS : [];
    rows.forEach((row) => { stripHeavyUserFields(row); PERSONAL_FIELDS.forEach((field) => { if (!keep.includes(field)) delete row[field]; }); });
    res.json(rows);
  } catch (error) {
    failed(res, error);
  }
});

// HR, or the employee reading their own record
app.get('/api/employees/:id', async (req, res) => {
  const user = signedIn(req, res);
  if (!user) return;
  if (user.role !== 'admin' && String(user.id) !== String(req.params.id)) return res.status(403).json({ message: 'You can only open your own record.' });
  if (!pool) {
    return res.status(503).json({ message: 'The database is not available. Check the server.' });
  }

  try {
    const [rows] = await pool.query(`SELECT *, ${USER_DAYS} FROM users WHERE id = ? LIMIT 1`, [req.params.id]);
    if (rows.length === 0) {
      return res.status(404).json({ message: 'Employee not found.' });
    }
    res.json(stripHeavyUserFields(rows[0]));
  } catch (error) {
    failed(res, error);
  }
});

app.put('/api/profile/:id', async (req, res) => {
  const actor = notificationService.identity(req);
  if (!actor) return res.status(401).json({ message: 'Please sign in again.' });
  if (String(actor.id) !== String(req.params.id)) return res.status(403).json({ message: 'You can only change your own profile picture.' });
  if (Object.keys(req.body).some(key => key !== 'profileImage')) return res.status(403).json({ message: 'Only administrators can edit account information through employee management.' });
  const photo = req.body.profileImage;
  if (!pool) return res.status(503).json({ message: 'Database is unavailable.' });
  try {
    const [[current]] = await pool.query('SELECT username, profile_image FROM users WHERE id = ?', [actor.id]);
    if (!current) return res.status(404).json({ message: 'Employee not found.' });
    // The profile form sends back the picture it loaded: unchanged, nothing to save
    if (typeof photo === 'string' && photo && photo === current.profile_image) return res.json({ success: true, message: 'Profile picture updated.', profileImage: photo });
    if (typeof photo !== 'string' || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(photo) || photo.length > 7000000) return res.status(400).json({ message: 'Choose a JPG, PNG, or WebP image under 5 MB.' });
    const filePath = saveProfileImageFile(photo, actor.id, current.username);
    if (!filePath) return res.status(500).json({ message: 'Unable to save profile picture.' });
    await pool.query('UPDATE users SET profile_image = ? WHERE id = ?', [filePath, actor.id]);
    // (and its copy in the database, so the picture can be put back if the file is ever lost)
    await profilePictures.save(pool, actor.id, path.basename(filePath)).catch((error) => console.warn('[profile pictures] copy not saved:', error.message));
    removeProfileImageFile(current.profile_image);
    res.json({ success: true, message: 'Profile picture updated.', profileImage: filePath });
  } catch (error) { res.status(500).json({ message: 'Unable to save profile picture.' }); }
});

// A new one-time password for an employee (owner, 2026-10-20): when the first one expired or was lost, or the employee
// forgot their own. It replaces the account's password; the admin hands it over and the employee chooses their own at
// the next sign-in. Employees only (the admins' side is decided later).
app.post('/api/employees/:id/first-password', async (req, res) => {
  if (!adminOnly(req, res)) return;
  if (!/^\d+$/.test(req.params.id)) return res.status(400).json({ message: 'Choose an employee.' });
  if (!pool) return res.status(503).json({ message: 'The database is not available. Check the server.' });
  try {
    const oneTime = firstPassword.make();
    const [result] = await pool.query("UPDATE users SET password = ? WHERE id = ? AND role = 'employee'", [await firstPassword.store(oneTime), req.params.id]);
    if (!result.affectedRows) return res.status(404).json({ message: 'No employee account with that number.' });
    starterAccounts.check(pool).catch(() => {});
    res.json({ success: true, firstPassword: oneTime, firstPasswordDays: firstPassword.LIFE_MS / 86400000, message: 'A new one-time password was made.' });
  } catch (error) {
    failed(res, error);
  }
});

app.put('/api/employees/:id', async (req, res) => {
  const actor = notificationService.identity(req);
  if (!actor || actor.role !== 'admin') return res.status(403).json({ message: 'Only administrators can edit employee information.' });
  if (!pool) {
    return res.status(503).json({ message: 'The database is not available. Check the server.' });
  }

  const {
    fullName,
    middleName,
    suffix,
    birthDate,
    gender,
    civilStatus,
    username,
    password,
    email,
    role,
    employeeNumber,
    contactNumber,
    address,
    emergencyContact,
    emergencyNumber,
    emergencyRelationship,
    department,
    position,
    branchAccount,
    employmentType,
    dateHired,
    employmentStatus,
    tin,
    philhealth,
    nbi,
    pagibig,
    sss,
    salaryPerDay,
    transportAllowancePerDay,
    incentiveAmount,
    sickLeaveTotal,
    vacationLeaveTotal,
    silLeaveTotal,
    nbiFileName,
    nbiFileData,
    barangayClearanceFileName,
    barangayClearanceData,
    policeClearanceFileName,
    policeClearanceData,
    resumeFileName,
    resumeFileData,
    file201FileName,
    file201FileData
  } = req.body;
  if (email && !plainEmail(String(email).trim())) return res.status(400).json({ message: EMAIL_REFUSED }); // (before any file is saved)
  // A developer account stays one (an admin-type account), and the last real admin stays an admin: with only developers
  // left, no one could see the data (owner, 2026-11-09)
  if (role !== undefined && role !== 'admin') {
    try {
      const [[current]] = await pool.query('SELECT role, is_developer FROM users WHERE id = ?', [req.params.id]);
      if (current && Number(current.is_developer)) return res.status(400).json({ message: 'A developer account stays a developer account. Remove it and make a new one if needed.' });
      if (current && current.role === 'admin') {
        const [[{ admins }]] = await pool.query("SELECT COUNT(*) AS admins FROM users WHERE role = 'admin' AND is_developer = 0");
        if (Number(admins) <= 1) return res.status(400).json({ message: 'This is the only admin account. Make another admin first.' });
      }
    } catch (error) { return failed(res, error); }
  }

  const updates = [];
  const values = [];

  const pushValue = (field, value) => {
    if (value !== undefined) {
      updates.push(`${field} = ?`);
      values.push(value);
    }
  };

  pushValue('full_name', fullName);
  pushValue('middle_name', middleName);
  pushValue('suffix', suffix);
  // (a date that was not sent is left alone: saving only the daily rate must not clear the birth date or the hire date)
  pushValue('birth_date', birthDate === undefined ? undefined : (birthDate || null));
  pushValue('gender', gender);
  pushValue('civil_status', civilStatus);
  pushValue('username', username);
  // A password the admin types for an employee is a reset (owner, 2026-10-20): it works like a one-time password -
  // once, within 7 days (first-password.js) - and the employee chooses their own at the next sign-in. An admin
  // account's stays as typed (admins sign in many times for testing).
  let resetForEmployee = false;
  if (password) {
    let becomes = role;
    if (becomes === undefined) {
      try { const [[current]] = await pool.query('SELECT role FROM users WHERE id = ?', [req.params.id]); becomes = current && current.role; } catch { becomes = null; }
    }
    resetForEmployee = becomes === 'employee';
    pushValue('password', resetForEmployee ? await firstPassword.store(String(password)) : await passwords.hash(String(password)));
  }
  pushValue('email', email);
  pushValue('role', role);
  pushValue('employee_number', employeeNumber);
  pushValue('contact_number', contactNumber);
  pushValue('address', address);
  pushValue('emergency_contact', emergencyContact);
  pushValue('emergency_number', emergencyNumber);
  pushValue('emergency_relationship', emergencyRelationship);
  pushValue('department', department);
  pushValue('position', position);
  pushValue('branch_account', branchAccount);
  pushValue('employment_type', employmentType);
  pushValue('date_hired', dateHired === undefined ? undefined : (dateHired || null));
  pushValue('employment_status', employmentStatus);
  pushValue('tin', tin);
  pushValue('philhealth', philhealth);
  pushValue('nbi_clearance', nbi);
  pushValue('pagibig', pagibig);
  pushValue('sss', sss);
  pushValue('salary_per_day', salaryPerDay !== undefined ? Number(salaryPerDay || 0) : undefined);
  pushValue('transport_allowance_per_day', transportAllowancePerDay !== undefined ? Number(transportAllowancePerDay || 0) : undefined);
  pushValue('incentive_amount', incentiveAmount !== undefined ? Number(incentiveAmount || 0) : undefined);
  pushValue('sick_leave_total', sickLeaveTotal !== undefined ? Number(sickLeaveTotal || 0) : undefined);
  pushValue('vacation_leave_total', vacationLeaveTotal !== undefined ? Number(vacationLeaveTotal || 0) : undefined);
  pushValue('sil_leave_total', silLeaveTotal !== undefined ? Number(silLeaveTotal || 0) : undefined);

  if (nbiFileData && nbiFileName) {
    const savedPath = saveEmployeeFile(nbiFileData, nbiFileName, username || 'employee', 'nbi');
    pushValue('nbi_clearance', nbiFileName);
    pushValue('nbi_clearance_name', savedPath || '');
  } else if (req.body.removeNbiAttachment === true) {
    pushValue('nbi_clearance', '');
    pushValue('nbi_clearance_name', '');
    pushValue('nbi_clearance_data', '');
  }
  if (barangayClearanceData && barangayClearanceFileName) {
    const savedPath = saveEmployeeFile(barangayClearanceData, barangayClearanceFileName, username || 'employee', 'barangay');
    pushValue('barangay_clearance', savedPath || '');
    pushValue('barangay_clearance_name', barangayClearanceFileName);
  } else if (req.body.removeBarangayAttachment === true) {
    pushValue('barangay_clearance', '');
    pushValue('barangay_clearance_name', '');
  }
  if (policeClearanceData && policeClearanceFileName) {
    const savedPath = saveEmployeeFile(policeClearanceData, policeClearanceFileName, username || 'employee', 'police');
    pushValue('police_clearance', savedPath || '');
    pushValue('police_clearance_name', policeClearanceFileName);
  } else if (req.body.removePoliceAttachment === true) {
    pushValue('police_clearance', '');
    pushValue('police_clearance_name', '');
  }
  if (resumeFileData && resumeFileName) {
    const savedPath = saveEmployeeFile(resumeFileData, resumeFileName, username || 'employee', 'resume');
    pushValue('resume', savedPath || '');
    pushValue('resume_name', resumeFileName);
  } else if (req.body.removeResumeAttachment === true) {
    pushValue('resume', '');
    pushValue('resume_name', '');
  }
  if (file201FileData && file201FileName) {
    const savedPath = saveEmployeeFile(file201FileData, file201FileName, username || 'employee', '201');
    pushValue('file_201', savedPath || '');
    pushValue('file_201_name', file201FileName);
  } else if (req.body.removeFile201Attachment === true) {
    pushValue('file_201', '');
    pushValue('file_201_name', '');
  }

  if (updates.length === 0) {
    return res.status(400).json({ message: 'No employee fields were provided.' });
  }

  values.push(req.params.id);

  try {
    await pool.query(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`, values);
    if (password || username !== undefined) starterAccounts.check(pool).catch(() => {}); // (the admin's bell: starter-accounts.js)
    res.json({ success: true, message: resetForEmployee ? 'Employee account updated. With the new password they sign in once (within 7 days) and then choose their own.' : 'Employee account updated successfully.' });
  } catch (error) {
    failed(res, error);
  }
});

// (signed-in people only, 2026-10-15: it was the one data route that answered anyone)
app.get('/api/announcements', async (req, res) => {
  if (!signedIn(req, res)) return;
  if (!pool) {
    return res.status(503).json({ message: 'The database is not available. Check the server.' });
  }

  try {
    const [rows] = await pool.query("SELECT *, DATE_FORMAT(event_date, '%Y-%m-%d') AS event_date, DATE_FORMAT(event_end_date, '%Y-%m-%d') AS event_end_date FROM announcements ORDER BY created_at DESC");
    res.json(rows);
  } catch (error) {
    failed(res, error);
  }
});

app.post('/api/notification-replies', (req, res) => {
  const sender = notificationService.identity(req);
  if (!sender) return res.status(401).json({ message: 'Please sign in again before sending a message.' });
  const { messageKey, title, content, replyMessage } = req.body;

  if (!replyMessage || !replyMessage.trim()) {
    return res.status(400).json({ message: 'A reply message is required.' });
  }

  const reply = {
    employeeId: sender.id,
    employeeName: sender.name,
    id: notificationReplies.length + 1,
    messageKey: messageKey || 'unknown',
    title: title || 'Notification',
    content: content || '',
    replyMessage: replyMessage.trim(),
    createdAt: new Date().toISOString()
  };

  notificationReplies.push(reply);
  try {
    fs.mkdirSync(path.dirname(notificationRepliesFile), { recursive: true });
    fs.writeFileSync(notificationRepliesFile, JSON.stringify(notificationReplies, null, 2));
  } catch (error) {
    notificationReplies.pop();
    return res.status(500).json({ message: 'Unable to save your message. Please try again.' });
  }
  console.log(`[NOTIFICATION REPLY] ${reply.title} received a reply.`);
  res.status(201).json({ success: true, message: 'Your message has been sent to the admin.' });
});

app.delete('/api/announcements/:id', async (req, res) => {
  const author = notificationService.identity(req);
  if (!author || author.role !== 'admin') return res.status(403).json({message:'Sign in as an administrator to delete announcements.'});
  if (!/^\d+$/.test(req.params.id)) return res.status(400).json({message:'Invalid announcement.'});
  if (!pool) return res.status(503).json({message:'The database is not available. Please try again later.'});
  // A holiday move's announcement: deleting it undoes the move first (holidays.js; owner, 2026-10-30). The Undo posts
  // the short "move cancelled" notice and takes this announcement away itself, so it may be gone below.
  let movedBack = [];
  try {
    const [[row]] = await pool.query('SELECT holiday_dates FROM announcements WHERE id = ?', [req.params.id]);
    if (row && row.holiday_dates) movedBack = await require('./holidays').undoMoveOfAnnouncement(pool, row.holiday_dates, author.name || author.username || '');
  } catch (error) { if (error.code !== 'ER_BAD_FIELD_ERROR') return failed(res, error); } // (no holiday_dates column yet: no holiday announcement)
  const moved = movedBack.length ? { moved_back: movedBack } : {};
  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [rows] = await connection.query('SELECT id FROM announcements WHERE id = ? FOR UPDATE', [req.params.id]);
    if (!rows.length) { await connection.rollback(); return movedBack.length ? res.json({success:true, ...moved}) : res.status(404).json({message:'Announcement no longer exists.'}); }
    await connection.query('DELETE FROM announcement_replies WHERE announcement_id = ?', [req.params.id]);
    // (its picture, poll votes and acknowledgements go with it - they stayed behind in the database until 2026-10-20;
    // the picture's file goes once this is saved)
    const [[attached]] = await connection.query('SELECT file_name FROM announcement_attachments WHERE announcement_id = ?', [req.params.id]);
    await connection.query('DELETE FROM announcement_attachments WHERE announcement_id = ?', [req.params.id]);
    try { await connection.query('DELETE FROM announcement_votes WHERE announcement_id = ?', [req.params.id]); } catch (error) { if (error.code !== 'ER_NO_SUCH_TABLE') throw error; }
    for (const table of ['announcement_acknowledgements', 'announcement_acknowledgement_history', 'announcement_acknowledgement_reminders']) {
      try { await connection.query(`DELETE FROM ${table} WHERE announcement_id = ?`, [req.params.id]); } catch (error) { if (error.code !== 'ER_NO_SUCH_TABLE') throw error; }
    }
    await connection.query('DELETE FROM announcements WHERE id = ?', [req.params.id]);
    await connection.commit();
    if (attached) announcementFiles.remove(attached.file_name);
    res.json({success:true, ...moved});
  } catch (error) {
    if (connection) await connection.rollback();
    res.status(500).json({message:'Unable to delete the announcement. Please try again.'});
  } finally { if (connection) connection.release(); }
});

app.get('/api/announcements/:id/attachment', async (req,res) => {
  if (!notificationService.identity(req)) return res.status(401).json({message:'Please sign in again.'});
  if (!pool) return res.sendStatus(503);
  try {
    // (the file on disk; the stored copy is read only for one not moved there yet)
    const [rows]=await pool.query('SELECT name, mime, file_name, IF(file_name IS NULL, data, NULL) AS data FROM announcement_attachments WHERE announcement_id = ?', [req.params.id]);
    if (!rows.length) return res.sendStatus(404);
    const file=rows[0];
    if (req.query.metadata) return res.json({name:file.name,mime:file.mime});
    if (!file.data && !announcementFiles.exists(file.file_name)) return res.sendStatus(404);
    res.setHeader('Content-Type',file.mime);
    res.setHeader('X-Content-Type-Options','nosniff');
    // (a picture or PDF opens in the browser; any other file is downloaded - announcement-files.js)
    res.setHeader('Content-Disposition',(req.query.download || !announcementFiles.opensInBrowser(file.mime) ? 'attachment' : 'inline')+"; filename*=UTF-8''"+encodeURIComponent(file.name));
    if (file.data) return res.send(file.data);
    res.sendFile(announcementFiles.where(file.file_name), (error) => { if (error && !res.headersSent) res.sendStatus(404); });
  } catch { res.sendStatus(500); }
});

// An announcement's fields as the composer sends them, publishing one or saving changes to one: checked, or { error }
function announcementInput(body) {
  const { title, content } = body || {};
  if (typeof title!=='string' || typeof content!=='string' || !title.trim() || !content.trim() || title.length>200 || content.length>10000) {
    return { error: 'Announcement title and content are required.' };
  }
  const eventDate=body.event_date || null;
  if(eventDate && (!/^\d{4}-\d{2}-\d{2}$/.test(eventDate) || !Number.isFinite(Date.parse(eventDate)) || new Date(eventDate).toISOString().slice(0,10)!==eventDate))return { error: 'Choose a valid announcement date.' };
  // several days (owner, 2026-11-12: "an option where I can put announcement for multiple days", e.g. an ASEAN holiday or the
  // Christmas break): the last day, after the first and at most 31 days in all; the same day as the first = one day
  let eventEnd=body.event_end_date || null;
  if(eventEnd && (!eventDate || !/^\d{4}-\d{2}-\d{2}$/.test(eventEnd) || !Number.isFinite(Date.parse(eventEnd)) || new Date(eventEnd).toISOString().slice(0,10)!==eventEnd))return { error: 'Choose a valid last day.' };
  if(eventEnd && eventEnd<eventDate)return { error: 'The last day can’t be before the first day.' };
  if(eventEnd && (Date.parse(eventEnd)-Date.parse(eventDate))/86400000+1>31)return { error: 'An announcement can run 31 days at most.' };
  if(eventEnd===eventDate)eventEnd=null;
  let pollOptionA=typeof body.poll_option_a==='string'?body.poll_option_a.trim():'';
  let pollOptionB=typeof body.poll_option_b==='string'?body.poll_option_b.trim():'';
  if(pollOptionA.length>60||pollOptionB.length>60)return { error: 'Poll choices must be 60 characters or fewer.' };
  if((pollOptionA && !pollOptionB)||(!pollOptionA && pollOptionB))return { error: 'Enter both poll choices, or leave both blank to skip the poll.' };
  const options = body.poll_options === undefined ? [pollOptionA,pollOptionB].filter(Boolean) : body.poll_options;
  if (!Array.isArray(options) || (options.length && options.length < 2) || options.some(v=>typeof v!=='string'||!v.trim()||v.trim().length>60)) return { error: 'Provide at least two nonempty choices, up to 60 characters each.' };
  const normalized=options.map(v=>v.trim());
  if(new Set(normalized.map(v=>v.toLowerCase())).size!==normalized.length)return { error: 'Poll choices must be distinct.' };
  pollOptionA=normalized[0]||null; pollOptionB=normalized[1]||null;
  // (the kinds of file and the 5 MB: announcement-files.js; the name is kept trimmed, its type follows its ending)
  let attachment=null, bytes;
  if (body.attachment) {
    const file=announcementFiles.check(body.attachment);
    if (file.error) return { error: file.error };
    attachment={name:file.name,mime:file.mime}; bytes=file.bytes;
  }
  return { title, content, eventDate, eventEnd, pollOptionA, pollOptionB, normalized, attachment, bytes };
}
// (the columns announcements got after their first version, each added once)
async function announcementColumns() {
  try{await pool.query('ALTER TABLE announcements ADD COLUMN poll_options LONGTEXT NULL');}catch(e){if(e.code!=='ER_DUP_FIELDNAME')throw e;}
  try{await pool.query('ALTER TABLE announcements ADD COLUMN event_date DATE NULL');}catch(e){if(e.code!=='ER_DUP_FIELDNAME')throw e;}
  try{await pool.query('ALTER TABLE announcements ADD COLUMN event_end_date DATE NULL');}catch(e){if(e.code!=='ER_DUP_FIELDNAME')throw e;}
  try{await pool.query('ALTER TABLE announcements ADD COLUMN poll_option_a VARCHAR(60) NULL, ADD COLUMN poll_option_b VARCHAR(60) NULL');}catch(e){if(e.code!=='ER_DUP_FIELDNAME')throw e;}
  // (when it was last changed, 2026-10-21: the people who acknowledged it before are asked again - acknowledgements.js)
  try{await pool.query('ALTER TABLE announcements ADD COLUMN edited_at TIMESTAMP NULL DEFAULT NULL');}catch(e){if(e.code!=='ER_DUP_FIELDNAME')throw e;}
}

app.post('/api/announcements', async (req, res) => {
  const author=notificationService.identity(req);
  if(!author || author.role!=='admin')return res.status(403).json({message:'Sign in as an administrator to publish.'});
  if (!pool) {
    return res.status(503).json({ message: 'The database is not available. Check the server.' });
  }
  const input=announcementInput(req.body);
  if (input.error) return res.status(400).json({ message: input.error });
  const { title, content, eventDate, eventEnd, pollOptionA, pollOptionB, normalized, attachment, bytes } = input;
  // (owner, 2026-10-26: a post dated in the past could look like a notice someone ignored long ago, so a new one is
  // dated today or later)
  if (eventDate && eventDate < manilaToday()) return res.status(400).json({ message: 'The announcement date can’t be in the past. Choose today or a later day.' });

  try {
    await announcementColumns();
    const connection=await pool.getConnection();
    let savedFile=null;
    try {
      await connection.beginTransaction();
      const [result]=await connection.query('INSERT INTO announcements (title, content, event_date, event_end_date, poll_option_a, poll_option_b, poll_options) VALUES (?, ?, ?, ?, ?, ?, ?)', [title, content, eventDate, eventEnd, pollOptionA, pollOptionB, JSON.stringify(normalized)]);
      if (attachment) {
        savedFile=announcementFiles.save(result.insertId, attachment.mime, bytes);
        await connection.query('INSERT INTO announcement_attachments (announcement_id,name,mime,file_name) VALUES (?,?,?,?)',[result.insertId,attachment.name,attachment.mime,savedFile]);
      }
      await connection.commit();
    } catch(error) { await connection.rollback(); announcementFiles.remove(savedFile); throw error; } finally { connection.release(); }
    res.status(201).json({ success: true, message: 'Announcement published.' });
  } catch (error) {
    failed(res, error);
  }
});

// Saving changes to an announcement (owner, 2026-10-20: "admin can edit announcement"): its words, date, poll and
// picture. The poll's choices cannot change once someone voted (a vote counts by its choice's place). The picture stays,
// is replaced (attachment) or goes (remove_attachment). No new notice: on the bell it stays where it was.
app.put('/api/announcements/:id', async (req, res) => {
  const author=notificationService.identity(req);
  if(!author || author.role!=='admin')return res.status(403).json({message:'Sign in as an administrator to edit announcements.'});
  if (!/^\d+$/.test(req.params.id)) return res.status(400).json({message:'Invalid announcement.'});
  if (!pool) return res.status(503).json({ message: 'The database is not available. Check the server.' });
  const input=announcementInput(req.body);
  if (input.error) return res.status(400).json({ message: input.error });
  const { title, content, eventDate, eventEnd, pollOptionA, pollOptionB, normalized, attachment, bytes } = input;
  try {
    await announcementColumns();
    const connection=await pool.getConnection();
    let savedFile=null, oldFile=null;
    try {
      await connection.beginTransaction();
      const [[current]]=await connection.query("SELECT id, poll_option_a, poll_option_b, poll_options, DATE_FORMAT(event_date, '%Y-%m-%d') AS event_day FROM announcements WHERE id = ? FOR UPDATE", [req.params.id]);
      if (!current) { await connection.rollback(); return res.status(404).json({message:'This announcement no longer exists.'}); }
      // (an old post keeps its own date, but none is moved to another past day)
      if (eventDate && eventDate < manilaToday() && eventDate !== current.event_day) { await connection.rollback(); return res.status(400).json({message:'An announcement can’t be moved to a past day. Keep its date, or choose today or a later day.'}); }
      const before=current.poll_options ? JSON.parse(current.poll_options) : [current.poll_option_a,current.poll_option_b].filter(Boolean);
      if (JSON.stringify(before)!==JSON.stringify(normalized)) {
        let votes=0;
        try { const [counted]=await connection.query('SELECT COUNT(*) AS votes FROM announcement_votes WHERE announcement_id = ?', [req.params.id]); votes=Number(counted[0].votes); } catch(e) { if (e.code!=='ER_NO_SUCH_TABLE') throw e; }
        if (votes) { await connection.rollback(); return res.status(409).json({message:'People have already voted, so the poll choices can’t change.'}); }
      }
      await connection.query('UPDATE announcements SET title = ?, content = ?, event_date = ?, event_end_date = ?, poll_option_a = ?, poll_option_b = ?, poll_options = ?, edited_at = NOW() WHERE id = ?', [title, content, eventDate, eventEnd, pollOptionA, pollOptionB, JSON.stringify(normalized), req.params.id]);
      // (a replaced or removed picture's file goes once this is saved)
      if (attachment || req.body.remove_attachment === true) {
        const [[before]]=await connection.query('SELECT file_name FROM announcement_attachments WHERE announcement_id = ?', [req.params.id]);
        oldFile=before ? before.file_name : null;
      }
      if (attachment) {
        savedFile=announcementFiles.save(req.params.id, attachment.mime, bytes);
        await connection.query('INSERT INTO announcement_attachments (announcement_id,name,mime,file_name,data) VALUES (?,?,?,?,NULL) ON DUPLICATE KEY UPDATE name = VALUES(name), mime = VALUES(mime), file_name = VALUES(file_name), data = NULL', [req.params.id,attachment.name,attachment.mime,savedFile]);
      }
      else if (req.body.remove_attachment === true) await connection.query('DELETE FROM announcement_attachments WHERE announcement_id = ?', [req.params.id]);
      await connection.commit();
      announcementFiles.remove(oldFile);
    } catch(error) { await connection.rollback(); announcementFiles.remove(savedFile); throw error; } finally { connection.release(); }
    res.json({ success: true, message: 'Your changes were saved.' });
  } catch (error) {
    failed(res, error);
  }
});

app.get('/api/announcements/:id/votes', async (req, res) => {
  const user = notificationService.identity(req);
  if (!user) return res.status(401).json({ message: 'Please sign in again.' });
  if (!pool) return res.status(503).json({ message: 'The database is not available. Check the server.' });
  try {
    try{await pool.query('CREATE TABLE IF NOT EXISTS announcement_votes (announcement_id INT NOT NULL, employee_id INT NOT NULL, employee_name VARCHAR(255) NOT NULL, choice ENUM(\'a\',\'b\') NOT NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, PRIMARY KEY (announcement_id, employee_id))');}catch(e){}
    // (each voter's name as it is now, owner 2026-10-20 - the one saved with the vote for someone who left)
    const [rows] = await pool.query('SELECT av.employee_id, COALESCE(u.full_name, av.employee_name) AS employee_name, av.choice, av.created_at, u.profile_image FROM announcement_votes av LEFT JOIN users u ON u.id = av.employee_id WHERE av.announcement_id = ?', [req.params.id]);
    const counts = { a: 0, b: 0 };
    rows.forEach((r) => { counts[r.choice]=(counts[r.choice]||0)+1; });
    const mine = rows.find((r) => String(r.employee_id) === String(user.id));
    res.json({ counts, total: rows.length, myChoice: mine ? mine.choice : null, voters: user.role === 'admin' ? rows : undefined });
  } catch (error) {
    failed(res, error);
  }
});

// The votes table, made sure of once per server start (2026-10-26): its CREATE and ALTER ran on every vote, and a poll
// many employees answer within minutes would queue them all on the table. A start that fails is tried again.
let votesTableReady = null;
const ensureVotesTable = () => votesTableReady || (votesTableReady = (async () => {
  await pool.query(
    'CREATE TABLE IF NOT EXISTS announcement_votes (announcement_id INT NOT NULL, employee_id INT NOT NULL, employee_name VARCHAR(255) NOT NULL, choice ENUM(\'a\',\'b\') NOT NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, PRIMARY KEY (announcement_id, employee_id))'
  );
  await pool.query('ALTER TABLE announcement_votes MODIFY choice VARCHAR(40) NOT NULL');
})().catch((error) => { votesTableReady = null; throw error; }));

app.post('/api/announcements/:id/vote', async (req, res) => {
  const user = notificationService.identity(req);
  if (!user) return res.status(401).json({ message: 'Please sign in again to vote.' });
  if (!pool) return res.status(503).json({ message: 'The database is not available. Check the server.' });
  const { choice } = req.body;
  if (typeof choice !== 'string' || !/^(a|b|option_[0-9]+)$/.test(choice)) return res.status(400).json({ message: 'Choose one of the poll options.' });
  try {
    const [[announcement]] = await pool.query('SELECT * FROM announcements WHERE id = ?', [req.params.id]);
    if (!announcement) return res.status(404).json({ message: 'Announcement not found.' });
    if (!announcement.poll_option_a || !announcement.poll_option_b) return res.status(400).json({ message: 'This announcement does not have a poll.' });
    await ensureVotesTable();
    const options=announcement.poll_options ? JSON.parse(announcement.poll_options) : [announcement.poll_option_a,announcement.poll_option_b];
    if(!options.some((_,i)=>choice===(i===0?'a':i===1?'b':'option_'+i)))return res.status(400).json({message:'Invalid poll choice.'});
    await pool.query(
      'INSERT INTO announcement_votes (announcement_id, employee_id, employee_name, choice) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE choice = VALUES(choice), employee_name = VALUES(employee_name)',
      [req.params.id, user.id, user.name, choice]
    );
    res.status(201).json({ success: true, message: 'Your vote has been recorded.' });
  } catch (error) {
    failed(res, error);
  }
});

app.post('/api/attendance', async (req,res) => {
  const user=notificationService.identity(req);
  if(!user)return res.status(401).json({message:'Please sign in again to record attendance.'});
  if(!pool)return res.status(503).json({message:'The database is not available. Attendance was not saved.'});
  const {type,notes,imageData}=req.body;
  if(!['Time In','Time Out'].includes(type))return res.status(400).json({message:'Choose Time In or Time Out.'});
  // (the same kind again from the same person within 3 minutes is the first one again - a double tap, or "Try again"
  // after a save that did arrive; owner, 2026-10-20: five Time Ins in one minute. It is answered as saved and not saved
  // twice; one still on its way counts too)
  const once=user.id+'|'+type;
  if(attendanceSaving.has(once))return res.json({success:true,alreadySaved:true,message:`Your ${type} is already being saved.`});
  attendanceSaving.add(once);
  const timestamp=new Date();
  try {
    // Time In closes 5 minutes after the day's first one (owner, 2026-10-30: a Time In taken by mistake later in the day
    // landed as a second one and showed the person late). Until then the page may retake its photo (retake: true): the
    // time stays the first one's, so a retake never makes anyone late. After it, Time In is refused for the rest of the
    // day, also after a Time Out; the page stays on Time Out.
    if(type==='Time In'){
      const day=statusDay();
      const [[first]]=await pool.query("SELECT id,timestamp FROM attendance WHERE employee_id=? AND attendance_type='Time In' AND timestamp>=? AND timestamp<? ORDER BY timestamp LIMIT 1",[user.id,day.start,day.end]);
      if(first){
        const at=new Date(first.timestamp), clock=at.toLocaleTimeString('en-US',{timeZone:'Asia/Manila',hour:'numeric',minute:'2-digit'});
        if(timestamp-at>TIME_IN_RETAKE_MS)return res.status(409).json({message:`Time In is closed for today: you timed in at ${clock}. Use Time Out.`,timeInClosed:true,timeInAt:at});
        if(req.body.retake!==true)return res.json({success:true,alreadySaved:true,message:`Time In was already saved at ${clock}.`});
        const [users]=await pool.query('SELECT id,full_name FROM users WHERE id=?',[user.id]);
        if(!users.length)return res.status(404).json({message:'This account has no database employee record.'});
        const imagePath=await saveAttendanceImageFile(imageData||'',user.id,users[0].full_name,type,timestamp);
        await pool.query('UPDATE attendance SET image_data=?,image_path=? WHERE id=?',[imagePath?null:(imageData||null),imagePath,first.id]);
        return res.json({success:true,retaken:true,timeInAt:at,message:`Time In photo retaken. Your Time In stays at ${clock}.`});
      }
    }
    const [[recent]]=await pool.query('SELECT timestamp FROM attendance WHERE employee_id=? AND attendance_type=? AND timestamp>=? ORDER BY timestamp DESC LIMIT 1',[user.id,type,new Date(timestamp.getTime()-ATTENDANCE_REPEAT_MS)]);
    if(recent)return res.json({success:true,alreadySaved:true,message:`${type} was already saved at ${new Date(recent.timestamp).toLocaleTimeString('en-US',{timeZone:'Asia/Manila',hour:'numeric',minute:'2-digit'})}.`});
    const [users]=await pool.query('SELECT id,full_name FROM users WHERE id=?',[user.id]);
    if(!users.length)return res.status(404).json({message:'This account has no database employee record.'});
    const imagePath=await saveAttendanceImageFile(imageData||'',user.id,users[0].full_name,type,timestamp);
    // The photo lives in attendance-images/; keep a copy in MySQL only if the file could not be written
    await pool.query('INSERT INTO attendance (employee_id,attendance_type,notes,image_data,image_path,timestamp) VALUES (?,?,?,?,?,?)',[user.id,type,notes||'',imagePath?null:(imageData||null),imagePath,timestamp]);
    res.status(201).json({success:true,message:type+' saved.'});
  }catch(error){res.status(500).json({message:'Attendance was not saved. Check the database connection and try again.'});}
  finally{attendanceSaving.delete(once);}
});
const ATTENDANCE_REPEAT_MS=3*60000, TIME_IN_RETAKE_MS=5*60000, attendanceSaving=new Set();
const ATTENDANCE_STATUS_OVERRIDES = ['Present','Late','Half Day','Undertime','Absent'];
// The day an admin status applies to: `date` (YYYY-MM-DD, Manila) for a past day, or today when it is left out.
// A future day is refused. Returns the day's Manila start/end and the timestamp to store: now for today, noon for a past
// day (inside the day whatever the clock), so the payslip, the employee's page and this list all read it on that date.
const manilaToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
function statusDay(value) {
  const today = manilaToday();
  const date = value === undefined || value === null || value === '' ? today : value;
  if (typeof date !== 'string' || !/^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(date)) return { error: 'Choose a valid date (YYYY-MM-DD).' };
  const start = new Date(`${date}T00:00:00+08:00`);
  if (Number.isNaN(start.getTime()) || new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(start) !== date) return { error: 'Choose a valid date (YYYY-MM-DD).' };
  if (date > today) return { error: 'A future day can’t have a status yet.' };
  return { date, start, end: new Date(start.getTime() + 86400000), stamp: date === today ? new Date() : new Date(`${date}T12:00:00+08:00`) };
}
const clearStatusOn = (employeeId, day) => pool.query(
  "DELETE FROM attendance WHERE employee_id = ? AND timestamp >= ? AND timestamp < ? AND attendance_type IN ('Present','Late','Half Day','Undertime','Absent')",
  [employeeId, day.start, day.end]
);
app.post('/api/attendance-status', async (req, res) => {
  const admin = notificationService.identity(req);
  if (!admin || admin.role !== 'admin') return res.status(403).json({ message: 'Sign in as an admin to change attendance status.' });
  if (!pool) return res.status(503).json({ message: 'The database is not available.' });
  const { employeeId, status, date } = req.body;
  if (!employeeId || !ATTENDANCE_STATUS_OVERRIDES.includes(status)) {
    return res.status(400).json({ message: 'Choose an employee and a valid status.' });
  }
  const day = statusDay(date);
  if (day.error) return res.status(400).json({ message: day.error });
  try {
    await clearStatusOn(employeeId, day);
    // (a developer's status says whose: "Status set by Dev Ryan" - developer.js, owner 2026-12-02; an admin's stays "Status
    // set by admin", as notifications.js reads it)
    await pool.query(
      'INSERT INTO attendance (employee_id, attendance_type, notes, timestamp) VALUES (?, ?, ?, ?)',
      [employeeId, status, admin.developer ? 'Status set by ' + actorName(admin) : 'Status set by admin', day.stamp]
    );
    // (a day on a payslip that was already made: that payslip is marked, and the answer says so - payslip-stale.js)
    const note = await payslipStale.mark(pool, { employeeId: Number(employeeId), from: day.date, what: 'status set to ' + status, by: actorName(admin) });
    res.status(201).json({ success: true, message: 'Status set to ' + status + '.' + (note ? ' ' + note : ''), payslip_note: note, date: day.date });
  } catch (error) {
    failed(res, error);
  }
});
app.delete('/api/attendance-status/:employeeId', async (req, res) => {
  const admin = notificationService.identity(req);
  if (!admin || admin.role !== 'admin') return res.status(403).json({ message: 'Sign in as an admin to change attendance status.' });
  if (!pool) return res.status(503).json({ message: 'The database is not available.' });
  const day = statusDay(req.query.date);
  if (day.error) return res.status(400).json({ message: day.error });
  try {
    await clearStatusOn(req.params.employeeId, day);
    const note = await payslipStale.mark(pool, { employeeId: Number(req.params.employeeId), from: day.date, what: 'status cleared', by: actorName(admin) });
    res.json({ success: true, message: 'Status override cleared.' + (note ? ' ' + note : ''), payslip_note: note });
  } catch (error) {
    failed(res, error);
  }
});
app.get('/api/attendance-history/:employeeId', async(req,res)=>{
  const user=notificationService.identity(req);
  if(!user)return res.status(401).json({message:'Please sign in again.'});
  if(user.role!=='admin'&&String(user.id)!==String(req.params.employeeId))return res.status(403).json({message:'You can only view your own attendance.'});
  if(!pool)return res.status(503).json({message:'The database is not available.'});
  try{const [rows]=await pool.query('SELECT a.*,u.full_name,u.department,u.position FROM attendance a LEFT JOIN users u ON u.id=a.employee_id WHERE a.employee_id=? ORDER BY a.timestamp DESC',[req.params.employeeId]);res.json(withoutPhotos(req,rows));}catch(error){res.status(500).json({message:'Unable to load attendance.'});}
});
// One attendance photo, decoded from the MySQL copy — for records that have no saved image file.
app.get('/api/attendance-photo/:id', async(req,res)=>{
  const user=notificationService.identity(req);
  if(!user)return res.status(401).json({message:'Please sign in again.'});
  if(!pool)return res.status(503).json({message:'The database is not available.'});
  try{
    const [rows]=await pool.query('SELECT employee_id,image_data FROM attendance WHERE id=?',[req.params.id]);
    const row=rows[0];
    if(!row||!row.image_data)return res.sendStatus(404);
    if(user.role!=='admin'&&String(user.id)!==String(row.employee_id))return res.status(403).json({message:'You can only view your own attendance.'});
    const match=String(row.image_data).match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.*)$/s);
    res.setHeader('Content-Type',match?match[1]:'image/png');
    res.setHeader('Cache-Control','private, max-age=86400');
    res.send(Buffer.from(match?match[2]:String(row.image_data),'base64'));
  }catch(error){res.status(500).json({message:'Unable to load the attendance photo.'});}
});

app.get('/api/attendance-history', async(req,res)=>{
  const user=notificationService.identity(req);
  if(!user)return res.status(401).json({message:'Please sign in again.'});
  if(!pool)return res.status(503).json({message:'The database is not available.'});
  // (?from=YYYY-MM-DD and/or ?to=YYYY-MM-DD, Manila days: only those days - 2026-10-21, the pages read every record ever
  // made, 3 MB after three months; without them, everything as before)
  const day=(value)=>typeof value==='string'&&/^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(value)?value:null;
  const from=day(req.query.from),to=day(req.query.to);
  const where=[],values=[];
  if(user.role!=='admin'){where.push('a.employee_id=?');values.push(user.id);}
  if(from){where.push('a.timestamp>=?');values.push(new Date(from+'T00:00:00+08:00'));}
  if(to){where.push('a.timestamp<?');values.push(new Date(new Date(to+'T00:00:00+08:00').getTime()+86400000));}
  try{const [rows]=await pool.query('SELECT a.*,u.full_name,u.department,u.position FROM attendance a LEFT JOIN users u ON u.id=a.employee_id '+(where.length?'WHERE '+where.join(' AND ')+' ':'')+'ORDER BY a.timestamp DESC',values);res.json(withoutPhotos(req,rows));}catch(error){res.status(500).json({message:'Unable to load attendance.'});}
});

// Adds the decision columns once (admin note + when it was decided)
// (and since 2026-10-21 the report's category, who was involved and when it happened - owner's report fields)
// Once per server start (2026-10-26): it ran its five ALTER TABLEs on every read of the reports, and each one waits for
// the table to be free - 1000 employee dashboards opening together waited 9 s for their incident card. A start that
// fails is tried again on the next request.
let incidentColumnsAdded = null;
function ensureIncidentDecisionColumns() {
  if (!incidentColumnsAdded) {
    incidentColumnsAdded = (async () => {
      for (const sql of ['ALTER TABLE incident_reports ADD COLUMN admin_note TEXT NULL', 'ALTER TABLE incident_reports ADD COLUMN decided_at DATETIME NULL',
        'ALTER TABLE incident_reports ADD COLUMN category VARCHAR(80) NULL', 'ALTER TABLE incident_reports ADD COLUMN parties VARCHAR(500) NULL',
        'ALTER TABLE incident_reports ADD COLUMN occurred_at DATETIME NULL']) {
        try { await pool.query(sql); } catch (error) { if (error.code !== 'ER_DUP_FIELDNAME') throw error; }
      }
    })().catch((error) => { incidentColumnsAdded = null; throw error; });
  }
  return incidentColumnsAdded;
}

app.get('/api/incident-reports', async (req, res) => {
  const user = notificationService.identity(req);
  if (!user) return res.status(401).json({ message: 'Please sign in again to view incident reports.' });
  if (!pool) {
    return res.status(503).json({ message: 'The database is not available. Check the server.' });
  }

  try {
    await ensureIncidentDecisionColumns();
    // Employees only ever receive their own reports; administrators see everyone's (with each employee's picture link for
    // the admin's phone cards - owner, 2026-10-29)
    const admin = user.role === 'admin';
    const [rows] = await pool.query(`
      SELECT ir.id, ir.employee_id, ir.title, ir.category, ir.parties, ir.occurred_at, ir.description, ir.evidence_name, ir.status, ir.created_at, ir.admin_note, ir.decided_at, u.full_name, u.profile_image
      FROM incident_reports ir
      LEFT JOIN users u ON u.id = ir.employee_id
      ${admin ? '' : 'WHERE ir.employee_id = ?'}
      ORDER BY ir.created_at DESC
      LIMIT 100
    `, admin ? [] : [user.id]);
    res.json(rows);
  } catch (error) {
    failed(res, error);
  }
});

// Admin decision on an incident report: Resolved or Dismissed (or back to Submitted), with an optional note
app.patch('/api/incident-reports/:id/status', async (req, res) => {
  const reviewer = notificationService.identity(req);
  if (!reviewer || reviewer.role !== 'admin') return res.status(403).json({ message: 'Sign in as an admin to update incident reports.' });
  if (!pool) return res.status(503).json({ message: 'The database is not available. Check the server.' });
  const { status, admin_note = '' } = req.body || {};
  if (!['Resolved', 'Dismissed', 'Submitted'].includes(status) || typeof admin_note !== 'string' || admin_note.length > 2000) {
    return res.status(400).json({ message: 'Choose Resolved or Dismissed and keep the note under 2,000 characters.' });
  }
  if (status === 'Dismissed' && !admin_note.trim()) return res.status(400).json({ message: 'Add a short note so the employee knows why the report was dismissed.' });
  try {
    await ensureIncidentDecisionColumns();
    const reopened = status === 'Submitted';
    const [result] = await pool.query(
      `UPDATE incident_reports SET status = ?, admin_note = ?, decided_at = ${reopened ? 'NULL' : 'NOW()'} WHERE id = ?`,
      [status, reopened ? null : admin_note.trim(), req.params.id]
    );
    if (!result.affectedRows) return res.status(404).json({ message: 'This report no longer exists. Refresh the list.' });
    res.json({ success: true, message: reopened ? 'Report reopened.' : `Report marked ${status.toLowerCase()}.` });
  } catch (error) {
    failed(res, error);
  }
});

app.post('/api/leave', async (req, res) => {
  const user=notificationService.identity(req);
  if(!user)return res.status(401).json({message:'Please sign in again to file leave.'});
  if (!pool) {
    return res.status(503).json({ message: 'The database is not available. Check the server.' });
  }

  const { leaveType, startDate, reason, leaveTime } = req.body;
  const employeeId=user.id;
  // A Half Day is a single date plus a time; it never spans an end date.
  const isHalfDay = String(leaveType || '').toLowerCase() === 'half day';
  const endDate = isHalfDay ? startDate : req.body.endDate;
  if(!leaveType || !startDate || !endDate || !Number.isFinite(Date.parse(startDate)) || !Number.isFinite(Date.parse(endDate)) || new Date(endDate)<new Date(startDate))return res.status(400).json({message:'Enter valid leave dates and type.'});
  if(isHalfDay && !/^([01]\d|2[0-3]):[0-5]\d$/.test(String(leaveTime || '')))return res.status(400).json({message:'Choose the time for your half day.'});

  try {
    const [made] = await pool.query(
      'INSERT INTO leave_requests (employee_id, leave_type, start_date, end_date, leave_time, reason, status) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [employeeId, leaveType, startDate, endDate, isHalfDay ? leaveTime : null, reason, 'Pending']
    );
    // (its number goes back, so the files chosen with it can be attached: request-attachments.js)
    res.status(201).json({ success: true, id: made.insertId, message: 'Leave request submitted.' });
  } catch (error) {
    failed(res, error);
  }
});

app.get('/api/leave-requests', async (req, res) => {
  const user=notificationService.identity(req);
  if(!user)return res.status(401).json({message:'Please sign in again.'});
  if (!pool) {
    return res.status(503).json({ message: 'The database is not available. Check the server.' });
  }

  try {
    const [rows] = await pool.query(`
      SELECT lr.*, u.full_name,
        DATE_FORMAT(lr.start_date, '%Y-%m-%d') AS start_date,
        DATE_FORMAT(lr.end_date, '%Y-%m-%d') AS end_date,
        TIME_FORMAT(lr.leave_time, '%H:%i') AS leave_time
      FROM leave_requests lr
      LEFT JOIN users u ON u.id = lr.employee_id
      ${user.role === 'admin' ? '' : 'WHERE lr.employee_id = ?'}
      ORDER BY lr.created_at DESC
    `, user.role === 'admin' ? [] : [user.id]);
    // Employees only ever receive their own requests; administrators see everyone's
    res.json(rows);
  } catch (error) {
    failed(res, error);
  }
});

app.patch('/api/leave/:id', async (req, res) => {
  const reviewer = notificationService.identity(req);
  if (!reviewer || reviewer.role !== 'admin') return res.status(403).json({message:'Sign in as an admin to review leave.'});
  if (!pool) {
    return res.status(503).json({ message: 'The database is not available. Check the server.' });
  }

  const { id } = req.params;
  const { status, admin_message = '' } = req.body;
  if (!['Approved','Rejected'].includes(status) || typeof admin_message !== 'string' || admin_message.length > 2000) return res.status(400).json({message:'Choose a valid decision and keep the reply under 2,000 characters.'});
  try {
    try { await pool.query('ALTER TABLE leave_requests ADD COLUMN admin_message TEXT NULL'); }
    catch (error) { if (error.code !== 'ER_DUP_FIELDNAME') throw error; }
    const [result] = await pool.query("UPDATE leave_requests SET status = ?, admin_message = ?, decided_at = NOW(), reviewed_at = COALESCE(reviewed_at, NOW()) WHERE id = ? AND LOWER(status) = 'pending'", [status, admin_message.trim(), id]);
    if (!result.affectedRows) return res.status(409).json({message:'This request was already reviewed or no longer exists. Refresh the employee records.'});
    // an approval excuses days that a made payslip may have deducted as absences: that payslip is marked (payslip-stale.js)
    let note = '';
    if (status === 'Approved') {
      const [[leave]] = await pool.query("SELECT employee_id, leave_type, DATE_FORMAT(start_date, '%Y-%m-%d') AS start_date, DATE_FORMAT(end_date, '%Y-%m-%d') AS end_date FROM leave_requests WHERE id = ?", [id]);
      if (leave) note = await payslipStale.mark(pool, { employeeId: Number(leave.employee_id), from: leave.start_date, to: leave.end_date || leave.start_date, what: `leave approved (${leave.leave_type || 'Leave'})`, by: reviewer.name });
    }
    res.json({ success: true, message: `Leave request ${status}.` + (note ? ' ' + note : ''), payslip_note: note });
  } catch (error) {
    failed(res, error);
  }
});

// The admin takes back an approved leave (owner, 2026-11-09: a test leave was approved and nothing could undo it). Only an
// approved leave, only by an admin, always with a reason for the employee. It becomes "Cancelled": its days stop counting
// against the leave credits, payroll and overtime (they read approved leaves only); the approval's note and date stay.
// A payslip already made for those days is marked, as an approval marks it: the days may now count as absences.
app.post('/api/leave/:id/cancel', async (req, res) => {
  const reviewer = notificationService.identity(req);
  if (!reviewer || reviewer.role !== 'admin') return res.status(403).json({ message: 'Sign in as an admin to cancel leave.' });
  if (!pool) return res.status(503).json({ message: 'The database is not available. Check the server.' });
  const { reason } = req.body || {};
  if (typeof reason !== 'string' || !reason.trim() || reason.length > 2000) return res.status(400).json({ message: 'Add a short reason (under 2,000 characters) so the employee knows why the leave was cancelled.' });
  try {
    const [result] = await pool.query("UPDATE leave_requests SET status = 'Cancelled', cancel_note = ?, cancelled_at = NOW() WHERE id = ? AND LOWER(TRIM(status)) = 'approved'", [reason.trim(), req.params.id]);
    if (!result.affectedRows) return res.status(409).json({ message: 'Only an approved leave can be cancelled, and this one no longer is. Refresh the list.' });
    const [[leave]] = await pool.query("SELECT employee_id, leave_type, DATE_FORMAT(start_date, '%Y-%m-%d') AS start_date, DATE_FORMAT(end_date, '%Y-%m-%d') AS end_date FROM leave_requests WHERE id = ?", [req.params.id]);
    const note = leave ? await payslipStale.mark(pool, { employeeId: Number(leave.employee_id), from: leave.start_date, to: leave.end_date || leave.start_date, what: `leave cancelled (${leave.leave_type || 'Leave'})`, by: reviewer.name }) : '';
    res.json({ success: true, message: 'Leave cancelled.' + (note ? ' ' + note : ''), payslip_note: note });
  } catch (error) {
    failed(res, error);
  }
});

// An admin opened a pending request: record when it went under review (first time only)
app.post('/api/leave/:id/reviewed', async (req, res) => {
  const reviewer = notificationService.identity(req);
  if (!reviewer || reviewer.role !== 'admin') return res.status(403).json({ message: 'Sign in as an admin to review leave.' });
  if (!pool) return res.status(503).json({ message: 'The database is not available. Check the server.' });
  try {
    await pool.query("UPDATE leave_requests SET reviewed_at = NOW() WHERE id = ? AND reviewed_at IS NULL AND LOWER(status) = 'pending'", [req.params.id]);
    const [[row]] = await pool.query('SELECT reviewed_at FROM leave_requests WHERE id = ?', [req.params.id]);
    if (!row) return res.status(404).json({ message: 'Leave request not found.' });
    res.json({ success: true, reviewed_at: row.reviewed_at });
  } catch (error) {
    failed(res, error);
  }
});

// (the older payroll routes: no page uses them today; HR only)
app.get('/api/payroll', async (req, res) => {
  if (!adminOnly(req, res)) return;
  if (!pool) {
    return res.status(503).json({ message: 'The database is not available. Check the server.' });
  }

  try {
    const [rows] = await pool.query(`
      SELECT id, full_name, employee_number, role, salary_per_day, transport_allowance_per_day, incentive_amount
      FROM users
      WHERE role != 'admin'
      ORDER BY full_name ASC
    `);

    const payroll = await Promise.all(rows.map(async (employee) => {
      const [attendanceRows] = await pool.query(
        'SELECT DATE(timestamp) AS work_day FROM attendance WHERE employee_id = ? GROUP BY DATE(timestamp)',
        [employee.id]
      );
      const daysWorked = attendanceRows.length;
      const daysAbsent = Math.max(0, 22 - daysWorked);
      const gross = Number(employee.salary_per_day || 0) * daysWorked + Number(employee.transport_allowance_per_day || 0) * daysWorked + Number(employee.incentive_amount || 0);

      return {
        ...employee,
        daysWorked,
        daysAbsent,
        gross: Number(gross.toFixed(2))
      };
    }));

    res.json(payroll);
  } catch (error) {
    failed(res, error);
  }
});

app.put('/api/payroll/:employeeId', async (req, res) => {
  if (!adminOnly(req, res)) return;
  if (!pool) {
    return res.status(503).json({ message: 'The database is not available. Check the server.' });
  }

  const { employeeId } = req.params;
  const { salaryPerDay, transportAllowancePerDay, incentiveAmount } = req.body;

  try {
    await pool.query(
      'UPDATE users SET salary_per_day = ?, transport_allowance_per_day = ?, incentive_amount = ? WHERE id = ?',
      [Number(salaryPerDay || 0), Number(transportAllowancePerDay || 0), Number(incentiveAmount || 0), employeeId]
    );
    res.json({ success: true, message: 'Payroll values updated.' });
  } catch (error) {
    failed(res, error);
  }
});

// The incident categories an employee chooses from (owner's list, 2026-10-21); the form shows the same list. "Other"
// (owner, 2026-11-03: "put option like other/specify") comes with what it was in the employee's words.
const INCIDENT_CATEGORIES = ['Accident — vehicular or on person', 'Damage to property', 'Loss of property', 'Theft', 'Acts of aggression / violence', 'Harassment', 'Misconduct', 'Other'];

app.post('/api/incident', async (req, res) => {
  const user = notificationService.identity(req);
  if (!user) return res.status(401).json({ message: 'Please sign in again to submit a report.' });
  if (!pool) {
    return res.status(503).json({ message: 'The database is not available. Check the server.' });
  }

  // (a file chosen with the report is attached afterwards, by its number: request-attachments.js. Until 2026-10-16 the
  // form sent the file inside the report and it was dropped here.)
  // The report's fields (owner's list, 2026-10-21): the category (from the list; it is also the report's title, so every
  // list and notice names it), when it happened, what happened, and who was involved (optional). When it happened: left
  // as the form filled it in, it comes empty and this server stamps its own clock (a phone's clock may be off); chosen by
  // the employee, it may not be later than now (15 minutes' leeway for clocks) or over a year back. A page still sending
  // the old title form is taken as before.
  const body = req.body || {};
  const text = (value) => (typeof value === 'string' ? value.trim() : '');
  const description = text(body.description);
  const category = text(body.category);
  let title = text(body.title), parties = null, occurred = null;
  if (category || !title) {
    if (!INCIDENT_CATEGORIES.includes(category)) return res.status(400).json({ message: 'Choose the incident category.' });
    const other = text(body.other);
    if (category === 'Other' && (other.length < 3 || other.length > 80)) return res.status(400).json({ message: 'Specify what kind of incident it was (3 to 80 characters).' });
    const when = text(body.occurredAt);
    if (when) {
      const at = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(when) ? new Date(when) : null; // (the office's clock time)
      if (!at || Number.isNaN(at.getTime()) || at.getTime() > Date.now() + 15 * 60000 || at.getTime() < Date.now() - 366 * 86400000) {
        return res.status(400).json({ message: 'Give the date and time it happened (not later than now).' });
      }
    }
    if (!description) return res.status(400).json({ message: 'Describe what happened.' });
    parties = text(body.parties);
    if (parties.length > 500) return res.status(400).json({ message: 'Keep the parties involved under 500 characters.' });
    // ("Other" is named with the employee's words, "Other — Broken aircon"; its category stays "Other")
    title = category === 'Other' ? 'Other — ' + other : category; parties = parties || null; occurred = when ? when.replace('T', ' ') + ':00' : 'now';
  }
  if (!title || title.length > 255 || description.length > 10000) {
    return res.status(400).json({ message: 'Give the report a short title (up to 255 characters) and keep the details under 10,000 characters.' });
  }

  try {
    await ensureIncidentDecisionColumns();
    const [made] = await pool.query(
      `INSERT INTO incident_reports (employee_id, title, category, parties, occurred_at, description, status) VALUES (?, ?, ?, ?, ${occurred === 'now' ? 'NOW()' : '?'}, ?, ?)`,
      [user.id, title, category || null, parties, ...(occurred === 'now' ? [] : [occurred]), description, 'Submitted']
    );
    res.status(201).json({ success: true, id: made.insertId, message: 'Incident report submitted.' });
  } catch (error) {
    failed(res, error);
  }
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});
// Files sent with a save travel inside it, and a save carries at most 10 MB (express.json above) - about 7 MB of files.
// More than that is said in words (2026-11-19, with the 201 file); it was the server's own error page, which the forms
// could not read.
app.use((error, req, res, next) => {
  if (error && error.type === 'entity.too.large') return res.status(413).json({ message: 'The files are too big to send together. Keep all attached files under 7 MB in total.' });
  next(error);
});

// (POST /api/dev/seed-attendance, a test helper that let anyone add attendance records, was removed 2026-10-14)

initDatabase().then(() => {
  // A busy door (e.g. Apache still on port 80) is said once and skipped; the site stops only when no door opens at all.
  let shut = 0;
  for (const port of PORTS) {
    app.listen(port, '0.0.0.0', () => {
      console.log(`HR platform starter running at http://localhost:${port}`);
      console.log(`Network access: http://YOUR-PC-IP:${port}`);
    }).on('error', (error) => {
      console.error(`Port ${port} could not be opened (${error.code || error.message}).`);
      if (++shut === PORTS.length) { console.error('No port could be opened: the site is not running.'); process.exit(1); }
    });
  }
  secureDoor.openSecureDoor(app);
});

