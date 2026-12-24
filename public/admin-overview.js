(async()=>{
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const make=(tag,className,text)=>{const el=document.createElement(tag);el.className=className;if(text!==undefined)el.textContent=text;return el;};
// (attendance: yesterday and today only - this page shows today; it read every record ever made, 3 MB after three
// months, until 2026-10-21. Yesterday too, for the hours where the two time zones' days differ.)
const attendanceUrl=()=>'/api/attendance-history?photos=0&from='+new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Manila'}).format(new Date(Date.now()-86400000));
async function get(url){const r=await fetch(url);if(!r.ok)throw Error();const data=await r.json();if(!Array.isArray(data))throw Error();return data;}
// Computers, the hero (owner 2026-12-04, a picture of a dark dashboard: "the style of it like this one but the function is the
// same and the color as well the same"): today's date with a running clock (a timer on this page only, it reads nothing from
// the server) and "Good morning, Ana" (the first name, as the top bar writes it). (Its line on the day - "4 of 12 in today ·
// 2 leave requests to review" - was taken out the same day, owner: "also this one"; the cards below show the same numbers.)
// Under it, "Needs your review": the leave requests and incident reports waiting. Phones never show them (the hidden
// attribute; admin-overview-web.css shows them on computers).
const heroDay={leaves:null,reports:null};
const heroNarrow=matchMedia('(max-width: 700px)');
const heroFirstName=()=>{const user=window.currentUser||{};const first=String(user.full_name||user.employee_name||user.name||'').trim().split(/\s+/)[0]||'';return first.length>2&&first===first.toUpperCase()?first.charAt(0)+first.slice(1).toLowerCase():first;};
// "Good morning, Ana" by the hour in Manila (computers: the hero; phones: the Overview's navy card, below)
const heroGreeting=now=>{const hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Manila',hour:'2-digit',hourCycle:'h23'}).format(now)),name=heroFirstName();return 'Good '+(hour<12?'morning':hour<18?'afternoon':'evening')+(name?', '+name:'');};
// Phones (owner 2026-12-07, a picture of the Overview's navy card: "can you add the good morning here just like on the web
// version"; chose "Across the top"): the greeting at the top of that card under the date and the time ("Monday, December 7",
// "1:45 PM"), on the hero's clock (paintToday draws the card with its empty lines; this fills them)
function paintHello(){
  const hello=document.querySelector('#overviewToday .overview-today-hello');if(!hello)return;
  const now=new Date(),parts=[now.toLocaleDateString('en-US',{timeZone:'Asia/Manila',weekday:'long',month:'long',day:'numeric'}),now.toLocaleTimeString('en-US',{timeZone:'Asia/Manila',hour:'numeric',minute:'2-digit'}),heroGreeting(now)];
  hello.querySelectorAll('.overview-today-hello-day, .overview-today-hello-time, .overview-today-hello-text').forEach((el,i)=>{if(el.textContent!==parts[i])el.textContent=parts[i];});
}
function tickHero(){
  if(document.hidden)return;
  if(heroNarrow.matches){paintHello();return;}
  const date=document.getElementById('ovHeroDate'),clock=document.getElementById('ovHeroClock'),greeting=document.getElementById('ovHeroGreeting');
  if(!date||!clock||!greeting)return;
  const now=new Date();
  date.textContent=now.toLocaleDateString('en-US',{timeZone:'Asia/Manila',weekday:'long',month:'long',day:'numeric',year:'numeric'});
  clock.textContent=now.toLocaleTimeString('en-US',{timeZone:'Asia/Manila',hour:'numeric',minute:'2-digit',second:'2-digit'});
  const text=heroGreeting(now);
  if(greeting.textContent!==text)greeting.textContent=text;
}
// (the name comes in when app.js has read who is signed in: the page's first moments)
tickHero();setInterval(tickHero,1000);if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',tickHero,{once:true});
// a review card: "2 leave requests" / "Waiting for your approval", or with nothing waiting "Leave requests" / "All clear"
function paintReview(id,count,one,many,note){
  const card=document.getElementById(id);if(!card)return;
  const title=card.querySelector('.ov-review-text strong'),line=card.querySelector('.ov-review-text small');
  card.dataset.count=count;
  if(count){title.replaceChildren(make('b','',String(count)),' '+(count===1?one:many));line.textContent=note;}
  else{title.textContent=many.charAt(0).toUpperCase()+many.slice(1);line.textContent='All clear, nothing waiting';}
}
// Phones, Overview tab (owner 2026-11-10: "when the user click the present it will show all the present and then slide down to
// close it ... the pending requests and the pending incident reports it will see only the title and then when they click the
// row of it it will go to that specific module"): a tap on a card opens its list in a sheet from the bottom.
// - Present / Late / Absent / Not in yet / On leave: the people in groups by position (photo with a status dot, name; the Time
//   In for present and late, earliest first, with how late; the leave type and until when for leave).
// - Pending leave requests / Pending incident reports: a row per item - its title, who and when - that opens that request in
//   Leave & Filings (?request=) or that report in Incident Reports (?incident=).
// The sheet closes by pulling it down, tapping above it or Esc. The lists are the ones the cards count, kept up to date when
// the page reads again (paintToday below).
// Computers (owner 2026-11-11, a picture of the Present / Late / Absent today cells: "in the web version is clickable when they
// click it will see the present and their time in, in late the same and on the absent only the absent today"; chose "Centered
// window"): those three open the same lists in a window in the middle of the page, with a × in its corner (Esc or a click
// outside closes it too). Total employees, Pending leave requests and Pending incident reports stay links to their pages, and
// a Ctrl / Shift / middle click on any card still opens its page.
const sheetData={people:null,rest:false,holiday:'',leaves:null,reports:null,approved:null};
const SHEETS={
  present:{title:'Present today',icon:'\u2713',one:'employee',many:'employees',empty:'No one is present on time yet.',note:'Employees who time in on time show here.'},
  late:{title:'Late today',icon:'\u25F7',one:'employee',many:'employees',empty:'No one is late today.',note:'Employees who time in late show here, with how late.'},
  absent:{title:'Absent today',icon:'\u2212',one:'employee',many:'employees',empty:'No one is absent today.',note:'Employees marked absent today show here.'},
  none:{title:'Not in yet',icon:'',one:'employee',many:'employees',empty:'Everyone is in.'},
  onleave:{title:'On leave today',icon:'',one:'employee',many:'employees',empty:'No one is on leave today.'},
  leave:{title:'Pending leave requests',icon:'\u25F7',one:'request',many:'requests',empty:'No leave requests are waiting.'},
  incident:{title:'Pending incident reports',icon:'!',one:'report',many:'reports',empty:'No incident reports are waiting.'}
};
const SHEET_CARDS=[['a.overview-metric[href*="stat=present"]','present'],['a.overview-metric[href*="stat=late"]','late'],['a.overview-metric[href*="stat=absent"]','absent'],['.overview-today-waiting','none'],['.overview-today-onleave','onleave'],['a.overview-metric[href="/admin-leaves.html"]','leave'],['a.overview-metric[href="/admin-incidents.html"]','incident']];
const sheetClock=v=>new Date(v).toLocaleTimeString('en-US',{timeZone:'Asia/Manila',hour:'numeric',minute:'2-digit'});
// (how late a Time In is, by the work schedule of its day: "14 min", "1 h 5 min"; '' when not late)
const sheetLate=v=>{const d=new Date(v);if(Number.isNaN(d.getTime())||!window.WorkSchedule)return '';const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Manila',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(d);const mins=(WorkSchedule.lateMinutes||WorkSchedule.minutesLate)(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Manila'}).format(d),Number(parts.find(p=>p.type==='hour').value),Number(parts.find(p=>p.type==='minute').value));return mins<=0?'':mins<60?mins+' min':Math.floor(mins/60)+' h'+(mins%60?' '+mins%60+' min':'');};
// (how long ago: "Just now", "25m ago", "3h ago", "2d ago"; a week or more: the day, as below)
const sheetAgo=d=>{const mins=Math.max(0,Math.round((Date.now()-d.getTime())/60000));if(mins<1)return 'Just now';if(mins<60)return mins+'m ago';const hours=Math.round(mins/60);if(hours<24)return hours+'h ago';const days=Math.round(hours/24);return days<7?days+'d ago':sheetDay(d);};
// ("Nov 3"; with the year when it is not this year: "Feb 9, 2027")
const sheetDay=v=>{const s=String(v||'');const ymd=/^\d{4}-\d{2}-\d{2}$/.test(s)?s:new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Manila'}).format(new Date(v));const thisYear=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Manila'}).format(new Date()).slice(0,4);return new Date(ymd+'T00:00:00Z').toLocaleDateString('en-US',{timeZone:'UTC',month:'short',day:'numeric',...(ymd.slice(0,4)===thisYear?{}:{year:'numeric'})});};
let sheet=null;
function closeSheet(){
  if(!sheet||!sheet.open||sheet.classList.contains('is-closing'))return;
  if(matchMedia('(prefers-reduced-motion: reduce)').matches){sheet.close();return;}
  sheet.classList.add('is-closing');
  // (computers: the window fades out - admin-overview-web.css)
  if(!matchMedia('(max-width: 700px)').matches){setTimeout(()=>sheet.close(),150);return;}
  sheet.style.transition='transform .22s cubic-bezier(.4, 0, 1, 1)';sheet.style.transform='translateY(105%)';
  setTimeout(()=>sheet.close(),210);
}
function sheetEl(){
  if(sheet)return sheet;
  sheet=document.createElement('dialog');sheet.className='ov-sheet';sheet.setAttribute('aria-labelledby','ovSheetTitle');
  sheet.addEventListener('close',()=>{
    sheet.classList.remove('is-closing');sheet.style.transform='';sheet.style.transition='';
    // (a sheet opened by a tap gives the focus back to the card it came from; a tapped card shows no focus ring after - the
    // owner's picture showed one round "On time", 2026-11-10. Opened with the keyboard, the focus stays where it was.)
    if(sheet.dataset.pointer)requestAnimationFrame(()=>{const card=document.activeElement;if(card&&card!==document.body&&card.closest?.('#adminOverviewSection'))card.blur();});
  });
  sheet.addEventListener('cancel',event=>{event.preventDefault();closeSheet();});
  // a tap above the sheet (on the dimmed page) closes it; on computers, a click anywhere around the window
  sheet.addEventListener('click',event=>{
    if(event.target!==sheet)return;
    const box=sheet.getBoundingClientRect();
    if(matchMedia('(max-width: 700px)').matches?event.clientY<box.top:(event.clientX<box.left||event.clientX>box.right||event.clientY<box.top||event.clientY>box.bottom))closeSheet();
  });
  // pull down to close: only while the sheet is scrolled to its top
  let drag=null;
  sheet.addEventListener('touchstart',event=>{drag=null;if(event.touches.length!==1||sheet.scrollTop>0)return;drag={y:event.touches[0].clientY,x:event.touches[0].clientX,t:Date.now(),d:0,on:false};},{passive:true});
  sheet.addEventListener('touchmove',event=>{
    if(!drag)return;
    const d=event.touches[0].clientY-drag.y;
    if(!drag.on){if(d<0||Math.abs(event.touches[0].clientX-drag.x)>Math.abs(d)){drag=null;return;}if(d<8)return;drag.on=true;sheet.getAnimations().forEach(a=>a.finish());sheet.style.transition='none';}
    event.preventDefault();drag.d=d;sheet.style.transform='translateY('+Math.max(0,d)+'px)';
  },{passive:false});
  const release=()=>{
    if(!drag)return;const {on,d,t}=drag;drag=null;if(!on)return;
    if(d>100||d/Math.max(1,Date.now()-t)>0.6){closeSheet();return;}
    sheet.style.transition='transform .25s cubic-bezier(.2, .8, .2, 1)';sheet.style.transform='';
  };
  sheet.addEventListener('touchend',release);sheet.addEventListener('touchcancel',()=>{if(drag)drag.d=0;release();});
  document.body.append(sheet);
  return sheet;
}
function fillSheet(kind){
  const info=SHEETS[kind];if(!info||!sheet)return;
  const people=kind in {present:1,late:1,absent:1,none:1,onleave:1};
  const title=kind==='none'&&sheetData.rest?'Rest day':info.title;
  let items=null;
  if(people&&sheetData.people){items=sheetData.people.filter(p=>p.status===(kind==='onleave'?'leave':kind));if(kind==='present'||kind==='late')items.sort((a,b)=>new Date(a.record['time in']||8.64e15)-new Date(b.record['time in']||8.64e15));}
  if(kind==='leave'&&sheetData.leaves)items=sheetData.leaves;
  if(kind==='incident'&&sheetData.reports)items=sheetData.reports;
  const head=make('header','ov-sheet-head');
  const icon=make('span','ov-sheet-icon',info.icon);icon.setAttribute('aria-hidden','true');
  const words=make('div','');const h=make('h2','',title);h.id='ovSheetTitle';
  // (computers, "Empty card" - owner 2026-11-11, a picture of an empty Present today window: "redesign this on the web version
  // of it make it more modern and professional look of it": the day and how many of everyone under the title, "Wed, Nov 11 \u00b7
  // 2 of 12 employees", and an empty list as a card with a round icon, a bold line and a quieter one. Phones keep "2 employees"
  // and one line; a window open while the width crosses 700px closes, so it is never drawn for the other size.)
  const wide=people&&!matchMedia('(max-width: 700px)').matches,everyone=sheetData.people?sheetData.people.length:0;
  const count=!items?'Loading\u2026':wide?new Date().toLocaleDateString('en-US',{timeZone:'Asia/Manila',weekday:'short',month:'short',day:'numeric'})+' \u00b7 '+items.length+' of '+everyone+' '+(everyone===1?info.one:info.many):items.length+' '+(items.length===1?info.one:info.many);
  words.append(h,make('p','',count));
  // (computers: the × in the window's corner, drawn by close-buttons.css; phones hide it - their sheet is pulled down)
  const shut=make('button','ov-sheet-x leave-dialog-close');shut.type='button';shut.setAttribute('aria-label','Close');shut.addEventListener('click',closeSheet);
  head.append(icon,words,shut);
  const body=make('ul','ov-sheet-list is-inbox'+(people?' is-people':''));
  // (a round photo - the picture, or the initials when there is none or it does not load)
  const avatarOf=(name,photo)=>{
    const avatar=make('span','ov-sheet-avatar',name.trim().split(/\s+/).map(w=>w[0]).slice(0,2).join('').toUpperCase());avatar.setAttribute('aria-hidden','true');
    if(photo){const img=document.createElement('img');img.src=photo;img.alt='';img.loading='lazy';img.addEventListener('error',()=>img.remove(),{once:true});avatar.append(img);}
    return avatar;
  };
  if(items&&!items.length){
    const li=make('li','ov-sheet-empty',wide?undefined:kind==='none'&&sheetData.rest?'No one is on a rest day.':info.empty);
    if(wide){const mark=make('span','ov-sheet-empty-icon');mark.setAttribute('aria-hidden','true');li.append(mark,make('b','ov-sheet-empty-title',info.empty.replace(/\.$/,'')));if(info.note)li.append(make('span','ov-sheet-empty-note',info.note));}
    body.append(li);
  }
  let content=body;
  if(people&&items&&items.length){
    // "Team groups" (owner 2026-11-11, a picture of the "Not in yet" list: "make another design to this make it modern and
    // professional look"; replaced the inbox rows of 2026-11-10): the people grouped by position (A-Z, "No position" last)
    // under a small heading with how many, each group one rounded card. A dot on the photo in the list's colour shows the
    // status (no tag repeated on every row). On time / Late: the Time In on the right (earliest first), Late with how late.
    // On leave: the leave type and until when; a holiday: its name. The rows open nothing.
    const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Manila'}).format(new Date());
    const personRow=item=>{
      const e=item.e,name=String(e.full_name||e.username||'Employee'),into=kind==='present'||kind==='late'?item.record['time in']:'';
      const li=make('li',''),row=make('div','ov-sheet-row');
      const face=make('span','ov-sheet-face'),dot=make('i','ov-sheet-dot');dot.setAttribute('aria-hidden','true');face.append(avatarOf(name,e.profile_image),dot);
      const lines=make('span','ov-sheet-lines');lines.append(make('b','ov-sheet-name',name));
      const leave=kind==='onleave'&&sheetData.approved?sheetData.approved.get(String(e.id)):null;
      if(leave){const end=String(leave.end_date||leave.start_date||'').slice(0,10);lines.append(make('span','ov-sheet-note is-leave',String(leave.leave_type||'Leave')+' \u00b7 '+(end>today?'until '+sheetDay(end):'today only')));}
      if(kind==='present'&&!into&&item.holiday&&sheetData.holiday)lines.append(make('span','ov-sheet-note is-holiday',sheetData.holiday));
      row.append(face,lines);
      if(into){
        const side=make('span','ov-sheet-side'),clock=make('span','ov-sheet-clock',sheetClock(into));clock.title='Time In';side.append(clock);
        if(kind==='late'){const late=sheetLate(into),tag=make('span','ov-sheet-tag',late?late+' late':'Late');tag.dataset.chip='late';side.append(tag);}
        row.append(side);
      }
      li.append(row);return li;
    };
    const teams=new Map();
    items.forEach(item=>{const label=String(item.e.position||item.e.department||'').trim()||'No position',key=label.toLowerCase();if(!teams.has(key))teams.set(key,{label,items:[]});teams.get(key).items.push(item);});
    content=make('div','ov-sheet-teams');
    [...teams.values()].sort((a,b)=>(a.label==='No position')-(b.label==='No position')||a.label.localeCompare(b.label)).forEach(team=>{
      const section=make('section','ov-sheet-team'),heading=make('h3','ov-sheet-team-head');
      heading.append(make('span','ov-sheet-team-name',team.label),make('span','ov-sheet-team-count',String(team.items.length)));
      const list=make('ul','ov-sheet-list is-team');team.items.forEach(item=>list.append(personRow(item)));
      section.append(heading,list);content.append(section);
    });
  }else (items||[]).forEach(item=>{
    const li=make('li','');
    // "Inbox rows" (owner 2026-11-10, after "Person cards" with a Happened / Filed panel: "redesign this again ... make it
    // modern look and professional look"): clean rows with thin dividers, like an inbox - the employee's photo, their name
    // with how long ago it was filed on the right, the title with the kind of report as a small tag (when it says more than
    // the title), and one quiet line: when it happened (a report) or the leave's days and how long, and when it was filed.
    // The leave list has no photos, so they come from the employees.
    const link=document.createElement('a');link.className='ov-sheet-link';
    link.href=kind==='leave'?'/admin-leaves.html?request='+encodeURIComponent(item.id):'/admin-incidents.html?incident='+encodeURIComponent(item.id);
    const name=String(item.full_name||'Employee');
    const photo=item.profile_image||((sheetData.people||[]).find(p=>String(p.e.id)===String(item.employee_id))||{e:{}}).e.profile_image;
    const titleText=kind==='leave'?String(item.leave_type||'Leave request'):String(item.title||item.category||'Incident report');
    const moment=v=>{const d=v?new Date(v):null;return d&&!Number.isNaN(d.getTime())?d:null;};
    const filed=moment(item.created_at);
    const top=make('span','ov-sheet-top');top.append(make('b','ov-sheet-name',name));
    if(filed){const ago=make('span','ov-sheet-ago',sheetAgo(filed));ago.title='Filed '+sheetDay(filed)+', '+sheetClock(filed);top.append(ago);}
    const mid=make('span','ov-sheet-mid');mid.append(make('span','ov-sheet-title',titleText));
    if(kind==='incident'){const what=String(item.category||'').replace(/\s*\(please specify\)\s*$/i,'').trim();if(what&&what.toLowerCase()!==titleText.trim().toLowerCase())mid.append(make('span','ov-sheet-tag',what));}
    const meta=make('span','ov-sheet-meta');
    if(kind==='incident'){const happened=moment(item.occurred_at);meta.append(make('span','is-happened',happened?sheetDay(happened)+', '+sheetClock(happened):'Not given'));}
    else{
      const ymd=/^\d{4}-\d{2}-\d{2}$/,start=String(item.start_date||''),end=String(item.end_date||start);
      const days=ymd.test(start)&&ymd.test(end)?Math.round((Date.parse(end+'T00:00:00Z')-Date.parse(start+'T00:00:00Z'))/864e5)+1:0;
      const length=/half/i.test(titleText)?'Half day':days>0?days+(days===1?' day':' days'):'';
      if(start)meta.append(make('span','is-leave',sheetDay(start)+(end!==start?' \u2013 '+sheetDay(end):'')+(length?' \u00b7 '+length:'')));
    }
    if(filed)meta.append(make('span','is-filed','Filed '+sheetDay(filed)));
    link.append(avatarOf(name,photo),top,mid,meta);li.append(link);
    body.append(li);
  });
  sheet.dataset.kind=kind;sheet.classList.toggle('is-rest',kind==='none'&&sheetData.rest);sheet.classList.toggle('is-teams',content!==body);
  sheet.replaceChildren(head,content);
}
function openSheet(kind,byPointer){const el=sheetEl();fillSheet(kind);el.dataset.pointer=byPointer?'1':'';if(!el.open){el.scrollTop=0;el.showModal();}}
// (a window open while the page goes from phone to computer width, or back, closes: each has its own look)
matchMedia('(max-width: 700px)').addEventListener('change',()=>{if(sheet&&sheet.open)sheet.close();});
// (computers: only these three cards open a window)
const WEB_SHEETS=['present','late','absent'];
// (a capture listener on the window: it runs before kpi-motion.js, whose card press would otherwise open the card's page)
window.addEventListener('click',event=>{
  if(event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
  const section=document.getElementById('adminOverviewSection'),onPhone=matchMedia('(max-width: 700px)').matches;
  if(!section||(onPhone&&section.dataset.mobileTab!=='overview')||!section.contains(event.target))return;
  const hit=SHEET_CARDS.find(([selector,kind])=>(onPhone||WEB_SHEETS.includes(kind))&&event.target.closest?.(selector));
  if(!hit)return;
  event.preventDefault();
  openSheet(hit[1],event.detail>0);
},true);
const results=await Promise.allSettled([get('/api/employees'),get('/api/leave-requests'),get('/api/announcements'),get(attendanceUrl())]);
// Today's status per employee. One rule for the KPI counts, the attendance rows and the phone summary: an admin override
// (present / late / half day / undertime / absent) wins, otherwise the latest time in today decides (late after the grace period, work-schedule.js: from 08:11 since Sep 28, 2026).
// Returns 'present', 'late', 'absent', 'half-day', 'undertime', or 'none' when nothing is recorded yet.
const dayKey=value=>{const d=new Date(value);return Number.isNaN(d.getTime())?'':d.toLocaleDateString('en-CA',{timeZone:'Asia/Manila'});};
const setCount=(id,value)=>{const el=document.getElementById(id);if(el){const first=!('count' in el.dataset);el.textContent=value;el.dataset.count=value;if(first)countUp([el]);}};
const phone=matchMedia('(max-width: 700px)');
// Phones, Overview tab: the numbers count up from 0 to their value when they first come in and each time the tab is opened
// again (owner 2026-11-10, "Solid colour cards"). Computers, the other tabs and "reduce motion" keep the plain number; a number
// that changes on the way ends on its new value.
const calm=matchMedia('(prefers-reduced-motion: reduce)');
function countUp(numbers){
  const section=document.getElementById('adminOverviewSection');
  if(!phone.matches||calm.matches||!section||section.dataset.mobileTab!=='overview')return;
  const list=numbers.filter(el=>el&&/^\d+$/.test(el.dataset.count||'')&&Number(el.dataset.count)>0);
  if(!list.length)return;
  const start=performance.now();
  const step=now=>{const t=Math.min(1,(now-start)/900),eased=1-Math.pow(1-t,3);list.forEach(el=>{el.textContent=t<1?String(Math.round(Number(el.dataset.count)*eased)):el.dataset.count;});if(t<1)requestAnimationFrame(step);};
  requestAnimationFrame(step);
}
const attendanceHost=document.getElementById('overviewAttendance');
let arrangeOnPhone=null; // the phone-order listener of the attendance list on screen (taken off before the list is drawn again)
// The tiles, today's attendance list and the phone summary, from [employees, leaves, (announcements, unused here),
// attendance] as settled promises. Drawn when the page opens, and again when something changed (follow-hr.js, below):
// the list is built afresh, and the status chip and "Show all" the admin chose on a phone are put back.
function paintToday(results){
const todayKey=dayKey(new Date());
// a rest day (work-schedule.js: Saturdays and Sundays from Sep 28, 2026): the people with nothing recorded show "Rest day"
// rather than "Not in yet" (#overviewAttendance[data-rest] in the CSS), in the phone note, chips and summary too
const restToday=!WorkSchedule.isWorkday(todayKey);
const todayRows=results[3].status==='fulfilled'?results[3].value.filter(r=>dayKey(r.timestamp)===todayKey):[];
function statusOf(employee){
const records=todayRows.filter(r=>String(r.employee_id)===String(employee.id));
const override=records.find(r=>['present','late','half day','undertime','absent'].includes(String(r.attendance_type||'').toLowerCase()));
let status=override?String(override.attendance_type).toLowerCase():'';
// (the day's FIRST Time In decides on time / late, as on the employee's page and in payroll - 2026-10-30: the newest one
// was used here, so a second Time In later in the day showed the person late)
if(!override){const arrivals=records.filter(r=>String(r.attendance_type||'').toLowerCase()==='time in').sort((a,b)=>new Date(a.timestamp)-new Date(b.timestamp));
if(arrivals.length){const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Manila',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(arrivals[0].timestamp));const minutes=Number(parts.find(p=>p.type==='hour').value)*60+Number(parts.find(p=>p.type==='minute').value);status=WorkSchedule.isLate(todayKey,0,minutes)?'late':'present';}}
return status?status.replace(' ','-'):'none';
}
// Phones label each attendance row with its status; nobody on approved leave today is shown as "not in yet"
// (the approved leave itself is kept for the phone "On leave today" sheet: its type and until when)
const approvedToday=new Map();
(results[1].status==='fulfilled'?results[1].value:[]).forEach(l=>{if(String(l.status).toLowerCase()==='approved'&&String(l.start_date||'')<=todayKey&&todayKey<=String(l.end_date||l.start_date||'')&&!approvedToday.has(String(l.employee_id)))approvedToday.set(String(l.employee_id),l);});
const onLeave=new Set(approvedToday.keys());
sheetData.approved=approvedToday;
// a non-working holiday on an office day: everyone who has started reads Present with nothing to do (owner 2026-11-03: "when
// it is holiday all employee will be automatically present"; only shown, nothing is saved - admin-employees.html holidayPresent)
const holidayInfo=window.PhilippineHolidays&&window.PhilippineHolidays[todayKey];
const holidayToday=!restToday&&holidayInfo&&holidayInfo.nonWorking?holidayInfo.name:'';
const hasStarted=employee=>{const start=dayKey(employee.date_hired||employee.created_at);return !!start&&start<=todayKey;};
const rowStatus=employee=>{const status=statusOf(employee);if(status!=='none')return status;if(onLeave.has(String(employee.id)))return 'leave';return holidayToday&&hasStarted(employee)?'present':'none';};
if(attendanceHost){
  // what the admin chose on the list shown until now (phones), put back once the new list is drawn
  const wasExpanded='expanded' in attendanceHost.dataset;
  // (phones: the cards rise in one by one when the Attendance tab opens; a list drawn again later - follow-hr.js - comes in
  // still, data-still, until the tab is opened again)
  const drawnBefore=!!attendanceHost.querySelector('tbody');
  ['rest','idle','capped','expanded','filter','now'].forEach(key=>{delete attendanceHost.dataset[key];});
  attendanceHost.style.removeProperty('--now');
  if(arrangeOnPhone){phone.removeEventListener('change',arrangeOnPhone);arrangeOnPhone=null;}
  if(results[0].status!=='fulfilled'||results[3].status!=='fulfilled'){
    attendanceHost.textContent='Attendance is unavailable. Check your connection and sign in again.';
  }else{
    const day=value=>{const d=new Date(value);return Number.isFinite(d.getTime())?new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Manila',year:'numeric',month:'2-digit',day:'2-digit'}).format(d):'';};
    const today=day(new Date());
    const records=new Map();
    results[3].value.forEach(row=>{
      const type=String(row.attendance_type||'').toLowerCase();
      if(!['time in','time out'].includes(type)||day(row.timestamp)!==today)return;
      const id=String(row.employee_id),record=records.get(id)||{};
      // (the first Time In and the last Time Out of the day)
      if(!record[type]||(type==='time in'?new Date(row.timestamp)<new Date(record[type]):new Date(row.timestamp)>new Date(record[type])))record[type]=row.timestamp;
      records.set(id,record);
    });
    const employees=results[0].value.filter(e=>e.role==='employee').sort((a,b)=>String(a.full_name||a.username||'').localeCompare(String(b.full_name||b.username||'')));
    const statuses=employees.map(rowStatus);
    sheetData.people=employees.map((e,i)=>{const record=records.get(String(e.id))||{};return {e,status:statuses[i],record,holiday:!!holidayToday&&statuses[i]==='present'&&!record['time in']&&!record['time out']};});
    sheetData.rest=restToday;sheetData.holiday=holidayToday;
    // Computers: the Employee attendance switch card's line - "4 of 12 in today" (present, late, half day, undertime)
    const tabNote=document.getElementById('ovTabAttendanceNote');
    if(tabNote){const inToday=statuses.filter(status=>['present','late','half-day','undertime'].includes(status)).length;tabNote.textContent=restToday?'Rest day today':holidayToday?holidayToday+' today':!employees.length?'No employee accounts yet':inToday+' of '+employees.length+' in today';}
    const time=value=>value?new Date(value).toLocaleTimeString('en-US',{timeZone:'Asia/Manila',hour:'numeric',minute:'2-digit'}):'—';
    // (phones draw "AM" / "PM" smaller; computers show the same text as before)
    const timeHtml=value=>esc(time(value)).replace(/ (AM|PM)$/,'<span class="attendance-ampm"> $1</span>');
    // Phones: a bar of each person's day from the shift start to the shift end (work-schedule.js: 8:00 AM to 6:00 PM since
    // Sep 28, 2026), filled from the first Time In to the last Time Out, or to now while they are still in (data-live).
    // The cell carries the hidden attribute, so computers never show it.
    const clockOf=value=>{const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Manila',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(value));return Number(parts.find(p=>p.type==='hour').value)*60+Number(parts.find(p=>p.type==='minute').value);};
    const shiftFrom=24*60-WorkSchedule.minutesLate(todayKey,24,0);
    const shiftTo=(()=>{const end=WorkSchedule.shiftEnd(todayKey);if(!end)return shiftFrom+9*60;const [h,m]=end.split(':').map(Number);return h*60+m;})();
    const share=minutes=>Math.max(0,Math.min(100,Math.round((minutes-shiftFrom)/(shiftTo-shiftFrom)*1000)/10));
    const hourText=minutes=>{const h=Math.floor(minutes/60)%24,m=minutes%60;return (h%12||12)+(m?':'+String(m).padStart(2,'0'):'')+(h<12?' AM':' PM');};
    const nowAt=clockOf(new Date());
    const dayCell=record=>{
      const into=record['time in'],out=record['time out'];
      let fill='';
      if(into){const from=share(clockOf(into)),done=!!out&&new Date(out)>new Date(into);fill=' style="--from:'+from+'%;--to:'+Math.max(from,share(done?clockOf(out):nowAt))+'%"'+(done?'':' data-live');}
      return '<td class="overview-attendance-day" hidden aria-hidden="true" data-from="'+hourText(shiftFrom)+'" data-to="'+hourText(shiftTo)+'"'+fill+'><i class="overview-attendance-track"><b></b></i></td>';
    };
    attendanceHost.innerHTML=employees.length?'<div class="overview-attendance-scroll"><table><thead><tr><th scope="col">Employee</th><th scope="col">Time in</th><th scope="col">Time out</th></tr></thead><tbody>'+employees.map((e,i)=>{const record=records.get(String(e.id))||{};const onHoliday=holidayToday&&statuses[i]==='present'&&!record['time in']&&!record['time out'];return '<tr data-status="'+statuses[i]+'"'+(onHoliday?' data-holiday':'')+'><th scope="row"><span class="overview-attendance-person"><span class="overview-attendance-avatar" aria-hidden="true">'+esc(String(e.full_name||e.username||'Employee').trim().split(/\s+/).map(word=>word[0]).slice(0,2).join('').toUpperCase())+(e.profile_image?'<img src="'+esc(e.profile_image)+'" alt="" loading="lazy">':'')+'</span><span>'+esc(e.full_name||e.username||'Employee')+(onHoliday?'<small class="overview-attendance-holiday">'+esc(holidayToday)+'</small>':'')+'</span></span></th><td><span class="attendance-time time-in"'+(record['time in']?'':' data-empty')+'>'+timeHtml(record['time in'])+'</span></td><td><span class="attendance-time time-out"'+(record['time out']?'':' data-empty')+'>'+timeHtml(record['time out'])+'</span></td>'+dayCell(record)+'</tr>';}).join('')+'</tbody></table></div><p class="overview-attendance-note">— No recorded time today</p>':'No employee accounts yet.';
    attendanceHost.querySelectorAll('img').forEach(img=>img.addEventListener('error',()=>img.remove(),{once:true}));
    if(restToday)attendanceHost.dataset.rest='';
    if(drawnBefore)attendanceHost.dataset.still='';
    if(!restToday&&!holidayToday&&nowAt>=shiftFrom&&nowAt<=shiftTo){attendanceHost.dataset.now='';attendanceHost.style.setProperty('--now',share(nowAt)+'%');}
    // Phones only (desktop keeps the A–Z table; the note and button below carry the hidden attribute there):
    // the rows are put in "issues first" order (late, absent, not in yet, half day / undertime, on leave, on time; A–Z within each),
    // a long list shows its first 8 rows plus "Show all N employees", and a morning with nobody in yet shows one note instead of N empty rows.
    const tbody=attendanceHost.querySelector('tbody');
    if(tbody){
      const rank={late:0,absent:1,none:2,'half-day':3,undertime:3,leave:4,present:5};
      const rows=[...tbody.rows];
      const phoneOrder=rows.map((row,i)=>({row,i,rank:rank[statuses[i]]??5})).sort((a,b)=>a.rank-b.rank||a.i-b.i).map(item=>item.row);
      phoneOrder.forEach((row,n)=>row.style.setProperty('--i',Math.min(n,12)));
      const arrange=()=>tbody.append(...(phone.matches?phoneOrder:rows));
      if(phone.matches)arrange();
      arrangeOnPhone=arrange;phone.addEventListener('change',arrange);
      const idle=statuses.every(status=>status==='none'||status==='leave');
      const capped=!idle&&rows.length>12;
      if(capped)phoneOrder.slice(8).forEach(row=>{row.dataset.more='';});
      if(idle||capped){
        attendanceHost.dataset[idle?'idle':'capped']='';
        if(idle){const note=make('p','overview-attendance-idle',restToday?'Rest day — no work today':'No one has clocked in yet');note.hidden=true;attendanceHost.append(note);}
        const more=make('button','overview-attendance-more');more.type='button';more.hidden=true;
        const label=()=>{const open='expanded' in attendanceHost.dataset;more.textContent=open?'Show fewer':'Show all '+rows.length+' employees';more.setAttribute('aria-expanded',String(open));};
        more.onclick=()=>{
          if('expanded' in attendanceHost.dataset){delete attendanceHost.dataset.expanded;label();more.scrollIntoView({block:'nearest'});}
          else{attendanceHost.dataset.expanded='';label();}
        };
        label();attendanceHost.append(more);
        if(wasExpanded&&capped){attendanceHost.dataset.expanded='';label();}
      }
      // (no status chips above the list since 2026-12-04: the owner, with a picture of them, "removed this one"; the cards
      // show everyone, issues first - admin-overview-web.css)
    }
  }
}
if(results[0].status==='fulfilled'){const employees=results[0].value.filter(e=>e.role==='employee');setCount('overviewTotal',employees.length);if(results[3].status==='fulfilled'){
const counts={present:0,absent:0,late:0};
for(const employee of employees){const status=rowStatus(employee);if(Object.hasOwn(counts,status))counts[status]++;}
for(const [status,id] of [['present','overviewPresent'],['absent','overviewAbsent'],['late','overviewLate']])setCount(id,counts[status]);
// Phones: each KPI card draws its share of all employees as a slim bar (--share)
for(const [status,id] of [['present','overviewPresent'],['absent','overviewAbsent'],['late','overviewLate']])document.getElementById(id)?.closest('.overview-metric')?.style.setProperty('--share',(employees.length?Math.round(counts[status]/employees.length*100):0)+'%');
// Phones: "N in today" (everyone who came in: present, late, half day, undertime), a bar of the whole headcount and a legend
// for the parts the tiles don't show, so the parts always add up to the total. The container stays hidden on desktop,
// and stays empty with no employees (phones then lead with the total instead).
const todayHost=document.getElementById('overviewToday');
if(todayHost&&employees.length){
  const tally={present:0,late:0,'half-day':0,undertime:0,absent:0,none:0,leave:0};
  employees.forEach(employee=>{tally[rowStatus(employee)]++;});
  const inToday=tally.present+tally.late+tally['half-day']+tally.undertime;
  const number=make('strong','',String(inToday));number.dataset.count=inToday;
  const count=make('p','overview-today-count');count.append(number,' ',make('span','','in today'));
  const parts=[['present','present'],['late','late'],['half-day','half day'],['undertime','undertime'],['absent','absent'],['none',restToday?'on rest day':'not in yet'],['leave','on leave']].filter(([key])=>tally[key]>0);
  const bar=make('span','overview-today-bar');bar.setAttribute('role','img');
  bar.setAttribute('aria-label',parts.map(([key,text])=>tally[key]+' '+text).join(', '));
  parts.forEach(([key])=>{const part=make('i','is-'+key);part.style.flexGrow=tally[key];bar.append(part);});
  // (the "Not in yet" card comes in when the tab opens; drawn again later - follow-hr.js - it comes in still, data-still, until the
  // tab is opened again)
  const drawnBefore=todayHost.childElementCount>0;
  // Phones, "Two sections" (owner 2026-11-10: "redesign it again make it simple and easy to understand it"): the day beside
  // the "Attendance today" heading ("Tue, Nov 10", with the holiday or "Rest day") and one plain sentence on top of the card,
  // "4 of 12 employees are in" (its number counts up). The hidden attribute keeps both off computers.
  const dateLine=make('p','overview-today-date',new Date().toLocaleDateString('en-US',{timeZone:'Asia/Manila',weekday:'short',month:'short',day:'numeric'})+(holidayToday?' · '+holidayToday:restToday?' · Rest day':''));dateLine.hidden=true;
  const sentence=make('p','overview-today-sentence');sentence.hidden=true;
  const sentenceNumber=make('strong','',String(inToday));sentenceNumber.dataset.count=inToday;
  // ("Spotlight header", owner 2026-11-10: the sentence on the left, how much of everyone that is on the right)
  const sentenceLead=make('span','overview-today-lead');
  sentenceLead.append(sentenceNumber,' of '+employees.length+(employees.length===1?' employee':' employees')+(inToday===1?' is in':' are in'));
  // (the greeting across the card's top: its date and time, "Good afternoon, Ana" - paintHello fills them)
  const hello=make('span','overview-today-hello'),helloWhen=make('span','overview-today-hello-when');
  helloWhen.append(make('span','overview-today-hello-day'),' ',make('span','overview-today-hello-time'));
  hello.append(helloWhen,make('span','overview-today-hello-text'));
  // (the 3D blocks, big on the card's right on phones - owner 2026-12-07, "Big on the right": the CSS draws them in this)
  const art=make('span','overview-today-art');art.setAttribute('aria-hidden','true');
  sentence.append(hello,sentenceLead,make('span','overview-today-pct',Math.round(inToday/employees.length*100)+'%'),art);
  todayHost.replaceChildren(dateLine,sentence,count,bar);
  paintHello();
  const extra=parts.filter(([key])=>!['present','late','absent'].includes(key));
  if(extra.length){const legend=make('p','overview-today-legend');extra.forEach(([key,text])=>legend.append(make('span','is-'+key,tally[key]+' '+text)));todayHost.append(legend);}
  // Phones (owner 2026-11-10, "Solid colour cards"): the people not in yet (or, on a rest day, resting) as a card of their own
  // beside Present / Late / Absent. The hidden attribute keeps it off computers (admin-dashboard-mobile.css shows it on phones).
  const waiting=make('button','overview-today-waiting'+(restToday?' is-rest':''));waiting.type='button';waiting.hidden=true;
  const waitingIcon=make('span','overview-today-waiting-icon');waitingIcon.setAttribute('aria-hidden','true');
  const waitingCount=make('strong','',String(tally.none));waitingCount.dataset.count=tally.none;
  waiting.append(waitingIcon,waitingCount,' ',make('span','overview-today-waiting-label',restToday?'Rest day':'Not in yet'));
  todayHost.append(waiting);
  // Phones (owner 2026-11-10, a picture of the "Not in yet" row: "add like this one but on on leave"): the people on approved
  // leave today as a row of their own under "Not in yet" (it opens their list); hidden on computers like "Not in yet".
  const leaveRow=make('button','overview-today-onleave');leaveRow.type='button';leaveRow.hidden=true;
  const leaveRowIcon=make('span','overview-today-waiting-icon');leaveRowIcon.setAttribute('aria-hidden','true');
  const leaveRowCount=make('strong','',String(tally.leave));leaveRowCount.dataset.count=tally.leave;
  leaveRow.append(leaveRowIcon,leaveRowCount,' ',make('span','overview-today-waiting-label','On leave'));
  todayHost.append(leaveRow);
  // Phones, "Ring + tiles" (owner 2026-12-07): today's counts on the section as style variables, for the ring of everyone
  // and each tile's share and bar (admin-dashboard-mobile.css); --ov-in: how many are in, for the Attendance tab's navy summary
  const overviewSection=document.getElementById('adminOverviewSection');
  if(overviewSection){
    const ring={total:employees.length,in:inToday,present:tally.present,late:tally.late,partial:tally['half-day']+tally.undertime,absent:tally.absent,leave:tally.leave,none:tally.none};
    for(const [key,value] of Object.entries(ring))overviewSection.style.setProperty('--ov-'+key,String(value));
    for(const key of ['present','late','absent','none'])overviewSection.style.setProperty('--ov-'+key+'-pct',String(Math.round(tally[key]/employees.length*100)));
  }
  if(drawnBefore)todayHost.dataset.still='';else countUp([number,sentenceNumber,waitingCount,leaveRowCount]);
}
}}
if(results[1].status==='fulfilled'){sheetData.leaves=results[1].value.filter(l=>String(l.status).toLowerCase()==='pending').sort((a,b)=>String(b.created_at||'').localeCompare(String(a.created_at||'')));setCount('overviewPending',sheetData.leaves.length);heroDay.leaves=sheetData.leaves.length;paintReview('ovReviewLeave',heroDay.leaves,'leave request','leave requests','Waiting for your approval');}
// Incident reports still waiting for review (not yet resolved or dismissed)
get('/api/incident-reports').then(reports=>{sheetData.reports=reports.filter(r=>!/resolved|closed|rejected|dismissed/i.test(String(r.status||'Submitted')));setCount('overviewIncidents',sheetData.reports.length);heroDay.reports=sheetData.reports.length;paintReview('ovReviewIncident',heroDay.reports,'incident report','incident reports','Waiting for your review');if(sheet&&sheet.open&&sheet.dataset.kind==='incident')fillSheet('incident');}).catch(()=>{});
if(sheet&&sheet.open&&!sheet.classList.contains('is-closing'))fillSheet(sheet.dataset.kind);
}
paintToday(results);
document.getElementById('adminOverviewSection')?.addEventListener('overview-tab-shown',()=>countUp([...document.querySelectorAll('.overview-metrics strong[data-count]')]));
const host=document.getElementById('overviewAnnouncements');
if(results[2].status==='fulfilled'){
  // mobileAgenda: phones get the month card and the month's announcements as a list; currentList: computers show the
  // current posts as cards instead (owner 2026-12-04), with "See all" and, when nothing is current, "Post an announcement"
  renderOverviewCalendar(host,results[2].value,{mobileAgenda:true,currentList:true,allHref:'/admin-announcements.html',emptyHref:'/admin-announcements.html'});
  // Computers: the Events & announcements switch card's line - how many posts are current (overviewCurrentPosts: events
  // from today on, announcements from the last 30 days)
  const eventsNote=document.getElementById('ovTabEventsNote');
  if(eventsNote){
    const current=overviewCurrentPosts(results[2].value).length;
    eventsNote.textContent=current?current+(current===1?' current post':' current posts'):'Nothing current';
  }
  host.addEventListener('click',event=>{
    // data-picked marks a day the admin chose; the calendar's own pick after a month change stays quiet on phones
    if(event.target.closest?.('.oc-a-step'))delete host.dataset.picked;
    const key=event.target.closest?.('.oc-day-number')?.dataset.date;
    if(!key)return;
    host.dataset.picked='';
    // Tapping a day in the month grid brings that day's announcements into view (phones; and computers since the
    // agenda beside the month lists them, owner 2026-12-04)
    host.querySelector('.oc-a-row[data-a-row="'+key+'"]')?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'nearest'});
  });
}
else host.textContent='Announcements are currently unavailable.';
if(results.some(r=>r.status==='rejected'))document.getElementById('overviewLoadStatus').textContent='Some records could not be loaded. Check the server connection and sign in again.';
// The tiles and today's list follow HR (owner asked 2026-10-16: a Time In while this page was open showed only after F5):
// read again when something changed, when the page is looked at again and once a minute (follow-hr.js), 10 s apart at
// least - the attendance read is the big one. A read that fails leaves the page as it is. The announcements calendar is
// the admin's own and stays as drawn.
if(window.followHrData)window.followHrData(async()=>{const fresh=await Promise.allSettled([get('/api/employees'),get('/api/leave-requests'),Promise.resolve([]),get(attendanceUrl())]);if(fresh[0].status==='fulfilled'&&fresh[3].status==='fulfilled')paintToday(fresh);},{gapMs:10000});
})();

// Computers: the two lists one at a time under tabs - Employee attendance (first) and Events & announcements (owner 2026-12-04,
// the dashboard picture); the arrow keys move between them. Phones never show these tabs: theirs are below.
(()=>{
  const bar=document.querySelector('.ov-tabs'),panels=document.querySelector('.overview-panels');
  if(!bar||!panels)return;
  const tabs=[...bar.querySelectorAll('[role="tab"]')],wide=matchMedia('(min-width: 701px)');
  // (the lists are tab panels on computers only)
  const roles=()=>tabs.forEach(tab=>{const panel=document.getElementById(tab.getAttribute('aria-controls'));if(!panel)return;if(wide.matches){panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',tab.id);}else{panel.removeAttribute('role');panel.removeAttribute('aria-labelledby');}});
  roles();wide.addEventListener('change',roles);
  const select=(tab,focus)=>{
    tabs.forEach(t=>{const active=t===tab;t.setAttribute('aria-selected',String(active));t.tabIndex=active?0:-1;});
    panels.dataset.show=tab.dataset.show;
    if(focus)tab.focus();
  };
  tabs.forEach((tab,i)=>{
    tab.addEventListener('click',()=>select(tab));
    tab.addEventListener('keydown',event=>{
      if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight')return;
      event.preventDefault();
      select(tabs[(i+(event.key==='ArrowRight'?1:tabs.length-1))%tabs.length],true);
    });
  });
})();

// Phones: a tab bar (Overview · Attendance · Events) shows one section at a time; desktop CSS ignores the selection
(()=>{
  const bar=document.querySelector('.admin-mobile-tabs');
  const root=document.getElementById('adminOverviewSection');
  if(!bar||!root)return;
  const tabs=[...bar.querySelectorAll('[role="tab"]')];
  const select=(tab,focus)=>{
    const from=tabs.findIndex(t=>t.getAttribute('aria-selected')==='true'),to=tabs.indexOf(tab);
    tabs.forEach(t=>{const active=t===tab;t.setAttribute('aria-selected',String(active));t.tabIndex=active?0:-1;});
    bar.style.setProperty('--tab-index',to);
    if(focus)tab.focus();
    if(from===to)return;
    if(tab.dataset.tab==='attendance'){const list=document.getElementById('overviewAttendance');if(list)delete list.dataset.still;}
    if(tab.dataset.tab==='overview'){const today=document.getElementById('overviewToday');if(today)delete today.dataset.still;}
    root.dataset.mobileTab=tab.dataset.tab;
    if(tab.dataset.tab==='overview')root.dispatchEvent(new Event('overview-tab-shown'));
    // Events: the month card and then each day rise in one after another, as the Attendance cards do (owner 2026-11-10: "add a
    // animation on the events just like on the attendance"); changing the month keeps its own slide (overview-calendar.js)
    if(tab.dataset.tab==='events'&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
      document.querySelectorAll('#overviewAnnouncements :is(.oc-a > .oc-a-card, .oc-a > .oc-a-count, .oc-a-list > .oc-a-row, .oc-a > .oc-a-empty)').forEach((part,i)=>{
        part.animate([{opacity:0,transform:'translateY(16px) scale(.97)'},{opacity:1,transform:'none'}],{duration:480,delay:60+Math.min(i,10)*45,easing:'cubic-bezier(.2, .8, .2, 1)',fill:'backwards'});
      });
    }
    // Replay the entrance on the newly shown section, sliding in from the side of the chosen tab
    root.dataset.tabDirection=to>from?'next':'prev';
    root.classList.remove('is-tab-switching');void root.offsetWidth;root.classList.add('is-tab-switching');
    window.scrollTo({top:0,behavior:'auto'});
  };
  root.addEventListener('animationend',event=>{if(event.target===root)root.classList.remove('is-tab-switching');});
  tabs.forEach((tab,i)=>{
    tab.addEventListener('click',()=>select(tab));
    tab.addEventListener('keydown',event=>{
      if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight')return;
      event.preventDefault();
      select(tabs[(i+(event.key==='ArrowRight'?1:tabs.length-1))%tabs.length],true);
    });
  });
})();
