// The database as one file in the project folder (data/hr.sqlite), so a copy can run without XAMPP's MySQL (owner,
// 2026-12-03: "make it like a node.js only same on the database, the database will be saved on the folder").
//
// It answers the way mysql2's pool does, so the code around it stays as it is:
//     pool.query(sql, values) -> [rows, fields]        (also pool.query({ sql, values, dateStrings }))
//     pool.getConnection() -> { query, beginTransaction, commit, rollback, release }
//     pool.end()
// - The SQLite inside Node.js (node:sqlite): nothing to install, nothing else to start.
// - The SQL is MySQL's; what SQLite says differently is said again for it (toSqlite): INSERT IGNORE, ON DUPLICATE KEY
//   UPDATE ... VALUES(x), IF(), <=>, NOW() - INTERVAL 2 DAY, FOR UPDATE, "text" in double quotes. MySQL's own functions
//   that SQLite does not have (NOW, CURDATE, DATE_FORMAT, UNIX_TIMESTAMP, FIND_IN_SET, ...) are added to it (FUNCTIONS).
// - Values come back as mysql2 gives them: DATE / DATETIME / TIMESTAMP as Dates in local time (as text with
//   dateStrings), DECIMAL as text with its decimals ('12.50'), BLOB as a Buffer. Dates go in as local time,
//   'YYYY-MM-DD HH:MM:SS' (MariaDB drops the milliseconds; so does this).
// - Errors carry MySQL's codes where the code looks for them (ER_NO_SUCH_TABLE, ER_DUP_ENTRY, ER_DUP_FIELDNAME,
//   ER_BAD_FIELD_ERROR, ...).
// - One writer at a time: a transaction holds the file until its commit or rollback, and other requests' changes wait
//   for it (at most WAIT_MS). Their reads do not wait: they are answered from a second, reading link to the file, which
//   sees what was last saved - as MySQL shows others the rows as they were before an unfinished transaction.
//   Requests made from inside the transaction's own work (also through the pool) are part of it.
// - Each query runs on the server's own thread: with this database's size (a few thousand rows) that is a fraction of
//   a millisecond.
// - MySQL's table commands (CREATE TABLE, ALTER TABLE, CREATE INDEX, ...) and its questions about the tables (SHOW
//   COLUMNS, SHOW TABLES, information_schema, DATABASE()) are answered by file-database-tables.js.
// scripts/copy-to-file-database.js makes the file from MySQL.
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const { AsyncLocalStorage } = require('async_hooks');
const tables = require('./file-database-tables');

const FILE = path.join(__dirname, 'data', 'hr.sqlite');
const WAIT_MS = 30000; // how long a request waits for another request's transaction (MySQL waits 50 s for a lock)
const KEPT_STATEMENTS = 400; // prepared statements kept per file, the most recently used
const transactionOf = new AsyncLocalStorage(); // the connection whose transaction this piece of work belongs to
const files = new Map(); // full path -> the open file: { db, users, statements, holder, waiting }

// ---- dates as MySQL writes and reads them (local time)
const two = (n) => String(n).padStart(2, '0');
const dateText = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
const dateTimeText = (d) => `${dateText(d)} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
const DATE_PARTS = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,6}))?)?)?$/;
function asDate(value) {
  if (value === null || value === undefined) return value;
  if (value instanceof Date) return value;
  const m = DATE_PARTS.exec(String(value).trim());
  if (!m) return new Date(NaN);
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] || 0), Number(m[5] || 0), Number(m[6] || 0), Number(String(m[7] || '0').padEnd(3, '0').slice(0, 3)));
}
// a date-like value as MySQL would hold it: '2026-12-03' for a day, '2026-12-03 10:15:00' for a moment
function dateValue(value) {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return isNaN(value) ? null : dateTimeText(value);
  const text = String(value).trim();
  const m = DATE_PARTS.exec(text);
  if (!m) return null;
  return m[4] === undefined ? `${m[1]}-${m[2]}-${m[3]}` : `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}:${m[6] || '00'}`;
}

// ---- MySQL's functions that SQLite does not have, with MySQL's answers
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
function formatDate(value, format) {
  const text = dateValue(value);
  if (text === null || format === null || format === undefined) return null;
  const d = asDate(text);
  const hour12 = d.getHours() % 12 || 12;
  const start = new Date(d.getFullYear(), 0, 1);
  const dayOfYear = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - start) / 86400000) + 1;
  const parts = {
    Y: d.getFullYear(), y: two(d.getFullYear() % 100), m: two(d.getMonth() + 1), c: d.getMonth() + 1, d: two(d.getDate()), e: d.getDate(),
    H: two(d.getHours()), k: d.getHours(), h: two(hour12), I: two(hour12), l: hour12, i: two(d.getMinutes()), s: two(d.getSeconds()),
    S: two(d.getSeconds()), f: '000000', p: d.getHours() < 12 ? 'AM' : 'PM', M: MONTH_NAMES[d.getMonth()], b: MONTH_NAMES[d.getMonth()].slice(0, 3),
    W: DAY_NAMES[d.getDay()], a: DAY_NAMES[d.getDay()].slice(0, 3), w: d.getDay(), j: String(dayOfYear).padStart(3, '0'),
    T: `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`, r: `${two(hour12)}:${two(d.getMinutes())}:${two(d.getSeconds())} ${d.getHours() < 12 ? 'AM' : 'PM'}`, '%': '%'
  };
  return String(format).replace(/%(.)/g, (all, key) => (key in parts ? String(parts[key]) : key));
}
// TIME_FORMAT(time, format): a time of day ('08:30:00', or the time in a date and time) with MySQL's %H %i %p ... marks
function formatTime(value, format) {
  if (value === null || value === undefined || format === null || format === undefined) return null;
  const m = /^(-)?(?:\d{4}-\d{1,2}-\d{1,2}[ T])?(\d+):(\d{1,2})(?::(\d{1,2}))?/.exec(value instanceof Date ? dateTimeText(value) : String(value).trim());
  if (!m) return null;
  const sign = m[1] || '', h = Number(m[2]), minutes = two(Number(m[3])), seconds = two(Number(m[4] || 0)), hour12 = h % 12 || 12, half = h % 24 < 12 ? 'AM' : 'PM';
  const parts = {
    H: sign + two(h), k: sign + h, h: two(hour12), I: two(hour12), l: hour12, i: minutes, s: seconds, S: seconds, f: '000000', p: half,
    T: `${sign}${two(h)}:${minutes}:${seconds}`, r: `${two(hour12)}:${minutes}:${seconds} ${half}`, '%': '%'
  };
  return String(format).replace(/%(.)/g, (all, key) => (key in parts ? String(parts[key]) : key));
}
// value + amount unit: a day stays a day for DAY / WEEK / MONTH / YEAR (as MySQL), else it becomes a moment
function addInterval(value, amount, unit) {
  const text = dateValue(value);
  if (text === null || amount === null || amount === undefined) return null;
  const n = Math.trunc(Number(amount));
  if (!Number.isFinite(n)) return null;
  const d = asDate(text), u = String(unit).toUpperCase();
  if (u === 'MONTH' || u === 'QUARTER' || u === 'YEAR') {
    const months = n * (u === 'YEAR' ? 12 : u === 'QUARTER' ? 3 : 1);
    const day = d.getDate();
    d.setDate(1); d.setMonth(d.getMonth() + months);
    d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); // (Jan 31 + 1 month = Feb 28)
  } else if (u === 'DAY' || u === 'WEEK') d.setDate(d.getDate() + n * (u === 'WEEK' ? 7 : 1));
  else if (u === 'HOUR') d.setHours(d.getHours() + n);
  else if (u === 'MINUTE') d.setMinutes(d.getMinutes() + n);
  else if (u === 'SECOND') d.setSeconds(d.getSeconds() + n);
  else throw new Error(`INTERVAL ${unit} is not known here`);
  const isDay = text.length === 10 && ['DAY', 'WEEK', 'MONTH', 'QUARTER', 'YEAR'].includes(u);
  return isDay ? dateText(d) : dateTimeText(d);
}
const datePart = (pick) => (value) => { const text = dateValue(value); return text === null ? null : pick(asDate(text)); };
const FUNCTIONS = {
  NOW: [() => dateTimeText(new Date()), 0],
  SYSDATE: [() => dateTimeText(new Date()), 0],
  CURDATE: [() => dateText(new Date()), 0],
  CURTIME: [() => dateTimeText(new Date()).slice(11), 0],
  UTC_TIMESTAMP: [() => new Date().toISOString().slice(0, 19).replace('T', ' '), 0],
  UTC_DATE: [() => new Date().toISOString().slice(0, 10), 0],
  UNIX_TIMESTAMP: [(value) => { if (value === undefined) return Math.floor(Date.now() / 1000); const text = dateValue(value); return text === null ? null : Math.floor(asDate(text).getTime() / 1000); }, -1],
  DATE_FORMAT: [formatDate, 2],
  TIME_FORMAT: [formatTime, 2],
  DATE_ADD_INTERVAL: [addInterval, 3], // (DATE_ADD / DATE_SUB / + INTERVAL / - INTERVAL, toSqlite)
  LAST_DAY: [datePart((d) => dateText(new Date(d.getFullYear(), d.getMonth() + 1, 0))), 1],
  DATEDIFF: [(a, b) => { const x = dateValue(a), y = dateValue(b); if (x === null || y === null) return null; return Math.round((asDate(x.slice(0, 10)) - asDate(y.slice(0, 10))) / 86400000); }, 2],
  YEAR: [datePart((d) => d.getFullYear()), 1],
  MONTH: [datePart((d) => d.getMonth() + 1), 1],
  DAY: [datePart((d) => d.getDate()), 1],
  DAYOFMONTH: [datePart((d) => d.getDate()), 1],
  DAYOFWEEK: [datePart((d) => d.getDay() + 1), 1],
  WEEKDAY: [datePart((d) => (d.getDay() + 6) % 7), 1],
  HOUR: [datePart((d) => d.getHours()), 1],
  MINUTE: [datePart((d) => d.getMinutes()), 1],
  FIND_IN_SET: [(needle, list) => { if (needle === null || list === null) return null; const at = String(list).split(',').findIndex((item) => item.toLowerCase() === String(needle).toLowerCase()); return at + 1; }, 2],
  CHAR_LENGTH: [(value) => (value === null ? null : [...String(value)].length), 1],
  CONCAT: [(...values) => (values.some((v) => v === null) ? null : values.map((v) => (v instanceof Uint8Array ? Buffer.from(v).toString() : String(v))).join('')), -1],
  CONCAT_WS: [(separator, ...values) => (separator === null ? null : values.filter((v) => v !== null).map(String).join(String(separator))), -1],
  GREATEST: [(...values) => (values.some((v) => v === null) ? null : values.reduce((a, b) => (b > a ? b : a))), -1],
  LEAST: [(...values) => (values.some((v) => v === null) ? null : values.reduce((a, b) => (b < a ? b : a))), -1],
  LEFT: [(value, n) => (value === null || n === null ? null : [...String(value)].slice(0, Math.max(0, Number(n))).join('')), 2],
  RIGHT: [(value, n) => (value === null || n === null ? null : (Number(n) > 0 ? [...String(value)].slice(-Number(n)).join('') : '')), 2],
  LPAD: [(value, n, pad) => (value === null || n === null || pad === null ? null : String(value).padStart(Number(n), String(pad)).slice(0, Number(n))), 3],
  RPAD: [(value, n, pad) => (value === null || n === null || pad === null ? null : String(value).padEnd(Number(n), String(pad)).slice(0, Number(n))), 3]
};

// ---- MySQL's SQL said for SQLite
// The SQL is cut into quoted text ('...' or "..." - MySQL's text, with its \ escapes), names (`...`), comments (left
// out) and the rest; only the rest is changed. Quoted text comes back as '...', names as "...".
function cut(sql) {
  const parts = [];
  let code = '', i = 0;
  const flush = () => { if (code) parts.push({ code }); code = ''; };
  const ESCAPES = { 0: '\0', n: '\n', r: '\r', t: '\t', b: '\b', Z: '\x1a' };
  while (i < sql.length) {
    const ch = sql[i], next = sql[i + 1];
    if (ch === "'" || ch === '"') {
      let j = i + 1, value = '';
      for (; j < sql.length; j += 1) {
        const c = sql[j];
        if (c === '\\' && j + 1 < sql.length) { const e = sql[j + 1]; value += e in ESCAPES ? ESCAPES[e] : (e === '%' || e === '_' ? '\\' + e : e); j += 1; continue; }
        if (c === ch) { if (sql[j + 1] === ch) { value += ch; j += 1; continue; } break; }
        value += c;
      }
      flush(); parts.push({ text: value }); i = j + 1; continue;
    }
    if (ch === '`') {
      let j = i + 1, name = '';
      for (; j < sql.length; j += 1) { if (sql[j] === '`') { if (sql[j + 1] === '`') { name += '`'; j += 1; continue; } break; } name += sql[j]; }
      code += '"' + name.replace(/"/g, '""') + '"'; i = j + 1; continue;
    }
    if (ch === '#' || (ch === '-' && next === '-' && (i + 2 >= sql.length || /\s/.test(sql[i + 2])))) {
      const end = sql.indexOf('\n', i); code += ' '; i = end < 0 ? sql.length : end; continue;
    }
    if (ch === '/' && next === '*') { const end = sql.indexOf('*/', i + 2); code += ' '; i = end < 0 ? sql.length : end + 2; continue; }
    code += ch; i += 1;
  }
  flush();
  return parts;
}
const quote = (text) => "'" + String(text).replace(/'/g, "''") + "'";

// The calls NAME( ... ) in code, innermost first: each is answered by change(args) - the arguments as written.
function rewriteCalls(code, name, change) {
  const pattern = new RegExp('\\b' + name + '\\s*\\(', 'gi');
  for (let guard = 0; guard < 1000; guard += 1) {
    const found = [...code.matchAll(pattern)];
    if (!found.length) return code;
    const at = found[found.length - 1]; // the last one: no call of this name is inside it
    const open = at.index + at[0].length - 1;
    let depth = 0, end = -1;
    const args = [];
    let from = open + 1;
    for (let j = open; j < code.length; j += 1) {
      const c = code[j];
      if (c === "'" || c === '"') { const close = skipQuoted(code, j); j = close; continue; }
      if (c === '(') depth += 1;
      else if (c === ')') { depth -= 1; if (depth === 0) { args.push(code.slice(from, j)); end = j; break; } }
      else if (c === ',' && depth === 1) { args.push(code.slice(from, j)); from = j + 1; }
    }
    if (end < 0) throw new Error(`${name}( is not closed`);
    code = code.slice(0, at.index) + change(args.map((a) => a.trim()).filter((a, k, all) => a !== '' || all.length > 1)) + code.slice(end + 1);
  }
  throw new Error(`too many ${name}( calls`);
}
function skipQuoted(code, j) {
  const q = code[j];
  for (let k = j + 1; k < code.length; k += 1) { if (code[k] === q) { if (code[k + 1] === q) { k += 1; continue; } return k; } }
  return code.length;
}
// what stands just before code[end] as one value: a call name(...), a (...) group or a name like a.b / "x"
function valueBefore(code, end) {
  let j = end;
  while (j > 0 && /\s/.test(code[j - 1])) j -= 1;
  const stop = j;
  if (code[j - 1] === ')') {
    let depth = 0, k = j - 1;
    for (; k >= 0; k -= 1) { if (code[k] === ')') depth += 1; else if (code[k] === '(') { depth -= 1; if (depth === 0) break; } }
    j = k;
    while (j > 0 && /[\w.]/.test(code[j - 1])) j -= 1;
  } else {
    while (j > 0 && /[\w."]/.test(code[j - 1])) j -= 1;
  }
  return { start: j, text: code.slice(j, stop) };
}

const UNITS = '(SECOND|MINUTE|HOUR|DAY|WEEK|MONTH|QUARTER|YEAR)';
const translated = new Map();
function toSqlite(sql) {
  if (translated.has(sql)) return translated.get(sql);
  const texts = [];
  // quoted text stands in the code as \u0001n\u0001 while the code is changed
  let code = cut(sql).map((part) => (part.code !== undefined ? part.code : `\u0001${texts.push(part.text) - 1}\u0001`)).join('');

  code = code
    .replace(/\bINSERT\s+IGNORE\b/gi, 'INSERT OR IGNORE')
    .replace(/\bFOR\s+UPDATE\b/gi, ' ')
    .replace(/\bLOCK\s+IN\s+SHARE\s+MODE\b/gi, ' ')
    .replace(/\bFROM\s+DUAL\b/gi, ' ')
    .replace(/<=>/g, ' IS ')
    .replace(/\bCURRENT_TIMESTAMP\b(\s*\(\s*\))?|\bLOCALTIMESTAMP\b(\s*\(\s*\))?|\bLOCALTIME\b(\s*\(\s*\))?/gi, 'NOW()')
    .replace(/\bCURRENT_DATE\b(\s*\(\s*\))?/gi, 'CURDATE()')
    .replace(/\bCURRENT_TIME\b(\s*\(\s*\))?/gi, 'CURTIME()')
    .replace(/\bIF\s*\(/gi, 'iif(')
    .replace(/\bCAST\s*\(([^()]*?)\bAS\s+(UNSIGNED|SIGNED)(\s+INT(EGER)?)?\s*\)/gi, 'CAST($1AS INTEGER)')
    .replace(/\bCAST\s*\(([^()]*?)\bAS\s+CHAR(\s*\(\s*\d+\s*\))?\s*\)/gi, 'CAST($1AS TEXT)');

  // DATE_ADD(x, INTERVAL n unit) / DATE_SUB(...) -> DATE_ADD_INTERVAL(x, n, 'unit')
  for (const [name, sign] of [['DATE_ADD', ''], ['ADDDATE', ''], ['DATE_SUB', '0 - '], ['SUBDATE', '0 - ']]) {
    code = rewriteCalls(code, name, (args) => {
      const m = new RegExp('^INTERVAL\\s+([\\s\\S]+?)\\s+' + UNITS + '$', 'i').exec(args[1] || '');
      if (args.length !== 2 || !m) throw new Error(`${name} is written in a way not known here`);
      return `DATE_ADD_INTERVAL(${args[0]}, ${sign}(${m[1]}), '${m[2].toUpperCase()}')`;
    });
  }
  // x + INTERVAL n unit / x - INTERVAL n unit
  const infix = new RegExp('([+-])\\s*INTERVAL\\s+(\\?|\\d+|\\(\\s*\\?\\s*\\))\\s+' + UNITS + '\\b', 'i');
  for (let m = infix.exec(code); m; m = infix.exec(code)) {
    const before = valueBefore(code, m.index);
    if (!before.text) throw new Error('INTERVAL is written in a way not known here');
    code = code.slice(0, before.start) + `DATE_ADD_INTERVAL(${before.text}, ${m[1] === '-' ? '0 - ' : ''}(${m[2]}), '${m[3].toUpperCase()}')` + code.slice(m.index + m[0].length);
  }
  if (/\bINTERVAL\b/i.test(code)) throw new Error('INTERVAL is written in a way not known here');

  // DELETE l FROM t l JOIN ... WHERE ... (MySQL's delete that looks at other tables) ->
  // DELETE FROM t WHERE rowid IN (SELECT l.rowid FROM t l JOIN ... WHERE ...)
  code = code.replace(/(^|;)(\s*)DELETE\s+("[^"]+"|\w+(?:\s*,\s*\w+)*)\s+FROM\s+([^;]+)/gi, (all, start, space, target, rest) => {
    if (/^(LOW_PRIORITY|QUICK|IGNORE)$/i.test(target)) return all;
    const from = /^\s*("[^"]+"|\w+)(?:\s+(?:AS\s+)?(?!(?:LEFT|RIGHT|INNER|CROSS|OUTER|JOIN|STRAIGHT_JOIN|NATURAL|WHERE|USING)\b)("[^"]+"|\w+))?/i.exec(rest);
    const bare = (name) => String(name).replace(/^"|"$/g, '').toLowerCase();
    if (target.includes(',') || !from || bare(from[2] || from[1]) !== bare(target)) throw new Error('DELETE ... FROM is written in a way not known here');
    return `${start}${space}DELETE FROM ${from[1]} WHERE rowid IN (SELECT ${target}.rowid FROM ${rest.replace(/\s+$/, '')})`;
  });

  // ON DUPLICATE KEY UPDATE a = VALUES(a) -> ON CONFLICT DO UPDATE SET a = excluded.a
  const upsert = /\bON\s+DUPLICATE\s+KEY\s+UPDATE\b/i.exec(code);
  if (upsert) {
    const head = code.slice(0, upsert.index), tail = code.slice(upsert.index + upsert[0].length);
    if (/\bINSERT\b[\s\S]*\bSELECT\b/i.test(head) && !/\bWHERE\b/i.test(head.slice(head.search(/\bSELECT\b/i)))) {
      throw new Error('INSERT ... SELECT ... ON DUPLICATE KEY UPDATE without WHERE is not known here');
    }
    code = head + 'ON CONFLICT DO UPDATE SET' + tail.replace(/\bVALUES\s*\(\s*("?)(\w+)\1\s*\)/gi, 'excluded."$2"');
  }

  const result = code.replace(/\u0001(\d+)\u0001/g, (all, n) => quote(texts[Number(n)]));
  if (translated.size > 2000) translated.delete(translated.keys().next().value);
  translated.set(sql, result);
  return result;
}

// ---- the values for the ? places, as mysql2 writes them: a list for an array, (a, b), (c, d) for a list of lists,
// `a` = 1, `b` = 2 for an object, a name for ??
function sqlValue(value) {
  if (value === undefined || value === null) return null;
  if (value instanceof Date) return isNaN(value) ? null : dateTimeText(value);
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' || typeof value === 'bigint') return value;
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return value;
  return String(value);
}
const nameOf = (name) => String(name).split('.').map((part) => '"' + part.replace(/"/g, '""') + '"').join('.');
function fillIn(sql, values) {
  const list = values === undefined ? [] : Array.isArray(values) ? values : [values];
  const params = [];
  let out = '', next = 0;
  const one = (value) => { params.push(sqlValue(value)); return '?'; };
  const many = (array) => (array.length ? array.map((item) => (Array.isArray(item) ? '(' + many(item) + ')' : one(item))).join(', ') : 'NULL');
  for (let i = 0; i < sql.length; i += 1) {
    const c = sql[i];
    if (c === "'" || c === '"') { const end = skipQuoted(sql, i); out += sql.slice(i, end + 1); i = end; continue; }
    if (c !== '?') { out += c; continue; }
    if (sql[i + 1] === '?') { const value = list[next++]; out += Array.isArray(value) ? value.map(nameOf).join(', ') : nameOf(value); i += 1; continue; }
    const value = list[next++];
    if (Array.isArray(value)) out += many(value);
    else if (value && typeof value === 'object' && !(value instanceof Date) && !Buffer.isBuffer(value) && !(value instanceof Uint8Array)) {
      out += Object.keys(value).filter((key) => typeof value[key] !== 'function').map((key) => `${nameOf(key)} = ${one(value[key])}`).join(', ');
    } else out += one(value);
  }
  return { sql: out, params };
}

// how many values a statement's ? places take (?? takes one too)
function placesIn(sql) {
  let count = 0;
  for (let i = 0; i < sql.length; i += 1) {
    const c = sql[i];
    if (c === "'" || c === '"') { i = skipQuoted(sql, i); continue; }
    if (c === '?') { count += 1; if (sql[i + 1] === '?') i += 1; }
  }
  return count;
}
// statements one by one (for a text holding several, as sql/schema.sql)
function statementsOf(sql) {
  const list = [];
  let from = 0;
  for (let i = 0; i < sql.length; i += 1) {
    const c = sql[i];
    if (c === "'" || c === '"') { i = skipQuoted(sql, i); continue; }
    if (c === ';') { list.push(sql.slice(from, i)); from = i + 1; }
  }
  list.push(sql.slice(from));
  return list.map((s) => s.trim()).filter(Boolean);
}

// ---- values as mysql2 gives them, by the column's declared type
const asBuffer = (v) => (v instanceof Uint8Array && !Buffer.isBuffer(v) ? Buffer.from(v.buffer, v.byteOffset, v.byteLength) : v);
function readerFor(type, dateStrings) {
  const t = String(type || '').toUpperCase().trim();
  if (/^(DATETIME|TIMESTAMP)\b/.test(t)) return dateStrings ? (v) => (v === null ? null : dateValue(v) ?? v) : (v) => (v === null ? null : asDate(v));
  if (/^DATE$/.test(t)) return dateStrings ? (v) => (v === null ? null : dateValue(v) ?? v) : (v) => (v === null ? null : asDate(v));
  const decimal = /^(DECIMAL|NUMERIC|DEC|FIXED)\s*(?:\(\s*\d+\s*(?:,\s*(\d+)\s*)?\))?/.exec(t);
  if (decimal) { const places = Number(decimal[2] || 0); return (v) => (v === null ? null : typeof v === 'number' ? v.toFixed(places) : typeof v === 'bigint' ? v.toString() : v); }
  return asBuffer;
}

// ---- errors with MySQL's codes
const CODES = [
  [/no such table|^Table '.*' doesn't exist/i, 'ER_NO_SUCH_TABLE', 1146],
  [/no such column|has no column named|^Unknown column/i, 'ER_BAD_FIELD_ERROR', 1054],
  [/duplicate column name/i, 'ER_DUP_FIELDNAME', 1060],
  [/UNIQUE constraint failed|PRIMARY KEY must be unique/i, 'ER_DUP_ENTRY', 1062],
  [/index .* already exists|^Duplicate key name/i, 'ER_DUP_KEYNAME', 1061],
  [/table .* already exists/i, 'ER_TABLE_EXISTS_ERROR', 1050],
  [/^Unknown table/i, 'ER_BAD_TABLE_ERROR', 1051],
  [/^Can't DROP/i, 'ER_CANT_DROP_FIELD_OR_KEY', 1091],
  [/^Key column '.*' doesn't exist/i, 'ER_KEY_COLUMN_DOES_NOT_EXITS', 1072],
  [/^Multiple primary key/i, 'ER_MULTIPLE_PRI_KEY', 1068],
  [/does not know this table command/i, 'ER_NOT_SUPPORTED_YET', 1235],
  [/NOT NULL constraint failed/i, 'ER_BAD_NULL_ERROR', 1048],
  [/syntax error|incomplete input|unrecognized token/i, 'ER_PARSE_ERROR', 1064],
  [/database is locked|database table is locked/i, 'ER_LOCK_WAIT_TIMEOUT', 1205]
];
function mysqlError(error, sql) {
  const message = String((error && error.message) || error);
  const found = CODES.find(([pattern]) => pattern.test(message));
  const out = error instanceof Error ? error : new Error(message);
  out.sqliteCode = out.code;
  out.code = found ? found[1] : 'ER_FILE_DATABASE';
  out.errno = found ? found[2] : 0;
  out.sqlMessage = message;
  out.sql = sql;
  return out;
}

// ---- the file: one link that writes (and reads), one that only reads (for others while a transaction is open)
function link(at, readOnly) {
  const db = new DatabaseSync(at, readOnly ? { readOnly: true } : {});
  db.exec((readOnly ? '' : 'PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; ') + 'PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;');
  for (const [name, [fn, args]] of Object.entries(FUNCTIONS)) {
    db.function(name, args < 0 ? { varargs: true, deterministic: false } : { deterministic: false }, fn);
  }
  // the database's name, as MySQL's DATABASE() gives it: the file's name (hr for data/hr.sqlite)
  const schema = path.basename(at).replace(/\.[^.]*$/, '');
  for (const name of ['DATABASE', 'SCHEMA']) db.function(name, { deterministic: true }, () => schema);
  if (!readOnly) tables.attach(db); // (information_schema: only the writing link answers it)
  return { db, statements: new Map(), schema };
}
function openFile(file) {
  const at = path.resolve(file);
  let place = files.get(at);
  if (!place) {
    fs.mkdirSync(path.dirname(at), { recursive: true });
    const writer = link(at, false), reader = link(at, true);
    // after a table changes, statements prepared before it are made again (a SELECT * would miss a new column)
    writer.forget = () => { writer.statements.clear(); reader.statements.clear(); };
    place = { at, db: writer.db, writer, reader, users: 0, holder: null, waiting: [] };
    files.set(at, place);
  }
  place.users += 1;
  return place;
}
function closeFile(place) {
  place.users -= 1;
  if (place.users > 0) return;
  files.delete(place.at);
  for (const side of [place.reader, place.writer]) { try { side.db.close(); } catch { /* already closed */ } }
}
function statement(side, sql) {
  let stmt = side.statements.get(sql);
  if (stmt) { side.statements.delete(sql); side.statements.set(sql, stmt); return stmt; }
  stmt = side.db.prepare(sql);
  if (typeof stmt.setReturnArrays === 'function') stmt.setReturnArrays(true);
  side.statements.set(sql, stmt);
  if (side.statements.size > KEPT_STATEMENTS) side.statements.delete(side.statements.keys().next().value);
  return stmt;
}

// ---- the type of a computed column, as MySQL gives it: MAX(x) / MIN(x) as x's, DATE(x) a DATE, SUM / AVG of a column a
// DECIMAL (text, as mysql2 gives it), COALESCE / IFNULL of columns of one kind as the first one's. (SQLite knows the type
// of a column only when it is the table's own; the rest stay as SQLite gives them.)
// NAME( ... ) as a whole: { name, args } (the arguments as written), else null
function callOf(expr) {
  const m = /^(\w+)\s*\(/.exec(expr);
  if (!m || expr[expr.length - 1] !== ')') return null;
  const args = [];
  let depth = 0, from = m[0].length;
  for (let i = m[0].length - 1; i < expr.length; i += 1) {
    const c = expr[i];
    if (c === "'" || c === '"') { i = skipQuoted(expr, i); continue; }
    if (c === '(') depth += 1;
    else if (c === ')') { depth -= 1; if (depth === 0) { if (i !== expr.length - 1) return null; args.push(expr.slice(from, i).trim()); } }
    else if (c === ',' && depth === 1) { args.push(expr.slice(from, i).trim()); from = i + 1; }
  }
  return { name: m[1].toUpperCase(), args };
}
// SELECT's list of columns, each without its AS name, and what comes from FROM to before GROUP BY / ORDER BY / ...
function selectList(sql) {
  const start = /^\s*SELECT\s+(?:DISTINCT\s+|ALL\s+)?/i.exec(sql);
  if (!start) return null;
  const items = [];
  let depth = 0, from = start[0].length, rest = null;
  for (let i = from; i < sql.length && rest === null; i += 1) {
    const c = sql[i];
    if (c === "'" || c === '"') { i = skipQuoted(sql, i); continue; }
    if (c === '(') depth += 1;
    else if (c === ')') depth -= 1;
    else if (depth === 0 && c === ',') { items.push(sql.slice(from, i)); from = i + 1; } else if (depth === 0 && /^FROM\b/i.test(sql.slice(i, i + 5)) && /[\s)]/.test(sql[i - 1])) { items.push(sql.slice(from, i)); rest = i; }
  }
  if (rest === null) return null;
  // (the FROM and WHERE are enough to know whose column a name is; GROUP BY / ORDER BY may name a column by its AS name)
  let end = sql.length;
  depth = 0;
  for (let i = rest; i < sql.length; i += 1) {
    const c = sql[i];
    if (c === "'" || c === '"') { i = skipQuoted(sql, i); continue; }
    if (c === '(') depth += 1;
    else if (c === ')') depth -= 1;
    else if (depth === 0 && /\s/.test(c) && /^\s(GROUP\s+BY|ORDER\s+BY|HAVING|LIMIT|UNION|WINDOW)\b/i.test(sql.slice(i, i + 12))) { end = i; break; }
  }
  const bare = (item) => item.trim().replace(/\s+(?:AS\s+)?("(?:[^"]|"")*"|\w+)$/i, (all, name, at, whole) => (/[\w)"']$/.test(whole.slice(0, at).trim()) ? '' : all)).trim();
  return { items: items.map(bare), from: sql.slice(rest, end) };
}
const COLUMN_NAME = /^(?:"(?:[^"]|"")*"|\w+)(?:\.(?:"(?:[^"]|"")*"|\w+))?$/;
const typed = new WeakMap(); // prepared statement -> its columns' types, the computed ones worked out (computedTypes)
function computedTypes(db, sql, columns) {
  const types = columns.map((column) => column.type || null);
  if (types.every(Boolean)) return types;
  const list = selectList(sql);
  if (!list || list.items.length !== columns.length) return types;
  const probe = (expr) => {
    if (!COLUMN_NAME.test(expr)) return null;
    try { return db.prepare(`SELECT ${expr} ${list.from}`).columns()[0].type || null; } catch { return null; }
  };
  const kind = (type) => (/^(DATE|DATETIME|TIMESTAMP)\b/i.test(type || '') ? 'date' : /^DECIMAL\b/i.test(type || '') ? 'decimal' : type ? 'other' : null);
  return list.items.map((expr, k) => {
    if (types[k]) return types[k];
    const call = callOf(expr);
    if (!call) return null;
    const args = call.args.map((a) => a.replace(/^DISTINCT\s+/i, ''));
    if (call.name === 'DATE' && args.length === 1) return 'DATE';
    if ((call.name === 'MAX' || call.name === 'MIN') && args.length === 1) return probe(args[0]);
    if ((call.name === 'SUM' || call.name === 'AVG') && args.length === 1) {
      const type = probe(args[0]) || '';
      const scale = /^DECIMAL\(\s*\d+\s*,\s*(\d+)\s*\)/i.exec(type);
      if (!scale && !/INT/i.test(type)) return null;
      return `DECIMAL(65,${(scale ? Number(scale[1]) : 0) + (call.name === 'AVG' ? 4 : 0)})`;
    }
    if ((call.name === 'COALESCE' || call.name === 'IFNULL') && args.length > 1) {
      const found = args.map(probe);
      return found.every(Boolean) && found.every((t) => kind(t) === kind(found[0])) && kind(found[0]) !== 'other' ? found[0] : null;
    }
    return null;
  });
}
function readersOf(side, stmt, sql, columns, dateStrings) {
  let types = typed.get(stmt);
  if (!types) { types = computedTypes(side.db, sql, columns); typed.set(stmt, types); }
  return types.map((type) => readerFor(type, dateStrings));
}
function rowReader(columns, readers) {
  return (row) => {
    const out = {};
    if (Array.isArray(row)) columns.forEach((column, k) => { out[column.name] = readers[k](row[k]); });
    else columns.forEach((column, k) => { out[column.name] = readers[k](row[column.name]); });
    return out;
  };
}

// One statement: [rows, fields] for what answers with rows, [{ affectedRows, insertId, ... }] for the rest.
function runOne(side, sql, values, options) {
  if (tables.LAYOUT.test(sql)) {
    const { sql: text, params } = fillIn(sql, values);
    const version = side.db.prepare('PRAGMA schema_version').get().schema_version;
    try { return tables.run(side, text, params, options); } finally { if (side.db.prepare('PRAGMA schema_version').get().schema_version !== version) side.forget(); }
  }
  if (side.forget && tables.ABOUT_TABLES.test(sql)) tables.refresh(side.db, side.schema);
  const { sql: text, params } = fillIn(sql, values);
  const stmt = statement(side, text);
  const columns = stmt.columns();
  if (columns.length) {
    const rows = stmt.all(...params).map(rowReader(columns, readersOf(side, stmt, text, columns, options.dateStrings)));
    return [rows, columns.map((column) => ({ name: column.name, table: column.table || '', orgName: column.column || '', columnType: column.type || null }))];
  }
  const info = stmt.run(...params);
  const inserted = /^\s*(INSERT|REPLACE)\b/i.test(text);
  return [{ fieldCount: 0, affectedRows: Number(info.changes), insertId: inserted ? Number(info.lastInsertRowid) : 0, info: '', serverStatus: 0, warningStatus: 0, changedRows: Number(info.changes) }, undefined];
}
// The statements of one query, on the given side. Several (mysql2's multipleStatements): an answer for each, in turn,
// the values taken by each one's ? places in turn.
function runNow(side, list, values, options) {
  if (list.length <= 1) return runOne(side, list[0] || 'SELECT 1 WHERE 0', values, options);
  const all = values === undefined ? [] : Array.isArray(values) ? values : [values];
  const results = [], fields = [];
  let from = 0;
  for (const one of list) {
    const count = placesIn(one);
    const [result, field] = runOne(side, one, all.slice(from, from + count), options);
    from += count; results.push(result); fields.push(field);
  }
  return [results, fields];
}
const READS = /^\s*(SELECT|WITH)\b/i;

// Waits while another request's transaction holds the file (and not past WAIT_MS).
async function turn(place, me) {
  const started = Date.now();
  while (place.holder && place.holder !== me) {
    const left = WAIT_MS - (Date.now() - started);
    if (left <= 0) throw Object.assign(new Error('Lock wait timeout exceeded (the database file was busy with another change)'), { code: 'ER_LOCK_WAIT_TIMEOUT', errno: 1205 });
    await new Promise((resolve) => { const timer = setTimeout(resolve, left); place.waiting.push(() => { clearTimeout(timer); resolve(); }); });
  }
}
function free(place) {
  place.holder = null;
  const waiting = place.waiting.splice(0);
  waiting.forEach((wake) => wake());
}
async function run(place, connection, sql, values) {
  let options = {};
  if (sql && typeof sql === 'object') { options = sql; if (sql.values !== undefined) values = sql.values; sql = sql.sql; }
  sql = String(sql);
  let list;
  try { list = statementsOf(toSqlite(sql)); } catch (error) { throw mysqlError(error, sql); }
  const me = connection || transactionOf.getStore() || null;
  // another request's transaction is open: a read is answered at once from what was last saved, a change waits
  // (a question about the tables, information_schema, is answered by the writing link)
  const side = place.holder && place.holder !== me && list.length === 1 && READS.test(list[0]) && !tables.ABOUT_TABLES.test(list[0]) ? place.reader : null;
  if (!side) await turn(place, me);
  // (own: on the connection whose transaction is open - a table command ends it first, as MySQL's does)
  const how = { ...options, own: !!connection && place.holder === connection };
  try { return runNow(side || place.writer, list, values, how); } catch (error) { throw mysqlError(error, sql); }
}

function connectionTo(place) {
  const connection = {
    query: (sql, values) => run(place, connection, sql, values),
    execute: (sql, values) => run(place, connection, sql, values),
    beginTransaction() {
      // (what this request does from here on belongs to this transaction, also when it goes through the pool)
      transactionOf.enterWith(connection);
      return (async () => {
        await turn(place, connection);
        if (place.holder === connection && place.db.isTransaction) place.db.exec('COMMIT'); // (MySQL ends an open one)
        place.holder = connection;
        try { place.db.exec('BEGIN IMMEDIATE'); } catch (error) { free(place); throw mysqlError(error, 'BEGIN'); }
      })();
    },
    async commit() {
      if (place.holder !== connection) return;
      try { if (place.db.isTransaction) place.db.exec('COMMIT'); } catch (error) { try { place.db.exec('ROLLBACK'); } catch { /* none open */ } throw mysqlError(error, 'COMMIT'); } finally { free(place); }
    },
    async rollback() {
      if (place.holder !== connection) return;
      try { if (place.db.isTransaction) place.db.exec('ROLLBACK'); } finally { free(place); }
    },
    // (a connection given back with its transaction still open: it is rolled back, the file is not held for ever)
    release() { if (place.holder === connection) { try { if (place.db.isTransaction) place.db.exec('ROLLBACK'); } catch { /* none open */ } free(place); } },
    destroy() { connection.release(); },
    end() { connection.release(); return Promise.resolve(); }
  };
  return connection;
}

// The rows of one SELECT, one at a time as they are read, so an export of a large table never holds it whole (as mysql2's
// query().stream()):  for await (const row of pool.stream(sql, values)) ...  They are read from what was last saved.
async function* stream(place, sql, values) {
  let options = {};
  if (sql && typeof sql === 'object') { options = sql; if (sql.values !== undefined) values = sql.values; sql = sql.sql; }
  sql = String(sql);
  let stmt, params, read;
  try {
    const list = statementsOf(toSqlite(sql));
    if (list.length !== 1 || !READS.test(list[0]) || tables.ABOUT_TABLES.test(list[0])) throw new Error('stream() reads the rows of one SELECT');
    ({ sql: list[0], params } = fillIn(list[0], values));
    stmt = place.reader.db.prepare(list[0]);
    stmt.setReturnArrays(true);
    const columns = stmt.columns();
    read = rowReader(columns, readersOf(place.reader, stmt, list[0], columns, options.dateStrings));
  } catch (error) { throw mysqlError(error, sql); }
  for (const row of stmt.iterate(...params)) yield read(row);
}

function createPool(options = {}) {
  const place = openFile(options.file || FILE);
  let ended = false;
  return {
    file: place.at,
    query: (sql, values) => run(place, null, sql, values),
    execute: (sql, values) => run(place, null, sql, values),
    stream: (sql, values) => stream(place, sql, values),
    getConnection: async () => connectionTo(place),
    end: async () => { if (!ended) { ended = true; closeFile(place); } }
  };
}

module.exports = { createPool, FILE, toSqlite, fillIn, formatDate, addInterval };
