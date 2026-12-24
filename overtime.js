// Overtime (owner's rules, 2026-10-08; since 2026-10-20 only what the employee files - owner: "the employee need to
// filled their overtime not automatic overtime every time their overtime they need to filed it"). One row per employee
// and day, made when the employee files it in their Overtime module (date, hours, reason). A late Time Out alone is not
// overtime: what attendance shows for that day (a Time In, and a last Time Out at least half an hour after the shift
// end, in full half hours - work-schedule.js) is only put beside a filing, for HR to compare. HR decides in the admin
// Overtime module: approve or decline. A filing is approved for the hours the employee filed (since 2026-10-30: "the
// admin cannot change the hours to pay on it because it is filed by the employee"); only overtime nobody filed has its
// hours set by HR. Only approved hours are paid; they fill the Overtime box of that cutoff's payslip.
// status: 'pending' (filed, waiting for HR) | 'approved' | 'declined'. (A row without a filing is HR's decision on
// overtime attendance found before 2026-10-20 - kept as it was.)
const { identity } = require('./notifications');
const WorkSchedule = require('./public/work-schedule.js');
const { detectPeriod } = require('./payslip-attendance');
const payslipStale = require('./payslip-stale'); // (a day on a payslip that was already made is marked)

const YMD = /^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const FILE_BACK_DAYS = 31; // an employee may file for today or up to this many days back
const TABLE = `CREATE TABLE IF NOT EXISTS overtime_records (
  employee_id INT NOT NULL,
  work_date DATE NOT NULL,
  status VARCHAR(20) NOT NULL,
  hours DECIMAL(4,1) NOT NULL DEFAULT 0,
  found_minutes INT NULL,
  decided_by INT NULL,
  decided_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (employee_id, work_date)
)`;
// what the employee asked for, and HR's note to them
const FILING = 'ALTER TABLE overtime_records ADD COLUMN IF NOT EXISTS requested_hours DECIMAL(4,1) NULL, ADD COLUMN IF NOT EXISTS reason VARCHAR(500) NULL, ADD COLUMN IF NOT EXISTS filed_at DATETIME NULL, ADD COLUMN IF NOT EXISTS admin_note VARCHAR(500) NULL';
// (each made once: making one on every call was most of the overtime list's time - thousands of punches a read, 2026-10-21)
const MANILA_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' });
const MANILA_CLOCK = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Manila', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const manilaDay = (value) => MANILA_DAY.format(new Date(value));
const manilaClock = (value) => MANILA_CLOCK.format(new Date(value)).split(':').map(Number);
const realDay = (text) => typeof text === 'string' && YMD.test(text) && manilaDay(new Date(text + 'T12:00:00+08:00')) === text;
const daysAgo = (n) => manilaDay(Date.now() - n * 86400000);
// Filing closes on the last 3 days of each cutoff - the 13th to 15th and the month's last 3 days - while the admin
// prepares payroll (owner, 2026-11-03: "1-12 they can request for overtime but 13-15 is disabled next will be 16"); it
// opens again on the 16th and the 1st. '' when open, else the note. Only the server's date counts: the employee's page
// gets the note with its list (X-Filing-Closed), so a phone with a wrong clock changes nothing. The admin can still add overtime.
function filingClosed(today) {
  const [y, m, d] = today.split('-').map(Number), last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const from = d >= 13 && d <= 15 ? 13 : d >= last - 2 ? last - 2 : 0;
  if (!from) return '';
  const to = from === 13 ? 15 : last, day = (n) => new Date(Date.UTC(y, m - 1, n)).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
  return `Overtime filing is closed from ${day(from)} to ${to} while the admin prepares payroll. It opens again on ${day(to + 1)}.`;
}
// This month's two closed stretches (the same rule), for the "Before you file" notice on the employee's form (owner,
// 2026-11-11: "put a notice in there like they cannot apply when cutoff"): "2026-11-13/2026-11-15,2026-11-28/2026-11-30"
// (X-Filing-Windows - plain dates, so the page writes them its own way and the header stays plain text)
function closedWindows(today) {
  const [y, m] = today.split('-').map(Number), last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const at = (n) => `${y}-${String(m).padStart(2, '0')}-${String(n).padStart(2, '0')}`;
  return [[13, 15], [last - 2, last]].map(([from, to]) => at(from) + '/' + at(to)).join(',');
}
const shortDay = (ymd) => new Date(ymd + 'T12:00:00+08:00').toLocaleDateString('en-US', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric' });
const halfHours = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0.5 && value <= 16 && Number.isInteger(value * 2);
const SELECT = "SELECT employee_id, DATE_FORMAT(work_date,'%Y-%m-%d') AS date, status, hours, requested_hours, reason, admin_note, found_minutes, filed_at, decided_at FROM overtime_records";
const shape = (row) => ({ ...row, hours: Number(row.hours) || 0, requested_hours: row.requested_hours == null ? null : Number(row.requested_hours) });

let ready = null;
const ensureTable = (pool) => (ready || (ready = pool.query(TABLE).then(() => pool.query(FILING)).catch((error) => { ready = null; throw error; })));

// The overtime rows between two days (inclusive), for one employee or everyone
async function decisions(pool, { employeeId = null, from, to }) {
  await ensureTable(pool);
  const [rows] = await pool.query(`${SELECT} WHERE work_date >= ? AND work_date <= ?${employeeId ? ' AND employee_id = ?' : ''} ORDER BY work_date DESC, employee_id`, employeeId ? [from, to, employeeId] : [from, to]);
  return rows.map(shape);
}

// The day whose payslip an overtime is on: the day worked, or the day it was filed when that was later (owner 2026-11-03:
// filed after a cutoff = the next payroll; payslip-attendance.js overtimePayDay counts it the same way). A decision marks
// that payslip, not the one of the day worked.
async function payDay(pool, employeeId, date) {
  const [[row]] = await pool.query('SELECT filed_at FROM overtime_records WHERE employee_id = ? AND work_date = ?', [employeeId, date]);
  const filed = row && row.filed_at ? manilaDay(row.filed_at) : '';
  return filed > date ? filed : date;
}
const ofDay = (date, day) => (day === date ? '' : ` of ${shortDay(date)} (filed late)`);

// The minutes after the shift end that attendance shows for that employee and day (0 when there is no Time In, no Time
// Out, or the day's rule has no shift end) — kept with the decision, so it is known what HR was looking at.
async function foundMinutes(pool, employeeId, date) {
  const start = new Date(date + 'T00:00:00+08:00');
  const [rows] = await pool.query("SELECT attendance_type, timestamp FROM attendance WHERE employee_id = ? AND timestamp >= ? AND timestamp < ? AND attendance_type IN ('Time In','Time Out')", [employeeId, start, new Date(start.getTime() + 86400000)]);
  const outs = rows.filter((row) => row.attendance_type === 'Time Out');
  if (!outs.length || !rows.some((row) => row.attendance_type === 'Time In')) return 0;
  const last = outs.reduce((a, b) => (new Date(a.timestamp) > new Date(b.timestamp) ? a : b));
  const [hour, minute] = manilaClock(last.timestamp);
  return WorkSchedule.overtimeMinutes(date, hour, minute);
}

// Everything the Overtime modules list between two days: each employee's rows (filed, approved, declined), with what
// attendance shows for each day beside it (payroll's own day-by-day check, detectPeriod). Overtime attendance found
// that nobody filed is not listed (since 2026-10-20: only filed overtime is overtime).
async function queue(pool, { employeeId = null, from, to }) {
  await ensureTable(pool);
  const who = employeeId ? ' AND id = ?' : '';
  const [users] = await pool.query(`SELECT id, full_name, username, position, department, profile_image, salary_per_day, DATE_FORMAT(date_hired,'%Y-%m-%d') AS date_hired, created_at FROM users WHERE role <> 'admin'${who} ORDER BY full_name`, employeeId ? [employeeId] : []);
  if (!users.length) return [];
  const start = new Date(new Date(from + 'T00:00:00+08:00').getTime() - 86400000), end = new Date(new Date(to + 'T00:00:00+08:00').getTime() + 2 * 86400000);
  // (only the people with overtime rows are worked out - since 2026-10-20 only a filed day is listed, and working out
  // two months of attendance for everyone took a second on each read, 2026-10-21; their attendance is read alone too)
  const rows = await decisions(pool, { employeeId, from, to });
  const listed = [...new Set(rows.map((row) => Number(row.employee_id)))];
  if (!listed.length) return [];
  const [[punches], [leaves]] = await Promise.all([
    pool.query('SELECT id, employee_id, attendance_type, timestamp FROM attendance WHERE timestamp >= ? AND timestamp < ? AND employee_id IN (?) ORDER BY timestamp, id', [start, end, listed]),
    pool.query("SELECT employee_id, leave_type, DATE_FORMAT(start_date,'%Y-%m-%d') AS start_date, DATE_FORMAT(end_date,'%Y-%m-%d') AS end_date, status FROM leave_requests WHERE LOWER(TRIM(status))='approved' AND start_date <= ? AND end_date >= ? AND employee_id IN (?)", [to, from, listed])
  ]);
  // the workdays between the two days, as a pay period would list them
  const workdays = [];
  for (let day = new Date(from + 'T00:00:00Z'); day.toISOString().slice(0, 10) <= to; day = new Date(day.getTime() + 86400000)) if (WorkSchedule.isWorkday(day.toISOString().slice(0, 10))) workdays.push(new Date(day));
  const period = { attendanceDates: workdays, start: new Date(from + 'T00:00:00Z'), periodStart: new Date(from + 'T00:00:00Z'), end: new Date(to + 'T00:00:00Z'), release: new Date(to + 'T00:00:00Z') };
  const byEmployee = (list) => { const map = new Map(); list.forEach((row) => { const key = Number(row.employee_id); if (!map.has(key)) map.set(key, []); map.get(key).push(row); }); return map; };
  const punchesOf = byEmployee(punches), leavesOf = byEmployee(leaves), rowsOf = byEmployee(rows);
  const holidayList = await require('./holidays').current(pool); // (the built-in list with the days HR added)
  const items = [];
  for (const user of users) {
    if (!rowsOf.has(Number(user.id))) continue; // (no overtime rows: nothing of theirs is listed)
    const own = punchesOf.get(user.id) || [];
    const created = user.created_at ? manilaDay(user.created_at) : null;
    const found = workdays.length ? detectPeriod({ period, rows: own, leaves: leavesOf.get(user.id) || [], holidays: holidayList, startDate: YMD.test(String(user.date_hired)) ? user.date_hired : created, rate: user.salary_per_day }).overtime_found : [];
    // each day's first Time In and last Time Out, to show beside a filed overtime that attendance did not find
    const clock = new Map();
    own.forEach((row) => { const type = String(row.attendance_type).toLowerCase(); if (type !== 'time in' && type !== 'time out') return; const day = manilaDay(row.timestamp), at = new Date(row.timestamp).getTime(), c = clock.get(day) || { in: null, out: null };
      if (type === 'time in') { if (c.in == null || at < c.in) c.in = at; } else if (c.out == null || at > c.out) c.out = at; clock.set(day, c); });
    const hhmm = (ms) => (ms == null ? null : manilaClock(ms).map((n) => String(n).padStart(2, '0')).join(':'));
    const person = { employee_id: user.id, name: user.full_name || user.username || 'Employee', position: user.position || '', department: user.department || '', profile_image: user.profile_image || null };
    const filed = rowsOf.get(user.id) || [];
    filed.forEach((row) => {
      const seen = found.find((x) => x.date === row.date), c = clock.get(row.date) || {};
      items.push({ ...person, date: row.date, status: row.status, source: row.filed_at ? 'filed' : seen || Number(row.found_minutes) > 0 ? 'attendance' : 'hr', hours: row.hours, requested_hours: row.requested_hours, reason: row.reason || '', admin_note: row.admin_note || '',
        found_hours: seen ? seen.hours : 0, time_in: seen ? seen.time_in : hhmm(c.in), time_out: seen ? seen.time_out : hhmm(c.out), filed_at: row.filed_at, decided_at: row.status === 'pending' ? null : row.decided_at });
    });
  }
  return items.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.name.localeCompare(b.name)));
}

function registerOvertime(app, getPool) {
  const range = (req) => ({ from: realDay(req.query.from) ? req.query.from : daysAgo(62), to: realDay(req.query.to) ? req.query.to : manilaDay(new Date()) });
  // whose rows: an employee always their own; HR everyone, or one employee
  const whose = (req, user) => {
    if (user.role !== 'admin') return { employeeId: Number(user.id) };
    if (req.query.employee_id === undefined) return { employeeId: null };
    if (typeof req.query.employee_id !== 'string' || !/^[1-9]\d{0,9}$/.test(req.query.employee_id)) return { error: 'Choose an employee.' };
    return { employeeId: Number(req.query.employee_id) };
  };
  const start = (req, res, adminOnly) => {
    const user = identity(req);
    if (!user) { res.status(401).json({ message: 'Please sign in again.' }); return null; }
    if (adminOnly && user.role !== 'admin') { res.status(403).json({ message: 'Sign in as an admin to decide overtime.' }); return null; }
    const pool = getPool();
    if (!pool) { res.status(503).json({ message: 'Overtime is unavailable. Connect the database and try again.' }); return null; }
    return { user, pool };
  };

  // The rows only (the Employees page and the employee's attendance page read these)
  app.get('/api/overtime', async (req, res) => {
    const ctx = start(req, res); if (!ctx) return;
    const who = whose(req, ctx.user); if (who.error) return res.status(400).json({ message: who.error });
    try { res.set('Cache-Control', 'no-store').json(await decisions(ctx.pool, { ...who, ...range(req) })); }
    catch (error) { console.error('Overtime list:', error.message); res.status(503).json({ message: 'Overtime is unavailable. Check the database connection.' }); }
  });

  // The Overtime modules: rows and what attendance found, with each employee's name and that day's time in and out
  app.get('/api/overtime/queue', async (req, res) => {
    const ctx = start(req, res); if (!ctx) return;
    const who = whose(req, ctx.user); if (who.error) return res.status(400).json({ message: who.error });
    if (ctx.user.role !== 'admin') { const today = manilaDay(new Date()); res.set({ 'X-Filing-Closed': filingClosed(today), 'X-Filing-Windows': closedWindows(today) }); }
    try { res.set('Cache-Control', 'no-store').json(await queue(ctx.pool, { ...who, ...range(req) })); }
    catch (error) { console.error('Overtime queue:', error.message); res.status(503).json({ message: 'Overtime is unavailable. Check the database connection.' }); }
  });

  // The employee files overtime for a day (today or up to a month back), or changes a filing HR has not decided yet
  app.post('/api/overtime/file', async (req, res) => {
    const ctx = start(req, res); if (!ctx) return;
    if (ctx.user.role === 'admin') return res.status(403).json({ message: 'Overtime is filed by the employee. Approve or add it from the Overtime module.' });
    const { date, hours } = req.body || {};
    const reason = typeof (req.body || {}).reason === 'string' ? req.body.reason.trim() : '';
    const today = manilaDay(new Date());
    const closed = filingClosed(today);
    if (closed) return res.status(409).json({ message: closed, filingClosed: true });
    if (!realDay(date)) return res.status(400).json({ message: 'Choose the day you worked overtime.' });
    if (date > today) return res.status(400).json({ message: 'Overtime is filed after it is worked. Choose today or an earlier day.' });
    if (date < daysAgo(FILE_BACK_DAYS)) return res.status(400).json({ message: `Overtime can be filed for the last ${FILE_BACK_DAYS} days. Ask your admin about an older day.` });
    if (!halfHours(hours)) return res.status(400).json({ message: 'Overtime hours go in half hours, from 0.5 to 16.' });
    if (reason.length < 3 || reason.length > 500) return res.status(400).json({ message: 'Say what the overtime was for (3 to 500 characters).' });
    try {
      await ensureTable(ctx.pool);
      const id = Number(ctx.user.id);
      const [[existing]] = await ctx.pool.query('SELECT status FROM overtime_records WHERE employee_id = ? AND work_date = ?', [id, date]);
      if (existing && existing.status !== 'pending') return res.status(409).json({ message: existing.status === 'approved' ? 'Your admin already approved overtime for this day.' : 'Your admin already declined overtime for this day. Ask them if it should be looked at again.' });
      await ctx.pool.query(
        "INSERT INTO overtime_records (employee_id, work_date, status, hours, requested_hours, reason, filed_at, found_minutes) VALUES (?, ?, 'pending', 0, ?, ?, NOW(), ?) ON DUPLICATE KEY UPDATE requested_hours = VALUES(requested_hours), reason = VALUES(reason), filed_at = NOW(), found_minutes = VALUES(found_minutes)",
        [id, date, hours, reason, await foundMinutes(ctx.pool, id, date)]
      );
      res.status(existing ? 200 : 201).json({ success: true, message: existing ? 'Overtime filing updated.' : 'Overtime filed. The admin will review it.' });
    } catch (error) { console.error('Overtime filing:', error.message); res.status(503).json({ message: 'Your overtime was not filed. Check the connection and try again.' }); }
  });

  // The employee takes back a filing HR has not decided yet
  app.delete('/api/overtime/file', async (req, res) => {
    const ctx = start(req, res); if (!ctx) return;
    if (ctx.user.role === 'admin') return res.status(403).json({ message: 'Only the employee can cancel their own filing.' });
    if (!realDay(req.query.date)) return res.status(400).json({ message: 'Choose the day.' });
    try {
      await ensureTable(ctx.pool);
      const [result] = await ctx.pool.query("DELETE FROM overtime_records WHERE employee_id = ? AND work_date = ? AND status = 'pending'", [Number(ctx.user.id), req.query.date]);
      if (!result.affectedRows) return res.status(409).json({ message: 'The admin already decided this overtime, so it cannot be cancelled here.' });
      res.json({ success: true, message: 'Overtime filing cancelled.' });
    } catch (error) { console.error('Overtime filing:', error.message); res.status(503).json({ message: 'The filing was not cancelled. Check the connection and try again.' }); }
  });

  // HR approves (with the hours to pay, in half hours - a filing's own hours) or declines a day's overtime; a note to the
  // employee is optional
  app.put('/api/overtime', async (req, res) => {
    const ctx = start(req, res, true); if (!ctx) return;
    const { employeeId, date, status } = req.body || {};
    const hours = status === 'declined' ? 0 : req.body && req.body.hours;
    const note = typeof (req.body || {}).note === 'string' ? req.body.note.trim().slice(0, 500) : '';
    if (!Number.isInteger(employeeId) || employeeId <= 0 || !realDay(date)) return res.status(400).json({ message: 'Choose an employee and a day.' });
    if (date > manilaDay(new Date())) return res.status(400).json({ message: 'A future day has no overtime yet.' });
    if (status !== 'approved' && status !== 'declined') return res.status(400).json({ message: 'Approve or decline the overtime.' });
    if (status === 'approved' && !halfHours(hours)) return res.status(400).json({ message: 'Overtime hours go in half hours, from 0.5 to 16.' });
    try {
      await ensureTable(ctx.pool);
      const [[employee]] = await ctx.pool.query("SELECT id FROM users WHERE id = ? AND role <> 'admin'", [employeeId]);
      if (!employee) return res.status(404).json({ message: 'Employee not found.' });
      // overtime the employee filed is approved for the hours they filed, never other hours (2026-10-30; the admin page
      // shows them locked) - a page left open from before, or a hand-made request, is refused, not quietly changed
      const [[filing]] = await ctx.pool.query('SELECT requested_hours FROM overtime_records WHERE employee_id = ? AND work_date = ? AND filed_at IS NOT NULL AND requested_hours IS NOT NULL', [employeeId, date]);
      if (status === 'approved' && filing && Number(hours) !== Number(filing.requested_hours)) {
        const filed = Number(filing.requested_hours);
        return res.status(409).json({ message: `This overtime was filed by the employee for ${filed} ${filed === 1 ? 'hour' : 'hours'}. Approve those hours or decline it.` });
      }
      // (what the employee filed — their hours, reason and filing time — stays with the row)
      await ctx.pool.query(
        'INSERT INTO overtime_records (employee_id, work_date, status, hours, found_minutes, decided_by, admin_note) VALUES (?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE status = VALUES(status), hours = VALUES(hours), found_minutes = VALUES(found_minutes), decided_by = VALUES(decided_by), admin_note = VALUES(admin_note), decided_at = CURRENT_TIMESTAMP',
        [employeeId, date, status, hours, await foundMinutes(ctx.pool, employeeId, date), Number(ctx.user.id) || null, note || null]
      );
      // (a day on a payslip that was already made: that payslip is marked, and the answer says so - payslip-stale.js)
      const on = await payDay(ctx.pool, employeeId, date);
      const marked = await payslipStale.mark(ctx.pool, { employeeId, from: on, what: status === 'approved' ? `overtime${ofDay(date, on)} approved: ${hours} ${Number(hours) === 1 ? 'hour' : 'hours'}` : `overtime${ofDay(date, on)} declined`, by: ctx.user.name });
      res.json({ success: true, message: (status === 'approved' ? 'Overtime approved.' : 'Overtime declined.') + (marked ? ' ' + marked : ''), payslip_note: marked });
    } catch (error) { console.error('Overtime decision:', error.message); res.status(503).json({ message: 'The overtime decision was not saved. Check the database connection.' }); }
  });

  // HR takes a decision back: a filed overtime waits for HR again; one that nobody filed (from before 2026-10-20) goes away
  app.delete('/api/overtime', async (req, res) => {
    const ctx = start(req, res, true); if (!ctx) return;
    const { employee_id: id, date } = req.query;
    if (typeof id !== 'string' || !/^[1-9]\d{0,9}$/.test(id) || !realDay(date)) return res.status(400).json({ message: 'Choose an employee and a day.' });
    try {
      await ensureTable(ctx.pool);
      const on = await payDay(ctx.pool, Number(id), date); // (read before a row nobody filed is removed)
      await ctx.pool.query("UPDATE overtime_records SET status = 'pending', hours = 0, decided_by = NULL, admin_note = NULL WHERE employee_id = ? AND work_date = ? AND filed_at IS NOT NULL", [Number(id), date]);
      await ctx.pool.query('DELETE FROM overtime_records WHERE employee_id = ? AND work_date = ? AND filed_at IS NULL', [Number(id), date]);
      const marked = await payslipStale.mark(ctx.pool, { employeeId: Number(id), from: on, what: `overtime${ofDay(date, on)} decision removed`, by: ctx.user.name });
      res.json({ success: true, message: 'Overtime decision removed.' + (marked ? ' ' + marked : ''), payslip_note: marked });
    } catch (error) { console.error('Overtime decision:', error.message); res.status(503).json({ message: 'The overtime decision was not removed. Check the database connection.' }); }
  });
}

module.exports = { registerOvertime, decisions, queue, ensureTable, manilaDay, filingClosed, FILE_BACK_DAYS };
