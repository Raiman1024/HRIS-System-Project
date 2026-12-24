// Makes the database file data/hr.sqlite (file-database.js) from this copy's MySQL database (.env DB_HOST, DB_USER,
// DB_PASSWORD, DB_NAME - hr_platform when none is set): every table with its columns, keys and indexes, and every row.
//     node scripts/copy-to-file-database.js            (stops if data/hr.sqlite is already there)
//     node scripts/copy-to-file-database.js --replace  (makes it again; stop the server that uses it first)
// MySQL is only read, all of it at one moment (a read-only snapshot): a server writing meanwhile changes nothing in the
// copy. The file is written as data/hr.sqlite.part and takes its name only when it is complete.
// The system itself no longer uses MySQL (2026-12-03): this is for a copy of it whose data is still in MySQL. It needs
// MySQL running and its connector, which is not installed any more: `npm install --no-save mysql2` first (--no-save
// leaves package.json as it is). With --replace, the file that was there is kept first, whole, in work/.
//
// How MySQL's tables are kept in the file: as file-database-tables.js makes them from a CREATE TABLE (the same code
// writes both), so a table copied from MySQL and one made by the code's own CREATE TABLE are alike:
// - the column types keep MySQL's names (INT(11), DECIMAL(12,2), DATETIME, ...), so file-database.js gives the values
//   back as mysql2 does; an AUTO_INCREMENT key becomes INTEGER PRIMARY KEY AUTOINCREMENT, counting on from MySQL's next
//   number
// - text that MySQL compares without capitals (..._ci) is compared without capitals here too (COLLATE NOCASE), so one
//   username whatever its capitals stays one account; ..._bin text keeps its capitals
// - DEFAULT CURRENT_TIMESTAMP is the local time, as on MySQL; ON UPDATE CURRENT_TIMESTAMP is a trigger that sets the
//   column when the row changes and the column itself was not changed
// - a NOT NULL column with no default gets MariaDB's '' / 0 when an INSERT leaves it out; NULL put into a NOT NULL
//   TIMESTAMP becomes the current time (as XAMPP's MariaDB, which is not in strict mode)
// - dates are kept as MySQL writes them: '2026-12-03', '2026-12-03 10:15:00' (local time)
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const ROOT = path.join(__dirname, '..');
require('dotenv').config({ path: path.join(ROOT, '.env') });
let mysql;
try { mysql = require('mysql2/promise'); } catch {
  console.error('The MySQL connector is not installed (the system no longer uses MySQL). To copy from MySQL, run first:  npm install --no-save mysql2');
  process.exit(1);
}
const { FILE } = require('../file-database');
const layout = require('../file-database-tables');

const name = (text) => '"' + String(text).replace(/"/g, '""') + '"';

function defaultOf(column) {
  const d = column.COLUMN_DEFAULT;
  if (d === null || d === undefined) return null;
  if (/^NULL$/i.test(d)) return 'NULL';
  if (/^current_timestamp(\(\d*\))?$/i.test(d)) return layout.NOW_LOCAL;
  if (/^curdate\(\)$/i.test(d)) return layout.TODAY_LOCAL;
  if (/^'[\s\S]*'$/.test(d) || /^-?\d+(\.\d+)?$/.test(d)) return d;
  throw new Error(`${column.TABLE_NAME}.${column.COLUMN_NAME}: the default ${d} is not known here`);
}
// a MySQL column (information_schema.COLUMNS) as file-database-tables.js describes one
function columnOf(column) {
  const auto = /auto_increment/i.test(column.EXTRA);
  let type = String(column.COLUMN_TYPE).replace(/\s+(unsigned|zerofill)\b/gi, '').toUpperCase();
  const listed = /^(ENUM|SET)\s*\(([\s\S]*)\)$/i.exec(String(column.COLUMN_TYPE));
  const members = listed ? [...listed[2].matchAll(/'((?:[^']|'')*)'/g)].map((m) => m[1].replace(/''/g, "'")) : null;
  if (listed) type = 'TEXT';
  const notNull = column.IS_NULLABLE === 'NO';
  const out = { name: column.COLUMN_NAME, type, notNull, auto, kind: listed ? listed[1].toUpperCase() : null, members,
    nocase: !!(column.COLLATION_NAME && /_ci$/i.test(column.COLLATION_NAME)),
    onUpdate: /on update current_timestamp/i.test(column.EXTRA), replaceNull: notNull && /^TIMESTAMP\b/.test(type) };
  const d = defaultOf(column);
  out.default = auto ? null : d !== null ? d : notNull ? layout.implicitOf(out) : 'NULL';
  return out;
}

async function main() {
  const replace = process.argv.includes('--replace');
  const target = FILE, part = target + '.part';
  if (fs.existsSync(target) && !replace) {
    console.error(`${path.relative(ROOT, target)} is already there. To make it again from MySQL: node scripts/copy-to-file-database.js --replace`);
    process.exit(1);
  }
  const dbName = process.env.DB_NAME || 'hr_platform';
  const source = await mysql.createConnection({ host: process.env.DB_HOST || 'localhost', user: process.env.DB_USER || 'root', password: process.env.DB_PASSWORD || '', database: dbName, dateStrings: true });
  for (const leftover of [part, part + '-wal', part + '-shm', part + '-journal']) fs.rmSync(leftover, { force: true });
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const file = new DatabaseSync(part);
  const counts = [];
  try {
    await source.query('START TRANSACTION READ ONLY, WITH CONSISTENT SNAPSHOT');
    const [tables] = await source.query("SELECT TABLE_NAME, AUTO_INCREMENT FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE' ORDER BY TABLE_NAME", [dbName]);
    const [columns] = await source.query('SELECT * FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? ORDER BY TABLE_NAME, ORDINAL_POSITION', [dbName]);
    const [indexes] = await source.query('SELECT TABLE_NAME, INDEX_NAME, NON_UNIQUE, COLUMN_NAME FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = ? ORDER BY TABLE_NAME, INDEX_NAME, SEQ_IN_INDEX', [dbName]);
    file.exec('PRAGMA journal_mode = DELETE; BEGIN');
    for (const { TABLE_NAME: table, AUTO_INCREMENT: next } of tables) {
      const own = columns.filter((c) => c.TABLE_NAME === table);
      const keys = indexes.filter((i) => i.TABLE_NAME === table);
      const primary = keys.filter((i) => i.INDEX_NAME === 'PRIMARY').map((i) => i.COLUMN_NAME);
      const auto = own.find((c) => /auto_increment/i.test(c.EXTRA));
      if (auto && (primary.length !== 1 || primary[0] !== auto.COLUMN_NAME)) throw new Error(`${table}: its AUTO_INCREMENT column is not its whole key`);
      // the table, its indexes (each name only once in the file: the table's name goes in front) and its ON UPDATE
      // triggers - made after the rows are in
      const model = {
        columns: own.map(columnOf),
        primary,
        indexes: [...new Set(keys.filter((i) => i.INDEX_NAME !== 'PRIMARY').map((i) => i.INDEX_NAME))].map((index) => {
          const parts = keys.filter((i) => i.INDEX_NAME === index);
          return { name: index, unique: !Number(parts[0].NON_UNIQUE), columns: parts.map((i) => i.COLUMN_NAME) };
        })
      };
      const [create, ...after] = layout.buildSql(table, model);
      file.exec(create);

      // the rows
      const [rows] = await source.query(`SELECT * FROM \`${table.replace(/`/g, '``')}\``);
      const names = own.map((c) => c.COLUMN_NAME);
      const insert = file.prepare(`INSERT INTO ${name(table)} (${names.map(name).join(', ')}) VALUES (${names.map(() => '?').join(', ')})`);
      for (const row of rows) insert.run(...names.map((n) => (row[n] === undefined ? null : row[n])));
      // the next number, as MySQL would give it
      if (auto && next) {
        const top = Number(file.prepare(`SELECT COALESCE(MAX(${name(auto.COLUMN_NAME)}), 0) AS top FROM ${name(table)}`).get().top);
        const seq = Math.max(Number(next) - 1, top);
        if (!file.prepare('UPDATE sqlite_sequence SET seq = ? WHERE name = ?').run(seq, table).changes) file.prepare('INSERT INTO sqlite_sequence (name, seq) VALUES (?, ?)').run(table, seq);
      }
      after.forEach((sql) => file.exec(sql));
      const copied = Number(file.prepare(`SELECT COUNT(*) AS n FROM ${name(table)}`).get().n);
      counts.push({ table, mysql: rows.length, file: copied });
    }
    file.exec('COMMIT');
    await source.query('COMMIT');
    file.exec('PRAGMA journal_mode = WAL');
  } catch (error) {
    try { file.exec('ROLLBACK'); } catch { /* none open */ }
    file.close(); await source.end();
    for (const leftover of [part, part + '-wal', part + '-shm', part + '-journal']) fs.rmSync(leftover, { force: true });
    throw error;
  }
  file.close();
  await source.end();
  // (the file that was there, whole - its -wal included - kept in work/ before it is replaced: it may hold data MySQL has not)
  if (fs.existsSync(target)) {
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
    const kept = path.join(ROOT, 'work', `hr-before-copy-${stamp}.sqlite`);
    fs.mkdirSync(path.dirname(kept), { recursive: true });
    const old = new DatabaseSync(target);
    try { old.exec(`VACUUM INTO '${kept.replace(/'/g, "''")}'`); } finally { old.close(); }
    console.log(`The file that was there is kept as ${path.relative(ROOT, kept)}`);
  }
  for (const old of [target, target + '-wal', target + '-shm']) fs.rmSync(old, { force: true });
  fs.renameSync(part, target);
  for (const leftover of [part + '-wal', part + '-shm']) fs.rmSync(leftover, { force: true });

  const wrong = counts.filter((c) => c.mysql !== c.file);
  const rows = counts.reduce((sum, c) => sum + c.file, 0);
  console.log(`${path.relative(ROOT, target)}: ${counts.length} tables, ${rows} rows, ${(fs.statSync(target).size / 1024 / 1024).toFixed(1)} MB, from MySQL ${dbName}`);
  if (wrong.length) { console.error('Rows that did not match:', wrong); process.exit(1); }
  console.log('Every table has as many rows as in MySQL.');
}

main().catch((error) => { console.error('The file database could not be made:', error.message); process.exit(1); });
