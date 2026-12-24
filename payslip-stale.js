// A payslip that was made, and then one of its days changed (owner asked 2026-10-16). A payslip for a cutoff that is
// over does not follow attendance any more (payslip-follow.js stops at the cutoff's end), so a status HR set on a past
// day, an overtime decision, a leave decided late, an adjusted time or a holiday added or taken back (and, until
// 2026-12-09, a Saturday pay decision) reached nobody: the payslip stayed as it was and nothing said so.
// Now every such change marks the payslips it touches (attendance_detail.stale: since when, and what changed), the
// route's answer says so, the bell lists them (notices), and the Payroll page shows "Changed since it was made" with the
// way to bring one up to date: the payslip editor, which refreshes from attendance and saves. A signed payslip then asks
// for a new signature, as any changed payslip does. Nothing on a payslip changes by itself. The mark goes when the
// payslip is saved again (payslips.js).
const { broadcastUpdate } = require('./notifications');

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const MAX_CHANGES = 12;
const list = (value) => (Array.isArray(value) ? value : []);
const parse = (text) => { if (text && typeof text === 'object') return text; try { const value = JSON.parse(text); return value && typeof value === 'object' && !Array.isArray(value) ? value : null; } catch { return null; } };
// the payslip months a day can belong to: its own month and the next (a month's first cutoff begins in the month before)
const monthsAround = (from, to) => {
  const months = new Set();
  for (const ymd of [from, to]) {
    const [y, m] = ymd.split('-').map(Number);
    months.add(ymd.slice(0, 7));
    months.add(`${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, '0')}`);
  }
  return [...months];
};
// "15th payroll of October 2026"
const payrollName = (month, period) => {
  const [y, m] = String(month).split('-').map(Number);
  return `${Number(period) === 2 ? '30th' : '15th'} payroll of ${new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', year: 'numeric' })}`;
};
const dayText = (ymd) => new Date(ymd + 'T12:00:00+08:00').toLocaleDateString('en-US', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric' });

// Marks the final payslips that cover any day from `from` to `to` (YYYY-MM-DD) of one employee, or of everyone
// (employeeId null: a holiday). `what` says what changed ("status set to Present", "overtime approved: 2 hours"); `by`
// who did it. Returns the sentence for the route's answer, '' when no made payslip is touched. Never throws: a failure
// here must not undo the change that was just saved.
async function mark(pool, { employeeId = null, from, to = from, what, by = '' }) {
  try {
    if (!pool || !YMD.test(String(from)) || !YMD.test(String(to))) return '';
    const months = monthsAround(from, to);
    const [rows] = await pool.query(
      `SELECT p.employee_id, p.month, p.period, p.attendance_detail, u.full_name FROM employee_payslips p LEFT JOIN users u ON u.id = p.employee_id
       WHERE p.attendance_detail IS NOT NULL AND p.month IN (${months.map(() => '?').join(',')})${employeeId == null ? '' : ' AND p.employee_id = ?'}`,
      employeeId == null ? months : [...months, employeeId]);
    const touched = [];
    for (const row of rows) {
      const detail = parse(row.attendance_detail);
      // (an open payslip follows attendance by itself; a detail without its dates cannot be placed)
      if (!detail || detail.open === true || !YMD.test(String(detail.period_start)) || !YMD.test(String(detail.period_end))) continue;
      if (to < detail.period_start || from > detail.period_end) continue;
      const stale = detail.stale && typeof detail.stale === 'object' ? detail.stale : {};
      const when = from === to ? dayText(from) : `${dayText(from)} – ${dayText(to)}`;
      const now = new Date().toISOString();
      const changes = [...list(stale.changes), { at: now, text: `${when}: ${what}${by ? ` (${by})` : ''}` }].slice(-MAX_CHANGES);
      const json = JSON.stringify({ ...detail, stale: { since: stale.since || now, changes } });
      if (json.length > 20000) continue; // (never larger than a save allows)
      // (the mark is not a new payslip: its time stays)
      await pool.query('UPDATE employee_payslips SET attendance_detail = ?, updated_at = updated_at WHERE employee_id = ? AND month = ? AND period = ?', [json, row.employee_id, row.month, row.period]);
      touched.push({ name: row.full_name || 'Employee', month: row.month, period: Number(row.period) });
    }
    if (!touched.length) return '';
    broadcastUpdate(); // (the Payroll page and the bell show it)
    const days = from === to ? 'This day is' : 'These days are';
    if (touched.length === 1) return `${days} on ${touched[0].name}’s ${payrollName(touched[0].month, touched[0].period)} payslip, which was already made. It is marked "changed since it was made" in Payroll, where it can be brought up to date.`;
    return `${days} on ${touched.length} payslips that were already made. They are marked "changed since it was made" in Payroll, where each can be brought up to date.`;
  } catch (error) {
    console.error('[payslips] change mark:', error.message);
    return '';
  }
}

// The bell: one notice per marked payslip, new again with every further change (the key counts them)
async function notices(pool) {
  const [rows] = await pool.query(`SELECT p.employee_id, p.month, p.period, p.attendance_detail, u.full_name FROM employee_payslips p LEFT JOIN users u ON u.id = p.employee_id WHERE p.attendance_detail LIKE '%"stale":%' ORDER BY p.month DESC, p.period DESC LIMIT 50`);
  return rows.map((row) => {
    const detail = parse(row.attendance_detail);
    if (!detail || !detail.stale || typeof detail.stale !== 'object') return null;
    const changes = list(detail.stale.changes), last = changes[changes.length - 1];
    return {
      key: `payslip-stale-${row.employee_id}-${row.month}-${row.period}-${changes.length}`,
      title: 'Payslip changed since it was made',
      content: `${row.full_name || 'Employee'} · ${payrollName(row.month, row.period)} · ${last ? last.text : 'a day changed'}${changes.length > 1 ? ` · ${changes.length} changes` : ''} · Open it to refresh from attendance and save.`,
      meta: 'Payroll',
      // (straight to that payslip's editor: Payroll's ?employee=&month=&period= link)
      href: `/admin-payroll.html?employee=${row.employee_id}&month=${encodeURIComponent(row.month)}&period=${Number(row.period) === 2 ? 2 : 1}`,
      date: last ? last.at : detail.stale.since
    };
  }).filter(Boolean);
}

module.exports = { mark, notices, payrollName };
