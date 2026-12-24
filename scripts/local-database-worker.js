// Writes the local backup (data/hr-local.sqlite and data/hr-local.xlsx) in a background thread, so the server keeps
// answering while it writes (2026-10-15: writing it on the server's own thread froze every request for that moment).
// Started once by local-database.js and asked again for each backup; reads the rows from the database itself, with a connection
// of its own (2026-10-22: read on the server's thread and handed over, with 1000 employees they took 1.5 GB at the peak),
// and answers { tables: the number of rows per table } or { tables: null, message, code }.
const { parentPort, workerData } = require('worker_threads');
const fs = require('fs'), path = require('path');
const { DatabaseSync } = require('node:sqlite');
const { openConnection } = require('../database'); // (the database file: data/hr.sqlite, or .env DB_FILE)

async function backup() {
  const { file, tables, excluded, db: settings } = workerData;
  const snapshots = [];
  const source = await openConnection(settings);
  try {
    for (const table of tables) {
      try {
        const [columns] = await source.query('SHOW COLUMNS FROM ' + table);
        const keep = columns.map((c) => c.Field).filter((f) => !excluded.includes(f)).map((f) => '`' + f + '`');
        const [rows] = await source.query('SELECT ' + keep.join(',') + ' FROM ' + table);
        snapshots.push([table, rows]);
      } catch (error) { if (error.code !== 'ER_NO_SUCH_TABLE') throw error; }
    }
  } finally {
    await source.end().catch(() => {});
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  try {
    db.exec('CREATE TABLE IF NOT EXISTS backup_metadata (table_name TEXT PRIMARY KEY, synced_at TEXT, row_count INTEGER)');
    db.exec('BEGIN');
    for (const [table, rows] of snapshots) {
      db.exec('CREATE TABLE IF NOT EXISTS ' + table + ' (record_key TEXT PRIMARY KEY, employee_id TEXT, data_json TEXT NOT NULL)');
      db.exec('DELETE FROM ' + table);
      const insert = db.prepare('INSERT INTO ' + table + ' VALUES (?,?,?)');
      rows.forEach((row, i) => insert.run(String(row.id ?? [row.employee_id, row.month, row.period, i].join(':')), String(row.employee_id ?? ''), JSON.stringify(row)));
      db.prepare('INSERT OR REPLACE INTO backup_metadata VALUES (?,?,?)').run(table, new Date().toISOString(), rows.length);
    }
    db.exec('COMMIT');
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch {}
    throw error;
  } finally {
    db.close();
  }
  await require('./local-excel')(snapshots).catch((error) => console.warn('Excel backup could not refresh:', error.code || error.message));
  return snapshots.map(([table, rows]) => ({ table, rows: rows.length }));
}

parentPort.on('message', async () => {
  try { parentPort.postMessage({ tables: await backup() }); }
  catch (error) { parentPort.postMessage({ tables: null, message: error.message, code: error.code }); }
});
