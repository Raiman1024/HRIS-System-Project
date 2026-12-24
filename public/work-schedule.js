(function(root){
  // Work rules by date — the one place the workweek, shift and grace period live (the server's payroll detection,
  // the payroll calendar, the attendance pages and the late notifications all read them from here).
  // Each rule holds from its date (YYYY-MM-DD, Manila) until the next one (user's rules):
  //  - until Sun 2026-09-27: Monday to Saturday; on time until 08:05 (late from 08:06); a paid day of 8 hours, so a
  //    late minute costs the daily rate / 480
  //  - from Mon 2026-09-28 (the 15th payroll of October 2026; user's rule, 2026-10-03): Monday to Friday, 8:00 AM to
  //    6:00 PM with a 1-hour lunch, so 9 paid hours (daily rate / 540 per late minute); on time until 08:10 (late from
  //    08:11). Late minutes always count from the shift start (08:11 = 11 minutes).
  //  - also from Mon 2026-09-28 (user's rule, 2026-10-09): Saturday is a paid day with no work, so a cutoff pays its
  //    workdays plus its Saturdays (13 days for Sep 28 - Oct 12). Saturday is still not a workday: no time in, no late, no
  //    absence, no overtime on it. (Until 2026-12-09 an absence on that week's Monday or Friday could cost the Saturday -
  //    see "NO MONDAY / FRIDAY RULE" below.)
  //  - from Thu 2026-11-12 (owner, 2026-11-13: "when the 1st time in is 8:16am and then the admin adjust it into
  //    8:12am the late is only 2 minutes only not 12 minutes"; chose "From 8:10, this cutoff on"): late minutes count from
  //    the end of the grace period (lateFromGrace) - 8:11 = 1 minute, 8:12 = 2, 8:16 = 6. When a day is late does not
  //    change (on time until 8:10). Days before keep counting from the shift start (8:11 = 11 minutes).
  //  - NO GRACE, ON EVERY DAY (owner, 2026-12-02: "8am is default extend minutes will tag as late", then "it should applied
  //    to all" - chose "All days, back to the start"): every rule's grace is 0, so on any day a Time In after 8:00 is late
  //    and its minutes count from 8:00 (8:01 = 1 minute, 8:15 = 15). The 5 and 10 minutes written above were the grace
  //    until then. A final payslip never changes (payslip-follow.js); an open one follows its days again.
  //  - GRACE BACK, THE WHOLE LATE COUNTED (owner, 2026-12-02, the same day: "grace is back, 8:10 is not late but when 8:11
  //    there will be 11 mins late it counted the whole late"), on every day as the rule above: on time until 8:10; from
  //    8:11 late, and its minutes count from 8:00 - 8:11 = 11 minutes, 8:15 = 15 (no lateFromGrace on any rule now).
  //  - from Sat 2026-12-12 (the December 30th payroll on; owner, 2026-12-09: "removed the saturday make it monday - saturday
  //    is office work, only 8:00am to 5:00pm and then removed the condition of monday and friday if their absent make it a
  //    normal one"; chose "Sat Dec 12", "8 hours, 1-hour lunch" and "Still move to Friday"): Monday to Saturday, 8:00 AM to
  //    5:00 PM with a 1-hour lunch, so 8 paid hours (daily rate / 480 per late minute); on time until 8:10, late from 8:11
  //    counted from 8:00, as above. Saturday is a workday like the others: Time In, late, absence and overtime. No paid rest
  //    day, so no Monday / Friday rule: an absence on any day is one absent day. No Time In by 5:00 PM is an absence;
  //    overtime from 5:00 PM. A payday on a Saturday still moves to the Friday before (saturdayPaydayFriday,
  //    payroll-calendar.js). The Saturdays before Dec 12 keep their own rule (paid rest days).
  //  - NO MONDAY / FRIDAY RULE, BACK TO SEP 28 (owner, 2026-12-09: "removed the half paid of saturday from all the record
  //    make it like monday - saturday", then "removed the saturday pay from the system all the function of it and the
  //    code"): every Saturday from Sep 28 to Dec 5, 2026 is a paid day without work, paid in full whoever was absent or on
  //    leave that week - an absence on its Monday or Friday is one absent day and nothing more. Until then such an absence
  //    cost the Saturday: not paid (from Sep 28), or from Nov 12 up for the admin's approval - approved, paid in full;
  //    declined or never filed, paid half (or not paid with another missed day that week). That rule, the employee's
  //    filing for it (saturday-pay.js) and their code are gone. Payslips not final yet follow it (the December 15th
  //    payroll: Nov 28 and Dec 5); the payslips already final that had not paid one in full were paid in full by
  //    scripts/pay-old-saturdays.js (owner: "Pay them in full now"), and the 13th month counts each payslip as it is.
  const RULES=[
    {from:'2000-01-01',workdays:[1,2,3,4,5,6],shiftStart:'08:00',shiftEnd:null,graceMinutes:10,paidMinutes:480},
    {from:'2026-09-28',workdays:[1,2,3,4,5],shiftStart:'08:00',shiftEnd:'18:00',graceMinutes:10,paidMinutes:540,paidRestDays:[6]},
    {from:'2026-11-12',workdays:[1,2,3,4,5],shiftStart:'08:00',shiftEnd:'18:00',graceMinutes:10,paidMinutes:540,paidRestDays:[6],lateFromGrace:false},
    {from:'2026-12-12',workdays:[1,2,3,4,5,6],shiftStart:'08:00',shiftEnd:'17:00',graceMinutes:10,paidMinutes:480,lateFromGrace:false,saturdayPaydayFriday:true}
  ];
  // ---- The admin's changes (owner, 2026-12-09: "the admin can make manually change like they can say no office work
  // saturday or they can activate again the office work of saturday, and then the time of working hours they can change";
  // chose "From a date on", "Paid in full" and "Start and end time"). Each change holds from its date until the admin
  // changes it again: { from: 'YYYY-MM-DD', saturday: true (office work) | false (no office work) | null (as it was),
  // shiftStart, shiftEnd: 'HH:MM' (both) | null (as it was) }. The server keeps them (work-schedule-admin.js) and sends
  // them to the pages in /work-schedule-changes.js, loaded right after this file. useChanges lays them over the rules above:
  //  - Saturday office work: Saturday is a workday like the others (Time In, late, absence, overtime);
  //  - no office work on Saturday: a paid day without work, paid in full with no conditions (no Monday / Friday rule), so a
  //    cutoff still pays its 13 days; no Time In, late, absence or overtime on it; a payday on it moves to Friday;
  //  - the hours: the shift's start and end. Lunch stays 1 hour, so the paid hours are the end less the start less 1 hour
  //    (8:00 AM - 5:00 PM = 8; under the "By pay" late rule a late minute costs the daily rate / those minutes). On time
  //    stays until 10 minutes after the start, late minutes count from the start, overtime from the end, and no Time In by
  //    the end is an absence.
  // A change also holds over a rule written above that starts later (the admin's word is the newest). The days before a
  // change keep their own rule.
  const BUILT_IN=RULES.slice(),LUNCH_MINUTES=60;
  const clockOf=text=>{const m=/^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(text||''));return m?Number(m[1])*60+Number(m[2]):null;};
  // the paid minutes of a shift from start to end ('HH:MM'), less the 1-hour lunch; null when it is no shift
  function paidMinutesOf(start,end){const a=clockOf(start),b=clockOf(end);return a==null||b==null||b-a<=LUNCH_MINUTES?null:b-a-LUNCH_MINUTES;}
  const builtInFor=day=>{let hit=BUILT_IN[0];for(const rule of BUILT_IN)if(rule.from<=day)hit=rule;return hit;};
  function applyChange(rule,change){
    const out={...rule,workdays:rule.workdays.slice()};
    if(typeof change.saturday==='boolean'){
      out.workdays=out.workdays.filter(day=>day!==6);
      if(change.saturday)out.workdays.push(6);
      out.workdays.sort((a,b)=>a-b);
      out.paidRestDays=change.saturday?[]:[6];
      out.saturdayPaydayFriday=true;
    }
    if(change.shiftStart&&change.shiftEnd){out.shiftStart=change.shiftStart;out.shiftEnd=change.shiftEnd;out.paidMinutes=paidMinutesOf(change.shiftStart,change.shiftEnd);}
    return out;
  }
  let CHANGES=[];
  // the admin's changes checked and in date order (one a day: the last given wins), and the rules made from them
  function rulesWith(list){
    const byDay=new Map();
    for(const c of Array.isArray(list)?list:[]){
      const from=ymdText(c&&c.from),saturday=c&&typeof c.saturday==='boolean'?c.saturday:null,hours=!!(c&&paidMinutesOf(c.shiftStart,c.shiftEnd));
      if(from&&(saturday!==null||hours))byDay.set(from,{from,saturday,shiftStart:hours?c.shiftStart:null,shiftEnd:hours?c.shiftEnd:null});
    }
    const changes=[...byDay.values()].sort((a,b)=>(a.from<b.from?-1:a.from>b.from?1:0));
    const days=[...new Set([...BUILT_IN.map(rule=>rule.from),...changes.map(c=>c.from)])].sort();
    const rules=days.map(day=>{let rule={...builtInFor(day),from:day};for(const c of changes)if(c.from<=day)rule=applyChange(rule,c);if(changes.some(c=>c.from===day))rule.byAdmin=true;return rule;});
    return {changes,rules};
  }
  // the rule of a day under a list of changes, without using them (the server checks a new change against it)
  function ruleWith(list,ymd){const day=ymdText(ymd),{rules}=rulesWith(list);let hit=rules[0];for(const rule of rules)if(rule.from<=day)hit=rule;return hit;}
  // the admin's changes from now on (the server at its start and after each save; the pages from /work-schedule-changes.js)
  function useChanges(list){
    const {changes,rules}=rulesWith(list);
    CHANGES=changes;
    RULES.length=0;RULES.push(...rules);
    return adminChanges();
  }
  const adminChanges=()=>CHANGES.map(c=>({...c}));
  const DAY_NAMES=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  const YMD=/^\d{4}-\d{2}-\d{2}$/;
  const ymdText=v=>{const s=String(v||'').slice(0,10);return YMD.test(s)?s:'';};
  // the rule for a day (YYYY-MM-DD); an unreadable day gets the latest rule
  function rulesFor(ymd){const day=ymdText(ymd);let hit=RULES[RULES.length-1];if(!day)return hit;for(const rule of RULES)if(rule.from<=day)hit=rule;return hit;}
  // (weekday and addDays: the attendance check asks them thousands of times for the same few days - each answer is kept;
  // with 1000 employees they were most of what was left of its time, 2026-10-22)
  const weekdays=new Map(),shifted=new Map();
  const weekday=ymd=>{const day=ymdText(ymd);let w=weekdays.get(day);if(w===undefined){w=new Date(day+'T00:00:00Z').getUTCDay();weekdays.set(day,w);}return w;};
  // a workday under its date's rule (holidays are checked separately, as before)
  function isWorkday(ymd){const day=ymdText(ymd);return !!day&&rulesFor(day).workdays.includes(weekday(day));}
  const startMinutes=rule=>{const [h,m]=rule.shiftStart.split(':').map(Number);return h*60+m;};
  // minutes after the shift start of a first Time In at hour:minute (0 before the start)
  function minutesLate(ymd,hour,minute){return Math.max(0,Number(hour)*60+Number(minute)-startMinutes(rulesFor(ymd)));}
  // late = more minutes after the shift start than the grace period allows
  function isLate(ymd,hour,minute){return minutesLate(ymd,hour,minute)>rulesFor(ymd).graceMinutes;}
  // the minutes a late Time In is late by - what payroll deducts and the pages say ("6 min late"): 0 when on time; from
  // the end of the grace period under a rule with lateFromGrace (8:16 = 6), else from the shift start (8:16 = 16)
  function lateMinutes(ymd,hour,minute){const r=rulesFor(ymd),after=minutesLate(ymd,hour,minute);return after>r.graceMinutes?(r.lateFromGrace?after-r.graceMinutes:after):0;}
  // the minute late minutes count from ("08:10" or "08:00")
  function lateCountsFrom(ymd){const r=rulesFor(ymd);return clock(startMinutes(r)+(r.lateFromGrace?r.graceMinutes:0));}
  const clock=mins=>String(Math.floor(mins/60)).padStart(2,'0')+':'+String(mins%60).padStart(2,'0');
  // "08:10" — the last on-time minute — and "08:11", the first late one
  function lastOnTime(ymd){const r=rulesFor(ymd);return clock(startMinutes(r)+r.graceMinutes);}
  function firstLate(ymd){const r=rulesFor(ymd);return clock(startMinutes(r)+r.graceMinutes+1);}
  // a local Date as YYYY-MM-DD (the attendance pages work in the browser's own calendar day)
  function localYmd(date){return date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0');}
  // "Monday to Friday" / "Monday to Saturday" for a day's rule
  function workweekText(ymd){const days=rulesFor(ymd).workdays;return DAY_NAMES[days[0]]+' to '+DAY_NAMES[days[days.length-1]];}
  // Overtime (user's rules, 2026-10-08): time after the shift end of a workday, counted in full half hours — out at
  // 18:20 = none, 18:40 = 0.5 hour, 19:10 = 1 hour. A day whose rule has no shift end (before Sep 28, 2026) has none.
  // Attendance only finds it; HR approves each one, and only approved hours are paid.
  const OVERTIME_STEP=30;
  const endMinutes=rule=>{if(!rule.shiftEnd)return null;const [h,m]=rule.shiftEnd.split(':').map(Number);return h*60+m;};
  // minutes after the shift end of a Time Out at hour:minute (0 before it, on a rest day, or with no shift end)
  function overtimeMinutes(ymd,hour,minute){const day=ymdText(ymd);if(!day||!isWorkday(day))return 0;const end=endMinutes(rulesFor(day));return end==null?0:Math.max(0,Number(hour)*60+Number(minute)-end);}
  function overtimeHours(ymd,hour,minute){return Math.floor(overtimeMinutes(ymd,hour,minute)/OVERTIME_STEP)*OVERTIME_STEP/60;}
  // "18:00" (null when the day's rule has no shift end)
  function shiftEnd(ymd){return rulesFor(ymd).shiftEnd;}
  // Paid rest days (the Saturday rule above). isPaidRestDay: a day that is paid without work under its date's rule - always
  // in full (no Monday / Friday rule since 2026-12-09).
  function isPaidRestDay(ymd){const day=ymdText(ymd);return !!day&&(rulesFor(day).paidRestDays||[]).includes(weekday(day));}
  const addDays=(ymd,n)=>{const key=ymd+'|'+n;let day=shifted.get(key);if(day===undefined){day=new Date(Date.parse(ymd+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);shifted.set(key,day);}return day;};
  // the paid rest days from one day to another (both YYYY-MM-DD, inclusive)
  function paidRestDaysBetween(from,to){const out=[],first=ymdText(from),last=ymdText(to);if(!first||!last)return out;for(let day=first;day<=last;day=addDays(day,1))if(isPaidRestDay(day))out.push(day);return out;}
  const api={RULES,BUILT_IN,DAY_NAMES,useChanges,adminChanges,ruleWith,paidMinutesOf,LUNCH_MINUTES,rulesFor,isWorkday,minutesLate,isLate,lateMinutes,lateCountsFrom,lastOnTime,firstLate,localYmd,workweekText,OVERTIME_STEP,overtimeMinutes,overtimeHours,shiftEnd,isPaidRestDay,paidRestDaysBetween};
  if(typeof module!=='undefined')module.exports=api;else root.WorkSchedule=api;
})(typeof window!=='undefined'?window:globalThis);
