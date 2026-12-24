const {identity,broadcastUpdate}=require('./notifications');
const {detectForEmployee,detectMany,MONTH,INPUT_ERROR}=require('./payslip-attendance');
const {onNewPayslip}=require('./thirteenth-month');
// Attendance breakdown saved with a payslip. The marker is absent_deduction (sent to the front end as has_breakdown):
// a breakdown save always stores absent/late/other deductions, and a legacy save either keeps all 10 columns or clears
// all 10, so absent_deduction IS NULL exactly when the slip has no breakdown (older slips, or the total was edited
// without one). The counts, daily_rate and attendance_detail can still be NULL inside a breakdown (optional fields).
// Counts: [max, step] (a pay period has at most 31 days; absent/leave days go in half days; late minutes <= minutes in 31 days).
const COUNTS={absent_days:[31,0.5],late_count:[31,1],late_minutes:[44640,1],leave_days:[31,0.5],undertime_days:[31,1]};
const AMOUNTS=['absent_deduction','late_deduction','other_deductions'];
const BREAKDOWN=[...Object.keys(COUNTS),...AMOUNTS,'daily_rate','attendance_detail'];
const MIGRATION='ALTER TABLE employee_payslips ADD COLUMN IF NOT EXISTS absent_days DECIMAL(5,1) NULL, ADD COLUMN IF NOT EXISTS late_count INT NULL, ADD COLUMN IF NOT EXISTS late_minutes INT NULL, ADD COLUMN IF NOT EXISTS leave_days DECIMAL(5,1) NULL, ADD COLUMN IF NOT EXISTS undertime_days INT NULL, ADD COLUMN IF NOT EXISTS absent_deduction DECIMAL(12,2) NULL, ADD COLUMN IF NOT EXISTS late_deduction DECIMAL(12,2) NULL, ADD COLUMN IF NOT EXISTS other_deductions DECIMAL(12,2) NULL, ADD COLUMN IF NOT EXISTS daily_rate DECIMAL(10,2) NULL, ADD COLUMN IF NOT EXISTS attendance_detail TEXT NULL, ADD COLUMN IF NOT EXISTS sss DECIMAL(12,2) NULL, ADD COLUMN IF NOT EXISTS philhealth DECIMAL(12,2) NULL, ADD COLUMN IF NOT EXISTS pagibig DECIMAL(12,2) NULL, ADD COLUMN IF NOT EXISTS salary_loan DECIMAL(12,2) NULL, ADD COLUMN IF NOT EXISTS calamity_loan DECIMAL(12,2) NULL, ADD COLUMN IF NOT EXISTS overtime_hours DECIMAL(6,2) NULL, ADD COLUMN IF NOT EXISTS night_diff_hours DECIMAL(6,2) NULL, ADD COLUMN IF NOT EXISTS night_diff DECIMAL(12,2) NULL, ADD COLUMN IF NOT EXISTS excess_hours DECIMAL(6,2) NULL, ADD COLUMN IF NOT EXISTS excess_pay DECIMAL(12,2) NULL, ADD COLUMN IF NOT EXISTS medical_allowance DECIMAL(12,2) NULL, ADD COLUMN IF NOT EXISTS cash_advance DECIMAL(12,2) NULL, ADD COLUMN IF NOT EXISTS company_loan DECIMAL(12,2) NULL, ADD COLUMN IF NOT EXISTS overpayment DECIMAL(12,2) NULL, ADD COLUMN IF NOT EXISTS transport_allowance DECIMAL(12,2) NULL, ADD COLUMN IF NOT EXISTS holiday_regular_days DECIMAL(5,2) NULL, ADD COLUMN IF NOT EXISTS holiday_regular_pay DECIMAL(12,2) NULL, ADD COLUMN IF NOT EXISTS holiday_special_days DECIMAL(5,2) NULL, ADD COLUMN IF NOT EXISTS holiday_special_pay DECIMAL(12,2) NULL, ADD COLUMN IF NOT EXISTS sss_er DECIMAL(12,2) NULL, ADD COLUMN IF NOT EXISTS philhealth_er DECIMAL(12,2) NULL, ADD COLUMN IF NOT EXISTS pagibig_er DECIMAL(12,2) NULL, ADD COLUMN IF NOT EXISTS pagibig_salary_loan DECIMAL(12,2) NULL, ADD COLUMN IF NOT EXISTS pagibig_calamity_loan DECIMAL(12,2) NULL';
// Custom items (owner's request, 2026-10-08): pay items HR names for one employee in the pay setup ("Rice allowance",
// "Uniform"...). On the payslip: custom_items is the list [{name, kind: 'add' | 'deduct', amount}], custom_pay the sum of
// the added ones (an earning, part of net pay) and custom_deduction the sum of the deducted ones (part of total
// deductions). A save that sends no list leaves the payslip with none, so the totals never count an unlisted item.
const MIGRATION_CUSTOM='ALTER TABLE employee_payslips ADD COLUMN IF NOT EXISTS custom_items TEXT NULL, ADD COLUMN IF NOT EXISTS custom_pay DECIMAL(12,2) NULL, ADD COLUMN IF NOT EXISTS custom_deduction DECIMAL(12,2) NULL';
const CUSTOM=['custom_items','custom_pay','custom_deduction'],CUSTOM_MAX=20;
// Government contributions (SSS, PhilHealth, Pag-IBIG: amounts) and loans (an amount when the admin ticks the loan, NULL
// when not taken, so it never shows on the payslip). They are part of total deductions on every save that sends them.
const CONTRIB=['sss','philhealth','pagibig'],LOANS=['salary_loan','calamity_loan'],EXTRAS=[...CONTRIB,...LOANS];
const num=(v,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=max;
const cents=v=>Math.round(Number((v*100).toPrecision(15)));
// undefined = none sent (older editor); {error} = 400; otherwise the values to store and their sum in cents.
function readExtras(b){
 if(!EXTRAS.some(k=>b[k]!==undefined))return undefined;
 if(CONTRIB.some(k=>!num(b[k],99999999)))return {error:'Send SSS, PhilHealth and Pag-IBIG as amounts from 0 to 99,999,999.'};
 if(LOANS.some(k=>b[k]!=null&&!num(b[k],99999999)))return {error:'Send each loan as an amount from 0 to 99,999,999, or leave it off.'};
 return {values:EXTRAS.map(k=>b[k]==null?null:cents(b[k])/100),cents:EXTRAS.reduce((sum,k)=>sum+(b[k]==null?0:cents(b[k])),0)};
}
// More pay items (sent together by the current editor): night differential, excess-hours pay and medical allowance are
// earnings (amounts, part of net pay); overtime / night-diff / excess hours are the hours behind the pay (NULL = none
// entered; at most 744, the hours in 31 days); cash advance and company loan work like the loans (NULL = not taken);
// overpayment is a deduction amount. The deductions among them are part of total deductions.
const PAY_EARN=['night_diff','excess_pay','medical_allowance'],PAY_HOURS=['overtime_hours','night_diff_hours','excess_hours'],PAY_LOANS=['cash_advance','company_loan'],PAY_DED=['overpayment'];
const PAY=[...PAY_EARN,...PAY_HOURS,...PAY_LOANS,...PAY_DED];
function readPay(b){
 if(!PAY.some(k=>b[k]!==undefined))return undefined;
 if([...PAY_EARN,...PAY_DED].some(k=>!num(b[k],99999999)))return {error:'Send night differential, excess hours pay, medical allowance and overpayment as amounts from 0 to 99,999,999.'};
 if(PAY_HOURS.some(k=>b[k]!=null&&!num(b[k],744)))return {error:'Send overtime, night differential and excess hours from 0 to 744, or leave them empty.'};
 if(PAY_LOANS.some(k=>b[k]!=null&&!num(b[k],99999999)))return {error:'Send the cash advance and company loan as amounts from 0 to 99,999,999, or leave them off.'};
 return {values:PAY.map(k=>b[k]==null?null:cents(b[k])/100),dedCents:[...PAY_LOANS,...PAY_DED].reduce((sum,k)=>sum+(b[k]==null?0:cents(b[k])),0)};
}
// Transportation allowance and holiday pay (earnings, part of net pay), sent together by the current editor; the days
// behind each holiday pay are NULL when none were entered (at most 31). An editor without them leaves these columns alone.
const HOL_EARN=['transport_allowance','holiday_regular_pay','holiday_special_pay'],HOL_DAYS=['holiday_regular_days','holiday_special_days'];
const HOL=[...HOL_EARN,...HOL_DAYS];
function readHoliday(b){
 if(!HOL.some(k=>b[k]!==undefined))return undefined;
 if(HOL_EARN.some(k=>!num(b[k],99999999)))return {error:'Send the transportation allowance and holiday pay as amounts from 0 to 99,999,999.'};
 if(HOL_DAYS.some(k=>b[k]!=null&&!num(b[k],31)))return {error:'Send the holiday days worked from 0 to 31, or leave them empty.'};
 return {values:HOL.map(k=>b[k]==null?null:cents(b[k])/100)};
}
// Pag-IBIG salary (multi-purpose) and calamity loans, beside the SSS ones (salary_loan and calamity_loan): an amount when
// ticked, NULL when not taken, and part of total deductions. An editor without them leaves these columns alone.
const GOV_LOANS=['pagibig_salary_loan','pagibig_calamity_loan'];
function readGovLoans(b){
 if(!GOV_LOANS.some(k=>b[k]!==undefined))return undefined;
 if(GOV_LOANS.some(k=>b[k]!=null&&!num(b[k],99999999)))return {error:'Send each Pag-IBIG loan as an amount from 0 to 99,999,999, or leave it off.'};
 return {values:GOV_LOANS.map(k=>b[k]==null?null:cents(b[k])/100),dedCents:GOV_LOANS.reduce((sum,k)=>sum+(b[k]==null?0:cents(b[k])),0)};
}
// The company's (employer, ER) share of SSS, PhilHealth and Pag-IBIG: recorded on the payslip for the employee to see,
// never deducted (not part of total deductions or net pay). NULL = not recorded; an editor without them leaves them alone.
const ER=['sss_er','philhealth_er','pagibig_er'];
function readEmployer(b){
 if(!ER.some(k=>b[k]!==undefined))return undefined;
 if(ER.some(k=>b[k]!=null&&!num(b[k],99999999)))return {error:'Send the company share of SSS, PhilHealth and Pag-IBIG as amounts from 0 to 99,999,999.'};
 return {values:ER.map(k=>b[k]==null?null:cents(b[k])/100)};
}
// {error} = 400; otherwise the three values to store (all NULL when there is no item) and the deducted cents. An item
// with an amount of 0 is not on the payslip.
function readCustom(b){
 if(b.custom_items===undefined||b.custom_items===null)return {values:[null,null,null],dedCents:0};
 const bad={error:'Send each custom item with a name (up to 40 characters), whether it is added or deducted, and an amount from 0 to 99,999,999 ('+CUSTOM_MAX+' items at most).'};
 if(!Array.isArray(b.custom_items)||b.custom_items.length>CUSTOM_MAX)return bad;
 const items=[];let add=0,ded=0;
 for(const x of b.custom_items){
  if(!x||typeof x!=='object'||typeof x.name!=='string'||!['add','deduct'].includes(x.kind)||!num(x.amount,99999999))return bad;
  const name=x.name.replace(/\s+/g,' ').trim();if(!name||name.length>40)return bad;
  const c=cents(x.amount);if(!c)continue;
  const item={name,kind:x.kind,amount:c/100},pd=Number(x.per_day),dy=Number(x.days);
  // (a meal paid per day keeps its amount a day and the days: "10 days × ₱50.00" on the payslip - payslip-attendance.js)
  if(x.per_day!=null&&x.days!=null&&Number.isFinite(pd)&&pd>0&&pd<=99999999&&Number.isFinite(dy)&&dy>=0&&dy<=62){item.per_day=Math.round(pd*100)/100;item.days=Math.round(dy*2)/2;}
  items.push(item);if(x.kind==='add')add+=c;else ded+=c;
 }
 return {values:items.length?[JSON.stringify(items),add/100,ded/100]:[null,null,null],dedCents:ded};
}
// undefined = no breakdown sent (legacy editor); {error} = 400; otherwise the values to store, with the server-computed total
// (absent + late + other, plus the contributions and loans in extraCents).
function readBreakdown(b,extraCents=0){
 if(!BREAKDOWN.some(k=>b[k]!==undefined))return undefined;
 if(AMOUNTS.some(k=>!num(b[k],99999999)))return {error:'Send absent, late and other deductions as amounts from 0 to 99,999,999.'};
 if(Object.entries(COUNTS).some(([k,[max,step]])=>b[k]!=null&&!(num(b[k],max)&&Number.isInteger(b[k]/step))))return {error:'Check the absent, late, leave and undertime counts.'};
 if(b.daily_rate!=null&&!num(b.daily_rate,99999999.99))return {error:'Check the daily rate.'};
 // (a saved payslip is up to date by HR's word: the "changed since it was made" mark of payslip-stale.js goes with the save)
 let detail=null;if(b.attendance_detail!=null){if(typeof b.attendance_detail!=='object'||Array.isArray(b.attendance_detail))return {error:'attendance_detail must be an object.'};delete b.attendance_detail.stale;try{detail=JSON.stringify(b.attendance_detail);}catch{detail=undefined;}if(typeof detail!=='string'||detail.length>20000)return {error:'attendance_detail is too large (20,000 characters at most).'};}
 const parts=AMOUNTS.map(k=>cents(b[k])),totalCents=parts.reduce((a,c)=>a+c,0)+extraCents;
 if(totalCents>9999999900)return {error:'Total deductions are too large.'};
 if(b.deductions!==undefined&&(!num(b.deductions,99999999)||Math.abs(b.deductions-totalCents/100)>0.01+1e-9))return {error:'Total deductions must equal absent + late + other deductions, contributions, loans, cash advance and overpayment.'};
 const counts=Object.keys(COUNTS).map(k=>b[k]==null?null:b[k]);
 return {deductions:totalCents/100,values:[...counts,...parts.map(c=>c/100),b.daily_rate==null?null:cents(b.daily_rate)/100,detail]};
}
// Employee signatures (user's rules, 2026-10-02): the employee signs each payslip to acknowledge it; a signature is final;
// if HR changes the payslip's amounts afterwards, that signature no longer counts and the employee is asked to sign again
// (earlier signatures stay as history). A signature belongs to the amounts it was given for: their fingerprint is stored
// with it, and a payslip counts as signed while its current amounts match a signature's fingerprint.
const crypto=require('crypto');
const SIGNED_FIELDS=['basic','allowance','overtime','night_diff','excess_pay','medical_allowance','transport_allowance','holiday_regular_pay','holiday_special_pay','deductions','absent_deduction','late_deduction','other_deductions','overpayment','sss','philhealth','pagibig','salary_loan','calamity_loan','pagibig_salary_loan','pagibig_calamity_loan','company_loan','cash_advance'];
// (no amount and ₱0 are the same: an older payslip re-saved with its blanks as 0 keeps its signature)
// (custom items are part of it only when the payslip has some, so every signature given before they existed still counts)
const fingerprint=row=>{const custom=['custom_pay','custom_deduction'].map(k=>(Number(row[k])||0).toFixed(2));
 return crypto.createHash('sha256').update(SIGNED_FIELDS.map(k=>(Number(row[k])||0).toFixed(2)).join('|')+(custom.some(v=>v!=='0.00')?'|custom:'+custom.join('|'):'')).digest('hex');};
const SIGNATURES_TABLE='CREATE TABLE IF NOT EXISTS payslip_signatures (id INT AUTO_INCREMENT PRIMARY KEY, employee_id INT NOT NULL, month CHAR(7) NOT NULL, period INT NOT NULL, image MEDIUMTEXT NOT NULL, fingerprint CHAR(64) NOT NULL, signed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, UNIQUE KEY payslip_signature (employee_id,month,period,fingerprint))';
// Removed payslips (owner asked 2026-10-09: "add an option to remove a payslip if the user inputted wrong on it"): HR
// removes a payslip made by mistake. The payslip and its signatures leave the live tables; a copy of both is kept here
// (who removed it, when, why) - out of sight, put back with scripts/restore-removed-payslip.js.
const REMOVED_TABLE='CREATE TABLE IF NOT EXISTS removed_payslips (id INT AUTO_INCREMENT PRIMARY KEY, employee_id INT NOT NULL, month CHAR(7) NOT NULL, period INT NOT NULL, payslip LONGTEXT NOT NULL, signatures LONGTEXT NULL, reason VARCHAR(300) NULL, removed_by INT NULL, removed_by_name VARCHAR(120) NULL, removed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, restored_at TIMESTAMP NULL DEFAULT NULL, KEY removed_payslip (employee_id, month, period))';
// On each payslip: signature (the one that counts now: {id, signed_at}, or null), signature_state ('signed' / 'changed' when
// only earlier amounts were signed / 'unsigned') and signatures (all of them, newest first, each {id, signed_at, current}).
// (employeeId null: the payslips of several employees, each matched with its own employee's signatures)
// (range/at: the same months as the payslips read; the signatures are grouped once by payslip - each payslip went through
// every signature of everyone, 2026-10-21)
async function attachSignatures(pool,rows,employeeId,range=[],at=[]){
 const ids=employeeId==null?[...new Set(rows.map(r=>r.employee_id))]:[employeeId];if(!ids.length)return rows;
 const [sigs]=await pool.query('SELECT id, employee_id, month, period, fingerprint, signed_at FROM payslip_signatures WHERE employee_id IN (?)'+range.map(r=>' AND '+r).join('')+' ORDER BY signed_at DESC, id DESC',[ids,...at]);
 const keyOf=r=>Number(r.employee_id)+'|'+r.month+'|'+Number(r.period),byPayslip=new Map();
 for(const s of sigs){const key=keyOf(s);if(!byPayslip.has(key))byPayslip.set(key,[]);byPayslip.get(key).push(s);}
 for(const row of rows){const fp=fingerprint(row),mine=byPayslip.get(keyOf(row))||[],current=mine.find(s=>s.fingerprint===fp)||null;
  row.signature=current?{id:current.id,signed_at:current.signed_at}:null;row.signature_state=current?'signed':mine.length?'changed':'unsigned';
  row.signatures=mine.map(s=>({id:s.id,signed_at:s.signed_at,current:s===current}));}
 return rows;
}
const parseDetail=row=>{if(typeof row.attendance_detail==='string'){try{row.attendance_detail=JSON.parse(row.attendance_detail);}catch{row.attendance_detail=null;}}row.has_breakdown=row.absent_deduction!=null;
 let items=[];if(typeof row.custom_items==='string'){try{const v=JSON.parse(row.custom_items);if(Array.isArray(v))items=v;}catch{items=[];}}row.custom_items=items;return row;};
module.exports=(app,getPool)=>{
 let ready;
 async function db(){const pool=getPool();if(!pool)throw Error('Database unavailable.');if(!ready)ready=pool.query(`CREATE TABLE IF NOT EXISTS employee_payslips (employee_id INT NOT NULL, month CHAR(7) NOT NULL, period INT NOT NULL, basic DECIMAL(12,2) NOT NULL, allowance DECIMAL(12,2) NOT NULL, overtime DECIMAL(12,2) NOT NULL, deductions DECIMAL(12,2) NOT NULL, notes TEXT, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, PRIMARY KEY(employee_id,month,period))`).then(()=>pool.query(MIGRATION)).then(()=>pool.query(MIGRATION_CUSTOM)).then(()=>pool.query(SIGNATURES_TABLE)).then(()=>pool.query(REMOVED_TABLE)).catch(e=>{ready=null;console.error('Payslips table setup:',e.message);throw e;});await ready;return pool;}
 // Admin payslip editor auto-fill: absences, lates, leave, holidays and deductions detected from attendance (read-only).
 // Each query value must be a plain string: Express's qs parser turns month[]=… into an array, which is a 400.
 app.get('/api/payslips/detect',async(req,res)=>{const user=identity(req);if(!user||user.role!=='admin')return res.status(403).json({message:'Sign in as an admin to detect attendance.'});const {employee_id:id,month,period}=req.query;const bad={message:'Choose an employee, a month (YYYY-MM) and pay period 1 or 2.'};const all=id==='all';if(typeof id!=='string'||typeof month!=='string'||typeof period!=='string'||(!all&&!/^[1-9]\d{0,9}$/.test(id))||!MONTH.test(month)||!['1','2'].includes(period))return res.status(400).json(bad);const pool=getPool();if(!pool)return res.status(503).json({message:'Attendance detection unavailable. Connect the database and try again.'});try{/* (employee_id=all: every employee in one answer, { month, period, employees: { id: check } } - Pay setup asked once per employee, and with 1000 never finished, 2026-10-22) */if(all){const key=month+'|'+Number(period),found=await detectMany(pool,null,[[month,Number(period)]],require('./clock').now());return res.set('Cache-Control','no-store').json({month,period:Number(period),employees:Object.fromEntries([...found].map(([emp,per])=>[emp,per.get(key)]))});}const result=await detectForEmployee(pool,Number(id),month,Number(period),require('./clock').now());if(!result)return res.status(404).json({message:'Employee not found.'});res.set('Cache-Control','no-store').json(result);}catch(e){if(e&&e.code===INPUT_ERROR)return res.status(400).json(bad);console.error('Payslip detect:',e.message);res.status(503).json({message:'Attendance detection unavailable. Check the database connection.'});}});
 // The signed-in employee's own attendance for the pay period running today, counted as payroll counts it (the employee
 // Dashboard's Attendance card, 2026-10-22): this month's first period, else its second once the first is over, else
 // next month's first. Only the figures the card shows go out.
 app.get('/api/my-attendance-summary',async(req,res)=>{const user=identity(req);if(!user)return res.status(401).json({message:'Please sign in again.'});const pool=getPool();if(!pool)return res.status(503).json({message:'Attendance is unavailable. Connect the database and try again.'});
  try{const now=require('./clock').now(),month=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Manila',year:'numeric',month:'2-digit'}).format(now).slice(0,7);
   const after=m=>{const [y,mm]=m.split('-').map(Number);return mm===12?(y+1)+'-01':y+'-'+String(mm+1).padStart(2,'0');};let d=null;
   for(const [m,p] of [[month,1],[month,2],[after(month),1]]){d=await detectForEmployee(pool,Number(user.id),m,p,now);if(!d||d.final===false)break;}
   if(!d)return res.status(404).json({message:'Employee not found.'});
   // (a holiday that has come reads Present for the employee, as on the attendance pages - owner 2026-11-03; only here, the payslip's own counts are left alone)
   const holidays=(d.holidays||[]).filter(h=>h&&!h.upcoming&&!h.worked).length;
   res.set('Cache-Control','no-store').json({month:d.month,period:d.period,period_start:d.period_start,period_end:d.period_end,counted_through:d.counted_through,final:d.final,workdays:d.workdays+holidays,present_days:d.present_days+holidays,on_time:(d.on_time.dates||[]).length+holidays,late:d.late.count,absent:d.absent.days,leave:d.leave.days,undertime:d.undertime.count});
  }catch(e){console.error('My attendance summary:',e.message);res.status(503).json({message:'Attendance is unavailable. Check the database connection.'});}});
 // attendance_detail is sent as parsed JSON (object) or null; DECIMAL columns come back as strings like the existing ones;
 // has_breakdown (boolean) says whether the slip carries an attendance breakdown (absent_deduction IS NOT NULL).
 // (admins: employee_id=all gives every employee's payslips in one answer - the Payroll page asked once per employee,
 // 108 requests on each refresh with 108 employees, until 2026-10-19)
 app.get('/api/payslips',async(req,res)=>{const user=identity(req);if(!user)return res.status(401).json({message:'Please sign in again.'});const all=user.role==='admin'&&req.query.employee_id==='all';const id=user.role==='admin'?Number(req.query.employee_id):user.id;if(!all&&!Number.isInteger(Number(id)))return res.status(400).json({message:'Select an employee.'});try{const pool=await db();const month=v=>all&&typeof v==='string'&&/^20\d{2}-(0[1-9]|1[0-2])$/.test(v)?v:null,since=month(req.query.from),before=month(req.query.before);/* (?from=YYYY-MM: those months on; ?before=YYYY-MM: the months before it - 2026-10-21, every payslip ever made came on each read) */const range=[since&&'month >= ?',before&&'month < ?'].filter(Boolean),at=[since,before].filter(Boolean);const [rows]=all?await pool.query('SELECT * FROM employee_payslips'+(range.length?' WHERE '+range.join(' AND '):'')+' ORDER BY employee_id, month DESC, period DESC',at):await pool.query('SELECT * FROM employee_payslips WHERE employee_id=? ORDER BY month DESC, period DESC',[id]);res.json(await attachSignatures(pool,rows.map(parseDetail),all?null:id,range,at));}catch(e){res.status(503).json({message:'Payslips unavailable. Connect the database and try again.'});}});
 // Breakdown sent: all breakdown columns are replaced and deductions = absent + late + other (server-computed).
 // No breakdown sent (the current editor): the stored breakdown is kept only while the stored total stays the same;
 // if the total changes it is cleared to NULL so a stale breakdown can never contradict the total. The IF(...)
 // assignments sit before deductions=VALUES(deductions) so they compare against the old total.
 // (also called from inside the server by the automatic payroll — req.internal, with req.insertOnly: the payslip is
 // saved only when the employee has none for that payroll yet, and the answer says whether it was: {created})
 const putPayslip=async(req,res)=>{const user=req.internal===true?{role:'admin'}:identity(req);if(!user||user.role!=='admin')return res.status(403).json({message:'Sign in as an admin to save payslips.'});const b=req.body||{};
 // a new December 15th payslip gets its 13th month pay line (thirteenth-month.js; owner, 2026-12-02 - part 2). If that
 // cannot be worked out, the payslip is still saved, without the line.
 try{await onNewPayslip(await db(),b);}catch(e){console.error('13th month pay:',e.message);}const fields=['basic','allowance','overtime'];const extras=readExtras(b);if(extras&&extras.error)return res.status(400).json({message:extras.error});const pay=readPay(b);if(pay&&pay.error)return res.status(400).json({message:pay.error});const hol=readHoliday(b);if(hol&&hol.error)return res.status(400).json({message:hol.error});const er=readEmployer(b);if(er&&er.error)return res.status(400).json({message:er.error});const gl=readGovLoans(b);if(gl&&gl.error)return res.status(400).json({message:gl.error});const custom=readCustom(b);if(custom.error)return res.status(400).json({message:custom.error});const extraCents=(extras?extras.cents:0)+(pay?pay.dedCents:0)+(gl?gl.dedCents:0)+custom.dedCents;const breakdown=readBreakdown(b,extraCents);if(!Number.isInteger(b.employee_id)||typeof b.month!=='string'||!MONTH.test(b.month)||![1,2].includes(b.period)||fields.some(k=>!num(b[k],99999999))||(!breakdown&&!num(b.deductions,99999999))||typeof b.notes!=='string'||b.notes.length>2000)return res.status(400).json({message:'Check the payslip fields.'});if(breakdown&&breakdown.error)return res.status(400).json({message:breakdown.error});if(!breakdown&&(extras||pay||gl||custom.dedCents)&&cents(b.deductions)<extraCents)return res.status(400).json({message:'Total deductions must include SSS, PhilHealth, Pag-IBIG, loans, cash advance and overpayment.'});const extraCols=[...(extras?EXTRAS:[]),...(pay?PAY:[]),...(hol?HOL:[]),...(er?ER:[]),...(gl?GOV_LOANS:[]),...CUSTOM],extraVals=[...(extras?extras.values:[]),...(pay?pay.values:[]),...(hol?hol.values:[]),...(er?er.values:[]),...(gl?gl.values:[]),...custom.values],extraSet=extraCols.map(k=>','+k+'=VALUES('+k+')').join('');try{const pool=await db();const [employees]=await pool.query('SELECT id FROM users WHERE id=?',[b.employee_id]);if(!employees.length)return res.status(404).json({message:'Employee not found.'});const base=[b.employee_id,b.month,b.period,...fields.map(k=>b[k]),breakdown?breakdown.deductions:b.deductions,b.notes];
 if(req.insertOnly===true){if(!breakdown)return res.status(400).json({message:'Send the attendance breakdown.'});
  const [made]=await pool.query(`INSERT IGNORE INTO employee_payslips (employee_id,month,period,basic,allowance,overtime,deductions,notes,${[...BREAKDOWN,...extraCols].join(',')}) VALUES (${[...base,...breakdown.values,...extraVals].map(()=>'?').join(',')})`,[...base,...breakdown.values,...extraVals]);
  return res.json({success:true,created:made.affectedRows===1});}
 if(breakdown)await pool.query(`INSERT INTO employee_payslips (employee_id,month,period,basic,allowance,overtime,deductions,notes,${[...BREAKDOWN,...extraCols].join(',')}) VALUES (${[...base,...breakdown.values,...extraVals].map(()=>'?').join(',')}) ON DUPLICATE KEY UPDATE basic=VALUES(basic),allowance=VALUES(allowance),overtime=VALUES(overtime),deductions=VALUES(deductions),notes=VALUES(notes),${BREAKDOWN.map(k=>`${k}=VALUES(${k})`).join(',')}${extraSet}`,[...base,...breakdown.values,...extraVals]);
 else await pool.query(`INSERT INTO employee_payslips (employee_id,month,period,basic,allowance,overtime,deductions,notes${extraCols.map(k=>','+k).join('')}) VALUES (${[...base,...extraVals].map(()=>'?').join(',')}) ON DUPLICATE KEY UPDATE ${BREAKDOWN.map(k=>`${k}=IF(deductions<=>VALUES(deductions),${k},NULL)`).join(',')},basic=VALUES(basic),allowance=VALUES(allowance),overtime=VALUES(overtime),deductions=VALUES(deductions),notes=VALUES(notes)${extraSet}`,[...base,...extraVals]);
 res.json({success:true});}catch(e){res.status(503).json({message:'Payslip could not be saved. Check the database connection.'});}};
 app.put('/api/payslips',putPayslip);
 // HR removes a payslip: {employee_id, month, period, reason?}. A copy of the payslip and of its signatures is kept in
 // removed_payslips first, then both leave the live tables - all or nothing. A signed one can be removed too (owner's
 // choice, 2026-10-09). afterRemove: the automatic payroll looks again at once, so the removed one shows as waiting for HR.
 let afterRemove=null;
 app.delete('/api/payslips',async(req,res)=>{const user=identity(req);if(!user||user.role!=='admin')return res.status(403).json({message:'Sign in as an admin to remove payslips.'});
  const b=req.body||{};if(!Number.isInteger(b.employee_id)||typeof b.month!=='string'||!MONTH.test(b.month)||![1,2].includes(b.period))return res.status(400).json({message:'Choose the payslip to remove.'});
  const reason=typeof b.reason==='string'?b.reason.replace(/\s+/g,' ').trim().slice(0,300):'',at=[b.employee_id,b.month,b.period];let conn=null;
  try{const pool=await db();conn=await pool.getConnection();await conn.beginTransaction();
   const [[slip]]=await conn.query('SELECT * FROM employee_payslips WHERE employee_id=? AND month=? AND period=? FOR UPDATE',at);
   if(!slip){await conn.rollback();return res.status(404).json({message:'This payslip is no longer there. Refresh the page.'});}
   const [sigs]=await conn.query('SELECT * FROM payslip_signatures WHERE employee_id=? AND month=? AND period=? ORDER BY id',at);
   await conn.query('INSERT INTO removed_payslips (employee_id,month,period,payslip,signatures,reason,removed_by,removed_by_name) VALUES (?,?,?,?,?,?,?,?)',[...at,JSON.stringify(slip),sigs.length?JSON.stringify(sigs):null,reason||null,Number.isInteger(Number(user.id))?Number(user.id):null,String(user.name||'admin').slice(0,120)]);
   await conn.query('DELETE FROM payslip_signatures WHERE employee_id=? AND month=? AND period=?',at);
   await conn.query('DELETE FROM employee_payslips WHERE employee_id=? AND month=? AND period=?',at);
   await conn.commit();
   if(afterRemove)await Promise.resolve().then(afterRemove).catch(e=>console.error('After a payslip was removed:',e.message));
   broadcastUpdate();res.json({success:true,signatures:sigs.length});}
  catch(e){if(conn)await conn.rollback().catch(()=>{});console.error('Payslip remove:',e.message);res.status(503).json({message:'The payslip could not be removed. Nothing was changed. Try again in a moment.'});}
  finally{if(conn)conn.release();}});
 // The employee signs one of their own payslips: {month, period, image} with image a PNG data URL of the drawn signature.
 // Final: a payslip already signed for its current amounts can't be signed again (409); after HR changes the amounts it can.
 app.post('/api/payslips/sign',async(req,res)=>{const user=identity(req);if(!user)return res.status(401).json({message:'Please sign in again.'});
  if(user.role==='admin')return res.status(403).json({message:'Only the employee can sign their own payslip.'});
  const {month,period,image}=req.body||{};if(typeof month!=='string'||!MONTH.test(month)||![1,2].includes(period))return res.status(400).json({message:'Choose a payslip to sign.'});
  const m=typeof image==='string'&&image.length<=400000&&image.match(/^data:image\/png;base64,([A-Za-z0-9+/]+=*)$/),png=m?Buffer.from(m[1],'base64'):null;
  if(!png||png.length<100||png.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')return res.status(400).json({message:'Draw your signature in the box, then sign.'});
  try{const pool=await db();const [[slip]]=await pool.query('SELECT * FROM employee_payslips WHERE employee_id=? AND month=? AND period=?',[user.id,month,period]);
   if(!slip)return res.status(404).json({message:'This payslip was not found. Refresh the page and try again.'});
   // a payslip made before its cutoff is over still changes as days are counted (payslip-follow.js): signed once it is final
   {let open=false;try{open=JSON.parse(slip.attendance_detail||'null').open===true;}catch{}if(open)return res.status(409).json({message:'This payslip is not final yet. You can sign it once its cutoff is over.'});}
   const [r]=await pool.query('INSERT INTO payslip_signatures (employee_id,month,period,image,fingerprint) VALUES (?,?,?,?,?)',[user.id,month,period,image,fingerprint(slip)]);
   const [[row]]=await pool.query('SELECT id, signed_at FROM payslip_signatures WHERE id=?',[r.insertId]);res.status(201).json({success:true,signature:row});}
  catch(e){if(e&&e.code==='ER_DUP_ENTRY')return res.status(409).json({message:'This payslip is already signed.'});console.error('Payslip sign:',e.message);res.status(503).json({message:'Your signature could not be saved. Try again in a moment.'});}});
 // One signature image (PNG): for an admin, or the employee who signed it
 app.get('/api/payslips/signature/:id',async(req,res)=>{const user=identity(req);if(!user)return res.sendStatus(401);if(!/^[1-9]\d{0,9}$/.test(req.params.id))return res.sendStatus(400);
  try{const pool=await db();const [[row]]=await pool.query('SELECT employee_id, image FROM payslip_signatures WHERE id=?',[req.params.id]);if(!row)return res.sendStatus(404);
   if(user.role!=='admin'&&String(user.id)!==String(row.employee_id))return res.sendStatus(403);
   const m=String(row.image).match(/^data:image\/png;base64,(.+)$/s);if(!m)return res.sendStatus(404);
   res.set({'Content-Type':'image/png','Cache-Control':'private, max-age=31536000, immutable'}).send(Buffer.from(m[1],'base64'));}
  catch(e){res.sendStatus(503);}});
 // for the automatic payroll: save(body) -> {status, body} (never replaces a payslip), ready() = the tables exist
 return {ready:db,onRemove:fn=>{afterRemove=fn;},save:body=>new Promise(resolve=>{const res={code:200,status(code){this.code=code;return this;},json(out){resolve({status:this.code,body:out});return this;}};
  putPayslip({body,internal:true,insertOnly:true},res).catch(error=>resolve({status:500,body:{message:error.message}}));})};
};
// (the same rule for the signed payslips' PDFs - signed-payslips.js: a PDF is made of a signature that still counts)
module.exports.fingerprint=fingerprint;
