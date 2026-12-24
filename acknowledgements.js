// Announcement acknowledgements (owner, 2026-10-21): the comments under announcements were replaced by an Acknowledge
// button on every announcement, set up the way HR systems keep them (owner, the same day):
// - a record that stays: each acknowledgement is written to a history that is never cleared, and once given it cannot be
//   taken back (owner, 2026-11-09: the Undo there was until then is gone; the 'withdrew' lines it left stay)
// - an announcement changed after someone acknowledged it asks them to acknowledge again (like a changed payslip asks to
//   be signed again): an acknowledgement is for one version - the title, message, date and attached file it had
// - reminders: the employee's bell says "Acknowledgement required" until they do; the admin can remind everyone who has not
// - by itself (owner, 2026-10-27): a reminder 3, 2 and 1 days before the announcement's date, then "Missed" on the date
// Only the admin sees who acknowledged. The old comments stay in announcement_replies, no longer shown.
const crypto = require('crypto');
const { identity } = require('./notifications');

const TABLES = [
  `CREATE TABLE IF NOT EXISTS announcement_acknowledgements (
    announcement_id INT NOT NULL,
    employee_id INT NOT NULL,
    acknowledged_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    version CHAR(64) NULL,
    PRIMARY KEY (announcement_id, employee_id),
    KEY idx_acknowledgements_employee (employee_id)
  )`,
  `CREATE TABLE IF NOT EXISTS announcement_acknowledgement_history (
    id INT AUTO_INCREMENT PRIMARY KEY,
    announcement_id INT NOT NULL,
    employee_id INT NOT NULL,
    action VARCHAR(12) NOT NULL,
    version CHAR(64) NULL,
    at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    KEY idx_acknowledgement_history (announcement_id, employee_id)
  )`,
  `CREATE TABLE IF NOT EXISTS announcement_acknowledgement_reminders (
    id INT AUTO_INCREMENT PRIMARY KEY,
    announcement_id INT NOT NULL,
    sent_by INT NULL,
    sent_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    KEY idx_acknowledgement_reminders (announcement_id, sent_at)
  )`
];
// who is asked to acknowledge: every employee account still working here
const ASKED = "u.role = 'employee' AND (u.employment_status IS NULL OR LOWER(u.employment_status) NOT IN ('inactive', 'resigned', 'terminated', 'separated', 'archived'))";
const REMINDER_GAP_MS = 15 * 60 * 1000; // (one reminder per announcement every 15 minutes at most)
const RECENT_DAYS = 30; // (the bell's "Acknowledgement required" on announcements of the last 30 days; older ones only when changed or reminded)
const COUNTDOWN = [3, 2, 1]; // (the days before an announcement's date that remind those who have not acknowledged it)
// days are Manila days: 'YYYY-MM-DD', how many days from one to another, and the start of one
// (one formatter, made once, as notifications.js does: the bell asks it for every announcement, and a new one each time
// cost about 2 s of server work per 1000 bells - measured 2026-10-28)
const MANILA_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' });
const manilaDay = (value) => MANILA_DAY.format(new Date(value));
const daysBetween = (from, to) => Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86400000);
const startOf = (ymd) => new Date(ymd + 'T00:00:00+08:00');

let ready = null;
// (made here, in whichever database the copy uses; once per start. version came after the first table, the same day)
const ensureTable = (pool) => (ready || (ready = (async () => {
  for (const sql of TABLES) await pool.query(sql);
  try { await pool.query('ALTER TABLE announcement_acknowledgements ADD COLUMN version CHAR(64) NULL'); } catch (error) { if (error.code !== 'ER_DUP_FIELDNAME') throw error; }
})().catch((error) => { ready = null; throw error; })));

// What one acknowledges: an announcement's title, message, date and attached file (by name)
// (a last day - an announcement over several days, 2026-11-12 - is part of it only when there is one, so the announcements made
// before keep the same version and nobody is asked to acknowledge them again)
const versionOf = (a) => crypto.createHash('sha256').update(JSON.stringify([a.title || '', a.content || '', a.event_day || null, a.attachment_name || null].concat(a.event_end_day ? [a.event_end_day] : []))).digest('hex');
// id -> { id, title, version, created_at, edited_at, event_day } for the announcements asked for
async function announcementVersions(pool, ids) {
  if (!ids.length) return new Map();
  const [rows] = await pool.query("SELECT a.*, DATE_FORMAT(a.event_date, '%Y-%m-%d') AS event_day, DATE_FORMAT(a.event_end_date, '%Y-%m-%d') AS event_end_day, att.name AS attachment_name FROM announcements a LEFT JOIN announcement_attachments att ON att.announcement_id = a.id WHERE a.id IN (?)", [ids]);
  return new Map(rows.map((a) => [Number(a.id), { id: Number(a.id), title: a.title, version: versionOf(a), created_at: a.created_at, edited_at: a.edited_at || null, event_day: a.event_day || null }]));
}
// 'current' (acknowledged this version), 'earlier' (acknowledged before a change), or null (not acknowledged)
// (one saved before versions were kept, the first day, counts as this version)
const stateOf = (row, version) => (!row ? null : !row.version || row.version === version ? 'current' : 'earlier');

// The employee's bell (notifications.js): which announcements still need their acknowledgement (their notice gets a
// "Acknowledgement required" tag) and the notices of their own - an announcement changed since they acknowledged it, and the
// admin's latest reminder - each opening the announcement, until they acknowledge it. One with a date also reminds them
// 3, 2 and 1 days before it (the day's own notice; none on the day it was posted), and on the date says they missed it
// (for 30 days); one posted on its own date, or without a date (the oldest ones), does neither.
async function noticesFor(pool, employeeId, announcements) {
  await ensureTable(pool);
  const ids = announcements.map((a) => Number(a.id));
  const pending = new Set(), notices = [];
  if (!ids.length) return { pending, notices };
  const [versions, [rows], [reminders]] = await Promise.all([
    announcementVersions(pool, ids),
    pool.query('SELECT announcement_id, version FROM announcement_acknowledgements WHERE employee_id = ? AND announcement_id IN (?)', [employeeId, ids]),
    pool.query('SELECT announcement_id, MAX(sent_at) AS sent_at FROM announcement_acknowledgement_reminders WHERE announcement_id IN (?) GROUP BY announcement_id', [ids])
  ]);
  const mine = new Map(rows.map((r) => [Number(r.announcement_id), r]));
  const reminded = new Map(reminders.map((r) => [Number(r.announcement_id), r.sent_at]));
  const recent = Date.now() - RECENT_DAYS * 86400000, today = manilaDay(new Date());
  for (const [id, a] of versions) {
    const state = stateOf(mine.get(id), a.version);
    if (state === 'current') continue;
    const href = `/announcements.html?announcement=${id}`;
    if (state === 'earlier') {
      pending.add(id);
      notices.push({ key: `acknowledge-changed-${id}-${a.version.slice(0, 12)}`, title: 'Updated: acknowledge again', content: a.title, meta: 'Announcements', href, date: a.edited_at || new Date(), extra: { page: true } });
    } else if (new Date(a.created_at).getTime() >= recent || reminded.has(id)) pending.add(id);
    const sent = reminded.get(id);
    if (sent) notices.push({ key: `acknowledge-reminder-${id}-${new Date(sent).getTime()}`, title: 'Reminder: acknowledgement required', content: a.title, meta: 'Announcements', href, date: sent, extra: { page: true } });
    const posted = manilaDay(a.created_at), left = a.event_day ? daysBetween(today, a.event_day) : null;
    if (left === null || posted >= today || posted >= a.event_day) continue;
    if (COUNTDOWN.includes(left)) {
      pending.add(id);
      notices.push({ key: `acknowledge-countdown-${id}-${a.event_day}-${left}`, title: left === 1 ? 'Acknowledgement due tomorrow' : `Acknowledgement due in ${left} days`, content: a.title, meta: 'Announcements', href, date: startOf(today), extra: { page: true } });
    } else if (left <= 0 && left > -RECENT_DAYS) {
      pending.add(id);
      notices.push({ key: `acknowledge-missed-${id}-${a.event_day}`, title: 'Missed: not acknowledged', content: a.title, meta: 'Announcements', href, date: startOf(a.event_day), extra: { page: true } });
    }
  }
  return { pending, notices };
}

// The admin's bell (notifications.js): one line per announcement people acknowledged (as it reads now) - "Ana Test and
// 11 others acknowledged" - that comes back as new each time more do (owner, 2026-10-21: "acknowledged, no
// notification"); never one line per person. Acknowledgements of the last 60 days. It carries the employee it names (the
// latest to acknowledge), so the bell shows their photo (owner, 2026-11-03: "include their photo of their account").
async function adminNotices(pool) {
  await ensureTable(pool);
  const [rows] = await pool.query("SELECT k.announcement_id, k.employee_id, k.version, k.acknowledged_at, COALESCE(NULLIF(u.full_name, ''), u.username) AS name FROM announcement_acknowledgements k JOIN users u ON u.id = k.employee_id WHERE k.acknowledged_at >= NOW() - INTERVAL 60 DAY ORDER BY k.acknowledged_at DESC");
  const versions = await announcementVersions(pool, [...new Set(rows.map((r) => Number(r.announcement_id)))]);
  const groups = new Map();
  for (const r of rows) {
    const a = versions.get(Number(r.announcement_id));
    if (!a || stateOf(r, a.version) !== 'current') continue;
    if (!groups.has(a.id)) groups.set(a.id, { a, people: [] });
    groups.get(a.id).people.push(r);
  }
  return [...groups.values()].map(({ a, people }) => {
    const others = people.length - 1;
    return { key: `acknowledged-${a.id}-${people.length}`, title: `${people[0].name}${others ? ` and ${others} other${others === 1 ? '' : 's'}` : ''} acknowledged`, content: a.title, meta: 'Announcements', href: `/admin-announcements.html?announcement=${a.id}`, date: people[0].acknowledged_at, employee: Number(people[0].employee_id) };
  });
}

function registerAcknowledgements(app, getPool) {
  const start = (req, res) => {
    const user = identity(req);
    if (!user) { res.status(401).json({ message: 'Please sign in again.' }); return null; }
    const pool = getPool();
    if (!pool) { res.status(503).json({ message: 'Announcements are unavailable. Connect the database and try again.' }); return null; }
    return { user, pool };
  };
  const announcementId = (req, res) => {
    if (/^[1-9]\d{0,9}$/.test(req.params.id)) return Number(req.params.id);
    res.status(400).json({ message: 'Choose an announcement.' });
    return null;
  };
  const failed = (res, error) => { console.error('Acknowledgements:', error.message); res.status(503).json({ message: 'Acknowledgements are unavailable right now. Try again.' }); };
  const employeesOnly = (ctx, res) => { if (ctx.user.role !== 'admin') return true; res.status(403).json({ message: 'Employees acknowledge announcements.' }); return false; };
  // the announcement (with its version), or a 404 answered
  const announcementOf = async (pool, id, res) => {
    const a = (await announcementVersions(pool, [id])).get(id);
    if (!a) res.status(404).json({ message: 'This announcement no longer exists.' });
    return a || null;
  };

  // An announcement's acknowledgements. An employee: their own - { mine: when, state: 'current' | 'earlier' | null,
  // changed_at }. The admin: everyone asked - who acknowledged this version (newest first), who acknowledged it before
  // its last change, who has not (with when they took one back, if they did), and the last reminder.
  app.get('/api/announcements/:id/acknowledgements', async (req, res) => {
    const ctx = start(req, res); if (!ctx) return;
    const id = announcementId(req, res); if (id === null) return;
    try {
      await ensureTable(ctx.pool);
      const a = await announcementOf(ctx.pool, id, res); if (!a) return;
      res.set('Cache-Control', 'no-store');
      if (ctx.user.role !== 'admin') {
        const [[row]] = await ctx.pool.query('SELECT acknowledged_at, version FROM announcement_acknowledgements WHERE announcement_id = ? AND employee_id = ?', [id, ctx.user.id]);
        return res.json({ mine: row ? row.acknowledged_at : null, state: stateOf(row, a.version), changed_at: a.edited_at });
      }
      const [[people], [withdrawn], [[reminder]]] = await Promise.all([
        ctx.pool.query(
          `SELECT u.id, COALESCE(NULLIF(u.full_name, ''), u.username) AS name, u.profile_image, k.acknowledged_at, k.version
           FROM users u LEFT JOIN announcement_acknowledgements k ON k.employee_id = u.id AND k.announcement_id = ?
           WHERE ${ASKED} ORDER BY k.acknowledged_at IS NULL, k.acknowledged_at DESC, name`, [id]),
        ctx.pool.query("SELECT employee_id, MAX(at) AS at FROM announcement_acknowledgement_history WHERE announcement_id = ? AND action = 'withdrew' GROUP BY employee_id", [id]),
        ctx.pool.query('SELECT sent_at FROM announcement_acknowledgement_reminders WHERE announcement_id = ? ORDER BY sent_at DESC LIMIT 1', [id])
      ]);
      const withdrew = new Map(withdrawn.map((w) => [Number(w.employee_id), w.at]));
      const person = (p) => ({ id: p.id, name: p.name, profile_image: p.profile_image || null });
      const group = (state) => people.filter((p) => stateOf(p.acknowledged_at ? p : null, a.version) === state);
      res.json({
        total: people.length,
        acknowledged: group('current').map((p) => ({ ...person(p), acknowledged_at: p.acknowledged_at })),
        earlier: group('earlier').map((p) => ({ ...person(p), acknowledged_at: p.acknowledged_at })),
        waiting: group(null).map((p) => ({ ...person(p), withdrew_at: withdrew.get(Number(p.id)) || null })),
        changed_at: a.edited_at,
        last_reminder: reminder ? reminder.sent_at : null
      });
    } catch (error) { failed(res, error); }
  });

  // The employee acknowledges an announcement, as it reads now (pressed again: the first time stays; after a change, it
  // is acknowledged again with the new time). Each new acknowledgement goes to the history.
  app.post('/api/announcements/:id/acknowledgement', async (req, res) => {
    const ctx = start(req, res); if (!ctx || !employeesOnly(ctx, res)) return;
    const id = announcementId(req, res); if (id === null) return;
    try {
      await ensureTable(ctx.pool);
      const a = await announcementOf(ctx.pool, id, res); if (!a) return;
      const [[before]] = await ctx.pool.query('SELECT version FROM announcement_acknowledgements WHERE announcement_id = ? AND employee_id = ?', [id, ctx.user.id]);
      if (stateOf(before, a.version) !== 'current') {
        await ctx.pool.query('INSERT INTO announcement_acknowledgements (announcement_id, employee_id, version) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE acknowledged_at = CURRENT_TIMESTAMP, version = VALUES(version)', [id, ctx.user.id, a.version]);
        await ctx.pool.query("INSERT INTO announcement_acknowledgement_history (announcement_id, employee_id, action, version) VALUES (?, ?, 'acknowledged', ?)", [id, ctx.user.id, a.version]);
      }
      const [[row]] = await ctx.pool.query('SELECT acknowledged_at FROM announcement_acknowledgements WHERE announcement_id = ? AND employee_id = ?', [id, ctx.user.id]);
      res.status(201).json({ success: true, mine: row.acknowledged_at, state: 'current', changed_at: a.edited_at });
    } catch (error) { failed(res, error); }
  });

  // No Undo (owner, 2026-11-09: "remove the undo in acknowledge"): an acknowledgement, once given, stays. Until then the
  // employee could take one back; those are still in the history as 'withdrew' (the admin's list shows when). This
  // answers a page left open from before, that still has the button.
  app.delete('/api/announcements/:id/acknowledgement', (req, res) => {
    const ctx = start(req, res); if (!ctx) return;
    res.status(403).json({ message: 'An acknowledgement can’t be taken back.' });
  });

  // The admin reminds everyone who has not acknowledged it as it reads now (their bell shows the reminder until they do)
  app.post('/api/announcements/:id/acknowledgement-reminder', async (req, res) => {
    const ctx = start(req, res); if (!ctx) return;
    if (ctx.user.role !== 'admin') return res.status(403).json({ message: 'Sign in as an admin to send reminders.' });
    const id = announcementId(req, res); if (id === null) return;
    try {
      await ensureTable(ctx.pool);
      const a = await announcementOf(ctx.pool, id, res); if (!a) return;
      const [[last]] = await ctx.pool.query('SELECT sent_at FROM announcement_acknowledgement_reminders WHERE announcement_id = ? ORDER BY sent_at DESC LIMIT 1', [id]);
      if (last && Date.now() - new Date(last.sent_at).getTime() < REMINDER_GAP_MS) return res.status(429).json({ message: 'A reminder was just sent. Wait 15 minutes before sending another.' });
      const [people] = await ctx.pool.query(`SELECT k.version, k.acknowledged_at FROM users u LEFT JOIN announcement_acknowledgements k ON k.employee_id = u.id AND k.announcement_id = ? WHERE ${ASKED}`, [id]);
      const reminded = people.filter((p) => stateOf(p.acknowledged_at ? p : null, a.version) !== 'current').length;
      if (!reminded) return res.status(400).json({ message: 'Everyone has acknowledged it.' });
      await ctx.pool.query('INSERT INTO announcement_acknowledgement_reminders (announcement_id, sent_by) VALUES (?, ?)', [id, ctx.user.id]);
      res.status(201).json({ success: true, reminded, message: `Reminder sent to ${reminded} employee${reminded === 1 ? '' : 's'}.` });
    } catch (error) { failed(res, error); }
  });

  // The announcements the signed-in employee has acknowledged as they read now (ids), for the calendar's mark
  app.get('/api/my-acknowledgements', async (req, res) => {
    const ctx = start(req, res); if (!ctx) return;
    try {
      await ensureTable(ctx.pool);
      const [rows] = await ctx.pool.query('SELECT announcement_id, version FROM announcement_acknowledgements WHERE employee_id = ?', [ctx.user.id]);
      const versions = await announcementVersions(ctx.pool, rows.map((r) => Number(r.announcement_id)));
      res.set('Cache-Control', 'no-store').json(rows.filter((r) => versions.has(Number(r.announcement_id)) && stateOf(r, versions.get(Number(r.announcement_id)).version) === 'current').map((r) => r.announcement_id));
    } catch (error) { failed(res, error); }
  });
}

module.exports = { registerAcknowledgements, ensureTable, noticesFor, adminNotices };
