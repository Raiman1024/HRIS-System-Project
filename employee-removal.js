// Removing an employee (owner's choice, 2026-10-09: "Remove, keep a backup").
// Everything the system holds about one employee is taken out: the account, attendance and its photos, leave,
// overtime, payslips and their signatures, pay setup, incident reports, announcement replies and votes, documents.
// Before anything is deleted, a copy of all of it is written to
//     removed-employees/<date> <name> (ID n)/        records.json + files/ + READ ME.txt
// a folder the system never reads or serves. Nothing is deleted unless that copy was written in full.
// The copy can put the employee back:   node scripts/restore-removed-employee.js "<that folder>"
//
// What counts as "theirs" in the database: every row whose employee_id (or user_id) is their id, in whatever table —
// found by asking the database, so a table added later is covered without touching this file.
// Only employee accounts can be removed, never an administrator and never the account doing the removing.
const fs = require('fs');
const path = require('path');
const { identity, blockSessions, unblockSessions } = require('./notifications');

const ROOT = __dirname;
const BACKUP_ROOT = path.join(ROOT, 'removed-employees');
// Where the two public file folders live on disk - and the office's own folders, never served: the copies of request
// attachments (leave-attachments/, request-attachments.js) and the pictures of payslips (payroll-photos/,
// payroll-photos.js) and the PDFs of signed payslips (signed-payslips/, signed-payslips.js). Each of those is recorded like a
// served path ('/leave-attachments/...'), so it leaves with its employee.
const SERVED = { 'attendance-images': path.join(ROOT, 'attendance-images'), 'employee-files': path.join(ROOT, 'data', 'employee-files'), 'leave-attachments': path.join(ROOT, 'leave-attachments'), 'payroll-photos': path.join(ROOT, 'payroll-photos'), 'signed-payslips': path.join(ROOT, 'signed-payslips') };
const LOG_TABLE = `CREATE TABLE IF NOT EXISTS removed_accounts (
  account_id INT NOT NULL PRIMARY KEY,
  removed_at DATETIME NOT NULL,
  removed_by INT NULL,
  removed_by_name VARCHAR(255) NULL,
  backup_folder VARCHAR(255) NULL
)`;
// What the confirmation window counts by name; any other table of theirs is counted as "other records"
const COUNTED = { attendance: 'attendance', leave_requests: 'leave', overtime_records: 'overtime', employee_payslips: 'payslips', payslip_signatures: 'signatures', pay_setup: 'pay_setup', incident_reports: 'incidents', announcement_replies: 'replies', announcement_votes: 'votes' };
// Part of the account or of payroll itself (picture copy, password requests, pay dates): removed, not listed on their own.
// (The two password-request tables belonged to the forgot-password pages, removed 2026-12-04; older databases still
// have them, with their old rows.)
const UNLISTED = new Set(['profile_image_backups', 'password_reset_requests', 'recovery_requests', 'payroll_auto_log', 'payroll_dates', 'payslip_photos']);

let ready = null;
const ensureTable = (pool) => (ready || (ready = pool.query(LOG_TABLE).catch((error) => { ready = null; throw error; })));

const sameName = (a, b) => String(a || '').trim().replace(/\s+/g, ' ').toLowerCase() === String(b || '').trim().replace(/\s+/g, ' ').toLowerCase();
const displayName = (account) => String(account.full_name || account.username || 'Employee').trim() || 'Employee';
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const listDir = (dir) => { try { return fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; } };

// '/attendance-images/time-in/2026-10-09/x.jpg' -> its file on disk and its place inside a backup folder
function storedFile(publicPath) {
  if (typeof publicPath !== 'string' || publicPath.length > 600) return null;
  const match = /^\/(attendance-images|employee-files|leave-attachments|payroll-photos|signed-payslips)\/([^?#]+)/.exec(publicPath);
  if (!match) return null;
  const disk = path.resolve(SERVED[match[1]], match[2]);
  if (!disk.startsWith(SERVED[match[1]] + path.sep)) return null;
  const relative = path.relative(SERVED[match[1]], disk).split(path.sep).join('/');
  return { public: `/${match[1]}/${relative}`, disk, inBackup: `files/${match[1]}/${relative}` };
}
const storedFilesIn = (rows, into = new Map()) => {
  rows.forEach((row) => Object.values(row).forEach((value) => { const file = storedFile(value); if (file && !into.has(file.disk)) into.set(file.disk, file); }));
  return into;
};

// The tables that hold rows of an employee, with the column that says whose row it is
async function ownedTables(pool) {
  const [columns] = await pool.query(
    `SELECT c.TABLE_NAME AS name, c.COLUMN_NAME AS col FROM information_schema.COLUMNS c
     JOIN information_schema.TABLES t ON t.TABLE_SCHEMA = c.TABLE_SCHEMA AND t.TABLE_NAME = c.TABLE_NAME
     WHERE c.TABLE_SCHEMA = DATABASE() AND t.TABLE_TYPE = 'BASE TABLE' AND c.COLUMN_NAME IN ('employee_id', 'user_id')
       AND c.TABLE_NAME NOT IN ('users', 'removed_accounts') ORDER BY c.TABLE_NAME, c.COLUMN_NAME`
  );
  const tables = new Map();
  columns.forEach(({ name, col }) => tables.set(name, [...(tables.get(name) || []), col]));
  return [...tables].map(([name, cols]) => ({ name, cols, where: cols.map(() => '?? = ?').join(' OR '), values: (id) => cols.flatMap((col) => [col, id]) }));
}

function countsOf(account, perTable, photos, files, unlinked) {
  const counts = { attendance: 0, photos, leave: 0, overtime: 0, payslips: 0, signatures: 0, pay_setup: 0, incidents: 0, replies: 0, votes: 0, other: 0, documents: 0, files, unlinked };
  // (payslips and signatures that were set aside in a table of their own are still that employee's payslips)
  const kind = (table) => COUNTED[table] || (table.startsWith('employee_payslips_') ? 'payslips' : table.startsWith('payslip_signatures_') ? 'signatures' : null);
  Object.entries(perTable).forEach(([table, count]) => {
    if (kind(table)) counts[kind(table)] += count;
    else if (!UNLISTED.has(table)) counts.other += count;
  });
  counts.documents = Object.values(account).filter((value) => { const file = storedFile(value); return file && !file.public.startsWith('/employee-files/profile/'); }).length;
  return counts;
}
const whoIs = (account) => ({ id: account.id, full_name: displayName(account), username: account.username || '', role: account.role || 'employee', employee_number: account.employee_number || '', position: account.position || '' });
// Why this account cannot be removed by this admin, or '' when it can
function refusal(admin, account) {
  if (String(admin.id) === String(account.id)) return 'This is the account you are signed in with. It can’t remove itself.';
  // (a developer account - an admin account with the developer mark, developer.js - can be removed: the admin made it)
  if (account.role === 'admin' && !Number(account.is_developer)) return 'This is an administrator account. Only employee and developer accounts can be removed.';
  return '';
}

// Files of theirs that no record points to any more (a document that was replaced, the photo of a deleted time record),
// found by the way the system names its files. A kind of file is left alone when another account would be given the
// same names, and a file that a record of someone else points to is never one of them.
async function strayFiles(pool, account, known, clean) {
  let found = [];
  const add = (folder, relative) => { const file = storedFile(`/${folder}/${relative}`); if (file && !known.has(file.disk)) found.push(file); };
  const [others] = await pool.query('SELECT * FROM users WHERE id <> ?', [account.id]);
  // profile pictures: <username>-<id>-<time>.<type>
  const picture = new RegExp(`-${account.id}-\\d{10,}\\.[a-z0-9]+$`, 'i');
  listDir(path.join(SERVED['employee-files'], 'profile')).forEach((entry) => { if (entry.isFile() && picture.test(entry.name)) add('employee-files', `profile/${entry.name}`); });
  // documents: <username>-<time>-<file name>
  const userLabel = clean(account.username || 'employee');
  if (!others.some((other) => clean(other.username || 'employee') === userLabel)) {
    const document = new RegExp(`^${escapeRegExp(userLabel)}-\\d{13}-`);
    listDir(SERVED['employee-files']).filter((folder) => folder.isDirectory() && folder.name !== 'profile').forEach((folder) => {
      listDir(path.join(SERVED['employee-files'], folder.name)).forEach((entry) => { if (entry.isFile() && document.test(entry.name)) add('employee-files', `${folder.name}/${entry.name}`); });
    });
  }
  // attendance photos: <time-in|time-out>/<day>/<full name>-<day>-<time>.<type>
  const nameLabel = clean(account.full_name || `employee-${account.id}`);
  if (!others.some((other) => clean(other.full_name || `employee-${other.id}`) === nameLabel)) {
    const photo = new RegExp(`^${escapeRegExp(nameLabel)}-\\d{8}-\\d{6}\\.[a-z0-9]+$`);
    listDir(SERVED['attendance-images']).filter((kind) => kind.isDirectory()).forEach((kind) => {
      listDir(path.join(SERVED['attendance-images'], kind.name)).filter((day) => day.isDirectory()).forEach((day) => {
        listDir(path.join(SERVED['attendance-images'], kind.name, day.name)).forEach((entry) => { if (entry.isFile() && photo.test(entry.name)) add('attendance-images', `${kind.name}/${day.name}/${entry.name}`); });
      });
    });
  }
  if (!found.length) return found;
  const taken = new Set(storedFilesIn(others).keys());
  const [photos] = await pool.query('SELECT DISTINCT image_path FROM attendance WHERE employee_id <> ? AND image_path IN (?)', [account.id, found.map((file) => file.public)]);
  storedFilesIn(photos).forEach((file) => taken.add(file.disk));
  return found.filter((file) => !taken.has(file.disk));
}

// Everything the system holds about one account, read only. `full` also loads the rows themselves (for the backup).
async function gather(pool, id, clean, full) {
  const read = (sql, values) => pool.query({ sql, values, dateStrings: true }).then(([rows]) => rows);
  const [account] = await read('SELECT * FROM users WHERE id = ? LIMIT 1', [id]);
  if (!account) return null;
  const tables = await ownedTables(pool);
  const perTable = {}, rowsOf = {};
  for (const table of tables) {
    if (full) { rowsOf[table.name] = await read(`SELECT * FROM ?? WHERE ${table.where}`, [table.name, ...table.values(id)]); perTable[table.name] = rowsOf[table.name].length; }
    else perTable[table.name] = Number((await read(`SELECT COUNT(*) AS n FROM ?? WHERE ${table.where}`, [table.name, ...table.values(id)]))[0].n);
  }
  const [{ n: photos }] = await read("SELECT COUNT(*) AS n FROM attendance WHERE employee_id = ? AND ((image_path IS NOT NULL AND image_path <> '') OR (image_data IS NOT NULL AND image_data <> ''))", [id]);
  const files = storedFilesIn([account]);
  if (full) Object.values(rowsOf).forEach((rows) => storedFilesIn(rows, files));
  else storedFilesIn(await read("SELECT image_path FROM attendance WHERE employee_id = ? AND image_path IS NOT NULL AND image_path <> ''", [id]), files);
  const strays = await strayFiles(pool, account, files, clean);
  strays.forEach((file) => files.set(file.disk, { ...file, stray: true }));
  return { account, tables, perTable, rowsOf, files: [...files.values()], counts: countsOf(account, perTable, Number(photos), files.size, strays.length) };
}

// A file another account's record also points to is copied into the backup but stays where it is
async function markShared(pool, id, files) {
  if (!files.length) return;
  const taken = new Set();
  const [others] = await pool.query('SELECT * FROM users WHERE id <> ?', [id]);
  storedFilesIn(others).forEach((file) => taken.add(file.disk));
  const [photos] = await pool.query('SELECT DISTINCT image_path FROM attendance WHERE employee_id <> ? AND image_path IN (?)', [id, files.map((file) => file.public)]);
  storedFilesIn(photos).forEach((file) => taken.add(file.disk));
  files.forEach((file) => { if (taken.has(file.disk)) file.shared = true; });
}

const forJson = (rows) => rows.map((row) => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, Buffer.isBuffer(value) ? { base64: value.toString('base64') } : value])));
const manilaStamp = (date) => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(date).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour === '24' ? '00' : parts.hour}${parts.minute}`;
};
const manilaLong = (date) => new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', dateStyle: 'long', timeStyle: 'short' }).format(date);
// A folder name Windows accepts, still readable as the employee's name
const folderLabel = (name) => name.normalize('NFKC').replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '').slice(0, 60) || 'Employee';
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

function readMe(found, when, admin, folderName, saved) {
  const { account, counts } = found;
  const inside = [
    'the profile and sign-in account',
    counts.attendance && plural(counts.attendance, 'attendance record', 'attendance records'),
    counts.leave && plural(counts.leave, 'leave request', 'leave requests'),
    counts.overtime && plural(counts.overtime, 'overtime record', 'overtime records'),
    counts.payslips && plural(counts.payslips, 'payslip', 'payslips'),
    counts.signatures && plural(counts.signatures, 'payslip signature', 'payslip signatures'),
    counts.pay_setup && 'the pay setup',
    counts.incidents && plural(counts.incidents, 'incident report', 'incident reports'),
    counts.replies && plural(counts.replies, 'announcement reply', 'announcement replies'),
    counts.votes && plural(counts.votes, 'poll vote', 'poll votes'),
    counts.other && plural(counts.other, 'other record', 'other records')
  ].filter(Boolean);
  return [
    'REMOVED EMPLOYEE - BACKUP COPY',
    '',
    `Employee   : ${displayName(account)} (ID ${account.id}${account.employee_number ? `, employee no. ${account.employee_number}` : ''})`,
    `Removed on : ${manilaLong(when)}`,
    `Removed by : ${admin.name || 'Administrator'}`,
    '',
    'This folder is the copy that was saved just before this employee was removed from the HR system.',
    'The HR system does not read this folder. Keep it for as long as the records are needed, and delete the',
    'folder when they are not. It holds personal information, so keep it where only the admin can open it.',
    '',
    'What is inside',
    `  records.json   everything that was in the database: ${inside.join(', ')}.`,
    '                 The password is not kept.',
    `  files          ${plural(saved, 'file', 'files')}: attendance photos, the profile picture and the documents.`,
    '',
    'To put this employee back',
    '  On the server computer, open a command window in the HR system folder and run:',
    `      node scripts/restore-removed-employee.js "${folderName}"`,
    '  The employee comes back with every record above and a new temporary password, shown when it finishes.',
    ''
  ].join('\r\n');
}

async function writeBackup(folder, folderName, found, extras, when, admin) {
  await fs.promises.mkdir(folder, { recursive: true });
  let saved = 0;
  for (const file of found.files) {
    const target = path.join(folder, file.inBackup);
    try {
      await fs.promises.mkdir(path.dirname(target), { recursive: true });
      await fs.promises.copyFile(file.disk, target);
      const [from, to] = await Promise.all([fs.promises.stat(file.disk), fs.promises.stat(target)]);
      if (from.size !== to.size) throw new Error(`The copy of ${file.public} is not complete.`);
      file.saved = true; saved += 1;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      file.missing = true; // a record pointed to a file that is no longer on disk: nothing to copy, nothing to delete
    }
  }
  const { password, ...account } = found.account;
  const record = {
    about: 'Backup of an employee removed from the HR system. See READ ME.txt.',
    removed_at: when.toISOString(),
    removed_by: { id: admin.id, name: admin.name || '' },
    employee: whoIs(found.account),
    counts: found.counts,
    account: forJson([account])[0],
    tables: Object.fromEntries(found.tables.map((table) => [table.name, { columns: table.cols, rows: forJson(found.rowsOf[table.name] || []) }])),
    files: found.files.map((file) => ({ path: file.public, copy: file.inBackup, saved: !!file.saved, ...(file.missing ? { missing: true } : {}), ...(file.shared ? { shared: true } : {}), ...(file.stray ? { unlinked: true } : {}) })),
    other_stores: extras
  };
  await fs.promises.writeFile(path.join(folder, 'records.json'), JSON.stringify(record, null, 2));
  await fs.promises.writeFile(path.join(folder, 'READ ME.txt'), readMe(found, when, admin, folderName, saved));
  return saved;
}

// The JSON files beside the database that also name the employee. `take` only reads; `drop` rewrites them without theirs.
function otherStores(account, { replies, repliesFile }) {
  const id = String(account.id);
  const employeesFile = path.join(ROOT, 'data', 'employee-db', 'employees.json');
  const fallbackFile = path.join(ROOT, 'data', 'attendance-fallback.json');
  const readList = (file) => { try { const list = JSON.parse(fs.readFileSync(file, 'utf8')); return Array.isArray(list) ? list : null; } catch { return null; } };
  const theirs = {
    employees: (entry) => entry && (String(entry.id) === id || (!!account.username && entry.username === account.username && sameName(entry.fullName, account.full_name))),
    fallback: (entry) => entry && (String(entry.employee_id) === id || String(entry.employeeId) === id),
    replies: (entry) => entry && String(entry.employeeId) === id
  };
  const employees = readList(employeesFile), fallback = readList(fallbackFile);
  return {
    take: () => ({
      employee_list: (employees || []).filter(theirs.employees),
      attendance_fallback: (fallback || []).filter(theirs.fallback),
      notification_replies: (Array.isArray(replies) ? replies : []).filter(theirs.replies)
    }),
    drop: () => {
      const failed = [];
      const rewrite = (file, list, mine, label) => {
        if (!list || !list.some(mine)) return;
        try { fs.writeFileSync(file, JSON.stringify(list.filter((entry) => !mine(entry)), null, 2)); } catch (error) { failed.push(label); }
      };
      rewrite(employeesFile, employees, theirs.employees, 'the employee list file');
      rewrite(fallbackFile, fallback, theirs.fallback, 'the offline attendance file');
      if (Array.isArray(replies) && replies.some(theirs.replies)) {
        const kept = replies.filter((entry) => !theirs.replies(entry));
        replies.length = 0; replies.push(...kept);
        try { if (repliesFile) fs.writeFileSync(repliesFile, JSON.stringify(replies, null, 2)); } catch (error) { failed.push('the notification replies file'); }
      }
      return failed;
    }
  };
}

function registerEmployeeRemoval(app, getPool, options = {}) {
  const clean = options.sanitizeFileName || ((value) => String(value || 'employee').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'employee');
  const busy = new Set();
  const adminOf = (req, res) => {
    const admin = identity(req);
    if (!admin || admin.role !== 'admin') { res.status(403).json({ message: 'Sign in as an administrator to remove an employee.' }); return null; }
    return admin;
  };
  const idOf = (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) { res.status(400).json({ message: 'Choose an employee.' }); return null; }
    return id;
  };

  // What removing this employee would take out (nothing is changed)
  app.get('/api/employees/:id/removal', async (req, res) => {
    const admin = adminOf(req, res); if (!admin) return;
    const id = idOf(req, res); if (!id) return;
    const pool = getPool(); if (!pool) return res.status(503).json({ message: 'The database is not available. Check the server.' });
    try {
      const found = await gather(pool, id, clean, false);
      if (!found) return res.status(404).json({ message: 'This employee is no longer in the system.' });
      const reason = refusal(admin, found.account);
      res.set('Cache-Control', 'no-store').json({ employee: whoIs(found.account), can_remove: !reason, reason, counts: found.counts, backup_folder: path.basename(BACKUP_ROOT) });
    } catch (error) {
      console.error('[remove employee] could not be read:', error.message);
      res.status(500).json({ message: 'This employee’s records could not be read. Nothing was changed.' });
    }
  });

  app.delete('/api/employees/:id', async (req, res) => {
    const admin = adminOf(req, res); if (!admin) return;
    const id = idOf(req, res); if (!id) return;
    const pool = getPool(); if (!pool) return res.status(503).json({ message: 'The database is not available. Check the server.' });
    if (busy.has(id)) return res.status(409).json({ message: 'This employee is already being removed.' });
    busy.add(id);
    let blocked = false, folder = null, removed = false;
    try {
      await ensureTable(pool);
      const [[exists]] = await pool.query('SELECT id, full_name, username, role, is_developer FROM users WHERE id = ? LIMIT 1', [id]);
      if (!exists) return res.status(404).json({ message: 'This employee is no longer in the system.' });
      const reason = refusal(admin, exists);
      if (reason) return res.status(400).json({ message: reason });
      if (!sameName((req.body || {}).confirmName, displayName(exists))) return res.status(400).json({ message: 'Type the employee’s name exactly as shown to confirm.' });

      // From here on their sign-in no longer counts, so nothing new of theirs can arrive while the copy is made
      const when = new Date();
      blockSessions(id, when.getTime()); blocked = true;
      const found = await gather(pool, id, clean, true);
      if (!found) return res.status(404).json({ message: 'This employee is no longer in the system.' });
      await markShared(pool, id, found.files);
      const stores = otherStores(found.account, options);

      // 1. the backup copy, in full
      let folderName = `${manilaStamp(when)} ${folderLabel(displayName(found.account))} (ID ${id})`;
      for (let n = 2; fs.existsSync(path.join(BACKUP_ROOT, folderName)); n += 1) folderName = folderName.replace(/( #\d+)?$/, ` #${n}`);
      folder = path.join(BACKUP_ROOT, folderName);
      const saved = await writeBackup(folder, folderName, found, stores.take(), when, admin);

      // 2. the database, all or nothing
      const connection = await pool.getConnection();
      try {
        await connection.beginTransaction();
        for (const table of found.tables) await connection.query(`DELETE FROM ?? WHERE ${table.where}`, [table.name, ...table.values(id)]);
        await connection.query('DELETE FROM users WHERE id = ?', [id]);
        await connection.query('REPLACE INTO removed_accounts (account_id, removed_at, removed_by, removed_by_name, backup_folder) VALUES (?, NOW(), ?, ?, ?)', [id, Number(admin.id) || null, String(admin.name || '').slice(0, 255), folderName]);
        await connection.commit();
        removed = true;
      } catch (error) {
        await connection.rollback().catch(() => {});
        throw error;
      } finally {
        connection.release();
      }

      // 3. their files and the lists beside the database (a copy of each is already in the backup)
      const left = [];
      for (const file of found.files) {
        if (!file.saved || file.shared) continue;
        try { await fs.promises.unlink(file.disk); } catch (error) { if (error.code !== 'ENOENT') left.push(file.public); }
      }
      // (the folders their attachment copies were in are empty now: they go too, so no name is left behind)
      try { require('./request-attachments').prune(); } catch (error) { /* nothing to clear */ }
      try { require('./payroll-photos').prune(); } catch (error) { /* nothing to clear */ }
      const failedStores = stores.drop();
      if (left.length || failedStores.length) console.warn('[remove employee] left behind:', JSON.stringify({ files: left, stores: failedStores }));
      console.log(`[remove employee] ${displayName(found.account)} (ID ${id}) removed by ${admin.name || 'admin'}; backup: ${folder}`);
      res.json({
        success: true,
        name: displayName(found.account),
        counts: found.counts,
        backup: `${path.basename(BACKUP_ROOT)}\\${folderName}`,
        files_saved: saved,
        files_left: left.length,
        message: `${displayName(found.account)} was removed. A backup copy was saved on the server computer.`
      });
    } catch (error) {
      console.error('[remove employee] failed:', error && error.stack ? error.stack : error);
      // Nothing was deleted: the unfinished copy goes
      if (!removed && folder) await fs.promises.rm(folder, { recursive: true, force: true }).catch(() => {});
      if (!res.headersSent) res.status(500).json({ message: removed ? 'The employee was removed, but some of their files could not be cleared. The backup copy is complete.' : 'The employee could not be removed. Nothing was changed.' });
    } finally {
      busy.delete(id);
      if (!removed && blocked) unblockSessions(id); // still in the system: their sign-in counts again
    }
  });

  return {
    // After a restart: accounts removed within the last day or so still have a sign-in cookie that has not run out
    restoreBlocks: async (pool) => {
      await ensureTable(pool);
      const [rows] = await pool.query('SELECT account_id, UNIX_TIMESTAMP(removed_at) AS at FROM removed_accounts WHERE removed_at > NOW() - INTERVAL 2 DAY');
      rows.forEach((row) => blockSessions(row.account_id, Number(row.at) * 1000 + 999));
      return rows.length;
    }
  };
}

module.exports = { registerEmployeeRemoval, BACKUP_ROOT };
