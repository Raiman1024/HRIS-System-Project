// Which database this copy uses, read by the server and by the scripts: the database file in the folder
// (file-database.js), data/hr.sqlite unless .env DB_FILE names another one (a test copy with a database of its own).
// Nothing else needs to be started. (2026-12-03, owner: "make it like a node.js only same on the database, the database
// will be saved on the folder"; XAMPP's MySQL is no longer used. scripts/copy-to-file-database.js makes the file from a
// MySQL database, for a copy that still has its data there.)
// The settings are plain values, so they can be handed to a worker thread as they are.
const path = require('path');

const DEFAULT_FILE = path.join('data', 'hr.sqlite');

function databaseSettings() {
  const file = String(process.env.DB_FILE || '').trim() || DEFAULT_FILE;
  return { file: path.resolve(__dirname, file) };
}

// for the server's log: which database this is
function databaseName(settings = databaseSettings()) {
  return `the database file ${path.relative(__dirname, settings.file) || settings.file}`;
}

// One connection for a script: query, beginTransaction, commit, rollback, end.
async function openConnection(settings = databaseSettings()) {
  const pool = require('./file-database').createPool({ file: settings.file });
  const connection = await pool.getConnection();
  return { ...connection, end: async () => { connection.release(); await pool.end(); } };
}

module.exports = { databaseSettings, databaseName, openConnection };
