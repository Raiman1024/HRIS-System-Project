// Developer accounts (made by the admin): a developer watches the system for bugs. A developer account is an admin
// account (role 'admin') with users.is_developer = 1, so it opens every admin page and passes every admin check. This
// file, before every route and file folder, makes three differences for its sign-in:
// - what the server sends (owner, 2026-11-12: "devs cant see payroll information ... keep the *** in payroll but on
//   others give devs access, but on the sss or any government info make it *** just the name"; from 2026-11-09 to
//   2026-11-12 every value was *********):
//   - payroll's own answers (the Payroll page, payslips, Pay setup, the automatic payroll): every value is *********,
//     except the names and what keeps the pages laid out - ids, statuses and kinds, days and times.
//   - the filings - leave, overtime, incident reports and the files attached to them (since 2026-11-19,
//     owner: "leave, incident overtime on developers side should make info ****"): as payroll, only who, which days,
//     the status and the kind (the leave type, the incident category) stay, so the lists and calendars still work;
//     reasons, titles, descriptions, the people involved, the admin's notes and replies, overtime hours and the files'
//     names are *********. In the bell their notices show only who and what kind ("Leave filing", "Ana Cruz").
//   - the accounts' own details (the Employees page's list and Account profile, and one account; since 2026-11-13,
//     owner: "only name others are ******"): only the name - every other detail is *********.
//   - every other answer shows as it is, except pay values (daily rate, allowances, incentive, amounts, deductions,
//     loans, cash advance) and government numbers (SSS, PhilHealth, Pag-IBIG, TIN, NBI clearance): *********.
//   Done here, on the server: hidden only on the page, it could still be read with the browser's own tools.
// - files: attendance photos open; employee documents (an NBI clearance or a resume can show government numbers), the
//   files attached to filings (they sit with the documents) and payroll's files (payslip signatures and pictures) do not.
// - it only looks (owner, 2026-11-12: "make the developers only watchers or viewers"): nothing it sends is saved - no
//   approvals, edits, announcements, attendance, pay or account changes. Only signing in and out, setting its own first
//   password, changing its own password (since 2026-11-12), and the payslip check (it only reads) go through. So a developer can't make
//   themselves an admin or change anyone's data either.
// - ATTENDANCE (owner, 2026-12-02: "dev now can edit attendance and download attendance, 'edit by developer'"; the name
//   shown: "dev first name"): a developer may set a day's status, clear it, adjust a Time In / Time Out and take an
//   adjustment back, as an admin does on the Employees page (ATTENDANCE_EDITS). Each change says who made it as
//   "Dev " and the developer's first name - "Adjusted by Dev Ryan", "Status set by Dev Ryan" (actorName); an adjusted time
//   also keeps the account's id (adjusted_by). The attendance Excel downloads as for an admin. Nothing else changes.
const { identity } = require('./notifications');

const MASK = '*********';
// Payroll's own answers (the path in small letters)
const PAYROLL = /^\/api\/(payslips|payroll|payroll-check|payroll-photos|auto-payroll|pay-setup)(\/|$)/;
// Hidden in every answer, by the field's name: pay values and government numbers. (A name that only might be pay is
// hidden too; a payday is a day.)
const SECRET = /salary|amount|allowance|incentive|pay(?!day)|deduct|loan|cash|_per_|wage|bonus|earning|sss|philhealth|pag_?ibig|hdmf|nbi|(^|_)(rate|basic|net|gross|tin)(_|$)/i;
const SECRET_CAMEL = /[a-z](Rate|Basic|Net|Gross|Tin)([A-Z]|$)/;
const secret = (key) => typeof key === 'string' && (SECRET.test(key) || SECRET_CAMEL.test(key));
// In payroll's answers, what stays readable besides the names. Never money, a total or a birth date, whatever the name
// ends with: salary_per_day ends like a day.
const KEEP = new Set(['id', 'key', 'href', 'page', 'success', 'ok', 'developer', 'is_developer', 'mustSetPassword']);
const KIND = /(^|_)(ids?|status|state|role|type|kind|category|action|period|month|year|tone)$|[a-z](Id|Ids|Status|State|Type|Kind)$/;
const WHEN = /(^|_)(at|date|day|time|timestamp|start|end|from|to|cutoff|release|payday|week)$|[a-z](At|Date|Day|Time|Start|End)$|^(date|day|time|start|end|from|to|when)$/;
const NAME = /(^|_)(name|username)$|[a-z]Name$/;
const NEVER = /birth|total|balance|hours/i;
// The accounts' own details - the Employees page's list and one account (owner, 2026-11-13, pictures of an Account
// profile: "only name others are ******", for every account): only the name stays, and what the page needs to put each
// account in its list - its role, the developer and hidden marks - and its picture. Everything else is *********.
const PROFILE = new Set(['id', 'full_name', 'middle_name', 'suffix', 'role', 'is_developer', 'is_hidden', 'profile_image']);
// The filings' answers (the path in small letters; 'attachments': the list of the files attached to them)
const FILINGS = /^\/api\/(leave-requests|leave|overtime|incident-reports|incident)(\/|$)/;
const ATTACHMENTS = /^\/api\/request-attachments(\/|$)/;
// In them, besides payroll's rule: each day's time in and out, the picture, where an overtime came from ('filed', found
// by attendance, added by the admin), and which filing a file belongs to and its kind and size (pages place the files by
// these). Never a file's name: it can say what it is about.
const FILING_KEEP = new Set(['time_in', 'time_out', 'weekday', 'profile_image', 'source', 'ref', 'mime', 'size', 'url']);
const FILE_NAME = /(^|_)(file|evidence|attachment)_?name$|[a-z](File|Evidence|Attachment)Name$/;
// (mode: 'payroll' - payroll's answers; 'filings' and 'attachments' - the filings'; 'profile' - the accounts' details;
// nothing - every other answer)
function readable(key, mode) {
  if (mode === 'profile') return typeof key === 'string' && PROFILE.has(key);
  if (secret(key)) return false;
  if (!mode) return true;
  if (typeof key !== 'string' || NEVER.test(key)) return false;
  if (mode !== 'payroll' && (FILE_NAME.test(key) || (mode === 'attachments' && key === 'name'))) return false;
  return KEEP.has(key) || KIND.test(key) || WHEN.test(key) || NAME.test(key) || (mode !== 'payroll' && FILING_KEEP.has(key));
}

// The bell's notices of filings (notifications.js): only who and what kind - the title ("Leave filing", "Incident
// report", "Overtime filed") and the name its text starts with ("Ana Cruz: Sick Leave · ...").
const FILING_NOTICE = /^(leave-|incident-|overtime-filed-)/;
const noticeOf = (item) => (item && typeof item.key === 'string' && FILING_NOTICE.test(item.key) && typeof item.content === 'string'
  ? { ...item, content: item.content.split(/: | · /)[0].trim() || 'Employee' } : item);

// A value as a developer sees it. (key: the field it is in; top: the answer itself, whose own "message" - the server's
// "Saved." or "Only administrators can do this." - stays readable; payroll: which rule - see readable.)
function hide(value, key, top, payroll) {
  // (nothing there stays nothing: ********* for an empty middle name would say there is one)
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) return value.map((item) => hide(item, key, false, payroll));
  if (value instanceof Date) return readable(key, payroll) ? value : MASK;
  if (Buffer.isBuffer(value) || ArrayBuffer.isView(value)) return MASK;
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = top && k === 'message' && typeof v === 'string' ? v : hide(v, k, false, payroll);
    return out;
  }
  // (a list or record kept as text - a poll's choices, a payslip's detail - is looked through field by field and stays
  // readable as text, so the page can still read it)
  if (typeof value === 'string' && /^\s*[[{]/.test(value)) { try { return JSON.stringify(hide(JSON.parse(value), key, false, payroll)); } catch { /* plain text */ } }
  return readable(key, payroll) ? value : MASK;
}

const NOT_FOR_DEVELOPERS = 'A developer account can’t do this. Ask the admin.';
const VIEW_ONLY = 'A developer account can only view. Ask the admin to make changes.';
// What a developer cannot open at all (the path in small letters): employee documents; a removed account's saved copy;
// a one-time password
const BLOCKED = [/^\/employee-files(\/|$)/, /^\/api\/employees\/[^/]+\/(removal|first-password)$/];
// Besides reading, only these go through for a developer (the payslip check works out problems and saves nothing; its own
// new password - owner, 2026-11-12: "they can change there own password" - server.js /api/own-password)
const STILL_ALLOWED = /^\/api\/(login|logout|set-password|own-password|payroll-check)$/;
// ... and the attendance edits (2026-12-02): a day's status (set: POST, cleared: DELETE /:employeeId) and its Time In / Out
// (adjusted: PUT, put back: DELETE) - server.js /api/attendance-status, attendance-adjust.js /api/attendance-time
const ATTENDANCE_EDITS = /^\/api\/(attendance-time|attendance-status(\/[1-9]\d{0,9})?)$/;
// Who made a change, as the pages show it: an admin by their name; a developer as "Dev" and their first name ("Ryan
// Developer" -> "Dev Ryan"; owner, 2026-12-02: "dev first name")
function actorName(user) {
  const name = String((user && user.name) || '').trim();
  if (!user || !user.developer) return (name || 'admin').slice(0, 120);
  const words = name.split(/\s+/).filter(Boolean);
  if (words.length > 1 && /^dev(eloper)?$/i.test(words[0])) words.shift(); // ("Dev Test" -> "Dev Test", not "Dev Dev")
  return ('Dev ' + (words[0] || 'developer')).slice(0, 120);
}

function developerGuard(req, res, next) {
  const user = identity(req);
  if (!user || !user.developer) return next();
  const where = req.path.toLowerCase();
  const refuse = (message = NOT_FOR_DEVELOPERS) => res.status(403).set('Content-Type', 'application/json; charset=utf-8').json({ message });
  if (BLOCKED.some((path) => path.test(where))) return refuse();
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !STILL_ALLOWED.test(where) && !ATTENDANCE_EDITS.test(where)) return refuse(VIEW_ONLY);
  if (!where.startsWith('/api/')) return next();
  // (their own account is not hidden from them: the greeting says "Good afternoon, Dev")
  if (where === '/api/whoami' || (req.method === 'GET' && where === `/api/employees/${user.id}`)) return next();
  // (its Employee mode - app.js, owner 2026-11-13: the employee pages ask for "my payslips" without saying whose; an admin
  // account is always asked whose, so a developer asking that way means its own - it has none)
  if (req.method === 'GET' && where === '/api/payslips' && req.query && req.query.employee_id === undefined) req.query.employee_id = String(user.id);
  const payroll = PAYROLL.test(where);
  // (the accounts' details: the Employees page's list - ?view=full, only that page asks for it - and one account)
  const profile = req.method === 'GET' && ((where === '/api/employees' && req.query && req.query.view === 'full') || /^\/api\/employees\/\d+$/.test(where));
  const mode = payroll ? 'payroll' : FILINGS.test(where) ? 'filings' : ATTACHMENTS.test(where) ? 'attachments' : profile ? 'profile' : false;
  const json = res.json.bind(res);
  // (the bell: its filing notices first - see noticeOf)
  res.json = where === '/api/notifications'
    ? (body) => json(hide(body && Array.isArray(body.items) ? { ...body, items: body.items.map(noticeOf) } : body, undefined, true, mode))
    : (body) => json(hide(body, undefined, true, mode));
  // (payroll's files and the filings' - sent as bytes, or from disk - are refused)
  if (mode === 'payroll' || mode === 'filings' || mode === 'attachments') {
    const send = res.send.bind(res);
    res.send = (body) => (Buffer.isBuffer(body) || ArrayBuffer.isView(body) ? refuse() : send(body));
    res.sendFile = res.download = () => refuse();
  }
  next();
}

module.exports = { developerGuard, hide, MASK, actorName };
