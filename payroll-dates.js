const {identity}=require('./notifications');
const {schedule}=require('./public/payroll-calendar.js');
const WorkSchedule=require('./public/work-schedule.js');
// Payroll cutoffs. A row with employee_id 0 is the company-wide cutoff for that month and pay period (it applies to every
// employee); a row with an employee's id is a one-off exception for that employee and wins over the company row.
// Without either, the calendar's default applies (from November 2026 every payroll covers 13 days, Monday to Saturday, one after
// another - Nov 11, Nov 26, Dec 11 ...; the 11th / 26th before, a rest-day cutoff moved back). The release date is
// never taken from here: it is always the 15th / 30th (the last day in February), moved to Monday from a Sunday - unless the
// admin moved that payday with "Change payday" (below).
// Moved paydays (owner 2026-11-10: "can you add a option like a early release of payroll and late release of payroll just like
// next week nov 16, 17, 18 is holiday no work ... the possible payroll for this 1st cut of 15th payroll is nov 13"; chose
// "Change payday" in Pay schedule, a bell notice + label for the employees, the table payroll_paydays): one row per payroll
// for every employee (employee_id 0). Released early = a workday after the cutoff and before the usual payday; released late
// = a workday after the usual payday and before the next payroll's usual payday. /api/payroll-dates hands them out with the
// cutoffs as {employee_id: 0, month, period, payday, payday_kind}, which payroll-calendar.js reads.
const ALL=0;
const PAYDAYS='CREATE TABLE IF NOT EXISTS payroll_paydays (employee_id INT NOT NULL DEFAULT 0, month CHAR(7) NOT NULL, period INT NOT NULL, release_date CHAR(10) NOT NULL, kind VARCHAR(8) NOT NULL, set_by INT NULL, set_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, PRIMARY KEY(employee_id,month,period))';
const YMD=/^\d{4}-\d{2}-\d{2}$/,ymd=d=>d.toISOString().slice(0,10);
// The moved paydays as calendar rows (none when the table is not made yet)
async function paydayRows(pool){
 try{const [rows]=await pool.query("SELECT month, period, release_date, kind, set_at FROM payroll_paydays WHERE employee_id = 0");
  return rows.filter(r=>YMD.test(String(r.release_date))).map(r=>({employee_id:ALL,month:r.month,period:Number(r.period),payday:String(r.release_date),payday_kind:r.kind,set_at:r.set_at}));}
 catch(e){if(e&&e.code==='ER_NO_SUCH_TABLE')return [];throw e;}
}
// The employees' bell: "Payday moved" for each moved payday not long past (the 3 days after it; the payday is in the key, so
// moving it again is new again)
async function paydayNotices(pool){
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Manila',year:'numeric',month:'2-digit',day:'2-digit'}).format(require('./clock').now());
 const since=ymd(new Date(Date.parse(today+'T00:00:00Z')-3*864e5));
 const day=s=>new Date(s+'T00:00:00Z').toLocaleDateString('en-US',{timeZone:'UTC',weekday:'short',month:'short',day:'numeric'});
 return (await paydayRows(pool)).filter(r=>r.payday>=since).map(r=>{const [y,m]=r.month.split('-').map(Number),usual=ymd(schedule(y,m,[])[r.period-1].releaseUsual);
  const name=r.period===1?'15th payroll':m===2?'End-of-month payroll':'30th payroll',kind=r.payday<usual?'early':'late';
  return {key:'payday-moved-'+r.month+'-'+r.period+'-'+r.payday,title:'Payday moved',content:name+' · paid '+day(r.payday)+' — released '+kind+' (usual payday '+day(usual)+')',date:r.set_at||new Date()};});
}
module.exports=(app,getPool)=>{
 async function db(){const pool=getPool();if(!pool)throw Error('Database unavailable.');await pool.query('CREATE TABLE IF NOT EXISTS payroll_dates (employee_id INT NOT NULL, month CHAR(7) NOT NULL, period INT NOT NULL, cutoff CHAR(10) NOT NULL, release_date CHAR(10) NOT NULL, PRIMARY KEY(employee_id,month,period))');await pool.query(PAYDAYS);return pool;}
 const valid=d=>typeof d==='string'&&YMD.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
 // An employee gets their own rows and the company rows; an admin asks for one employee (?employee_id=) or for the
 // company rows only (?employee_id=all, or no id). The moved paydays come with them (every employee's).
 app.get('/api/payroll-dates',async(req,res)=>{const user=identity(req);if(!user)return res.status(401).json({message:'Sign in again.'});
  const asked=String(req.query.employee_id||'all'),id=user.role==='admin'?(asked==='all'?ALL:Number(asked)):user.id;
  if(!Number.isInteger(id)||id<0)return res.status(400).json({message:'Choose an employee.'});
  try{const pool=await db();const [rows]=await pool.query('SELECT * FROM payroll_dates WHERE employee_id IN (?,?)',[id,ALL]);res.json(rows.concat(await paydayRows(pool)));}catch(e){res.status(503).json({message:'Unable to load saved payroll dates.'});}});
 // employee_id 0 = every employee (and it clears the one-off exceptions for that pay period); an id = that employee only
 app.put('/api/payroll-dates',async(req,res)=>{const user=identity(req);if(!user||user.role!=='admin')return res.status(403).json({message:'Sign in as admin.'});const b=req.body||{};
 if(!Number.isInteger(b.employee_id)||b.employee_id<0||![1,2].includes(b.period)||!/^\d{4}-(0[1-9]|1[0-2])$/.test(b.month)||!valid(b.cutoff)||!b.cutoff.startsWith(b.month+'-'))return res.status(400).json({message:'Choose a valid cutoff date within this month.'});
 const day=Number(b.cutoff.slice(-2));if(b.period===1?day>15:day<16)return res.status(400).json({message:'First-period cutoff must be in days 1–15; second-period cutoff must be from day 16 onward to keep periods ordered.'});
 const [y,m]=b.month.split('-').map(Number);
 try{const pool=await db();const everyone=b.employee_id===ALL;
  // (the payday it must not pass: a moved one when the admin moved it, else the usual one - which is what is stored)
  const part=schedule(y,m,await paydayRows(pool))[b.period-1],release=ymd(part.releaseUsual),payday=ymd(part.release);
  if(b.cutoff>payday)return res.status(400).json({message:'The cutoff must be on or before the payday ('+payday+').'});
  if(!everyone){const [users]=await pool.query('SELECT id FROM users WHERE id=?',[b.employee_id]);if(!users.length)return res.status(404).json({message:'Employee not found.'});}
  await pool.query('INSERT INTO payroll_dates (employee_id,month,period,cutoff,release_date) VALUES (?,?,?,?,?) ON DUPLICATE KEY UPDATE cutoff=VALUES(cutoff),release_date=VALUES(release_date)',[b.employee_id,b.month,b.period,b.cutoff,release]);
  if(everyone)await pool.query('DELETE FROM payroll_dates WHERE month=? AND period=? AND employee_id<>?',[b.month,b.period,ALL]);
  res.json({success:true,release_date:payday,scope:everyone?'all':'employee'});}catch(e){res.status(503).json({message:'Unable to save payroll dates. Check the database connection.'});}});
 // Change payday: { month, period, payday } - a day to release early or late, or null (or the usual day) for the usual payday
 app.put('/api/payroll-paydays',async(req,res)=>{const user=identity(req);if(!user||user.role!=='admin')return res.status(403).json({message:'Sign in as admin.'});const b=req.body||{};
  if(![1,2].includes(b.period)||!/^\d{4}-(0[1-9]|1[0-2])$/.test(b.month)||(b.payday!==null&&!valid(b.payday)))return res.status(400).json({message:'Choose a payroll and a valid payday.'});
  try{const pool=await db();const [cut]=await pool.query('SELECT employee_id, month, period, cutoff, release_date FROM payroll_dates WHERE employee_id=?',[ALL]);
   const [y,m]=b.month.split('-').map(Number),parts=schedule(y,m,cut),here=parts[b.period-1],usual=ymd(here.releaseUsual),cutoff=ymd(here.end);
   const [ny,nm]=m===12?[y+1,1]:[y,m+1],nextUsual=ymd(b.period===1?parts[1].releaseUsual:schedule(ny,nm,cut)[0].releaseUsual);
   const told=()=>{try{require('./notifications').broadcastUpdate();}catch(e){}};
   if(b.payday===null||b.payday===usual){await pool.query('DELETE FROM payroll_paydays WHERE employee_id=? AND month=? AND period=?',[ALL,b.month,b.period]);told();return res.json({success:true,payday:usual,kind:null});}
   if(!WorkSchedule.isWorkday(b.payday))return res.status(400).json({message:'Pick a workday for the payday.'});
   const kind=b.payday<usual?'early':'late';
   if(kind==='early'&&b.payday<=cutoff)return res.status(400).json({message:'An early payday must come after the cutoff ('+cutoff+'). Move the cutoff first.'});
   if(kind==='late'&&b.payday>=nextUsual)return res.status(400).json({message:'A late payday must come before the next payroll’s payday ('+nextUsual+').'});
   await pool.query('INSERT INTO payroll_paydays (employee_id,month,period,release_date,kind,set_by) VALUES (?,?,?,?,?,?) ON DUPLICATE KEY UPDATE release_date=VALUES(release_date),kind=VALUES(kind),set_by=VALUES(set_by),set_at=CURRENT_TIMESTAMP',[ALL,b.month,b.period,b.payday,kind,Number(user.id)||null]);
   told();res.json({success:true,payday:b.payday,kind});}catch(e){res.status(503).json({message:'Unable to save the payday. Check the database connection.'});}});
};
module.exports.paydayRows=paydayRows;
module.exports.paydayNotices=paydayNotices;
