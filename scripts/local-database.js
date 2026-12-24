const path=require('path');
const {Worker}=require('worker_threads');
const {runWhenQuiet}=require('./run-when-quiet');
const tables=['attendance','leave_requests','employee_payslips','payroll_dates'];
const file=path.join(__dirname,'..','data','hr-local.sqlite');
// Photos are files (attendance-images/); a leftover base64 copy never goes into the backup
const EXCLUDED_COLUMNS=['image_data'];
// The database the server uses (database.js: data/hr.sqlite, or .env DB_FILE)
const {databaseSettings:dbSettings}=require('../database');
// Reading the rows from the database and writing them (SQLite and the Excel copy) happen in a background thread,
// local-database-worker.js, so the server keeps answering meanwhile (2026-10-15: the writing froze it) and keeps its memory
// (2026-10-22: the rows were read here, 1.5 GB at the peak with 1000 employees). One thread for the server's whole life,
// asked again for each backup: a new thread each time read the libraries' files from disk again, and on Windows
// `npm run dev` (node --watch) restarts the server when a file it watches is read after an hour untouched.
let backupThread=null;
function backupWorker(){
 if(backupThread)return backupThread;
 const worker=new Worker(path.join(__dirname,'local-database-worker.js'),{workerData:{file,tables,excluded:EXCLUDED_COLUMNS,db:dbSettings()}});worker.unref();const waiting=[];
 // (only the thread's own answers: with `npm run dev` Node sends notes of its own on the same channel)
 worker.on('message',m=>{if(!m||!('tables' in m))return;const asked=waiting.shift();if(asked){if(Array.isArray(m.tables))asked.resolve(m.tables);else asked.reject(Object.assign(new Error(m.message),{code:m.code}));}});
 // a thread that stopped is made again at the next backup
 const stopped=e=>{if(backupThread===thread)backupThread=null;while(waiting.length)waiting.shift().reject(e);};
 worker.on('error',stopped);worker.on('exit',code=>stopped(new Error('the backup thread stopped (code '+code+')')));
 const thread={ask:()=>new Promise((resolve,reject)=>{waiting.push({resolve,reject});worker.postMessage('backup');})};
 return(backupThread=thread);
}
const syncLocalDatabase=()=>backupWorker().ask();
// A cheap fingerprint of the backed-up tables: CHECKSUM TABLE changes on any insert, update or delete
async function tablesSignature(pool){
 const [rows]=await pool.query('CHECKSUM TABLE '+tables.join(', '));
 return rows.map(r=>r.Table+':'+r.Checksum).join('|');
}
// Writes the SQLite/Excel backup only when the data actually changed (it used to rewrite everything every 15 seconds,
// freezing the server while it did), and not in the middle of busy moments (run-when-quiet.js): checked once a minute,
// written once the data has stayed the same for a whole minute, and after 15 minutes if the data never stops changing.
// Right after the server starts it is written at once.
function startLocalDatabaseBackup(pool,{intervalMs=60000}={}){
 return runWhenQuiet({signature:()=>tablesSignature(pool),job:()=>syncLocalDatabase(),onError:e=>console.warn('Local SQLite backup failed:',e.code||e.message),everyMs:intervalMs});}
module.exports={syncLocalDatabase,startLocalDatabaseBackup};
