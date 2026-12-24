// Maintenance mode (owner, 2026-10-23). The admin turns it on from the profile menu (public/app.js); employees then see
// the maintenance page (public/maintenance.html) instead of the system, and the server refuses everything else they
// ask, so it can not be gone around. On that page they can still record Time In and Time Out, so no one is marked late
// or absent because of it. Admins are not affected. The setting is a small file in data/ (not the database): it
// survives a restart and still answers while MySQL is being worked on.
const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, 'data', 'maintenance.json');
const OFF = Object.freeze({ on: false });
const MESSAGE_MAX = 300;
// What an employee can still ask while it is on: signing in and out (a Time In needs a sign-in), the maintenance page's
// own questions, and Time In / Time Out with today's own records (to know which one comes next). /api/secure-door says
// only which port the secure address is on: a phone needs it to reach the camera (owner, 2026-10-27: phones could not
// time in during maintenance).
const EMPLOYEE_API = new Set(['/api/maintenance', '/api/login', '/api/logout', '/api/whoami', '/api/set-password', '/api/notifications/events', '/api/secure-door']);
// The pages an employee can still open: the maintenance page and the sign-in page.
const EMPLOYEE_PAGES = new Set(['/', '/index.html', '/login.html', '/maintenance.html']);

let state = read();
function read() {
  try {
    const saved = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    return saved && saved.on === true ? saved : OFF;
  } catch { return OFF; }
}
// Written beside the old file, then put in its place: a failed write leaves the setting as it was
function save(next) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE + '.tmp', JSON.stringify(next, null, 2));
  fs.renameSync(FILE + '.tmp', FILE);
  state = next;
}
// What anyone may know: on or off, the admin's message and the day and time it should be over (never who turned it on)
const shown = () => (state.on ? { on: true, message: state.message || '', backBy: state.backBy || '', backByDate: state.backByDate || '', since: state.since } : { on: false });
const manilaDay = (date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(date);
// The "Back by" day: a real date, from today (in Manila) to a year from now
function dayProblem(day) {
  const [y, m, d] = day.split('-').map(Number), real = new Date(Date.UTC(y, m - 1, d));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || real.getUTCFullYear() !== y || real.getUTCMonth() !== m - 1 || real.getUTCDate() !== d) return 'Choose a valid date for "Back by".';
  if (day < manilaDay(new Date())) return 'The "Back by" date has already passed.';
  if (day > manilaDay(new Date(Date.now() + 366 * 86400000))) return 'Choose a "Back by" date within the next year.';
  return '';
}

function registerMaintenance(app, { identity, broadcast }) {
  // Before the pages and the other routes, so an employee is turned back before anything else answers
  app.use((req, res, next) => {
    if (!state.on) return next();
    const user = identity(req);
    if (!user || user.role === 'admin') return next(); // (signed out: the sign-in page as usual; admins: as always)
    // (in small letters: Express answers /API/... and the files /PAGE.HTML in any capitals, so those are held back too)
    const where = req.path.toLowerCase();
    if (where.startsWith('/api/')) {
      if (EMPLOYEE_API.has(where) || (where === '/api/attendance' && req.method === 'POST') || (where === '/api/attendance-history' && req.method === 'GET')) return next();
      // (a page that was open when it went on gets this, and app.js opens the maintenance page)
      return res.status(503).set('X-Maintenance', '1').json({ maintenance: true, message: 'The system is under maintenance. It will be back soon.' });
    }
    if ((req.method === 'GET' || req.method === 'HEAD') && (where.endsWith('.html') || where === '/') && !EMPLOYEE_PAGES.has(where)) return res.redirect(302, '/maintenance.html');
    next();
  });

  app.get('/api/maintenance', (req, res) => res.set('Cache-Control', 'no-store').json(shown()));

  app.post('/api/maintenance', (req, res) => {
    const user = identity(req);
    if (!user || user.role !== 'admin') return res.status(403).json({ message: 'Only an admin can turn maintenance mode on or off.' });
    const { on, message = '', backBy = '', backByDate = '' } = req.body || {};
    if (typeof on !== 'boolean' || typeof message !== 'string' || typeof backBy !== 'string' || typeof backByDate !== 'string') return res.status(400).json({ message: 'Choose on or off.' });
    if (message.trim().length > MESSAGE_MAX) return res.status(400).json({ message: `Keep the message under ${MESSAGE_MAX} characters.` });
    if (backBy && !/^([01]\d|2[0-3]):[0-5]\d$/.test(backBy)) return res.status(400).json({ message: 'Choose a valid time for "Back by".' });
    const dayWrong = on && backByDate ? dayProblem(backByDate) : '';
    if (dayWrong) return res.status(400).json({ message: dayWrong });
    // (a time alone means today; today's time must still be to come)
    const nowClock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Manila', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());
    if (on && backBy && (!backByDate || backByDate === manilaDay(new Date())) && backBy <= nowClock) return res.status(400).json({ message: 'That "Back by" time has already passed today. Choose a later time, or a date.' });
    try {
      save(on ? { on: true, message: message.trim(), backBy, backByDate, since: new Date().toISOString(), by: user.name || '' } : OFF);
    } catch (error) {
      console.error('[maintenance] could not be saved:', error.message);
      return res.status(500).json({ message: 'Maintenance mode could not be saved. Nothing was changed.' });
    }
    console.log(`[maintenance] turned ${on ? 'on' : 'off'} by ${user.name || 'an admin'}`);
    broadcast(); // (every open page asks again: the employees' open the maintenance page, the admins' show the bar)
    res.json(shown());
  });
}

module.exports = { registerMaintenance, isOn: () => state.on };
