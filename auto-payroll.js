// Automatic payroll (owner's choice, 2026-10-08: "Hold back unsettled" + "Keep waiting for HR").
//
// On each payroll's PAYDAY, from 12 noon Manila time (the payday Pay schedule shows - also one the admin moved with "Change
// payday"; owner 2026-11-10: "what i want it will be send on nov 13 the same day of payday" (after "every 12pm not am"); until then it was the day after the cutoff, from 6 AM), the server creates - and so sends to the
// employees - the payslip of every employee who is set up in Pay setup
// and has NOTHING UNSETTLED in that cutoff — exactly the payslip Create payslips would make with nothing typed: basic pay
// = daily rate × the paid days (workdays and paid Saturdays), the pay setup's items for that payroll, late and absences from attendance, approved
// overtime and the cutoff's holidays.
//
// An employee is held back, and HR is told who and why, while any of these is open in the cutoff:
//   - overtime waiting for HR's decision (it is not paid until approved)
//   - a "No time in" day with no status yet (it counts as present until HR sets it)
//   - a leave request still pending (the day counts as absent until approved)
//   - no daily rate
// Who is held back is worked out from the day after the cutoff, so HR is told before the payday; once HR settles it, the
// payslip is created on the next check from payday noon on (every few minutes, or "Check now"). Nothing is created for
// an unsettled employee by itself, not even on payday: HR is reminded and decides (settle it, or press Create now).
//
// It never replaces a payslip that already exists, never touches a payroll whose cutoff ended before it was switched on,
// and leaves employees with no pay setup alone. HR can switch it off in the Pay setup window.
const crypto = require('crypto');
const { identity } = require('./notifications');
const { detectForEmployee, manilaClock, neverPresent, customForPayslip } = require('./payslip-attendance');
const { schedule } = require('./public/payroll-calendar.js');
const paySetup = require('./pay-setup');
const payrollCheck = require('./payroll-check');

const SETTINGS = `CREATE TABLE IF NOT EXISTS payroll_automation (
  id TINYINT NOT NULL PRIMARY KEY,
  enabled TINYINT(1) NOT NULL DEFAULT 1,
  since CHAR(10) NOT NULL,
  updated_by_name VARCHAR(120) NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
)`;
// one row per employee and payroll the automation has dealt with: 'created' (it made the payslip) or 'waiting' (held back)
const LOG = `CREATE TABLE IF NOT EXISTS payroll_auto_log (
  employee_id INT NOT NULL,
  month CHAR(7) NOT NULL,
  period INT NOT NULL,
  state VARCHAR(12) NOT NULL,
  reasons TEXT NULL,
  cutoff_end CHAR(10) NULL,
  payday CHAR(10) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (employee_id, month, period)
)`;
// (START_HOUR: payslips are made - and reach the employees - from 12 noon on the day after the cutoff; owner 2026-11-10: "can you do make the payslip send to the employees every 12pm not am")
const EVERY_MS = 5 * 60 * 1000, START_HOUR = 12;
const CONTRIB = ['sss', 'philhealth', 'pagibig'], ER_TIMES = { sss: 2, philhealth: 1, pagibig: 1 };
const LOANS = ['salary_loan', 'calamity_loan', 'pagibig_salary_loan', 'pagibig_calamity_loan', 'company_loan', 'cash_advance'];
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const cents = (value) => Math.round(Number(((Number(value) || 0) * 100).toPrecision(15)));
const pesos = (value) => Math.round(Number((value * 100).toPrecision(12))) / 100; // as the payslip screens round
const nameOf = (row) => row.full_name || row.username || 'Employee';
const nextDay = (ymd) => new Date(Date.parse(ymd + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);
const shortDay = (ymd) => { const d = new Date(String(ymd) + 'T00:00:00Z'); return isNaN(d) ? String(ymd || '') : d.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }); };
const payrollName = (period) => (Number(period) === 2 ? '30th payroll' : '15th payroll');
const monthName = (month) => { const [y, m] = String(month).split('-').map(Number); return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', year: 'numeric' }); };

// The clock (clock.js). A test copy of the server (AUTO_PAYROLL_TEST=1) can set it through the run request; nothing else can.
const clock = require('./clock');
const nowOf = clock.now;

let ready = null;
async function ensure(pool) {
  if (!ready) ready = pool.query(SETTINGS).then(() => pool.query(LOG)).catch((error) => { ready = null; throw error; });
  await ready;
  // switched on from its first day: only payrolls whose cutoff ends from that day on are ever created
  await pool.query('INSERT IGNORE INTO payroll_automation (id, enabled, since) VALUES (1, 1, ?)', [manilaClock(nowOf()).day]);
  const [[row]] = await pool.query('SELECT enabled, since, updated_by_name, updated_at FROM payroll_automation WHERE id = 1');
  return { enabled: !!row.enabled, since: row.since, updated_by_name: row.updated_by_name || '', updated_at: row.updated_at };
}

// The payslip of one employee for one payroll, from their pay setup and the attendance check — the same amounts the
// Create payslips window works out (public/payslips.js: work, basicWorked, setupFor) when nothing is typed there.
function buildPayslip(det, setup, month, period) {
  // (an employee who was not present on any day of the cutoff takes nothing from the pay setup: no allowances,
  // contributions, loans or custom items - owner's rule, 2026-10-13 - so the payslip is 0.00, never below it)
  const off = neverPresent(det);
  const i = period - 1, rate = Number(det.daily_rate), of = (key) => (off ? 0 : Number((setup.items[key] || [])[i]) || 0);
  const body = { employee_id: det.employee_id, month, period, notes: '', allowance: 0 };
  // (the workdays and the paid Saturdays: det.pay_days, from payslip-attendance.js)
  body.basic = pesos(rate * Number(det.pay_days));
  body.transport_allowance = of('transport_allowance');
  body.medical_allowance = of('medical_allowance');
  // only the overtime HR approved is paid (125% of the hourly rate)
  const hours = Number(det.overtime && det.overtime.approved_hours) || 0;
  body.overtime_hours = hours > 0 ? hours : null;
  body.overtime = hours > 0 ? pesos(hours * (rate / 8) * 1.25) : 0;
  body.night_diff = 0; body.night_diff_hours = null; body.excess_pay = 0; body.excess_hours = null;
  // every holiday of the cutoff is a paid day at the daily rate (no work)
  for (const type of ['regular', 'special']) {
    const n = (det.holidays || []).filter((h) => h && h.date && !h.upcoming && (h.type === 'regular' ? 'regular' : 'special') === type).length;
    body[`holiday_${type}_days`] = n > 0 ? n : null;
    body[`holiday_${type}_pay`] = Math.round(n * rate * 100) / 100;
  }
  for (const key of CONTRIB) {
    body[key] = of(key);
    // (a setup saved before the company's share had its own boxes still has it worked out from the employee's)
    body[key + '_er'] = setup.company_typed === false ? pesos(of(key) * ER_TIMES[key]) : of(key + '_er');
  }
  for (const key of LOANS) body[key] = of(key) > 0 ? of(key) : null;
  // (a Meal item is an amount a day, times the days worked: payslip-attendance.js customForPayslip)
  body.custom_items = (off ? [] : setup.custom || []).map((item) => customForPayslip(item, (item.amounts || [])[i], det)).filter((item) => item.amount > 0);
  body.absent_deduction = Number(det.deductions.absent) || 0;
  body.late_deduction = Number(det.deductions.late) || 0;
  body.other_deductions = 0;
  body.overpayment = 0;
  // the attendance behind it, as the payslip screens save it
  const under = det.undertime || {}, leave = det.leave || {}, list = (value) => (Array.isArray(value) ? value : []);
  let detail = { period_start: det.period_start, period_end: det.period_end, absent: list(det.absent.dates), late: list(det.late.dates), undertime: list(under.dates), leave: list(leave.dates), holidays: list(det.holidays), missing_time_in: list(det.missing_time_in), present_days: Number(det.present_days) || 0, saturdays: list(det.rest_days && det.rest_days.dates), pay_days: Number(det.pay_days) || 0 };
  if (JSON.stringify(detail).length > 20000) detail = { period_start: det.period_start, period_end: det.period_end, absent: detail.absent, late: detail.late, present_days: detail.present_days, saturdays: detail.saturdays, pay_days: detail.pay_days };
  if (JSON.stringify(detail).length > 20000) detail = null;
  Object.assign(body, { absent_days: Number(det.absent.days) || 0, late_count: Number(det.late.count) || 0, late_minutes: Number(det.late.minutes) || 0, leave_days: Number(leave.days) || 0, undertime_days: Number(under.count) || 0, daily_rate: rate, attendance_detail: detail });
  body.deductions = (cents(body.absent_deduction) + cents(body.late_deduction)
    + CONTRIB.reduce((sum, key) => sum + cents(body[key]), 0)
    + LOANS.reduce((sum, key) => sum + (body[key] == null ? 0 : cents(body[key])), 0)
    + body.custom_items.reduce((sum, item) => sum + (item.kind === 'deduct' ? cents(item.amount) : 0), 0)) / 100;
  return body;
}

// What is still open for this employee in this cutoff: [{ code, text, dates }]
async function unsettled(pool, det) {
  const reasons = [];
  if (det.rate_missing) reasons.push({ code: 'rate', text: 'No daily rate', dates: [] });
  const overtime = (det.overtime && Array.isArray(det.overtime.pending) ? det.overtime.pending : []).map((row) => row.date).filter(Boolean);
  if (overtime.length) reasons.push({ code: 'overtime', text: 'Overtime to approve', dates: overtime });
  const noTimeIn = (Array.isArray(det.missing_time_in) ? det.missing_time_in : []).filter(Boolean);
  if (noTimeIn.length) reasons.push({ code: 'time_in', text: 'No time in — set the day’s status', dates: noTimeIn });
  const [leaves] = await pool.query("SELECT DATE_FORMAT(start_date,'%Y-%m-%d') AS start_date FROM leave_requests WHERE employee_id = ? AND LOWER(TRIM(status)) = 'pending' AND start_date <= ? AND end_date >= ? ORDER BY start_date", [det.employee_id, det.period_end, det.period_start]);
  if (leaves.length) reasons.push({ code: 'leave', text: 'Leave request to decide', dates: leaves.map((row) => row.start_date) });
  return reasons;
}

// The next payroll whose payslips are still to go out (on its payday, from 12 noon), from the company's calendar:
// { month, period, cutoff_end, creates_on (= its payday), payday }
async function nextPayroll(pool, today) {
  const hour = manilaClock(nowOf()).hour;
  let dates = [];
  try { [dates] = await pool.query('SELECT employee_id, month, period, cutoff, release_date FROM payroll_dates WHERE employee_id = 0'); }
  catch (error) { if (!error || error.code !== 'ER_NO_SUCH_TABLE') throw error; }
  dates = dates.filter((row) => YMD.test(String(row.cutoff)) && YMD.test(String(row.release_date)));
  // (a payday the admin moved - released early or late - is the payday; owner 2026-11-10, "add a option like a early release of payroll and late release of payroll")
  dates = dates.concat(await require('./payroll-dates').paydayRows(pool));
  const [year, month] = today.split('-').map(Number);
  for (let step = -1; step < 3; step++) { // (from last month: its 30th payroll may be paid in this month)
    const first = new Date(Date.UTC(year, month - 1 + step, 1)), y = first.getUTCFullYear(), m = first.getUTCMonth() + 1;
    const periods = schedule(y, m, dates);
    for (let p = 0; p < 2; p++) {
      const end = periods[p].end.toISOString().slice(0, 10), pay = periods[p].release.toISOString().slice(0, 10);
      if (pay > today || (pay === today && hour < START_HOUR)) return { month: first.toISOString().slice(0, 7), period: p + 1, cutoff_end: end, creates_on: pay, payday: pay };
    }
  }
  return null;
}

let running = null, lastRun = null;
// One pass over every set-up employee and the payrolls of this month and last month. Returns { created, waiting }.
function runOnce(getPool, payslips) {
  if (running) return running;
  running = (async () => {
    const pool = getPool();
    if (!pool) return { created: 0, waiting: 0 };
    const settings = await ensure(pool);
    lastRun = new Date();
    if (!settings.enabled) return { created: 0, waiting: 0 };
    await payslips.ready();
    await paySetup.ensureTable(pool);
    const now = nowOf(), clock = manilaClock(now), today = clock.day;
    const [y, m] = today.split('-').map(Number), months = [new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7), today.slice(0, 7)];
    // a payslip that exists now (HR made it, or it was created) is no longer waiting
    await pool.query("DELETE l FROM payroll_auto_log l JOIN employee_payslips p ON p.employee_id = l.employee_id AND p.month = l.month AND p.period = l.period WHERE l.state = 'waiting'");
    // ...and one it created that HR has since removed is no longer "created"
    await pool.query("DELETE l FROM payroll_auto_log l LEFT JOIN employee_payslips p ON p.employee_id = l.employee_id AND p.month = l.month AND p.period = l.period WHERE l.state = 'created' AND p.employee_id IS NULL");
    const [people] = await pool.query("SELECT u.id, u.full_name, u.username, s.employee_id, s.items, s.custom, s.updated_by_name, s.updated_at FROM users u JOIN pay_setup s ON s.employee_id = u.id WHERE u.role <> 'admin'");
    // someone no longer set up is no longer waiting either
    await pool.query("DELETE FROM payroll_auto_log WHERE state = 'waiting' AND employee_id NOT IN (SELECT employee_id FROM pay_setup)");
    const [slips] = await pool.query('SELECT employee_id, month, period FROM employee_payslips WHERE month IN (?)', [months]);
    const have = new Set(slips.map((row) => `${row.employee_id}|${row.month}|${row.period}`));
    // A payslip HR removed is not made again by itself (owner's choice, 2026-10-09: "No, wait for HR"): HR fixes what was
    // wrong, then creates it again ("Create now"). Until then it shows as waiting, and says why.
    let removed = new Set();
    try { const [gone] = await pool.query('SELECT DISTINCT employee_id, month, period FROM removed_payslips WHERE restored_at IS NULL AND month IN (?)', [months]); removed = new Set(gone.map((row) => `${row.employee_id}|${row.month}|${row.period}`)); }
    catch (error) { if (!error || error.code !== 'ER_NO_SUCH_TABLE') throw error; }
    let created = 0, waiting = 0;
    for (const person of people) {
      for (const month of months) {
        for (const period of [1, 2]) {
          if (have.has(`${person.id}|${month}|${period}`)) continue;
          const det = await detectForEmployee(pool, person.id, month, period, now);
          const at = [person.id, month, period], stop = () => pool.query("DELETE FROM payroll_auto_log WHERE employee_id = ? AND month = ? AND period = ? AND state = 'waiting'", at);
          if (!det || !YMD.test(String(det.period_end))) continue;
          if (det.period_end < settings.since) continue;                                  // a payroll from before it was switched on
          if (!det.complete || today <= det.period_end) continue;                         // the cutoff is not over
          // (sent on its payday from 12 noon - owner 2026-11-10: "what i want it will be send on nov 13 the same day of payday" (after "every 12pm not am"))
          const payday = YMD.test(String(det.release_date)) ? String(det.release_date) : nextDay(det.period_end);
          const sendNow = today > payday || (today === payday && clock.hour >= START_HOUR);
          if (!(Number(det.workdays) > 0)) { await stop(); continue; }                    // not with the company in this cutoff
          const reasons = await unsettled(pool, det);
          if (removed.has(`${person.id}|${month}|${period}`)) reasons.push({ code: 'removed', text: 'Payslip removed by an admin — create it again when ready', dates: [] });
          // (the check before it reaches the employee, 2026-10-15 - payroll-check.js: a payslip that looks unusual, like
          // take-home pay far from the same cutoff last month, waits for HR too, with the reason)
          const slip = reasons.length ? null : buildPayslip(det, paySetup.shape(person), month, period);
          if (slip) reasons.push(...await payrollCheck.checkPayslip(pool, slip, Number(det.present_days) || 0));
          if (!reasons.length) {
            if (!sendNow) { await stop(); continue; }                                     // nothing open: it goes out on the payday, at noon
            const saved = await payslips.save(slip);
            if (saved.status === 200 && saved.body && saved.body.created) {
              await pool.query("INSERT INTO payroll_auto_log (employee_id, month, period, state, reasons, cutoff_end, payday) VALUES (?, ?, ?, 'created', NULL, ?, ?) ON DUPLICATE KEY UPDATE state = 'created', reasons = NULL, cutoff_end = VALUES(cutoff_end), payday = VALUES(payday)", [...at, det.period_end, det.release_date]);
              created++;
              continue;
            }
            if (saved.status === 200) { await stop(); continue; }                         // a payslip was saved meanwhile: it stands
            reasons.push({ code: 'error', text: 'Could not be created automatically: ' + String((saved.body && saved.body.message) || 'the payslip was refused').slice(0, 200), dates: [] });
          }
          const text = JSON.stringify(reasons);
          // (updated_at moves only when the reasons change, so the notice is new again only then)
          await pool.query("INSERT INTO payroll_auto_log (employee_id, month, period, state, reasons, cutoff_end, payday) VALUES (?, ?, ?, 'waiting', ?, ?, ?) ON DUPLICATE KEY UPDATE updated_at = IF(state = 'waiting' AND reasons <=> VALUES(reasons), updated_at, CURRENT_TIMESTAMP), state = 'waiting', reasons = VALUES(reasons), cutoff_end = VALUES(cutoff_end), payday = VALUES(payday)", [...at, text, det.period_end, det.release_date]);
          waiting++;
        }
      }
    }
    return { created, waiting };
  })().finally(() => { running = null; });
  return running;
}

// a payslip that exists now (HR made it by hand, or it was created) is no longer waiting
const tidy = (pool) => pool.query("DELETE l FROM payroll_auto_log l JOIN employee_payslips p ON p.employee_id = l.employee_id AND p.month = l.month AND p.period = l.period WHERE l.state = 'waiting'")
  .then(() => pool.query("DELETE l FROM payroll_auto_log l LEFT JOIN employee_payslips p ON p.employee_id = l.employee_id AND p.month = l.month AND p.period = l.period WHERE l.state = 'created' AND p.employee_id IS NULL"))
  .catch((error) => { if (!error || error.code !== 'ER_NO_SUCH_TABLE') throw error; });

// The payrolls the automation has dealt with lately: [{ month, period, cutoff_end, payday, created: [...], waiting: [...] }]
async function payrollsOf(pool) {
  await tidy(pool);
  const today = manilaClock(nowOf()).day, [y, m] = today.split('-').map(Number);
  const months = [new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7), today.slice(0, 7)];
  const [rows] = await pool.query('SELECT l.employee_id, l.month, l.period, l.state, l.reasons, l.cutoff_end, l.payday, l.updated_at, u.full_name, u.username FROM payroll_auto_log l JOIN users u ON u.id = l.employee_id WHERE l.month IN (?) ORDER BY l.month DESC, l.period DESC, u.full_name', [months]);
  const groups = new Map();
  rows.forEach((row) => {
    const key = row.month + '|' + row.period;
    if (!groups.has(key)) groups.set(key, { month: row.month, period: Number(row.period), name: payrollName(row.period), month_name: monthName(row.month), cutoff_end: row.cutoff_end, payday: row.payday, payday_reached: !!row.payday && today >= row.payday, created: [], waiting: [] });
    const group = groups.get(key);
    let reasons = [];
    try { reasons = JSON.parse(row.reasons) || []; } catch { reasons = []; }
    if (row.state === 'created') group.created.push({ employee_id: row.employee_id, name: nameOf(row), at: row.updated_at });
    else group.waiting.push({ employee_id: row.employee_id, name: nameOf(row), reasons: Array.isArray(reasons) ? reasons : [], at: row.updated_at });
  });
  return [...groups.values()];
}

async function summary(pool) {
  const settings = await ensure(pool);
  await paySetup.ensureTable(pool);
  const today = manilaClock(nowOf()).day;
  const [[count]] = await pool.query("SELECT COUNT(*) AS employees, SUM(s.employee_id IS NOT NULL AND u.salary_per_day > 0) AS set_up FROM users u LEFT JOIN pay_setup s ON s.employee_id = u.id WHERE u.role <> 'admin'");
  return { ...settings, today, last_run: lastRun, start_hour: START_HOUR, employees: Number(count.employees) || 0, set_up: Number(count.set_up) || 0, next: await nextPayroll(pool, today), payrolls: settings.enabled ? await payrollsOf(pool) : [] };
}

const reasonText = (reason) => reason.text + (reason.dates && reason.dates.length ? ' (' + reason.dates.slice(0, 3).map(shortDay).join(', ') + (reason.dates.length > 3 ? ', …' : '') + ')' : '');
// HR's bell: what was created by itself, and who is waiting and why (a reminder from payday on). Each notice names its
// lasting parts (notifications.js, owner 2026-11-20: "only 1 time the notification"): one alert per payroll for what was
// created (later payslips only update its words); for who is waiting, one alert per person and one when the payday is
// reached - an admin settling some of them, or a reason that changes, does not make it new again.
async function notices(pool) {
  const out = [];
  let settings;
  try { settings = await ensure(pool); } catch { return out; }
  if (!settings.enabled) return out;
  for (const group of await payrollsOf(pool)) {
    const label = `${group.name} · ${group.month_name}`, latest = (list) => list.reduce((max, row) => Math.max(max, new Date(row.at).getTime() || 0), 0);
    if (group.created.length) {
      const names = group.created.map((row) => row.name);
      out.push({ key: `auto-payroll-created-${group.month}-${group.period}-${group.created.length}`, parts: [`auto-payroll-created-${group.month}-${group.period}`], title: 'Payslips created automatically', content: `${label} · ${group.created.length} ${group.created.length === 1 ? 'payslip' : 'payslips'}: ${names.slice(0, 6).join(', ')}${names.length > 6 ? ' and ' + (names.length - 6) + ' more' : ''}`, meta: 'Payroll', href: '/admin-payroll.html', date: latest(group.created) });
    }
    if (group.waiting.length) {
      const content = `${label} · ` + group.waiting.map((row) => `${row.name}: ${row.reasons.map(reasonText).join('; ')}`).join(' · ');
      const mark = crypto.createHash('sha1').update(content + (group.payday_reached ? '|payday' : '')).digest('hex').slice(0, 10);
      out.push({ key: `auto-payroll-waiting-${group.month}-${group.period}-${mark}`, parts: [...group.waiting.map((row) => `auto-payroll-waiting-${group.month}-${group.period}-${row.employee_id}`), ...(group.payday_reached ? [`auto-payroll-waiting-${group.month}-${group.period}-payday`] : [])], title: group.payday_reached ? 'Payday reached: payslips still waiting for an admin' : 'Payslips waiting for an admin', content, meta: 'Payroll', href: '/admin-payroll.html#auto-payroll', date: Math.max(latest(group.waiting), group.payday_reached ? Date.parse(group.payday + 'T00:00:00+08:00') || 0 : 0) });
    }
  }
  return out;
}

function registerAutoPayroll(app, getPool, payslips) {
  const start = (req, res) => {
    const user = identity(req);
    if (!user || user.role !== 'admin') { res.status(403).json({ message: 'Sign in as an admin to open the automatic payroll.' }); return null; }
    const pool = getPool();
    if (!pool) { res.status(503).json({ message: 'The automatic payroll is unavailable. Connect the database and try again.' }); return null; }
    return { user, pool };
  };
  const fail = (res, error) => { console.error('Automatic payroll:', error.message); res.status(503).json({ message: 'The automatic payroll could not be reached. Check the database connection.' }); };

  app.get('/api/auto-payroll', async (req, res) => {
    const ctx = start(req, res); if (!ctx) return;
    try { res.set('Cache-Control', 'no-store').json(await summary(ctx.pool)); } catch (error) { fail(res, error); }
  });
  // HR switches it on or off: { enabled }. Switched on, it starts with the cutoffs that end from today on.
  app.put('/api/auto-payroll', async (req, res) => {
    const ctx = start(req, res); if (!ctx) return;
    const { enabled } = req.body || {};
    if (typeof enabled !== 'boolean') return res.status(400).json({ message: 'Choose on or off.' });
    try {
      const before = await ensure(ctx.pool), who = String(ctx.user.name || 'admin').slice(0, 120);
      if (enabled && !before.enabled) await ctx.pool.query('UPDATE payroll_automation SET enabled = 1, since = ?, updated_by_name = ? WHERE id = 1', [manilaClock(nowOf()).day, who]);
      else if (!enabled && before.enabled) {
        await ctx.pool.query('UPDATE payroll_automation SET enabled = 0, updated_by_name = ? WHERE id = 1', [who]);
        await ctx.pool.query("DELETE FROM payroll_auto_log WHERE state = 'waiting'");
      }
      if (enabled) await runOnce(getPool, payslips);
      res.json(await summary(ctx.pool));
    } catch (error) { fail(res, error); }
  });
  // "Check now"
  app.post('/api/auto-payroll/run', async (req, res) => {
    const ctx = start(req, res); if (!ctx) return;
    try {
      if (req.body && typeof req.body.now === 'string') clock.setTestClock(req.body.now);
      const result = await runOnce(getPool, payslips);
      res.json({ ...(await summary(ctx.pool)), ran: result });
    } catch (error) { fail(res, error); }
  });

  // a payslip HR removes: looked at again at once, so it shows as waiting for HR right away (and is not made again)
  if (payslips && typeof payslips.onRemove === 'function') payslips.onRemove(() => runOnce(getPool, payslips));

  // by itself: shortly after the server starts, then every few minutes (AUTO_PAYROLL=off keeps a test copy still)
  if (process.env.AUTO_PAYROLL !== 'off') {
    const tick = () => runOnce(getPool, payslips).then((result) => { if (result && result.created) console.log(`Automatic payroll: ${result.created} ${result.created === 1 ? 'payslip' : 'payslips'} created.`); }).catch((error) => console.error('Automatic payroll:', error.message));
    setTimeout(tick, 30000).unref();
    setInterval(tick, EVERY_MS).unref();
  }
}

module.exports = { registerAutoPayroll, buildPayslip, notices, runOnce };
