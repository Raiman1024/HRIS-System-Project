// Pay setup (owner's request, 2026-10-08): HR types an employee's pay items ONCE — the daily rate, the allowances,
// SSS / PhilHealth / Pag-IBIG, and the loans and advances — and every 15th and 30th payroll after that fills itself
// from it. Late and absences are never typed: they come from attendance each cutoff.
//
// What is stored: one row per employee, with an amount for the 15th payroll and one for the 30th payroll for each
// item (0 = not on that payroll), so an item taken on only one of the two payrolls is simply 0 on the other.
// The daily rate stays where it always was (users.salary_per_day); the setup window saves it in the same go.
// Basic pay is not stored: each payroll it is the daily rate × the workdays of the cutoff (the payslip screens work
// it out). SSS, PhilHealth and Pag-IBIG each have two amounts: the employee's share (deducted) and the company's share
// (the *_er items: paid by the company, shown on the payslip, never deducted). The company's share is typed here too —
// it is its own amount, not worked out from the employee's (owner's correction, 2026-10-08).
// A loan that is fully paid is set back to 0 here by HR; nothing stops by itself.
// Custom items (owner's request, 2026-10-08: "sometimes admin add something on the payroll ... it depends on the
// employee"): besides the fixed items, HR can name items of this employee's own — each one added to the pay or deducted,
// with an amount for the 15th payroll and one for the 30th. Kept in the column `custom` as
// [{ name, kind: 'add' | 'deduct', amounts: [15th, 30th] }].
const { identity } = require('./notifications');

// item -> the payslip column it fills
const ITEMS = ['transport_allowance', 'medical_allowance', 'sss', 'sss_er', 'philhealth', 'philhealth_er', 'pagibig', 'pagibig_er', 'salary_loan', 'calamity_loan', 'pagibig_salary_loan', 'pagibig_calamity_loan', 'company_loan', 'cash_advance'];
const TABLE = `CREATE TABLE IF NOT EXISTS pay_setup (
  employee_id INT NOT NULL PRIMARY KEY,
  items TEXT NOT NULL,
  updated_by INT NULL,
  updated_by_name VARCHAR(120) NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
)`;
const amount = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 99999999;
const cents = (value) => Math.round(Number((value * 100).toPrecision(15))) / 100;

const CUSTOM_COLUMN = 'ALTER TABLE pay_setup ADD COLUMN IF NOT EXISTS custom TEXT NULL';
const CUSTOM_MAX = 10, NAME_MAX = 40;

let ready = null;
const ensureTable = (pool) => (ready || (ready = pool.query(TABLE).then(() => pool.query(CUSTOM_COLUMN)).catch((error) => { ready = null; throw error; })));

// The stored custom items, tidy (anything unreadable is left out)
function readCustom(text) {
  let saved = [];
  try { saved = JSON.parse(text); } catch { saved = []; }
  return (Array.isArray(saved) ? saved : []).filter((item) => item && typeof item.name === 'string' && item.name.trim() && ['add', 'deduct'].includes(item.kind)).slice(0, CUSTOM_MAX).map((item) => {
    const pair = Array.isArray(item.amounts) ? item.amounts : [];
    return { name: item.name.trim().slice(0, NAME_MAX), kind: item.kind, amounts: [0, 1].map((i) => (amount(Number(pair[i])) ? cents(Number(pair[i])) : 0)) };
  });
}
// What HR sent: { list } or { error }
function checkCustom(custom) {
  if (!Array.isArray(custom) || custom.length > CUSTOM_MAX) return { error: `Send the custom items as a list of ${CUSTOM_MAX} at most.` };
  const list = [], seen = new Set();
  for (const item of custom) {
    if (!item || typeof item !== 'object' || typeof item.name !== 'string') return { error: 'Give each custom item a name.' };
    const name = item.name.replace(/\s+/g, ' ').trim();
    if (!name) return { error: 'Give each custom item a name.' };
    if (name.length > NAME_MAX) return { error: `A custom item's name can be ${NAME_MAX} characters at most.` };
    if (seen.has(name.toLowerCase())) return { error: `Two custom items are both named “${name}”. Give each its own name.` };
    seen.add(name.toLowerCase());
    if (!['add', 'deduct'].includes(item.kind)) return { error: `Choose whether “${name}” is added to the pay or deducted.` };
    if (!Array.isArray(item.amounts) || item.amounts.length !== 2 || !item.amounts.every(amount)) return { error: 'Each amount must be from ₱0 to ₱99,999,999, for the 15th and for the 30th payroll.' };
    list.push({ name, kind: item.kind, amounts: item.amounts.map(cents) });
  }
  return { list };
}

const COMPANY = ['sss_er', 'philhealth_er', 'pagibig_er'];

// The stored text as { item: [15th, 30th] } with every item present (anything unreadable counts as 0)
function parseItems(text) {
  try { const saved = JSON.parse(text); return saved && typeof saved === 'object' ? saved : {}; } catch { return {}; }
}
function readItems(saved) {
  return Object.fromEntries(ITEMS.map((key) => {
    const pair = Array.isArray(saved[key]) ? saved[key] : [];
    return [key, [0, 1].map((i) => (amount(Number(pair[i])) ? cents(Number(pair[i])) : 0))];
  }));
}
// company_typed: false only for a setup saved before the company's share had its own boxes — the payslip screens
// then still work the company's share out from the employee's, until HR saves that setup again.
const shape = (row) => {
  const saved = parseItems(row.items);
  return { employee_id: row.employee_id, items: readItems(saved), custom: readCustom(row.custom), company_typed: COMPANY.some((key) => Array.isArray(saved[key])), updated_by_name: row.updated_by_name || '', updated_at: row.updated_at };
};

function registerPaySetup(app, getPool) {
  const start = (req, res) => {
    const user = identity(req);
    if (!user || user.role !== 'admin') { res.status(403).json({ message: 'Sign in as an admin to open the pay setup.' }); return null; }
    const pool = getPool();
    if (!pool) { res.status(503).json({ message: 'The pay setup is unavailable. Connect the database and try again.' }); return null; }
    return { user, pool };
  };

  // Every employee's setup (or one: ?employee_id=). An employee with no row has no setup yet.
  app.get('/api/pay-setup', async (req, res) => {
    const ctx = start(req, res); if (!ctx) return;
    const id = req.query.employee_id;
    if (id !== undefined && (typeof id !== 'string' || !/^[1-9]\d{0,9}$/.test(id))) return res.status(400).json({ message: 'Choose an employee.' });
    try {
      await ensureTable(ctx.pool);
      const [rows] = await ctx.pool.query('SELECT employee_id, items, custom, updated_by_name, updated_at FROM pay_setup' + (id ? ' WHERE employee_id = ?' : ''), id ? [Number(id)] : []);
      res.set('Cache-Control', 'no-store').json(rows.map(shape));
    } catch (error) { console.error('Pay setup:', error.message); res.status(503).json({ message: 'The pay setup could not be loaded. Check the database connection.' }); }
  });

  // HR saves one employee's setup: { employeeId, dailyRate?, items: { item: [15th, 30th] }, custom?: [{ name, kind, amounts }] }
  // (custom left out = the custom items already saved are kept as they are)
  app.put('/api/pay-setup', async (req, res) => {
    const ctx = start(req, res); if (!ctx) return;
    const { employeeId, dailyRate, items, custom } = req.body || {};
    if (!Number.isInteger(employeeId) || employeeId <= 0) return res.status(400).json({ message: 'Choose an employee.' });
    if (!items || typeof items !== 'object' || Array.isArray(items)) return res.status(400).json({ message: 'Send the pay items.' });
    if (Object.keys(items).some((key) => !ITEMS.includes(key))) return res.status(400).json({ message: 'One of the pay items is not known.' });
    const clean = {};
    for (const key of ITEMS) {
      const pair = items[key] === undefined ? [0, 0] : items[key];
      if (!Array.isArray(pair) || pair.length !== 2 || !pair.every(amount)) return res.status(400).json({ message: 'Each amount must be from ₱0 to ₱99,999,999, for the 15th and for the 30th payroll.' });
      clean[key] = pair.map(cents);
    }
    const checked = custom === undefined ? null : checkCustom(custom);
    if (checked && checked.error) return res.status(400).json({ message: checked.error });
    // (dailyRate null: the daily rate box was emptied - the rate is cleared to ₱0, owner 2026-11-12: "it's not working
    // when i removed the number in the daily rate"; not sent: the rate is not touched)
    if (dailyRate !== undefined && dailyRate !== null && !(typeof dailyRate === 'number' && Number.isFinite(dailyRate) && dailyRate > 0 && dailyRate <= 99999999.99)) return res.status(400).json({ message: 'The daily rate must be above ₱0.' });
    try {
      await ensureTable(ctx.pool);
      const [[employee]] = await ctx.pool.query("SELECT id FROM users WHERE id = ? AND role <> 'admin'", [employeeId]);
      if (!employee) return res.status(404).json({ message: 'Employee not found.' });
      await ctx.pool.query('INSERT INTO pay_setup (employee_id, items, updated_by, updated_by_name) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE items = VALUES(items), updated_by = VALUES(updated_by), updated_by_name = VALUES(updated_by_name), updated_at = CURRENT_TIMESTAMP',
        [employeeId, JSON.stringify(clean), Number(ctx.user.id) || null, String(ctx.user.name || 'admin').slice(0, 120)]);
      if (checked) await ctx.pool.query('UPDATE pay_setup SET custom = ? WHERE employee_id = ?', [checked.list.length ? JSON.stringify(checked.list) : null, employeeId]);
      // (only the rate: nothing else of the employee's record is touched)
      if (dailyRate !== undefined) await ctx.pool.query('UPDATE users SET salary_per_day = ? WHERE id = ?', [dailyRate === null ? 0 : cents(dailyRate), employeeId]);
      const [[row]] = await ctx.pool.query('SELECT employee_id, items, custom, updated_by_name, updated_at FROM pay_setup WHERE employee_id = ?', [employeeId]);
      res.json({ success: true, message: 'Pay setup saved.', setup: shape(row) });
    } catch (error) { console.error('Pay setup:', error.message); res.status(503).json({ message: 'The pay setup was not saved. Check the database connection.' }); }
  });
}

module.exports = { registerPaySetup, ITEMS, ensureTable, shape };
