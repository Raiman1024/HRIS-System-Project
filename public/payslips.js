(()=>{
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=v=>new Intl.NumberFormat('en-PH',{style:'currency',currency:'PHP'}).format(v);
const earn={basic:'Basic pay'};
// Allowances are ticked to add them (an unticked one is saved as 0 and never shows). The older "Other allowance" amount
// (column allowance) is no longer offered; a payslip that already has one still shows it, so it can be seen and cleared.
const allowances={transport_allowance:'Transportation',medical_allowance:'Medical'};
const oldAllowance={allowance:'Other allowance'};
// Pay worked out from hours: [label, hours field, share of the hourly rate, shown as, unit]. The rate is the daily rate ÷ 8.
// PH premiums: overtime 125%, night differential +10% (10 PM – 6 AM), excess hours at the regular rate. The amount stays editable.
const hourPay={overtime:['Overtime','overtime_hours',1.25,'125%','hr'],night_diff:['Night differential','night_diff_hours',0.10,'+10%','hr'],excess_pay:['Excess hours','excess_hours',1,'100%','hr']};
// Holidays (user's rule, 2026-10-02): the company does not work on a holiday, and each holiday of the pay period is a paid
// day at the daily rate (100%). They are listed with a tick each, all ticked; untick one the company does not pay. Saved as
// the paid days and pay per type: [label, days column, pay column].
const holidayTypes={regular:['Regular holiday','holiday_regular_days','holiday_regular_pay'],special:['Special holiday','holiday_special_days','holiday_special_pay']};
const payRows={...hourPay};
// Every earning on a payslip (older slips have none of the newer items: they count as 0)
const earnKeys=['basic','allowance','transport_allowance','medical_allowance','overtime','night_diff','excess_pay','holiday_regular_pay','holiday_special_pay','custom_pay'];
const net=p=>Math.round((earnKeys.reduce((sum,k)=>sum+(Number(p[k])||0),0)-(Number(p.deductions)||0))*100)/100||0;// ||0: never "-₱0.00"
const hrs=n=>{n=Math.round((Number(n)||0)*100)/100;return n+(n===1?' hr':' hrs');};// "1 hr", "2.5 hrs"
async function request(url,options){const r=await fetch(url,options);const b=await r.json();if(!r.ok)throw Error(b.message||'Unable to load payslip.');return b;}
// Attendance wording shared by the admin editor and the employee payslip. DECIMAL columns arrive as strings ("600.00"), so every number goes through num().
const num=v=>{const n=Number(v);return v!==null&&v!==''&&Number.isFinite(n)?n:0;};
const has=v=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v));
const cents=v=>Math.round(num(v)*100);
// The amounts an employee's signature covers (the server fingerprints the same list; no amount counts as ₱0): a payslip
// stays signed while these are unchanged, and HR changing any of them asks the employee to sign again
const SIGNED_FIELDS=['basic','allowance','overtime','night_diff','excess_pay','medical_allowance','transport_allowance','holiday_regular_pay','holiday_special_pay','deductions','absent_deduction','late_deduction','other_deductions','overpayment','sss','philhealth','pagibig','salary_loan','calamity_loan','pagibig_salary_loan','pagibig_calamity_loan','company_loan','cash_advance'];
const sameAmounts=(v,t,s)=>SIGNED_FIELDS.every(k=>cents(k==='deductions'?t:v[k])===cents(s[k]))&&cents(v.custom_pay)===cents(s.custom_pay)&&cents(v.custom_deduction)===cents(s.custom_deduction);
const signedAt=x=>{const d=new Date(x);return isNaN(d)?'':' · '+d.toLocaleDateString('en-US',{timeZone:'Asia/Manila',month:'short',day:'numeric',year:'numeric'})+', '+d.toLocaleTimeString('en-US',{timeZone:'Asia/Manila',hour:'numeric',minute:'2-digit'});};
const day=s=>{const d=new Date(String(s)+'T00:00:00Z');return isNaN(d)?String(s||''):d.toLocaleDateString('en-US',{timeZone:'UTC',weekday:'short',month:'short',day:'numeric'});};// "Wed, Sep 16"
const dur=m=>{m=Math.max(0,Math.round(num(m)));return m<60?m+' min':Math.floor(m/60)+'h'+(m%60?' '+m%60+'m':'');};// "45 min", "2h 5m"
const count=(n,one,many)=>{n=num(n);return n+' '+(n===1||n===0.5?one:many);};// "1 day", "1.5 days", "9 times"
const days=n=>num(n)===0.5?'half day':count(n,'day','days');// "half day", "1 day", "1.5 days"
const rate=v=>new Intl.NumberFormat('en-PH',{style:'currency',currency:'PHP',maximumFractionDigits:4}).format(num(v));
const list=a=>Array.isArray(a)?a:[];
// Custom items (owner's request, 2026-10-08): pay items HR names for one employee in the pay setup ("Rice allowance",
// "Uniform"...). On a payslip they are custom_items [{name, kind: 'add' | 'deduct', amount}]; custom_pay (the added ones)
// is an earning, and custom_deduction (the deducted ones) is part of total deductions.
const customOf=p=>list(p&&p.custom_items).filter(x=>x&&typeof x.name==='string'&&x.name.trim()&&(x.kind==='add'||x.kind==='deduct')).map(x=>({name:x.name.trim(),kind:x.kind,amount:Math.round(num(x.amount)*100)/100,...(num(x.per_day)>0?{per_day:Math.round(num(x.per_day)*100)/100,...(x.days!=null&&num(x.days)>=0?{days:num(x.days)}:{})}:{})}));
// Meal per day (owner's request, 2026-11-09: "can you do like a automatic on it? but only for the meal"): a pay setup
// custom item named Meal (any capitals; "Meal allowance", "Meals" too) is typed as an amount A DAY and is paid for the days
// worked in the payroll - days present (on time, late, undertime, set Present, only a Time Out), a half day (the FULL meal,
// owner's choice) and a holiday worked (a Time In that day). Absences, leave, holidays not worked, paid Saturdays and days
// still to come get none. On a payslip the item carries per_day and days ("10 days × ₱50.00").
// (the server applies the same rule: payslip-attendance.js. d.meal_extra: the days still to come, counted as worked in a
// preview of the whole cutoff - wholeCutoff.)
const isMeal=name=>/^meals?\b/i.test(String(name||'').trim());
const mealDays=d=>!d?0:num(d.present_days)+list(d.absent&&d.absent.dates).filter(x=>x&&x.kind==='half-day').length+list(d.holidays).filter(h=>h&&h.worked&&!h.upcoming).length+num(d.meal_extra);
const mealOn=(items,d)=>list(items).map(c=>c&&c.per_day>0?{...c,days:mealDays(d),amount:Math.round(Number((c.per_day*mealDays(d)*100).toPrecision(15)))/100}:c);
const mealNote=c=>c&&c.per_day>0&&c.days>=0?days(c.days)+' × '+money(c.per_day):'';
const customSums=items=>({custom_pay:items.reduce((t,x)=>t+(x.kind==='add'?cents(x.amount):0),0)/100,custom_deduction:items.reduce((t,x)=>t+(x.kind==='deduct'?cents(x.amount):0),0)/100});
// Admin payslip editor: earnings, deductions itemized from attendance (Absences + Late auto-filled from /api/payslips/detect, editable) + Other, live net pay
const ded={absent_deduction:['Absences','absent'],late_deduction:['Late','late'],other_deductions:['Other deductions','']};
// Pay given by mistake earlier, taken back on this payslip (sits with the deductions above)
const adj={overpayment:'Overpayment'};
// Government contributions (always part of the payslip) and loans (deducted only when ticked; an unticked loan is saved as
// null, so it never shows on the employee's payslip)
const contrib={sss:'SSS',philhealth:'PhilHealth',pagibig:'Pag-IBIG'};
// The company's (ER) share of each contribution: paid by the company on top of the employee's share, never deducted.
// It follows the employee amount until the admin types one — PH rates: SSS 10% against the employee's 5% (2×),
// PhilHealth split 50/50, Pag-IBIG 2% each. [times the employee amount, caption]. SSS EC (₱10 / ₱30) is typed in.
const erShare={sss:[2,'Employee 5% · company 10%'],philhealth:[1,'Split 50/50'],pagibig:[1,'2% each']};
const erOf=(key,ee)=>Math.round(Number((num(ee)*erShare[key][0]*100).toPrecision(12)))/100;
const contribField=(key,label,ee,er)=>'<div class="payslip-contrib" data-contrib="'+key+'"><div class="payslip-contrib-name"><b>'+label+'</b><small>'+erShare[key][1]+'</small></div>'+
 '<label class="payslip-contrib-share" data-share="ee"><span class="payslip-contrib-tag"><span class="visually-hidden">'+label+' </span>Employee</span><span class="payslip-currency-input"><span aria-hidden="true">₱</span><input required type="number" min="0" max="99999999" step="0.01" name="'+key+'" value="'+esc(ee)+'"></span></label>'+
 '<label class="payslip-contrib-share" data-share="er"><span class="payslip-contrib-tag"><span class="visually-hidden">'+label+' </span>Company</span><span class="payslip-currency-input"><span aria-hidden="true">₱</span><input type="number" min="0" max="99999999" step="0.01" placeholder="0.00" name="'+key+'_er" value="'+esc(er)+'"></span></label>'+
 '</div>';
// salary_loan and calamity_loan are the SSS loans (saved before the Pag-IBIG ones were added, so older payslips keep them as SSS)
const loans={salary_loan:'SSS salary loan',pagibig_salary_loan:'Pag-IBIG salary loan',calamity_loan:'SSS calamity loan',pagibig_calamity_loan:'Pag-IBIG calamity loan',company_loan:'Company loan',cash_advance:'Cash advance'};
// Pay setup (pay-setup.js; owner's request, 2026-10-08): each employee's pay items are typed once — an amount for the 15th
// payroll and one for the 30th — and a new payslip starts from them, so nothing is typed again each payroll. Basic pay is
// the daily rate × the workdays of the cutoff. Late and absences still come from attendance.
// The setup's amounts for one payroll, as payslip items: an allowance of 0 is not added, a loan of 0 is not on the payslip,
// and the company's share of each contribution is the one typed in the setup (its own amount, not worked out from the
// employee's — owner's correction, 2026-10-08). Only a setup saved before the company's share had its own boxes
// (company_typed false) still has it worked out, until HR saves that setup again.
const setupFor=(setup,period)=>{const it=setup&&setup.items;if(!it||typeof it!=='object')return null;const of=k=>num((Array.isArray(it[k])?it[k]:[])[period-1]),x={},typed=setup.company_typed!==false;
 Object.keys(allowances).forEach(k=>{x[k]=of(k);});Object.keys(contrib).forEach(k=>{x[k]=of(k);x[k+'_er']=typed?of(k+'_er'):erOf(k,of(k));});Object.keys(loans).forEach(k=>{x[k]=of(k)>0?of(k):null;});
 // the employee's own custom items that have an amount on this payroll
 // (a Meal item: per_day = the amount typed; mealOn makes it per_day × the days worked once the attendance is known)
 x.custom_items=customOf({custom_items:list(setup.custom).map(c=>({...c,amount:list(c&&c.amounts)[period-1],...(isMeal(c&&c.name)?{per_day:list(c&&c.amounts)[period-1]}:{})}))}).filter(c=>c.amount>0);return x;};
// the days basic pay covers (owner's request, 2026-10-09: "do it on the days counts so no one will be confused"): only the
// days that have happened - the workdays counted so far (days before the employee's start date are not in it, and
// holidays are paid as holiday pay) and the Saturdays that have come (owner's rule, 2026-10-09: from Sep 28 to Dec 5, 2026
// a Saturday is paid without work, in full - no Monday / Friday rule since 2026-12-09; the attendance check lists them in
// rest_days, a Saturday still to come marked upcoming). Once the cutoff is over this is the
// whole cutoff. A payslip saved before that keeps following attendance by itself (openDetail below, payslip-follow.js).
const satOf=d=>list(d&&d.rest_days&&d.rest_days.dates),satPaid=d=>satOf(d).filter(x=>x&&x.paid&&!x.upcoming).length;
const payDaysOf=d=>num(d&&d.workdays)+satPaid(d);
const stillOpen=d=>!!d&&d.final===false; // the cutoff is not over yet
// Never present (owner's rule, 2026-10-13: "even the employee not have a take home ... do not show the deduction just
// show 0 if that employee no records of present"; chosen: only those never present, and their deductions are left off):
// every workday counted so far in the cutoff is a full absence - not one day present, not even half a day, and none on
// approved leave. Such a payslip takes nothing from the pay setup: no contributions, loans or custom deductions, and no
// allowances or custom additions either (or someone who never came would be paid the allowance), so it shows ₱0.00
// instead of going below zero. What attendance gives stays. The server applies the same test (payslip-attendance.js).
const neverPresent=d=>!!d&&num(d.workdays)>0&&num(d.absent&&d.absent.days)>=num(d.workdays);
// "13 days (11 workdays + 2 Saturdays)"; "11 days so far (10 workdays + 1 Saturday)"
const payDaysText=d=>{const work=num(d&&d.workdays),paid=satPaid(d),soFar=stillOpen(d)?' so far':'';
 return paid?count(work+paid,'day','days')+soFar+' ('+count(work,'workday','workdays')+' + '+count(paid,'Saturday','Saturdays')+')':count(work,'workday','workdays')+soFar;};
// A payslip made before its cutoff is over is "open": the parts that are exactly what attendance gives right now keep
// following it - the server brings them up to date as days pass (payslip-follow.js) - until the cutoff is final. A part HR
// typed differently is not followed. v: the amounts being saved (with the breakdown's counts), d: the attendance check.
const followOf=(v,d)=>{if(!d||d.rate_missing||!(num(d.daily_rate)>0))return [];const f=[],rate=num(d.daily_rate),same=(a,b)=>cents(a)===cents(b),b=basicWorked(d);
 if(b!=null&&same(v.basic,b))f.push('basic');
 if(same(v.absent_deduction,d.deductions.absent)&&num(v.absent_days)===num(d.absent.days))f.push('absent');
 if(same(v.late_deduction,d.deductions.late)&&num(v.late_minutes)===num(d.late.minutes))f.push('late');
 {const h=num(d.overtime&&d.overtime.approved_hours);if(num(v.overtime_hours)===h&&same(v.overtime,Number((h*(rate/8)*1.25*100).toPrecision(12))/100))f.push('overtime');}
 if(['regular','special'].every(type=>{const n=list(d.holidays).filter(h=>h&&h.date&&!h.upcoming&&(h.type==='regular'?'regular':'special')===type).length;return num(v['holiday_'+type+'_days'])===n&&same(v['holiday_'+type+'_pay'],n*rate);}))f.push('holiday');
 // ('setup': made while never present, so with nothing from the pay setup - payslip-follow.js puts the setup's items on once a day is worked)
 if(neverPresent(d))f.push('setup');
 return f;};
const openDetail=(detail,v,d)=>{if(!detail||typeof detail!=='object')return detail;const {open,follow,counted_through,...rest}=detail;
 return stillOpen(d)?{...rest,open:true,follow:followOf(v,d),counted_through:d.counted_through||null}:rest;};
// basic pay worked out, or null while there is no daily rate
const basicWorked=d=>d&&!d.rate_missing&&num(d.daily_rate)>0?Math.round(Number((num(d.daily_rate)*payDaysOf(d)*100).toPrecision(12)))/100:null;
// One "hours (or days) → pay" row: the hours or days, then the pay worked out from them (editable)
const hourField=(key,[label,hk,,pct,unit],amount,hours)=>'<div class="payslip-hour" data-pay="'+key+'"><div class="payslip-hour-name"><b>'+label+'<span class="payslip-auto-badge" hidden></span></b><small data-pay-rate>'+pct+' of the '+(unit==='day'?'daily':'hourly')+' rate</small></div>'+
 '<label class="payslip-hour-hours"><span class="visually-hidden">'+label+(unit==='day'?' days worked':' hours')+'</span><span class="payslip-unit-input"><input type="number" min="0" max="'+(unit==='day'?31:744)+'" step="'+(unit==='day'?'0.5':'0.01')+'" inputmode="decimal" placeholder="0" name="'+hk+'" value="'+esc(hours)+'"><span aria-hidden="true" data-unit>'+(unit==='day'?(Number(hours)===1?'day':'days'):(Number(hours)===1?'hr':'hrs'))+'</span></span></label>'+
 '<span class="payslip-hour-eq" aria-hidden="true">=</span>'+
 '<label class="payslip-hour-amount"><span class="visually-hidden">'+label+' pay</span><span class="payslip-currency-input"><span aria-hidden="true">₱</span><input required type="number" min="0" max="99999999" step="0.01" name="'+key+'" value="'+esc(amount)+'"></span></label>'+
 '<p class="payslip-hour-hint" hidden></p></div>';
const loanField=(key,label,value,on)=>'<div class="payslip-field payslip-loan'+(on?' is-on':'')+'" data-field="'+key+'"><label class="payslip-loan-check"><input type="checkbox" name="'+key+'_on"'+(on?' checked':'')+'><span>'+label+'</span></label><label class="payslip-loan-amount"'+(on?'':' hidden')+'><span class="visually-hidden">'+label+' amount</span><span class="payslip-currency-input"><span aria-hidden="true">₱</span><input type="number" min="0" max="99999999" step="0.01" name="'+key+'" value="'+esc(value)+'"></span></label></div>';
const attIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4.5" width="18" height="16" rx="3"/><path d="M8 2.5v4M16 2.5v4M3 10h18"/><path d="m9 15.2 2.1 2.1 4-4.3"/></svg>';
const refreshIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>';
const amountField=(key,label,value,auto)=>'<div class="payslip-field" data-field="'+key+'"><label class="leave-admin-reply"><span>'+label+(auto?'<span class="payslip-auto-badge" aria-hidden="true" hidden></span>':'')+'</span><span class="payslip-currency-input"><span aria-hidden="true">₱</span><input required type="number" min="0" max="99999999" step="0.01" name="'+key+'" value="'+esc(value)+'"'+(auto?' aria-describedby="payslipHint-'+key+'"':'')+'></span></label>'+(auto?'<p class="payslip-auto-hint" id="payslipHint-'+key+'" hidden></p>':'')+'</div>';
const lateWhy=x=>x.minutes_unknown?'no time-in':x.time_in_on_time?'on time'+(x.time_in?' ('+x.time_in+')':''):dur(x.minutes);
// Salary per day for this employee, editable from the payslip (saved to the employee's Salary / Day)
const SUGGESTED_RATE=755;
// the price of a late beside the daily rate: by pay, a minute's worth of the rate; the admin's fixed amount when one was
// chosen in Pay setup's Late deduction (late-rule.js, 2026-11-13); custom brackets: the amounts from the lowest to the
// highest, each bracket in the tip ("1–15 min ₱20.00 · 16–30 min ₱50.00 · 31+ min ₱100.00")
const bracketOf=(rows,m)=>{if(!(m>0))return 0;for(const r of list(rows))if(r.up_to==null||m<=num(r.up_to))return num(r.amount);return 0;};
const bracketWords=rows=>{let from=1;return list(rows).map(r=>{const t=r.up_to==null?from+'+ min':from+'–'+num(r.up_to)+' min';if(r.up_to!=null)from=num(r.up_to)+1;return t+' '+money(num(r.amount));}).join(' · ');};
const lateRate=d=>{const r=d.late_rule||{},a=num(r.amount);
 if(r.mode==='brackets'&&list(r.brackets).length){const all=list(r.brackets).map(x=>num(x.amount)),lo=Math.min(...all),hi=Math.max(...all);return '<span title="'+esc(bracketWords(r.brackets))+'">Late <b>'+money(lo)+(hi>lo?'–'+money(hi):'')+'</b> a late day, by how late</span>';}
 return r.mode==='per_minute'&&a>0?'Late <b>'+money(a)+'</b>/min':r.mode==='per_late'&&a>0?'Late <b>'+money(a)+'</b> a late day':rate(d.minute_rate)+'/min';};
function rateHtml(d){
 const missing=!!d.rate_missing,value=missing?SUGGESTED_RATE:num(d.daily_rate);
 return '<div class="payslip-rate'+(missing?' is-missing':'')+'">'+
  (missing?'':'<p class="payslip-att-rate"><span>Daily rate <b>'+rate(d.daily_rate)+'</b>/day · '+lateRate(d)+'</span><button type="button" class="payslip-link" data-rate-edit>Change</button></p>')+
  '<div class="payslip-rate-form"'+(missing?'':' hidden')+'><label><span>Salary per day</span><span class="payslip-currency-input"><span aria-hidden="true">₱</span><input type="number" min="1" max="99999999.99" step="0.01" data-rate-input value="'+esc(value.toFixed(2))+'" aria-label="Salary per day"></span></label>'+
  '<div class="payslip-rate-actions"><button type="button" class="payslip-rate-save" data-rate-save>Save rate</button>'+(missing?'':'<button type="button" class="payslip-link" data-rate-cancel>Cancel</button>')+'</div><p class="payslip-rate-status" role="status"></p></div></div>';
}
// The "Attendance this period" panel for one detection result (or the reason detection failed)
function attendanceHtml(d,error){
 if(error)return '<p class="payslip-att-quiet">'+esc(/[.!?]$/.test(error)?error:error+'.')+' You can still enter Absences and Late yourself.</p>';
 const a=d.absent||{},l=d.late||{},lv=d.leave||{},u=d.undertime||{},dd=d.deductions||{},minor=[];
 const fact=(kind,label,value,amount,items,extra='')=>'<div class="payslip-att-fact" data-kind="'+kind+'"><div class="payslip-att-fact-head"><b>'+label+'</b><strong>'+value+'</strong><span'+(num(amount)?'':' class="is-zero"')+'>'+(num(amount)?'−'+money(num(amount)):money(0))+'</span></div>'+(items.length?'<ul class="payslip-att-dates">'+items.join('')+'</ul>':'')+extra+'</div>';
 // Absent and late days can be removed (× sets the day to Present) and absent days added (sets a day to Absent; the Late box
 // lists only the days the employee module shows as Late, so a late is marked from the module's status menu) — this changes
 // the attendance itself, like the admin's status menu, so the payslip and the attendance pages agree. Days that are Present in
 // the attendance (timed in on time, set Present by the admin, only a time out, a holiday worked) are not offered to add.
 // (a day of approved Leave Without Pay is deducted with the absences but comes from the leave request: no x here - it is
 // changed in Leave & Filings)
 const editChip=(kind,x,extra)=>{const what=kind==='late'?'the late on':'the absence on',text=day(x.date)+(x.kind==='half-day'?' (half day)':'');if(x.source==='unpaid-leave')return '<li title="Approved Leave Without Pay: not paid. Change it in Leave &amp; Filings.">'+esc(day(x.date))+' <span>· leave without pay</span></li>';return '<li'+(x.source==='admin'?' title="Marked by admin"':'')+'>'+esc(day(x.date))+(extra?' <span>· '+esc(extra)+'</span>':'')+
  '<button type="button" class="payslip-att-x" data-day-remove="'+esc(x.date)+'" data-day-kind="'+kind+'" aria-label="Remove '+what+' '+esc(text)+' (sets the day to Present)" title="Remove · set to Present">×</button></li>';};
 const dayAdd=kind=>{const start=String(d.period_start||''),end=String(d.period_end||'');if(!/^\d{4}-\d{2}-\d{2}$/.test(start)||!/^\d{4}-\d{2}-\d{2}$/.test(end))return '';
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Manila',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),from=d.start_date&&String(d.start_date)>start?String(d.start_date):start,last=end<today?end:today;
  const absentMap=new Map(list(a.dates).map(x=>[x.date,x.kind==='half-day'?'Half day':x.source==='unpaid-leave'?'Leave without pay':'Absent'])),lateSet=new Set(list(l.dates).map(x=>x.date)),leaveSet=new Set(list(lv.dates).map(x=>x.date)),underSet=new Set(list(u.dates)),onTime=new Set(list(d.on_time&&d.on_time.dates)),hol=new Map(list(d.holidays).map(h=>[h.date,{name:h.name||'Holiday',worked:!!h.worked}]));
  const skip=kind==='late'?lateSet:absentMap,opts=[];for(let t=Date.parse(from+'T00:00:00Z');t<=Date.parse(last+'T00:00:00Z');t+=86400000){const date=new Date(t).toISOString().slice(0,10);if(!WorkSchedule.isWorkday(date)||skip.has(date)||onTime.has(date))continue;
   // a day that is Present in the attendance (on time, set by the admin, only a time out, or a holiday worked) is never offered
   const now=absentMap.has(date)?absentMap.get(date):lateSet.has(date)?'Late':leaveSet.has(date)?'On leave':hol.has(date)?(hol.get(date).worked?'':hol.get(date).name):underSet.has(date)?'Undertime':date===today&&String(d.counted_through||'')!==today?'Not in yet':'';if(!now)continue;opts.push('<option value="'+date+'">'+esc(day(date))+' · '+esc(now)+'</option>');}
  const word=kind==='late'?'late':'absent';
  return opts.length?'<div class="payslip-absent-add"><label><span class="visually-hidden">Add a '+word+' day</span><select data-day-pick="'+kind+'"><option value="">Add '+word+' day…</option>'+opts.reverse().join('')+'</select></label><button type="button" class="payslip-absent-add-btn" data-day-add="'+kind+'" disabled>Add</button></div>':'';};
 const groups={};list(lv.dates).forEach(x=>{(groups[x.type||'Leave']=groups[x.type||'Leave']||[]).push(day(x.date)+(num(x.days)===0.5?' (half day)':''));});
 if(list(lv.dates).length)minor.push(['Approved leave',count(lv.days,'day','days')+' · '+Object.entries(groups).map(([t,ds])=>t+': '+ds.join(', ')).join('; ')+' · excused']);
 if(list(d.holidays).length)minor.push(['Holidays',d.holidays.map(h=>day(h.date)+(h.name?' ('+h.name+')':'')+(h.upcoming?' — still to come':'')).join(', ')+' · no work, paid'+(d.holidays.some(h=>h.upcoming)?' once the day has come':'')]);
 if(list(u.dates).length)minor.push(['Undertime',u.dates.map(day).join(', ')+' · no deduction']);
 // overtime (owner's rules, 2026-10-08): only what HR approved is paid; what is still waiting is said plainly
 {const ot=d.overtime||{},hText=n=>num(n)===1?'1 hour':num(n)+' hours',each=x=>day(x.date)+' ('+num(x.hours)+' h'+(x.filed_on?', filed '+day(x.filed_on):'')+')';
  if(list(ot.approved).length)minor.push(['Overtime approved',hText(ot.approved_hours)+' · '+ot.approved.map(each).join(', ')+' · paid at 125%']);
  if(list(ot.pending).length)minor.push(['Overtime to approve',ot.pending.map(each).join(', ')+' · not paid until you approve it on the Overtime page','warn']);}
 {const paid=satOf(d).filter(x=>x.paid&&!x.upcoming);
  if(paid.length)minor.push(['Saturdays paid',paid.map(x=>day(x.date)).join(', ')+' · no work, in the basic pay']);}
 if(list(d.missing_time_in).length)minor.push(['No time in',d.missing_time_in.map(day).join(', ')+' · only a time out · counted present until you set the day’s status in Employees','warn']);
 if(num(d.before_start)>0&&d.start_date)minor.push(['Start date',day(d.start_date)+' · '+count(d.before_start,'earlier day','earlier days')+' not counted']);
 if(d.holiday_data_missing)minor.push(['Holidays','Holiday list unavailable — a holiday may show as an absence','warn']);
 return (d.rate_missing?'<p class="payslip-att-warn" role="note"><b>No daily rate set</b> — enter this employee’s salary per day below to compute deductions.</p>'+rateHtml(d):'')+
  '<div class="payslip-att-facts">'+fact('absent','Absent',num(a.days)?days(a.days):'None',dd.absent,list(a.dates).map(x=>editChip('absent',x,x.kind==='half-day'?'half day':'')),dayAdd('absent'))+
  fact('late','Late',num(l.count)?count(l.count,'time','times')+(num(l.minutes)>0?' · '+dur(l.minutes):' · no minutes deducted'):'None',dd.late,list(l.dates).map(x=>editChip('late',x,lateWhy(x))))+'</div>'+
  (minor.length?'<dl class="payslip-att-minor">'+minor.map(([t,v,w])=>'<div'+(w?' data-warn':'')+' data-tone="'+(w?'warn':/^(Saturdays paid|Approved leave|Holidays|Overtime approved)$/.test(t)?'good':'info')+'"><dt>'+t+'</dt><dd>'+esc(v)+'</dd></div>').join('')+'</dl>':'')+
  (d.rate_missing?'':rateHtml(d));
}
function periodLine(d){
 if(!d)return '';
 return '<b>'+esc(day(d.period_start)+' – '+day(d.period_end))+'</b>';
}
// the attendance check with another daily rate (Create payslips' Daily rate): absences and late priced the way the server
// does — each rule's paid minutes, rounded half-up to the centavo once — so a saved payslip matches a fresh check.
// The late follows the admin's late rule as the server does (late-rule.js, 2026-11-13): by pay = priced by the rate as
// above; a fixed amount per late minute or per late day (past the grace period) stays the same whatever the rate.
const withRate=(d,rate)=>{if(!d||rate===undefined)return d;const rc=Math.round(num(rate)*100);if(!(rc>0))return {...d,daily_rate:0,rate_missing:true};
 if(!d.rate_missing&&cents(d.daily_rate)===rc)return d;
 const half=(n,per)=>Math.floor((2*n*rc+per)/(2*per)),halves=Math.round(num(d.absent.days)*2),byPaid=new Map();
 list(d.late.dates).forEach(x=>{const paid=WorkSchedule.rulesFor(x.date).paidMinutes;byPaid.set(paid,(byPaid.get(paid)||0)+num(x.minutes));});
 const rule=d.late_rule||{},fixed=Math.round(num(rule.amount)*100);
 const ab=half(halves,2),lt=rule.mode==='per_minute'&&fixed>0?list(d.late.dates).reduce((sum,x)=>sum+num(x.minutes),0)*fixed
  :rule.mode==='per_late'&&fixed>0?list(d.late.dates).filter(x=>num(x.minutes)>0).length*fixed
  :rule.mode==='brackets'&&list(rule.brackets).length?list(d.late.dates).reduce((sum,x)=>sum+Math.round(bracketOf(rule.brackets,num(x.minutes))*100),0)
  :[...byPaid].reduce((sum,[paid,m])=>sum+half(m,paid),0);
 return {...d,daily_rate:rc/100,rate_missing:false,deductions:{...d.deductions,absent:ab/100,late:lt/100,total:(ab+lt)/100}};};
// the attendance of a cutoff as a payslip keeps it (the counts, the dates behind them, the days basic pay covers)
const breakdownOf=d=>{const u=d.undertime||{},lv=d.leave||{};let detail={period_start:d.period_start,period_end:d.period_end,absent:list(d.absent.dates),late:list(d.late.dates),undertime:list(u.dates),leave:list(lv.dates),holidays:list(d.holidays),missing_time_in:list(d.missing_time_in),present_days:num(d.present_days),saturdays:satOf(d),pay_days:payDaysOf(d)};
 if(JSON.stringify(detail).length>20000)detail={period_start:d.period_start,period_end:d.period_end,absent:detail.absent,late:detail.late,present_days:detail.present_days,saturdays:detail.saturdays,pay_days:detail.pay_days};if(JSON.stringify(detail).length>20000)detail=null;
 return {absent_days:num(d.absent.days),late_count:num(d.late.count),late_minutes:num(d.late.minutes),leave_days:num(lv.days),undertime_days:num(u.count),daily_rate:num(d.daily_rate),attendance_detail:detail};};
// Pay setup's payslip preview (owner asked 2026-10-09: "add in the pay setup the preview of the payslips"): the payslip
// one employee's pay setup gives for a payroll - the amounts of the setup form as they are typed (saved or not) with that
// cutoff's attendance - drawn exactly as the employee will see it. What it holds is what a payslip made right now would
// hold: the days so far while the cutoff is still running (state 'open'), the whole cutoff once it is over ('final').
// A cutoff with nothing counted yet is shown whole, with no late or absences ('planned'): a payslip of no days says
// nothing about the setup. expected: the take-home at the end of a running cutoff if nothing else is late or absent.
// (wholeCutoff: the attendance check as it will be once every day of the cutoff has come, with what is counted so far.)
const wholeCutoff=d=>({...d,workdays:num(d.workdays)+num(d.not_yet_counted),meal_extra:num(d.meal_extra)+num(d.not_yet_counted),not_yet_counted:0,days_to_come:0,final:true,complete:true,
 rest_days:d.rest_days?{...d.rest_days,dates:satOf(d).map(x=>{const {upcoming,...rest}=x||{};return rest;})}:d.rest_days,holidays:list(d.holidays).map(h=>{if(!h||typeof h!=='object')return h;const {upcoming,...rest}=h;return rest;})});
const fromSetup=({emp,month,period,setup,rate,det,dates})=>{
 const base=withRate(det,rate);if(!base||base.rate_missing||!(num(base.daily_rate)>0))return {reason:'rate'};
 const own=setupFor(setup,period)||{},r=num(base.daily_rate);
 // the amounts, the way a new payslip starts from the pay setup: basic pay from the days counted, the setup's allowances,
 // contributions, loans and custom items, approved overtime, the holidays that have come, and late and absences
 const amountsOf=d=>{const mine=neverPresent(d)?{}:own,v={basic:basicWorked(d)||0,allowance:0};Object.keys(allowances).forEach(k=>{v[k]=num(mine[k]);});
  for(const [key,[,hk,share]] of Object.entries(payRows)){const h=key==='overtime'?num(d.overtime&&d.overtime.approved_hours):0;v[hk]=h>0?h:null;v[key]=h>0?Math.round(Number((h*(r/8)*share*100).toPrecision(12)))/100:0;}
  const hs=list(d.holidays).filter(h=>h&&h.date&&!h.upcoming);
  for(const [type,[,dk,pk]] of Object.entries(holidayTypes)){const n=hs.filter(h=>(h.type==='regular'?'regular':'special')===type).length;v[dk]=n>0?n:null;v[pk]=Math.round(n*r*100)/100;}
  Object.keys(contrib).forEach(k=>{v[k]=num(mine[k]);v[k+'_er']=num(mine[k+'_er']);});Object.keys(loans).forEach(k=>{v[k]=mine[k]==null?null:num(mine[k]);});
  v.custom_items=mealOn(customOf(mine),d).filter(c=>c.amount>0);Object.assign(v,customSums(v.custom_items));
  v.absent_deduction=num(d.deductions.absent);v.late_deduction=num(d.deductions.late);v.other_deductions=0;v.overpayment=0;
  v.deductions=(cents(v.absent_deduction)+cents(v.late_deduction)+cents(v.custom_deduction)+Object.keys(contrib).reduce((t,k)=>t+cents(v[k]),0)+Object.keys(loans).reduce((t,k)=>t+(v[k]==null?0:cents(v[k])),0))/100;return v;};
 const open=stillOpen(base),counted=payDaysOf(base)+num(base.absent&&base.absent.days)+list(base.holidays).filter(h=>h&&!h.upcoming).length,planned=open&&counted===0;
 const d=planned?wholeCutoff(base):base,v=amountsOf(d),doc={...v,...breakdownOf(d),month,period,notes:'',has_breakdown:true};doc.attendance_detail=openDetail(doc.attendance_detail,doc,d);
 const html=o=>slipDoc(doc,emp,dates,{...o,sign:''});
 return {html:html({preview:true}),full:()=>html({}),net:net(v),off:neverPresent(d),state:planned?'planned':open?'open':'final',days:payDaysOf(d),daysFull:num(base.pay_days_full)||payDaysOf(wholeCutoff(base)),daysText:payDaysText(d),
  start:base.period_start||null,end:base.period_end||null,expected:open&&!planned?net(amountsOf(wholeCutoff(base))):null};};
window.PayslipPreview={fromSetup,net:p=>net(p||{}),fullView:(html,label,from)=>openSlipWindow(html,label,from),lines:(p,dates)=>slipLines(p||{},dates),hired:raw=>hireDay(raw)};
// opts.alone (Pay setup's Manual tab) no longer changes anything: since 2026-11-09 every payslip editor has the Custom
// items step with "+ Add custom item" (owner: "in the edit payslip the custom item is not included add it also") and none
// has "Apply to others".
// The editor's editing side on a computer (owner asked 2026-10-19: like Pay setup's form): steps on top - Attendance,
// Earnings, Deductions, Custom items, Note - that stay while it scrolls and mark the part in view (a step pressed jumps to
// its part - only this side scrolls, never the window - and keeps the mark until the admin scrolls by hand); "Unsaved changes" beside Save once the admin types or
// ticks something (what attendance fills in does not count). payslip-editor-form.css draws them; phones leave them out.
const editorSteps=(dialog,form)=>{
 const main=form.querySelector('.payslip-main');if(!main||main.querySelector('.pse-steps'))return;
 const PARTS=[['att','Attendance','.payslip-att'],['earn','Earnings','.payslip-section-label:not(.payslip-deductions-label, .payslip-contrib-label, .payslip-loans-label, .payslip-custom-label)'],['ded','Deductions','.payslip-deductions-label, .payslip-contrib-label, .payslip-loans-label'],['custom','Custom items','.payslip-custom-label'],['note','Note','.payslip-note']];
 const parts=PARTS.filter(([,,sel])=>main.querySelector(sel)),nav=document.createElement('nav');
 nav.className='pse-steps';nav.setAttribute('aria-label','Parts of the payslip');
 nav.innerHTML=parts.map(([key,label],i)=>'<button type="button" data-pse-step="'+key+'"><i aria-hidden="true">'+(i+1)+'</i><span>'+label+'</span></button>').join('');
 main.prepend(nav);
 let jumped='';
 const top=el=>el.getBoundingClientRect().top,anchors=()=>parts.flatMap(([key,,sel])=>[...main.querySelectorAll(sel)].filter(el=>el.getClientRects().length).map(el=>[key,el])).sort((a,b)=>top(a[1])-top(b[1]));
 const mark=()=>{const line=nav.getBoundingClientRect().bottom+24,list=anchors();let current=list.length?list[0][0]:'';list.forEach(([key,el])=>{if(top(el)<=line)current=key;});
  if(jumped)current=jumped;else if(list.length&&main.scrollTop>0&&main.scrollTop+main.clientHeight>=main.scrollHeight-4)current=list[list.length-1][0];
  nav.querySelectorAll('[data-pse-step]').forEach(b=>{const on=b.dataset.pseStep===current;b.classList.toggle('is-current',on);if(on)b.setAttribute('aria-current','step');else b.removeAttribute('aria-current');});};
 nav.addEventListener('click',e=>{const b=e.target.closest('[data-pse-step]'),first=b&&anchors().find(([key])=>key===b.dataset.pseStep);if(!first)return;jumped=b.dataset.pseStep;main.scrollTo({top:Math.max(0,main.scrollTop+top(first[1])-nav.getBoundingClientRect().bottom-12),behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});mark();});
 main.addEventListener('scroll',mark,{passive:true});
 ['wheel','touchstart','mousedown','keydown'].forEach(type=>main.addEventListener(type,e=>{if(!nav.contains(e.target))jumped='';},{passive:true}));
 mark();
 const foot=dialog.querySelector('.payslip-editor-footer');
 if(foot&&!foot.querySelector('.payslip-unsaved')){const note=document.createElement('span');note.className='payslip-unsaved';note.setAttribute('aria-live','polite');note.textContent='Unsaved changes';foot.insertBefore(note,foot.querySelector('.payslip-cancel'));}
 const changed=e=>{if(e.isTrusted)dialog.dataset.dirty='1';};form.addEventListener('input',changed);form.addEventListener('change',changed);
};
// Phones (owner 2026-11-03, a picture of the editor on a phone: "redesign this on the admin mobile version make it more
// modern and professional and easy to understand it and have a impact on it"; chose "Net pay hero + folding parts", built
// in two parts - this is the first): a Net pay card at the top of the form that follows every change - the take-home pay,
// a take-home / deductions bar, and the earnings and deductions behind it; red when the deductions are more than the
// earnings. payslip-editor-phone.css shows it on phones only (computers have the preview and Net pay at the side).
const pseHeroHtml='<section class="pse-hero" aria-label="Net pay"><span class="pse-hero-eyebrow">Net pay</span><output class="pse-hero-net" aria-live="polite">—</output>'
 +'<div class="pse-hero-bar" aria-hidden="true"><i data-k="take"></i><i data-k="ded"></i></div><p class="pse-hero-split"></p>'
 +'<dl class="pse-hero-stats"><div><dt>Earnings</dt><dd data-pse="gross">—</dd></div><div><dt>Deductions</dt><dd data-pse="ded">—</dd></div></dl></section>';
const pseHero=(form,v,t)=>{const hero=form.querySelector('.pse-hero');if(!hero)return;
 const gross=earnKeys.reduce((s,k)=>s+cents(v[k]),0)/100,take=net({...v,deductions:t}),dedPct=gross>0?Math.min(100,Math.max(0,t/gross*100)):0,keepPct=take>=0&&gross>0?100-dedPct:0;
 // (the amount gives a small bump when it changes, not when the form opens)
 const out=hero.querySelector('.pse-hero-net'),text=(take<0?'−':'')+money(Math.abs(take));if(out.textContent!==text){out.textContent=text;if(hero.dataset.ready){out.classList.remove('is-bump');void out.offsetWidth;out.classList.add('is-bump');}}hero.dataset.ready='1';
 hero.dataset.state=take<0?'negative':gross>0?'':'empty';
 hero.querySelector('[data-k="take"]').style.width=keepPct.toFixed(2)+'%';hero.querySelector('[data-k="ded"]').style.width=(gross>0?(take<0?100:dedPct):0).toFixed(2)+'%';
 hero.querySelector('.pse-hero-split').innerHTML=gross>0?(take<0?'<span data-k="ded">Deductions are more than the earnings</span>':'<span data-k="take">Take-home '+Math.round(keepPct)+'%</span><span data-k="ded">Deductions '+Math.round(dedPct)+'%</span>'):'<span>No earnings on this payslip yet</span>';
 hero.querySelector('[data-pse="gross"]').textContent=money(gross);hero.querySelector('[data-pse="ded"]').textContent=(cents(t)?'−':'')+money(t);};
// Part 2 (owner 2026-11-03, "Build part 2"): on phones each part of the form is a card - an icon, its name, what is in it
// (its amount; the attendance's absences and lates; whether a note is written) and a chevron; a tap folds or opens it.
// A part with money in it starts open (the attendance always, the note when written); one at ₱0 starts folded and opens
// by itself when money comes into it, until the admin folds or opens it by hand. The parts are not wrapped, so computers
// keep their layout: a head (.psf-head) goes before each part, the part's own elements carry data-psf (its first card
// data-psf-top, and data-psf-shut while folded). payslip-editor-phone.css draws it on phones; computers hide the heads.
const PSF={att:['Attendance','<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="m9 15 2 2 4-4"/>'],
 earn:['Earnings','<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><circle cx="12" cy="12" r="2.6"/><path d="M6 9.5v5M18 9.5v5"/>'],
 allow:['Allowances','<rect x="3.5" y="8" width="17" height="4" rx="1"/><path d="M5 12v8h14v-8M12 8v12"/><path d="M12 8C10.2 4.4 6.5 4.4 6.5 6.8 6.5 8 9 8 12 8zm0 0c1.8-3.6 5.5-3.6 5.5-1.2C17.5 8 15 8 12 8z"/>'],
 hours:['Overtime','<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'],
 hol:['Holiday pay','<path d="m12 3.5 2.5 5.1 5.6.8-4 3.9.9 5.6-5-2.6-5 2.6.9-5.6-4-3.9 5.6-.8z"/>'],
 ded:['Deductions','<circle cx="12" cy="12" r="8.5"/><path d="M8 12h8"/>'],
 contrib:['Contributions','<path d="M3.5 9.5 12 4l8.5 5.5"/><path d="M5.5 10v7M10 10v7M14 10v7M18.5 10v7M3.5 20h17"/>'],
 loans:['Loans & advances','<rect x="2.5" y="5.5" width="19" height="13" rx="2.5"/><path d="M2.5 10h19M6.5 15h4"/>'],
 custom:['Custom items','<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>'],
 note:['Note to employee','<path d="M4 5.5h16v10H9l-5 4z"/>']};
const psfKey=el=>el.matches('.payslip-att')?'att':el.matches('.payslip-note')?'note':!el.matches('.payslip-section-label')?'':el.matches('.payslip-allow-label')?'allow':el.matches('.payslip-hours-label')?'hours':el.matches('.payslip-holiday-label')?'hol':el.matches('.payslip-deductions-label')?'ded':el.matches('.payslip-contrib-label')?'contrib':el.matches('.payslip-loans-label')?'loans':el.matches('.payslip-custom-label')?'custom':'earn';
const psfOpen=(main,key,on)=>{const head=main.querySelector('[data-psf-head="'+key+'"]');if(!head)return;head.setAttribute('aria-expanded',String(on));main.querySelectorAll('[data-psf="'+key+'"]').forEach(el=>el.toggleAttribute('data-psf-shut',!on));};
const psfSetup=form=>{const main=form.querySelector('.payslip-main');if(!main||main.querySelector('.psf-head'))return;let key='';
 [...main.children].forEach(el=>{const k=psfKey(el);
  if(k){key=k;const head=document.createElement('button');head.type='button';head.className='psf-head';head.dataset.psfHead=k;head.setAttribute('aria-expanded','true');
   head.innerHTML='<i class="psf-ico" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'+PSF[k][1]+'</svg></i><b class="psf-name">'+esc(PSF[k][0])+'</b><output class="psf-sum"></output><i class="psf-chev" aria-hidden="true"></i>';
   el.before(head);}
  else if(el.matches('.payslip-total-deductions, .payslip-remove, .pse-hero, .pse-steps'))key='';
  // (each part's own elements; its first card, not counting a notice, joins the head)
  if(key&&!el.matches('.payslip-section-label')){el.dataset.psf=key;if(!el.matches('.payslip-notice')&&!main.querySelector('[data-psf-top][data-psf="'+key+'"]'))el.dataset.psfTop='';}});
 main.addEventListener('click',e=>{const head=e.target.closest('.psf-head');if(!head)return;head.dataset.psfUser='1';psfOpen(main,head.dataset.psfHead,head.getAttribute('aria-expanded')!=='true');});
 // (a field the browser finds wrong in a folded part: its part opens, so the field can be seen)
 form.addEventListener('invalid',e=>{const el=e.target&&e.target.closest&&e.target.closest('[data-psf-shut]');if(el)psfOpen(main,el.dataset.psf,true);},true);};
// what each head says, and the parts that open by themselves; v = the amounts on screen, det = the attendance check
const psfSync=(form,v,det)=>{const main=form.querySelector('.payslip-main');if(!main)return;const sum=keys=>keys.reduce((s,k)=>s+cents(v[k]),0)/100;
 const notes=((form.elements.notes||{}).value||'').trim();
 const said={earn:[sum(Object.keys(earn)),''],allow:[sum([...Object.keys(allowances),...Object.keys(oldAllowance)]),''],hours:[sum(Object.keys(hourPay)),''],hol:[sum(['holiday_regular_pay','holiday_special_pay']),''],
  ded:[sum([...Object.keys(ded),...Object.keys(adj)]),'−'],contrib:[sum(Object.keys(contrib)),'−'],loans:[sum(Object.keys(loans)),'−']};
 main.querySelectorAll('.psf-head').forEach(head=>{const k=head.dataset.psfHead,out=head.querySelector('.psf-sum');let text='',has=false,zero=false;
  if(k==='att'){has=true;const a=det?num(det.absent&&det.absent.days):0,l=det?num(det.late&&det.late.count):0;text=!det?'Checking…':(a?days(a)+' absent':'No absences')+(l?' · '+count(l,'late','lates'):'');}
  else if(k==='note'){has=!!notes;text=notes?'Written':'None';zero=!notes;}
  else if(k==='custom'){const p=cents(v.custom_pay)/100,d=cents(v.custom_deduction)/100;has=p>0||d>0;zero=!has;text=has?[p?'+'+money(p):'',d?'−'+money(d):''].filter(Boolean).join(' · '):money(0);head.dataset.tone=d&&!p?'minus':'';}
  else{const [n,sign]=said[k]||[0,''];has=n>0;zero=!has;text=has?sign+money(n):money(0);head.dataset.tone=sign?'minus':'';}
  out.textContent=text;out.toggleAttribute('data-zero',zero);
  if(!head.dataset.psfInit){head.dataset.psfInit='1';psfOpen(main,k,has);}else if(has&&!head.dataset.psfUser&&head.getAttribute('aria-expanded')!=='true')psfOpen(main,k,true);});};
window.openPayslipEditor=async(id,name,month,period,opts)=>{
 const dialog=document.createElement('dialog');dialog.className='leave-request-dialog payslip-dialog payslip-editor-dialog';dialog.setAttribute('aria-labelledby','payslipEditorTitle');dialog.innerHTML='<div class="payslip-editor-head"><button type="button" class="leave-dialog-close" aria-label="Close">×</button><small class="payroll-eyebrow">EMPLOYEE PAYSLIP</small><h3 id="payslipEditorTitle">'+(period===1?'First':'Second')+' pay period</h3><p>'+esc(name)+' <span>· '+esc(monthName(month))+'</span></p></div><div class="payslip-body">Loading saved payslip…</div>';document.body.append(dialog);
 const closeEditor=()=>{
   if(dialog.classList.contains('payslip-closing'))return;
   if(window.matchMedia('(prefers-reduced-motion: reduce)').matches){dialog.close();return;}
   dialog.classList.add('payslip-closing');
   const finish=()=>{if(dialog.open)dialog.close();};
   dialog.addEventListener('animationend',event=>{if(event.target===dialog && event.animationName==='payslipDialogExit')finish();});
   setTimeout(finish,260);
 };
 dialog.querySelector('button').onclick=closeEditor;
 dialog.addEventListener('cancel',event=>{event.preventDefault();closeEditor();});
 dialog.onclose=()=>dialog.remove();dialog.showModal();
 // The saved slip and the attendance detection load in parallel. The form opens as soon as the slip is in (detection gets a short head start so a normal open
 // doesn't flicker); a slow detection fills the panel when it answers and gives up after 8 s. The editor still works (manual amounts) when detection fails.
 const detectUrl='/api/payslips/detect?employee_id='+encodeURIComponent(id)+'&month='+encodeURIComponent(month)+'&period='+encodeURIComponent(period);
 const detect=()=>{const ac=new AbortController(),timer=setTimeout(()=>ac.abort(),8000);return request(detectUrl,{cache:'no-store',signal:ac.signal}).then(d=>{if(!d||typeof d!=='object'||!d.deductions||typeof d.deductions!=='object')throw Error('No attendance data came back');['absent','late','undertime','leave'].forEach(k=>{if(!d[k]||typeof d[k]!=='object')d[k]={};});return d;}).catch(e=>{throw Error(ac.signal.aborted?'Attendance is taking too long to answer':e&&e.name==='Error'&&e.message?e.message:'Attendance could not be reached');}).finally(()=>clearTimeout(timer));};
 const settle=p=>p.then(d=>({d}),e=>({e:e.message})),detP=settle(detect());
 // the employee's SSS, PhilHealth, TIN and Pag-IBIG numbers for the preview (from their account; null until they arrive)
 let govIds=null;const idsP=fetch('/api/employees/'+encodeURIComponent(id),{cache:'no-store'}).then(r=>r.ok?r.json():null).catch(()=>null);
 try{let [rows,setups]=await Promise.all([request('/api/payslips?employee_id='+encodeURIComponent(id)),fetch('/api/pay-setup?employee_id='+encodeURIComponent(id),{cache:'no-store'}).then(r=>r.ok?r.json():[]).catch(()=>[])]);if(!dialog.isConnected)return;const early=await Promise.race([detP,new Promise(r=>setTimeout(r,1500,null))]);if(!dialog.isConnected)return;
 // an open payslip (made before its cutoff was over) follows attendance: it is brought up to date first, so what is shown is what it holds
 if(rows.some(p=>p.month===month&&p.period===period&&p.attendance_detail&&p.attendance_detail.open===true)){await fetch('/api/payslips/follow/run',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}).catch(()=>{});rows=await request('/api/payslips?employee_id='+encodeURIComponent(id));if(!dialog.isConnected)return;}
 const saved=rows.find(p=>p.month===month&&p.period===period);
 // a new payslip starts from the employee's pay setup (allowances, contributions, loans); a saved one is as saved
 const setup=Array.isArray(setups)&&setups[0]||null;
 // A new payslip filled from the pay setup waits for the attendance check: an employee who was not present on any day of
 // the cutoff takes nothing from the pay setup (owner's rule, 2026-10-13), and that has to be known before the form is
 // filled. (The check gives up by itself after 8 s; the payslip then starts from the pay setup, as before.)
 const known=early||(!saved&&setup?await detP:null);if(!dialog.isConnected)return;
 const itemsOff=!saved&&!!setup&&!!(known&&known.d)&&neverPresent(known.d);
 const fromSetup=!saved&&setup?setupFor(itemsOff?{...setup,items:{},custom:[]}:setup,period):null;
 let slip=saved||{basic:0,allowance:0,overtime:0,deductions:0,notes:'',...(fromSetup||{})},det=null,detError=null;
 // (a new payslip's Meal: its amount a day × the days worked so far)
 if(!saved&&slip.custom_items)slip.custom_items=mealOn(slip.custom_items,known&&known.d);
 let legacy=!!saved&&!saved.has_breakdown;const auto=k=>det?num(det.deductions[ded[k][1]]):0;
 // src: whether each amount goes out with today's detected counts (new or legacy slip, a saved breakdown that still matches, or after Refresh / "Use this") or with the counts it was saved with
 const src={absent:false,late:false},touched=new Set(),busy={detect:false,save:false};
 // Per component: do the saved counts (or the saved daily rate) differ from today's detection? Undertime and leave carry no money, so they never count as a change.
 const diff=()=>{if(!det||!slip.has_breakdown)return {absent:false,late:false,rate:false};const d=(k,v)=>has(slip[k])&&cents(slip[k])!==cents(v),rate=d('daily_rate',det.daily_rate);return {absent:rate||d('absent_days',det.absent.days),late:rate||d('late_count',det.late.count)||d('late_minutes',det.late.minutes),rate};};
 const adopt=()=>{if(!slip.has_breakdown){src.absent=src.late=true;return;}const df=diff();src.absent=!df.absent&&has(slip.absent_days);src.late=!df.late&&has(slip.late_count);};
 if(known){det=known.d||null;detError=known.e||null;if(det)adopt();}
 // Starting amounts: a saved breakdown as saved; a legacy slip keeps its old total under Other; a new slip starts from attendance with Other at 0
 const start=slip.has_breakdown?{absent_deduction:num(slip.absent_deduction),late_deduction:num(slip.late_deduction),other_deductions:num(slip.other_deductions)}:{absent_deduction:auto('absent_deduction'),late_deduction:auto('late_deduction'),other_deductions:legacy?num(slip.deductions):0};
 // Other deductions and Other allowance are no longer offered: each shows only on a payslip that already has an amount in
 // it (an older payslip's earlier total lands in Other deductions), so that money is seen and can be cleared
 const dedRows=Object.fromEntries(Object.entries(ded).filter(([k])=>k!=='other_deductions'||start.other_deductions>0));
 const allowRows={...allowances,...(num(slip.allowance)>0?oldAllowance:{})};
 // the employee's custom items: a new payslip has the pay setup's, a saved one its own. Each amount can be changed here
 // (0 leaves the item off this payslip); items are added and named in the pay setup. A saved payslip also lists the
 // setup's items it does not have (added to the setup later, say) at 0, with the setup's amount offered beside the name.
 const customRows=customOf(slip);
 // the Meal paid per day (owner, 2026-11-09 - part 2): Refresh from attendance - and removing or adding a day - counts its
 // days again, while its amount is still theirs (one typed over by hand stays). Never present: no meal. Returns what moved.
 const mealRecount=()=>{if(!det)return [];const n=neverPresent(det)?0:mealDays(det),moved=[];
  customRows.forEach((c,i)=>{if(!(c.per_day>0))return;const field=form.elements['custom_'+i];if(!field)return;const was=Math.round(Math.max(0,Number(field.value)||0)*100)/100;
   if(cents(was)!==Math.round(Number((c.per_day*num(c.days)*100).toPrecision(15))))return;
   const amount=Math.round(Number((c.per_day*n*100).toPrecision(15)))/100;c.days=n;const tag=field.closest('.payslip-field')&&field.closest('.payslip-field').querySelector('.payslip-custom-meal');if(tag)tag.textContent=mealNote(c);
   if(cents(amount)!==cents(was)){field.value=amount.toFixed(2);moved.push(c.name+' '+money(was)+' → '+money(amount));}});
  return moved;};
 if(saved&&setup)customOf(setupFor(setup,period)||{}).forEach(c=>{if(!customRows.some(x=>x.kind===c.kind&&x.name.toLowerCase()===c.name.toLowerCase()))customRows.push({name:c.name,kind:c.kind,amount:0,offer:c.amount,offerDay:c.per_day>0});});
 // (never present: the pay setup's custom items are not on the payslip, but each is offered at 0 with its amount beside it)
 if(itemsOff)customOf(setupFor(setup,period)||{}).forEach(c=>{customRows.push({name:c.name,kind:c.kind,amount:0,offer:c.amount,offerDay:c.per_day>0});});
 // (a custom item that is not one of the pay setup's was added on this payslip itself)
 {const own=new Set(list(setup&&setup.custom).map(c=>String(c&&c.name||'').replace(/\s+/g,' ').trim().toLowerCase()));customRows.forEach(c=>{c.here=!own.has(c.name.toLowerCase());});}
 dialog.querySelector('.payslip-body').innerHTML='<form><div class="payslip-form-content"><div class="payslip-main">'+pseHeroHtml+
  '<section class="payslip-att" aria-labelledby="payslipAttTitle"><header class="payslip-att-head"><span class="payslip-att-ico" aria-hidden="true">'+attIcon+'</span><div><h4 id="payslipAttTitle">Attendance this period</h4><p class="payslip-att-period"></p></div><button type="button" class="payslip-refresh" data-refresh-attendance>'+refreshIcon+'<span>Refresh from attendance</span></button></header>'+
  '<p class="payslip-notice" data-notice="stale" hidden></p><p class="payslip-att-status" role="status"></p><div class="payslip-att-body"></div></section>'+
   ''+
  '<div class="payslip-section-label">Earnings</div><div class="payslip-amount-grid payslip-amount-grid-1">'+Object.entries(earn).map(([key,label])=>amountField(key,label,num(slip[key]).toFixed(2),key==='basic')).join('')+'</div>'+
  '<div class="payslip-section-label payslip-allow-label">Allowances</div><div class="payslip-loans payslip-allowances'+(Object.keys(allowRows).length===2?' payslip-allowances-2':'')+'">'+Object.entries(allowRows).map(([key,label])=>loanField(key,label,num(slip[key]).toFixed(2),num(slip[key])>0)).join('')+'</div>'+
  '<div class="payslip-section-label payslip-hours-label">Overtime &amp; extra hours</div><div class="payslip-hours">'+Object.entries(hourPay).map(([key,item])=>hourField(key,item,num(slip[key]).toFixed(2),has(slip[item[1]])?String(num(slip[item[1]])):'')).join('')+'</div>'+
  '<div class="payslip-section-label payslip-holiday-label">Holiday pay</div><div class="payslip-hours payslip-holidays"><div class="payslip-hol-list" data-holidays></div>'+
   '<div class="payslip-hol-inputs">'+Object.entries(holidayTypes).map(([type,[label,,pk]])=>'<label class="payslip-hol-input" data-type="'+type+'"><span>'+label+' pay<span class="payslip-auto-badge" hidden></span></span><span class="payslip-currency-input"><span aria-hidden="true">₱</span><input type="number" min="0" max="99999999" step="0.01" inputmode="decimal" name="'+pk+'" value="'+num(slip[pk]).toFixed(2)+'"></span></label>').join('')+'</div>'+
   '<p class="payslip-hour-hint payslip-hol-hint" hidden></p><div class="payslip-hol-total" data-hol-total><span>Holiday pay <small></small></span><output aria-live="polite"></output></div></div>'+
  '<div class="payslip-section-label payslip-deductions-label">Deductions</div><p class="payslip-notice" data-notice="legacy" hidden></p>'+
  '<div class="payslip-amount-grid '+(Object.keys(dedRows).length+Object.keys(adj).length===4?'payslip-amount-grid-4':'payslip-amount-grid-3')+'">'+Object.entries(dedRows).map(([key,[label,kind]])=>amountField(key,label,start[key].toFixed(2),!!kind)).join('')+Object.entries(adj).map(([key,label])=>amountField(key,label,num(slip[key]).toFixed(2),false)).join('')+'</div>'+
  '<div class="payslip-section-label payslip-contrib-label">Government contributions</div><div class="payslip-hours payslip-contribs"><div class="payslip-contrib-cols" aria-hidden="true"><span></span><span>Employee <small>Deducted</small></span><span>Company <small>Not deducted</small></span></div>'+
   Object.entries(contrib).map(([key,label])=>contribField(key,label,num(slip[key]).toFixed(2),(has(slip[key+'_er'])?num(slip[key+'_er']):erOf(key,slip[key])).toFixed(2))).join('')+
   '<div class="payslip-er-total"><span>Company contributions</span><output aria-live="polite"></output></div></div>'+
  '<div class="payslip-section-label payslip-loans-label">Loans &amp; advances</div><div class="payslip-loans">'+Object.entries(loans).map(([key,label])=>loanField(key,label,num(slip[key]).toFixed(2),has(slip[key]))).join('')+'</div>'+
  // Custom items: the pay setup's (an amount each) and "+ Add custom item" for an item of this payslip only - on every
  // payslip, however the editor was opened (Edit payslip, Update it, Pay setup's Manual / Create now; 2026-11-09)
  ('<div class="payslip-section-label payslip-custom-label">Custom items</div>'+
   (customRows.length?'<div class="payslip-amount-grid payslip-amount-grid-3 payslip-customs">'+customRows.map((c,i)=>amountField('custom_'+i,esc(c.name)+' <small class="payslip-custom-kind" data-kind="'+c.kind+'">'+(c.kind==='add'?'Added to pay':'Deducted')+'</small>'+(c.per_day>0?' <small class="payslip-custom-meal">'+esc(mealNote(c)||money(c.per_day)+' a day')+'</small>':'')+(c.here?' <small class="payslip-custom-here">This payslip only</small>':'')+(c.offer?' <small class="payslip-custom-offer">Pay setup: '+money(c.offer)+(c.offerDay?' a day':'')+'</small>':''),c.amount.toFixed(2),false)).join('')+'</div>':'')+
   '<div class="payslip-cadd"><div class="payslip-cadd-list" data-cadd-list></div><button type="button" class="payslip-cadd-btn" data-cadd-add><span aria-hidden="true">+</span><b>Add custom item</b></button></div>')+
  '<div class="payslip-total-deductions"><span>Total deductions</span><output aria-live="polite"></output></div>'+
  '<label class="leave-admin-reply payslip-note"><span>Note to employee <small>Optional</small></span><textarea rows="3" placeholder="Add a note about this payslip…" name="notes" maxlength="2000">'+esc(slip.notes)+'</textarea></label>'+
   '<div class="payslip-remove" data-remove-box hidden><button type="button" class="payslip-remove-btn" data-remove-slip>'+trashIcon+'<span>Remove this payslip</span></button><small>Made by mistake, or with the wrong amounts? Remove it, then create it again.</small></div></div><aside class="payslip-side" aria-label="Payslip summary">'+
  '<section class="payslip-preview" aria-label="Payslip preview"><p class="payslip-preview-label"><span>What '+esc(name)+' will see</span><button type="button" class="pp-full-open" data-pp-full>Full view</button></p><div class="pp-live ep-doc-host"></div></section><div class="payslip-net-total"><div><span>Net pay</span><small>Earnings minus deductions</small></div><output aria-live="polite"></output></div>'+
  '</aside></div><div class="payslip-editor-footer">'+'<p class="payslip-feedback" role="status"></p><button type="button" class="payslip-cancel">Cancel</button><button type="button" class="payslip-preview-toggle" aria-pressed="false">Preview</button><button type="submit">Save payslip</button></div></form>';
 dialog.querySelector('.payslip-cancel').onclick=closeEditor;
 const form=dialog.querySelector('form'),$=s=>form.querySelector(s),notice=k=>$('[data-notice="'+k+'"]'),clearFeedback=()=>{$('.payslip-feedback').textContent='';};editorSteps(dialog,form);psfSetup(form);
 // hours / days: null when left empty (nothing entered); an unticked allowance is 0
 // Holidays: this period's holidays (from attendance) with a tick each. A new payslip ticks them all; a saved one ticks as
 // many of each type as it was saved with. Until attendance answers (or if it can't), the saved holiday pay stands.
 const holTick=new Map();let holReady=false;
 const holList=()=>list(det&&det.holidays).filter(h=>h&&!h.upcoming&&/^\d{4}-\d{2}-\d{2}$/.test(h.date)).map(h=>({...h,type:h.type==='regular'?'regular':'special'}));
 const holRate=()=>det&&!det.rate_missing&&num(det.daily_rate)>0?num(det.daily_rate):0;
 const holInit=()=>{if(holReady||!det)return;holReady=true;const hs=holList();for(const [type,[,dk]] of Object.entries(holidayTypes)){const keep=has(slip[dk])?num(slip[dk]):saved?0:null;hs.filter(h=>h.type===type).forEach((h,i)=>holTick.set(h.date,keep==null||i<keep));}};
 // worked out per type: the ticked holidays × the daily rate (null until attendance gives the holidays)
 const holWorked=()=>{if(!det)return null;holInit();const hs=holList(),rate=holRate(),out={};for(const [type] of Object.entries(holidayTypes)){const of=hs.filter(h=>h.type===type),n=of.filter(h=>holTick.get(h.date)).length;out[type]={count:of.length,days:of.length?n:null,pay:rate?Math.round(n*rate*100)/100:null};}return out;};
 // the amount boxes follow the worked-out pay (holAuto) until the admin types an amount of their own; with no holidays in
 // the period they keep whatever is typed (holiday pay entered by hand). null = not decided yet (attendance not in).
 const holAuto={regular:null,special:null};
 const applyHolidays=()=>{const w=holWorked();if(!w)return;for(const [type,[,dk,pk]] of Object.entries(holidayTypes)){const input=form.elements[pk],c=w[type].pay;if(c==null||!w[type].count)continue;
  if(holAuto[type]===null)holAuto[type]=cents(input.value)===cents(c)||(cents(input.value)===0&&!has(slip[dk]));if(holAuto[type]&&cents(input.value)!==cents(c))input.value=c.toFixed(2);}};
 const holidayValues=()=>{const w=holWorked(),out={};for(const [type,[,dk,pk]] of Object.entries(holidayTypes)){out[pk]=Math.round(Math.max(0,Number(form.elements[pk].value)||0)*100)/100;out[dk]=w?w[type].days:(has(slip[dk])?num(slip[dk]):null);}
  out.paid_holidays=w?holList().filter(h=>holTick.get(h.date)).map(h=>h.date):null;return out;};
 // Custom items added on this payslip (owner asked 2026-10-12 for Pay setup's Manual tab; every payslip since 2026-11-09): each
 // "+ Add custom item" row is a name, Added or Deducted, and an amount, for this payslip only. A row with no amount is
 // simply not used; one with an amount needs a name, and a name can be used once on a payslip.
 const CADD_MAX=10,caddRoom=()=>Math.max(0,Math.min(CADD_MAX,20-customRows.length));let caddSeq=0;
 const caddRowHtml=()=>{const n=++caddSeq;return '<div class="payslip-cadd-row" data-cadd="'+n+'" data-kind="add"><button type="button" class="payslip-cadd-x" data-cadd-x aria-label="Remove this custom item" title="Remove">×</button>'+
  '<label class="payslip-cadd-name"><span class="visually-hidden">Name of the custom item</span><input type="text" name="cadd_name_'+n+'" maxlength="40" placeholder="Name, e.g. Rice allowance" autocomplete="off"></label>'+
  '<span class="payslip-cadd-kind" role="radiogroup" aria-label="Added to the pay or deducted">'+[['add','Added'],['deduct','Deducted']].map(([value,label])=>'<label><input type="radio" name="cadd_kind_'+n+'" value="'+value+'"'+(value==='add'?' checked':'')+'><span>'+label+'</span></label>').join('')+'</span>'+
  '<label class="payslip-cadd-amount"><span class="visually-hidden">Custom item amount</span><span class="payslip-currency-input"><span aria-hidden="true">₱</span><input type="number" min="0" max="99999999" step="0.01" inputmode="decimal" placeholder="0.00" name="cadd_amount_'+n+'"></span></label></div>';};
 const caddRead=row=>{const n=row.dataset.cadd,raw=form.elements['cadd_amount_'+n].value;return {row,raw,name:form.elements['cadd_name_'+n].value.replace(/\s+/g,' ').trim(),kind:(form.querySelector('[name="cadd_kind_'+n+'"]:checked')||{}).value==='deduct'?'deduct':'add',amount:Math.round(Math.max(0,Number(raw)||0)*100)/100};};
 const caddRows=()=>[...form.querySelectorAll('.payslip-cadd-row')].map(caddRead);
 // what is wrong with the added rows, in words ('' when nothing is); the rows at fault are marked
 const caddError=()=>{const taken=new Set(customRows.map(c=>c.name.toLowerCase()));let message='';
  caddRows().forEach(x=>{let bad='';
   if(x.raw!==''&&!(Number(x.raw)>=0&&Number(x.raw)<=99999999))bad='Each custom item’s amount must be from ₱0 to ₱99,999,999.';
   else if(x.amount>0&&!x.name)bad='Give each custom item a name.';
   else if(x.name&&taken.has(x.name.toLowerCase()))bad='Two custom items are both named “'+x.name+'”. Give each its own name.';
   if(x.name)taken.add(x.name.toLowerCase());x.row.classList.toggle('is-bad',!!bad);message=message||bad;});return message;};
 const caddNow=()=>{const taken=new Set(customRows.map(c=>c.name.toLowerCase()));return caddRows().filter(x=>{if(!x.name||!(x.amount>0)||taken.has(x.name.toLowerCase()))return false;taken.add(x.name.toLowerCase());return true;}).map(x=>({name:x.name,kind:x.kind,amount:x.amount}));};
 const caddSync=()=>{const add=form.querySelector('[data-cadd-add]');if(!add)return;const room=caddRoom(),n=form.querySelectorAll('.payslip-cadd-row').length;add.disabled=n>=room;add.querySelector('b').textContent=n>=room?(room?room+' added here at most':'No room for another custom item'):n?'Add another custom item':'Add custom item';};
 // (a Meal keeps its amount a day and its days while its amount is still theirs; an amount typed over it is just an amount)
 const customNow=()=>[...customRows.map((c,i)=>{const amount=Math.round(Math.max(0,Number(form.elements['custom_'+i].value)||0)*100)/100;return {name:c.name,kind:c.kind,amount,...(c.per_day>0&&c.days>=0&&cents(amount)===Math.round(Number((c.per_day*c.days*100).toPrecision(15)))?{per_day:c.per_day,days:c.days}:{})};}).filter(c=>c.amount>0),...caddNow()];
 const amounts=()=>{const items=customNow();return {...baseAmounts(),custom_items:items,...customSums(items)};};
 const baseAmounts=()=>Object.fromEntries([...[...Object.keys(earn),...Object.keys(payRows),...Object.keys(ded),...Object.keys(adj),...Object.keys(contrib)].map(k=>[k,form.elements[k]?Number(form.elements[k].value):0]),...Object.values(payRows).map(([,hk])=>[hk,form.elements[hk].value===''?null:Number(form.elements[hk].value)]),...Object.keys({...allowances,...oldAllowance}).map(k=>[k,form.elements[k+'_on']&&form.elements[k+'_on'].checked?Number(form.elements[k].value)||0:0]),...Object.keys(loans).map(k=>[k,form.elements[k+'_on'].checked?Number(form.elements[k].value):null]),...Object.keys(contrib).map(k=>[k+'_er',Number(form.elements[k+'_er'].value)||0]),...Object.entries(holidayValues())]);
 const total=v=>(cents(v.absent_deduction)+cents(v.late_deduction)+cents(v.other_deductions)+cents(v.overpayment)+cents(v.custom_deduction)+Object.keys(contrib).reduce((sum,k)=>sum+cents(v[k]),0)+Object.keys(loans).reduce((sum,k)=>sum+(v[k]==null?0:cents(v[k])),0))/100;
 // Hours → pay. The pay follows its hours (autoPay true) until the admin types an amount of their own; a saved amount that
 // differs from what its hours work out to now (another rate, or a slip saved before hours were entered) is kept, with the
 // worked-out amount offered as "Use this". null = not decided yet (no daily rate known until attendance answers).
 const autoPay=Object.fromEntries(Object.keys(payRows).map(k=>[k,cents(slip[k])===0?true:null]));
 // the rate behind a row: the daily rate per day, or ÷ 8 per hour (null until attendance gives the daily rate)
 const unitRate=key=>{const d=det&&!det.rate_missing&&num(det.daily_rate)>0?num(det.daily_rate):null;return d==null?null:payRows[key][4]==='day'?d:d/8;};
 // Company amount: follows the employee amount (erAuto true) until the admin types one; a saved amount that differs
 // (an SSS EC added, say) is kept. It never counts toward deductions.
 const erTyped=!!fromSetup&&setup.company_typed!==false; // from the pay setup: HR's own company amounts, they never follow the employee's
 const erAuto=Object.fromEntries(Object.keys(contrib).map(k=>[k,!erTyped&&(!has(slip[k+'_er'])||cents(slip[k+'_er'])===cents(erOf(k,slip[k])))]));
 const applyEr=()=>{for(const k of Object.keys(contrib)){const input=form.elements[k+'_er'],c=erOf(k,form.elements[k].value);if(erAuto[k]&&cents(input.value)!==cents(c))input.value=c.toFixed(2);}};
 const syncEr=v=>{let sum=0;for(const k of Object.keys(contrib)){const row=form.querySelector('[data-contrib="'+k+'"]');sum+=cents(v[k+'_er']);row.classList.toggle('is-filled',cents(v[k])>0||cents(v[k+'_er'])>0);}
  $('.payslip-er-total output').textContent=money(sum/100);};
 const unitText=(key,n)=>payRows[key][4]==='day'?days(n):hrs(n);
 const payFor=key=>{const r=unitRate(key),raw=form.elements[payRows[key][1]].value,n=raw===''?0:Number(raw);if(r==null||!Number.isFinite(n)||n<0)return null;return Math.round(Number((n*r*payRows[key][2]*100).toPrecision(12)))/100;};
 const applyHours=()=>{for(const key of Object.keys(payRows)){const c=payFor(key),input=form.elements[key];if(c==null)continue;if(autoPay[key]===null)autoPay[key]=cents(input.value)===cents(c);if(autoPay[key]&&cents(input.value)!==cents(c))input.value=c.toFixed(2);}};
 // The Holiday pay card: one tick row per holiday of the period (date, name, type, its pay), the two amount boxes (always
 // there, so holiday pay can be entered even with no holiday listed) and the total. The rows are drawn again only when the
 // holidays or the rate change, so ticking one keeps its focus; otherwise only their text updates.
 let holDrawn='';
 const syncHolidays=v=>{const box=$('[data-holidays]');if(!box)return;const w=holWorked(),rate=holRate(),hs=holList();
  if(!det){box.innerHTML='<p class="payslip-hol-quiet">'+(detError?'Holidays could not be checked — enter any holiday pay below.':'Checking this period’s holidays…')+'</p>';holDrawn='';}
  else{const key=JSON.stringify([hs.map(h=>h.date+h.type),rate]);
   if(holDrawn!==key){holDrawn=key;box.innerHTML=hs.length?hs.map(h=>'<label class="payslip-hol-row" data-type="'+h.type+'"><input type="checkbox" data-hol-day="'+esc(h.date)+'"><span class="payslip-hol-name"><b>'+esc(day(h.date))+' · '+esc(h.name||'Holiday')+'</b><small></small></span><span class="payslip-hol-amt"></span></label>').join(''):'';}
   box.querySelectorAll('[data-hol-day]').forEach(c=>{const on=!!holTick.get(c.dataset.holDay),row=c.closest('.payslip-hol-row');c.checked=on;row.classList.toggle('is-on',on);row.querySelector('small').textContent=holidayTypes[row.dataset.type][0]+(on?' · no work, paid':' · not paid');row.querySelector('.payslip-hol-amt').textContent=rate?(on?money(rate):'Not paid'):'—';});}
  // the boxes: "Worked out" / "Edited" when there are holidays to work them out from, and "Use this" to go back
  const hints=[];for(const [type,[label,,pk]] of Object.entries(holidayTypes)){const input=form.elements[pk],badge=input.closest('.payslip-hol-input').querySelector('.payslip-auto-badge'),c=w&&w[type].count?w[type].pay:null;
   if(c==null){badge.hidden=true;continue;}const same=cents(input.value)===cents(c);badge.hidden=false;badge.textContent=same?'Worked out':'Edited';badge.dataset.state=same?'auto':'edited';
   if(!same)hints.push(esc(label)+': '+count(w[type].days,'paid day','paid days')+' × '+money(rate)+' = '+money(c)+' <button type="button" class="payslip-link" data-use-hol="'+type+'">Use this</button>');}
  const hint=$('.payslip-hol-hint');hint.hidden=!hints.length;hint.innerHTML=hints.join('<br>');
  const total=$('[data-hol-total]'),sum=(cents(v.holiday_regular_pay)+cents(v.holiday_special_pay))/100,paid=hs.filter(h=>holTick.get(h.date)).length;
  total.querySelector('small').textContent=det&&hs.length?(rate?count(paid,'paid day','paid days')+' × '+money(rate)+'/day':'Set the daily rate above to work out holiday pay'):sum?'Entered by hand':'No holiday pay this period';
  total.querySelector('output').textContent=money(sum);};
 const syncHours=()=>{for(const [key,[,hk,share,pct,unit]] of Object.entries(payRows)){const row=form.querySelector('[data-pay="'+key+'"]'),badge=row.querySelector('.payslip-auto-badge'),hint=row.querySelector('.payslip-hour-hint'),r=unitRate(key),c=payFor(key),v=cents(form.elements[key].value),n=num(form.elements[hk].value),perDay=unit==='day';row.querySelector('[data-unit]').textContent=perDay?(n===1?'day':'days'):(n===1?'hr':'hrs');
  row.querySelector('[data-pay-rate]').textContent=r!=null?pct+' · '+money(r*share)+(perDay?'/day':'/hr'):pct+' of the '+(perDay?'daily':'hourly')+' rate'+(det&&det.rate_missing?' · set the daily rate above':'');
  const busy=n>0||v>0;row.classList.toggle('is-filled',busy);
  if(c==null){badge.hidden=true;hint.hidden=!(n>0&&det);if(!hint.hidden)hint.textContent='Set the daily rate above to work out this pay.';continue;}
  const same=v===cents(c),kept=!same&&v===cents(slip[key])&&cents(slip[key])>0;badge.hidden=!busy;badge.textContent=same?'Worked out':kept?'Saved amount':'Edited';badge.dataset.state=same?'auto':kept?'saved':'edited';
  if(!same)hint.innerHTML=(n>0?esc(unitText(key,n))+' works out to ':perDay?'No days entered: ':'No hours entered: ')+money(c)+' <button type="button" class="payslip-link" data-use-pay="'+key+'">Use this</button>';
  hint.hidden=same;}};
 // "From attendance" / "Saved amount" / "Edited" on the two auto fields, and the detected amount (with "Use this") when the field differs from it
 const syncAuto=()=>{for(const key of ['absent_deduction','late_deduction']){const input=form.elements[key],badge=input.closest('.payslip-field').querySelector('.payslip-auto-badge'),hint=$('#payslipHint-'+key);if(!det){badge.hidden=hint.hidden=true;continue;}const v=cents(input.value),same=v===cents(auto(key)),kept=!same&&!!slip.has_breakdown&&v===cents(slip[key]),state=same?'auto':kept?'saved':'edited';badge.hidden=false;badge.textContent=same?'From attendance':kept?'Saved amount':'Edited';badge.dataset.state=state;hint.hidden=same;if(!same)hint.innerHTML='Attendance: '+money(auto(key))+' <button type="button" class="payslip-link" data-use="'+key+'">Use this</button>';}};
 // The live preview: the payslip exactly as the employee will see it on their Payroll page (the same payslip, drawn from the
 // amounts on screen and the attendance breakdown that saving sends), ending with their signature as HR sees it. An open
 // "See dates" stays open as it redraws. "Full view" (web) opens it at the size of the employee's payslip window.
 let payDates=null;fetch('/api/payroll-dates').then(r=>r.ok?r.json():null).then(rows=>{if(Array.isArray(rows)&&dialog.isConnected){payDates=rows;update();}}).catch(()=>{});
 const breakdownNow=v=>{const b=breakdown();return {...b,attendance_detail:det?openDetail(b.attendance_detail,{...v,...b},det):b.attendance_detail&&typeof b.attendance_detail==='object'?(({open,follow,...rest})=>rest)(b.attendance_detail):b.attendance_detail};};
 const slipNow=(v,t)=>({...slip,...v,...(det||slip.has_breakdown||cents(v.absent_deduction)+cents(v.late_deduction)>0?breakdownNow(v):{}),deductions:t,notes:form.elements.notes.value.trim(),month,period,has_breakdown:true});
 const person=()=>govIds||{full_name:name,pending:true};
 const preview=(v,t)=>{const host=$('.pp-live');if(!host)return;const open=!!host.querySelector('.ep-ded-dates[open]');
  host.innerHTML=slipDoc(slipNow(v,t),person(),payDates,{preview:true,sign:signBlock(v,t)});
  if(open){const d=host.querySelector('.ep-ded-dates');if(d)d.open=true;}};
 dialog.addEventListener('error',dropDocPhoto,true);
 // the employee's signature as HR sees it, warning when saving the amounts on screen would ask for a new one
 const signBlock=(v,t)=>hrSignHtml(slip,name,{changing:slip.signature_state==='signed'&&!!slip.signature&&!sameAmounts(v,t,slip)});
 form.addEventListener('click',e=>{const btn=e.target.closest('[data-pp-full]');if(!btn)return;const v=amounts(),t=total(v);
  openSlipWindow(slipDoc(slipNow(v,t),person(),payDates,{sign:signBlock(v,t)}),'Payslip preview, '+name+', '+monthName(month)+', '+(period===1?'first':'second')+' pay period',btn);});
 const update=()=>{applyBasic();applyHours();applyEr();applyHolidays();const v=amounts(),t=total(v);preview(v,t);$('.payslip-total-deductions output').textContent=money(t);$('.payslip-net-total output').textContent=money(net({...v,deductions:t}));pseHero(form,v,t);psfSync(form,v,det);syncAuto();syncBasic();syncHours();syncEr(v);syncHolidays(v);};
 const counts=a=>days(a.absent_days)+' absent, '+count(a.late_count,'late','lates')+(num(a.late_minutes)?' ('+dur(a.late_minutes)+')':'');// "1 day absent, 9 lates (27h 21m)"
 // Refresh buttons stay focusable while busy (aria-disabled, clicks ignored); Save waits for any attendance check, and a save blocks refreshing
 const setBusy=()=>{form.querySelectorAll('[data-day-remove], [data-day-pick]').forEach(x=>{x.disabled=busy.detect||busy.save;});form.querySelectorAll('[data-day-add]').forEach(b=>{b.disabled=busy.detect||busy.save||!(form.querySelector('[data-day-pick="'+b.dataset.dayAdd+'"]')||{}).value;});form.querySelectorAll('[data-refresh-attendance]').forEach(b=>{b.setAttribute('aria-disabled',String(busy.detect||busy.save));if(busy.detect)b.setAttribute('aria-busy','true');else b.removeAttribute('aria-busy');});$('[type=submit]').disabled=busy.detect||busy.save;};
 const renderAttendance=()=>{$('.payslip-att-period').innerHTML=periodLine(det);$('.payslip-att-period').dataset.state=det?(det.complete?'final':det.counted_through?'open':'ahead'):'';$('.payslip-att-body').innerHTML=det||detError?attendanceHtml(det,detError):'<p class="payslip-att-quiet">Checking attendance…</p>';$('.payslip-refresh span').textContent=detError?'Try again':'Refresh from attendance';
  // A saved breakdown whose counts no longer match today's detection, for any amount still going out with its saved counts; or one saved while attendance was unavailable
  const df=diff(),now=det?counts({absent_days:num(det.absent.days),late_count:det.late.count,late_minutes:det.late.minutes}):'';
  // a day of this payslip changed after it was made (payslip-stale.js): what changed, then the refresh button; the mark goes when it is saved
  const marks=saved&&saved.attendance_detail&&saved.attendance_detail.stale&&Array.isArray(saved.attendance_detail.stale.changes)?saved.attendance_detail.stale.changes:[];
  let text=marks.length?'<b>Changed since it was made:</b> '+marks.map(c=>esc(c&&c.text)).join(' · ')+'. Refresh from attendance, check the amounts, then save. ':'';
  if(det&&slip.has_breakdown&&!has(slip.absent_days)&&!has(slip.late_count)&&!(src.absent&&src.late))text+='<b>Saved without attendance data.</b> Attendance now shows '+now+': Absences '+money(auto('absent_deduction'))+' · Late '+money(auto('late_deduction'))+'. ';
  else if((df.absent&&!src.absent)||(df.late&&!src.late))text+='<b>Attendance changed since this payslip was saved.</b> Saved with '+counts(slip)+(df.rate?' at '+money(num(slip.daily_rate))+'/day':'')+'; attendance now shows '+now+(df.rate?' at '+money(num(det.daily_rate))+'/day':'')+'. ';
  const stale=notice('stale');stale.hidden=!text;if(text)stale.innerHTML=text+'<button type="button" class="payslip-link" data-refresh-attendance>Refresh from attendance</button>';
  const old=notice('legacy'),was=num(saved&&saved.deductions);old.hidden=!legacy||!(was||det);if(!old.hidden)old.innerHTML=was?'<b>Saved before deductions were itemized.</b> Its earlier total of '+money(was)+' is now under Other deductions'+(det?', and Absences and Late are filled in from attendance':'')+'. If that '+money(was)+' already covered absences or lates, lower Other deductions before saving.':'<b>Saved before deductions were itemized.</b> Absences and Late are now filled in from attendance.';
  setBusy();};
 // Approved overtime fills the Overtime hours box (owner's rule, 2026-10-08): when the payslip has no overtime hours
 // saved, and again whenever HR presses Refresh from attendance — never over hours HR typed in this window.
 // Basic pay (owner's rule, 2026-10-08): the daily rate × the workdays of the cutoff. A new payslip follows it until HR
 // types a basic pay of their own; a saved one keeps what was saved, with the worked-out amount offered as "Use this".
 let basicAuto=saved?null:true;
 const applyBasic=()=>{const c=basicWorked(det),input=form.elements.basic;if(c==null)return;if(basicAuto===null)basicAuto=cents(input.value)===cents(c);if(basicAuto&&cents(input.value)!==cents(c))input.value=c.toFixed(2);};
 const syncBasic=()=>{const input=form.elements.basic,badge=input.closest('.payslip-field').querySelector('.payslip-auto-badge'),hint=$('#payslipHint-basic'),c=basicWorked(det);
  if(c==null){badge.hidden=true;hint.hidden=!(det&&det.rate_missing);if(!hint.hidden)hint.textContent='Set the daily rate above to work out the basic pay.';return;}
  const v=cents(input.value),same=v===cents(c),kept=!same&&!!saved&&v===cents(saved.basic),how=money(num(det.daily_rate))+' × '+payDaysText(det);
  badge.hidden=false;badge.textContent=same?'Worked out':kept?'Saved amount':'Edited';badge.dataset.state=same?'auto':kept?'saved':'edited';
  hint.hidden=same;if(!same)hint.innerHTML=esc(how)+' = '+money(c)+' <button type="button" class="payslip-link" data-use-basic>Use this</button>';};
 let otTyped=false;
 const applyOvertime=(first,changed)=>{const ot=det&&det.overtime;if(!ot||otTyped)return;const approved=num(ot.approved_hours),input=form.elements.overtime_hours,before=num(input.value);
  if(first?has(slip.overtime_hours):approved<=0)return;if(approved<=0||before===approved)return;
  input.value=String(approved);autoPay.overtime=true;if(changed)changed.push('Overtime '+before+' → '+approved+' hrs');if(!first)flash('overtime');};
 const flash=key=>{const f=form.elements[key].closest('.payslip-field, .payslip-hour, .payslip-contrib-share, .payslip-hol-input');if(!f)return;f.classList.remove('payslip-flash');void f.offsetWidth;f.classList.add('payslip-flash');setTimeout(()=>f.classList.remove('payslip-flash'),1600);};
 // Refresh from attendance: re-run detection and re-fill Absences and Late, saying exactly what changed. The first successful check (a slow first load, or
 // "Try again" after a failure) fills only a new or legacy slip, skipping a field the admin already typed in; a saved breakdown keeps its amounts, as on a normal open.
 const refresh=async pending=>{if(busy.detect||busy.save)return;busy.detect=true;const origin=document.activeElement,inside=!!origin&&dialog.contains(origin),first=!det,status=$('.payslip-att-status');setBusy();if(!pending){status.textContent='Checking attendance…';status.dataset.tone='';}
  try{const r=await(pending||settle(detect()));if(!dialog.isConnected)return;
   if(r.e){if(!det){detError=r.e;renderAttendance();}status.textContent=pending?'':det?'Couldn’t refresh ('+r.e.replace(/\.$/,'')+'). The amounts were not changed; the list above is from the last check.':'Still couldn’t check attendance. The amounts were not changed.';status.dataset.tone=pending?'':'error';return;}
   det=r.d;detError=null;if(first)adopt();const changed=[];applyOvertime(first,changed);
   if(!first||!slip.has_breakdown)for(const key of ['absent_deduction','late_deduction']){if(first&&touched.has(key))continue;const before=Number(form.elements[key].value),after=auto(key);if(cents(before)!==cents(after)){changed.push(ded[key][0]+' '+money(before)+' → '+money(after));flash(key);}form.elements[key].value=after.toFixed(2);}
   if(!first)src.absent=src.late=true;
   if(!first||!saved)changed.push(...mealRecount());
   renderAttendance();update();if(changed.length)clearFeedback();
   status.textContent=!first?(changed.length?'Updated from attendance: '+changed.join(' · '):'Checked — Absences and Late already match attendance.'):changed.length?'Filled in from attendance: '+changed.join(' · '):pending?'':slip.has_breakdown?'Attendance loaded. The saved amounts were kept.':'Attendance loaded — Absences and Late already match.';status.dataset.tone=changed.length?'changed':first?'':'same';}
  finally{busy.detect=false;if(dialog.isConnected){setBusy();if(inside&&(!origin.isConnected||!!origin.closest('[hidden]')||!dialog.contains(document.activeElement)))$('.payslip-refresh').focus();}}};
 // Daily rate: Change opens the box; Save stores it as the employee's Salary / Day, then attendance is checked again so
 // Absences and Late use the new rate (Enter in the box saves the rate, not the payslip)
 const motion=()=>!matchMedia('(prefers-reduced-motion: reduce)').matches;
 const foldRate=(el,open,done)=>{
  if(!motion()){done&&done();return;}
  const c=getComputedStyle(el),full={height:el.offsetHeight+'px',paddingTop:c.paddingTop,paddingBottom:c.paddingBottom,marginTop:c.marginTop,opacity:1,transform:'none'},shut={height:'0px',paddingTop:'0px',paddingBottom:'0px',marginTop:'0px',opacity:0,transform:'translateY(-6px)'};
  el.style.overflow='hidden';const a=el.animate(open?[shut,full]:[full,shut],{duration:open?280:200,easing:open?'cubic-bezier(.2, .8, .2, 1)':'cubic-bezier(.4, 0, 1, 1)'});
  a.onfinish=a.oncancel=()=>{el.style.overflow='';done&&done();};
 };
 const openRate=box=>{const panel=box.querySelector('.payslip-rate-form'),line=box.querySelector('.payslip-att-rate');line.hidden=true;panel.hidden=false;foldRate(panel,true);box.querySelector('[data-rate-input]').focus({preventScroll:true});};
 const closeRate=box=>{const panel=box.querySelector('.payslip-rate-form'),line=box.querySelector('.payslip-att-rate');foldRate(panel,false,()=>{panel.hidden=true;line.hidden=false;if(motion())line.animate([{opacity:0,transform:'translateY(-4px)'},{opacity:1,transform:'none'}],{duration:220,easing:'ease-out'});box.querySelector('[data-rate-edit]').focus({preventScroll:true});});};
 const saveRate=async()=>{const box=form.querySelector('.payslip-rate'),input=box&&box.querySelector('[data-rate-input]'),status=box&&box.querySelector('.payslip-rate-status'),button=box&&box.querySelector('[data-rate-save]');if(!input||busy.detect||busy.save)return;
  const value=Math.round(Number(input.value)*100)/100;if(!input.value||!Number.isFinite(value)||value<=0||value>99999999.99){status.textContent='Enter a salary per day above ₱0.';status.dataset.tone='error';input.focus();return;}
  button.disabled=true;button.setAttribute('aria-busy','true');button.dataset.label=button.textContent;button.textContent='Saving…';status.textContent='';status.dataset.tone='';
  try{await request('/api/employees/'+encodeURIComponent(id),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({salaryPerDay:value})});if(!dialog.isConnected)return;document.dispatchEvent(new CustomEvent('employee-rate-saved',{detail:{id,rate:value}}));await refresh();const note=$('.payslip-att-status');note.textContent='Daily rate saved: '+money(value)+'/day. '+note.textContent;const line=form.querySelector('.payslip-rate .payslip-att-rate');if(line&&motion()){line.classList.add('is-saved');setTimeout(()=>line.classList.remove('is-saved'),1500);}}
  catch(error){status.textContent=error.message;status.dataset.tone='error';button.disabled=false;button.removeAttribute('aria-busy');button.textContent=button.dataset.label||'Save rate';if(motion())button.closest('.payslip-rate-form').animate([{transform:'translateX(0)'},{transform:'translateX(-6px)'},{transform:'translateX(5px)'},{transform:'translateX(-3px)'},{transform:'none'}],{duration:360,easing:'ease-out'});}};
 form.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('[data-rate-input]')){e.preventDefault();saveRate();}});
 // Remove an absence or a late (the day becomes Present) or add one (the day becomes Absent or Late): saved to the
 // attendance like the admin's status menu, then attendance is checked again so Absences, Late and the lists follow it
 const dayControls='[data-day-remove], [data-day-add], [data-day-pick]';
 const setDay=async(date,status,kind)=>{if(busy.detect||busy.save||!date)return;const note=$('.payslip-att-status'),text=day(date),what=kind==='late'?'late':'absence';
  form.querySelectorAll(dayControls).forEach(x=>{x.disabled=true;});
  note.textContent=status==='Present'?'Removing the '+what+' on '+text+'…':'Marking '+text+' '+status.toLowerCase()+'…';note.dataset.tone='';
  try{await request('/api/attendance-status',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({employeeId:id,status,date})});}
  catch(error){if(!dialog.isConnected)return;note.textContent=(status==='Present'?'The '+what+' was not removed: ':'The day was not marked '+status.toLowerCase()+': ')+error.message;note.dataset.tone='error';renderAttendance();return;}
  if(!dialog.isConnected)return;await refresh();if(!dialog.isConnected)return;
  const after=$('.payslip-att-status');after.textContent=(status==='Present'?text+' is no longer '+(kind==='late'?'late':'absent')+' (set to Present). ':text+' is now '+(status==='Late'?'marked late':'absent')+'. ')+after.textContent;after.dataset.tone='changed';};
 form.addEventListener('click',e=>{const x=e.target.closest('[data-day-remove]');if(x){setDay(x.dataset.dayRemove,'Present',x.dataset.dayKind);return;}
  const add=e.target.closest('[data-day-add]');if(add){const kind=add.dataset.dayAdd,pick=form.querySelector('[data-day-pick="'+kind+'"]');if(pick&&pick.value)setDay(pick.value,kind==='late'?'Late':'Absent',kind);}});
 // a holiday ticked (paid) or unticked (not paid by the company)
 form.addEventListener('change',e=>{if(!e.target.matches('[data-hol-day]'))return;holTick.set(e.target.dataset.holDay,e.target.checked);clearFeedback();update();});
 form.addEventListener('change',e=>{if(!e.target.matches('[data-day-pick]'))return;const add=form.querySelector('[data-day-add="'+e.target.dataset.dayPick+'"]');if(add)add.disabled=!e.target.value;});
 form.querySelector('.payslip-preview-toggle').addEventListener('click',e=>{const on=!form.classList.contains('is-previewing');form.classList.toggle('is-previewing',on);e.currentTarget.textContent=on?'Edit':'Preview';e.currentTarget.setAttribute('aria-pressed',String(on));dialog.scrollTo({top:0});if(!matchMedia('(prefers-reduced-motion: reduce)').matches)form.querySelector(on?'.payslip-preview':'.payslip-main').animate([{opacity:0,transform:'translateY(10px)'},{opacity:1,transform:'none'}],{duration:260,easing:'cubic-bezier(.2, .8, .2, 1)'});});
 form.addEventListener('click',e=>{
  if(e.target.closest('[data-rate-edit]')){openRate(form.querySelector('.payslip-rate'));return;}
  if(e.target.closest('[data-rate-cancel]')){closeRate(form.querySelector('.payslip-rate'));return;}
  if(e.target.closest('[data-rate-save]')){saveRate();return;}
 });
 form.addEventListener('click',e=>{if(e.target.closest('[data-use-basic]')){basicAuto=true;update();clearFeedback();flash('basic');form.elements.basic.focus();return;}const useHol=e.target.closest('[data-use-hol]');if(useHol){const type=useHol.dataset.useHol;holAuto[type]=true;update();clearFeedback();flash(holidayTypes[type][2]);form.elements[holidayTypes[type][2]].focus();return;}const usePay=e.target.closest('[data-use-pay]');if(usePay){const key=usePay.dataset.usePay;autoPay[key]=true;update();clearFeedback();flash(key);form.elements[key].focus();return;}const again=e.target.closest('[data-refresh-attendance]');if(again){if(again.getAttribute('aria-disabled')!=='true')refresh();return;}const use=e.target.closest('[data-use]');if(use){const key=use.dataset.use;form.elements[key].value=auto(key).toFixed(2);src[ded[key][1]]=true;renderAttendance();update();clearFeedback();flash(key);form.elements[key].focus();}});
 // The breakdown saved with the payslip: each amount goes out with the counts it was based on (today's detection when src says so, else the saved counts and dates)
 const breakdown=()=>{const sd=slip.has_breakdown&&slip.attendance_detail&&typeof slip.attendance_detail==='object'&&!Array.isArray(slip.attendance_detail)?slip.attendance_detail:null,keep=k=>slip.has_breakdown&&has(slip[k])?Number(slip[k]):null;
  if(!det||!(src.absent||src.late))return {absent_days:keep('absent_days'),late_count:keep('late_count'),late_minutes:keep('late_minutes'),leave_days:keep('leave_days'),undertime_days:keep('undertime_days'),daily_rate:keep('daily_rate'),attendance_detail:sd};
  const u=det.undertime||{},lv=det.leave||{},a=src.absent,l=src.late;let detail={period_start:det.period_start,period_end:det.period_end,absent:a?list(det.absent.dates):list(sd&&sd.absent),late:l?list(det.late.dates):list(sd&&sd.late),undertime:list(u.dates),leave:list(lv.dates),holidays:list(det.holidays),missing_time_in:list(det.missing_time_in),present_days:num(det.present_days),saturdays:satOf(det),pay_days:payDaysOf(det)};if(JSON.stringify(detail).length>20000)detail={period_start:det.period_start,period_end:det.period_end,absent:detail.absent,late:detail.late,present_days:detail.present_days,saturdays:detail.saturdays,pay_days:detail.pay_days};if(JSON.stringify(detail).length>20000)detail=null;
  return {absent_days:a?num(det.absent.days):keep('absent_days'),late_count:l?num(det.late.count):keep('late_count'),late_minutes:l?num(det.late.minutes):keep('late_minutes'),leave_days:num(lv.days),undertime_days:num(u.count),daily_rate:a&&l?num(det.daily_rate):keep('daily_rate')??num(det.daily_rate),attendance_detail:detail};};
 // Tick rows (allowances, loans) on the web: the box pops, its check draws in (CSS, while is-ticking) and the amount slides
 // open or shut; a tick during a slide takes over from it. Phones and reduced motion switch at once.
 const tickMotion=(row,amount,on)=>{
  if(amount._fold){amount._fold.onfinish=null;amount._fold.cancel();amount._fold=null;}amount.style.overflow='';
  if(!motion()||!matchMedia('(min-width: 701px)').matches){amount.hidden=!on;return;}
  row.classList.remove('is-ticking');void row.offsetWidth;row.classList.add('is-ticking');clearTimeout(row._tick);row._tick=setTimeout(()=>row.classList.remove('is-ticking'),450);
  amount.hidden=false;const h=amount.offsetHeight,gap=parseFloat(getComputedStyle(row).rowGap)||0;
  const open={height:h+'px',marginTop:'0px',opacity:1,transform:'none'},shut={height:'0px',marginTop:-gap+'px',opacity:0,transform:'translateY(-6px)'};
  amount.style.overflow='hidden';const a=amount.animate(on?[shut,open]:[open,shut],{duration:on?260:200,easing:on?'cubic-bezier(.2, .8, .2, 1)':'cubic-bezier(.4, 0, 1, 1)'});
  amount._fold=a;a.onfinish=()=>{amount._fold=null;amount.style.overflow='';if(!on)amount.hidden=true;};
 };
 // Apply to others: this payslip as it stands now (saved or not) is the source; amounts must be valid first
 // Remove this payslip (owner asked 2026-10-09: "add an option to remove a payslip if the user inputted wrong on it"). Offered
 // on a payslip that is saved (from its first save on). It is asked once more in a small window - who, which payroll, the
 // take-home, and what goes with it (a signature: the owner chose that a signed one can be removed too, with a warning) -
 // then the payslip leaves the employee's page. The server keeps a copy, and the automatic payroll does not make it again
 // by itself: HR creates it again when it is right.
 let exists=!!saved;const syncRemove=()=>{const box=$('[data-remove-box]');if(box)box.hidden=!exists;};syncRemove();
 const askRemove=()=>{if(!exists||busy.save||document.querySelector('.payslip-remove-dialog'))return;
  const signed=slip.signature_state==='signed'||slip.signature_state==='changed'||list(slip.signatures).length>0,payroll=(period===1?'15th':'30th')+' payroll · '+monthName(month);
  const ask=document.createElement('dialog');ask.className='payslip-remove-dialog';ask.setAttribute('aria-labelledby','payslipRemoveTitle');
  ask.innerHTML='<form method="dialog" novalidate><span class="prm-ico" aria-hidden="true">'+trashIcon+'</span><h3 id="payslipRemoveTitle">Remove this payslip?</h3>'+
   '<p class="prm-what"><b>'+esc(name)+'</b><span>'+esc(payroll)+' · take-home '+esc(money(net(slip)))+'</span></p>'+
   '<ul class="prm-list"><li>'+esc(name)+' will no longer see this payslip.</li>'+(signed?'<li data-warn><b>'+esc(name)+' already signed it.</b> The signature is removed with it.</li>':'')+
   '<li>It is not made again by itself. Create it again from Pay setup when it is right.</li><li>A copy is kept in the system’s records.</li></ul>'+
   '<label class="prm-reason"><span>Reason <small>Optional</small></span><input type="text" name="reason" maxlength="200" placeholder="e.g. wrong amounts typed" autocomplete="off"></label>'+
   '<p class="prm-status" role="status"></p><div class="prm-actions"><button type="button" class="prm-btn" data-prm-cancel>Cancel</button><button type="button" class="prm-btn is-danger" data-prm-go>Remove payslip</button></div></form>';
  document.body.append(ask);
  const q=sel=>ask.querySelector(sel),status=q('.prm-status');let working=false,done=false;
  const shut=()=>{if(!working&&ask.open)ask.close();};
  const go=async()=>{if(working||done)return;working=true;q('[data-prm-go]').disabled=q('[data-prm-cancel]').disabled=q('input').disabled=true;q('[data-prm-go]').textContent='Removing…';status.textContent='';delete status.dataset.tone;
   try{const r=await fetch('/api/payslips',{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({employee_id:Number(id),month,period,reason:q('input').value})});const out=await r.json().catch(()=>({}));
    if(!r.ok||out.success!==true)throw Error(out.message||'The payslip could not be removed.');
    done=true;exists=false;working=false;ask.dataset.state='done';document.dispatchEvent(new Event('payslip-saved'));
    q('form').innerHTML='<span class="prm-ico" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg></span><h3 id="payslipRemoveTitle">Payslip removed</h3>'+
     '<p class="prm-done"><b>'+esc(name)+'</b>’s payslip for the '+esc(payroll.replace(' · ',', '))+' is removed. To make it again, open <b>Pay setup</b>, choose the <b>Manual</b> tab and press Create beside '+esc(name)+'.</p>'+
     '<div class="prm-actions"><button type="button" class="prm-btn is-main" data-prm-cancel>Done</button></div>';
    q('[data-prm-cancel]').focus({preventScroll:true});}
   catch(error){working=false;q('[data-prm-go]').disabled=q('[data-prm-cancel]').disabled=q('input').disabled=false;q('[data-prm-go]').textContent='Remove payslip';status.dataset.tone='error';status.textContent=String(error.message||'The payslip could not be removed.').replace(/\.?$/,'.')+' Nothing was changed.';}};
  ask.addEventListener('click',e=>{if(e.target===ask||e.target.closest('[data-prm-cancel]')){shut();return;}if(e.target.closest('[data-prm-go]'))go();});
  ask.addEventListener('submit',e=>e.preventDefault());ask.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('input')){e.preventDefault();}});
  ask.addEventListener('cancel',e=>{if(working)e.preventDefault();});
  // once it is removed, the payslip's own window has nothing left to show: it closes with this one
  ask.addEventListener('close',()=>{ask.remove();if(done){if(dialog.open)dialog.close();}else{const b=$('[data-remove-slip]');if(b)b.focus({preventScroll:true});}});
  ask.showModal();q('[data-prm-cancel]').focus({preventScroll:true});};
 form.addEventListener('click',e=>{if(e.target.closest('[data-remove-slip]'))askRemove();});
 form.addEventListener('click',e=>{const add=e.target.closest('[data-cadd-add]'),out=e.target.closest('[data-cadd-x]');if((!add&&!out)||busy.save)return;const box=form.querySelector('[data-cadd-list]');
  if(add){if(box.children.length>=caddRoom())return;box.insertAdjacentHTML('beforeend',caddRowHtml());const row=box.lastElementChild;if(motion()&&row.animate)row.animate([{opacity:0,transform:'translateY(-6px)'},{opacity:1,transform:'none'}],{duration:220,easing:'cubic-bezier(.2,.8,.2,1)'});row.querySelector('input[type=text]').focus({preventScroll:true});}
  else out.closest('.payslip-cadd-row').remove();
  caddSync();clearFeedback();update();});
 form.addEventListener('change',e=>{if(e.target.matches&&e.target.matches('.payslip-cadd-kind input'))e.target.closest('.payslip-cadd-row').dataset.kind=e.target.value;});
 form.addEventListener('input',e=>{const row=e.target.closest&&e.target.closest('.payslip-cadd-row');if(row)row.classList.remove('is-bad');});
 caddSync();
 form.addEventListener('change',e=>{const key=String(e.target.name||'').replace(/_on$/,'');if(e.target.type!=='checkbox'||!(key in loans||key in allowRows))return;const row=e.target.closest('.payslip-loan'),on=e.target.checked;row.classList.toggle('is-on',on);tickMotion(row,row.querySelector('.payslip-loan-amount'),on);if(on)form.elements[key].focus({preventScroll:true});clearFeedback();update();});
 form.oninput=e=>{if(e.target.matches&&e.target.matches('[data-hol-day]'))return;// a holiday tick is handled on change
  {const holType=Object.keys(holidayTypes).find(t=>holidayTypes[t][2]===e.target.name);if(holType)holAuto[holType]=false;}
  if(e.target.name in ded)touched.add(e.target.name);if(e.target.name==='basic')basicAuto=false;if(e.target.name in payRows)autoPay[e.target.name]=false;if(e.target.name==='overtime_hours')otTyped=true;const erKey=String(e.target.name||'').replace(/_er$/,'');if(erKey!==e.target.name&&erKey in contrib)erAuto[erKey]=false;clearFeedback();update();};if(known)applyOvertime(true,null);renderAttendance();update();if(!known)refresh(detP);idsP.then(e=>{if(!e||!dialog.isConnected)return;govIds=e;update();});
 // No attendance and nothing typed into Absences / Late on a slip that was never itemized: save the plain total, so the next open still fills them from attendance
 // The check before payslips reach the employees (payroll-check.js), here too (Pay setup's Manual "Create" opens this
 // editor): the first Save asks whether this payslip looks unusual; if so the reasons show and nothing is saved, and
 // Save again saves it anyway. A changed payslip is checked again. (If the check can't be reached, saving goes on.)
 // Save's motion (owner asked 2026-11-09, a picture of the editor: "when the user clicked the save payslip it will have a
 // circle loading and then saved and then closed"): a spinner with "Saving…" for at least 1.4 s, then the button turns
 // green with a check that draws itself ("Saved") and the editor closes by itself - after 1.1 s, or 2.6 s when the
 // employee is asked to sign again (so that line can be read). Stopped by the payroll check, a wrong custom item, a
 // field the browser finds wrong or an error: one shake, the message, the editor stays open. (The same look and timing
 // as the employee Filings' send buttons; styles in payslip-save-motion.css.)
 const saveBtn=$('[type=submit]'),SAVE_MIN=1400,saveRest=saveBtn.innerHTML;let savePressed=0;
 const saveLook=state=>{if(!saveBtn.isConnected)return;
  if(state==='saving'){saveBtn.style.minWidth=saveBtn.offsetWidth+'px';saveBtn.dataset.save='saving';saveBtn.setAttribute('aria-busy','true');saveBtn.innerHTML='<span class="pse-spin" aria-hidden="true"></span><span>Saving…</span>';return;}
  saveBtn.removeAttribute('aria-busy');
  if(state==='done'){saveBtn.dataset.save='done';saveBtn.innerHTML='<svg class="pse-tick" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg><span>Saved</span>';return;}
  saveBtn.innerHTML=saveRest;saveBtn.style.minWidth='';delete saveBtn.dataset.save;
  if(state==='shake'){saveBtn.classList.remove('is-shaking');void saveBtn.offsetWidth;saveBtn.classList.add('is-shaking');clearTimeout(saveBtn._shake);saveBtn._shake=setTimeout(()=>saveBtn.classList.remove('is-shaking'),520);}};
 saveBtn.addEventListener('click',()=>{savePressed=Date.now();});
 form.addEventListener('invalid',()=>{if(Date.now()-savePressed<500)saveLook('shake');},true);
 let checkedBody='';
 form.onsubmit=async e=>{e.preventDefault();if(busy.detect||busy.save)return;
  {const bad=caddError();if(bad){saveLook('shake');$('.payslip-feedback').textContent=bad;const at=form.querySelector('.payslip-cadd-row.is-bad input');if(at)at.focus();return;}}
  busy.save=true;setBusy();const t0=Date.now(),held=async()=>{const left=SAVE_MIN-(Date.now()-t0);if(left>0)await new Promise(r=>setTimeout(r,left));};let done=false;saveLook('saving');$('.payslip-feedback').textContent='';
  try{const v=amounts(),t=total(v),itemize=!!det||!!slip.has_breakdown||cents(v.absent_deduction)+cents(v.late_deduction)>0,extra=itemize?{absent_deduction:v.absent_deduction,late_deduction:v.late_deduction,other_deductions:v.other_deductions,...breakdownNow(v)}:{};
  const body={employee_id:Number(id),month,period,basic:v.basic,allowance:v.allowance,overtime:v.overtime,deductions:t,notes:form.elements.notes.value,...extra,sss:v.sss,philhealth:v.philhealth,pagibig:v.pagibig,salary_loan:v.salary_loan,calamity_loan:v.calamity_loan,pagibig_salary_loan:v.pagibig_salary_loan,pagibig_calamity_loan:v.pagibig_calamity_loan,
   night_diff:v.night_diff,excess_pay:v.excess_pay,medical_allowance:v.medical_allowance,overtime_hours:v.overtime_hours,night_diff_hours:v.night_diff_hours,excess_hours:v.excess_hours,cash_advance:v.cash_advance,company_loan:v.company_loan,overpayment:v.overpayment,
   transport_allowance:v.transport_allowance,holiday_regular_pay:v.holiday_regular_pay,holiday_special_pay:v.holiday_special_pay,holiday_regular_days:v.holiday_regular_days,holiday_special_days:v.holiday_special_days,
   sss_er:v.sss_er,philhealth_er:v.philhealth_er,pagibig_er:v.pagibig_er,custom_items:v.custom_items};
  const key=JSON.stringify(body);
  if(key!==checkedBody){checkedBody=key;let concerns=[];
   try{const found=(await request('/api/payroll-check',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({payslips:[body]})})).results||[];concerns=found[0]&&Array.isArray(found[0].concerns)?found[0].concerns:[];}catch{concerns=[];}
   if(concerns.length){await held();if(!dialog.isConnected)return;saveLook('shake');$('.payslip-feedback').textContent='Look at this: '+concerns.map(c=>c.text).join(' · ')+'. Check, then press Save payslip again to save anyway.';return;}}
  await request('/api/payslips',{method:'PUT',headers:{'Content-Type':'application/json'},body:key});
  // a signed payslip whose amounts changed now needs a new signature (the server sees the same: its fingerprint no longer matches)
  const resign=slip.signature_state==='signed'&&!sameAmounts(v,t,slip);
  slip={...slip,...v,...extra,deductions:t,notes:form.elements.notes.value,has_breakdown:itemize};
  if(resign){slip.signature=null;slip.signature_state='changed';slip.signatures=list(slip.signatures).map(s=>({...s,current:false}));}else if(!slip.signature_state)slip.signature_state='unsigned';legacy=false;touched.clear();exists=true;delete dialog.dataset.dirty;syncRemove();renderAttendance();update();document.dispatchEvent(new Event('payslip-saved'));await held();if(!dialog.isConnected)return;done=true;saveLook('done');
   $('.payslip-feedback').textContent=resign?'Saved. The amounts changed, so '+name+' is asked to sign this payslip again.':'Saved. This employee can now view the payslip.';
   setTimeout(()=>{if(dialog.isConnected&&dialog.open)closeEditor();},resign?2600:1100);}
  catch(error){await held();if(!dialog.isConnected)return;saveLook('shake');$('.payslip-feedback').textContent=error.message;}finally{if(!done){busy.save=false;if(dialog.isConnected)setBusy();}}};
 }catch(error){dialog.querySelector('.payslip-body').textContent=error.message;}
};
// "Apply to others" (the payslip editor's button and its "Apply this payroll to other employees" link, with the window
// that copied this payslip's items to other employees) was REMOVED on 2026-11-09 (owner: "removed the function of apply
// to others and the functionality of it"), together with openPayslipBatch (the "Create payslips" batch window, which
// used the same window and had nothing opening it since 2026-10-09). Both are in git history (before 2026-11-09).
const trashIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l.8 12a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4l.8-12M10 11v6M14 11v6"/></svg>';
// Employee view: one card per saved payslip — period, earnings and deductions, net pay, and HR's note
const slipIcons={
 doc:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/></svg>',
 note:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg>'
};
const monthName=m=>{const d=new Date(String(m)+'-01T00:00:00Z');return isNaN(d)?String(m||''):d.toLocaleDateString('en-US',{month:'long',year:'numeric',timeZone:'UTC'});};
// Phone-only extras (hidden attribute, so desktop never shows them; the phone CSS does):
// "ep-m" twins replace the desktop element right before them, "ep-mo" elements are phone additions.
// The payday a payslip belongs to ("Sep 16 payday"; the year only when it isn't this year), from the same calendar and HR dates as the pay dates.
const thisYear=()=>Number(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Manila',year:'numeric'}).format(new Date()));
function payday(p,dates){
 if(!dates||!window.PayrollCalendar)return '';
 const [y,m]=String(p.month).split('-').map(Number);if(!(y>0&&m>=1&&m<=12))return '';
 const d=window.PayrollCalendar.schedule(y,m,dates)[Number(p.period)===2?1:0].release;if(isNaN(d))return '';
 return d.toLocaleDateString('en-US',{timeZone:'UTC',month:'short',day:'numeric',...(d.getUTCFullYear()===thisYear()?{}:{year:'numeric'})})+' payday';
}
// The employee's Payroll page: their payslips as a list (newest first); each opens in a window (below).
const hireDay=raw=>{raw=String(raw??'').trim();if(!raw)return '';const ymd=raw.match(/^(\d{4}-\d{2}-\d{2})/),plain=!!ymd&&!/T/.test(raw),d=plain?new Date(ymd[1]+'T00:00:00Z'):new Date(raw);
 return isNaN(d)?'':d.toLocaleDateString('en-US',{timeZone:plain?'UTC':'Asia/Manila',month:'short',day:'numeric',year:'numeric'});};
const docIcons={
 up:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8"/></svg>',
 down:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 7 7 17M15 17H7V9"/></svg>',
 shield:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 5 6v6c0 4.2 3 7.6 7 9 4-1.4 7-4.8 7-9V6z"/><path d="m9 12 2 2 4-4"/></svg>',
 pen:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>'
};
// The payslip window: a summary header (take-home pay, the take-home / deductions split, gross, deductions and the company's
// share), the employee (photo, position, date hired, government numbers), then Earnings and Government contributions beside
// Deductions (grouped) on wide screens — one column on phones — the Gross − Deductions = Take-home summary, HR's note and
// when HR last updated it. The bar with the close button stays put while the rest scrolls.
// HR's payslip editor draws its live preview with this too: opts.preview leaves out the ×, opts.sign replaces the
// employee's signature pad with HR's view of the signature; me.pending (their account still loading) leaves out the numbers.
function slipDoc(p,me,dates,opts={}){
 const n=k=>Number(p[k])||0,cents2=k=>Math.round(n(k)*100),second=Number(p.period)===2;
 const dd=p.attendance_detail&&typeof p.attendance_detail==='object'&&!Array.isArray(p.attendance_detail)?p.attendance_detail:{};
 const md=x=>x.toLocaleDateString('en-US',{timeZone:'UTC',month:'short',day:'numeric'}),ymdDate=s=>{const x=new Date(String(s)+'T00:00:00Z');return isNaN(x)?null:x;};
 let covers=dd.period_start&&dd.period_end&&ymdDate(dd.period_start)&&ymdDate(dd.period_end)?md(ymdDate(dd.period_start))+' – '+md(ymdDate(dd.period_end)):'';
 if(!covers&&dates&&window.PayrollCalendar){const [y,m]=String(p.month).split('-').map(Number);const s=y&&m?window.PayrollCalendar.schedule(y,m,dates)[second?1:0]:null;if(s&&s.start&&s.end&&!isNaN(s.start)&&!isNaN(s.end))covers=md(s.payStart||s.start)+' – '+md(s.end);}
 const paid=payday(p,dates).replace(/ payday$/,'');
 const gross=earnKeys.reduce((s,k)=>s+cents2(k),0)/100,ded=n('deductions'),take=net(p),minus=v=>(Math.round(v*100)?'−':'')+money(v);
 const gov=Object.entries(contrib).map(([k,l])=>[l,n(k),n(k+'_er')]).filter(([,ee,er])=>ee>0||er>0),eeSum=gov.reduce((s,[,ee])=>s+Math.round(ee*100),0)/100,erSum=gov.reduce((s,[,,er])=>s+Math.round(er*100),0)/100;
 // the bar
 const bar='<div class="ep-doc-bar"><span class="ep-doc-brand"><span class="ep-doc-logo"><img src="/logo-dark.svg?v=teal-1" alt="HRIS"></span><span><b>Payslip</b></span></span><span class="ep-doc-tag">'+(second?'2nd':'1st')+' period</span>'+(opts.preview?'':'<button type="button" class="ep-doc-close" data-close-slip aria-label="Close payslip">×</button>')+'</div>';
 // the summary header
 const dedPct=gross>0?Math.min(100,Math.max(0,ded/gross*100)):0,keepPct=take>=0&&gross>0?100-dedPct:0;
 const split=gross>0?'<div class="ep-doc-split" role="img" aria-label="'+(take>=0?Math.round(keepPct)+'% of gross earnings is take-home pay':'Deductions are more than gross earnings')+'"><i data-k="take" style="width:'+keepPct.toFixed(2)+'%"></i><i data-k="ded" style="width:'+(100-keepPct).toFixed(2)+'%"></i></div>'+
  '<div class="ep-doc-legend"><span><i data-k="take"></i>Take-home '+(take>=0?Math.round(keepPct)+'%':'0%')+'</span><span><i data-k="ded"></i>'+(take>=0?'Deductions '+Math.round(100-keepPct)+'%':'Deductions exceed earnings')+'</span></div>':'';
 const stats=[['Gross earnings',money(gross)],['Total deductions',minus(ded)]].concat(erSum>0?[['Paid by the company',money(erSum)]]:[]);
 const hero='<header class="ep-doc-hero"><div class="ep-doc-hero-main"><div class="ep-doc-title"><h3>'+esc(monthName(p.month))+'</h3><p>'+(second?'Second':'First')+' pay period'+(covers?' · '+esc(covers):'')+'</p></div>'+
  '<div class="ep-doc-take" role="group" aria-label="Take-home pay"><strong'+(take<0?' class="is-negative"':'')+'>'+money(take)+'</strong>'+(paid?'<small>Payday · '+esc(paid)+'</small>':'')+'</div>'+split+'</div>'+
  '<dl class="ep-doc-stats">'+stats.map(([l,v])=>'<div><dt>'+l+'</dt><dd>'+v+'</dd></div>').join('')+'</dl></header>';
 // the employee
 let person='';
 if(me){const name=String(me.full_name||me.username||'Employee'),initials=name.split(/\s+/).filter(Boolean).map(w=>w[0]).slice(0,2).join('').toUpperCase();
  const photo=typeof me.profile_image==='string'?me.profile_image.trim():'',role=String(me.position||'').trim() /* (the position only - no department on a payslip: owner, 2026-10-16) */,hired=hireDay(me.date_hired);
  const ids=me.pending?'':[['SSS','sss'],['PhilHealth','philhealth'],['TIN','tin'],['Pag-IBIG','pagibig']].map(([l,k])=>{const v=String(me[k]??'').trim(),shown=window.GovNumbers?GovNumbers.tidy(k,v):v;return '<div'+(v?'':' class="is-missing"')+'><dt>'+l+' No.</dt><dd>'+(v?esc(shown):'Not on file')+'</dd></div>';}).join('');
  person='<section class="ep-doc-person"><div class="ep-doc-who"><span class="ep-doc-avatar" aria-hidden="true"><b>'+esc(initials)+'</b>'+(photo?'<img src="'+esc(photo)+'" alt="">':'')+'</span><div><strong>'+esc(name)+'</strong><small>'+[role?esc(role):'',me.pending?'':hired?'Hired '+esc(hired):'Date hired not on file'].filter(Boolean).join(' · ')+'</small></div></div>'+(ids?'<dl class="ep-doc-ids">'+ids+'</dl>':'')+'</section>';}
 // the cards
 const row=(label,detail,v,sign)=>'<li><span>'+label+(detail?' <em>'+esc(detail)+'</em>':'')+'</span><b>'+(sign&&Math.round(v*100)?sign:'')+money(v)+'</b></li>';
 const card=(kind,icon,title,body,foot)=>'<section class="ep-doc-card" data-kind="'+kind+'"><header><span class="ep-doc-ico" aria-hidden="true">'+icon+'</span><h4>'+title+'</h4></header>'+body+(foot||'')+'</section>';
 const paidDays=num(dd.pay_days),basicDays=(paidDays>0||dd.open===true)&&n('daily_rate')>0&&Math.round(n('daily_rate')*paidDays*100)===cents2('basic')?count(paidDays,'day','days')+(dd.open===true?' so far':''):'';
 const earnRows=[['Basic pay',basicDays,n('basic'),1],['Transportation allowance','',n('transport_allowance')],['Medical allowance','',n('medical_allowance')],['Other allowance','',n('allowance')],['Overtime pay',n('overtime_hours')>0?hrs(n('overtime_hours')):'',n('overtime'),1],['Night differential',n('night_diff_hours')>0?hrs(n('night_diff_hours')):'',n('night_diff')],['Excess hours',n('excess_hours')>0?hrs(n('excess_hours')):'',n('excess_pay')],['Regular holiday',n('holiday_regular_days')>0?days(n('holiday_regular_days')):'',n('holiday_regular_pay')],['Special holiday',n('holiday_special_days')>0?days(n('holiday_special_days')):'',n('holiday_special_pay')]].filter(([,,v,always])=>always||Math.round(v*100)>0).concat(customOf(p).filter(c=>c.kind==='add'&&c.amount>0).map(c=>[esc(c.name),esc(mealNote(c)),c.amount]));
 const earnCard=card('earn',docIcons.up,'Earnings','<ul class="ep-doc-rows">'+earnRows.map(([l,d,v])=>row(l,d,v,'')).join('')+'</ul>','<div class="ep-doc-total"><span>Gross earnings</span><b>'+money(gross)+'</b></div>');
 const govCard=gov.length?card('gov',docIcons.shield,'Government contributions','<table class="ep-doc-contrib"><thead><tr><th scope="col" aria-label="Contribution"></th><th scope="col" data-share="ee"><span>Employee</span></th><th scope="col" data-share="er"><span>Company</span></th></tr></thead><tbody>'+
  gov.map(([l,ee,er])=>'<tr><th scope="row">'+esc(l)+'</th><td data-share="ee">'+money(ee)+'</td><td data-share="er">'+money(er)+'</td></tr>').join('')+'</tbody><tfoot><tr><th scope="row">Total</th><td data-share="ee">'+money(eeSum)+'</td><td data-share="er">'+money(erSum)+'</td></tr></tfoot></table>'):'';
 // Deductions, grouped; the absent and late dates behind "See dates" under Attendance
 const lateWhat=[has(p.late_count)&&n('late_count')?count(p.late_count,'time','times'):'',has(p.late_minutes)&&n('late_minutes')?dur(p.late_minutes):''].filter(Boolean).join(', ');
 const groups=[['Attendance',[['Absent',has(p.absent_days)&&n('absent_days')?days(p.absent_days):'',n('absent_deduction')],['Late',lateWhat,n('late_deduction')]].filter(([,,v])=>v>0)],
  ['Contributions',eeSum>0?[['SSS, PhilHealth & Pag-IBIG','your share',eeSum]]:[]],
  ['Loans & advances',Object.entries(loans).filter(([k])=>has(p[k])).map(([k,l])=>[l,'',n(k)])],
  ['Adjustments',[['Overpayment','',n('overpayment')],['Other deductions','',n('other_deductions')]].filter(([,,v])=>v>0)],
  ['Other',customOf(p).filter(c=>c.kind==='deduct'&&c.amount>0).map(c=>[c.name,mealNote(c),c.amount])]];
 if(p.has_breakdown!==true){const listed=groups.reduce((s,[,r])=>s+r.reduce((t,[,,v])=>t+Math.round(v*100),0),0),rest=Math.round(n('deductions')*100)-listed;if(rest>0)groups[3][1].push(['Other deductions','',rest/100]);}// saved before deductions were itemized
 const absentD=n('absent_deduction')?list(dd.absent).filter(x=>x&&x.date):[],lateD=n('late_deduction')?list(dd.late).filter(x=>x&&x.date):[];
 // "See dates" (redesign, 2026-10-05): a panel per group — a coloured dot, the name and its total — and each date as a
 // small calendar tile (weekday over the date; a late day's time, or "half day", under it)
 const dateParts=x=>{const d=new Date(String(x)+'T00:00:00Z');return isNaN(d)?['',String(x||'')]:[d.toLocaleDateString('en-US',{timeZone:'UTC',weekday:'short'}),d.toLocaleDateString('en-US',{timeZone:'UTC',month:'short',day:'numeric'})];};
 const group=(label,total,items,extra)=>items.length?'<div class="ep-dd-group" data-kind="'+label.toLowerCase()+'"><header><i aria-hidden="true"></i><b>'+label+'</b><span>'+esc(total)+'</span></header><ul>'+items.map(x=>{const [wd,md]=dateParts(x.date),more=extra(x);return '<li><small>'+esc(wd)+'</small><b>'+esc(md)+'</b>'+(more?'<em>'+esc(more)+'</em>':'')+'</li>';}).join('')+'</ul></div>':'';
 const datesHtml=absentD.length||lateD.length?'<details class="ep-ded-dates"><summary>See dates</summary><div class="ep-ded-groups">'+
  group('Absent',has(p.absent_days)&&n('absent_days')?days(p.absent_days):count(absentD.length,'day','days'),absentD,x=>x.kind==='half-day'?'half day':x.source==='unpaid-leave'?'unpaid leave':'')+
  group('Late',count(lateD.length,'time','times')+(has(p.late_minutes)&&n('late_minutes')>0?' · '+dur(p.late_minutes):''),lateD,x=>num(x.minutes)>0?dur(x.minutes):'marked late')+'</div></details>':'';
 const groupsHtml=groups.filter(([,r])=>r.length).map(([t,r])=>'<div class="ep-doc-group"><p>'+t+'</p><ul class="ep-doc-rows">'+r.map(([l,d,v])=>row(esc(l),d,v,'−')).join('')+'</ul>'+(t==='Attendance'?datesHtml:'')+'</div>').join('');
 const dedCard=card('ded',docIcons.down,'Deductions',groupsHtml||'<p class="ep-doc-none">No deductions this period.</p>','<div class="ep-doc-total"><span>Total deductions</span><b>'+minus(ded)+'</b></div>');
 // the summary, HR's note, when it was last updated
 const summary='<section class="ep-doc-summary"><dl><div><dt>Gross earnings</dt><dd>'+money(gross)+'</dd></div><div><dt>Total deductions</dt><dd>'+minus(ded)+'</dd></div></dl><div class="ep-doc-net'+(take<0?' is-negative':'')+'"><span>Take-home pay</span><strong>'+money(take)+'</strong></div></section>';
 const noteHtml=p.notes?'<aside class="ep-doc-note"><i aria-hidden="true">'+slipIcons.note+'</i><div><b>Note from the admin</b><p>'+esc(p.notes)+'</p></div></aside>':'';
 const updated=p.updated_at&&!isNaN(new Date(p.updated_at))?new Date(p.updated_at).toLocaleDateString('en-US',{timeZone:'Asia/Manila',month:'short',day:'numeric',year:'numeric'}):'';
 // Attendance this cutoff (user's request, 2026-10-03): on time, late, absent (and leave when there is any) for this
 // payslip's employee — from the counts saved with it. On time = the days present that were not late or undertime (a day
 // the admin set to Present counts, as on the attendance page); the days present are saved from Oct 3, 2026 ("—" before).
 let attHtml='';
 if(p.has_breakdown===true&&(has(p.absent_days)||has(p.late_count))){const onTime=has(dd.present_days)?Math.max(0,num(dd.present_days)-n('late_count')-n('undertime_days')):null;
  const tile=(kind,label,value,unit,sub)=>'<div class="ep-att-tile" data-kind="'+kind+'"><span class="ep-att-label"><i aria-hidden="true"></i>'+label+'</span><b>'+value+'<small>'+unit+'</small></b>'+(sub?'<em>'+sub+'</em>':'')+'</div>';
  const ab=n('absent_days'),lc=n('late_count'),lv=n('leave_days');
  // Saturdays (owner's rule, 2026-10-09): how many of the cutoff's Saturdays are paid (each in full since 2026-12-09)
  const sat=list(dd.saturdays).filter(x=>x&&x.date),satOk=sat.filter(x=>x.paid&&!x.upcoming).length,satShown=sat.some(x=>!x.upcoming);
  // made before its cutoff was over: it counts the days so far and updates by itself until the cutoff ends
  const openNote=dd.open===true?'<p class="ep-att-note is-open"><b>Not final yet.</b> '+(dd.counted_through?'Counted through '+esc(day(dd.counted_through))+'. ':'')+'This payslip updates by itself as each day is counted'+(dd.period_end?', until the cutoff ends ('+esc(day(dd.period_end))+')':'')+'.</p>':'';
  attHtml='<section class="ep-doc-att" aria-label="Attendance this cutoff"><p class="ep-att-title">Attendance this cutoff'+(dd.open===true?' <span class="ep-att-open">so far</span>':'')+'</p>'+openNote+'<div class="ep-att-tiles">'+
   tile('on','On time',onTime==null?'—':onTime,onTime==null?'':onTime===1?'day':'days',onTime==null?'Not recorded':'')+
   tile('late','Late',lc,lc===1?'time':'times',has(p.late_minutes)&&n('late_minutes')>0?dur(p.late_minutes):'')+
   tile('absent','Absent',ab,ab===1||ab===0.5?'day':'days','')+
   (lv>0?tile('leave','On leave',lv,lv===1||lv===0.5?'day':'days',''):'')+
   (satShown?tile('sat','Saturdays',satOk,'paid','No work'):'')+'</div></section>';}
 return '<article class="ep-doc">'+bar+'<div class="ep-doc-scroll">'+hero+person+attHtml+'<div class="ep-doc-body"><div class="ep-doc-col">'+earnCard+govCard+'</div><div class="ep-doc-col">'+dedCard+'</div>'+summary+noteHtml+(opts.sign!=null?opts.sign:slipSignHtml(p,me))+'</div>'+
  '<footer class="ep-doc-foot">Issued by the admin'+(updated?' · Updated '+esc(updated):'')+'</footer></div></article>';
}
// The lines of a payslip as plain data - what slipDoc above shows - for the printed payslips (payslip-print.js; owner asked
// 2026-10-13: four employees' payslips on one A4 sheet, each looking like the payslip on the phone). Keep it in step with
// slipDoc: the same lines, amounts and totals.
function slipLines(p,dates){
 const n=k=>Number(p[k])||0,cents2=k=>Math.round(n(k)*100),second=Number(p.period)===2;
 const dd=p.attendance_detail&&typeof p.attendance_detail==='object'&&!Array.isArray(p.attendance_detail)?p.attendance_detail:{};
 const md=x=>x.toLocaleDateString('en-US',{timeZone:'UTC',month:'short',day:'numeric'}),ymdDate=s=>{const x=new Date(String(s)+'T00:00:00Z');return isNaN(x)?null:x;};
 let covers=dd.period_start&&dd.period_end&&ymdDate(dd.period_start)&&ymdDate(dd.period_end)?md(ymdDate(dd.period_start))+' – '+md(ymdDate(dd.period_end)):'';
 if(!covers&&dates&&window.PayrollCalendar){const [y,m]=String(p.month).split('-').map(Number);const s=y&&m?window.PayrollCalendar.schedule(y,m,dates)[second?1:0]:null;if(s&&s.start&&s.end&&!isNaN(s.start)&&!isNaN(s.end))covers=md(s.payStart||s.start)+' – '+md(s.end);}
 const gross=earnKeys.reduce((s,k)=>s+cents2(k),0)/100;
 const gov=Object.entries(contrib).map(([k,l])=>[l,n(k),n(k+'_er')]).filter(([,ee,er])=>ee>0||er>0),eeSum=gov.reduce((s,[,ee])=>s+Math.round(ee*100),0)/100,erSum=gov.reduce((s,[,,er])=>s+Math.round(er*100),0)/100;
 const paidDays=num(dd.pay_days),basicDays=(paidDays>0||dd.open===true)&&n('daily_rate')>0&&Math.round(n('daily_rate')*paidDays*100)===cents2('basic')?count(paidDays,'day','days')+(dd.open===true?' so far':''):'';
 const earn=[['Basic pay',basicDays,n('basic'),1],['Transportation allowance','',n('transport_allowance')],['Medical allowance','',n('medical_allowance')],['Other allowance','',n('allowance')],['Overtime pay',n('overtime_hours')>0?hrs(n('overtime_hours')):'',n('overtime'),1],['Night differential',n('night_diff_hours')>0?hrs(n('night_diff_hours')):'',n('night_diff')],['Excess hours',n('excess_hours')>0?hrs(n('excess_hours')):'',n('excess_pay')],['Regular holiday',n('holiday_regular_days')>0?days(n('holiday_regular_days')):'',n('holiday_regular_pay')],['Special holiday',n('holiday_special_days')>0?days(n('holiday_special_days')):'',n('holiday_special_pay')]].filter(([,,v,always])=>always||Math.round(v*100)>0).map(([l,d,v])=>[l,d,v]).concat(customOf(p).filter(c=>c.kind==='add'&&c.amount>0).map(c=>[c.name,mealNote(c),c.amount]));
 const lateWhat=[has(p.late_count)&&n('late_count')?count(p.late_count,'time','times'):'',has(p.late_minutes)&&n('late_minutes')?dur(p.late_minutes):''].filter(Boolean).join(', ');
 const groups=[['Attendance',[['Absent',has(p.absent_days)&&n('absent_days')?days(p.absent_days):'',n('absent_deduction')],['Late',lateWhat,n('late_deduction')]].filter(([,,v])=>v>0)],
  ['Contributions',eeSum>0?[['SSS, PhilHealth & Pag-IBIG','your share',eeSum]]:[]],
  ['Loans & advances',Object.entries(loans).filter(([k])=>has(p[k])).map(([k,l])=>[l,'',n(k)])],
  ['Adjustments',[['Overpayment','',n('overpayment')],['Other deductions','',n('other_deductions')]].filter(([,,v])=>v>0)],
  ['Other',customOf(p).filter(c=>c.kind==='deduct'&&c.amount>0).map(c=>[c.name,mealNote(c),c.amount])]];
 if(p.has_breakdown!==true){const listed=groups.reduce((s,[,r])=>s+r.reduce((t,[,,v])=>t+Math.round(v*100),0),0),rest=Math.round(n('deductions')*100)-listed;if(rest>0)groups[3][1].push(['Other deductions','',rest/100]);}// saved before deductions were itemized
 // attendance this cutoff, and its Saturdays (how many are paid)
 const att=p.has_breakdown===true&&(has(p.absent_days)||has(p.late_count))?{onTime:has(dd.present_days)?Math.max(0,num(dd.present_days)-n('late_count')-n('undertime_days')):null,late:n('late_count'),lateTime:has(p.late_minutes)&&n('late_minutes')>0?dur(p.late_minutes):'',absent:n('absent_days'),leave:n('leave_days')}:null;
 const sats=list(dd.saturdays).filter(x=>x&&x.date),sat=att&&sats.some(x=>!x.upcoming)?{paid:sats.filter(x=>x.paid&&!x.upcoming).length}:null;
 const signed=p.signature_state==='signed'&&p.signature&&p.signature.id!=null;
 return {month:String(p.month||''),monthLabel:monthName(p.month),period:second?2:1,covers,payday:payday(p,dates).replace(/ payday$/,''),
  open:dd.open===true,through:dd.open===true&&dd.counted_through?day(dd.counted_through):'',
  earn,gross,groups:groups.filter(([,r])=>r.length),deductions:n('deductions'),take:net(p),gov,eeSum,erSum,att,sat,notes:typeof p.notes==='string'?p.notes.trim():'',
  updated:p.updated_at&&!isNaN(new Date(p.updated_at))?new Date(p.updated_at).toLocaleDateString('en-US',{timeZone:'Asia/Manila',month:'short',day:'numeric',year:'numeric'}):'',
  sign:{state:dd.open===true?'open':p.signature_state||'unsigned',id:signed?p.signature.id:null,at:signed?signedAt(p.signature.signed_at).replace(/^ · /,''):''}};
}
// The signed payslip as a PDF (owner, 2026-11-19 - signed-payslips.js): a button on the signature card once it is signed,
// the employee's own and HR's View of anyone's - never on the payslip's picture (payslip-photo.html), which is what the
// PDF is made of. The server makes the PDF right after the signature; until it is there the button says so in words.
const signedPdfHtml=(p,who)=>document.body&&document.body.classList.contains('payslip-photo-page')||!p||!p.month?'':'<div class="ep-signed-pdf-row"><button type="button" class="ep-signed-pdf" data-signed-pdf="'+esc('/api/payslips/signed-pdf?month='+encodeURIComponent(p.month)+'&period='+(Number(p.period)===2?2:1)+(who!=null?'&employee_id='+encodeURIComponent(who):''))+'">Download PDF</button><p class="ep-signed-pdf-status" role="status"></p></div>';
(()=>{const style=document.createElement('style');style.textContent=`
 .ep-signed-pdf-row{margin:12px 0 0;display:grid;justify-items:start;gap:6px}
 .ep-signed-pdf{display:inline-flex;align-items:center;gap:8px;margin:0;padding:9px 14px;border:1.5px solid #bfe7e1;border-radius:10px;background:#fff;color:#0f766e;font:inherit;font-size:13.5px;font-weight:700;line-height:1.2;cursor:pointer;box-shadow:none}
 .ep-signed-pdf::before{content:'';width:16px;height:16px;flex:none;background:currentColor;-webkit-mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 3v12'/%3E%3Cpath d='m7 10 5 5 5-5'/%3E%3Cpath d='M5 21h14'/%3E%3C/svg%3E") center/contain no-repeat;mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 3v12'/%3E%3Cpath d='m7 10 5 5 5-5'/%3E%3Cpath d='M5 21h14'/%3E%3C/svg%3E") center/contain no-repeat}
 .ep-signed-pdf:hover:not(:disabled){background:#ecf8f6}
 .ep-signed-pdf:disabled{opacity:.6;cursor:default}
 .ep-signed-pdf-status{margin:0;font-size:12.5px;color:#64748b}
 .ep-signed-pdf-status:empty{display:none}
 html[data-theme=dark] .ep-signed-pdf{background:#1e293b;border-color:#1f5257;color:#99f6e4}
 html[data-theme=dark] .ep-signed-pdf:hover:not(:disabled){background:#272f45}
 html[data-theme=dark] .ep-signed-pdf-status{color:#94a3b8}
 @media (max-width:600px){.ep-signed-pdf{width:100%;justify-content:center;height:46px}.ep-signed-pdf-row{justify-items:stretch}}`;document.head.append(style);
 document.addEventListener('click',async e=>{const b=e.target.closest('[data-signed-pdf]');if(!b||b.disabled)return;const said=b.parentElement.querySelector('.ep-signed-pdf-status');
  b.disabled=true;if(said)said.textContent='Getting the PDF…';
  try{const r=await fetch(b.dataset.signedPdf,{cache:'no-store',credentials:'same-origin'});
   if(!r.ok){const j=await r.json().catch(()=>null);if(said)said.textContent=(j&&j.message)||'The PDF could not be downloaded. Try again in a moment.';return;}
   const blob=await r.blob(),cd=r.headers.get('Content-Disposition')||'',m=/filename\*=UTF-8''([^;]+)/i.exec(cd)||/filename="([^"]+)"/i.exec(cd);let name='Payslip (signed).pdf';try{if(m)name=decodeURIComponent(m[1]);}catch{name=m[1];}
   const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);if(said)said.textContent='';}
  catch{if(said)said.textContent='The PDF could not be downloaded. Check the connection and try again.';}
  finally{b.disabled=false;}});})();
// The employee's signature on a payslip as HR sees it (the editor's preview, Create payroll's View): signed (the signature
// and when; opts.changing warns that saving the changes asks for a new one), changed after signing, not signed yet, or —
// before the first save (no state yet) — signed after saving
function hrSignHtml(slip,name,opts={}){const st=slip.signature_state,who=esc(name);
 const card=(state,chip,body)=>'<section class="ep-doc-card ep-sign" data-kind="sign" data-state="'+state+'"><header><span class="ep-doc-ico" aria-hidden="true">'+docIcons.pen+'</span><h4>Employee signature</h4><span class="ep-sign-state" data-state="'+state+'">'+chip+'</span></header>'+body+'</section>';
 const waiting=text=>'<div class="ep-sign-paper is-empty"><span>'+text+'</span></div>';
 if(!st)return card('unsigned','After saving',waiting(who+' signs here once you save this payslip'));
 if(st==='signed'&&slip.signature)return card('signed','Signed','<div class="ep-sign-paper"><img src="/api/payslips/signature/'+encodeURIComponent(slip.signature.id)+'" alt="'+who+'’s signature"></div><p class="ep-sign-meta"><b>Signed by '+who+'</b>'+esc(signedAt(slip.signature.signed_at))+'</p>'+(opts.changing?'<p class="ep-sign-alert">Saving these changes asks '+who+' to sign again.</p>':slip.employee_id!=null?signedPdfHtml(slip,slip.employee_id):''));
 if(st==='changed')return card('changed','Sign again','<p class="ep-sign-alert">The amounts changed after '+who+' signed, so '+who+' is asked to sign again.</p>'+waiting('Waiting for '+who+'’s new signature'));
 return card('unsigned','Not signed yet',waiting('Waiting for '+who+'’s signature'));}
// a profile photo that can't load leaves the initials
const dropDocPhoto=e=>{if(e.target instanceof HTMLImageElement&&e.target.closest('.ep-doc-avatar'))e.target.remove();};
// Phones: a payslip sheet slides down by a swipe - from its top bar, or from anywhere while it is scrolled to the top (not
// on a signature pad); a short or slow swipe springs back. The employee's window and HR's (owner, 2026-10-29: HR's payslip
// on a phone "like on the employee"). (The whole payslip scrolls on phones since the same day - the strip goes up with it;
// the part under the strip did before: whichever has scrolled counts.)
// The handle stays (owner, 2026-11-20: "when clicking the payslip the slide down to close is not working"; chose "Handle
// that stays"): the strip with the grab bar went up with the payslip, so once it was scrolled a slide only scrolled it back.
// A strip pinned to the sheet's top (.ep-grab) keeps the grab bar in sight - over the purple top it is clear, past it the
// payslip's own colour with a soft edge - and a slide from it closes the sheet however far it is scrolled. A mouse (a
// narrow window on a computer) slides it from the strip or the top bar too. The rest of the payslip still scrolls.
const HANDLE='.ep-doc-bar, .ep-grab';
const bgOf=el=>{for(let e=el;e;e=e.parentElement){const c=getComputedStyle(e).backgroundColor;if(c&&c!=='transparent'&&!/^rgba\(\d+, \d+, \d+, 0\)$/.test(c))return c;}return '';};
const paintGrab=dlg=>{const g=dlg.querySelector(':scope > .ep-grab'),doc=dlg.querySelector('.ep-doc');if(!g||!doc||!dlg.open)return;
 const top=doc.querySelector('.ep-doc-hero')||doc.querySelector('.ep-doc-bar'),light=!top||top.getBoundingClientRect().bottom-dlg.getBoundingClientRect().top<g.offsetHeight+4;
 if(light===g.classList.contains('is-light'))return;g.classList.toggle('is-light',light);g.style.backgroundColor=light?bgOf(doc.querySelector('.ep-doc-scroll')||doc):'';};
const pinGrab=dlg=>{if(!dlg.querySelector(':scope > .ep-grab')){const g=document.createElement('span');g.className='ep-grab';g.setAttribute('aria-hidden','true');dlg.append(g);}dlg.classList.add('has-grab');paintGrab(dlg);requestAnimationFrame(()=>paintGrab(dlg));}; // (a sheet not open yet is painted once it is)
const pullDown=dlg=>{const scrolled=()=>[dlg.querySelector('.ep-doc'),dlg.querySelector('.ep-doc-scroll')].some(el=>el&&el.scrollTop>0);let y0=null,dy=0,t0=0,mouse=null;
 const reset=()=>{y0=null;dlg.style.transition='transform .22s cubic-bezier(.2, .8, .2, 1)';dlg.style.transform='';};
 dlg.addEventListener('touchstart',e=>{if(e.touches.length!==1||dlg.classList.contains('is-closing')||e.target.closest('.ep-sign-pad'))return;if(!e.target.closest(HANDLE)&&scrolled())return;y0=e.touches[0].clientY;dy=0;t0=Date.now();dlg.style.transition='none';},{passive:true});
 dlg.addEventListener('touchmove',e=>{if(y0==null)return;dy=e.touches[0].clientY-y0;if(dy<=0){dlg.style.transform='';return;}if(e.cancelable)e.preventDefault();dlg.style.transform='translateY('+dy+'px)';},{passive:false});
 const end=()=>{if(y0==null)return;const fast=dy/Math.max(1,Date.now()-t0)>.6;if(dy>110||(dy>40&&fast)){y0=null;dlg.classList.add('is-closing','is-swiped');dlg.style.transition='transform .2s ease-in';dlg.style.transform='translateY(105%)';setTimeout(()=>{if(dlg.open)dlg.close();},200);}else reset();};
 dlg.addEventListener('touchend',end);dlg.addEventListener('touchcancel',reset);
 // a mouse: from the strip or the top bar (not their buttons); the press is held by what was pressed, so no click lands on the sheet
 dlg.addEventListener('pointerdown',e=>{if(e.pointerType!=='mouse'||e.button>0||dlg.classList.contains('is-closing'))return;const h=e.target.closest(HANDLE);if(!h||e.target.closest('button, a, input'))return;
  e.preventDefault();mouse=h;try{h.setPointerCapture(e.pointerId);}catch{}y0=e.clientY;dy=0;t0=Date.now();dlg.style.transition='none';});
 dlg.addEventListener('pointermove',e=>{if(!mouse||y0==null)return;dy=e.clientY-y0;dlg.style.transform=dy>0?'translateY('+dy+'px)':'';});
 dlg.addEventListener('pointerup',()=>{if(!mouse)return;mouse=null;end();});
 dlg.addEventListener('pointercancel',()=>{if(!mouse)return;mouse=null;reset();});
 pinGrab(dlg);dlg.addEventListener('scroll',()=>paintGrab(dlg),true);};
(()=>{const style=document.createElement('style');style.textContent=`@media (max-width:700px){
 dialog.ep-slip-dialog>.ep-grab{position:absolute;top:0;left:0;right:0;z-index:8;display:block;height:22px;touch-action:none;cursor:grab;transition:box-shadow .18s ease}
 dialog.ep-slip-dialog>.ep-grab::before{content:'';position:absolute;top:7px;left:50%;width:44px;height:5px;margin-left:-22px;border-radius:999px;background:#ffffff80;transition:background-color .18s ease}
 dialog.ep-slip-dialog>.ep-grab.is-light{box-shadow:0 8px 14px -12px rgba(15,23,42,.5)}
 dialog.ep-slip-dialog>.ep-grab.is-light::before{background:#94a3b8}
 html[data-theme=dark] dialog.ep-slip-dialog>.ep-grab.is-light::before{background:#5b6b84}
 dialog.ep-slip-dialog.has-grab .ep-doc-bar::before{opacity:0!important}
 dialog.ep-slip-dialog.has-grab .ep-doc-bar>:is(button,.ep-doc-pdf-wrap){position:relative;z-index:9}}
 @media (prefers-reduced-motion:reduce){dialog.ep-slip-dialog>.ep-grab,dialog.ep-slip-dialog>.ep-grab::before{transition:none}}`;document.head.append(style);})();
// The × at hand on a long payslip (2026-11-19, user: "this should be float, cuz when I scroll long info it close it we
// scroll up again"; chose "a floating × after scrolling"). On computers the whole payslip scrolls and its strip, with
// its ×, goes up with it (owner, 2026-10-28); a second × - the same look, close-buttons.css - comes into the window's
// corner once the strip is out of sight, and goes again at the top. A window whose strip stays at the top keeps its own
// ×; phones keep the sheet's way (slid down). Called again when the payslip is drawn anew (signing).
function floatClose(dlg){
 if(matchMedia('(max-width: 700px)').matches)return;
 const doc=dlg.querySelector('.ep-doc'),bar=doc&&doc.querySelector(':scope > .ep-doc-bar');
 dlg.querySelector(':scope > .ep-doc-float-close')?.remove();
 if(!bar||!/auto|scroll/.test(getComputedStyle(doc).overflowY))return;
 const x=document.createElement('button');x.type='button';x.className='ep-doc-close ep-doc-float-close';x.dataset.closeSlip='';x.setAttribute('aria-label','Close payslip');x.tabIndex=-1;dlg.append(x);
 const sync=()=>{const on=doc.scrollTop>bar.offsetHeight;x.classList.toggle('is-shown',on);x.tabIndex=on?0:-1;};
 doc.addEventListener('scroll',sync,{passive:true});sync();}
(()=>{const style=document.createElement('style');style.textContent=`
 dialog.ep-slip-dialog>button.ep-doc-float-close:not(#_):not(#_):not(#_){position:absolute;top:16px;right:18px;left:auto;bottom:auto;z-index:6;margin:0;opacity:0;visibility:hidden;transform:translateY(-6px) scale(.9);box-shadow:0 10px 24px -10px rgba(15,23,42,.55);transition:opacity .18s ease,transform .18s ease,visibility 0s linear .18s}
 dialog.ep-slip-dialog>button.ep-doc-float-close.is-shown:not(#_):not(#_):not(#_){opacity:1;visibility:visible;transform:none;transition:opacity .18s ease,transform .18s ease,visibility 0s}
 dialog.ep-slip-dialog>button.ep-doc-float-close.is-shown:not(#_):not(#_):not(#_):active{transform:scale(.92)}
 @media (prefers-reduced-motion:reduce){dialog.ep-slip-dialog>button.ep-doc-float-close:not(#_):not(#_):not(#_){transition:none}}
 @media (max-width:700px){dialog.ep-slip-dialog>button.ep-doc-float-close:not(#_):not(#_):not(#_){display:none}}`;document.head.append(style);})();
// A payslip in the employee's payslip window, over HR's page (the editor's Full view, Create payroll's View). Esc, × or a
// click outside closes it; the focus goes back to `from`. Phones: the employee's sheet - no ×, swiped down or a tap above
// it closes it (admin-payroll.css), and it takes the focus itself.
// onEdit (the admin's View only, owner asked 2026-11-09: "add a edit payslip when clicking the row in the 15th and 30th"):
// an "Edit payslip" button beside the × - this window closes and onEdit opens the payslip's editor. (Not on the server's
// payslip photos: payslip-photo.js opens the view without it.)
function openSlipWindow(html,label,from,onEdit){const full=document.createElement('dialog');full.className='ep-slip-dialog ep-doc-host pp-full-dialog';full.setAttribute('aria-label',label);
 full.innerHTML=html;document.body.append(full);let editing=false;
 if(typeof onEdit==='function'){const bar=full.querySelector('.ep-doc-bar'),x=bar&&bar.querySelector('[data-close-slip]');if(bar){const b=document.createElement('button');b.type='button';b.className='ep-doc-edit';b.dataset.editSlip='';b.setAttribute('aria-label','Edit this payslip');
  b.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg><span>Edit<span class="ep-doc-edit-more">&nbsp;payslip</span></span>';bar.insertBefore(b,x||null);}}
 const shut=()=>{if(full.classList.contains('is-closing'))return;if(matchMedia('(prefers-reduced-motion: reduce)').matches){full.close();return;}full.classList.add('is-closing');setTimeout(()=>{if(full.open)full.close();},190);};
 // (computers: only its × or Esc closes it, not a click outside - owner asked 2026-10-20; phones: a tap outside too, as before)
 full.addEventListener('cancel',ev=>{ev.preventDefault();shut();});full.addEventListener('click',ev=>{if(ev.target.closest('[data-edit-slip]')){editing=true;shut();return;}if(ev.target.closest('[data-close-slip]')||(ev.target===full&&matchMedia('(max-width: 700px)').matches))shut();});
 full.addEventListener('close',()=>{full.remove();if(editing){onEdit();return;}if(from&&from.isConnected)from.focus({preventScroll:true});});full.addEventListener('error',dropDocPhoto,true);
 const phone=matchMedia('(max-width: 700px)').matches;if(phone){pullDown(full);full.tabIndex=-1;}
 full.showModal();(phone?full:full.querySelector('[data-close-slip]')).focus({preventScroll:true});floatClose(full);}
// Create payroll's View: a saved payslip as the employee sees it (their details and pay dates load first; without them the
// payslip still opens, with what the list knows)
window.openPayslipView=async(p,emp,from,opts)=>{const id=emp.id,name=emp.full_name||emp.username||'Employee';
 const [me,dates]=await Promise.all([fetch('/api/employees/'+encodeURIComponent(id),{cache:'no-store'}).then(r=>r.ok?r.json():null).catch(()=>null),
  fetch('/api/payroll-dates?employee_id='+encodeURIComponent(id)).then(r=>r.ok?r.json():null).then(r=>Array.isArray(r)?r:null).catch(()=>null)]);
 openSlipWindow(slipDoc(p,me&&String(me.id)===String(id)?me:{...emp,full_name:name},dates,{sign:hrSignHtml(p,name)}),'Payslip, '+name+', '+monthName(p.month)+', '+(Number(p.period)===2?'second':'first')+' pay period',from,opts&&opts.edit);};
// The employee's signature on a payslip (user's rules): each payslip is signed to acknowledge it; a signature is final;
// HR changing the amounts afterwards asks for a new one. Signed: the signature and when. Not signed (or changed): a pad to
// draw it on, a confirmation tick and "Sign payslip".
const isOpenSlip=p=>!!(p&&p.attendance_detail&&typeof p.attendance_detail==='object'&&p.attendance_detail.open===true);
const signChip=p=>{if(isOpenSlip(p))return '<span class="ep-slip-item-sign" data-state="open">Not final yet</span>';const st=p.signature_state||'unsigned';return '<span class="ep-slip-item-sign" data-state="'+st+'">'+(st==='signed'?'Signed':st==='changed'?'Sign again':'Needs your signature')+'</span>';};
function slipSignHtml(p,me){const st=p.signature_state||'unsigned',name=me?esc(me.full_name||me.username||''):'';
 // not final yet: it still changes as days are counted, so it is signed after the cutoff ends
 if(isOpenSlip(p)){const end=p.attendance_detail.period_end;return '<section class="ep-doc-card ep-sign" data-kind="sign" data-state="open"><header><span class="ep-doc-ico" aria-hidden="true">'+docIcons.pen+'</span><h4>Your signature</h4><span class="ep-sign-state" data-state="open">Not final yet</span></header>'+
  '<p class="ep-sign-intro">This payslip is still being counted. You can sign it once it is final'+(end?' — after the cutoff ends ('+esc(day(end))+')':'')+'.</p></section>';}
 const head='<header><span class="ep-doc-ico" aria-hidden="true">'+docIcons.pen+'</span><h4>Your signature</h4><span class="ep-sign-state" data-state="'+st+'">'+(st==='signed'?'Signed':st==='changed'?'Sign again':'Not signed yet')+'</span></header>';
 if(st==='signed'&&p.signature)return '<section class="ep-doc-card ep-sign" data-kind="sign" data-state="signed">'+head+'<div class="ep-sign-paper"><img src="/api/payslips/signature/'+encodeURIComponent(p.signature.id)+'" alt="Your signature"></div>'+
  '<p class="ep-sign-meta"><b>Signed'+(name?' by '+name:'')+'</b>'+esc(signedAt(p.signature.signed_at))+'</p><p class="ep-sign-note">Your signature is final. Your admin keeps a copy with this payslip.</p>'+signedPdfHtml(p,null)+'</section>';
 const before=st==='changed'?list(p.signatures)[0]:null;
 return '<section class="ep-doc-card ep-sign" data-kind="sign" data-state="'+st+'">'+head+
  (st==='changed'?'<p class="ep-sign-alert">Your admin updated this payslip after you signed it'+(before?' on '+esc(signedAt(before.signed_at).replace(/^ · /,'')):'')+'. Check the amounts, then sign again.</p>':'<p class="ep-sign-intro">Sign below to confirm you received this payslip.</p>')+
  '<div class="ep-sign-pad"><canvas aria-label="Signature pad — draw your signature here"></canvas><span class="ep-sign-hint" aria-hidden="true">Sign here</span><span class="ep-sign-line" aria-hidden="true"></span><button type="button" class="ep-sign-clear" data-sign-clear hidden>Clear</button></div>'+
  '<label class="ep-sign-agree"><input type="checkbox" data-sign-agree><span>I confirm I received this payslip and checked the amounts. My signature is final.</span></label>'+
  '<div class="ep-sign-actions"><p class="ep-sign-status" role="status"></p><button type="button" class="ep-sign-submit" data-sign-submit disabled>Sign payslip</button></div></section>';
}
// The pad: draw with a finger, pen or mouse (smooth strokes); Clear starts over; "Sign payslip" (after the tick) sends the
// drawing cropped to the ink. onSigned(signature) gets the saved signature.
function wireSignPad(root,p,onSigned){const card=root.querySelector('.ep-sign:not([data-state="signed"])');if(!card||!card.querySelector('canvas'))return;
 const canvas=card.querySelector('canvas'),ctx=canvas.getContext('2d'),pad=card.querySelector('.ep-sign-pad'),agree=card.querySelector('[data-sign-agree]'),submit=card.querySelector('[data-sign-submit]'),clearBtn=card.querySelector('[data-sign-clear]'),status=card.querySelector('.ep-sign-status');
 const dpr=Math.min(2,window.devicePixelRatio||1),INK='#18233f';let lw=0,lh=0,ink=0,box=null,drawing=false,last=null,mid=null;
 const sync=()=>{pad.classList.toggle('is-drawn',ink>0);clearBtn.hidden=!ink;submit.disabled=ink<12||!agree.checked;};
 const setup=()=>{lw=canvas.offsetWidth;lh=canvas.offsetHeight;canvas.width=Math.round(lw*dpr);canvas.height=Math.round(lh*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);ctx.lineCap='round';ctx.lineJoin='round';ctx.lineWidth=2.6;ctx.strokeStyle=INK;ctx.fillStyle=INK;ink=0;box=null;sync();};
 const at=e=>{const r=canvas.getBoundingClientRect();return {x:(e.clientX-r.left)*lw/r.width,y:(e.clientY-r.top)*lh/r.height};};
 const grow=q=>{box=box?{x0:Math.min(box.x0,q.x),y0:Math.min(box.y0,q.y),x1:Math.max(box.x1,q.x),y1:Math.max(box.y1,q.y)}:{x0:q.x,y0:q.y,x1:q.x,y1:q.y};};
 canvas.addEventListener('pointerdown',e=>{if(e.button>0||submit.textContent!=='Sign payslip')return;e.preventDefault();canvas.setPointerCapture(e.pointerId);drawing=true;last=mid=at(e);grow(last);ctx.beginPath();ctx.arc(last.x,last.y,1.3,0,Math.PI*2);ctx.fill();ink++;sync();});
 canvas.addEventListener('pointermove',e=>{if(!drawing)return;const evs=e.getCoalescedEvents?e.getCoalescedEvents():[];for(const ev of evs.length?evs:[e]){const q=at(ev),m={x:(last.x+q.x)/2,y:(last.y+q.y)/2};ctx.beginPath();ctx.moveTo(mid.x,mid.y);ctx.quadraticCurveTo(last.x,last.y,m.x,m.y);ctx.stroke();last=q;mid=m;grow(q);ink++;}sync();});
 const stop=()=>{if(!drawing)return;drawing=false;ctx.beginPath();ctx.moveTo(mid.x,mid.y);ctx.lineTo(last.x,last.y);ctx.stroke();};
 canvas.addEventListener('pointerup',stop);canvas.addEventListener('pointercancel',stop);
 clearBtn.addEventListener('click',()=>{ctx.clearRect(0,0,lw,lh);ink=0;box=null;status.textContent='';sync();});
 agree.addEventListener('change',sync);
 const png=()=>{const m=10,x0=Math.max(0,box.x0-m),y0=Math.max(0,box.y0-m),x1=Math.min(lw,box.x1+m),y1=Math.min(lh,box.y1+m),out=document.createElement('canvas');
  out.width=Math.max(1,Math.round((x1-x0)*dpr));out.height=Math.max(1,Math.round((y1-y0)*dpr));out.getContext('2d').drawImage(canvas,Math.round(x0*dpr),Math.round(y0*dpr),out.width,out.height,0,0,out.width,out.height);return out.toDataURL('image/png');};
 submit.addEventListener('click',async()=>{if(submit.disabled)return;submit.disabled=agree.disabled=clearBtn.disabled=true;submit.textContent='Signing…';status.textContent='';status.dataset.tone='';
  try{const r=await request('/api/payslips/sign',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({month:p.month,period:Number(p.period),image:png()})});onSigned(r.signature);}
  catch(error){status.textContent=error.message;status.dataset.tone='error';submit.textContent='Sign payslip';agree.disabled=clearBtn.disabled=false;sync();}});
 setup();
}
// One payslip in the list: the month (the newest is marked Latest), the pay period and payday, the take-home pay
function slipItem(p,i,dates){
 const second=Number(p.period)===2,when=payday(p,dates),take=net(p);
 return '<li><button type="button" class="ep-slip-item" data-slip="'+esc(p.month)+'-'+(second?2:1)+'"><span class="ep-slip-item-icon" aria-hidden="true">'+slipIcons.doc+'</span>'+
  '<span class="ep-slip-item-main"><strong>'+esc(monthName(p.month))+(i===0?' <em>Latest</em>':'')+'</strong><small>'+(second?'Second':'First')+' pay period'+(when?' · '+esc(when):'')+'</small>'+signChip(p)+'</span>'+
  '<span class="ep-slip-item-foot"><span class="ep-slip-item-pay"><small>Take-home pay</small><b'+(take<0?' class="is-negative"':'')+'>'+money(take)+'</b></span><span class="ep-slip-item-open"><span>View payslip</span><i class="ep-caret" aria-hidden="true"></i></span></span></button></li>';
}
document.addEventListener('DOMContentLoaded',()=>{const host=document.getElementById('employeePayslips');if(!host)return;const count=document.getElementById('payslipCount');let busy=false,last='',dates=null,byKey=new Map();
 // HR's saved pay dates (for the payday of each payslip; fetched again with every refresh, so a payday HR moves shows too)
 const loadDates=()=>fetch('/api/payroll-dates').then(r=>r.ok?r.json():null).then(rows=>{if(Array.isArray(rows))dates=rows;}).catch(()=>{});
 // the signed-in employee's own details for the payslip head (name, date hired, SSS / PhilHealth / TIN / Pag-IBIG numbers)
 let me=null;const meId=(()=>{try{const u=window.currentUser||JSON.parse(localStorage.getItem('hr-platform-current-user')||'null');return u&&(u.id||u.employee_id);}catch{return null;}})();
 const loadMe=()=>meId?fetch('/api/employees/'+encodeURIComponent(meId),{cache:'no-store'}).then(r=>r.ok?r.json():null).then(x=>{if(x&&String(x.id)===String(meId))me=x;}).catch(()=>{}):Promise.resolve();
 // a payslip opens in a window (a sheet from the bottom on phones); Esc, ×, or a click outside closes it
 const openSlip=(key,from)=>{const p=byKey.get(key);if(!p)return;const second=Number(p.period)===2;
  const dlg=document.createElement('dialog');dlg.className='ep-slip-dialog';dlg.setAttribute('aria-label','Payslip, '+monthName(p.month)+', '+(second?'second':'first')+' pay period');
  dlg.innerHTML=slipDoc(p,me,dates);document.body.append(dlg);
  const close=()=>{if(dlg.classList.contains('is-closing'))return;if(matchMedia('(prefers-reduced-motion: reduce)').matches){dlg.close();return;}dlg.classList.add('is-closing');setTimeout(()=>{if(dlg.open)dlg.close();},200);};
  dlg.addEventListener('cancel',e=>{e.preventDefault();close();});
  dlg.addEventListener('click',e=>{if(e.target===dlg||e.target.closest('[data-close-slip]'))close();});
  dlg.addEventListener('close',()=>{dlg.remove();if(from&&from.isConnected)from.focus({preventScroll:true});});
  // phones: no × (hidden there) — swipe the sheet down from its top bar, or from anywhere while it is scrolled to the top,
  // or tap above it; a short or slow swipe springs back
  const phone=matchMedia('(max-width: 700px)').matches;
  if(phone)pullDown(dlg);
  // "Download PDF" at the top of the payslip (owner, 2026-11-20: "add a download payslip via pdf"; chose "Button at the
  // top"): beside the period chip. A signed payslip downloads its signed PDF (the signature card's own button stays too);
  // until then the server keeps the PDF back (2026-11-19: downloadable once signed), so the button takes the employee to
  // the signature, which says to sign first. Its messages ("Getting the PDF…", "being made") show under it for a while.
  const addPdf=()=>{const bar=dlg.querySelector('.ep-doc-bar');if(!bar||bar.querySelector('.ep-doc-pdf'))return;
   const ready=!isOpenSlip(p)&&p.signature_state==='signed'&&!!p.signature,wrap=document.createElement('span');wrap.className='ep-doc-pdf-wrap';
   wrap.innerHTML='<button type="button" class="ep-doc-pdf" '+(ready?'data-signed-pdf="'+esc('/api/payslips/signed-pdf?month='+encodeURIComponent(p.month)+'&period='+(second?2:1))+'"':'data-pdf-first')+' aria-label="Download this payslip as a PDF">'+
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/></svg><span><span class="ep-doc-pdf-more">Download&nbsp;</span>PDF</span></button>'+
    '<p class="ep-signed-pdf-status ep-doc-pdf-say" role="status"></p>';
   bar.insertBefore(wrap,bar.querySelector('[data-close-slip]'));
   const say=wrap.querySelector('.ep-doc-pdf-say');let quiet=0;
   new MutationObserver(()=>{clearTimeout(quiet);if(say.textContent&&!/^Getting/.test(say.textContent))quiet=setTimeout(()=>{say.textContent='';},6000);}).observe(say,{childList:true,characterData:true,subtree:true});};
  const pointToSign=()=>{const card=dlg.querySelector('.ep-sign');if(!card)return;const note=card.querySelector('.ep-sign-status');
   if(note){note.textContent=(p.signature_state==='changed'?'Sign this payslip again first':'Sign this payslip first')+'; then you can download it as a PDF.';note.dataset.tone='';}
   card.classList.remove('is-pointed');void card.offsetWidth;card.classList.add('is-pointed');
   card.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});};
  dlg.addEventListener('click',e=>{if(e.target.closest('[data-pdf-first]'))pointToSign();});
  addPdf();
  // the window takes the focus itself on phones (no ×), so opening never jumps the scroll to a link inside it
  if(phone){dlg.tabIndex=-1;dlg.setAttribute('autofocus','');}
  dlg.showModal();if(!phone)dlg.querySelector('[data-close-slip]').focus({preventScroll:true});floatClose(dlg);
  // signing: the payslip is drawn again in place (scrolled to its signature, without the opening animation) and the list
  // updates; HR gets the signature with the payslip
  const signed=s=>{p.signatures=[{id:s.id,signed_at:s.signed_at,current:true},...list(p.signatures).map(x=>({...x,current:false}))];p.signature={id:s.id,signed_at:s.signed_at};p.signature_state='signed';
   if(!dlg.isConnected)return;const top=dlg.querySelector('.ep-doc-scroll').scrollTop,docTop=dlg.querySelector('.ep-doc').scrollTop;dlg.classList.add('is-updated');dlg.innerHTML=slipDoc(p,me,dates);
   const sc=dlg.querySelector('.ep-doc-scroll'),card=dlg.querySelector('.ep-sign');sc.scrollTop=top;dlg.querySelector('.ep-doc').scrollTop=docTop;if(card){card.classList.add('is-just-signed');card.scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});}
   addPdf();if(phone)pinGrab(dlg);
   if(!phone)dlg.querySelector('[data-close-slip]').focus({preventScroll:true});floatClose(dlg);load();};
  wireSignPad(dlg,p,signed);};
 host.addEventListener('click',e=>{const b=e.target.closest('[data-slip]');if(b)openSlip(b.dataset.slip,b);});
 // a profile photo that can't load leaves the initials
 document.addEventListener('error',e=>{const img=e.target;if(img instanceof HTMLImageElement&&img.closest('.ep-doc-avatar'))img.remove();},true);
 async function load(){if(busy)return;busy=true;try{const [slips]=await Promise.all([request('/api/payslips'),loadDates(),loadMe()]);const rows=slips.slice().sort((a,b)=>String(b.month).localeCompare(String(a.month))||Number(b.period)-Number(a.period));
  byKey=new Map(rows.map(p=>[p.month+'-'+(Number(p.period)===2?2:1),p]));
  const html=rows.length?'<ul class="ep-slip-list">'+rows.map((p,i)=>slipItem(p,i,dates)).join('')+'</ul>':'<div class="ep-empty">'+slipIcons.doc+'<strong>No payslips yet</strong><span>Your saved payslips will appear here after each pay period.</span></div>';
  if(html!==last){last=html;const had=host.contains(document.activeElement)&&document.activeElement.dataset.slip;host.innerHTML=html;if(had)host.querySelector('[data-slip="'+had+'"]')?.focus({preventScroll:true});}
  if(count){count.hidden=!rows.length;count.textContent=rows.length+(rows.length===1?' payslip':' payslips');}}catch(error){host.textContent=error.message;}finally{busy=false;}}
 // read again when something changed (hr-data-changed, from app.js), when the page is looked at again, and once a minute
 // while it is on screen (it was every 15 seconds until 2026-10-14)
 const loadShown=()=>{if(!document.hidden)load();};
 load();window.addEventListener('hr-data-changed',loadShown);document.addEventListener('visibilitychange',loadShown);setInterval(loadShown,60000);});
})();
