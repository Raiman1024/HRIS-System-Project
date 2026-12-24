const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const WorkSchedule = require('./public/work-schedule.js'); // who is late (the grace period by date)
const starterAccounts = require('./starter-accounts'); // accounts still on their starter password

// Sign-ins are signed cookies rather than in-memory entries, so restarting the
// server no longer signs everyone out (pages then showed empty attendance).
// How long a sign-in lasts (owner asked 2026-10-15; it was 24 hours, kept by the browser even through a restart): it ends
// after 60 minutes without use and after 12 hours at most, and the browser drops it when it is closed. "Use" is any
// request an open page makes - a page in use keeps asking for its data; a locked phone or a closed tab stops. The live
// connection itself does not count. The last use is kept here and, every 5 minutes, in the cookie too.
const IDLE_MS = 60 * 60000, SESSION_TTL_MS = 12 * 3600000, REFRESH_MS = 5 * 60000;
const SECRET_FILE = path.join(__dirname, 'data', '.session-secret');
function loadSecret() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  try {
    const saved = fs.readFileSync(SECRET_FILE, 'utf8').trim();
    if (saved.length >= 32) return saved;
  } catch {}
  const created = crypto.randomBytes(48).toString('hex');
  try {
    fs.mkdirSync(path.dirname(SECRET_FILE), { recursive: true });
    fs.writeFileSync(SECRET_FILE, created, { mode: 0o600 });
  } catch (error) {
    console.warn('Could not save the session key; sign-ins will reset on restart.', error.message);
  }
  return created;
}
const SECRET = loadSecret();
const sign = data => crypto.createHmac('sha256', SECRET).update(data).digest('base64url');

const COOKIE = 'hr_notifications', COOKIE_OPTIONS = { httpOnly: true, sameSite: 'strict' };
// Who is signed in, readable by the pages (only the account's number - the sign-in itself stays in the cookie above,
// which pages cannot read). A browser keeps the page's own note of who is signed in apart for each address (the usual
// one and the secure one, :3000 and :3443), but these cookies are the same on both: auth-guard.js compares the two and
// asks the server when they differ (2026-11-19: moved to the secure page for the Attendance camera, a computer showed
// the developer account that had signed in there earlier, while the server knew the employee). It comes and goes with
// the sign-in, and the browser forgets it when it closes, as it does the sign-in.
const WHO = 'hr_who', WHO_OPTIONS = { sameSite: 'strict' };
const markWho = (res, id) => { if (Number(id) > 0) res.cookie(WHO, String(id), WHO_OPTIONS); else res.clearCookie(WHO, WHO_OPTIONS); };
// Each sign-in carries its own code (sid). Signing out ends that sign-in for good (owner asked 2026-10-14: "Sign out" only
// opened the sign-in page, and an admin's sign-in kept working on the device it was left on): its code is kept in
// data/ended-sessions.json until the sign-in would have expired anyway, so even a copy of the cookie stops working.
const ENDED_FILE = path.join(__dirname, 'data', 'ended-sessions.json');
const endedSessions = new Map(); // sid -> when that sign-in would have expired (ms)
try { Object.entries(JSON.parse(fs.readFileSync(ENDED_FILE, 'utf8'))).forEach(([sid, until]) => { if (Number(until) > Date.now()) endedSessions.set(sid, Number(until)); }); } catch {}
function saveEndedSessions() {
  const now = Date.now();
  endedSessions.forEach((until, sid) => { if (until <= now) endedSessions.delete(sid); });
  try {
    fs.mkdirSync(path.dirname(ENDED_FILE), { recursive: true });
    fs.writeFileSync(ENDED_FILE, JSON.stringify(Object.fromEntries(endedSessions)));
  } catch (error) {
    console.warn('Could not save the ended sign-ins:', error.message);
  }
}
const writeSession = (res, data) => { const payload = Buffer.from(JSON.stringify(data)).toString('base64url'); res.cookie(COOKIE, payload + '.' + sign(payload), COOKIE_OPTIONS); markWho(res, data.id); };
// (extra: { setPassword: true } for a sign-in made with a new account's one-time password - server.js lets it only
// choose the account's own password. A developer account's sign-in carries developer: true - developer.js hides every
// value from it; the account's row must be read with is_developer for that.)
function issueSession(res, user, extra = {}) {
  const now = Date.now();
  writeSession(res, { id: user.id, role: user.role, name: user.full_name || user.username, sid: crypto.randomBytes(16).toString('base64url'), issued: now, seen: now, expires: now + SESSION_TTL_MS, ...(extra.setPassword ? { setPassword: true } : {}), ...(Number(user.is_developer) ? { developer: true } : {}), ...(Number(user.is_hidden) ? { hidden: true } : {}) });
}
const lastUse = new Map(); // sid -> the latest use this server saw (newer than the cookie's, which is refreshed every 5 minutes)
// The sign-in in a request's cookie when the cookie is really one this server made (expired or not), else null
function readSession(req) {
  const token = (req.headers.cookie || '').split(';').map(s => s.trim()).find(s => s.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1);
  if (!token || !token.includes('.')) return null;
  const [payload, signature] = token.split('.');
  const expected = sign(payload);
  if (!signature || signature.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;
  try { return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) || null; } catch { return null; }
}
function identity(req) {
  const user = readSession(req);
  // (id 0 was the built-in demo accounts', removed 2026-10-14. A sign-in without its own code is from before that day's
  // change and no longer counts either: everyone signs in again once.)
  if (!user || !(user.expires > Date.now()) || !(Number(user.id) > 0) || !user.sid || endedSessions.has(user.sid)) return null;
  // (a sign-in from before 2026-10-15 carries only its end, 24 hours after it began)
  const now = Date.now(), issued = Number(user.issued) || Number(user.expires) - 86400000;
  const seen = Math.max(Number(user.seen) || issued, lastUse.get(user.sid) || 0);
  if (now - issued >= SESSION_TTL_MS || now - seen >= IDLE_MS) return null;
  const removedAt = removedAccounts.get(String(user.id));
  return removedAt && issued <= removedAt ? null : user;
}
// Counts a request as use of its sign-in (see IDLE_MS); every 5 minutes the cookie is renewed with the time of use, so a
// restarted server still knows it
function keepSignInAlive(req, res, next) {
  if (req.path.startsWith('/api/') && req.path !== '/api/notifications/events' && req.path !== '/api/logout') {
    const user = identity(req);
    if (user) {
      const now = Date.now();
      lastUse.set(user.sid, now);
      if (now - (Number(user.seen) || 0) >= REFRESH_MS) writeSession(res, { ...user, seen: now });
      if (lastUse.size > 5000) lastUse.forEach((at, sid) => { if (now - at >= SESSION_TTL_MS) lastUse.delete(sid); });
    }
  }
  next();
}
// Sign out: the sign-in in this request stops counting, here and in any copy of its cookie, and the browser drops it
function endSession(req, res) {
  const user = readSession(req);
  if (user && user.sid && user.expires > Date.now()) { endedSessions.set(user.sid, user.expires); saveEndedSessions(); }
  if (user && user.sid) lastUse.delete(user.sid);
  res.clearCookie(COOKIE, COOKIE_OPTIONS);
  markWho(res, null);
}
// An account HR removed: a sign-in made before the removal stops counting at once (the cookie itself lasts 12 hours).
// Only sign-ins older than the removal are refused, so the same account put back later signs in as usual.
const removedAccounts = new Map();
const blockSessions = (id, at) => { removedAccounts.set(String(id), Number(at) || Date.now()); };
const unblockSessions = (id) => { removedAccounts.delete(String(id)); };
// (each made once: making a date formatter costs about 20 times more than using one, and the admin's bell formats
// every Time In of the last two weeks - with 100 employees it took up to a second, load test 2026-10-20)
const MANILA_DAY = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Manila',year:'numeric',month:'2-digit',day:'2-digit'});
const MANILA_CLOCK = new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Manila',hour:'2-digit',minute:'2-digit'});
const MANILA_24H = new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Manila',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const day = value => MANILA_DAY.format(new Date(value));
const MANILA_SHORT = new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Manila',month:'short',day:'numeric'});
const shortDay = value => MANILA_SHORT.format(new Date(value)); // "Oct 21" (the overtime filings: one each, 2026-10-21)
// (also made once, for the bell's lines: a payslip's month, a half day's time, an adjusted time, a take-home pay. Made anew
// for each line, they were a third of an employee's bell with 1000 employees asking at once - 2026-10-22)
const MONTH_YEAR = new Intl.DateTimeFormat('en-US',{timeZone:'UTC',month:'long',year:'numeric'});
const LOCAL_TIME = new Intl.DateTimeFormat('en-US',{hour:'numeric',minute:'2-digit'});
const MANILA_TIME = new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Manila',hour:'numeric',minute:'2-digit'});
const PESO = new Intl.NumberFormat('en-PH',{style:'currency',currency:'PHP'});
// (set once the pages' live channel exists: tells every open page to load its data again)
let pushUpdate = () => {};
const broadcastUpdate = () => pushUpdate();
function registerNotifications(app, getPool, replies) {
  // The open pages' live connections, each with who it belongs to. A save tells only the pages it concerns (owner asked
  // 2026-10-15: in the morning Time In rush every save made every open page reload, and each person's own Time In waited
  // behind those reloads on "Saving…"): an employee's save goes to the admins' pages and that employee's own pages; an
  // admin's save and the server's own changes (broadcastUpdate) go to every page. Signing in or out tells no
  // one. Each page gets at most one "update" every UPDATE_GAP_MS; saves in between are passed on together.
  const clients = new Map(); // response -> { user, last, timer }
  const UPDATE_GAP_MS = 2000;
  // (notices/marks too: marking notices read changes nothing anyone else sees - see below)
  const QUIET = /^\/api\/(login|logout|notifications\/marks)$/;
  const deliver = (client, state) => { state.timer = null; state.last = Date.now(); client.write('event: update\ndata: {}\n\n'); };
  const notify = (client) => {
    const state = clients.get(client);
    if (!state || state.timer) return; // (one is already on its way)
    const wait = state.last + UPDATE_GAP_MS - Date.now();
    if (wait <= 0) deliver(client, state); else state.timer = setTimeout(() => deliver(client, state), wait);
  };
  // `employee`: the employee whose save it was, or null for everyone
  const notifyFor = (employee) => clients.forEach((state, client) => {
    if (!employee || (state.user && (state.user.role === 'admin' || String(state.user.id) === String(employee.id)))) notify(client);
  });
  pushUpdate = () => notifyFor(null);
  app.use(keepSignInAlive);
  app.use((req, res, next) => {
    if (req.path.startsWith('/api/') && ['POST','PUT','PATCH','DELETE'].includes(req.method) && !QUIET.test(req.path)) {
      res.once('finish', () => {
        if (res.statusCode >= 400) return;
        const who = identity(req);
        notifyFor(who && who.role !== 'admin' ? who : null);
      });
    }
    next();
  });
  app.get('/api/notifications/events', (req, res) => {
    if (!identity(req)) return res.sendStatus(401);
    res.set({'Content-Type':'text/event-stream', 'Cache-Control':'no-cache, no-transform', 'Connection':'keep-alive', 'X-Accel-Buffering':'no'});
    res.flushHeaders();
    clients.set(res, { user: identity(req), last: 0, timer: null });
    res.write('retry: 3000\nevent: update\ndata: {}\n\n');
    const heartbeat = setInterval(() => {
      if (!identity(req)) { res.write('event: expired\ndata: {}\n\n'); res.end(); return; }
      res.write(': heartbeat\n\n');
    }, 25000);
    res.on('close', () => { clearInterval(heartbeat); const state = clients.get(res); if (state) clearTimeout(state.timer); clients.delete(res); });
  });
  app.get('/api/notifications', async(req,res) => {
    const user=identity(req); if(!user)return res.status(401).json({message:'Please sign in again to load your notifications.'});
    const pool=getPool(); if(!pool)return res.status(503).json({message:'Notifications are temporarily unavailable.'});
    try {
      const admin=user.role==='admin', items=[];
      const add=(key,title,content,meta,href,date,extra)=>items.push({key,title,content,meta,href,timestamp:new Date(date || 0).getTime() || 0, ...(extra||{})});
      // `parts` (owner, 2026-11-20: "fix it only 1 time the notification if it is already done by the employee or the
      // admin"): a notice whose words change by themselves - a payslip saved again, a Saturday whose absent days an admin
      // corrected, a payroll's counts - names what it lasts as (one Saturday, one payslip, one payroll, each person
      // waiting). The pages (app.js) count it read when all its parts were read, so it alerts once; a new part (a new
      // Saturday to decide, a new reason, someone new waiting) alerts again.
      const [leaves]=await pool.query(`SELECT l.*, u.full_name FROM leave_requests l LEFT JOIN users u ON u.id=l.employee_id ${admin?'':'WHERE l.employee_id = ?'} ORDER BY l.created_at DESC LIMIT 100`,admin?[]:[user.id]);
      // The bell leaves out what the person signed in did themselves (owner, 2026-10-19: "I'm already aware"). An
      // employee's own filing shows once the admin decides it; the admin's notice keeps the filing's key, so the
      // decision the admin made does not bring it back as new.
      // (an employee's leave notice also carries its parts - type, dates, time, status, the admin's reply - for the notice window)
      // (a leave the admin cancelled: its reply is the reason for cancelling, and the employee's notice is dated when it was cancelled)
      const replyOf=l=>(String(l.status).toLowerCase()==='cancelled'?l.cancel_note:l.admin_message)||'';
      leaves.filter(l=>admin||String(l.status).toLowerCase()!=='pending').forEach(l=>add(admin?`leave-${l.id}-Pending`:`leave-${l.id}-${l.status}`,admin?'Leave filing':`Leave ${l.status || 'submitted'}`,`${admin?(l.full_name || 'Employee')+': ':''}${l.leave_type} · ${String(l.leave_type).toLowerCase()==='half day'?day(l.start_date)+(l.leave_time?' at '+LOCAL_TIME.format(new Date('1970-01-01T'+String(l.leave_time).slice(0,5)+':00')):''):day(l.start_date)+' to '+day(l.end_date)} · ${l.status}${replyOf(l) ? ' · Admin reply: ' + replyOf(l) : ''}`, 'Leave',admin?`/admin-leaves.html?request=${l.id}`:'/leave-requests.html?tab=history',(!admin&&l.cancelled_at)||l.created_at,admin?{employee:l.employee_id}:{leave:{type:l.leave_type,start:day(l.start_date),end:day(l.end_date||l.start_date),time:l.leave_time?String(l.leave_time).slice(0,5):'',status:l.status||'',reply:replyOf(l)}}));
      if(admin){
        const [incidents]=await pool.query('SELECT i.*, u.full_name FROM incident_reports i LEFT JOIN users u ON u.id=i.employee_id ORDER BY i.created_at DESC LIMIT 100');
        incidents.forEach(i=>add('incident-'+i.id,'Incident report',`${i.full_name || 'Employee'}: ${i.title} — ${i.description || ''}`,'Incidents',`/admin-incidents.html?incident=${i.id}`,i.created_at,{employee:i.employee_id}));
        // who acknowledged announcements (acknowledgements.js): one line per announcement, new again when more do (the
        // comments and @mentions had notices here until 2026-10-21, when the Acknowledge button replaced the comments)
        try{(await require('./acknowledgements').adminNotices(pool)).forEach(n=>add(n.key,n.title,n.content,n.meta,n.href,n.date,n.employee?{employee:n.employee}:null));}catch(error){console.error('Acknowledgement notices:',error.message);}
        // An account still on its starter password (admin / admin123, employee / employee123): anyone could sign in with it
        // (owner, 2026-10-20: the warning was only in the server window). Checked at start and when a password changes.
        starterAccounts.list().forEach(name=>add(`starter-password-${name}`,'Starter password still in use',`The account "${name}" can still sign in with its starter password. Change it in Employees > Edit information.`,'Security','/admin-employees.html',new Date()));
        replies.forEach(m=>add('reply-'+m.id,'Employee message',`${m.employeeName || 'Employee'}: ${m.replyMessage}`,'Messages','/admin-announcements.html',m.createdAt,{employee:m.employeeId}));
        // the automatic payroll: payslips it created by itself, and who is held back and why (auto-payroll.js)
        try{(await require('./auto-payroll').notices(pool)).forEach(n=>add(n.key,n.title,n.content,n.meta,n.href,n.date,n.parts?{parts:n.parts}:null));}catch(error){console.error('Automatic payroll notices:',error.message);}
        // (a payslip changed since it was made, payslip-stale.js, is not here: only the admin's own changes mark one, and
        // the admin sees it when saving and on the Payroll page)
        // an employee signed a payslip (it opens their payroll window in Payroll, on the Payroll history tab with the signatures)
        try{
          const [signed]=await pool.query('SELECT s.id, s.employee_id, s.month, s.period, s.signed_at, u.full_name FROM payslip_signatures s LEFT JOIN users u ON u.id=s.employee_id ORDER BY s.signed_at DESC LIMIT 50');
          signed.forEach(s=>{const [y,m]=String(s.month).split('-').map(Number);const month=MONTH_YEAR.format(new Date(Date.UTC(y,m-1,1)));
            add('payslip-signed-'+s.id,'Payslip signed',`${s.full_name||'Employee'} · ${month} · ${Number(s.period)===2?'Second':'First'} pay period`,'Payroll',`/admin-payroll.html?history=${s.employee_id}`,s.signed_at,{employee:s.employee_id});});
        }catch(error){if(error.code!=='ER_NO_SUCH_TABLE')throw error;}
        const [records]=await pool.query("SELECT a.id, a.employee_id, a.attendance_type, a.timestamp, a.notes, u.full_name FROM attendance a JOIN users u ON u.id=a.employee_id WHERE u.role='employee' AND a.timestamp >= UTC_TIMESTAMP() - INTERVAL 2 DAY ORDER BY a.timestamp DESC");
        const today=day(new Date()), lateSeen=new Set(), absentSeen=new Set();
        const todays=records.filter(r=>day(r.timestamp)===today);
        // A day the admin already set or corrected is done (owner, 2026-11-20: "keeps alerting like the attendance on this
        // date even it already have a attendance on it edited by admin"): no "Late today" for someone whose day an admin
        // gave a status (any record but a Time In / Out is one) or whose Time In an admin adjusted, and no "Absent today"
        // for an admin's own marking - the bell leaves out what the person signed in did.
        const setByAdmin=new Set(todays.filter(r=>!['time in','time out'].includes(String(r.attendance_type).toLowerCase())).map(r=>String(r.employee_id)));
        let adjustedIn=new Set();
        try{const [moved]=await pool.query("SELECT employee_id, timestamp FROM attendance WHERE adjusted_by IS NOT NULL AND attendance_type = 'Time In' AND timestamp >= UTC_TIMESTAMP() - INTERVAL 2 DAY");adjustedIn=new Set(moved.filter(r=>day(r.timestamp)===today).map(r=>String(r.employee_id)));}
        catch(error){if(error.code!=='ER_BAD_FIELD_ERROR')throw error;}
        // each employee's first time in today, found once (not again for every record: 100 Time Ins made it 10,000 checks)
        const firstIn=new Map();
        todays.forEach(a=>{if(String(a.attendance_type).toLowerCase()!=='time in')return;const seen=firstIn.get(String(a.employee_id));if(!seen||new Date(a.timestamp)<new Date(seen.timestamp))firstIn.set(String(a.employee_id),a);});
        todays.forEach(r=>{
          const type=String(r.attendance_type).toLowerCase(),name=r.full_name || 'Employee';
          const time=MANILA_CLOCK.format(new Date(r.timestamp));
          if(type==='time in'||type==='time out')add('attendance-'+r.id,type==='time in'?'Employee timed in':'Employee timed out',`${name} · ${time}`,'Attendance',`/admin-employees.html?focus=${r.employee_id}&tab=attendance`,r.timestamp,{employee:r.employee_id});
          if(type==='time in'){
            // late = a first time in after the grace period on a workday (work-schedule.js: from 08:11 since Sep 28, 2026; 08:06 before)
            const first=firstIn.get(String(r.employee_id));
            const parts=MANILA_24H.format(new Date(first.timestamp));
            const [hh,mm]=parts.split(':').map(Number);
            if(WorkSchedule.isWorkday(today)&&WorkSchedule.isLate(today,hh,mm)&&!lateSeen.has(r.employee_id)&&!setByAdmin.has(String(r.employee_id))&&!adjustedIn.has(String(r.employee_id))){lateSeen.add(r.employee_id);add(`late-${today}-${r.employee_id}`,'Late today',`${name} · First time in ${parts} (after ${WorkSchedule.lastOnTime(today)})`,'Late',`/admin-employees.html?focus=${r.employee_id}&tab=attendance`,first.timestamp,{employee:r.employee_id});}
          }
          if(type.includes('absent')&&!String(r.notes||'').startsWith('Status set by ')&&!absentSeen.has(r.employee_id)){absentSeen.add(r.employee_id);add(`absent-${today}-${r.employee_id}`,'Absent today',`${name} · Recorded absent`,'Absent',`/admin-employees.html?focus=${r.employee_id}&tab=attendance`,r.timestamp,{employee:r.employee_id});}
        });
        // A day with a time out but no time in that HR has not given a status yet (the last two weeks). It stays
        // counted present until HR sets what it was in Employees (owner's rule, 2026-10-08).
        const [recent]=await pool.query("SELECT a.employee_id, a.attendance_type, a.timestamp, u.full_name FROM attendance a JOIN users u ON u.id=a.employee_id WHERE u.role='employee' AND a.timestamp >= UTC_TIMESTAMP() - INTERVAL 15 DAY");
        const days=new Map();
        recent.forEach(r=>{
          const date=day(r.timestamp),key=r.employee_id+'|'+date,type=String(r.attendance_type).toLowerCase();
          const d=days.get(key)||{id:r.employee_id,name:r.full_name||'Employee',date,timeIn:false,decided:false,out:null};
          if(type==='time in')d.timeIn=true;
          else if(type==='time out'){if(!d.out||new Date(r.timestamp)>new Date(d.out))d.out=r.timestamp;}
          else if(['present','late','half day','undertime','absent'].includes(type)){d.decided=true;if(type==='absent'||type==='half day')d.away=true;}
          days.set(key,d);
        });
        days.forEach(d=>{
          if(!d.out||d.timeIn||d.decided)return;
          const time=MANILA_CLOCK.format(new Date(d.out));
          const when=d.date===today?'today':'on '+shortDay(d.date+'T12:00:00+08:00');
          add(`no-time-in-${d.date}-${d.id}`,'No time in',`${d.name} · Timed out ${time} ${when} with no time in. Set the day’s status.`,'Attendance',`/admin-employees.html?focus=${d.id}&tab=attendance`,d.out,{employee:d.id});
        });
        // Overtime (owner's rules, 2026-10-08; overtime.js): since 2026-10-20 only what an employee files is overtime, so a
        // late Time Out alone is not announced any more - only the filings are.
        try{
          const [rows]=await pool.query("SELECT o.*, DATE_FORMAT(o.work_date,'%Y-%m-%d') AS date, u.full_name FROM overtime_records o LEFT JOIN users u ON u.id=o.employee_id WHERE o.work_date >= CURDATE() - INTERVAL 40 DAY");
          const dateOf=r=>r.date;
          // Every overtime an employee filed (the Overtime module). Like a leave filing it stays listed after HR
          // decides, with the decision (owner asked, 2026-10-08). The key does not change with the decision, so a notice
          // HR has already read stays read; a filing the employee changes is new again.
          rows.filter(r=>r.filed_at||r.status==='pending').forEach(r=>{
            const date=dateOf(r),h=Number(r.requested_hours)||0,paid=Number(r.hours)||0,hrs=n=>`${n} ${n===1?'hour':'hours'}`;
            const when=date===today?'today':shortDay(date+'T12:00:00+08:00');
            // (the decision comes before the reason: the bell shows two lines, and a long reason must not push it out of sight)
            const state=r.status==='approved'?'Approved'+(paid!==h?', '+hrs(paid)+' to be paid':''):r.status==='declined'?'Declined':'To approve';
            add(`overtime-filed-${date}-${r.employee_id}-${new Date(r.filed_at||0).getTime()||0}`,'Overtime filed',`${r.full_name||'Employee'} · ${when} · ${hrs(h)} · ${state}${r.reason?' — '+r.reason:''}`,'Attendance','/admin-overtime.html'+(r.status==='approved'?'?tab=approved':r.status==='declined'?'?tab=declined':''),r.filed_at||new Date(),{employee:r.employee_id});
          });
        }catch(error){if(error.code!=='ER_NO_SUCH_TABLE'&&error.code!=='ER_BAD_FIELD_ERROR')throw error;}
      }
      if(!admin){
        // The employee hears back when an admin resolves or dismisses one of their incident reports
        try{
          const [decided]=await pool.query("SELECT id, title, status, admin_note, decided_at FROM incident_reports WHERE employee_id = ? AND status IN ('Resolved','Dismissed') ORDER BY decided_at DESC LIMIT 50",[user.id]);
          decided.forEach(i=>add(`incident-${i.id}-${i.status}`,`Incident ${String(i.status).toLowerCase()}`,`${i.title}${i.admin_note?' · Admin note: '+i.admin_note:''}`,'Incidents','/employee-leaves.html?tab=reports',i.decided_at));
        }catch(error){if(error.code!=='ER_BAD_FIELD_ERROR')throw error;}
        // ...when HR approves or declines their overtime (the hours are in the key, so a changed decision is new again)
        try{
          const [ot]=await pool.query("SELECT DATE_FORMAT(work_date,'%Y-%m-%d') AS date, status, hours, decided_at FROM overtime_records WHERE employee_id = ? ORDER BY decided_at DESC LIMIT 30",[user.id]);
          ot.filter(o=>o.status==='approved'||o.status==='declined').forEach(o=>{
            const when=shortDay(o.date+'T12:00:00+08:00'),h=Number(o.hours);
            add(`overtime-${o.date}-${o.status}-${h}`,o.status==='approved'?'Overtime approved':'Overtime not approved',o.status==='approved'?`${when} · ${h} ${h===1?'hour':'hours'} will be paid on your payslip`:`${when} · your admin did not approve overtime for this day`,'Attendance','/employee-overtime.html',o.decided_at);
          });
        }catch(error){if(error.code!=='ER_NO_SUCH_TABLE')throw error;}
        // ...when HR adjusts their Time In or Time Out (attendance-adjust.js): the recorded time, HR's time and the reason, and
        // who did it, by name (owner, 2026-11-11: not "by HR"; an adjustment saved without a name says "your admin").
        // One notice per day and time (a day can hold several punches; they are adjusted together); the adjustment's
        // own time is in the key, so a second adjustment is new again.
        try{
          const [adjusted]=await pool.query("SELECT attendance_type, timestamp, original_timestamp, adjusted_at, adjust_reason, adjusted_by_name FROM attendance WHERE employee_id = ? AND adjusted_by IS NOT NULL AND adjusted_at >= NOW() - INTERVAL 40 DAY AND attendance_type IN ('Time In','Time Out') ORDER BY adjusted_at DESC, id LIMIT 80",[user.id]);
          const clock=v=>MANILA_TIME.format(new Date(v)),groups=new Map();
          adjusted.forEach(a=>{const k=day(a.timestamp)+'|'+a.attendance_type;if(!groups.has(k))groups.set(k,[]);groups.get(k).push(a);});
          groups.forEach((rows,k)=>{
            const [date,type]=k.split('|'),isIn=type==='Time In',first=rows[0];
            // what the employee recorded: the first Time In, or the last Time Out, of the punches that were moved
            const recorded=rows.map(r=>r.original_timestamp).filter(Boolean).map(v=>new Date(v).getTime());
            const was=recorded.length?clock(isIn?Math.min(...recorded):Math.max(...recorded)):'';
            const when=shortDay(date+'T12:00:00+08:00');
            add(`time-adjusted-${date}-${isIn?'in':'out'}-${new Date(first.adjusted_at).getTime()||0}`,(isIn?'Time in':'Time out')+' adjusted by '+(String(first.adjusted_by_name||'').trim()||'your admin'),`${when} · ${was?was+' → '+clock(first.timestamp):'set to '+clock(first.timestamp)+' (none was recorded)'}${first.adjust_reason?' — '+first.adjust_reason:''}`,'Attendance','/attendance-calendar.html',first.adjusted_at);
          });
        }catch(error){if(error.code!=='ER_BAD_FIELD_ERROR')throw error;}
        // ...and when HR saves one of their payslips (updated_at is in the key, so an edited payslip is new again). Its lasting
        // part (2026-11-20, "only 1 time the notification"): a payslip still counting days is saved again as days are
        // counted and attendance is corrected - one alert while it counts, one once it is final, and one more only if its
        // amounts are changed after that (the signature then has to be given again). See `parts` below.
        try{
          const [slips]=await pool.query('SELECT * FROM employee_payslips WHERE employee_id = ? ORDER BY updated_at DESC LIMIT 24',[user.id]);
          const peso=PESO,{fingerprint}=require('./payslips');
          slips.forEach(p=>{
            const [y,m]=String(p.month).split('-').map(Number);
            const month=MONTH_YEAR.format(new Date(Date.UTC(y,m-1,1)));
            const net=Number(p.basic)+Number(p.allowance)+Number(p.overtime)+Number(p.night_diff||0)+Number(p.excess_pay||0)+Number(p.medical_allowance||0)+Number(p.transport_allowance||0)+Number(p.holiday_regular_pay||0)+Number(p.holiday_special_pay||0)+Number(p.custom_pay||0)-Number(p.deductions);
            let detail=p.attendance_detail;try{if(typeof detail==='string')detail=JSON.parse(detail);}catch{detail=null;}
            const part=`payslip-${p.month}-${p.period}-`+(detail&&detail.open===true?'open':'final-'+String(fingerprint(p)).slice(0,12));
            add(`payslip-${p.month}-${p.period}-${new Date(p.updated_at).getTime()||0}`,'Payslip ready',`${month} · ${Number(p.period)===2?'Second':'First'} pay period · Take-home ${peso.format(net)}`,'Payroll','/employee-payroll.html',p.updated_at,{parts:[part]});
            // the 13th month pay on this payslip (thirteenth-month.js - sent by the admin, or put on the December 15th
            // payslip by itself; 2026-12-02): its own notice, once a year
            const thirteenth=require('./thirteenth-month').thirteenthIn(p);
            if(thirteenth>0)add(`thirteenth-${p.month}-${p.period}`,'13th month pay',`${peso.format(thirteenth)} · on your ${month} ${Number(p.period)===2?'second':'first'} pay period payslip`,'Payroll','/employee-payroll.html',p.updated_at,{parts:[`thirteenth-${String(p.month).slice(0,4)}`]});
          });
        }catch(error){if(error.code!=='ER_NO_SUCH_TABLE'&&error.code!=='ER_BAD_FIELD_ERROR')throw error;}
      }
      // a payday the admin moved (payroll-dates.js "Change payday"; owner 2026-11-10, "add a option like a early release of payroll and late release of payroll"): "Payday moved" to every employee
      if(!admin){try{(await require('./payroll-dates').paydayNotices(pool)).forEach(n=>add(n.key,n.title,n.content,'Payroll','/employee-payroll.html',n.date));}catch(error){console.error('Payday notices:',error.message);}}
      // (announcements go to the employees: the admin posted them)
      if(!admin){
        const [announcements]=await pool.query('SELECT * FROM announcements ORDER BY created_at DESC LIMIT 50');
        // acknowledgements (acknowledgements.js, 2026-10-21): one still to acknowledge carries "Acknowledgement required"
        // (acknowledge: true) until it is; one changed since the employee acknowledged it, and the admin's reminder, add
        // notices of their own
        let ack={pending:new Set(),notices:[]};
        try{ack=await require('./acknowledgements').noticesFor(pool,user.id,announcements);}catch(error){console.error('Acknowledgement notices:',error.message);}
        announcements.forEach(a=>add('announcement-'+a.id,a.title,a.content,'Announcements',`/announcements.html?message=announcement-${a.id}`,a.created_at,{id:a.id,pollOptionA:a.poll_option_a || '',pollOptionB:a.poll_option_b || '',acknowledge:ack.pending.has(Number(a.id))}));
        ack.notices.forEach(n=>add(n.key,n.title,n.content,n.meta,n.href,n.date,n.extra));
      }
      // Admin: who each notice is about - their name and profile picture, shown on the notice in the bell (owner asked
      // 2026-10-21). Only a picture under /employee-files/profile/ is passed on; an employee who has left has none.
      if(admin){
        const ids=[...new Set(items.map(i=>Number(i.employee)).filter(Boolean))],people=new Map();
        if(ids.length){const [rows]=await pool.query('SELECT id, full_name, profile_image FROM users WHERE id IN (?)',[ids]);
          rows.forEach(u=>people.set(Number(u.id),{name:u.full_name||'',photo:String(u.profile_image||'').startsWith('/employee-files/profile/')?u.profile_image:''}));}
        items.forEach(i=>{const p=people.get(Number(i.employee));if(p)i.person=p;});
      }
      items.forEach(i=>delete i.employee);
      const shown=items.sort((a,b)=>b.timestamp-a.timestamp).slice(0,200);
      // what this account has read and cleared on any device (see /api/notifications/marks) - only for the notices on hand
      // and their parts. Without it (the table not readable yet) the pages keep to their own list, as before.
      let marks;
      try{
        const wanted=[...new Set(shown.flatMap(i=>[i.key,...(Array.isArray(i.parts)?i.parts:[])]).filter(k=>typeof k==='string'&&k&&k.length<=MARK_MAX))];
        marks={read:[],cleared:[]};
        if(wanted.length){await ensureMarks(pool);const [rows]=await pool.query('SELECT notice_key, cleared FROM notification_reads WHERE user_id = ? AND notice_key IN (?)',[user.id,wanted]);
          marks={read:rows.map(r=>r.notice_key),cleared:rows.filter(r=>Number(r.cleared)===1).map(r=>r.notice_key)};}
      }catch(error){marks=undefined;console.error('Notice marks:',error.message);}
      res.json({role:user.role,items:shown,...(marks?{marks}:{})});
    }catch(error){console.error('Notification feed:',error.message);res.status(500).json({message:'Unable to load notifications. Please try again.'});}
  });
  // Read and cleared notices, for the account on every device (owner, 2026-11-20 - Part 2 of "only 1 time the
  // notification": a notice read on the phone showed as new again on the computer, as each browser kept its own list).
  // The pages send what is read ('read'), cleared by "Clear all" ('cleared') and brought back by Undo ('uncleared'),
  // and get the account's marks with the feed. One row per account and notice key (the notices' parts included); each
  // browser still keeps its own list as well. A developer account can only view (developer.js): its marks stay in its
  // browser. Nobody else's page is told (QUIET above): another device picks them up the next time its bell loads.
  app.post('/api/notifications/marks', async (req, res) => {
    const user=identity(req); if(!user)return res.status(401).json({message:'Please sign in again.'});
    const pool=getPool(); if(!pool)return res.status(503).json({message:'Notifications are temporarily unavailable.'});
    const kind=req.body&&req.body.kind, keys=Array.isArray(req.body&&req.body.keys)?[...new Set(req.body.keys.filter(k=>typeof k==='string'&&k&&k.length<=MARK_MAX))].slice(0,500):[];
    if(!['read','cleared','uncleared'].includes(kind)||!keys.length)return res.status(400).json({message:'Choose the notices to mark.'});
    try{
      await ensureMarks(pool);
      if(kind==='uncleared')await pool.query('UPDATE notification_reads SET cleared = 0 WHERE user_id = ? AND notice_key IN (?)',[user.id,keys]);
      else await pool.query(`INSERT INTO notification_reads (user_id, notice_key, cleared) VALUES ? ON DUPLICATE KEY UPDATE ${kind==='cleared'?'cleared = 1':'notice_key = notice_key'}`,[keys.map(k=>[user.id,k,kind==='cleared'?1:0])]);
      res.json({ok:true,count:keys.length});
    }catch(error){failedMark(res,error);}
  });
}
// the marks' table (made on first use; one row per account and notice key - a key is at most MARK_MAX characters)
const MARK_MAX=190;
const MARKS_TABLE=`CREATE TABLE IF NOT EXISTS notification_reads (
  user_id INT NOT NULL,
  notice_key VARCHAR(${MARK_MAX}) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  cleared TINYINT(1) NOT NULL DEFAULT 0,
  read_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, notice_key)
)`;
let marksReady=null;
const ensureMarks=pool=>{if(!marksReady)marksReady=pool.query(MARKS_TABLE).catch(error=>{marksReady=null;throw error;});return marksReady;};
const failedMark=(res,error)=>{console.error('Notice marks:',error.message);res.status(503).json({message:'The notices could not be marked. Try again in a moment.'});};
module.exports={issueSession,identity,endSession,markWho,registerNotifications,blockSessions,unblockSessions,broadcastUpdate};
