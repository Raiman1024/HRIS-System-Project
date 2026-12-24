// A picture of every payslip, kept in the project folder (owner asked 2026-10-12: "add a payroll folder as well so it can
// be generated the photo of the payroll and saved it on the test folder, make sure to create a folder as well so it
// can't be confused").
//     payroll-photos/<2026-10 October 2026>/<15th payroll | 30th payroll>/<Employee name> (ID n) - October 2026 15th payroll.jpg
// One folder per month, inside it one per payroll, inside that one picture per employee - the payslip as HR's "View"
// shows it. A payslip that is not final yet has "(not final yet)" at the end of its file name until its cutoff is over.
//
// How the picture is made: the server opens its own page (public/payslip-photo.html) in a hidden browser - the Microsoft
// Edge that Windows comes with, or Chrome - draws the payslip there with the page's own code and styles, and saves what
// it sees. Nothing shows on screen; the hidden browser starts empty each time and is closed when the pictures are done.
//
// The pictures follow the payslips by themselves: whenever something is saved (and every few minutes, for what the
// server changes on its own) the payslips are compared with the pictures on record - a new, changed or signed payslip
// is photographed again, a removed payslip's picture is taken away. They are copies for the office: moving or deleting
// one changes nothing in the system (a missing one is made again). The folder is never served by the web server.
// Each picture's place is kept in payslip_photos, written like a served path ('/payroll-photos/...'), so removing an
// employee takes their pictures along with their other files and putting them back returns them (employee-removal.js).
// PAYROLL_PHOTOS=off switches all of this off; PAYROLL_PHOTO_BROWSER names another browser to use.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { identity, issueSession } = require('./notifications');

const DIR = path.join(__dirname, 'payroll-photos');
const PUBLIC = '/payroll-photos/';
const VERSION = 2; // raise it when the picture itself should look different: every payslip is photographed again
const BATCH = 60; // pictures per pass (a long backlog is worked off a pass at a time)
const SCALE = 2; // the camera's pixels per page pixel (sharp pictures; the PDF page is the picture at this scale)
// The pictures in the folder: JPEG at three quarters of the camera's scale - 1440 px wide, about a third of a PNG's size
// (owner, 2026-12-03: the folder was 131 MB of 1920 px PNGs, 0.7 MB each). The signed PDFs still print a full-scale PNG.
const PHOTO = { format: 'jpeg', quality: 85, scale: 0.75 };
const TABLE = `CREATE TABLE IF NOT EXISTS payslip_photos (
  employee_id INT NOT NULL,
  month CHAR(7) NOT NULL,
  period INT NOT NULL,
  photo_path VARCHAR(500) NOT NULL,
  stamp CHAR(40) NOT NULL,
  made_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (employee_id, month, period)
)`;
const NOTE = [
  'PAYROLL PHOTOS - a picture of every payslip, made by the HR system',
  '',
  'One folder per month. Inside it, "15th payroll" and "30th payroll". Inside those, one picture per',
  'employee, named with the employee, the month and the payroll.',
  '',
  'A payslip that is not final yet has "(not final yet)" at the end of its name. Once its cutoff is over',
  'the picture is made again without it. A payslip that is changed or signed is photographed again too,',
  'and a removed payslip\'s picture is taken away.',
  '',
  'These are copies. Moving, renaming or deleting a picture here changes nothing in the system; a missing',
  'one is made again within a few minutes.',
  '',
  'When an employee is removed from the system, their pictures here go with them into their backup copy',
  '(the removed-employees folder).',
  ''
].join('\r\n');

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
// a name Windows takes for a file or a folder: readable, not too long, nothing that means something in a path
const plain = (text, max) => String(text || '').normalize('NFC').replace(/[\u0000-\u001f<>:"/\\|?*#]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max).replace(/[. ]+$/, '');
const monthFolder = (year, month) => `${year}-${String(month).padStart(2, '0')} ${MONTHS[month - 1]} ${year}`;
const payrollName = (period) => (Number(period) === 2 ? '30th payroll' : '15th payroll');
// where a payslip's picture belongs: '/payroll-photos/2026-10 October 2026/15th payroll/ANA TIMES (ID 14) - October 2026 15th payroll.jpg'
// (until 2026-12-03 a .png: a picture under that name is made again as a .jpg and the .png goes, as for a renamed one)
function placeOf(slip, who, open) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(slip.month || '')), month = match ? Number(match[2]) : 0;
  if (!match || month < 1 || month > 12) return '';
  const person = `${plain((who && (who.full_name || who.username)) || '', 50) || 'Employee'} (ID ${slip.employee_id})`;
  return `${PUBLIC}${monthFolder(match[1], month)}/${payrollName(slip.period)}/${person} - ${MONTHS[month - 1]} ${match[1]} ${payrollName(slip.period)}${open ? ' (not final yet)' : ''}.jpg`;
}
const diskOf = (place) => { const at = path.resolve(DIR, String(place || '').slice(PUBLIC.length)); return String(place || '').startsWith(PUBLIC) && at.startsWith(DIR + path.sep) ? at : ''; };
const foldersIn = (dir) => { try { return fs.readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name); } catch { return []; } };
const openFolder = () => { fs.mkdirSync(DIR, { recursive: true }); if (!fs.existsSync(path.join(DIR, '_READ ME.txt'))) fs.writeFileSync(path.join(DIR, '_READ ME.txt'), NOTE); };
// Folders left with nothing in them (a month, a payroll) are taken away; a folder with anything in it stays.
function prune() {
  for (const month of foldersIn(DIR)) {
    if (!/^\d{4}-\d{2} /.test(month)) continue;
    const at = path.join(DIR, month);
    for (const payroll of foldersIn(at)) { try { fs.rmdirSync(path.join(at, payroll)); } catch { /* something is in it */ } }
    try { fs.rmdirSync(at); } catch { /* something is in it */ }
  }
}

let ready = null;
const ensureTable = (pool) => { if (!ready) ready = pool.query(TABLE).catch((error) => { ready = null; throw error; }); return ready; };
const none = (error) => { if (error && error.code === 'ER_NO_SUCH_TABLE') return [[]]; throw error; };
const keyOf = (row) => `${row.employee_id}|${row.month}|${row.period}`;
const isOpen = (slip) => { try { const detail = typeof slip.attendance_detail === 'string' ? JSON.parse(slip.attendance_detail) : slip.attendance_detail; return !!detail && detail.open === true; } catch { return false; } };
// what of the employee shows on a payslip
const SHOWN = ['full_name', 'username', 'position', 'department', 'date_hired', 'sss', 'philhealth', 'tin', 'pagibig', 'profile_image'];

// Which of these pictures are in the folder: each month's payroll folder read once, without holding up the server
// (2026-10-22: one check per payslip on the server's own thread - with 6000 payslips it was held up for seconds, every
// 3 minutes and after every save). Windows names ignore capitals, as the checks did.
async function picturesOnDisk(places) {
  const fold = process.platform === 'win32' ? (name) => name.toLowerCase() : (name) => name;
  const folders = new Map();
  for (const place of places) { const file = diskOf(place); if (file) folders.set(path.dirname(file), null); }
  await Promise.all([...folders.keys()].map(async (folder) => {
    folders.set(folder, new Set(await fs.promises.readdir(folder).then((names) => names.map(fold), () => [])));
  }));
  return (place) => { const file = diskOf(place); return !!file && folders.get(path.dirname(file)).has(fold(path.basename(file))); };
}

// The payslips that need a picture (new, changed, signed, renamed, or its picture is gone from the folder), and the
// pictures whose payslip is no longer there.
async function findWork(pool) {
  await ensureTable(pool);
  const [photos] = await pool.query('SELECT * FROM payslip_photos');
  const [slips] = await pool.query('SELECT * FROM employee_payslips').catch(none);
  const have = new Map(photos.map((row) => [keyOf(row), row])), todo = [], current = new Set(), unchanged = [];
  if (slips.length) {
    const ids = [...new Set(slips.map((slip) => slip.employee_id))];
    const [people] = await pool.query('SELECT * FROM users WHERE id IN (?)', [ids]);
    const [signs] = await pool.query('SELECT id, employee_id, month, period, fingerprint, signed_at FROM payslip_signatures WHERE employee_id IN (?) ORDER BY id', [ids]).catch(none);
    const [dates] = await pool.query('SELECT * FROM payroll_dates WHERE employee_id IN (?) ORDER BY month, period', [ids]).catch(none);
    const whoIs = new Map(people.map((person) => [String(person.id), person]));
    // each payslip's signatures and its month's dates, found once (searching the whole lists for every payslip grew with
    // payslips times signatures)
    const group = (rows, keyFor) => { const map = new Map(); rows.forEach((row) => { const k = keyFor(row); if (!map.has(k)) map.set(k, []); map.get(k).push(row); }); return map; };
    const signsOf = group(signs, keyOf), datesOf = group(dates, (date) => `${date.employee_id}|${date.month}`);
    for (const slip of slips) {
      const who = whoIs.get(String(slip.employee_id));
      if (!who) continue; // a payslip without its employee: nothing to photograph
      const open = isOpen(slip), place = placeOf(slip, who, open);
      if (!place) continue;
      const key = keyOf(slip);
      current.add(key);
      const stamp = crypto.createHash('sha1').update(JSON.stringify([VERSION, slip, SHOWN.map((field) => who[field] ?? null),
        signsOf.get(key) || [], datesOf.get(`${slip.employee_id}|${slip.month}`) || []])).digest('hex');
      const had = have.get(key);
      const item = { key, employee_id: slip.employee_id, month: slip.month, period: Number(slip.period), name: who.full_name || who.username || 'Employee', place, stamp, had: had ? had.photo_path : '' };
      if (!had || had.stamp !== stamp || had.photo_path !== place) todo.push(item);
      else unchanged.push(item); // (its picture is current - if it is still in the folder)
    }
  }
  const onDisk = await picturesOnDisk(unchanged.map((item) => item.had));
  unchanged.forEach((item) => { if (!onDisk(item.had)) todo.push(item); });
  return { todo, gone: photos.filter((row) => !current.has(keyOf(row))), photos: photos.length };
}

// ---- the hidden browser
const BROWSERS = () => [process.env.PAYROLL_PHOTO_BROWSER, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe') : '',
  '/usr/bin/microsoft-edge', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];
const findBrowser = () => BROWSERS().find((file) => file && fs.existsSync(file)) || '';
// Opens the browser on the server's own payslip page, signed in as HR for itself. It is driven through a pipe: no port
// is opened and nothing else on the computer can reach it. Answers { shoot(item) -> the picture, close() }.
// (2026-11-20: since its update of Nov 19 (version 157), Edge starts itself a second time when it finds a Windows
// compatibility setting in its surroundings (__COMPAT_LAYER - here "DetectorsAppHealth", passed down from the program
// that started the server). The second Edge has no pipe, so every picture and signed PDF failed with "the browser
// closed". The browser now starts without that setting, and Edge is told not to start again; Chrome ignores the flag.)
async function openCamera(base, token) {
  const browser = findBrowser();
  if (!browser) throw Object.assign(new Error('Microsoft Edge (or Chrome) was not found on this computer, so payslip pictures cannot be made.'), { code: 'NO_BROWSER' });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'hr-payslip-photo-'));
  const env = { ...process.env }; delete env.__COMPAT_LAYER;
  const child = spawn(browser, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--hide-scrollbars', '--mute-audio', '--edge-skip-compat-layer-relaunch', '--user-data-dir=' + profile, '--remote-debugging-pipe', 'about:blank'],
    { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], windowsHide: true, env });
  const toBrowser = child.stdio[3], fromBrowser = child.stdio[4], waiting = new Map();
  let seq = 0, rest = Buffer.alloc(0), over = false;
  const stopAll = (why) => { over = true; for (const [, answer] of waiting) answer({ error: { message: why } }); waiting.clear(); };
  fromBrowser.on('data', (chunk) => {
    rest = Buffer.concat([rest, chunk]);
    for (let at = rest.indexOf(0); at >= 0; at = rest.indexOf(0)) {
      let message = null;
      try { message = JSON.parse(rest.subarray(0, at).toString('utf8')); } catch { /* not for us */ }
      rest = rest.subarray(at + 1);
      if (message && message.id && waiting.has(message.id)) { const answer = waiting.get(message.id); waiting.delete(message.id); answer(message); }
    }
  });
  toBrowser.on('error', () => {}); fromBrowser.on('error', () => {});
  child.on('error', (error) => stopAll('the browser could not start: ' + error.message));
  child.on('exit', () => stopAll('the browser closed'));
  const send = (method, params = {}, session = '', ms = 30000) => new Promise((resolve, reject) => {
    if (over) return reject(new Error('the browser closed'));
    const id = ++seq, timer = setTimeout(() => { waiting.delete(id); reject(new Error(method + ' took too long')); }, ms);
    waiting.set(id, (message) => { clearTimeout(timer); if (message.error) reject(new Error(method + ': ' + message.error.message)); else resolve(message.result); });
    try { toBrowser.write(JSON.stringify({ id, method, params, ...(session ? { sessionId: session } : {}) }) + '\0'); } catch (error) { clearTimeout(timer); waiting.delete(id); reject(error); }
  });
  const close = async () => {
    const gone = new Promise((resolve) => (child.exitCode !== null ? resolve() : child.once('exit', resolve)));
    await send('Browser.close', {}, '', 4000).catch(() => {});
    await Promise.race([gone, new Promise((resolve) => setTimeout(resolve, 4000))]);
    if (child.exitCode === null) { try { child.kill(); } catch { /* already gone */ } await Promise.race([gone, new Promise((resolve) => setTimeout(resolve, 2000))]); }
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 300 }); } catch { /* Windows may still hold a file: it is in the temp folder */ }
  };
  try {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId: page } = await send('Target.attachToTarget', { targetId, flatten: true });
    await send('Page.enable', {}, page);
    await send('Network.enable', {}, page);
    await send('Emulation.setDeviceMetricsOverride', { width: 1040, height: 1200, deviceScaleFactor: SCALE, mobile: false }, page);
    await send('Network.setCookie', { name: 'hr_notifications', value: token, url: base, httpOnly: true, sameSite: 'Strict' }, page);
    await send('Page.navigate', { url: base + '/payslip-photo.html' }, page);
    const value = async (expression, ms) => { const answer = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, page, ms); if (answer.exceptionDetails) throw new Error(String((answer.exceptionDetails.exception && answer.exceptionDetails.exception.description) || answer.exceptionDetails.text).slice(0, 200)); return answer.result ? answer.result.value : undefined; };
    let loaded = false, paper = '', paperTab = '';
    for (let i = 0; i < 80 && !loaded; i += 1) { loaded = await value('document.readyState === "complete" && !!window.payslipPhoto').catch(() => false); if (!loaded) await new Promise((resolve) => setTimeout(resolve, 250)); }
    if (!loaded) throw new Error('the payslip page did not open in the hidden browser');
    return {
      close,
      // A PNG at the camera's full scale (print reads its size from the PNG), or what `how` asks: the folder's PHOTO
      async shoot(item, how = {}) {
        // (the payslip's tab in front first: Chrome draws only the tab in front, so with the PDF tab open the payslip would
        // wait for ever - 2026-11-20)
        await send('Target.activateTarget', { targetId }).catch(() => {});
        const drawn = JSON.parse(await value(`window.payslipPhoto.show(${JSON.stringify(item.employee_id)}, ${JSON.stringify(item.month)}, ${JSON.stringify(item.period)}, ${JSON.stringify(item.name)}).then((v) => JSON.stringify(v), (e) => JSON.stringify({ ok: false, why: String(e && e.message) }))`, 40000) || '{}');
        if (!drawn.ok || !(drawn.width > 0) || !(drawn.height > 0)) throw new Error(drawn.why || 'the payslip was not drawn');
        const jpeg = how.format === 'jpeg';
        const shot = await send('Page.captureScreenshot', { format: jpeg ? 'jpeg' : 'png', ...(jpeg ? { quality: how.quality || 85 } : {}), captureBeyondViewport: true, clip: { x: drawn.x, y: drawn.y, width: drawn.width, height: drawn.height, scale: how.scale || 1 } }, page, 40000);
        const picture = Buffer.from(shot.data || '', 'base64');
        if (picture.length < 2000 || picture.subarray(0, jpeg ? 3 : 8).toString('hex') !== (jpeg ? 'ffd8ff' : '89504e470d0a1a0a')) throw new Error('the picture came out empty');
        return picture;
      },
      // A picture as a PDF, printed by the same hidden browser in a second tab (2026-11-19, the signed payslips:
      // signed-payslips.js): one page exactly the payslip's size - its picture edge to edge, no white around it (owner,
      // 2026-11-20: "can you do on the pdf exactly the sized of it no white background?"; until then an A4 page with 10mm
      // margins, a long payslip made smaller). The page is the picture's own size (its PNG header) at the camera's scale.
      async print(picture, title) {
        if (!paper) {
          const { targetId: tab } = await send('Target.createTarget', { url: 'about:blank' });
          paperTab = tab;
          paper = (await send('Target.attachToTarget', { targetId: tab, flatten: true })).sessionId;
          await send('Page.enable', {}, paper);
        }
        await send('Target.activateTarget', { targetId: paperTab }).catch(() => {}); // (this tab in front, as for shoot)
        const name = String(title || 'Payslip').replace(/[<>&"]/g, ' ');
        const w = picture.readUInt32BE(16) / SCALE, h = picture.readUInt32BE(20) / SCALE;
        if (!(w > 2 && h > 2)) throw new Error('the payslip picture has no size');
        // (the page is 2px shorter than the picture: printing rounds the page up a little, which left a white hairline
        // under the payslip - now the payslip's own plain bottom edge runs past the page instead)
        const ph = Math.floor(h) - 2;
        const html = `<!doctype html><html><head><meta charset="utf-8"><title>${name}</title><style>@page { size: ${w}px ${ph}px; margin: 0; }`
          + ` html, body { margin: 0; padding: 0; width: ${w}px; height: ${ph}px; overflow: hidden; background: #fff; } img { display: block; width: ${w}px; height: ${h}px; }`
          + `</style></head><body><img alt="" src="data:image/png;base64,${picture.toString('base64')}"></body></html>`;
        const { frameTree } = await send('Page.getFrameTree', {}, paper);
        await send('Page.setDocumentContent', { frameId: frameTree.frame.id, html }, paper);
        const drawn = await send('Runtime.evaluate', { expression: 'document.images[0].decode().then(() => document.images[0].naturalWidth)', awaitPromise: true, returnByValue: true }, paper, 30000);
        if (!(drawn && drawn.result && drawn.result.value > 0)) throw new Error('the payslip did not show on the page to print');
        // (one page: a part of a point left over by rounding never makes a second, empty one)
        const printed = await send('Page.printToPDF', { preferCSSPageSize: true, printBackground: true, pageRanges: '1' }, paper, 60000);
        const pdf = Buffer.from(printed.data || '', 'base64');
        if (pdf.length < 2000 || pdf.subarray(0, 5).toString('latin1') !== '%PDF-') throw new Error('the PDF came out empty');
        return pdf;
      }
    };
  } catch (error) { await close(); throw error; }
}

// One pass: pictures of removed payslips go, then every payslip that needs one is photographed.
async function pass(getPool, options, state) {
  const pool = getPool();
  if (!pool) return { made: 0, removed: 0, waiting: 0, problem: 'The database is not connected yet.' };
  const work = await findWork(pool);
  let made = 0, removed = 0;
  openFolder();
  for (const row of work.gone) {
    const file = diskOf(row.photo_path);
    try { if (file) fs.unlinkSync(file); } catch (error) { if (error.code !== 'ENOENT') { console.error('Payroll photos:', error.message); continue; } }
    await pool.query('DELETE FROM payslip_photos WHERE employee_id = ? AND month = ? AND period = ?', [row.employee_id, row.month, row.period]);
    removed += 1;
  }
  // (a payslip whose picture failed is not tried again and again: only once it changes, or after a restart)
  const todo = work.todo.filter((item) => state.failed.get(item.key) !== item.stamp);
  if (todo.length) {
    const [[admin]] = await pool.query("SELECT id, full_name, username FROM users WHERE role = 'admin' ORDER BY id LIMIT 1");
    if (!admin) { prune(); return { made, removed, waiting: todo.length, problem: 'There is no administrator account to open the payslips with.' }; }
    // the server signs itself in as HR for its own hidden browser (the same kind of sign-in a page gets)
    let token = '';
    // (only the sign-in cookie: the sign-in also writes the pages' cookie of who it is - notifications.js, hr_who)
    issueSession({ cookie: (name, value) => { if (name === 'hr_notifications') token = value; } }, { id: admin.id, role: 'admin', full_name: 'Payroll photos' });
    let camera = null;
    try { camera = await openCamera(`http://localhost:${options.port || 3000}`, token); }
    catch (error) { prune(); state.problem = error.message; if (!state.told) { state.told = true; console.warn('Payroll photos:', error.message); } return { made, removed, waiting: todo.length, problem: error.message }; }
    state.problem = ''; state.told = false;
    try {
      for (const item of todo.slice(0, BATCH)) {
        try {
          const picture = await camera.shoot(item, PHOTO), file = diskOf(item.place);
          fs.mkdirSync(path.dirname(file), { recursive: true });
          fs.writeFileSync(file + '.part', picture);
          fs.renameSync(file + '.part', file);
          await pool.query('INSERT INTO payslip_photos (employee_id, month, period, photo_path, stamp) VALUES (?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE photo_path = VALUES(photo_path), stamp = VALUES(stamp), made_at = CURRENT_TIMESTAMP', [item.employee_id, item.month, item.period, item.place, item.stamp]);
          // its picture under an earlier name (not final yet, or the employee was renamed) goes
          if (item.had && item.had !== item.place) { try { fs.unlinkSync(diskOf(item.had)); } catch { /* already gone */ } }
          state.failed.delete(item.key);
          made += 1;
        } catch (error) {
          try { fs.unlinkSync(diskOf(item.place) + '.part'); } catch { /* none was left */ }
          state.failed.set(item.key, item.stamp);
          console.error(`Payroll photos: ${item.name}, ${item.month} payroll ${item.period}: ${error.message}`);
          if (/browser closed|took too long/.test(error.message)) break;
        }
      }
    } finally { await camera.close(); }
  }
  prune();
  return { made, removed, waiting: Math.max(0, todo.length - made), problem: '' };
}

function registerPayrollPhotos(app, getPool, options = {}) {
  if (String(process.env.PAYROLL_PHOTOS || '').trim().toLowerCase() === 'off') return { nudge() {}, run: async () => ({ made: 0, removed: 0, waiting: 0, off: true }) };
  const state = { failed: new Map(), problem: '', told: false, last: null };
  let running = null, again = false, timer = null;
  const run = () => {
    if (running) { again = true; return running; }
    running = pass(getPool, options, state)
      .then((result) => { state.last = result; if (result.waiting > 0 && result.made > 0) again = true; return result; }, (error) => { console.error('Payroll photos:', error.message); return { made: 0, removed: 0, waiting: 0, problem: error.message }; })
      .finally(() => { running = null; if (again) { again = false; nudge(1500); } });
    return running;
  };
  const nudge = (ms = 5000) => { clearTimeout(timer); timer = setTimeout(run, ms); timer.unref(); };
  // anything that was just saved may have made, changed, signed or removed a payslip: the pictures are looked at again
  app.use((req, res, next) => { if (req.method !== 'GET' && req.method !== 'HEAD' && req.path.startsWith('/api/') && !req.path.startsWith('/api/payroll-photos')) res.on('finish', () => nudge()); next(); });
  // ...and every few minutes, for what the server changes by itself (the automatic payroll, a payslip that follows attendance)
  setInterval(run, 3 * 60 * 1000).unref();
  nudge(12000);

  const admin = (req, res) => { const user = identity(req); if (!user || user.role !== 'admin') { res.status(403).json({ message: 'Sign in as an admin to see the payroll photos.' }); return null; } return user; };
  // HR: how the pictures stand
  app.get('/api/payroll-photos', async (req, res) => {
    if (!admin(req, res)) return;
    try {
      const pool = getPool();
      if (!pool) return res.status(503).json({ message: 'The database is not connected yet.' });
      const work = await findWork(pool);
      res.set('Cache-Control', 'no-store').json({ folder: path.basename(DIR), photos: work.photos, waiting: work.todo.length, browser: !!findBrowser(), problem: state.problem });
    } catch (error) { console.error('Payroll photos:', error.message); res.status(503).json({ message: 'The payroll photos could not be checked.' }); }
  });
  // HR: make the missing pictures now, and answer when they are done
  app.post('/api/payroll-photos/run', async (req, res) => {
    if (!admin(req, res)) return;
    if (running) await running; // (a pass that began before this was asked may not have seen the latest change)
    let result = null, made = 0, removed = 0;
    for (let i = 0; i < 25; i += 1) {
      result = await run();
      made += result.made || 0; removed += result.removed || 0;
      if (result.problem || !(result.waiting > 0) || !(result.made > 0)) break;
    }
    res.json({ success: !result.problem, made, removed, waiting: result.waiting || 0, problem: result.problem || '' });
  });
  return { nudge, run };
}

module.exports = { registerPayrollPhotos, prune, DIR, openCamera, findBrowser };
