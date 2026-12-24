// HR adjusts a day's Time In or Time Out (owner's choices, 2026-10-08): both times can be adjusted; the time the
// employee recorded is kept, with who changed it, when and why; the day is marked "Adjusted by HR" for HR and for the
// employee (who is also notified); a reason is required.
//
// How it is stored (attendance table): every Time In (or Time Out) of that employee and day is set to HR's time and
// keeps the time it had in original_timestamp. A day can hold more than one punch and pages read the first or the last
// of them, so they all move together and no page can still show an old one. A day with no punch of that kind gets one
// row added by HR (adjusted_by set, original_timestamp NULL, no photo). Removing the adjustment puts every recorded
// time back and deletes the row HR added.
// Late minutes, the "No time in" flag, the overtime attendance finds and payroll all read the timestamp, so they
// follow the adjusted time with nothing else to change. A payslip that is already saved stays as it was saved.
const { identity } = require('./notifications');
// (who made the change, as pages show it: an admin's name, or a developer's "Dev Ryan" - developer.js, 2026-12-02)
const { actorName } = require('./developer');

const YMD = /^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const TYPES = ['Time In', 'Time Out'];
const COLUMNS = 'ALTER TABLE attendance ADD COLUMN IF NOT EXISTS original_timestamp TIMESTAMP NULL DEFAULT NULL, ADD COLUMN IF NOT EXISTS adjusted_by INT NULL, ADD COLUMN IF NOT EXISTS adjusted_by_name VARCHAR(120) NULL, ADD COLUMN IF NOT EXISTS adjusted_at DATETIME NULL, ADD COLUMN IF NOT EXISTS adjust_reason VARCHAR(300) NULL';
const manilaDay = (value) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value));
const realDay = (text) => typeof text === 'string' && YMD.test(text) && manilaDay(new Date(text + 'T12:00:00+08:00')) === text;
const clockText = (value) => new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit' }).format(new Date(value));
const sameMinute = (a, b) => Math.floor(new Date(a).getTime() / 60000) === Math.floor(new Date(b).getTime() / 60000);

let ready = null;
const ensureColumns = (pool) => (ready || (ready = pool.query(COLUMNS).catch((error) => { ready = null; throw error; })));

// The Time In and Time Out rows of one employee on one Manila day, oldest first
async function dayRows(db, employeeId, date) {
  const start = new Date(date + 'T00:00:00+08:00');
  const [rows] = await db.query("SELECT id, attendance_type, timestamp, original_timestamp, adjusted_by FROM attendance WHERE employee_id = ? AND timestamp >= ? AND timestamp < ? AND attendance_type IN ('Time In','Time Out') ORDER BY timestamp, id", [employeeId, start, new Date(start.getTime() + 86400000)]);
  return rows;
}

// Puts adjusted punches back as recorded: a changed one gets its recorded time again, one HR added is removed
async function restore(db, rows) {
  for (const row of rows.filter((item) => item.adjusted_by)) {
    if (row.original_timestamp) await db.query('UPDATE attendance SET timestamp = ?, original_timestamp = NULL, adjusted_by = NULL, adjusted_by_name = NULL, adjusted_at = NULL, adjust_reason = NULL WHERE id = ?', [row.original_timestamp, row.id]);
    else await db.query('DELETE FROM attendance WHERE id = ? AND adjusted_by IS NOT NULL AND original_timestamp IS NULL', [row.id]);
  }
}

const payslipStale = require('./payslip-stale'); // (a day on a payslip that was already made is marked)

function registerAttendanceAdjust(app, getPool) {
  const start = (req, res) => {
    const user = identity(req);
    if (!user || user.role !== 'admin') { res.status(403).json({ message: 'Sign in as an admin to adjust attendance times.' }); return null; }
    const pool = getPool();
    if (!pool) { res.status(503).json({ message: 'Attendance is unavailable. Connect the database and try again.' }); return null; }
    return { user, pool };
  };

  // HR sets the day's Time In and/or Time Out: { employeeId, date, timeIn?: 'HH:MM', timeOut?: 'HH:MM', reason }
  app.put('/api/attendance-time', async (req, res) => {
    const ctx = start(req, res); if (!ctx) return;
    const { employeeId, date } = req.body || {};
    const asked = { 'Time In': (req.body || {}).timeIn, 'Time Out': (req.body || {}).timeOut };
    const reason = typeof (req.body || {}).reason === 'string' ? req.body.reason.trim() : '';
    if (!Number.isInteger(employeeId) || employeeId <= 0 || !realDay(date)) return res.status(400).json({ message: 'Choose an employee and a day.' });
    const changing = TYPES.filter((type) => asked[type] !== undefined && asked[type] !== null && asked[type] !== '');
    if (!changing.length) return res.status(400).json({ message: 'Type the Time In or the Time Out to set.' });
    if (changing.some((type) => typeof asked[type] !== 'string' || !HHMM.test(asked[type]))) return res.status(400).json({ message: 'Type each time as hours and minutes.' });
    if (reason.length < 3 || reason.length > 300) return res.status(400).json({ message: 'Type the reason for the change (3 to 300 characters).' });
    const today = manilaDay(new Date());
    if (date > today) return res.status(400).json({ message: 'A future day has no times yet.' });
    const stamp = Object.fromEntries(changing.map((type) => [type, new Date(`${date}T${asked[type]}:00+08:00`)]));
    if (changing.some((type) => stamp[type].getTime() > Date.now())) return res.status(400).json({ message: 'That time has not come yet.' });
    let db = null;
    try {
      await ensureColumns(ctx.pool);
      const [[employee]] = await ctx.pool.query("SELECT id FROM users WHERE id = ? AND role <> 'admin'", [employeeId]);
      if (!employee) return res.status(404).json({ message: 'Employee not found.' });
      db = await ctx.pool.getConnection();
      await db.beginTransaction();
      const rows = await dayRows(db, employeeId, date);
      const of = (type) => rows.filter((row) => row.attendance_type === type);
      // the day as it will be: Time In must come before Time Out
      const timeIn = stamp['Time In'] || (of('Time In')[0] || {}).timestamp || null;
      const outs = of('Time Out');
      const timeOut = stamp['Time Out'] || (outs.length ? outs[outs.length - 1].timestamp : null);
      if (timeIn && timeOut && new Date(timeIn).getTime() >= new Date(timeOut).getTime()) {
        await db.rollback();
        return res.status(400).json({ message: `Time In (${clockText(timeIn)}) must be earlier than Time Out (${clockText(timeOut)}).` });
      }
      const who = [Number(ctx.user.id) || 0, actorName(ctx.user)];
      const done = [];
      for (const type of changing) {
        const same = of(type);
        if (!same.length) {
          await db.query("INSERT INTO attendance (employee_id, attendance_type, notes, timestamp, adjusted_by, adjusted_by_name, adjusted_at, adjust_reason) VALUES (?, ?, ?, ?, ?, ?, NOW(), ?)", [employeeId, type, ctx.user.developer ? 'Added by developer' : 'Added by admin', stamp[type], ...who, reason]);
          done.push(`${type} set to ${clockText(stamp[type])}`);
          continue;
        }
        // the time that counted as the employee recorded it: their first recorded Time In, their last recorded Time Out
        const recordedTimes = same.map((row) => row.original_timestamp || (row.adjusted_by ? null : row.timestamp)).filter(Boolean).map((value) => new Date(value).getTime());
        const counted = recordedTimes.length ? (type === 'Time In' ? Math.min(...recordedTimes) : Math.max(...recordedTimes)) : null;
        if (counted !== null && sameMinute(counted, stamp[type])) {
          // HR typed the recorded time back: that is removing the adjustment — every punch is as recorded again
          await restore(db, same);
          done.push(`${type} is as recorded again (${clockText(stamp[type])})`);
          continue;
        }
        for (const row of same) {
          // the time the employee recorded (none for a row HR added earlier)
          const recorded = row.original_timestamp || (row.adjusted_by ? null : row.timestamp);
          if (recorded && sameMinute(recorded, stamp[type])) {
            // HR typed the recorded time: that punch is simply as it was recorded again
            await db.query('UPDATE attendance SET timestamp = ?, original_timestamp = NULL, adjusted_by = NULL, adjusted_by_name = NULL, adjusted_at = NULL, adjust_reason = NULL WHERE id = ?', [recorded, row.id]);
          } else {
            await db.query('UPDATE attendance SET timestamp = ?, original_timestamp = ?, adjusted_by = ?, adjusted_by_name = ?, adjusted_at = NOW(), adjust_reason = ? WHERE id = ?', [stamp[type], recorded, ...who, reason, row.id]);
          }
        }
        done.push(`${type} set to ${clockText(stamp[type])}`);
      }
      await db.commit();
      // (a day on a payslip that was already made: that payslip is marked, and the answer says so - payslip-stale.js)
      const note = await payslipStale.mark(ctx.pool, { employeeId, from: date, what: 'time adjusted: ' + done.join(', '), by: actorName(ctx.user) });
      res.json({ success: true, message: done.join(' · ') + '.' + (note ? ' ' + note : ''), payslip_note: note });
    } catch (error) {
      if (db) await db.rollback().catch(() => {});
      console.error('Attendance time:', error.message);
      res.status(503).json({ message: 'The time was not saved. Check the database connection.' });
    } finally { if (db) db.release(); }
  });

  // HR takes an adjustment back (?type=Time In / Time Out, or both when it is left out): the recorded times return
  // and a time HR added is removed
  app.delete('/api/attendance-time', async (req, res) => {
    const ctx = start(req, res); if (!ctx) return;
    const { employee_id: id, date, type } = req.query;
    if (typeof id !== 'string' || !/^[1-9]\d{0,9}$/.test(id) || !realDay(date) || (type !== undefined && !TYPES.includes(type))) return res.status(400).json({ message: 'Choose an employee, a day and the time to put back.' });
    let db = null;
    try {
      await ensureColumns(ctx.pool);
      db = await ctx.pool.getConnection();
      await db.beginTransaction();
      const rows = (await dayRows(db, Number(id), date)).filter((row) => row.adjusted_by && (!type || row.attendance_type === type));
      if (!rows.length) { await db.rollback(); return res.status(404).json({ message: 'That day has no adjusted time to put back.' }); }
      await restore(db, rows);
      await db.commit();
      const note = await payslipStale.mark(ctx.pool, { employeeId: Number(id), from: date, what: 'adjusted time put back', by: actorName(ctx.user) });
      res.json({ success: true, message: 'Adjustment removed. The day shows what the employee recorded.' + (note ? ' ' + note : ''), payslip_note: note });
    } catch (error) {
      if (db) await db.rollback().catch(() => {});
      console.error('Attendance time:', error.message);
      res.status(503).json({ message: 'The adjustment was not removed. Check the database connection.' });
    } finally { if (db) db.release(); }
  });
}

module.exports = { registerAttendanceAdjust, ensureColumns };
