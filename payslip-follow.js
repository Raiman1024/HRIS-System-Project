// Payslips that follow attendance (owner's request, 2026-10-09: a payslip counts only the days that have happened, and
// "if the employee is absent then it will be automatically change").
// A payslip made before its cutoff is over is "open": it pays the days counted so far. Until the cutoff is final it keeps
// itself up to date here - a day worked adds a day of basic pay, an absence or a late is deducted, a Saturday is added
// or dropped by the Monday / Friday rule, approved overtime and a holiday that has come are added.
// Only the parts that were worked out from attendance when the payslip was saved follow it (attendance_detail.follow,
// set by the payslip screens): an amount HR typed by hand is never touched, and nothing else on the payslip moves.
// The day after the cutoff ends it is brought up to date one last time and closed (open: false); from then on it is an
// ordinary saved payslip, as before. A payslip made after its cutoff was never open.
// When: a moment after attendance, leave, overtime or a pay date changes, every five minutes, and shortly after a start.
const { detectForEmployee, neverPresent, customForPayslip, mealDays } = require('./payslip-attendance');
const { identity, broadcastUpdate } = require('./notifications');
const clock = require('./clock');
const paySetup = require('./pay-setup');

const EVERY_MS = 5 * 60 * 1000;
// the pay setup's items a payslip can take (as the automatic payroll fills them: auto-payroll.js)
const ALLOWANCES = ['transport_allowance', 'medical_allowance'], CONTRIB = ['sss', 'philhealth', 'pagibig'], ER_TIMES = { sss: 2, philhealth: 1, pagibig: 1 };
const LOANS = ['salary_loan', 'calamity_loan', 'pagibig_salary_loan', 'pagibig_calamity_loan', 'company_loan', 'cash_advance'];
const WATCHED = /^\/api\/(attendance|leave|overtime|payroll-dates|employees|holidays|late-rule|work-schedule)(\/|$|-)/; // what can change an open payslip (late-rule: the admin's late deduction rule; work-schedule: the admin's Saturday and hours, 2026-12-09)
const cents = (value) => Math.round(Number(((Number(value) || 0) * 100).toPrecision(15)));
const pesos = (value) => Math.round(Number(((Number(value) || 0) * 100).toPrecision(15))) / 100;
const list = (value) => (Array.isArray(value) ? value : []);
// the same value whatever order its keys were written in
const stable = (value) => (Array.isArray(value) ? value.map(stable) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, stable(value[key])])) : value);
const sameJson = (a, b) => JSON.stringify(stable(a)) === JSON.stringify(stable(b));
const parse = (text) => { if (text && typeof text === 'object') return text; try { const value = JSON.parse(text); return value && typeof value === 'object' && !Array.isArray(value) ? value : null; } catch { return null; } };

// What an open payslip should hold now: {set: the columns that change, detail: its attendance detail}, or null when the
// attendance check has nothing to go on (no daily rate).
// setup: the employee's pay setup, given when the payslip follows 'setup' - it was made while the employee had not been
// present on any day of the cutoff, so it took nothing from the pay setup (owner's rule, 2026-10-13). Once a day is worked
// the setup's items are put on it: only where the payslip still has none, so an amount HR typed by hand stays.
function upToDate(row, detail, det, setup) {
  if (!det || det.rate_missing) return null;
  const follow = new Set(list(detail.follow)), rate = Number(det.daily_rate), next = {};
  if (follow.has('basic')) next.basic = pesos(rate * Number(det.pay_days));
  if (follow.has('absent')) { next.absent_days = Number(det.absent.days) || 0; next.absent_deduction = Number(det.deductions.absent) || 0; }
  if (follow.has('late')) { next.late_count = Number(det.late.count) || 0; next.late_minutes = Number(det.late.minutes) || 0; next.late_deduction = Number(det.deductions.late) || 0; }
  next.leave_days = Number(det.leave.days) || 0;
  next.undertime_days = Number(det.undertime.count) || 0;
  if (follow.has('overtime')) { const hours = Number(det.overtime && det.overtime.approved_hours) || 0; next.overtime_hours = hours > 0 ? hours : null; next.overtime = hours > 0 ? pesos(hours * (rate / 8) * 1.25) : 0; }
  if (follow.has('holiday')) for (const type of ['regular', 'special']) {
    const days = list(det.holidays).filter((h) => h && h.date && !h.upcoming && (h.type === 'regular' ? 'regular' : 'special') === type).length;
    next[`holiday_${type}_days`] = days > 0 ? days : null;
    next[`holiday_${type}_pay`] = pesos(days * rate);
  }
  if (follow.has('basic') || follow.has('absent') || follow.has('late')) next.daily_rate = rate;
  let added = 0, customNow = null;
  if (follow.has('setup') && !neverPresent(det)) {
    follow.delete('setup');
    if (setup && setup.items) {
      const i = Number(row.period) - 1, of = (key) => Number((setup.items[key] || [])[i]) || 0;
      for (const key of ALLOWANCES) if (!cents(row[key]) && of(key) > 0) next[key] = of(key);
      for (const key of CONTRIB) {
        if (!cents(row[key]) && of(key) > 0) { next[key] = of(key); added += cents(of(key)); }
        const company = setup.company_typed === false ? pesos(of(key) * ER_TIMES[key]) : of(key + '_er');
        if (!cents(row[key + '_er']) && company > 0) next[key + '_er'] = company;
      }
      for (const key of LOANS) if (row[key] == null && of(key) > 0) { next[key] = of(key); added += cents(of(key)); }
      // the employee's custom items of this payroll that the payslip does not have yet
      let have = [];
      try { const kept = typeof row.custom_items === 'string' ? JSON.parse(row.custom_items) : row.custom_items; if (Array.isArray(kept)) have = kept; } catch { have = []; }
      const names = new Set(have.map((item) => String(item && item.name).toLowerCase()));
      const more = list(setup.custom).map((item) => customForPayslip(item, (item.amounts || [])[i], det)).filter((item) => item.amount > 0 && !names.has(String(item.name).toLowerCase()));
      if (more.length) {
        const all = [...have, ...more];
        customNow = JSON.stringify(all);
        next.custom_pay = all.reduce((sum, item) => sum + (item.kind === 'add' ? cents(item.amount) : 0), 0) / 100;
        next.custom_deduction = all.reduce((sum, item) => sum + (item.kind === 'deduct' ? cents(item.amount) : 0), 0) / 100;
        added += more.reduce((sum, item) => sum + (item.kind === 'deduct' ? cents(item.amount) : 0), 0);
      }
    }
  }
  // the Meal paid per day (owner, 2026-11-09 - part 2): a custom item that still carries per_day follows the days worked
  // (one HR typed another amount over has no per_day any more, so it stays as typed). Never present: no meal.
  {
    let items = null;
    try { const kept = customNow !== null ? JSON.parse(customNow) : typeof row.custom_items === 'string' ? JSON.parse(row.custom_items) : row.custom_items; if (Array.isArray(kept)) items = kept; } catch { items = null; }
    if (items && items.some((item) => item && Number(item.per_day) > 0)) {
      const days = neverPresent(det) ? 0 : mealDays(det);
      let changed = false;
      const now = items.map((item) => {
        if (!item || !(Number(item.per_day) > 0)) return item;
        const amount = pesos(Number(item.per_day) * days);
        if (cents(amount) === cents(item.amount) && Number(item.days) === days) return item;
        changed = true;
        if (item.kind === 'deduct') added += cents(amount) - cents(item.amount);
        return { ...item, amount, days };
      });
      if (changed) {
        customNow = JSON.stringify(now);
        next.custom_pay = now.reduce((sum, item) => sum + (item && item.kind === 'add' ? cents(item.amount) : 0), 0) / 100;
        next.custom_deduction = now.reduce((sum, item) => sum + (item && item.kind === 'deduct' ? cents(item.amount) : 0), 0) / 100;
      }
    }
  }
  // total deductions move by what the followed deductions moved, and by the deductions that were just put on
  const moved = (follow.has('absent') ? cents(next.absent_deduction) - cents(row.absent_deduction) : 0) + (follow.has('late') ? cents(next.late_deduction) - cents(row.late_deduction) : 0) + added;
  if (moved) next.deductions = (cents(row.deductions) + moved) / 100;
  const set = {};
  if (customNow !== null) set.custom_items = customNow;
  for (const [key, value] of Object.entries(next)) {
    const had = row[key];
    const same = value == null ? had == null : had != null && (key.endsWith('_days') || key.endsWith('_hours') || key.endsWith('_count') || key.endsWith('_minutes') ? Number(had) === Number(value) : cents(had) === cents(value));
    if (!same) set[key] = value;
  }
  let fresh = { period_start: det.period_start, period_end: det.period_end, absent: follow.has('absent') ? list(det.absent.dates) : list(detail.absent), late: follow.has('late') ? list(det.late.dates) : list(detail.late),
    undertime: list(det.undertime.dates), leave: list(det.leave.dates), holidays: list(det.holidays), missing_time_in: list(det.missing_time_in), present_days: Number(det.present_days) || 0,
    saturdays: list(det.rest_days && det.rest_days.dates), pay_days: Number(det.pay_days) || 0, open: det.final !== true, follow: [...follow], counted_through: det.counted_through || null };
  if (JSON.stringify(fresh).length > 20000) fresh = { period_start: fresh.period_start, period_end: fresh.period_end, absent: fresh.absent, late: fresh.late, present_days: fresh.present_days, saturdays: fresh.saturdays, pay_days: fresh.pay_days, open: fresh.open, follow: fresh.follow, counted_through: fresh.counted_through };
  return { set, detail: fresh };
}

// Every open payslip, brought up to date. Returns {checked, updated, closed}.
async function runOnce(getPool) {
  const pool = getPool();
  const done = { checked: 0, updated: 0, closed: 0 };
  if (!pool) return done;
  let rows;
  try { [rows] = await pool.query("SELECT * FROM employee_payslips WHERE attendance_detail LIKE '%\"open\":true%'"); }
  catch (error) { if (error && (error.code === 'ER_NO_SUCH_TABLE' || error.code === 'ER_BAD_FIELD_ERROR')) return done; throw error; }
  for (const row of rows) {
    const detail = parse(row.attendance_detail);
    if (!detail || detail.open !== true) continue;
    done.checked += 1;
    let det;
    try { det = await detectForEmployee(pool, row.employee_id, row.month, Number(row.period), clock.now()); }
    catch (error) { console.warn('[payslips] an open payslip could not be checked:', error.message); continue; }
    if (!det) { // the employee is gone: nothing to follow any more
      await pool.query('UPDATE employee_payslips SET attendance_detail = ? WHERE employee_id = ? AND month = ? AND period = ?', [JSON.stringify({ ...detail, open: false }), row.employee_id, row.month, row.period]);
      done.closed += 1; continue;
    }
    // (the pay setup is read only for a payslip that waits for its pay items and whose employee now has a day present)
    let setup = null;
    if (list(detail.follow).includes('setup') && !neverPresent(det)) {
      try { await paySetup.ensureTable(pool); const [[kept]] = await pool.query('SELECT employee_id, items, custom, updated_by_name, updated_at FROM pay_setup WHERE employee_id = ?', [row.employee_id]); setup = kept ? paySetup.shape(kept) : null; }
      catch (error) { console.warn('[payslips] the pay setup of an open payslip could not be read:', error.message); continue; }
    }
    const now = upToDate(row, detail, det, setup);
    if (!now) continue;
    const amounts = Object.keys(now.set).length > 0;
    if (!amounts && sameJson(now.detail, detail)) continue;
    const columns = { ...now.set, attendance_detail: JSON.stringify(now.detail) };
    // (a change of the dates alone - nothing the employee is paid - does not count as a new payslip: its time stays)
    const sql = `UPDATE employee_payslips SET ${Object.keys(columns).map((key) => `\`${key}\` = ?`).join(', ')}${amounts ? '' : ', updated_at = updated_at'} WHERE employee_id = ? AND month = ? AND period = ?`;
    await pool.query(sql, [...Object.values(columns), row.employee_id, row.month, row.period]);
    if (amounts) done.updated += 1;
    if (now.detail.open === false) done.closed += 1;
  }
  return done;
}

function registerPayslipFollow(app, getPool) {
  let running = null, again = false, timer = null;
  const run = () => {
    if (running) { again = true; return running; }
    running = runOnce(getPool)
      .then((done) => { if (done.updated || done.closed) { console.log(`[payslips] open payslips: ${done.checked} checked, ${done.updated} updated, ${done.closed} closed`); broadcastUpdate(); } return done; })
      .catch((error) => { console.warn('[payslips] open payslips could not be brought up to date:', error.message); return { checked: 0, updated: 0, closed: 0, error: error.message }; })
      .finally(() => { running = null; if (again) { again = false; soon(); } });
    return running;
  };
  // (10 s after the last change, not 0.8 s: in the Time In rush each check told every open page to reload, 2026-10-15)
  const soon = () => { clearTimeout(timer); timer = setTimeout(run, 10000); if (timer.unref) timer.unref(); };
  // attendance, leave, overtime, a pay date or a daily rate changed: look again a moment later
  app.use((req, res, next) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && WATCHED.test(req.path)) res.once('finish', () => { if (res.statusCode < 400) soon(); });
    next();
  });
  // HR (or a test, which can also set the clock on a test copy of the server) asks for it now
  app.post('/api/payslips/follow/run', async (req, res) => {
    const user = identity(req);
    if (!user || user.role !== 'admin') return res.status(403).json({ message: 'Sign in as an admin.' });
    if (req.body && typeof req.body.now === 'string') clock.setTestClock(req.body.now);
    res.json(await run());
  });
  if (process.env.AUTO_PAYROLL !== 'off') {
    setTimeout(run, 15000).unref();
    setInterval(run, EVERY_MS).unref();
  }
  return { run };
}

module.exports = { registerPayslipFollow, upToDate, runOnce };
