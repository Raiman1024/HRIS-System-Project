const fs = require('fs');
const path = require('path');
const { Worker } = require('worker_threads');
const { runWhenQuiet } = require('./run-when-quiet');

const OUTPUT_PATH = path.join(__dirname, '..', 'hr_platform_database.xlsx');

const TABLES = [
  'users',
  'attendance',
  'announcements',
  'announcement_replies',
  'incident_reports',
  'leave_requests',
  'employee_payslips',
  'payroll_dates',
  'payslip_signatures'
];

const BLOB_COLUMN_LIMIT = 500;

// Columns never written to the workbook (owner asked 2026-10-14): it is a plain file that anyone holding the folder can
// open, so it must not carry the passwords. (The password-reset links' table and their secret codes left the copy with
// the forgot-password pages, 2026-12-04.)
const SECRET_COLUMNS = { users: ['password'] };

const HEADER_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E78' } };
const HEADER_FONT = { name: 'Arial', bold: true, color: { argb: 'FFFFFFFF' } };
const BODY_FONT = { name: 'Arial', size: 10 };
const NULL_FONT = { name: 'Arial', size: 10, italic: true, color: { argb: 'FF9CA3AF' } };

// Tables without an auto-increment `id` column (composite-key tables) need a different
// change-tracking column, or none at all if no timestamp exists.
const SIGNATURE_COLUMN = { employee_payslips: 'updated_at', payroll_dates: null };

// The database the server uses (database.js: data/hr.sqlite, or .env DB_FILE)
const { databaseSettings: dbSettings } = require('../database');

async function fetchTableSignature(pool) {
  const parts = [];
  for (const table of TABLES) {
    const column = Object.prototype.hasOwnProperty.call(SIGNATURE_COLUMN, table) ? SIGNATURE_COLUMN[table] : 'id';
    let rows;
    try {
      [rows] = column
        ? await pool.query(`SELECT COUNT(*) AS c, COALESCE(MAX(${column}), 0) AS m FROM ${table}`)
        : await pool.query(`SELECT COUNT(*) AS c FROM ${table}`);
    } catch (error) {
      if (error.code === 'ER_NO_SUCH_TABLE') { parts.push(`${table}:missing`); continue; } // not created yet
      throw error;
    }
    parts.push(`${table}:${rows[0].c}:${rows[0].m ?? 0}`);
  }
  return parts.join('|');
}

// What a cell shows: '—' for nothing, the ISO time for a date, a note instead of a long base64 picture
const omitted = (length) => `[${length} chars omitted — base64 image data]`;
function display(raw) {
  if (raw === null || raw === undefined || raw === '') return '—';
  const text = raw instanceof Date ? raw.toISOString() : String(raw);
  return text.length > BLOB_COLUMN_LIMIT ? omitted(text.length) : text;
}

const ask = (db, sql) => new Promise((resolve, reject) => db.query(sql, (error, rows) => (error ? reject(error) : resolve(rows))));

// Each column as wide as its longest value, as the cells show them (a date is its 24-character ISO time, a long base64
// picture its short note): counted by the database, since the rows are written before they have all been seen
async function columnWidths(db, table, columns) {
  const longest = columns.map(({ Field, Type }) => (/^(date|datetime|timestamp)\b/i.test(Type)
    ? `MAX(\`${Field}\` IS NOT NULL) * 24`
    : `MAX(CHAR_LENGTH(\`${Field}\`))`));
  const [row] = await ask(db, `SELECT ${longest.map((sql, i) => `${sql} AS c${i}`).join(', ')} FROM ${table}`);
  return columns.map(({ Field }, i) => {
    const length = Number(row[`c${i}`]) || 1; // (nothing in it: '—')
    const shown = length > BLOB_COLUMN_LIMIT ? omitted(length).length : length;
    return Math.min(Math.max(Math.max(Field.length, shown) + 2, 10), 45);
  });
}

// The workbook, written to the file row by row as the rows are read (2026-10-22, a test with 1000 employees and three
// months of attendance: built whole in memory on the server's own thread, it took 2.3 GB and the server answered no one
// for 4 s, each time it was made). db: the database file's connection (openDatabase): its rows can be read as a stream.
async function writeWorkbook(db, outputPath) {
  const ExcelJS = require('exceljs'); // (loaded here, in the export thread: the server itself never needs it)
  const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({ filename: outputPath, useStyles: true, useSharedStrings: false });

  for (const table of TABLES) {
    let columns;
    try { columns = (await ask(db, `SHOW COLUMNS FROM ${table}`)).filter((c) => !(SECRET_COLUMNS[table] || []).includes(c.Field)); }
    catch (error) { if (error.code === 'ER_NO_SUCH_TABLE') continue; throw error; } // a table not created yet (payslip_signatures before first use)
    const headers = columns.map((c) => c.Field), widths = await columnWidths(db, table, columns);
    const sheet = workbook.addWorksheet(table.slice(0, 31), { views: [{ state: 'frozen', ySplit: 1 }] });

    sheet.columns = headers.map((header, idx) => ({ header, key: header, width: widths[idx] }));

    const headerRow = sheet.getRow(1);
    headerRow.eachCell((cell) => {
      cell.font = HEADER_FONT;
      cell.fill = HEADER_FILL;
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
    });
    headerRow.commit();

    for await (const row of db.query(`SELECT * FROM ${table}`).stream({ highWaterMark: 200 })) {
      const values = {};
      headers.forEach((header) => { values[header] = display(row[header]); });
      const addedRow = sheet.addRow(values);
      addedRow.eachCell((cell) => {
        cell.font = cell.value === '—' ? NULL_FONT : BODY_FONT;
      });
      addedRow.commit();
    }
    sheet.commit();
  }

  await workbook.commit();
}

// Writes the workbook beside the old one, then puts it in its place (the old one stays whole if anything fails)
async function writeExport(db) {
  const tempPath = `${OUTPUT_PATH}.tmp`;
  try { await writeWorkbook(db, tempPath); }
  catch (error) { try { fs.unlinkSync(tempPath); } catch {} throw error; }
  try {
    fs.renameSync(tempPath, OUTPUT_PATH);
  } catch (error) {
    fs.unlinkSync(tempPath);
    throw new Error(`${OUTPUT_PATH} is open in another program (e.g. Excel) — close it so the export can save. (${error.message})`);
  }
  return OUTPUT_PATH;
}

// A connection of its own to the database file (settings.file), and how to close it: query(sql, done),
// query(sql).stream() and end(done).
async function openDatabase(settings) {
  const pool = require('../file-database').createPool({ file: settings.file });
  return {
    query(sql, done) {
      if (!done) return { stream: () => pool.stream(sql) }; // (the rows one at a time, read from what was last saved)
      pool.query(sql).then(([rows]) => done(null, rows), (error) => done(error));
      return undefined;
    },
    end(done) { pool.end().then(() => done && done(), (error) => done && done(error)); }
  };
}
const closeDatabase = (db) => { try { db.end(() => {}); } catch {} };

// The export here, on this thread, with a connection of its own (npm run export-db)
async function runExport() {
  const db = await openDatabase(dbSettings());
  try { return await writeExport(db); } finally { closeDatabase(db); }
}

// The export in a background thread (export-db-worker.js), so the server keeps answering while it is made. One thread
// for the server's whole life, asked again for each copy: a new thread each time would read the libraries' files from
// disk again, and on Windows `npm run dev` (node --watch) restarts the server when a file it watches is read after an
// hour untouched (its "last opened" time changes; seen 2026-10-22).
let exporter = null;
function exportThread() {
  if (exporter) return exporter;
  const worker = new Worker(path.join(__dirname, 'export-db-worker.js'), { workerData: { db: dbSettings() } });
  worker.unref(); // (it never keeps the server from stopping)
  const waiting = [];
  // (only the thread's own answers count: with `npm run dev` Node sends notes of its own on the same channel)
  worker.on('message', (message) => {
    if (!message || typeof message.exported !== 'boolean') return;
    const asked = waiting.shift();
    if (asked) { if (message.exported) asked.resolve(OUTPUT_PATH); else asked.reject(new Error(message.message)); }
  });
  // a thread that stopped is made again at the next copy
  const stopped = (error) => { if (exporter === thread) exporter = null; while (waiting.length) waiting.shift().reject(error); };
  worker.on('error', stopped);
  worker.on('exit', (code) => stopped(new Error(`the export thread stopped (code ${code})`)));
  const thread = { ask: () => new Promise((resolve, reject) => { waiting.push({ resolve, reject }); worker.postMessage('export'); }) };
  return (exporter = thread);
}
const runExportInBackground = () => exportThread().ask();

// The workbook is rebuilt when the data changed, but not in the middle of busy moments (run-when-quiet.js): checked once
// a minute, rebuilt once the data has stayed the same for a whole minute, at most every 5 minutes, and after 15 minutes
// if the data never stops changing. Right after the server starts it is rebuilt at once. It is made in a background
// thread (runExportInBackground).
function startAutoExport(pool, { intervalMs = 60000 } = {}) {
  return runWhenQuiet({
    signature: () => fetchTableSignature(pool),
    job: async () => {
      await runExportInBackground();
      console.log(`[export-db] hr_platform_database.xlsx refreshed (${new Date().toLocaleTimeString()})`);
    },
    onError: (error) => console.warn('[export-db] auto-export check failed:', error.message),
    everyMs: intervalMs, gapMs: 5 * 60000,
  });
}

module.exports = { runExport, runExportInBackground, writeExport, openDatabase, closeDatabase, startAutoExport, OUTPUT_PATH };

if (require.main === module) {
  require('dotenv').config();

  runExport().then((outputPath) => {
    console.log(`Saved ${outputPath}`);
  }).catch((error) => {
    console.error('Export failed:', error.message);
    process.exit(1);
  });
}
