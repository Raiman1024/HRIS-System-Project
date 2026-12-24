// Holidays added by HR (owner asked 2026-10-12: "on the automatic can you add as well the holiday if possible";
// asked what it should do, chose "Let HR add holidays"). The nationwide Philippine holidays stay in
// public/philippine-holidays.js. On top of them HR can add a day of their own — a newly declared holiday, a local
// one — with a name and whether it is a regular or a special holiday. An added day is a non-working holiday
// everywhere the built-in ones are: the attendance pages (nobody is absent or late that day), the payslip's attendance
// check, the automatic payroll and the payslips that follow attendance (a paid day at the daily rate, no work), and
// overtime. Taking an added holiday back makes the day an ordinary day again. A payslip that is already final is
// never changed by either.
//
// A holiday can also be moved (the owner's boss, 2026-10-22: "holiday has option for offset holiday" - the whole
// company takes the day off on another date): HR moves a holiday, built in or added, to another office day up to three
// months from its own date. Its own date is then an ordinary workday and the new date the paid day off, everywhere the
// holidays are read. Undo puts it back. A final payslip never changes; a made one is marked, as above.
//
// Holidays of several days (2026-10-22, after the owner noticed the long ones): HR adds a break in one go - a first and
// a last day, and every office day between gets the name (weekends left out, days already a holiday left as they are);
// such days belong together (run_id) and can be taken back one day or all. A holiday of several days is moved in one
// go too: the days of one break, or holidays on days next to each other (Holy Week, Nov 1-2), go together - the first
// to the chosen office day, the others to the office days after it that are not a holiday, in order. Undo puts them all
// back.
//
//   table company_holidays (holiday_date, name, type, added_by, added_by_name, added_at, run_id)
//   table holiday_moves    (from_date: the holiday's own date, to_date, moved_by, moved_by_name, moved_at, run_id)
//   GET    /api/holidays            signed in: every non-working holiday, built in and added, in date order
//   POST   /api/holidays            HR: { date: 'YYYY-MM-DD', until?: 'YYYY-MM-DD', name, type: 'regular' | 'special' }
//   DELETE /api/holidays/:date      HR: takes back a holiday HR added (?all=1: every day added with it); a built-in one
//                                   cannot be taken back
//   POST   /api/holidays/:date/move HR: { to: 'YYYY-MM-DD', together?: true, title?, content?, attachment? } - the
//                                   holiday now on :date goes to `to` (together: with the days that belong to it); the
//                                   announcement it posts has that title, message and file ({ name, mime, data: base64 })
//   DELETE /api/holidays/:date/move HR: the holiday moved to :date goes back to its own date (with those moved with it)
//   GET    /philippine-holidays.js  the built-in list as the pages load it, with the added days and the moves in
const fs = require('fs');
const path = require('path');
const { identity } = require('./notifications');
const BUILT_IN = require('./public/philippine-holidays.js');
const WorkSchedule = require('./public/work-schedule.js'); // (an office day: the schedule's workdays)
const payslipStale = require('./payslip-stale'); // (a day on a payslip that was already made is marked)
const announcementFiles = require('./announcement-files'); // (the file attached to a move's announcement)

const LIST_FILE = path.join(__dirname, 'public', 'philippine-holidays.js');
const TABLE = "CREATE TABLE IF NOT EXISTS company_holidays (holiday_date DATE NOT NULL PRIMARY KEY, name VARCHAR(80) NOT NULL, type VARCHAR(10) NOT NULL DEFAULT 'special', added_by INT NULL, added_by_name VARCHAR(120) NULL, added_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)";
const MOVES_TABLE = 'CREATE TABLE IF NOT EXISTS holiday_moves (from_date DATE NOT NULL PRIMARY KEY, to_date DATE NOT NULL UNIQUE, moved_by INT NULL, moved_by_name VARCHAR(120) NULL, moved_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)';
// (run_id: the days added, or moved, in one go; the tables made before 2026-10-22 get the column on the first read)
const RUN_COLUMNS = ['ALTER TABLE company_holidays ADD COLUMN IF NOT EXISTS run_id VARCHAR(32) NULL', 'ALTER TABLE holiday_moves ADD COLUMN IF NOT EXISTS run_id VARCHAR(32) NULL'];
const NAME_MAX = 80;
const MOVE_DAYS = 92; // (how far from its own date a holiday can be moved: about three months)
const RUN_DAYS = 31, TOGETHER_MAX = 15; // (a break added in one go: at most 31 days from first to last; moved in one go: 15 holidays)

// added: HR's days (date -> holiday); moves: [{ from, to, by, run }]; merged: the built-in list with HR's days on top and
// the moves made; loaded: the read in progress or done
let added = {}, moves = [], merged = BUILT_IN, loaded = null, columns = null;
const newRun = () => require('crypto').randomBytes(16).toString('hex');
const shiftDay = (ymd, days) => new Date(Date.parse(ymd + 'T00:00:00Z') + days * 86400000).toISOString().slice(0, 10);
const daysApart = (a, b) => Math.round(Math.abs(Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);

const isDay = (text) => /^\d{4}-\d{2}-\d{2}$/.test(text) && text >= '2000-01-01' && text <= '2100-12-31'
  && !Number.isNaN(Date.parse(text + 'T00:00:00Z')) && new Date(text + 'T00:00:00Z').toISOString().slice(0, 10) === text;
// "Sat, Oct 31, 2026" and "Saturday", for the messages
const dayText = (ymd) => new Date(ymd + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
const weekdayOf = (ymd) => new Date(ymd + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long' });

// The announcement the employees get when a holiday is moved or goes back (owner, 2026-10-27: "move holidays will be
// automatically put on announcement"; chose: undo posts its own announcement too, and each one stands on the calendar on
// the holiday's day). The admin's save already tells every open page, so it shows at once. The move itself is saved
// first: an announcement that fails is only logged and said in the answer (announcement_note), the move stays.
// ("Nov 5": owner, 2026-10-27 - the calendar showed long sentences; "holiday move to (the date), example nov 5")
const monthDay = (ymd) => new Date(ymd + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
// days in a few words: "Nov 5", "Nov 5–6" (days in a row), "Oct 30 and Nov 2"
function daysText(days) {
  const list = days.slice().sort();
  if (list.length > 1 && list.every((day, i) => !i || daysApart(list[i - 1], day) === 1)) {
    const first = list[0], last = list[list.length - 1];
    return `${monthDay(first)}–${first.slice(0, 7) === last.slice(0, 7) ? Number(last.slice(8, 10)) : monthDay(last)}`;
  }
  return list.length > 1 ? `${list.slice(0, -1).map(monthDay).join(', ')} and ${monthDay(list[list.length - 1])}` : monthDay(list[0]);
}
// (holiday_dates: the own dates of the holidays an announcement from here is about - "2026-11-01,2026-11-02" - so the
// next one finds it whatever words the admin wrote; added 2026-10-27, empty on every other announcement)
const ANNOUNCEMENT_COLUMN = 'ALTER TABLE announcements ADD COLUMN IF NOT EXISTS holiday_dates VARCHAR(255) NULL';
let announcementColumn = null;
// Only the newest announcement of a holiday stays (owner, 2026-10-27: an Undo's "back on Sunday" stayed up after the
// holiday was moved again and said the opposite of the truth). Before a new one is posted, the ones this file posted
// earlier for those holidays go, as a delete on the Announcements page does (with their file, replies, votes and
// acknowledgements). Found by their holiday_dates, and the ones from before that column by their title and the wording
// only this file wrote, so an announcement the admin wrote on the Announcements page is never touched.
async function removeOld(pool, names, days) {
  const found = new Set();
  for (const name of names) {
    const [rows] = await pool.query(
      `SELECT id FROM announcements WHERE
         (title IN (?, ?) AND (content LIKE 'Holiday moved to %' OR content LIKE 'Holiday moved back to %'
           OR content LIKE ? OR content LIKE ? OR content LIKE ? OR content LIKE ?))
         OR (title LIKE 'Holidays moved: %' AND content LIKE ?) OR (title LIKE 'Holiday moves cancelled: %' AND content LIKE ?)`,
      [`Holiday moved: ${name}`, `Holiday move cancelled: ${name}`, `${name} is now on %`, `${name} is not moved anymore.%`, `${name} is moved from %`, `${name} is back on its own date%`,
        `%${name} moves from %`, `%${name} is back on %`]);
    rows.forEach((row) => found.add(row.id));
  }
  if (days.length) {
    const [rows] = await pool.query(`SELECT id FROM announcements WHERE ${days.map(() => 'FIND_IN_SET(?, holiday_dates)').join(' OR ')}`, days);
    rows.forEach((row) => found.add(row.id));
  }
  const ids = [...found];
  if (!ids.length) return;
  const [files] = await pool.query('SELECT file_name FROM announcement_attachments WHERE announcement_id IN (?)', [ids]);
  for (const table of ['announcement_attachments', 'announcement_replies', 'announcement_votes', 'announcement_acknowledgements', 'announcement_acknowledgement_history', 'announcement_acknowledgement_reminders']) {
    try { await pool.query(`DELETE FROM ${table} WHERE announcement_id IN (?)`, [ids]); } catch (error) { if (error.code !== 'ER_NO_SUCH_TABLE') throw error; }
  }
  await pool.query('DELETE FROM announcements WHERE id IN (?)', [ids]);
  files.forEach((file) => announcementFiles.remove(file.file_name));
}
// one announcement: { names, days: the holidays' own dates, day: its date on the calendar, title, content, file }
async function announce(pool, post) {
  let saved = null, connection = null;
  try {
    if (!announcementColumn) announcementColumn = pool.query(ANNOUNCEMENT_COLUMN).catch((error) => { announcementColumn = null; throw error; });
    await announcementColumn;
    await removeOld(pool, post.names, post.days);
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [result] = await connection.query('INSERT INTO announcements (title, content, event_date, holiday_dates) VALUES (?, ?, ?, ?)', [post.title.slice(0, 255), post.content, post.day, post.days.join(',')]);
    if (post.file) {
      saved = announcementFiles.save(result.insertId, post.file.mime, post.file.bytes);
      await connection.query('INSERT INTO announcement_attachments (announcement_id, name, mime, file_name) VALUES (?, ?, ?, ?)', [result.insertId, post.file.name, post.file.mime, saved]);
    }
    await connection.commit();
    return '';
  } catch (error) {
    if (connection) { try { await connection.rollback(); } catch {} }
    announcementFiles.remove(saved);
    console.error('Holidays: the announcement was not posted:', error.message);
    return 'The announcement for the employees could not be posted. Post it on the Announcements page.';
  } finally { if (connection) connection.release(); }
}
// The announcement as the admin wrote it in the Move form (owner, 2026-10-27: its title, message and a file are given
// with the move, not edited after it is posted). Left empty, the short words below are used. The same rules as the
// Announcements page: a title of 200 characters at most, and the same kinds of file under 5 MB (announcement-files.js).
// Read before the move is saved, so a wrong file stops the move instead of leaving it without its announcement.
function announcementWords(body) {
  const title = typeof body.title === 'string' ? body.title.replace(/\s+/g, ' ').trim() : '';
  const content = typeof body.content === 'string' ? body.content.trim() : '';
  if (title.length > 200) return { error: 'The announcement title can be 200 characters at most.' };
  if (content.length > 10000) return { error: 'The announcement message can be 10,000 characters at most.' };
  if (!body.attachment) return { title, content, file: null };
  const file = announcementFiles.check(body.attachment);
  return file.error ? { error: file.error } : { title, content, file };
}
// One announcement for a move, the days moved together in one (owner, 2026-10-27: employees acknowledge it once; its
// message names every new day), on the first new day. Short words (owner, 2026-10-27: "make it simpler").
// moves: [{ name, from: its own date, to }] - the days of one move; words: announcementWords
async function announceMove(pool, moves, words = {}) {
  const sorted = moves.slice().sort((a, b) => (a.to < b.to ? -1 : 1)), names = [...new Set(sorted.map((m) => m.name))];
  return announce(pool, { names, days: sorted.map((m) => m.from).sort(), day: sorted[0].to, file: words.file || null,
    title: words.title || (names.length > 1 ? `Holidays moved: ${names.join(', ')}` : `Holiday moved: ${names[0]}`).slice(0, 200),
    content: words.content || `${sorted.length > 1 ? 'Holidays' : 'Holiday'} moved to ${daysText(sorted.map((m) => m.to))}.` });
}
const manilaToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(new Date());
// Adding a holiday posts its announcement too (owner, 2026-10-27, asked whether Add should do as Move: yes - an added
// holiday is one the employees may not know of), as the admin wrote it in the Add form, on its first day still to come.
// A holiday whose days are all past posts none (null): an announcement is never dated in the past, and such an add is a
// payroll fix. days: the days added
async function announceAdd(pool, { name, type, days, words }) {
  const sorted = days.slice().sort(), coming = sorted.filter((day) => day >= manilaToday()), kind = type === 'regular' ? 'regular' : 'special';
  if (!coming.length) return null;
  return announce(pool, { names: [name], days: sorted, day: coming[0], file: words.file || null,
    title: words.title || `Holiday: ${name}`.slice(0, 200),
    content: words.content || (sorted.length > 1 ? `${daysText(sorted)} are ${kind} holidays.` : `${monthDay(sorted[0])} is a ${kind} holiday.`) });
}
// Taking a holiday back: a short notice by itself (the × stays quick), in place of the holiday's earlier one; none when
// its days are past. owns: the own dates taken back; nowOn: where they were (the days that are workdays again); rest: the
// days of the same break that stay holidays ({ own, now }), named too, so the one notice left says all of it
async function announceTakenBack(pool, { name, owns, nowOn, rest }) {
  const back = nowOn.slice().sort(), coming = back.filter((day) => day >= manilaToday()), still = rest.map((r) => r.now).sort();
  if (!coming.length) return null;
  const content = (back.length > 1 ? `${daysText(back)} are workdays again.` : `${monthDay(back[0])} is a workday again.`)
    + (still.length ? ` ${daysText(still)} ${still.length > 1 ? 'are still holidays' : 'is still a holiday'}.` : '');
  return announce(pool, { names: [name], days: [...owns, ...rest.map((r) => r.own)].sort(), day: coming[0], file: null, title: `Holiday cancelled: ${name}`.slice(0, 200), content });
}
// Undo: one announcement in the short words, on the first own date. backs: [{ name, from: its own date, to }]
async function announceBack(pool, backs) {
  const sorted = backs.slice().sort((a, b) => (a.from < b.from ? -1 : 1)), names = [...new Set(sorted.map((m) => m.name))];
  return announce(pool, { names, days: sorted.map((m) => m.from), day: sorted[0].from, file: null,
    title: (names.length > 1 ? `Holiday moves cancelled: ${names.join(', ')}` : `Holiday move cancelled: ${names[0]}`).slice(0, 200),
    content: `${sorted.length > 1 ? 'Holidays' : 'Holiday'} moved back to ${daysText(sorted.map((m) => m.from))}.` });
}

// Every holiday the system knows, as the attendance check wants it: { 'YYYY-MM-DD': { name, type, nonWorking } }
function all() { return merged; }

// a moved holiday leaves its own date (an ordinary day again) for the new one; all leave before any arrives, so holidays
// moved in one go never land on each other's days
function withMoves(list, moved) {
  const out = { ...list };
  const going = moved.map((move) => [move, out[move.from]]).filter(([, holiday]) => holiday && holiday.nonWorking === true);
  going.forEach(([move]) => { delete out[move.from]; });
  going.forEach(([move, holiday]) => { out[move.to] = { ...holiday, moved_from: move.from, moved_by_name: move.by, ...(move.run ? { moved_run: move.run } : {}) }; });
  return out;
}

async function load(pool) {
  await pool.query(TABLE);
  await pool.query(MOVES_TABLE);
  if (!columns) columns = Promise.all(RUN_COLUMNS.map((sql) => pool.query(sql))).catch((error) => { columns = null; throw error; });
  await columns;
  const [rows] = await pool.query("SELECT DATE_FORMAT(holiday_date, '%Y-%m-%d') AS date, name, type, added_by_name, run_id FROM company_holidays ORDER BY holiday_date");
  const [moveRows] = await pool.query("SELECT DATE_FORMAT(from_date, '%Y-%m-%d') AS from_date, DATE_FORMAT(to_date, '%Y-%m-%d') AS to_date, moved_by_name, run_id FROM holiday_moves ORDER BY from_date");
  const next = {};
  rows.forEach((row) => { next[row.date] = { name: row.name, type: row.type === 'regular' ? 'regular' : 'special', nonWorking: true, added: true, added_by_name: row.added_by_name || '', ...(row.run_id ? { run: row.run_id } : {}) }; });
  added = next;
  moves = moveRows.map((row) => ({ from: row.from_date, to: row.to_date, by: row.moved_by_name || '', run: row.run_id || null }));
  merged = withMoves({ ...BUILT_IN, ...next }, moves);
  return merged;
}

// The holidays that go with the one on `date` when it is moved in one go, oldest first: the days added with it, or the
// holidays on the days next to it (Holy Week, Nov 1-2) - only ones on their own date. Just [date] when it stands alone.
function blockOf(date) {
  const here = merged[date];
  if (!here || here.nonWorking !== true || here.moved_from) return [date];
  const stays = (day) => !!merged[day] && merged[day].nonWorking === true && !merged[day].moved_from;
  const days = here.run ? Object.keys(added).filter((day) => added[day].run === here.run && stays(day)) : [date];
  if (!here.run) {
    for (let day = shiftDay(date, -1); stays(day) && !merged[day].run && days.length < TOGETHER_MAX; day = shiftDay(day, -1)) days.unshift(day);
    for (let day = shiftDay(date, 1); stays(day) && !merged[day].run && days.length < TOGETHER_MAX; day = shiftDay(day, 1)) days.push(day);
  }
  return days.sort();
}
// where a block goes when its first day goes to `to`: that day, then the next office days that are not a holiday
function placesFor(block, to) {
  const places = [to];
  for (let day = to; places.length < block.length;) {
    day = shiftDay(day, 1);
    if (WorkSchedule.isWorkday(day) && !(merged[day] && merged[day].nonWorking === true)) places.push(day);
  }
  return places;
}
// HR's days are read once and kept (and read again after each change); a read that failed is tried again next time
function ready(pool) {
  if (!loaded) loaded = load(pool).catch((error) => { loaded = null; throw error; });
  return loaded;
}
// For the attendance check: the list to use right now. If HR's days cannot be read, the built-in list still serves.
async function current(pool) {
  if (pool) { try { await ready(pool); } catch (error) { console.error('Holidays:', error.message); } }
  return merged;
}

// (run_days: how many days were added with it; block: the days that would move with it; moved_together: how many were
// moved with it - each only when more than one)
const listAll = () => Object.keys(merged).filter((date) => merged[date] && merged[date].nonWorking === true).sort().map((date) => {
  const h = merged[date], block = h.moved_from ? [date] : blockOf(date);
  const runDays = h.run ? Object.values(added).filter((x) => x.run === h.run).length : 0, together = h.moved_run ? moves.filter((m) => m.run === h.moved_run).length : 0;
  return { date, name: String(h.name || 'Holiday'), type: h.type === 'regular' ? 'regular' : 'special', added: h.added === true, added_by_name: h.added_by_name || '',
    ...(runDays > 1 ? { run_days: runDays } : {}), ...(block.length > 1 ? { block } : {}),
    ...(h.moved_from ? { moved_from: h.moved_from, moved_by_name: h.moved_by_name || '', ...(together > 1 ? { moved_together: together } : {}) } : {}) };
});

// The list the pages load (<script src="/philippine-holidays.js">): the file as it is, then HR's days put on top of it
// and the moves made (as withMoves does). Mounted before the static files, so every page that knows the built-in
// holidays knows the added and moved ones too.
function script(getPool) {
  let source = null;
  return async (req, res, next) => {
    try {
      if (source === null) source = fs.readFileSync(LIST_FILE, 'utf8');
      await current(getPool());
      const extra = Object.fromEntries(Object.entries(added).map(([date, h]) => [date, { name: h.name, type: h.type, nonWorking: true, added: true }]));
      const moved = moves.map((move) => [move.from, move.to]);
      res.set('Content-Type', 'application/javascript; charset=utf-8').set('Cache-Control', 'no-cache')
        .send(source + '\n;(function (list, extra, moved) { if (!list) return; for (var day in extra) list[day] = extra[day];'
          + ' var going = []; moved.forEach(function (m) { var h = list[m[0]]; if (h && h.nonWorking === true) going.push([m, h]); });'
          + ' going.forEach(function (g) { delete list[g[0][0]]; }); going.forEach(function (g) { var copy = {}; for (var k in g[1]) copy[k] = g[1][k]; copy.movedFrom = g[0][0]; list[g[0][1]] = copy; });'
          + ' })(typeof window !== "undefined" ? window.PhilippineHolidays : null, ' + JSON.stringify(extra).replace(/</g, '\\u003c') + ', ' + JSON.stringify(moved) + ');\n');
    } catch (error) { next(); } // (the plain file is served instead)
  };
}

function registerHolidays(app, getPool) {
  const start = (req, res, admin) => {
    const user = identity(req);
    if (!user || (admin && user.role !== 'admin')) { res.status(403).json({ message: admin ? 'Sign in as an admin to change the holidays.' : 'Sign in to see the holidays.' }); return null; }
    const pool = getPool();
    if (!pool) { res.status(503).json({ message: 'The holidays are unavailable. Connect the database and try again.' }); return null; }
    return { user, pool };
  };
  const fail = (res, error) => { console.error('Holidays:', error.message); res.status(503).json({ message: 'The holidays could not be read or saved. Check the database connection.' }); };

  app.get('/api/holidays', async (req, res) => {
    const ctx = start(req, res, false); if (!ctx) return;
    try { await ready(ctx.pool); res.set('Cache-Control', 'no-store').json({ holidays: listAll() }); }
    catch (error) { fail(res, error); }
  });

  app.post('/api/holidays', async (req, res) => {
    const ctx = start(req, res, true); if (!ctx) return;
    const body = req.body || {};
    const date = typeof body.date === 'string' ? body.date.trim() : '';
    const until = typeof body.until === 'string' && body.until.trim() ? body.until.trim() : '';
    const name = typeof body.name === 'string' ? body.name.replace(/\s+/g, ' ').trim() : '';
    const type = body.type === 'regular' || body.type === 'special' ? body.type : '';
    if (!isDay(date)) return res.status(400).json({ message: 'Choose the date of the holiday.' });
    if (until && (!isDay(until) || until < date)) return res.status(400).json({ message: 'Choose a last day on or after the first one.' });
    if (until && daysApart(date, until) >= RUN_DAYS) return res.status(400).json({ message: `A holiday of several days can be ${RUN_DAYS} days long at most.` });
    if (!name) return res.status(400).json({ message: 'Give the holiday a name.' });
    if (name.length > NAME_MAX) return res.status(400).json({ message: `A holiday’s name can be ${NAME_MAX} characters at most.` });
    if (!type) return res.status(400).json({ message: 'Choose whether it is a regular or a special holiday.' });
    const words = announcementWords(body);
    if (words.error) return res.status(400).json({ message: words.error });
    try {
      await ready(ctx.pool);
      const by = [Number.isInteger(Number(ctx.user.id)) ? Number(ctx.user.id) : null, String(ctx.user.name || ctx.user.full_name || ctx.user.username || '').slice(0, 120)];
      if (until && until !== date) {
        // several days: every office day from the first to the last that is not a holiday already (nor the own date of a
        // holiday moved away), all under one run_id
        const days = [];
        for (let day = date; day <= until; day = shiftDay(day, 1)) if (WorkSchedule.isWorkday(day) && !(merged[day] && merged[day].nonWorking === true) && !moves.some((move) => move.from === day)) days.push(day);
        if (!days.length) return res.status(409).json({ message: `No office day from ${dayText(date)} to ${dayText(until)} is free to be a holiday.` });
        const run = days.length > 1 ? newRun() : null;
        await ctx.pool.query('INSERT INTO company_holidays (holiday_date, name, type, added_by, added_by_name, run_id) VALUES ?', [days.map((day) => [day, name, type, ...by, run])]);
        loaded = null; await ready(ctx.pool);
        const note = await payslipStale.mark(ctx.pool, { from: days[0], to: days[days.length - 1], what: `holiday added: ${name}`, by: ctx.user.name });
        const posted = await announceAdd(ctx.pool, { name, type, days, words });
        return res.status(201).json({ holidays: listAll(), added_days: days, payslip_note: note, announced: posted !== null, announcement_note: posted || '' });
      }
      const there = merged[date];
      if (there && there.nonWorking === true) return res.status(409).json({ message: `That day is already a holiday: ${there.name || 'Holiday'}.` });
      // (the own date of a holiday that was moved away: the move is undone first, or the two would be one day)
      const away = moves.find((move) => move.from === date);
      if (away) return res.status(409).json({ message: `That day’s holiday was moved to ${dayText(away.to)}. Undo the move first.` });
      await ctx.pool.query('INSERT INTO company_holidays (holiday_date, name, type, added_by, added_by_name) VALUES (?, ?, ?, ?, ?)', [date, name, type, ...by]);
      loaded = null; await ready(ctx.pool);
      // (a holiday on a day whose payslips were already made: those payslips are marked - payslip-stale.js)
      const note = await payslipStale.mark(ctx.pool, { from: date, what: `holiday added: ${name}`, by: ctx.user.name });
      const posted = await announceAdd(ctx.pool, { name, type, days: [date], words });
      res.status(201).json({ holidays: listAll(), added_days: [date], payslip_note: note, announced: posted !== null, announcement_note: posted || '' });
    } catch (error) {
      if (error && error.code === 'ER_DUP_ENTRY') return res.status(409).json({ message: 'That day is already a holiday.' });
      fail(res, error);
    }
  });

  app.delete('/api/holidays/:date', async (req, res) => {
    const ctx = start(req, res, true); if (!ctx) return;
    const date = String(req.params.date || '');
    if (!isDay(date)) return res.status(400).json({ message: 'Choose the holiday to take back.' });
    try {
      await ready(ctx.pool);
      const own = (merged[date] && merged[date].moved_from) || date; // (a moved one: taken back from its own date, move and all)
      if (!added[own]) return res.status(merged[date] && merged[date].nonWorking === true ? 409 : 404).json({ message: merged[date] && merged[date].nonWorking === true ? 'That holiday is part of the built-in list and cannot be taken back here.' : 'No added holiday is on that day.' });
      // ?all=1: every day added with it (each from wherever it is now)
      const owns = req.query.all === '1' && added[own].run ? Object.keys(added).filter((day) => added[day].run === added[own].run) : [own];
      const nowOn = owns.map((day) => { const move = moves.find((m) => m.from === day); return move ? move.to : day; });
      const name = added[own].name, run = added[own].run;
      await ctx.pool.query('DELETE FROM holiday_moves WHERE from_date IN (?)', [owns]);
      await ctx.pool.query('DELETE FROM company_holidays WHERE holiday_date IN (?)', [owns]);
      loaded = null; await ready(ctx.pool);
      const notes = [];
      for (const day of nowOn) notes.push(await payslipStale.mark(ctx.pool, { from: day, what: 'holiday taken back', by: ctx.user.name }));
      // (one day of a break taken back: the days left of it, where they are now)
      const rest = run ? Object.keys(added).filter((day) => added[day].run === run).map((day) => ({ own: day, now: (moves.find((m) => m.from === day) || {}).to || day })) : [];
      const posted = await announceTakenBack(ctx.pool, { name, owns, nowOn, rest });
      res.json({ holidays: listAll(), taken_back: nowOn.sort(), payslip_note: [...new Set(notes.filter(Boolean))].join(' '), announced: posted !== null, announcement_note: posted || '' });
    } catch (error) { fail(res, error); }
  });

  // Move: the holiday now on :date (on its own date, or moved there before) goes to another office day, up to MOVE_DAYS
  // from its own date; its own date is an ordinary workday from then on. Moving it onto its own date is the undo.
  app.post('/api/holidays/:date/move', async (req, res) => {
    const ctx = start(req, res, true); if (!ctx) return;
    const date = String(req.params.date || '');
    const to = typeof (req.body || {}).to === 'string' ? req.body.to.trim() : '';
    const together = (req.body || {}).together === true;
    if (!isDay(date)) return res.status(400).json({ message: 'Choose the holiday to move.' });
    if (!isDay(to)) return res.status(400).json({ message: 'Choose the date to move the holiday to.' });
    const words = announcementWords(req.body || {});
    if (words.error) return res.status(400).json({ message: words.error });
    try {
      await ready(ctx.pool);
      const holiday = merged[date];
      if (!holiday || holiday.nonWorking !== true) return res.status(404).json({ message: 'There is no holiday on that day to move.' });
      const by = [Number.isInteger(Number(ctx.user.id)) ? Number(ctx.user.id) : null, String(ctx.user.name || ctx.user.full_name || ctx.user.username || '').slice(0, 120)];
      // together: the days that belong to it go in one go (blockOf), to `to` and the office days after it (placesFor)
      const block = together ? blockOf(date) : [date];
      if (block.length > 1) {
        if (!WorkSchedule.isWorkday(to)) return res.status(400).json({ message: `${weekdayOf(to)} is not an office day. Choose a weekday.` });
        if (merged[to] && merged[to].nonWorking === true) return res.status(409).json({ message: `That day is already a holiday: ${merged[to].name || 'Holiday'}.` });
        const places = placesFor(block, to), far = block.findIndex((day, i) => daysApart(day, places[i]) > MOVE_DAYS);
        if (far >= 0) return res.status(400).json({ message: `${merged[block[far]].name || 'A holiday'} would go more than three months from its own date. Choose a nearer day.` });
        const run = newRun();
        await ctx.pool.query('INSERT INTO holiday_moves (from_date, to_date, moved_by, moved_by_name, run_id) VALUES ?', [block.map((day, i) => [day, places[i], ...by, run])]);
        loaded = null; await ready(ctx.pool);
        const notes = [];
        for (const [i, day] of block.entries()) {
          const what = `holiday moved: ${merged[places[i]] ? merged[places[i]].name : 'Holiday'}, ${dayText(day)} to ${dayText(places[i])}`;
          notes.push(await payslipStale.mark(ctx.pool, { from: day, what, by: ctx.user.name }), await payslipStale.mark(ctx.pool, { from: places[i], what, by: ctx.user.name }));
        }
        const posted = await announceMove(ctx.pool, block.map((day, i) => ({ name: merged[places[i]] ? merged[places[i]].name : 'Holiday', from: day, to: places[i] })), words);
        return res.json({ holidays: listAll(), moved: block.map((day, i) => ({ from: day, to: places[i] })), payslip_note: [...new Set(notes.filter(Boolean))].join(' '), announcement_note: posted });
      }
      const own = holiday.moved_from || date;
      if (to === date) return res.status(400).json({ message: 'The holiday is on that day already. Choose another date.' });
      if (to === own) return res.status(400).json({ message: 'That is the holiday’s own date. Use “Undo move” to put it back.' });
      if (merged[to] && merged[to].nonWorking === true) return res.status(409).json({ message: `That day is already a holiday: ${merged[to].name || 'Holiday'}.` });
      if (Math.abs(Date.parse(to + 'T00:00:00Z') - Date.parse(own + 'T00:00:00Z')) > MOVE_DAYS * 86400000) return res.status(400).json({ message: 'A holiday can be moved up to three months before or after its own date.' });
      if (!WorkSchedule.isWorkday(to)) return res.status(400).json({ message: `${weekdayOf(to)} is not an office day. Choose a weekday.` });
      // (moved again on its own: it leaves the group it was moved with)
      await ctx.pool.query('INSERT INTO holiday_moves (from_date, to_date, moved_by, moved_by_name, run_id) VALUES (?, ?, ?, ?, NULL) ON DUPLICATE KEY UPDATE to_date = VALUES(to_date), moved_by = VALUES(moved_by), moved_by_name = VALUES(moved_by_name), moved_at = CURRENT_TIMESTAMP, run_id = NULL',
        [own, to, ...by]);
      loaded = null; await ready(ctx.pool);
      // (both days change: the one it leaves and the one it comes to - made payslips on either are marked)
      const what = `holiday moved: ${holiday.name || 'Holiday'}, ${dayText(date)} to ${dayText(to)}`;
      const notes = [await payslipStale.mark(ctx.pool, { from: date, what, by: ctx.user.name }), await payslipStale.mark(ctx.pool, { from: to, what, by: ctx.user.name })];
      const posted = await announceMove(ctx.pool, [{ name: holiday.name || 'Holiday', from: own, to }], words);
      res.json({ holidays: listAll(), payslip_note: [...new Set(notes.filter(Boolean))].join(' '), announcement_note: posted });
    } catch (error) {
      if (error && error.code === 'ER_DUP_ENTRY') return res.status(409).json({ message: 'That day is already a holiday.' });
      fail(res, error);
    }
  });

  // Undo: the holiday moved to :date goes back to its own date, and :date is an ordinary day again
  app.delete('/api/holidays/:date/move', async (req, res) => {
    const ctx = start(req, res, true); if (!ctx) return;
    const date = String(req.params.date || '');
    if (!isDay(date)) return res.status(400).json({ message: 'Choose the moved holiday.' });
    try {
      await ready(ctx.pool);
      const holiday = merged[date];
      if (!holiday || !holiday.moved_from) return res.status(404).json({ message: 'No moved holiday is on that day.' });
      // (moved in one go with others: they all go back)
      const back = holiday.moved_run ? moves.filter((move) => move.run === holiday.moved_run) : moves.filter((move) => move.from === holiday.moved_from);
      const { notes, posted } = await undoMoves(ctx.pool, back, ctx.user.name);
      res.json({ holidays: listAll(), moved_back: back.map((move) => ({ from: move.to, to: move.from })), payslip_note: [...new Set(notes.filter(Boolean))].join(' '), announcement_note: posted });
    } catch (error) { fail(res, error); }
  });
}

// Undo moves: their rows go, the payslips of the days touched are marked, and the short "move cancelled" notice takes
// the place of the move's announcement. Used by Undo above and by deleting the move's announcement (below).
async function undoMoves(pool, back, by) {
  await pool.query('DELETE FROM holiday_moves WHERE from_date IN (?)', [back.map((move) => move.from)]);
  loaded = null; await ready(pool);
  const notes = [];
  for (const move of back) {
    const what = `holiday moved back: ${merged[move.from] ? merged[move.from].name : 'Holiday'}, ${dayText(move.to)} to ${dayText(move.from)}`;
    notes.push(await payslipStale.mark(pool, { from: move.to, what, by }), await payslipStale.mark(pool, { from: move.from, what, by }));
  }
  const posted = await announceBack(pool, back.map((move) => ({ name: merged[move.from] ? merged[move.from].name : 'Holiday', from: move.from, to: move.to })));
  return { notes, posted };
}
// Deleting the announcement of a move still in force undoes the move (owner, 2026-10-30: "deleted announcement that is
// related to holiday moving reflect to move", chose "Delete also undoes the move" - the delete window says so first).
// The announcement is found by the holidays' own dates this file saved with it (holiday_dates); the days moved in one
// go go back together. Returns the days moved back ({ from: where it was, to: its own date }), [] when none.
async function undoMoveOfAnnouncement(pool, holidayDates, by) {
  const own = String(holidayDates || '').split(',').filter(isDay);
  if (!own.length) return [];
  await ready(pool);
  const hit = moves.filter((move) => own.includes(move.from)), runs = new Set(hit.map((move) => move.run).filter(Boolean));
  if (!hit.length) return [];
  const back = moves.filter((move) => own.includes(move.from) || (move.run && runs.has(move.run)));
  await undoMoves(pool, back, by);
  return back.map((move) => ({ from: move.to, to: move.from }));
}

module.exports = { registerHolidays, script, all, current, ready, undoMoveOfAnnouncement };
