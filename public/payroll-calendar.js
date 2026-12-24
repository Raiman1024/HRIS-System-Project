(function(root){
  // Workdays come from work-schedule.js (Monday to Saturday until Sep 27, 2026; Monday to Friday from Sep 28, 2026; Monday
  // to Saturday again from Dec 12, 2026).
  // Pages load it before this file; without it a Sunday is the only rest day.
  const WS=typeof module!=='undefined'?require('./work-schedule.js'):root.WorkSchedule;
  const DAY_NAMES=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  const date=(y,m,d)=>new Date(Date.UTC(y,m-1,d));
  const shift=(d,n)=>new Date(d.getTime()+n*86400000);
  const workday=d=>WS?WS.isWorkday(d.toISOString().slice(0,10)):d.getUTCDay()!==0;
  // A default cutoff on a rest day moves back to the workday before it: a Sunday one to Saturday until Sep 27, 2026; a
  // Saturday or Sunday one to Friday from Sep 28, 2026
  const cutoff=(y,m,d)=>{let value=date(y,m,d);for(let i=0;i<6&&!workday(value);i++)value=shift(value,-1);return value;};
  // The payday (15th / 30th, the last day in February): a Sunday payday moves to the Monday after; a Saturday payday, once
  // Saturday is a rest day (from Sep 28, 2026), moves to the Friday before - and still does from Dec 12, 2026, when Saturday
  // is a workday again (the day's rule says saturdayPaydayFriday; owner, 2026-12-09: "Still move to Friday")
  const saturdayPaysFriday=d=>!!(WS&&WS.rulesFor&&WS.rulesFor(d.toISOString().slice(0,10)).saturdayPaydayFriday);
  // The default cutoff when none was saved, before November 2026: the 11th / 26th (moved back from a rest day, above) - so an
  // earlier month still counts the days its payslips did. (From November 2026 to 2026-11-10 it was the 12th / 27th.)
  const defaultDay=(y,m,p)=>p===1?11:26;
  // From the November 2026 15th payroll on, every payroll covers 13 days counting Monday to Saturday (Sundays skipped), one
  // after another from Wed, Oct 28, 2026 - so the cutoffs follow the calendar through 31-day months and February (28 or 29
  // days): Nov 11, Nov 26, Dec 11, Dec 26, Jan 11, Jan 26, Feb 10, Feb 25, Mar 12 ... A Saturday cutoff stays a Saturday (it is
  // the 13th day). A cutoff the admin saved wins for its own payroll; the next ones keep to this count.
  // (owner 2026-11-10: "the 15th payroll and the 30th payroll is every 13 days including the saturday for example the 15th payroll for the november is the 1st day is october 28 and then the cut off is november 11, if the calendar has the 31 make it count also in the february since its only 28 or if ever have the year has a 29 on the february count on it" - checked against a table of the dates and approved)
  const CHAIN_FROM=date(2026,10,28),CHAIN_MONTH=2026*12+11,CHAIN_DAYS=13,chainEnds=[];
  // The payroll just before (October 2026's 30th) ends the day before the count starts - Tue, Oct 27 - so Oct 27 is in it and
  // the November 15th payroll is Oct 28 - Nov 11, its 13 days (owner, 2026-11-11: "the pay schedule oct 28 not 27"; Oct 27 in
  // the October 30th payroll). Until then it kept the old default (the 26th), which put Oct 27 in November's 15th payroll.
  const chainEnd=(y,m,p)=>{const k=(y*12+m-CHAIN_MONTH)*2+(p-1);if(k===-1)return shift(CHAIN_FROM,-1);if(k<0)return null;
    while(chainEnds.length<=k){let d=chainEnds.length?shift(chainEnds[chainEnds.length-1],1):CHAIN_FROM,n=0;for(;;d=shift(d,1))if(d.getUTCDay()!==0&&++n===CHAIN_DAYS)break;chainEnds.push(d);}
    return chainEnds[k];};
  // the default cutoff as counted (13 days from Nov 2026), and where the cutoff would fall before it is moved off a rest day
  const nominalEnd=(y,m,p)=>chainEnd(y,m,p)||date(y,m,defaultDay(y,m,p));
  const defaultEnd=(y,m,p)=>chainEnd(y,m,p)||cutoff(y,m,defaultDay(y,m,p));
  const payday=nominal=>nominal.getUTCDay()===0?shift(nominal,1):nominal.getUTCDay()===6&&(!workday(nominal)||saturdayPaysFriday(nominal))?shift(nominal,-1):nominal;
  function schedule(year,month,overrides=[]){
    const key=(y,m)=>date(y,m,1).toISOString().slice(0,7);
    // An employee's own cutoff wins over the company-wide one (employee_id 0); without either the default: 13 days on from
    // the last payroll from November 2026 (chainEnd), the 11th / 26th before (defaultDay; moved back from a rest day, above)
    // (a row with a cutoff is a saved cutoff; a row with a payday - /api/payroll-dates adds them from payroll_paydays - is a
    // payday the admin moved with "Change payday": released early or late, for every employee)
    const saved=(y,m,p)=>{const hit=o=>o.cutoff&&o.month===key(y,m)&&Number(o.period)===p;return overrides.find(o=>hit(o)&&Number(o.employee_id)!==0)||overrides.find(o=>hit(o)&&Number(o.employee_id)===0);};
    const movedPay=(y,m,p)=>overrides.find(o=>o.payday&&/^\d{4}-\d{2}-\d{2}$/.test(o.payday)&&o.month===key(y,m)&&Number(o.period)===p);
    const endFor=(y,m,p)=>saved(y,m,p)?new Date(saved(y,m,p).cutoff+'T00:00:00Z'):defaultEnd(y,m,p);
    const last=date(year,month+1,0).getUTCDate();
    const first=endFor(year,month,1),second=endFor(year,month,2);
    return [15,Math.min(30,last)].map((day,index)=>{
      // release: the payday - the usual one (releaseUsual: the 15th / 30th moved off a rest day), or the day the admin moved
      // it to (releaseChange 'early' / 'late'; owner 2026-11-10, "add a option like a early release of payroll and late release
      // of payroll", e.g. the November 15th payroll paid Fri, Nov 13 because Nov 16-18 are holidays)
      const nominal=date(year,month,day),end=index?second:first,releaseUsual=payday(nominal),moved=movedPay(year,month,index+1),manual=!!saved(year,month,index+1);
      const release=moved?new Date(moved.payday+'T00:00:00Z'):releaseUsual,releaseChange=moved&&release.getTime()!==releaseUsual.getTime()?(release<releaseUsual?'early':'late'):null;
      const periodStart=shift(index?first:endFor(year,month-1,2),1);
      const attendanceDates=[];
      for(let current=periodStart;current<=end;current=shift(current,1)) {
        if(workday(current)) attendanceDates.push(current);
      }
      // the Saturdays that are paid without work (work-schedule.js, from Sep 28, 2026): payDays = workdays + these
      const paidRestDates=WS&&WS.paidRestDaysBetween?WS.paidRestDaysBetween(periodStart.toISOString().slice(0,10),end.toISOString().slice(0,10)).map(day=>new Date(day+'T00:00:00Z')):[];
      // manual = HR moved this period's cutoff. The release never moves with it. cutoffMovedFrom / releaseMovedFrom name
      // the rest day a default cutoff or the payday was moved from ("Sunday", "Saturday"), else null.
      const nominalCut=nominalEnd(year,month,index+1),cutoffAdjusted=end.getTime()!==nominalCut.getTime(),releaseAdjusted=releaseUsual.getTime()!==nominal.getTime();
      // payStart: the first paid day — the first workday, or a paid Saturday before it (the day after a Friday cutoff)
      const payStart=paidRestDates.length&&(!attendanceDates.length||paidRestDates[0]<attendanceDates[0])?paidRestDates[0]:attendanceDates[0];
      return {periodStart,start:attendanceDates[0],payStart,attendanceDates,attendanceDays:attendanceDates.length,paidRestDates,paidRestDays:paidRestDates.length,payDays:attendanceDates.length+paidRestDates.length,end,manual,manualScope:manual?(Number(saved(year,month,index+1).employee_id)===0?'all':'employee'):null,release,releaseUsual,releaseChange,cutoffAdjusted,releaseAdjusted,
        cutoffMovedFrom:cutoffAdjusted&&!manual?DAY_NAMES[nominalCut.getUTCDay()]:null,releaseMovedFrom:releaseAdjusted?DAY_NAMES[nominal.getUTCDay()]:null};
    });
  }
  if(typeof module!=='undefined')module.exports={schedule};else root.PayrollCalendar={schedule};
})(typeof window!=='undefined'?window:globalThis);
