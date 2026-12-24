// Makes the Excel copy (hr_platform_database.xlsx) in a background thread, so the server keeps answering while it is made
// (2026-10-22: made on the server's own thread, with 1000 employees it answered no one for 4 s each time). Started once by
// export-db.js and asked again for each copy; a database connection of its own for each, and the answer
// { exported: true } or { exported: false, message }.
const { parentPort, workerData } = require('worker_threads');
const { writeExport, openDatabase, closeDatabase } = require('./export-db');

parentPort.on('message', async () => {
  let db = null;
  try {
    db = await openDatabase(workerData.db);
    await writeExport(db);
    parentPort.postMessage({ exported: true });
  } catch (error) {
    parentPort.postMessage({ exported: false, message: error.message });
  } finally {
    if (db) closeDatabase(db);
  }
});
