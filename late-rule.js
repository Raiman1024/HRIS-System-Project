'use strict';
// The late deduction rule (owner, 2026-11-13: "add a option that admin can adjust the late fee"; chose "Admin picks the
// rule", for everyone at once). One company-wide setting:
//   pay         by pay, as before: each late minute costs the daily rate / the paid minutes of that day (540 from Sep 28, 2026)
//   per_minute  a fixed amount for each late minute
//   per_late    a fixed amount for each late day (a day with minutes past the grace period; an admin "Late" with the
//               Time In on time, or with no Time In, still costs nothing)
//   brackets    custom (owner, same day: "can you add a custom on the late deduction"; chose "Brackets by minutes"): an
//               amount for each late day by how late it was - e.g. 1-15 min P20, 16-30 min P50, 31 min or more P100.
//               Each bracket ends at up_to minutes; the next starts one minute later; the last has no end. The minutes are
//               the day's late minutes as always (from 8:10 since Nov 12, 2026: 8:12 = 2 min - work-schedule.js
//               lateMinutes); a day with 0 minutes still costs nothing.
// Only the amount changes: when a day is late (8:10 on time, 8:11 late from 8:00) stays as public/work-schedule.js says.
// Payslips worked out from attendance follow the rule - the automatic payroll, the ones made by hand, an open payslip as
// its days pass; a final payslip and an amount typed by hand never change. Until an admin saves a rule it is 'pay', so
// every amount stays exactly as it was. With no daily rate nothing is worked out, whatever the rule (as before).
//
//   table payroll_settings (setting_key, setting_value: JSON text, updated_by, updated_by_name, updated_at)
//         made on the first save; the late rule is the row 'late_rule': { "mode": ..., "amount": ..., "brackets"?: [...] }
//   GET /api/late-rule   admin: { mode, amount, brackets?, updated_by_name, updated_at }
//   PUT /api/late-rule   admin: { mode: 'pay' | 'per_minute' | 'per_late' | 'brackets', amount, brackets } - amount (pesos,
//                        2 decimals at most, 0.01 to 100,000) only for per_minute / per_late; brackets only for brackets:
//                        [{ up_to: whole minutes (none on the last), amount: 0 to 100,000 }], 1 to 10 of them, at least one
//                        amount above 0. A refusal says which bracket: { message, index, field: 'up_to' | 'amount' }
const { identity } = require('./notifications');

const TABLE = `CREATE TABLE IF NOT EXISTS payroll_settings (
  setting_key VARCHAR(64) NOT NULL PRIMARY KEY,
  setting_value TEXT NULL,
  updated_by INT NULL,
  updated_by_name VARCHAR(120) NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
)`;
const KEY = 'late_rule';
const MODES = ['pay', 'per_minute', 'per_late', 'brackets'];
const MAX = 100000, BRACKETS_MAX = 10, MINUTES_MAX = 1440;
const MONEY = /^\d+(\.\d{1,2})?$/;
const moneyText = (value) => (typeof value === 'number' ? (Number.isFinite(value) ? String(value) : '') : typeof value === 'string' ? value.trim().replace(/,/g, '') : '');
const DEFAULT = Object.freeze({ mode: 'pay', amount: 0 });
const noTable = (error) => { if (error && error.code === 'ER_NO_SUCH_TABLE') return [[]]; throw error; };

// The brackets, checked: [{ up_to, amount }] in order - every one but the last ends at up_to minutes (a whole number, from
// where it starts on), the last has no end. Answers { brackets } or what is wrong: { error, index, field }.
function readBrackets(list) {
  if (!Array.isArray(list) || !list.length) return { error: 'Add at least one bracket.', index: 0, field: 'amount' };
  if (list.length > BRACKETS_MAX) return { error: `There can be ${BRACKETS_MAX} brackets at most.`, index: BRACKETS_MAX - 1, field: 'amount' };
  const out = [];
  let from = 1;
  for (let i = 0; i < list.length; i += 1) {
    const row = list[i] && typeof list[i] === 'object' ? list[i] : {}, last = i === list.length - 1;
    let upTo = null;
    if (!last) {
      const text = typeof row.up_to === 'number' ? String(row.up_to) : typeof row.up_to === 'string' ? row.up_to.trim() : '';
      if (!/^\d+$/.test(text)) return { error: 'Type the minute where each bracket ends.', index: i, field: 'up_to' };
      upTo = Number(text);
      if (upTo < from) return { error: `This bracket starts at ${from} min, so it can end at ${from} min at the earliest.`, index: i, field: 'up_to' };
      if (upTo >= MINUTES_MAX) return { error: `A bracket can end at ${MINUTES_MAX - 1} min at most.`, index: i, field: 'up_to' };
    }
    const text = moneyText(row.amount);
    if (!MONEY.test(text)) return { error: 'Type each bracket’s amount in pesos, with up to 2 decimals.', index: i, field: 'amount' };
    const cents = Math.round(Number(text) * 100);
    if (cents > MAX * 100) return { error: 'An amount can be ₱100,000.00 at most.', index: i, field: 'amount' };
    out.push({ up_to: upTo, amount: cents / 100 });
    if (!last) from = upTo + 1;
  }
  if (!out.some((row) => row.amount > 0)) return { error: 'Type an amount above ₱0.00 in at least one bracket.', index: 0, field: 'amount' };
  return { brackets: out };
}
// what one late day of these minutes costs by the brackets (0 minutes: nothing)
function bracketFor(brackets, minutes) {
  if (!(minutes > 0) || !Array.isArray(brackets)) return 0;
  for (const row of brackets) if (row.up_to === null || minutes <= row.up_to) return row.amount;
  return 0;
}

// a rule as the payslip code uses it: anything unknown or incomplete is the rule by pay
function clean(value) {
  const rule = value && typeof value === 'object' ? value : {};
  if (!MODES.includes(rule.mode) || rule.mode === 'pay') return { ...DEFAULT };
  if (rule.mode === 'brackets') { const checked = readBrackets(rule.brackets); return checked.brackets ? { mode: 'brackets', amount: 0, brackets: checked.brackets } : { ...DEFAULT }; }
  const cents = Math.round(Number(rule.amount) * 100);
  if (!Number.isFinite(cents) || cents <= 0 || cents > MAX * 100) return { ...DEFAULT };
  return { mode: rule.mode, amount: cents / 100 };
}

// the saved rule (the rule by pay while none was saved, or before the table exists)
async function read(pool) {
  const [rows] = await pool.query('SELECT setting_value, updated_by_name, updated_at FROM payroll_settings WHERE setting_key = ?', [KEY]).catch(noTable);
  const row = rows && rows[0];
  if (!row) return { ...DEFAULT, updated_by_name: null, updated_at: null };
  let value = null;
  try { value = JSON.parse(row.setting_value); } catch { value = null; }
  return { ...clean(value), updated_by_name: row.updated_by_name || null, updated_at: row.updated_at || null };
}

function registerLateRule(app, getPool) {
  const start = (req, res) => {
    const user = identity(req);
    if (!user || user.role !== 'admin') { res.status(403).json({ message: 'Sign in as an admin to open the late deduction.' }); return null; }
    const pool = getPool();
    if (!pool) { res.status(503).json({ message: 'The late deduction is unavailable. Connect the database and try again.' }); return null; }
    return { user, pool };
  };
  const fail = (res, error) => { console.error('Late rule:', error.message); res.status(503).json({ message: 'The late deduction could not be read or saved. Check the database connection.' }); };

  app.get('/api/late-rule', async (req, res) => {
    const ctx = start(req, res); if (!ctx) return;
    try { res.set('Cache-Control', 'no-store').json(await read(ctx.pool)); } catch (error) { fail(res, error); }
  });

  app.put('/api/late-rule', async (req, res) => {
    const ctx = start(req, res); if (!ctx) return;
    const body = req.body || {};
    const mode = typeof body.mode === 'string' ? body.mode : '';
    if (!MODES.includes(mode)) return res.status(400).json({ message: 'Choose how a late is deducted.' });
    let rule = { ...DEFAULT };
    if (mode === 'brackets') {
      const checked = readBrackets(body.brackets);
      if (checked.error) return res.status(400).json({ message: checked.error, index: checked.index, field: checked.field });
      rule = { mode, amount: 0, brackets: checked.brackets };
    } else if (mode !== 'pay') {
      const text = typeof body.amount === 'number' ? String(body.amount) : typeof body.amount === 'string' ? body.amount.trim().replace(/,/g, '') : '';
      if (!/^\d+(\.\d{1,2})?$/.test(text)) return res.status(400).json({ message: 'Type the amount in pesos, with up to 2 decimals.' });
      const amount = Number(text);
      if (!(amount > 0)) return res.status(400).json({ message: 'Type an amount above ₱0.00.' });
      if (amount > MAX) return res.status(400).json({ message: 'The amount can be ₱100,000.00 at most.' });
      rule = clean({ mode, amount });
    }
    try {
      await ctx.pool.query(TABLE);
      const who = String(ctx.user.name || 'admin').slice(0, 120), by = Number(ctx.user.id) || null;
      await ctx.pool.query(
        'INSERT INTO payroll_settings (setting_key, setting_value, updated_by, updated_by_name) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_by = VALUES(updated_by), updated_by_name = VALUES(updated_by_name)',
        [KEY, JSON.stringify(rule), by, who]
      );
      res.json(await read(ctx.pool));
    } catch (error) { fail(res, error); }
  });
}

module.exports = { registerLateRule, read, clean, readBrackets, bracketFor, MODES, DEFAULT };
