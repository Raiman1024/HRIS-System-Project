'use strict';
// The admin's work schedule (owner, 2026-12-09: "can you do the admin can make manually change like they can say no office
// work saturday or they can activate again the office work of saturday, and then the time of working hours they can
// change"; chose "From a date on", "Paid in full" and "Start and end time"; part 2 of 3 - part 3, the admin's screen in
// Pay setup, next).
// A change holds from its day until the admin changes it again:
//   saturday  'on': Saturday is office work (a workday) - 'off': no office work, a paid day without work, paid in full with
//             no conditions (a cutoff still pays its 13 days)
//   hours     the shift's start and end, taking in the lunch hour (12:00 to 1:00 PM, as before), so paid hours = end -
//             start - 1 hour (4 to 12); on time stays until 10 minutes after the start
// What each one does to attendance, late, overtime and pay is in public/work-schedule.js (useChanges). The days before a
// change keep their own rule, and a change starts today at the earliest, so a payslip already made for past days stays
// as it is; an open payslip follows (payslip-follow.js watches /api/work-schedule).
//
//   table payroll_settings (late-rule.js; made on the first save), the row 'work_schedule':
//         { "changes": [{ "from": "YYYY-MM-DD", "saturday": true | false | null, "shift_start": "HH:MM" | null,
//                         "shift_end": "HH:MM" | null, "by": admin's name, "at": ISO time }] }
//   GET    /api/work-schedule          admin: { today, changes: [...each with paid_hours and started], today_rule }
//   POST   /api/work-schedule          admin: { from, saturday?: 'on' | 'off', shift_start?, shift_end? } - a change from that
//                                      day (today to a year ahead); a second one for the same day is laid over the first,
//                                      and one that gives back what the day had anyway takes that day's change out (so a
//                                      change from today can be undone); nothing different at all is refused
//   DELETE /api/work-schedule/:from    admin: takes back a change whose day has not come yet
//   GET    /work-schedule-changes.js   the pages that load work-schedule.js load this right after it: the changes (days and
//                                      times only, no names; ?list=1 gives the list alone, for a page left open), so
//                                      the pages count the days as the server does. Like
//                                      work-schedule.js itself it needs no sign-in; it is checked again on every load
//                                      (no-cache, answered "not changed" when it is the same).
const { identity } = require('./notifications');
const WorkSchedule = require('./public/work-schedule.js');
const clock = require('./clock');

const TABLE = `CREATE TABLE IF NOT EXISTS payroll_settings (
  setting_key VARCHAR(64) NOT NULL PRIMARY KEY,
  setting_value TEXT NULL,
  updated_by INT NULL,
  updated_by_name VARCHAR(120) NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
)`;
const KEY = 'work_schedule';
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const CLOCK = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DAY_MS = 86400000;
const AHEAD_DAYS = 366, MAX_CHANGES = 200;
const PAID_MIN = 4 * 60, PAID_MAX = 12 * 60; // paid hours a day: 4 to 12 (a shift of 5 to 13 hours with the lunch)
const MANILA_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' });
const todayText = () => MANILA_DAY.format(clock.now());
const shiftDay = (ymd, days) => new Date(Date.parse(ymd + 'T00:00:00Z') + days * DAY_MS).toISOString().slice(0, 10);
const realDay = (text) => typeof text === 'string' && YMD.test(text) && new Date(text + 'T00:00:00Z').toISOString().slice(0, 10) === text;
const longDay = (ymd) => new Date(ymd + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
const clockText = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
const noTable = (error) => { if (error && error.code === 'ER_NO_SUCH_TABLE') return [[]]; throw error; };

// the saved changes, as they were written (anything unreadable is left out)
function cleanList(value) {
  const list = value && typeof value === 'object' && Array.isArray(value.changes) ? value.changes : [];
  const out = [];
  for (const c of list) {
    if (!c || !realDay(c.from)) continue;
    const saturday = typeof c.saturday === 'boolean' ? c.saturday : null;
    const hours = CLOCK.test(String(c.shift_start || '')) && CLOCK.test(String(c.shift_end || '')) && WorkSchedule.paidMinutesOf(c.shift_start, c.shift_end) !== null;
    if (saturday === null && !hours) continue;
    out.push({ from: c.from, saturday, shift_start: hours ? c.shift_start : null, shift_end: hours ? c.shift_end : null, by: typeof c.by === 'string' ? c.by.slice(0, 120) : '', at: typeof c.at === 'string' ? c.at : null });
  }
  return out.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
}
// as work-schedule.js takes them
const forRules = (list) => list.map((c) => ({ from: c.from, saturday: c.saturday, shiftStart: c.shift_start, shiftEnd: c.shift_end }));

let saved = []; // what the server counts with now (read at the start, then after each save)
async function read(pool) {
  const [rows] = await pool.query('SELECT setting_value FROM payroll_settings WHERE setting_key = ?', [KEY]).catch(noTable);
  const row = rows && rows[0];
  let value = null;
  if (row) { try { value = JSON.parse(row.setting_value); } catch { value = null; } }
  return cleanList(value);
}
// the changes into the rules the whole server reads (payroll, attendance, late, overtime, the bell)
function use(list) { saved = list; WorkSchedule.useChanges(forRules(list)); }
// at the start of the server, once the database is open: the saved changes come into the rules
async function load(pool) {
  try { use(await read(pool)); if (saved.length) console.log(`Work schedule: ${saved.length} change${saved.length === 1 ? '' : 's'} by the admin.`); } catch (error) { console.error('Work schedule: the admin\'s changes could not be read; the built-in rules are used.', error.message); }
}

// what a day's rule says, for the admin's screen
function ruleText(rule) {
  const [h, m] = String(rule.shiftStart).split(':').map(Number), onTime = h * 60 + m + (Number(rule.graceMinutes) || 0);
  return {
    workweek: WorkSchedule.DAY_NAMES[rule.workdays[0]] + ' to ' + WorkSchedule.DAY_NAMES[rule.workdays[rule.workdays.length - 1]],
    saturday: rule.workdays.includes(6) ? 'office work' : (rule.paidRestDays || []).includes(6) ? 'paid, no office work' : 'no office work',
    shift_start: rule.shiftStart, shift_end: rule.shiftEnd, paid_hours: rule.paidMinutes / 60,
    on_time_until: String(Math.floor(onTime / 60)).padStart(2, '0') + ':' + String(onTime % 60).padStart(2, '0')
  };
}
function view(list) {
  const today = todayText();
  return {
    today,
    latest_day: shiftDay(today, AHEAD_DAYS),
    changes: list.map((c) => ({ ...c, paid_hours: c.shift_start ? WorkSchedule.paidMinutesOf(c.shift_start, c.shift_end) / 60 : null, started: c.from <= today })),
    today_rule: ruleText(WorkSchedule.rulesFor(today))
  };
}

function registerWorkSchedule(app, getPool) {
  const start = (req, res) => {
    const user = identity(req);
    if (!user || user.role !== 'admin') { res.status(403).json({ message: 'Sign in as an admin to change the work schedule.' }); return null; }
    const pool = getPool();
    if (!pool) { res.status(503).json({ message: 'The work schedule is unavailable. Connect the database and try again.' }); return null; }
    return { user, pool };
  };
  const fail = (res, error) => { console.error('Work schedule:', error.message); res.status(503).json({ message: 'The work schedule could not be read or saved. Nothing was changed. Try again in a moment.' }); };
  const write = async (ctx, list) => {
    await ctx.pool.query(TABLE);
    const who = String(ctx.user.name || 'admin').slice(0, 120), by = Number(ctx.user.id) || null;
    await ctx.pool.query(
      'INSERT INTO payroll_settings (setting_key, setting_value, updated_by, updated_by_name) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_by = VALUES(updated_by), updated_by_name = VALUES(updated_by_name)',
      [KEY, JSON.stringify({ changes: list }), by, who]
    );
    use(list);
  };

  // the pages: the changes, right after work-schedule.js (days and times only). A page left open hears of a new schedule
  // with the next "something changed" (app.js: 'hr-data-changed', sent after every save): it asks for the list again
  // (?list=1, answered "not changed" when it is the same), and only when it differs takes it and tells the page to draw
  // again - no timer of its own
  app.get('/work-schedule-changes.js', (req, res) => {
    const list = JSON.stringify(forRules(saved)).replace(/</g, '\\u003c');
    res.set('Cache-Control', 'no-cache');
    if (req.query.list === '1') return res.type('application/json').send(list);
    res.type('application/javascript').send(`/* the admin's work schedule changes (work-schedule-admin.js) */
(function () {
  var WS = window.WorkSchedule, list = ${list};
  if (!WS || !WS.useChanges) return;
  var seen = JSON.stringify(list);
  WS.useChanges(list);
  if (window.__workScheduleFollows) return;
  window.__workScheduleFollows = true;
  window.addEventListener('hr-data-changed', function () {
    fetch('/work-schedule-changes.js?list=1', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (next) {
      if (!Array.isArray(next) || JSON.stringify(next) === seen) return;
      seen = JSON.stringify(next);
      WS.useChanges(next);
      window.dispatchEvent(new Event('hr-data-changed'));
    }).catch(function () {});
  });
})();
`);
  });

  app.get('/api/work-schedule', async (req, res) => {
    const ctx = start(req, res); if (!ctx) return;
    try { use(await read(ctx.pool)); res.set('Cache-Control', 'no-store').json(view(saved)); } catch (error) { fail(res, error); }
  });

  app.post('/api/work-schedule', async (req, res) => {
    const ctx = start(req, res); if (!ctx) return;
    const body = req.body || {}, today = todayText();
    const from = typeof body.from === 'string' ? body.from.trim() : '';
    if (!realDay(from)) return res.status(400).json({ message: 'Choose the day the change starts.', field: 'from' });
    if (from < today) return res.status(400).json({ message: 'A change starts today at the earliest: the days before keep their schedule.', field: 'from' });
    if (from > shiftDay(today, AHEAD_DAYS)) return res.status(400).json({ message: 'Choose a day within the next year.', field: 'from' });
    const saturdayText = typeof body.saturday === 'string' ? body.saturday.trim() : '';
    if (saturdayText && saturdayText !== 'on' && saturdayText !== 'off') return res.status(400).json({ message: 'Choose office work or no office work on Saturday.', field: 'saturday' });
    const startText = typeof body.shift_start === 'string' ? body.shift_start.trim() : '', endText = typeof body.shift_end === 'string' ? body.shift_end.trim() : '';
    if (!saturdayText && !startText && !endText) return res.status(400).json({ message: 'Choose what changes: Saturday, the hours, or both.' });
    if (startText || endText) {
      if (!CLOCK.test(startText)) return res.status(400).json({ message: 'Type the time the shift starts.', field: 'shift_start' });
      if (!CLOCK.test(endText)) return res.status(400).json({ message: 'Type the time the shift ends.', field: 'shift_end' });
      // (the lunch is 12:00 to 1:00 PM on every page and in the Excel - payslips, hours rendered - so the shift holds it)
      if (startText > '12:00' || endText < '13:00') return res.status(400).json({ message: 'The shift must take in the lunch hour, 12:00 to 1:00 PM: start by 12:00 noon and end at 1:00 PM or later.', field: startText > '12:00' ? 'shift_start' : 'shift_end' });
      const paid = WorkSchedule.paidMinutesOf(startText, endText);
      if (paid === null || paid < PAID_MIN) return res.status(400).json({ message: 'The shift is too short: with the 1-hour lunch it must give at least 4 paid hours (for example 8:00 AM to 1:00 PM).', field: 'shift_end' });
      if (paid > PAID_MAX) return res.status(400).json({ message: 'The shift is too long: with the 1-hour lunch it can give 12 paid hours at most (for example 7:00 AM to 8:00 PM).', field: 'shift_end' });
    }
    try {
      const list = await read(ctx.pool);
      const sameDay = list.find((c) => c.from === from) || null, others = list.filter((c) => c.from !== from);
      // what that day has without a change of its own: a new change only says what is different from it
      const before = WorkSchedule.ruleWith(forRules(others), from);
      let saturday = saturdayText ? saturdayText === 'on' : sameDay ? sameDay.saturday : null;
      let shiftStart = startText || (sameDay ? sameDay.shift_start : null), shiftEnd = endText || (sameDay ? sameDay.shift_end : null);
      // (Saturday: as the first Saturday from that day has it - a change from a Wednesday counts from that week's Saturday)
      const firstSaturday = shiftDay(from, (6 - new Date(from + 'T00:00:00Z').getUTCDay() + 7) % 7);
      if (saturday !== null && saturday === WorkSchedule.ruleWith(forRules(others), firstSaturday).workdays.includes(6)) saturday = null;
      if (shiftStart && shiftStart === before.shiftStart && shiftEnd === before.shiftEnd) { shiftStart = null; shiftEnd = null; }
      if (saturday === null && !shiftStart) {
        // back to what that day had anyway: a change of that day is taken out (so one from today can be undone)
        if (sameDay) { await write(ctx, others); return res.json(view(saved)); }
        const satRule = ruleText(WorkSchedule.ruleWith(forRules(others), firstSaturday));
        return res.status(409).json({ message: `Nothing changes from ${longDay(from)}: Saturday is already ${satRule.saturday}${firstSaturday !== from ? ` (from ${longDay(firstSaturday)})` : ''}, and the hours already ${clockText(before.shiftStart)} to ${clockText(before.shiftEnd)}.` });
      }
      if (!sameDay && list.length >= MAX_CHANGES) return res.status(400).json({ message: `There can be ${MAX_CHANGES} changes at most. Take back one that has not started.` });
      const next = cleanList({ changes: [...others, { from, saturday, shift_start: shiftStart, shift_end: shiftEnd, by: String(ctx.user.name || 'admin').slice(0, 120), at: new Date().toISOString() }] });
      await write(ctx, next);
      res.json(view(saved));
    } catch (error) { fail(res, error); }
  });

  app.delete('/api/work-schedule/:from', async (req, res) => {
    const ctx = start(req, res); if (!ctx) return;
    const from = String(req.params.from || '');
    if (!realDay(from)) return res.status(400).json({ message: 'Choose the change to take back.' });
    try {
      const list = await read(ctx.pool);
      if (!list.some((c) => c.from === from)) return res.status(404).json({ message: 'That change is not there any more. Refresh the page.' });
      if (from <= todayText()) return res.status(409).json({ message: 'This change has started, so its days stay as they are. To change the schedule again, add a change from today or later.' });
      await write(ctx, list.filter((c) => c.from !== from));
      res.json(view(saved));
    } catch (error) { fail(res, error); }
  });
}

module.exports = { registerWorkSchedule, load, read, cleanList };
