(()=>{
const monthInput=document.getElementById('payrollMonth');
const monthTrigger=document.getElementById('payrollMonthTrigger');
const monthText=document.getElementById('payrollMonthText');
monthInput.type='month';monthInput.removeAttribute('hidden');monthInput.value=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Manila',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()).slice(0,7);monthTrigger.hidden=true;
const listEl=document.getElementById('payrollEmployeeList');
const escapeHtml=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// (The "Probationary start" column, 2 months after the date hired, was removed: owner, 2026-12-09, "removed this"; the 13th
// month pay counts from the date hired since then - thirteenth-month.js.)
// A payslip a day of which changed after it was made (attendance_detail.stale, payslip-stale.js): the last change, in words
const staleText=d=>{const s=d&&d.stale,c=s&&Array.isArray(s.changes)?s.changes:[];if(!s)return '';const last=c[c.length-1];return 'Changed since it was made'+(last&&last.text?': '+escapeHtml(last.text):'')+(c.length>1?' · '+c.length+' changes':'')+'.';};
const initials=s=>String(s||'').split(' ').map(v=>v[0]).slice(0,2).join('');
// The employee's icon: their account's profile picture over their initials (the initials show while it loads, and stay
// when there is no picture or it can't be loaded)
const avatar=(emp,name)=>{const photo=typeof emp.profile_image==='string'?emp.profile_image.trim():'';
  return '<div class="payroll-employee-avatar'+(photo?' has-photo':'')+'" aria-hidden="true"><span>'+escapeHtml(initials(name))+'</span>'+(photo?'<img src="'+escapeHtml(photo)+'" alt="" loading="lazy" decoding="async">':'')+'</div>';};
document.addEventListener('error',e=>{const img=e.target;if(!(img instanceof HTMLImageElement)||!img.closest('.payroll-employee-avatar'))return;img.closest('.payroll-employee-avatar').classList.remove('has-photo');img.remove();},true);
const monthName=value=>{const [y,m]=String(value||'').split('-').map(Number);return y&&m?new Date(Date.UTC(y,m-1,1)).toLocaleDateString('en-US',{timeZone:'UTC',month:'long',year:'numeric'}):'Choose a month';};
// Motion (none with reduced motion), for the page and Payroll history: countTo counts a number to its new value from the
// one showing (fmt(value, done) writes it); a direct set (animate false) just writes it
const still=()=>matchMedia('(prefers-reduced-motion: reduce)').matches,EASE='cubic-bezier(.2, .8, .2, 1)';
const countTo=(el,to,fmt=v=>String(Math.round(v)),animate=true)=>{cancelAnimationFrame(el._raf);const from=Number.isFinite(el._cur)?el._cur:to;el._cur=to;
  if(!animate||from===to||still()){el.textContent=fmt(to,true);return;}
  const t0=performance.now(),tick=t=>{const k=Math.min(1,(t-t0)/450),done=k>=1,v=done?to:from+(to-from)*(1-Math.pow(1-k,3));el._cur=v;el.textContent=fmt(v,done);if(!done)el._raf=requestAnimationFrame(tick);};el._raf=requestAnimationFrame(tick);};
// Month switcher: ‹ › step one month; tapping the month opens the browser's month picker (the month input sits on top of it, invisible).
// A new month slides its name in from the side moved to, and the summary and salary table follow (renderTable, monthMotion).
let shownMonth=monthInput.value,monthMotion=null;
const showMonth=()=>{const changed=monthInput.value!==shownMonth,dir=Math.sign(String(monthInput.value).localeCompare(shownMonth));shownMonth=monthInput.value;monthText.textContent=monthName(monthInput.value);
  if(!changed||still())return;monthMotion={dir};monthText.getAnimations().forEach(a=>a.cancel());
  monthText.animate([{opacity:0,transform:dir?'translateX('+(dir*18)+'px)':'translateY(6px)'},{opacity:1,transform:'none'}],{duration:280,easing:EASE});};
showMonth();monthInput.addEventListener('change',showMonth);
monthInput.addEventListener('click',()=>{try{monthInput.showPicker();}catch{}});
document.querySelectorAll('.payroll-month-step[data-step]').forEach(button=>button.addEventListener('click',()=>{
  const [y,m]=monthInput.value.split('-').map(Number);if(!y||!m)return;
  monthInput.value=new Date(Date.UTC(y,m-1+Number(button.dataset.step),1)).toISOString().slice(0,7);
  monthInput.dispatchEvent(new Event('change'));
}));
// All / Employees / Admins: a segmented control that drives the (hidden) role select
const roleSelect=document.getElementById('payrollRole');
const roleButtons=[...document.querySelectorAll('.payroll-role-filter [data-role]')];
roleButtons.forEach(button=>button.addEventListener('click',()=>{
  roleSelect.value=button.dataset.role;
  roleButtons.forEach(other=>other.setAttribute('aria-pressed',String(other===button)));
  roleSelect.dispatchEvent(new Event('change'));
}));
// Payroll covers employees only: admin accounts are left out of the list, the totals and the payslips to prepare
fetch('/api/employees').then(async r=>{if(!r.ok)throw Error();const data=await r.json();if(!Array.isArray(data))throw Error();return data.filter(e=>e.role!=='admin');}).then(rows=>{
          let slips=[],unavailable=false,halfPick=0,currentHalf=1; // (halfPick: the payroll HR chose with the tabs; 0 = not chosen yet)
          const money=n=>new Intl.NumberFormat('en-PH',{style:'currency',currency:'PHP',maximumFractionDigits:2}).format(n);
          // every earning (night differential, excess hours pay and medical allowance too) minus total deductions
          const net=p=>Number(p.basic)+Number(p.allowance)+Number(p.overtime)+Number(p.night_diff||0)+Number(p.excess_pay||0)+Number(p.medical_allowance||0)+Number(p.transport_allowance||0)+Number(p.holiday_regular_pay||0)+Number(p.holiday_special_pay||0)+Number(p.custom_pay||0)-Number(p.deductions);
          const renderTable=()=>{
            const motion=monthMotion;monthMotion=null;
            const query=document.getElementById('payrollSearch').value.toLowerCase(),role=roleSelect.value;
            const current=slips.filter(p=>p.month===monthInput.value);
            // (no summary cards on the page since 2026-10-20 - owner asked: the net pay, people and payslips counts are gone)
            const filtered=rows.filter(e=>(role==='all'||e.role===role)&&[e.full_name,e.email,e.position].join(' ').toLowerCase().includes(query));
            document.getElementById('payrollCount').textContent=filtered.length+(filtered.length===1?' account':' accounts');
            // Computers (owner asked 2026-10-16: "add a separation for the 15th and 30th so it can be identified immediately"):
            // the 15th and the 30th payroll, one at a time: tabs above the table (owner asked the same day, "like" Pay setup's
            // Automatic | Manual) choose which; its column has its payday in the head, the payslip's take-home and where it
            // stands; a row with that payslip opens it (payroll-table.css; no Month total, no View payroll since 2026-10-16). The tabs open on the payroll being worked on (the next
            // payday); HR's choice is kept when the month changes. Phones keep their card: the net pay and "x of 2" cells
            // (data-phone); the new parts are data-web.
            const [vy,vm]=String(monthInput.value).split('-').map(Number),parts=vy&&vm&&window.PayrollCalendar?PayrollCalendar.schedule(vy,vm,window.hrCompanyPayDates||[]):[];
            const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Manila',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
            const half=halfPick||(parts.findIndex(p=>ymd(p.release)>=today)+1)||2;currentHalf=half;
            const tabs=document.getElementById('payrollHalfTabs');
            if(tabs){if(!tabs.querySelector('.pt-tab'))tabs.innerHTML='<span class="pt-tabs-glider" aria-hidden="true"></span>'+[1,2].map(i=>'<button type="button" role="tab" class="pt-tab" data-pt-half="'+i+'" aria-controls="payrollEmployeeList"><i aria-hidden="true"></i><span><b><span class="pt-tab-name"></span><em></em></b><small></small></span><span class="pt-tab-todo" hidden></span></button>').join('');
              tabs.dataset.at=String(half);
              tabs.querySelectorAll('.pt-tab').forEach(b=>{const i=Number(b.dataset.ptHalf),made=current.filter(p=>(Number(p.period)===2?2:1)===i).length,em=b.querySelector('em');
                b.setAttribute('aria-selected',String(i===half));b.tabIndex=i===half?0:-1;
                b.querySelector('i').textContent=i===1?'15':vm===2?String(new Date(Date.UTC(vy,vm,0)).getUTCDate()):'30';
                b.querySelector('.pt-tab-name').textContent=payrollName(i,vm);
                em.textContent=unavailable?'—':made+' of '+rows.length+' prepared';em.dataset.state=unavailable||!made?'none':made>=rows.length?'done':'partial';
                // phones (owner, 2026-10-29: the tabs as Leave & Filings' switch): the name, short, and a badge - how many
                // employees still have no payslip for this payroll (none at 0); admin-payroll.css draws them
                const left=unavailable?0:Math.max(0,rows.length-made),todo=b.querySelector('.pt-tab-todo');b.querySelector('.pt-tab-name').dataset.short=i===1?'15th payroll':vm===2?'End of month':'30th payroll';
                todo.hidden=!left;todo.innerHTML=left?left+'<span class="visually-hidden"> still to prepare</span>':'';
                b.querySelector('small').textContent=parts[i-1]?'Payday · '+fmtDay(parts[i-1].release):'';
                // phones (owner, 2026-12-07, chose "Navy hero + glass tiles"): the chosen payroll's "x of N prepared" under the switch, and a bar that far along (payroll-phone.css)
                if(i===half){tabs.dataset.made=unavailable?'':em.textContent;tabs.style.setProperty('--made',String(unavailable||!rows.length?0:Math.min(1,made/rows.length)));}});}
            const halfHead=i=>'<th class="pt-head" data-half="'+i+'" data-web scope="col"><span class="pt-head-in"><b>'+payrollName(i,vm)+'</b><small>'+(parts[i-1]?'Payday · '+escapeHtml(fmtDay(parts[i-1].release)):'')+'</small></span></th>';
            const STATES={signed:'Signed',unsigned:'Awaiting signature',changed:'Sign again',open:'Not final yet'};
            const halfCell=(saved,i)=>{const p=saved.find(s=>(Number(s.period)===2?2:1)===i),cell=(st,amt,word)=>'<td class="pt-half" data-half="'+i+'" data-web><span class="pt-slip" data-state="'+st+'">'+amt+'<span class="pt-state"><i aria-hidden="true"></i>'+word+'</span></span></td>';
              if(unavailable)return cell('unknown','<b class="pt-amt">—</b>','Unavailable');
              if(!p)return cell('none','<b class="pt-amt">—</b>','Not prepared');
              const v=Math.round(net(p)*100)/100,st=p.attendance_detail&&typeof p.attendance_detail==='object'&&p.attendance_detail.open===true?'open':STATES[p.signature_state]?p.signature_state:'unsigned';
              return cell(st,'<b class="pt-amt'+(v<0?' is-negative':'')+'">'+money(v)+'</b>',STATES[st]);};
            // phones (owner asked 2026-10-29, chose "Two payslip tiles"): the employee, the month's net pay, and the 15th and
            // the 30th side by side - payday, that payslip's net pay and where it stands; a tile with a payslip opens it
            // (admin-payroll.css draws it; the other cells are not shown on phones). Nothing else on the card opens anything -
            // no View payroll button, no card tap (owner, the same day: "when clicking the awaiting signature is the only clickable").
            // Since the same day the card shows only the payroll chosen on the switch above the list (the tabs, drawn as
            // Leave & Filings' switch on phones) - no month net pay.
            const duo=(emp,name,saved)=>{
              const tile=i=>{const p=unavailable?null:saved.find(s=>(Number(s.period)===2?2:1)===i),v=p?Math.round(net(p)*100)/100:0;
                const st=unavailable?'unknown':!p?'none':p.attendance_detail&&typeof p.attendance_detail==='object'&&p.attendance_detail.open===true?'open':STATES[p.signature_state]?p.signature_state:'unsigned';
                const inner='<span class="ptd-head"><b>'+(i===1?'15th':vm===2?'End of month':'30th')+'</b><small>'+(parts[i-1]?escapeHtml(fmtDay(parts[i-1].release)):'')+'</small></span>'
                  +'<strong class="ptd-amt'+(v<0?' is-negative':'')+'">'+(p?money(v):'—')+'</strong><span class="ptd-state"><i aria-hidden="true"></i>'+(unavailable?'Unavailable':p?STATES[st]:'Not prepared')+'</span>';
                return p?'<button type="button" class="ptd-tile" data-state="'+st+'" data-ptd-half="'+i+'" data-ptd-emp="'+escapeHtml(emp.id)+'" aria-label="Open '+escapeHtml(name)+'’s '+escapeHtml(payrollName(i,vm))+' payslip">'+inner+'</button>'
                  :'<div class="ptd-tile" data-state="'+st+'">'+inner+'</div>';};
              return '<td class="ptd" data-phone><div class="ptd-top">'+avatar(emp,name)+'<div class="ptd-who"><strong>'+escapeHtml(name)+'</strong><small>'+escapeHtml(emp.position||'No position')+'</small></div>'
                +'</div>'
                +'<div class="ptd-tiles">'+tile(half)+'</div></td>';};
            listEl.innerHTML='<table class="payroll-salary-table"><thead><tr><th>Employee</th><th class="pt-dept-th">Position</th><th class="pt-hired-th" data-web>Date hired</th><th class="is-num" data-phone>Net pay</th><th data-phone>Payslips</th>'+halfHead(half)+'<th data-phone><span class="visually-hidden">Actions</span></th></tr></thead><tbody>'+filtered.map(emp=>{
              const saved=current.filter(p=>String(p.employee_id)===String(emp.id)),count=saved.length,sum=Math.round(saved.reduce((s,p)=>s+net(p),0)*100)/100;
              const state=unavailable?'unknown':count>=2?'done':count?'partial':'none',name=emp.full_name||emp.username,has=i=>saved.some(p=>(Number(p.period)===2?2:1)===i),open=!unavailable&&has(half),hired=window.PayslipPreview&&PayslipPreview.hired?PayslipPreview.hired(emp.date_hired):'';
              return '<tr data-state="'+state+'"'+(open?' data-pt-open="'+escapeHtml(emp.id)+'" tabindex="0" title="Open '+escapeHtml(name)+'’s '+escapeHtml(payrollName(half,vm))+' payslip"':'')+'><td class="payroll-cell-employee"><div class="payroll-employee-identity">'+avatar(emp,name)+'<div class="payroll-employee-text"><div class="payroll-employee-name">'+escapeHtml(name)+'</div><div class="payroll-employee-meta">'+escapeHtml(emp.email||'No email')+'</div><div class="pt-dept-inline'+(emp.position?'':' is-empty')+'" data-web>'+escapeHtml(emp.position||'No position')+(hired?' · Hired '+escapeHtml(hired):'')+'</div></div></div></td>'
                +'<td class="payroll-cell-dept"><span class="payroll-dept'+(emp.position?'':' is-empty')+'">'+escapeHtml(emp.position||'No position')+'</span></td>' // (the position - no department in Payroll: owner, 2026-10-16)
                +'<td class="pt-hired-cell" data-web>'+(hired?'<span class="pt-hired"><i aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4.5" width="18" height="16.5" rx="3"/><path d="M8 2.5v4M16 2.5v4M3 10h18"/></svg></i>'+escapeHtml(hired)+'</span>':'<span class="pt-hired is-empty">Not on file</span>')+'</td>'
                +'<td class="payroll-cell-net'+(count&&!unavailable?'':' is-empty')+'" data-phone>'+(unavailable?'—':count?money(saved.reduce((sum,p)=>sum+net(p),0)):'—')+'</td>'
                +'<td class="payroll-cell-slips" data-phone><span class="payroll-prepared-badge" data-count="'+(unavailable?'':count)+'"><i></i><i></i><span>'+(unavailable?'Unavailable':count+' of 2 prepared')+'</span></span></td>'
                +halfCell(saved,half)
                +'<td class="payroll-cell-action" data-phone><button type="button" class="payroll-manage-btn" data-payroll-employee="'+escapeHtml(emp.id)+'">View payroll</button></td>'+duo(emp,name,saved)+'</tr>';
            }).join('')+'</tbody></table>'+(filtered.length?'':'<p class="payroll-empty">No matching accounts.</p>');
            if(motion){const from=motion.dir?'translateX('+(motion.dir*24)+'px)':'translateY(10px)';
              // (while the rows slide in from the side the table's box does not scroll sideways, so no scrollbar comes and
              // goes under it - owner asked 2026-10-16)
              const turn=listEl._slide=(listEl._slide||0)+1;if(getComputedStyle(listEl).overflowX!=='visible')listEl.style.overflowX='hidden';
              const moves=[...listEl.querySelectorAll('tbody tr, .payroll-empty')].map((el,i)=>el.animate([{opacity:0,transform:from},{opacity:1,transform:'none'}],{duration:360,delay:Math.min(i,14)*28,easing:EASE,fill:'backwards'}));
              Promise.allSettled(moves.map(a=>a.finished)).then(()=>{if(listEl._slide===turn)listEl.style.overflowX='';});}
          };
          // everyone's payslips in one request (it was one per employee until 2026-10-19); if it fails, the last ones stay shown
          // (speed fix, 2026-10-21: every payslip ever made came on each read - once a minute and after every change. The
          // follow-up reads take the last three months; the months before come with the first read and after a payslip is saved)
          const RECENT_FROM=(()=>{const [y,m]=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Manila'}).format(new Date()).split('-').map(Number);return new Date(Date.UTC(y,m-3,1)).toISOString().slice(0,7);})();
          let recentSlips=[],olderSlips=null;
          const readSlips=q=>fetch('/api/payslips?employee_id=all&'+q).then(async r=>{const data=await r.json();if(!r.ok||!Array.isArray(data))throw Error();return data;});
          const loadSlips=async(withOlder=true)=>{try{const [recent,older]=await Promise.all([readSlips('from='+RECENT_FROM),withOlder||!olderSlips?readSlips('before='+RECENT_FROM):null]);recentSlips=recent;if(older)olderSlips=older;const ids=new Set(rows.map(e=>String(e.id)));
            slips=recentSlips.concat(olderSlips).filter(p=>ids.has(String(p.employee_id))).sort((a,b)=>Number(a.employee_id)-Number(b.employee_id)||String(b.month).localeCompare(String(a.month))||Number(b.period)-Number(a.period));unavailable=false;}catch{unavailable=true;}renderTable();};
          document.getElementById('payrollSearch').oninput=renderTable;roleSelect.onchange=renderTable;
          // 15th payroll | 30th payroll: the table's rows come in from the side of the tab chosen; the arrow keys switch, as any pair of tabs
          const halfTabs=document.getElementById('payrollHalfTabs');
          if(halfTabs){halfTabs.addEventListener('click',e=>{const b=e.target.closest('[data-pt-half]');if(!b)return;const i=Number(b.dataset.ptHalf);
              if(i!==currentHalf){halfPick=i;if(!matchMedia('(prefers-reduced-motion: reduce)').matches)monthMotion={dir:i===2?1:-1};renderTable();}b.focus({preventScroll:true});});
            halfTabs.addEventListener('keydown',e=>{if((e.key==='ArrowLeft'||e.key==='ArrowRight')&&e.target.matches('.pt-tab')){e.preventDefault();const other=halfTabs.querySelector('.pt-tab[aria-selected="false"]');if(other)other.click();}});}
          new MutationObserver(renderTable).observe(monthTrigger,{childList:true});
          document.addEventListener('payslip-saved',()=>loadSlips(true));
          // (the company's cutoffs and moved paydays, once Pay schedule has them: the paydays in the tabs follow - owner 2026-11-10: "can you add a option like a early release...")
          document.addEventListener('payroll-company-dates',renderTable);
          // The table follows HR (owner asked 2026-10-16): the payslips are read again when something changed (one made by
          // the automatic payroll, one brought up to date after a Time In, a signature), when the page is looked at again
          // and once a minute (follow-hr.js), 10 s apart at least - it is one request per employee
          if(window.followHrData)window.followHrData(()=>loadSlips(false),{gapMs:10000});
          // a daily rate saved on this page (in Pay setup, or from a payslip) is that employee's rate here at once, so
          // Create payroll does not show the old one until the page is loaded again
          document.addEventListener('employee-rate-saved',e=>{const d=e.detail||{},row=rows.find(r=>String(r.id)===String(d.id));if(row&&Number(d.rate)>=0)row.salary_per_day=Number(d.rate);}); // (0: the rate was cleared in Pay setup, 2026-11-12)
          // (Payroll history - the title card's button and its window listing every saved payslip of every employee, by month,
          // with signed / waiting / sign again - was REMOVED on 2026-11-09, owner: "removed this and the function because it's
          // already in the dashboard in the payroll management". Each employee's own payroll window stays, opened by a
          // "Payslip signed" notice: ?history=ID.)
          // (The "Create payslips" window that was here - pick the payroll, everyone's payslip listed - was removed on
          // 2026-10-09: the owner found it redundant once the Pay setup had each employee's payslip preview. A payslip is
          // still made by hand from that preview, or with "Create now" for someone the automatic payroll left to HR.)
          unavailable=true;renderTable();loadSlips();


monthInput.onchange=renderTable;
// Computers (owner asked 2026-10-16): a row opens that employee's payslip of the cutoff chosen with the tabs, read-only,
// as in Payroll history - on a click (not one that ends a selection of its text), Enter or Space. Phones: the View button.
const openRowSlip=row=>{const emp=rows.find(r=>String(r.id)===row.dataset.ptOpen),p=emp&&slips.find(s=>String(s.employee_id)===String(emp.id)&&s.month===monthInput.value&&(Number(s.period)===2?2:1)===currentHalf);if(p)viewSlip(p,emp,row);};
const rowsOpen=()=>matchMedia('(min-width: 701px)').matches;
listEl.onclick=e=>{const b=e.target.closest('[data-payroll-employee]');if(b){const emp=rows.find(r=>String(r.id)===b.dataset.payrollEmployee);if(emp)openPayrollDialog(emp);return;}
 // (phones: a payslip tile opens that payslip - the only thing on the card that opens anything)
 const t=e.target.closest('[data-ptd-half]');if(t){const emp=rows.find(r=>String(r.id)===t.dataset.ptdEmp),p=emp&&slips.find(s=>String(s.employee_id)===String(emp.id)&&s.month===monthInput.value&&(Number(s.period)===2?2:1)===Number(t.dataset.ptdHalf));if(p)viewSlip(p,emp,t);return;}
 const row=e.target.closest('tr[data-pt-open]'),picked=window.getSelection?window.getSelection():null;if(!row||!rowsOpen()||(picked&&!picked.isCollapsed&&row.contains(picked.anchorNode)))return;openRowSlip(row);};
listEl.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches&&e.target.matches('tr[data-pt-open]')&&rowsOpen()){e.preventDefault();openRowSlip(e.target);}});
// From an employee's Payroll tab in Employees: ?employee=ID&month=YYYY-MM&period=1|2 opens that payslip here
{const q=new URLSearchParams(location.search),emp=rows.find(r=>String(r.id)===q.get('employee'));if(emp&&/^20\d{2}-(0[1-9]|1[0-2])$/.test(q.get('month')||'')&&['1','2'].includes(q.get('period'))){monthInput.value=q.get('month');monthInput.dispatchEvent(new Event('change'));window.openPayslipEditor(emp.id,emp.full_name||emp.username,q.get('month'),Number(q.get('period')));history.replaceState(null,'',location.pathname);}}
// ?history=ID (a "Payslip signed" notification): that employee's payroll window, on its Payroll history tab
{const id=new URLSearchParams(location.search).get('history'),emp=id&&rows.find(r=>String(r.id)===id);if(emp){openPayrollDialog(emp);history.replaceState(null,'',location.pathname);}}
}).catch(()=>{listEl.textContent='Unable to load employees. Check the server and sign in again.';});
// Close with a short exit (a slide down on phones, see admin-payroll.css); Esc does the same
const closeWithMotion=dialog=>{
  if(dialog.classList.contains('payslip-closing'))return;
  if(matchMedia('(prefers-reduced-motion: reduce)').matches){dialog.close();return;}
  dialog.classList.add('payslip-closing');setTimeout(()=>{if(dialog.open)dialog.close();},210);
};
const fmtDate=d=>d?d.toLocaleDateString('en-US',{timeZone:'UTC',month:'short',day:'numeric',year:'numeric'}):'—';
const fmtDay=d=>d?d.toLocaleDateString('en-US',{timeZone:'UTC',weekday:'short',month:'short',day:'numeric'}):'—';
const fmtWeekday=d=>d?d.toLocaleDateString('en-US',{timeZone:'UTC',weekday:'long'}):'';
const ymd=d=>d.toISOString().slice(0,10);
const payrollName=(period,m)=>period===1?'15th payroll':m===2?'End-of-month payroll':'30th payroll';
// Edit cutoff. From the Pay schedule card it is every employee's cutoff; from one employee's payroll it is everyone's
// (the default) or only that employee's. The cutoff stays inside its period (1st–15th / 16th to payday); the payday is
// fixed and only shown. onSaved(row, scope) gets the saved row ({employee_id: 0} = every employee).
// Computers (owner asked 2026-10-16: "redesign this to look modern and professional and easy to understand it"): the
// days the cutoff may fall on as a small calendar to pick from (the payday, the usual cutoff and today marked), and a
// summary that follows the pick - first day → cutoff → payday, the days counted, the days left to prepare the payslips
// (pay-schedule.css). rows: the saved cutoffs, so the summary counts as the schedule does.
// Phones (owner 2026-11-03, a picture of the window: "redesign this on the admin mobile version make it more modern and
// professional and easy to understand it and have a impact on it"; chose "Calendar + live summary"): the same calendar
// and summary in place of the date box and the Salary release card, the days up to the pick marked as counted
// (edit-cutoff-phone.css). The picked day goes into a hidden field, which is what is saved.
function openCutoffDialog({month,period,current:p,emp,onSaved,rows}){
 const [year,m]=month.split('-').map(Number),name=emp?(emp.full_name||emp.username):'';
 const lastDay=ymd(new Date(Date.UTC(year,m,0))),releaseDay=ymd(p.release);
 const minCut=month+(period===1?'-01':'-16'),maxCut=period===1?(releaseDay<month+'-15'?releaseDay:month+'-15'):(releaseDay<lastDay?releaseDay:lastDay);
 const formDialog=document.createElement('dialog');formDialog.className='leave-request-dialog payslip-dialog payroll-dates-dialog';formDialog.setAttribute('aria-labelledby','payrollDatesTitle');
 formDialog.dataset.half=String(period);
 const md=s=>new Date(s+'T00:00:00Z').toLocaleDateString('en-US',{timeZone:'UTC',month:'short',day:'numeric'}),dayMs=864e5;
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Manila',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 let usual='';try{usual=ymd(PayrollCalendar.schedule(year,m,[])[period-1].end);}catch{usual='';}
 const days=[];for(let t=Date.parse(minCut+'T00:00:00Z');t<=Date.parse(maxCut+'T00:00:00Z');t+=dayMs)days.push(ymd(new Date(t)));
 const rest=s=>window.WorkSchedule&&WorkSchedule.isWorkday?!WorkSchedule.isWorkday(s):new Date(s+'T00:00:00Z').getUTCDay()===0;
 const dayBtn=s=>{const d=new Date(s+'T00:00:00Z'),tag=s===releaseDay?'Payday':s===usual?'Usual':s===today?'Today':'';
  return '<button type="button" role="radio" class="pd-day" data-day="'+s+'"'+(rest(s)?' data-rest':'')+(s===releaseDay?' data-pay':'')+(s===usual?' data-usual':'')+(s===today?' data-today':'')+' aria-label="'+escapeHtml(fmtWeekday(d)+', '+fmtDate(d)+(tag?' ('+tag+')':''))+'"><b>'+d.getUTCDate()+'</b>'+(tag?'<em>'+tag+'</em>':'')+'</button>';};
 const payRule=p.releaseChange?'Released '+p.releaseChange+' by the admin; the usual payday is '+fmtWeekday(p.releaseUsual)+', '+fmtDate(p.releaseUsual)+'. Change it with “Change payday”.':p.releaseMovedFrom?'Moved to '+(p.releaseMovedFrom==='Sunday'?'Monday':'Friday')+' because the '+(period===1?'15th':m===2?'last day':'30th')+' is a '+p.releaseMovedFrom+'.':'Always the '+(period===1?'15th':m===2?'last day of February':'30th')+' — '+(WorkSchedule.rulesFor(ymd(p.release)).workdays.includes(6)?'a Sunday payday moves to Monday.':'a Saturday payday moves to Friday, a Sunday payday to Monday.');
 const picker='<div class="pd-pick"><div class="pd-ask"><b>Last day of attendance counted</b><small>Pick a day from <b>'+md(minCut)+'</b> to <b>'+md(maxCut)+'</b>.</small></div>'
  +'<div class="pd-week" aria-hidden="true">'+['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(w=>'<span>'+w+'</span>').join('')+'</div>'
  +'<div class="pd-days" role="radiogroup" aria-label="Cutoff day">'+'<i aria-hidden="true"></i>'.repeat((new Date(minCut+'T00:00:00Z').getUTCDay()+6)%7)+days.map(dayBtn).join('')+'</div></div>'
  +'<div class="pd-sum" aria-live="polite"></div>';
 formDialog.innerHTML='<div class="payroll-dates-head"><button type="button" class="leave-dialog-close" aria-label="Close">×</button><span class="payroll-dates-eyebrow">'+payrollName(period,m)+'</span><h3 id="payrollDatesTitle">Edit cutoff</h3><p>'+(emp?escapeHtml(name):'All employees')+' · '+escapeHtml(monthName(month))+'</p></div>'
  +'<form class="payroll-dates-form"><input type="hidden" name="cutoff" value="'+ymd(p.end)+'">'+picker
  +(emp?'<fieldset class="payroll-dates-scope"><legend>Apply to</legend><label><input type="radio" name="scope" value="all" checked><span><b>All employees</b><small>Everyone’s '+payrollName(period,m)+' uses this cutoff</small></span></label><label><input type="radio" name="scope" value="one"><span><b>Only '+escapeHtml(name)+'</b><small>An exception for this employee</small></span></label></fieldset>':'<p class="payroll-dates-everyone">Applies to every employee. It replaces any one-off cutoff set for an employee this pay period.</p>')
  +'<p class="pd-rule"><i aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg></i><span><b>The payday is '+(p.releaseChange?'':'fixed: ')+escapeHtml(fmtWeekday(p.release)+', '+fmtDate(p.release))+'.</b> '+payRule+'</span></p>'
  +'<p role="status" class="payroll-dates-status"></p><div class="payroll-dates-actions"><button type="button" class="payroll-dates-cancel">Cancel</button><button type="submit" class="payroll-dates-save">Save cutoff</button></div></form>';
 document.body.append(formDialog);formDialog.showModal();formDialog.onclose=()=>formDialog.remove();
 // the picked day: the hidden field takes it (it is what is saved), the days before it are marked as counted (phones show
 // that), and the summary follows
 const input=formDialog.querySelector('[name="cutoff"]'),daysEl=formDialog.querySelector('.pd-days'),sumEl=formDialog.querySelector('.pd-sum'),orig=ymd(p.end);
 const rowsFor=v=>(Array.isArray(rows)?rows:[]).filter(o=>o.payday||!(o.month===month&&Number(o.period)===period)).concat([{employee_id:emp?Number(emp.id):0,month,period,cutoff:v}]);
 const summary=v=>{let q=null;try{q=PayrollCalendar.schedule(year,m,rowsFor(v))[period-1];}catch{q=null;}if(!q)return '';
  const gap=Math.round((Date.parse(releaseDay+'T00:00:00Z')-Date.parse(v+'T00:00:00Z'))/dayMs);
  return '<div class="pd-flow"><div><span>First day</span><b>'+fmtDay(q.payStart||q.start)+'</b></div><i aria-hidden="true"></i><div class="is-cut"><span>Cutoff</span><b>'+fmtDay(q.end)+'</b></div><i aria-hidden="true"></i><div class="is-pay"><span>Payday</span><b>'+fmtDay(p.release)+'</b></div></div>'
   +'<p class="pd-count"><b>'+q.attendanceDays+'</b> workdays'+(q.paidRestDays?' + <b>'+q.paidRestDays+'</b> '+(q.paidRestDays===1?'Saturday':'Saturdays'):'')+' counted · '+(gap>0?'<b>'+gap+'</b> '+(gap===1?'day':'days')+' to prepare the payslips':'the cutoff is the payday itself')+'</p>'
   +(v!==orig?'<p class="pd-changed">Changed from '+fmtDay(p.end)+' — press “Save cutoff” to keep it.</p>':'');};
 const paint=()=>{const v=input.value;if(daysEl)daysEl.querySelectorAll('.pd-day').forEach(b=>{const on=b.dataset.day===v;b.setAttribute('aria-checked',String(on));b.toggleAttribute('data-in',b.dataset.day<v);b.tabIndex=on?0:-1;});if(sumEl)sumEl.innerHTML=v?summary(v):'';};
 if(daysEl){daysEl.addEventListener('click',e=>{const b=e.target.closest('.pd-day');if(!b)return;input.value=b.dataset.day;paint();});
  daysEl.addEventListener('keydown',e=>{const step={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[e.key];if(!step)return;e.preventDefault();const list=[...daysEl.querySelectorAll('.pd-day')],i=list.findIndex(b=>b.dataset.day===input.value),next=list[Math.min(list.length-1,Math.max(0,i+step))];if(next){input.value=next.dataset.day;paint();next.focus();}});}
 paint();
 formDialog.querySelectorAll('.leave-dialog-close, .payroll-dates-cancel').forEach(button=>button.onclick=()=>closeWithMotion(formDialog));
 formDialog.addEventListener('cancel',event=>{event.preventDefault();closeWithMotion(formDialog);});
 formDialog.querySelector('form').onsubmit=async event=>{event.preventDefault();const f=event.target,scope=emp&&f.elements.scope.value==='one'?'employee':'all';
  const payload={employee_id:scope==='all'?0:Number(emp.id),month,period,cutoff:f.elements.cutoff.value},save=f.querySelector('.payroll-dates-save');save.disabled=true;
  try{const r=await fetch('/api/payroll-dates',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});const data=await r.json();if(!r.ok)throw Error(data.message);
   const row={...payload,release_date:data.release_date||releaseDay};onSaved(row,scope);document.dispatchEvent(new CustomEvent('payroll-cutoff-saved',{detail:{row,scope}}));closeWithMotion(formDialog);}
  catch(error){f.querySelector('[role=status]').textContent=error.message;save.disabled=false;}};
}
// Change payday (owner 2026-11-10: "can you add a option like a early release of payroll and late release of payroll just like next week nov 16, 17, 18 is holiday no work for that 3 days and then nov 19 is our return to office add like a option to early release the payroll the possible payroll for this 1st cut of 15th payroll is nov 13" - chose "Change payday" in Pay schedule): for every employee - the usual payday, released early (a workday after the cutoff and
// before the usual payday) or released late (a workday after it and before the next payroll's usual payday). Edit cutoff's
// look (pay-schedule.css, edit-cutoff-phone.css): Usual / Release early / Release late, then the days to pick from as the
// same small calendar (rest days greyed), and a summary. Saved in payroll_paydays (payroll-dates.js); every employee gets a
// "Payday moved" notice and sees "Released early" on their Payroll page. onSaved(payday, kind or null).
const PAYDAY_ICON='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4.5" width="18" height="16.5" rx="2.5"/><path d="M16 2.5v4M8 2.5v4M3 9.5h18"/><path d="M12 13v4.5M10.2 14.3c0-.8.8-1.3 1.8-1.3s1.8.5 1.8 1.2-.8 1-1.8 1.2-1.8.5-1.8 1.2.8 1.2 1.8 1.2 1.8-.5 1.8-1.3"/></svg>';
function openPaydayDialog({month,period,current:p,nextUsual,onSaved}){
 const m=Number(month.split('-')[1]),dayMs=864e5,cut=ymd(p.end),usual=ymd(p.releaseUsual),now=ymd(p.release),next=ymd(nextUsual);
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Manila',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const md=s=>new Date(s+'T00:00:00Z').toLocaleDateString('en-US',{timeZone:'UTC',month:'short',day:'numeric'}),dt=s=>new Date(s+'T00:00:00Z');
 const plus=(s,n)=>ymd(new Date(Date.parse(s+'T00:00:00Z')+n*dayMs)),span=(a,b)=>{const out=[];for(let t=Date.parse(a+'T00:00:00Z');t<=Date.parse(b+'T00:00:00Z');t+=dayMs)out.push(ymd(new Date(t)));return out;};
 const rest=s=>window.WorkSchedule&&WorkSchedule.isWorkday?!WorkSchedule.isWorkday(s):[0,6].includes(dt(s).getUTCDay());
 const ranges={early:[plus(cut,1),plus(usual,-1)],late:[plus(usual,1),plus(next,-1)]},can=k=>ranges[k][0]<=ranges[k][1]&&span(...ranges[k]).some(s=>!rest(s));
 const start=p.releaseChange&&can(p.releaseChange)?p.releaseChange:'usual';
 // (the words name the first and the last workday that can be picked)
 const edge=k=>{const ok=span(...ranges[k]).filter(s=>!rest(s));return [ok[0],ok[ok.length-1]];};
 const dayBtn=s=>{const d=dt(s),off=rest(s),tag=s===now&&p.releaseChange?'Now':s===today?'Today':'';
  return '<button type="button" role="radio" class="pd-day" data-day="'+s+'"'+(off?' data-rest disabled':'')+(s===today?' data-today':'')+(s===now&&p.releaseChange?' data-pay':'')+' aria-label="'+escapeHtml(fmtWeekday(d)+', '+fmtDate(d)+(off?' (no work)':''))+'"><b>'+d.getUTCDate()+'</b>'+(tag?'<em>'+tag+'</em>':'')+'</button>';};
 const cal=k=>{if(!can(k))return '';const [a,b]=ranges[k];
  return '<div class="pd-pick" data-range="'+k+'"'+(k===start?'':' hidden')+'><div class="pd-ask"><b>'+(k==='early'?'Pay earlier, on':'Pay later, on')+'</b><small>Pick a workday from <b>'+md(edge(k)[0])+'</b> to <b>'+md(edge(k)[1])+'</b>.</small></div>'
   +'<div class="pd-week" aria-hidden="true">'+['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(w=>'<span>'+w+'</span>').join('')+'</div>'
   +'<div class="pd-days" role="radiogroup" aria-label="'+(k==='early'?'Early payday':'Late payday')+'">'+'<i aria-hidden="true"></i>'.repeat((dt(a).getUTCDay()+6)%7)+span(a,b).map(dayBtn).join('')+'</div></div>';};
 const opt=(k,title,sub)=>{const off=k!=='usual'&&!can(k);return '<label'+(off?' data-off':'')+'><input type="radio" name="when" value="'+k+'"'+(k===start?' checked':'')+(off?' disabled':'')+'><span><b>'+title+'</b><small>'+sub+'</small></span></label>';};
 const dlg=document.createElement('dialog');dlg.className='leave-request-dialog payslip-dialog payroll-dates-dialog payday-dialog';dlg.setAttribute('aria-labelledby','paydayTitle');dlg.dataset.half=String(period);
 dlg.innerHTML='<div class="payroll-dates-head"><button type="button" class="leave-dialog-close" aria-label="Close">×</button><span class="payroll-dates-eyebrow">'+payrollName(period,m)+'</span><h3 id="paydayTitle">Change payday</h3><p>All employees · '+escapeHtml(monthName(month))+'</p></div>'
  +'<form class="payroll-dates-form"><input type="hidden" name="payday" value="'+now+'">'
  +'<fieldset class="payroll-dates-scope payday-when"><legend>When is it paid?</legend>'+opt('usual','Usual payday',fmtDay(p.releaseUsual))
  +opt('early','Release early',can('early')?'A workday from '+md(edge('early')[0])+' to '+md(edge('early')[1]):'No workday between the cutoff ('+md(cut)+') and the payday')
  +opt('late','Release late',can('late')?'A workday from '+md(edge('late')[0])+' to '+md(edge('late')[1]):'No workday before the next payday')+'</fieldset>'
  +cal('early')+cal('late')+'<div class="pd-sum" aria-live="polite"></div>'
  +'<p class="payroll-dates-everyone">Applies to every employee. They get a notice in the bell when their payday moves.</p>'
  +'<p role="status" class="payroll-dates-status"></p><div class="payroll-dates-actions"><button type="button" class="payroll-dates-cancel">Cancel</button><button type="submit" class="payroll-dates-save">Save payday</button></div></form>';
 document.body.append(dlg);dlg.showModal();dlg.onclose=()=>dlg.remove();
 const form=dlg.querySelector('form'),input=form.elements.payday,sumEl=dlg.querySelector('.pd-sum'),choice=()=>form.elements.when.value;
 const paint=()=>{const k=choice();dlg.querySelectorAll('.pd-pick').forEach(el=>{el.hidden=el.dataset.range!==k;});
  if(k==='usual')input.value=usual;else{const [a,b]=ranges[k];if(!(input.value>=a&&input.value<=b)||rest(input.value))input.value=span(a,b).find(s=>!rest(s))||'';}
  dlg.querySelectorAll('.pd-day').forEach(b=>{const on=b.dataset.day===input.value;b.setAttribute('aria-checked',String(on));b.tabIndex=on?0:-1;});
  const v=input.value,diff=v?Math.round((Date.parse(usual+'T00:00:00Z')-Date.parse(v+'T00:00:00Z'))/dayMs):0;
  sumEl.innerHTML=v?'<div class="pd-flow"><div><span>First day</span><b>'+fmtDay(p.payStart||p.start)+'</b></div><i aria-hidden="true"></i><div class="is-cut"><span>Cutoff</span><b>'+fmtDay(p.end)+'</b></div><i aria-hidden="true"></i><div class="is-pay"><span>Payday</span><b>'+fmtDay(dt(v))+'</b></div></div>'
   +'<p class="pd-count">'+(diff===0?'The usual payday.':'<b>'+Math.abs(diff)+'</b> '+(Math.abs(diff)===1?'day':'days')+' '+(diff>0?'earlier':'later')+' than the usual payday ('+fmtDay(p.releaseUsual)+')')+'</p>'
   +(v!==now?'<p class="pd-changed">Changed from '+fmtDay(p.release)+' — press “Save payday” to keep it.</p>':''):'';};
 form.addEventListener('change',e=>{if(e.target.name==='when')paint();});
 dlg.querySelectorAll('.pd-days').forEach(days=>{days.addEventListener('click',e=>{const b=e.target.closest('.pd-day');if(!b||b.disabled)return;input.value=b.dataset.day;paint();});
  days.addEventListener('keydown',e=>{const step={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[e.key];if(!step)return;e.preventDefault();const list=[...days.querySelectorAll('.pd-day:not([disabled])')],i=list.findIndex(b=>b.dataset.day===input.value),to=list[Math.min(list.length-1,Math.max(0,i+Math.sign(step)*(Math.abs(step)===7?5:1)))];if(to){input.value=to.dataset.day;paint();to.focus();}});});
 paint();
 dlg.querySelectorAll('.leave-dialog-close, .payroll-dates-cancel').forEach(button=>button.onclick=()=>closeWithMotion(dlg));
 dlg.addEventListener('cancel',event=>{event.preventDefault();closeWithMotion(dlg);});
 form.onsubmit=async event=>{event.preventDefault();const save=form.querySelector('.payroll-dates-save'),k=choice();if(k!=='usual'&&!input.value)return;save.disabled=true;
  try{const r=await fetch('/api/payroll-paydays',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({month,period,payday:k==='usual'?null:input.value})});const data=await r.json();if(!r.ok)throw Error(data.message);
   onSaved(data.payday,data.kind||null);closeWithMotion(dlg);}
  catch(error){form.querySelector('[role=status]').textContent=error.message||'Could not save the payday.';save.disabled=false;}};
}
// The Pay schedule card: both pay periods of the viewing month for every employee — cutoff → fixed payday, the days they
// cover, and Edit cutoff. Computers (owner asked 2026-10-16: "redesign this to look modern and professional and easy to
// understand it"): a line on how it works, then each payroll a card in its colour (15th blue, 30th violet) - a sentence
// saying what is paid when, where it stands today, a timeline first day → cutoff → payday filled up to today, the days
// counted and Edit cutoff (pay-schedule.css). Phones keep the card before it (data-phone).
(()=>{
 const host=document.getElementById('payrollSchedule'),sub=document.getElementById('payrollCutoffsSub');if(!host)return;
 let company=[],loaded=false;
 // (the Payroll table's 15th / 30th tabs show these paydays too)
 const shareDates=()=>{window.hrCompanyPayDates=company;document.dispatchEvent(new Event('payroll-company-dates'));};
 // Phones (owner 2026-11-03, a picture of the window: "redesign this on the admin mobile version make it more modern and
 // professional and easy to understand it and have a impact on it"; chose "Next payday hero"): a card for the payday that
 // comes next - its date as a tile, how soon, the payroll, how far its attendance is counted - then the month's payrolls
 // as short rows (start, cutoff, payday, the state, a pencil for Edit cutoff). pay-schedule-phone.css shows them on
 // phones (.psm) and hides the timeline cards there; computers keep the cards.
 const PSM_STATE={next:'Upcoming',count:'Counting',prep:'Preparing',pay:'Payday today',done:'Done'};
 const psmPhone=(parts,year,m,today,dayNo)=>{if(!parts.length)return '';
  const short=d=>new Date(d+'T00:00:00Z').toLocaleDateString('en-US',{timeZone:'UTC',month:'short',day:'numeric'});
  const phase=p=>{const s=ymd(p.payStart||p.start),c=ymd(p.end),r=ymd(p.release);return {s,c,r,st:today<s?'next':today<=c?'count':today<r?'prep':today===r?'pay':'done'};};
  const numOf=i=>i===0?'15':m===2?String(new Date(Date.UTC(year,m,0)).getUTCDate()):'30';
  // (the card: the first payroll of the month whose payday has not passed, else the last one)
  const found=parts.findIndex(p=>ymd(p.release)>=today),at=found<0?parts.length-1:found,hp=parts[at],h=phase(hp),diff=dayNo(h.r)-dayNo(today);
  const soon=diff===0?'Today':diff===1?'Tomorrow':diff>1?'In '+diff+' days':diff===-1?'Yesterday':(-diff)+' days ago';
  const counted=(hp.attendanceDates||[]).filter(d=>ymd(d)<=today).length,total=hp.attendanceDays||0,share=h.st==='count'?counted/Math.max(1,total):h.st==='next'?0:1;
  const how={next:'Attendance starts '+short(h.s),count:'Counting attendance · day '+counted+' of '+total,prep:'Cutoff passed · payslips being prepared',pay:'Payday today',done:'Paid on '+short(h.r)}[h.st];
  const day=new Date(h.r+'T00:00:00Z'),part=o=>day.toLocaleDateString('en-US',Object.assign({timeZone:'UTC'},o));
  const hero='<section class="psm-hero" data-half="'+(at+1)+'" data-state="'+h.st+'" aria-label="'+escapeHtml((diff>=0?'Next payday':'Last payday')+': '+payrollName(at+1,m)+', '+part({weekday:'long',month:'long',day:'numeric'}))+'">'
   +'<span class="psm-eyebrow">'+(diff>=0?'Next payday':'Last payday')+'</span>'
   +'<div class="psm-hero-main"><span class="psm-tile" aria-hidden="true"><small>'+part({month:'short'}).toUpperCase()+'</small><b>'+day.getUTCDate()+'</b><small>'+part({weekday:'short'}).toUpperCase()+'</small></span>'
   +'<div class="psm-hero-text"><strong>'+escapeHtml(payrollName(at+1,m))+'</strong><small>'+soon+' · '+part({weekday:'long'})+'</small></div></div>'
   +'<div class="psm-progress"><p><span>'+how+'</span><em>Cutoff '+short(h.c)+'</em></p><i aria-hidden="true" style="--psm-share:'+share.toFixed(3)+'"><b></b></i></div></section>';
  const pencil='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';
  const rows=parts.map((p,i)=>{const q=phase(p),name=payrollName(i+1,m),note=[p.manualScope==='all'?'cutoff set by admin':p.cutoffMovedFrom?'cutoff moved from '+p.cutoffMovedFrom:'',p.releaseChange?'payday released '+p.releaseChange:''].filter(Boolean).join(' · ');
   return '<article class="psm-row" data-half="'+(i+1)+'" data-state="'+q.st+'"><header><span class="psm-num" aria-hidden="true">'+numOf(i)+'</span><strong>'+escapeHtml(name)+'</strong><span class="psm-state" data-state="'+q.st+'">'+PSM_STATE[q.st]+'</span>'
    +'<button type="button" class="psm-edit psm-payday" data-payday="'+(i+1)+'" aria-label="'+escapeHtml('Change the payday of the '+name)+'"'+(loaded?'':' disabled')+'>'+PAYDAY_ICON+'</button>'
    +'<button type="button" class="psm-edit" data-cutoff="'+(i+1)+'" aria-label="'+escapeHtml('Edit the cutoff of the '+name)+'"'+(loaded?'':' disabled')+'>'+pencil+'</button></header>'
    +'<ol class="psm-days"><li><span>Start</span><b>'+short(q.s)+'</b></li><li><span>Cutoff</span><b>'+short(q.c)+'</b></li><li class="is-pay"><span>Payday</span><b>'+short(q.r)+'</b></li></ol>'
    +'<p class="psm-count"><b>'+p.attendanceDays+'</b> workdays'+(p.paidRestDays?' + <b>'+p.paidRestDays+'</b> '+(p.paidRestDays===1?'Saturday':'Saturdays'):'')+' counted'+(note?' · '+note:'')+'</p></article>';}).join('');
  return '<div class="psm">'+hero+rows+'</div>';};
 const draw=()=>{const month=monthInput.value;if(!month)return;const [year,m]=month.split('-').map(Number);sub.textContent='All employees · '+monthName(month);
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Manila',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),dayNo=s=>Date.parse(s+'T00:00:00Z')/864e5;
  const STATE={next:'Upcoming',count:'Counting attendance',prep:'Preparing payslips',pay:'Payday today',done:'Done'};
  const card=(p,i)=>{const s=ymd(p.payStart||p.start),c=ymd(p.end),r=ymd(p.release),st=today<s?'next':today<=c?'count':today<r?'prep':today===r?'pay':'done';
   const now=today<=s?0:today>=r?1:today<=c?(dayNo(today)-dayNo(s))/Math.max(1,dayNo(c)-dayNo(s))/2:.5+(dayNo(today)-dayNo(c))/Math.max(1,dayNo(r)-dayNo(c))/2;
   const step=(k,label,day,ymdDay,note)=>'<div class="ps-step" role="listitem" data-step="'+k+'"'+(today>=ymdDay?' data-reached':'')+'><i aria-hidden="true"></i><span>'+label+'</span><b>'+fmtDay(day)+'</b><small>'+note+'</small></div>';
   return '<article class="ps-card" data-half="'+(i+1)+'" data-state="'+st+'" data-web>'
    +'<header class="ps-head"><span class="ps-num" aria-hidden="true">'+(i===0?'15':m===2?String(new Date(Date.UTC(year,m,0)).getUTCDate()):'30')+'</span><div class="ps-titles"><h4>'+payrollName(i+1,m)+'</h4></div><span class="ps-state" data-state="'+st+'">'+STATE[st]+'</span></header>'
    +'<div class="ps-line" role="list" aria-label="'+escapeHtml(payrollName(i+1,m))+', from the first day counted to the payday" style="--ps-now:'+now.toFixed(3)+'">'+(now>0&&now<1?'<em class="ps-today" aria-hidden="true">Today</em>':'')
    +step('start','First day',p.payStart||p.start,s,'Attendance starts')+step('cutoff','Cutoff',p.end,c,p.manualScope==='all'?'Set by admin':p.cutoffMovedFrom?'Moved from '+p.cutoffMovedFrom:'Usual cutoff')+step('pay','Payday',p.release,r,p.releaseChange?'Released '+p.releaseChange+' · usual '+p.releaseUsual.toLocaleDateString('en-US',{timeZone:'UTC',month:'short',day:'numeric'}):p.releaseMovedFrom?'Moved from '+p.releaseMovedFrom:'Fixed date')+'</div>'
    +'<footer class="ps-foot"><span class="ps-days"><b>'+p.attendanceDays+'</b> workdays'+(p.paidRestDays?' + <b>'+p.paidRestDays+'</b> '+(p.paidRestDays===1?'Saturday':'Saturdays'):'')+' counted</span><span class="ps-actions"><button type="button" class="ps-edit ps-payday" data-payday="'+(i+1)+'"'+(loaded?'':' disabled')+'><i aria-hidden="true">'+PAYDAY_ICON+'</i>Change payday</button><button type="button" class="ps-edit" data-cutoff="'+(i+1)+'"'+(loaded?'':' disabled')+'><i aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg></i>Edit cutoff</button></span></footer></article>';};
  const parts=PayrollCalendar.schedule(year,m,company);host.innerHTML=psmPhone(parts,year,m,today,dayNo)+parts.map((p,i)=>'<article class="payroll-cutoff-card" data-phone><div class="pc-top"><span class="pc-num" aria-hidden="true">'+(i+1)+'</span><div class="pc-titles"><strong>'+payrollName(i+1,m)+'</strong><small>Covers '+fmtDay(p.payStart||p.start)+' – '+fmtDay(p.end)+' · '+p.attendanceDays+' workdays'+(p.paidRestDays?' + '+p.paidRestDays+(p.paidRestDays===1?' Saturday':' Saturdays'):'')+'</small></div><button type="button" class="pc-edit" data-cutoff="'+(i+1)+'"'+(loaded?'':' disabled')+'>Edit cutoff</button></div>'
   +'<div class="pc-flow"><div class="pc-step"><span>Cutoff</span><strong>'+fmtDay(p.end)+'</strong><small>'+(p.manualScope==='all'?'Set by admin':p.cutoffMovedFrom?'Moved from '+p.cutoffMovedFrom:'Default')+'</small></div><i class="pc-arrow" aria-hidden="true"></i><div class="pc-step is-pay"><span>Payday</span><strong>'+fmtDay(p.release)+'</strong><small>'+(p.releaseChange?'Released '+p.releaseChange:p.releaseMovedFrom?'Moved from '+p.releaseMovedFrom:'Fixed')+'</small></div></div></article>'+card(p,i)).join('')
   +(loaded?'':'<p class="payroll-cutoffs-note">Showing the default cutoffs — saved cutoffs are unavailable right now.</p>');};
 const load=()=>fetch('/api/payroll-dates?employee_id=all').then(r=>r.ok?r.json():Promise.reject()).then(rows=>{if(Array.isArray(rows)){company=rows.filter(o=>Number(o.employee_id)===0);loaded=true;shareDates();}}).catch(()=>{loaded=false;}).finally(draw);
 monthInput.addEventListener('change',draw);
 host.addEventListener('click',e=>{const pb=e.target.closest('[data-payday]');
  if(pb){if(pb.disabled)return;const month=monthInput.value,[year,m]=month.split('-').map(Number),period=Number(pb.dataset.payday),parts=PayrollCalendar.schedule(year,m,company);
   const nextUsual=period===1?parts[1].releaseUsual:PayrollCalendar.schedule(m===12?year+1:year,m===12?1:m+1,company)[0].releaseUsual;
   openPaydayDialog({month,period,current:parts[period-1],nextUsual,onSaved:(payday,kind)=>{company=company.filter(o=>!(o.payday&&o.month===month&&Number(o.period)===period));if(kind)company.push({employee_id:0,month,period,payday,payday_kind:kind});shareDates();draw();}});return;}
  const b=e.target.closest('[data-cutoff]');if(!b||b.disabled)return;const month=monthInput.value,[year,m]=month.split('-').map(Number),period=Number(b.dataset.cutoff);
  openCutoffDialog({month,period,current:PayrollCalendar.schedule(year,m,company)[period-1],emp:null,rows:company,onSaved:row=>{company=company.filter(o=>o.payday||!(o.month===month&&Number(o.period)===period));company.push(row);shareDates();draw();}});});
 // A cutoff saved for everyone from an employee's payroll shows here too
 document.addEventListener('payroll-cutoff-saved',e=>{const {row,scope}=e.detail;if(scope!=='all')return;company=company.filter(o=>o.payday||!(o.month===row.month&&Number(o.period)===row.period));company.push(row);shareDates();draw();});
 draw();load();
})();
// Print payslips opens in its own window from its button in the title card (Payroll history's was removed 2026-11-09), Pay schedule from its
// button in the Pay setup window (owner asked 2026-10-15: "moved the pay schedule button inside the pay set up"; that
// window is made when it opens, so a click on any [data-panel] button is answered here) - sheets on phones. × or Esc
// closes them - not a click outside, owner asked 2026-10-20 (on phones a tap above the sheet or a swipe down,
// admin-leaves-mobile.js) - and the focus goes back to the button that opened it; the history search and filter stay as they were.
const panelOpen=new WeakMap();
const panelOf=dlg=>{if(panelOpen.has(dlg))return panelOpen.get(dlg);let from=null;
 const reset=()=>{dlg.classList.remove('payslip-closing','lv-swiped');dlg.style.transform=dlg.style.transition='';};
 dlg.querySelector('.leave-dialog-close').addEventListener('click',()=>closeWithMotion(dlg));
 dlg.addEventListener('cancel',e=>{e.preventDefault();closeWithMotion(dlg);});
 dlg.addEventListener('close',()=>{reset();if(from){from.setAttribute('aria-expanded','false');if(from.isConnected)from.focus({preventScroll:true});}from=null;});
 const open=btn=>{if(dlg.open)return;reset();from=btn;dlg.showModal();btn.setAttribute('aria-expanded','true');};
 panelOpen.set(dlg,open);return open;};
document.querySelectorAll('[data-panel]').forEach(btn=>{const dlg=document.getElementById(btn.dataset.panel);if(dlg)panelOf(dlg);});
document.addEventListener('click',e=>{const btn=e.target.closest('[data-panel]'),dlg=btn&&!btn.disabled&&document.getElementById(btn.dataset.panel);if(dlg)panelOf(dlg)(btn);});
// "View payslip" in Payroll history (the window, and each employee's): the payslip itself, read-only, the way the
// employee sees it (payslips.js openPayslipView: their details and pay dates load first). A second press while it loads
// does nothing.
const viewSlip=(p,emp,from)=>{if(!from||from.dataset.busy||typeof window.openPayslipView!=='function')return;from.dataset.busy='1';
 Promise.resolve(window.openPayslipView(p,emp,from,{edit:()=>updateSlip(p,emp,from)})).catch(()=>{}).finally(()=>{delete from.dataset.busy;});}; // (its "Edit payslip" opens the editor, as "Update it" does)
// "Update it" on a payslip changed since it was made (payslip-stale.js): its editor, where Refresh from attendance and
// Save bring it up to date (the window it was pressed in closes first, as Pay setup's do before the editor opens)
const updateSlip=(p,emp,from)=>{if(typeof window.openPayslipEditor!=='function')return;const box=from&&from.closest('dialog');if(box&&box.open)box.close();
 Promise.resolve(window.openPayslipEditor(emp.id,emp.full_name||emp.username||'Employee',p.month,Number(p.period)===2?2:1)).catch(()=>{});};
// Payroll history helpers: every earning (take-home = these − total deductions), a peso amount, "Sep 12" from YYYY-MM-DD
const HISTORY_EARN=['basic','allowance','overtime','night_diff','excess_pay','medical_allowance','transport_allowance','holiday_regular_pay','holiday_special_pay','custom_pay'];
const peso=v=>new Intl.NumberFormat('en-PH',{style:'currency',currency:'PHP'}).format(v);
const shortDay=s=>{const d=new Date(String(s)+'T00:00:00Z');return isNaN(d)?'':d.toLocaleDateString('en-US',{timeZone:'UTC',month:'short',day:'numeric'});};
const signedWhen=v=>{const d=new Date(v);return isNaN(d)?'':d.toLocaleDateString('en-US',{timeZone:'Asia/Manila',month:'short',day:'numeric',year:'numeric'})+', '+d.toLocaleTimeString('en-US',{timeZone:'Asia/Manila',hour:'numeric',minute:'2-digit'});};
// A signature, larger (Payroll history on the page and in an employee's window): the one that counts now (if any) and the
// earlier ones, given before HR changed the payslip
function showSignature(p,name,from){const sigs=Array.isArray(p.signatures)?p.signatures:[],current=sigs.find(s=>s.current),earlier=sigs.filter(s=>!s.current);
  // Phones (admin-payroll.css): a bottom sheet — the signature on a signing sheet, then its details (status, date, time,
  // payslip), earlier signatures as small cards and Done; swipe it down or tap above it to close. The parts only phones
  // show (.ph-sig-icon, .ph-sig-line, .ph-sig-facts, .ph-sig-foot) stay hidden on the web, which keeps its window.
  const state=current?'signed':p.signature_state==='changed'||earlier.length?'changed':'unsigned';
  const when=v=>{const d=new Date(v);return isNaN(d)?{date:'—',time:'—'}:{date:d.toLocaleDateString('en-US',{timeZone:'Asia/Manila',month:'short',day:'numeric',year:'numeric'}),time:d.toLocaleTimeString('en-US',{timeZone:'Asia/Manila',hour:'numeric',minute:'2-digit'})};};
  const fig=(s,old)=>'<figure class="ph-figure'+(old?' is-earlier':'')+'"><div class="ph-paper"><img src="/api/payslips/signature/'+encodeURIComponent(s.id)+'" alt="'+escapeHtml(name)+'’s signature"><span class="ph-sig-line" aria-hidden="true"></span></div><figcaption><b>Signed</b>'+escapeHtml(signedWhen(s.signed_at))+'</figcaption></figure>';
  const pen='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';
  const slip=monthName(p.month)+' · '+(Number(p.period)===2?'Second':'First')+' pay period',at=current?when(current.signed_at):null;
  const facts='<dl class="ph-sig-facts"><div><dt>Status</dt><dd><span class="ph-sig-state" data-state="'+state+'">'+(state==='signed'?'Signed':state==='changed'?'Sign again':'Not signed')+'</span></dd></div>'+
   (at?'<div><dt>Signed on</dt><dd>'+escapeHtml(at.date)+'</dd></div><div><dt>Time</dt><dd>'+escapeHtml(at.time)+'</dd></div>':'')+'<div><dt>Payslip</dt><dd>'+escapeHtml(slip)+'</dd></div></dl>';
  const box=document.createElement('dialog');box.className='payroll-sig-dialog';box.setAttribute('aria-labelledby','payrollSigTitle');
  box.innerHTML='<header><span class="ph-sig-icon" aria-hidden="true">'+pen+'</span><div><h3 id="payrollSigTitle">'+escapeHtml(name)+'’s signature</h3><p>'+escapeHtml(slip)+'</p></div><button type="button" class="ph-close" aria-label="Close">×</button></header>'+
   '<div class="ph-sig-body">'+(current?fig(current):'<p class="ph-quiet">'+(earlier.length?'An admin changed this payslip after it was signed. Waiting for a new signature.':'Not signed yet.')+'</p>')+facts+(earlier.length?'<h5>Earlier signatures <small>Given before an admin changed the payslip</small></h5>'+earlier.map(s=>fig(s,true)).join(''):'')+'</div>'+
   '<div class="ph-sig-foot"><button type="button" class="ph-sig-done">Done</button></div>';
  document.body.append(box);
  const phone=matchMedia('(max-width: 700px)').matches,shut=()=>phone?closeWithMotion(box):box.close();
  box.querySelector('.ph-close').onclick=shut;box.querySelector('.ph-sig-done').onclick=shut;box.addEventListener('click',e=>{if(e.target===box&&matchMedia('(max-width: 700px)').matches)shut();}); // (computers: only × / Done / Esc close it - owner asked 2026-10-20)
  box.addEventListener('cancel',e=>{e.preventDefault();shut();});
  box.addEventListener('close',()=>{box.remove();if(from&&from.isConnected)from.focus({preventScroll:true});});
  if(phone){
   // the sheet takes the focus itself (not Done), so opening never scrolls down to it
   box.tabIndex=-1;
   // swipe down (from the top bar, or anywhere while scrolled to the top); a short or slow swipe springs back
   let y0=null,dy=0,t0=0;
   box.addEventListener('touchstart',e=>{if(e.touches.length!==1||box.classList.contains('payslip-closing'))return;if(box.scrollTop>0&&!e.target.closest('header'))return;y0=e.touches[0].clientY;dy=0;t0=Date.now();box.style.transition='none';},{passive:true});
   box.addEventListener('touchmove',e=>{if(y0==null)return;dy=e.touches[0].clientY-y0;if(dy<=0){box.style.transform='';return;}if(e.cancelable)e.preventDefault();box.style.transform='translateY('+dy+'px)';},{passive:false});
   const end=()=>{if(y0==null)return;const fast=dy/Math.max(1,Date.now()-t0)>.6;y0=null;
    if(dy>110||(dy>40&&fast)){box.classList.add('payslip-closing','is-swiped');box.style.transition=still()?'none':'transform .2s ease-in';box.style.transform='translateY(105%)';setTimeout(()=>{if(box.open)box.close();},still()?0:200);}
    else{box.style.transition=still()?'none':'transform .22s cubic-bezier(.2, .8, .2, 1)';box.style.transform='';}};
   box.addEventListener('touchend',end);box.addEventListener('touchcancel',end);}
  box.showModal();if(phone)box.focus({preventScroll:true});}
// "View payroll" (one employee): their Payroll history (user's request, 2026-10-03: the Pay periods tab was taken out —
// payslips are made with Create payroll, the cutoffs are set in Pay schedule). Every payslip of the employee, newest first,
// each with their signature: HR's copy. The list is only redrawn when it changed (setHtml); the payslips that arrive just
// after the window opens come in one after another (none with reduced motion).
async function openPayrollDialog(emp){
const name=emp.full_name||emp.username;
const dialog=document.createElement('dialog');dialog.className='leave-request-dialog payroll-manage-dialog';dialog.id='payrollManageDialog';dialog.setAttribute('aria-labelledby','payrollManageTitle');
dialog.innerHTML='<div class="payslip-editor-head payroll-manage-head"><button type="button" class="leave-dialog-close" aria-label="Close payroll">×</button>'+avatar(emp,name)+'<div class="payroll-manage-titles"><h3 id="payrollManageTitle">'+escapeHtml(name)+'</h3><p>'+escapeHtml(emp.position||'No position')+'</p></div></div>'+
 '<section class="payroll-history" aria-label="Payroll history"></section>';
document.body.append(dialog);dialog.showModal();const opened=Date.now();
const setHtml=(el,html)=>{if(el._html===html)return false;el._html=html;el.innerHTML=html;return true;};
const animateIn=panel=>{if(still())return;[...panel.querySelectorAll('.ph-head, .ph-stats, .ph-progress, .ph-list > li, .ph-quiet')].slice(0,12).forEach((el,i)=>el.animate([{opacity:0,transform:'translateY(8px)'},{opacity:1,transform:'none'}],{duration:340,delay:i*40,easing:EASE,fill:'backwards'}));};
dialog.querySelector('.leave-dialog-close').onclick=()=>closeWithMotion(dialog);
dialog.addEventListener('cancel',event=>{event.preventDefault();closeWithMotion(dialog);});
let allSlips=null,historyError='';
const refreshSaved=async()=>{try{const r=await fetch('/api/payslips?employee_id='+encodeURIComponent(emp.id),{cache:'no-store'});const list=await r.json();if(!r.ok||!Array.isArray(list))throw Error(list&&list.message||'Payslips could not be loaded.');
  allSlips=list;historyError='';}
 catch(error){historyError=error.message||'Payslips could not be loaded.';}if(dialog.isConnected)drawHistory();};
// The take-home pay, the signature (a button: a larger view with any earlier signatures), signed / sign again / not signed
// and when, and "View payslip" (the payslip as the employee sees it - owner asked 2026-10-15; not the editor).
const historyItem=p=>{const n=k=>Number(p[k])||0,take=Math.round((HISTORY_EARN.reduce((s,k)=>s+n(k),0)-n('deductions'))*100)/100,second=Number(p.period)===2;
  const d=p.attendance_detail&&typeof p.attendance_detail==='object'&&!Array.isArray(p.attendance_detail)?p.attendance_detail:{},covers=d.period_start&&d.period_end&&shortDay(d.period_start)&&shortDay(d.period_end)?shortDay(d.period_start)+' – '+shortDay(d.period_end):'';
  const st=p.signature_state||'unsigned',key=p.month+'-'+(second?2:1),earlier=(Array.isArray(p.signatures)?p.signatures:[]).filter(s=>!s.current).length;
  const sig=st==='signed'&&p.signature?'<button type="button" class="ph-sig" data-ph-sig="'+escapeHtml(key)+'" aria-label="View '+escapeHtml(name)+'’s signature for '+escapeHtml(monthName(p.month))+'"><img src="/api/payslips/signature/'+encodeURIComponent(p.signature.id)+'" alt="" loading="lazy"></button>':'<span class="ph-sig is-empty">'+(st==='changed'?'Changed after signing':'Not signed yet')+'</span>';
  const when=st==='signed'&&p.signature?signedWhen(p.signature.signed_at):st==='changed'?'Waiting for a new signature':'Waiting for '+escapeHtml(name);
  const stale=staleText(d); // a day of it changed after it was made (payslip-stale.js): said under its state, with "Update it" (its editor)
  // phones (owner, 2026-10-29: "Progress + payslip cards"): a date tile (month, payday, year) and the pay period as the
  // title with its days under it (admin-payroll.css shows these there instead of the month and the line under it)
  const [yy,mm]=String(p.month).split('-').map(Number),payday=!second?15:mm===2?new Date(Date.UTC(yy,2,0)).getUTCDate():30,mon=yy&&mm?new Date(Date.UTC(yy,mm-1,1)).toLocaleDateString('en-US',{timeZone:'UTC',month:'short'}):'';
  return '<li class="ph-row" data-state="'+st+'"'+(stale?' data-stale':'')+'><span class="ph-tile" aria-hidden="true"><small>'+escapeHtml(mon)+'</small><b>'+payday+'</b><small>'+(yy||'')+'</small></span>'+
   '<div class="ph-when"><strong>'+escapeHtml(monthName(p.month))+'</strong><small>'+(second?'Second':'First')+' pay period'+(covers?' · '+escapeHtml(covers):'')+'</small><span class="ph-pt"><b>'+(second?'Second':'First')+' pay period</b>'+(covers?'<small>'+escapeHtml(covers)+'</small>':'')+'</span></div>'+
   '<div class="ph-amt"><small>Take-home</small><b>'+peso(take)+'</b></div>'+sig+
   '<div class="ph-state"><span class="ph-pill" data-state="'+st+'">'+(st==='signed'?'Signed':st==='changed'?'Sign again':'Not signed')+'</span><small>'+when+(earlier?' · <button type="button" class="ph-earlier" data-ph-sig="'+escapeHtml(key)+'">'+earlier+' earlier signature'+(earlier>1?'s':'')+'</button>':'')+'</small>'+(stale?'<small class="ph-stale">'+stale+' <button type="button" class="ph-update" data-ph-update="'+escapeHtml(key)+'">Update it</button></small>':'')+'</div>'+
   '<button type="button" class="ph-open" data-ph-open="'+escapeHtml(key)+'">View payslip</button></li>';};
function drawHistory(){const host=dialog.querySelector('.payroll-history');if(!host)return;
  const head='<div class="ph-head"><h4>Payroll history</h4><p>Payslips saved by the admin, each with '+escapeHtml(name)+'’s signature.</p></div>';
  if(!allSlips){setHtml(host,head+'<p class="ph-quiet">'+escapeHtml(historyError||'Loading payslips…')+'</p>');return;}
  const rows=allSlips.slice().sort((a,b)=>String(b.month).localeCompare(String(a.month))||Number(b.period)-Number(a.period)),signed=rows.filter(p=>p.signature_state==='signed').length;
  // phones (owner, 2026-10-29): a summary card first - how many are signed, a bar in the states' colours, the counts
  const again=rows.filter(p=>p.signature_state==='changed').length,parts=[['signed',signed,'signed'],['changed',again,'sign again'],['unsigned',rows.length-signed-again,'waiting']].filter(x=>x[1]>0);
  const progress='<div class="ph-progress"'+(signed===rows.length?' data-done':'')+'><div class="ph-prog-top"><small>Payroll history</small><span>'+rows.length+' '+(rows.length===1?'payslip':'payslips')+'</span></div>'
   +'<p class="ph-prog-count"><b>'+signed+'</b> of '+rows.length+' signed</p><div class="ph-prog-bar" role="img" aria-label="'+signed+' of '+rows.length+' payslips signed">'+parts.map(x=>'<i data-state="'+x[0]+'" style="flex-grow:'+x[1]+'"></i>').join('')+'</div>'
   +'<div class="ph-prog-keys">'+parts.map(x=>'<span data-state="'+x[0]+'"><i aria-hidden="true"></i><b>'+x[1]+'</b> '+x[2]+'</span>').join('')+'</div></div>';
  if(setHtml(host,head+(rows.length?progress+'<div class="ph-stats"><span><b>'+rows.length+'</b> '+(rows.length===1?'payslip':'payslips')+'</span><span data-state="signed"><b>'+signed+'</b> signed</span><span data-state="unsigned"><b>'+(rows.length-signed)+'</b> waiting for a signature</span></div><ul class="ph-list">'+rows.map(historyItem).join('')+'</ul>':'<p class="ph-quiet">No payslips saved for '+escapeHtml(name)+' yet.</p>'))&&Date.now()-opened<1500)animateIn(host);}
// a signature, larger: the one that counts now (if any) and the earlier ones, given before HR changed the payslip
const openSignature=(p,from)=>showSignature(p,name,from);
dialog.addEventListener('click',e=>{
  const u=e.target.closest('[data-ph-update]'),up=u&&allSlips&&allSlips.find(x=>x.month+'-'+(Number(x.period)===2?2:1)===u.dataset.phUpdate);if(u){if(up)updateSlip(up,emp,u);return;}
  const s=e.target.closest('[data-ph-sig]'),o=e.target.closest('[data-ph-open]'),key=(s||o)&&(s||o).dataset[s?'phSig':'phOpen'],p=key&&allSlips&&allSlips.find(x=>x.month+'-'+(Number(x.period)===2?2:1)===key);
  if(p&&s)openSignature(p,s);if(p&&o)viewSlip(p,emp,o);
  // phones: a tap anywhere else on a card opens its payslip, as its "View payslip" does
  if(!s&&!o&&!e.target.closest('button, a')&&matchMedia('(max-width: 700px)').matches){const b=e.target.closest('.ph-row')&&e.target.closest('.ph-row').querySelector('[data-ph-open]'),q=b&&allSlips&&allSlips.find(x=>x.month+'-'+(Number(x.period)===2?2:1)===b.dataset.phOpen);if(q)viewSlip(q,emp,b);}});
document.addEventListener('payslip-saved',refreshSaved);
dialog.onclose=()=>{document.removeEventListener('payslip-saved',refreshSaved);dialog.remove();};
drawHistory();refreshSaved();
}
})();
