// The check before a payslip reaches the employee (owner asked 2026-10-15: "number 6, our program dont have that ... do all
// you think is the best"). A payslip is compared with that employee's earlier payslips and with common sense, and what
// looks unusual is named in plain words, as a reason in the same shape as the automatic payroll's: { code, text, dates }.
// - The automatic payroll (auto-payroll.js) does not create a payslip with a reason: it waits for HR, like a payslip with
//   a Time In still missing, and HR creates it after checking.
// - The payslip editor (Pay setup's Manual "Create" opens it) and its "Apply to others" window (public/payslips.js) ask
//   POST /api/payroll-check before they save; HR sees the reasons and presses Save again to save anyway.
// Nothing is changed by a check; it only reads.
const { identity } = require('./notifications');
const { thirteenthIn } = require('./thirteenth-month');

// What counts as unusual. HR can change these numbers.
const CHANGE_LIMIT = 0.3;          // take-home pay 30% higher or lower than the comparable earlier payslip
const OVERTIME_HOURS_LIMIT = 20;   // more approved overtime than this in one cutoff
const EARNINGS = ['basic', 'allowance', 'transport_allowance', 'medical_allowance', 'overtime', 'night_diff', 'excess_pay', 'holiday_regular_pay', 'holiday_special_pay'];
const CONTRIBUTIONS = [['sss', 'SSS'], ['philhealth', 'PhilHealth'], ['pagibig', 'Pag-IBIG']];

const number = (value) => { const n = Number(value); return Number.isFinite(n) ? n : 0; };
const cents = (value) => Math.round(number(value) * 100);
const peso = (value) => '₱' + (cents(value) / 100).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const monthName = (month) => { const d = new Date(String(month) + '-01T00:00:00Z'); return isNaN(d) ? String(month) : d.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', year: 'numeric' }); }; // "September 2026"
// what a payslip adds up to: earnings (custom pay included) minus the total deductions, in pesos
function earningsOf(slip) {
  const custom = slip.custom_pay !== undefined && slip.custom_pay !== null ? cents(slip.custom_pay)
    : (Array.isArray(slip.custom_items) ? slip.custom_items : []).reduce((sum, item) => sum + (item && item.kind === 'add' ? cents(item.amount) : 0), 0);
  return (EARNINGS.reduce((sum, key) => sum + cents(slip[key]), 0) + custom) / 100;
}
const takeHomeOf = (slip) => (Math.round(earningsOf(slip) * 100) - cents(slip.deductions)) / 100;
const detailOf = (slip) => { const d = slip.attendance_detail; if (d && typeof d === 'object') return d; try { return JSON.parse(d) || {}; } catch { return {}; } };

// The employee's earlier payslip to compare with: the same cutoff of an earlier month (its contributions and loans follow
// the same schedule), or else the most recent one before it
async function earlierPayslip(pool, employeeId, month, period) {
  const [rows] = await pool.query('SELECT * FROM employee_payslips WHERE employee_id = ? AND (month < ? OR (month = ? AND period < ?)) ORDER BY month DESC, period DESC LIMIT 4', [employeeId, month, month, period]);
  return rows.find((row) => Number(row.period) === Number(period)) || rows[0] || null;
}

// The reasons a payslip looks unusual ([] when it looks normal). `presentDays`: days the employee was present in the
// cutoff when known (null when not).
function concernsOf(slip, earlier, presentDays) {
  const reasons = [], add = (code, text) => reasons.push({ code, text, dates: [] });
  const earned = earningsOf(slip), takeHome = takeHomeOf(slip), worked = presentDays === null ? null : number(presentDays);
  if (takeHome < 0) add('pay_negative', `Deductions (${peso(slip.deductions)}) are larger than the earnings (${peso(earned)})`);
  else if (cents(takeHome) === 0 && worked !== null && worked > 0) add('pay_zero', `Take-home pay is ${peso(0)} although they were present ${worked} ${worked === 1 ? 'day' : 'days'}`);
  if (earlier) {
    // (the 13th month pay is left out of the comparison: it comes once a year, so the December 15th payslip would always
    // look far higher - thirteenth-month.js, 2026-12-02)
    const yearly = thirteenthIn(slip) + thirteenthIn(earlier), usual = (cents(takeHome) - cents(thirteenthIn(slip))) / 100;
    const before = (cents(takeHomeOf(earlier)) - cents(thirteenthIn(earlier))) / 100, same = Number(earlier.period) === Number(slip.period);
    if (before > 0 && usual > 0 && Math.abs(usual - before) / before >= CHANGE_LIMIT) {
      const pct = Math.floor(Math.abs(usual - before) / before * 100); // down, so ₱100 after ₱26,911.75 is "99% lower", not "100%" (which reads as ₱0)
      add('pay_change', `Take-home pay${yearly > 0 ? ' (without the 13th month pay)' : ''} is ${pct}% ${usual > before ? 'higher' : 'lower'} than ${same ? 'the same cutoff of ' + monthName(earlier.month) : 'the last payslip'} (${peso(before)} → ${peso(usual)})`);
    }
    if (same && (worked === null || worked > 0)) {
      for (const [key, name] of CONTRIBUTIONS) {
        if (cents(earlier[key]) > 0 && cents(slip[key]) === 0) add('contribution', `${name} was deducted in ${monthName(earlier.month)} (${peso(earlier[key])}) but not this time`);
      }
    }
  }
  const overtime = number(slip.overtime_hours);
  if (overtime > OVERTIME_HOURS_LIMIT) add('overtime_high', `Overtime is unusually high (${overtime} hours)`);
  return reasons;
}

// One payslip, with its earlier one read from the database
async function checkPayslip(pool, slip, presentDays) {
  const earlier = await earlierPayslip(pool, Number(slip.employee_id), String(slip.month), Number(slip.period));
  const known = presentDays !== undefined && presentDays !== null ? presentDays : detailOf(slip).present_days;
  return concernsOf(slip, earlier, known === undefined || known === null || known === '' ? null : known);
}

// POST /api/payroll-check { payslips: [payslip, ...] } -> { results: [{ employee_id, month, period, concerns }] }
// (admins only; up to 500 payslips; the payslips are not saved)
function registerPayrollCheck(app, getPool) {
  app.post('/api/payroll-check', async (req, res) => {
    const user = identity(req);
    if (!user || user.role !== 'admin') return res.status(403).json({ message: 'Sign in as an admin to check payslips.' });
    const pool = getPool();
    if (!pool) return res.status(503).json({ message: 'The database is not available. Check the server.' });
    const slips = req.body && Array.isArray(req.body.payslips) ? req.body.payslips : null;
    if (!slips || !slips.length || slips.length > 500) return res.status(400).json({ message: 'Send the payslips to check (1 to 500).' });
    if (slips.some((s) => !s || !(Number(s.employee_id) > 0) || !/^\d{4}-\d{2}$/.test(String(s.month)) || ![1, 2].includes(Number(s.period)))) return res.status(400).json({ message: 'Each payslip needs an employee, a month and a cutoff.' });
    try {
      const results = [];
      for (const slip of slips) results.push({ employee_id: Number(slip.employee_id), month: slip.month, period: Number(slip.period), concerns: await checkPayslip(pool, slip) });
      res.set('Cache-Control', 'no-store').json({ results });
    } catch (error) {
      console.error('[payroll-check]', error.message);
      res.status(500).json({ message: 'The payslips could not be checked. Try again.' });
    }
  });
}

module.exports = { registerPayrollCheck, checkPayslip, concernsOf, earningsOf, takeHomeOf, CHANGE_LIMIT, OVERTIME_HOURS_LIMIT };
