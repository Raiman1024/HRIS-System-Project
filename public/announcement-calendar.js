(()=>{
const grid=document.getElementById('announcementCalendar'),input=document.getElementById('announcementDate');if(!grid)return;
const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Manila',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());let selected=today,view=new Date(today+'T00:00:00Z'),items=[];
const composer=document.querySelector('.announcement-composer');
const readOnly=grid.dataset.readonly==='true';
const dialog=document.createElement('dialog');dialog.className='leave-request-dialog announcement-compose-dialog';dialog.setAttribute('aria-labelledby','announcementComposeTitle');
let closeComposer=()=>{};
if(composer){
composer.querySelector('h3').id='announcementComposeTitle';
const close=document.createElement('button');close.type='button';close.className='leave-dialog-close';close.setAttribute('aria-label','Close announcement composer');close.textContent='×';composer.prepend(close);
dialog.append(composer);document.body.append(dialog);composer.hidden=false;
closeComposer=function(){if(dialog.classList.contains('payslip-closing'))return;const finish=()=>{dialog.close();dialog.classList.remove('payslip-closing');const day=[...grid.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')?.startsWith(selected));day?.focus();};if(matchMedia('(prefers-reduced-motion: reduce)').matches){finish();return;}dialog.classList.add('payslip-closing');setTimeout(finish,200);}
// Web: the × spins a quarter turn (topbar.css) and the window closes a beat later, like the other windows
close.onclick=()=>{if(!matchMedia('(min-width: 701px)').matches||matchMedia('(prefers-reduced-motion: reduce)').matches){closeComposer();return;}if(close.classList.contains('is-spinning'))return;close.classList.add('is-spinning');setTimeout(closeComposer,170);};
dialog.addEventListener('close',()=>close.classList.remove('is-spinning'));
dialog.addEventListener('cancel',e=>{e.preventDefault();closeComposer();});
// Phones: the date and audience as chips in the form's header (CSS hides the date field and audience card there)
const chips=document.createElement('div');chips.className='compose-chips';chips.innerHTML='<span class="compose-chip is-date"></span><span class="compose-chip is-audience">Everyone</span>';composer.querySelector('.announcement-composer-heading')?.append(chips);
// Phones: Publish first shows the preview to check it (Edit goes back to the form); Publish on the preview sends it
const form=document.getElementById('announcementForm'),publish=composer.querySelector('.announcement-publish-footer button[type="submit"]');
if(form&&publish){
 const heading=composer.querySelector('.announcement-composer-heading'),headingTitle=heading?.querySelector('h3'),headingText=heading?.querySelector('p');
 const texts=[headingTitle?.textContent,headingText?.textContent];
 const note=document.createElement('p');note.className='compose-review-note';note.textContent='This is how it will look. Tap Edit to change anything.';
 const edit=document.createElement('button');edit.type='button';edit.className='compose-edit';edit.textContent='Edit';publish.before(edit);
 const reviewing=()=>composer.classList.contains('is-reviewing');
 // Phones: the button reads Next on the form and Publish announcement on the preview (app.js shows Publishing… while sending)
 const publishText=publish.textContent;
 // (while app.js edits an announcement, its texts are on composer.dataset: Save changes, Edit announcement)
 const syncLabel=()=>{if(!publish.disabled)publish.textContent=matchMedia('(max-width:700px)').matches&&!reviewing()?'Next':(composer.dataset.publishText||publishText);};
 // The review's preview: the date joins the chips in its header, and the attachment link becomes a file bar
 // (name, type and size, then Open). app.js rebuilds the link when the file changes, so this runs on every review.
 const decoratePreview=()=>{
  const preview=composer.querySelector('.announcement-live-preview');if(!preview)return;
  const header=preview.querySelector('article header'),date=preview.querySelector('.live-preview-date');
  if(header&&date&&date.parentElement!==header)header.append(date);
  const file=document.getElementById('announcementAttachment')?.files[0],link=preview.querySelector('.live-preview-file a');
  if(!file||!link||link.dataset.decorated)return;
  link.dataset.decorated='true';link.classList.toggle('is-pdf',file.type==='application/pdf');
  const kb=file.size/1024,size=kb<1024?Math.max(1,Math.round(kb))+' KB':(kb/1024).toFixed(1)+' MB';
  const icon=document.createElement('span');icon.className='lpf-icon';icon.setAttribute('aria-hidden','true');
  const text=document.createElement('span');text.className='lpf-text';
  const name=document.createElement('strong');name.textContent=file.name;
  const meta=document.createElement('small');meta.textContent=(file.type==='application/pdf'?'PDF':'Image')+' · '+size;
  text.append(name,meta);
  const open=document.createElement('span');open.className='lpf-open';open.textContent='Open';open.setAttribute('aria-hidden','true');
  link.replaceChildren(icon,text,open);
 };
 // animate: Next and Edit move between the steps — the sheet eases to its new height, the new step slides in from
 // the side it comes from, the heading fades up and Edit slides in beside Publish
 const review=(on,animate)=>{
  const motion=animate&&dialog.open&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
  const from=motion?dialog.getBoundingClientRect().height:0;
  // app.js builds the preview after this script runs, so the note joins it on first use
  if(on&&!note.isConnected)composer.querySelector('.announcement-live-preview')?.prepend(note);
  if(on)decoratePreview();
  composer.classList.toggle('is-reviewing',on);
  if(headingTitle)headingTitle.textContent=on?'Review your update':(composer.dataset.headingTitle||texts[0]);
  if(headingText)headingText.textContent=on?'Check the details before it goes out.':(composer.dataset.headingText||texts[1]);
  composer.querySelector('.announcement-compose-layout')?.scrollTo({top:0});
  syncLabel();
  if(on)publish.focus({preventScroll:true});
  if(!motion)return;
  const to=dialog.getBoundingClientRect().height,ease='cubic-bezier(.2, .8, .2, 1)';
  if(Math.abs(to-from)>1)dialog.animate([{height:from+'px'},{height:to+'px'}],{duration:340,easing:ease});
  (on?composer.querySelector('.announcement-live-preview'):form)?.animate([{opacity:0,transform:'translateX('+(on?28:-28)+'px)'},{opacity:1,transform:'none'}],{duration:340,easing:ease});
  [headingTitle,headingText].forEach((el,i)=>el?.animate([{opacity:0,transform:'translateY(6px)'},{opacity:1,transform:'none'}],{duration:260,delay:i*50,easing:ease,fill:'backwards'}));
  if(on)edit.animate([{opacity:0,transform:'translateX(-14px) scale(.96)'},{opacity:1,transform:'none'}],{duration:280,delay:80,easing:ease,fill:'backwards'});
  publish.animate([{opacity:.6},{opacity:1}],{duration:260,easing:'ease-out'});
 };
 // Capture runs before app.js's submit handler (which publishes); the form has already passed validation here
 form.addEventListener('submit',e=>{if(!matchMedia('(max-width:700px)').matches||reviewing())return;e.preventDefault();e.stopImmediatePropagation();review(true,true);},true);
 edit.onclick=()=>review(false,true);
 dialog.addEventListener('close',()=>{if(reviewing())review(false);});
 // after app.js puts its label back (it restores it once this event has run)
 window.addEventListener('announcement-published',()=>setTimeout(()=>{if(reviewing())review(false);else syncLabel();}));
 new MutationObserver(()=>{if(dialog.open)syncLabel();}).observe(dialog,{attributes:true,attributeFilter:['open']});
 matchMedia('(max-width:700px)').addEventListener('change',syncLabel);
}
}
const legend=document.createElement('div');legend.className='announcement-calendar-legend';legend.innerHTML='<span class="is-post"><i aria-hidden="true"></i>Announcement</span><span class="is-event"><i aria-hidden="true"></i>Company event</span><span class="is-today"><i aria-hidden="true"></i>Today</span><span class="is-hint">Choose today or a later date to compose an update</span>';if(!readOnly)grid.after(legend);
const key=(y,m,d)=>new Date(Date.UTC(y,m,d)).toISOString().slice(0,10);
if(readOnly)legend.lastElementChild.textContent='Select an announcement to read the full message';
// Employees on the web: a short line under the title, a Today button beside the month, and a legend under the grid
// (announcement-calendar-web.css styles them; phones hide them and keep their agenda)
let todayButton=null;
if(readOnly){
 const head=grid.closest('.announcement-calendar')?.querySelector('.announcement-calendar-head');
 const titleBlock=head?.querySelector('h3')?.parentElement;
 if(titleBlock&&!titleBlock.querySelector('p')){const sub=document.createElement('p');sub.className='ac-subtitle';sub.textContent='Company news and events. Select one to read it.';titleBlock.append(sub);}
 const next=document.getElementById('announcementNext');
 if(next){todayButton=document.createElement('button');todayButton.type='button';todayButton.className='announcement-today-button';todayButton.textContent='Today';todayButton.setAttribute('aria-label','Go to this month');next.after(todayButton);}
 const key2=document.createElement('div');key2.className='ac-legend';key2.setAttribute('aria-hidden','true');
 key2.innerHTML='<span class="is-post"><i></i>Announcement</span><span class="is-event"><i></i>Company event</span><span class="is-holiday"><i></i>Holiday</span><span class="is-replied"><i></i>Acknowledged</span><span class="is-today"><i></i>Today</span>';
 grid.after(key2);
}
// A new announcement is dated today or later (owner, 2026-10-26: a post dated in the past could look like a notice
// someone ignored); editing opens the post's own date, even a past one (server.js refuses moving it to another past day)
const canCompose=date=>!readOnly&&date>=today;
function compose(date,editing){if(readOnly||(!editing&&date<today))return;selected=date;input.value=date;const chip=composer?.querySelector('.compose-chip.is-date');if(chip)chip.textContent=new Date(date+'T00:00:00Z').toLocaleDateString('en-US',{timeZone:'UTC',weekday:'short',month:'short',day:'numeric',year:'numeric'});draw();document.getElementById('announcementMessage').textContent='';dialog.showModal();document.getElementById('announcementTitle').focus({preventScroll:true});}
window.addEventListener('compose-calendar-date',e=>compose(e.detail.date,e.detail.editing));
function openPost(post,date){
 if(readOnly){window.dispatchEvent(new CustomEvent('open-employee-announcement',{detail:post}));return;}
 const button=document.createElement('button');
 const attrs={'data-id':post.id,'data-title':encodeURIComponent(post.title||''),'data-content':encodeURIComponent(post.content||''),'data-created':post.created_at||'','data-poll-a':encodeURIComponent(post.poll_option_a||''),'data-poll-b':encodeURIComponent(post.poll_option_b||''),'data-poll-options':encodeURIComponent(JSON.stringify(post.poll_options||[post.poll_option_a,post.poll_option_b].filter(Boolean)))};
 Object.entries(attrs).forEach(([key,value])=>button.setAttribute(key,value));
 window.dispatchEvent(new CustomEvent('open-calendar-announcement',{detail:{announcementButton:button,date}}));
}
const mobileAgenda=matchMedia('(max-width:700px)');
mobileAgenda.addEventListener('change',()=>draw());
// Phones: the calendar as an agenda like the Attendance calendar — every day of the month as a date tile + cards (the admin also gets buttons to add one on a day).
const agendaIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10v4a1 1 0 0 0 1 1h2l5 4V5L6 9H4a1 1 0 0 0-1 1z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/></svg>';
const eventIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4.5" width="18" height="16" rx="3"/><path d="M8 2.5v4M16 2.5v4M3 10h18"/><circle cx="12" cy="15" r="1.6"/></svg>';
const repliedIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="m8.5 12 2.3 2.3 4.7-4.6"/></svg>';
let replied=new Set(); // announcements this employee has acknowledged (the comments they replied with until 2026-10-21; the names stayed)
// Every holiday on its day (owner, 2026-10-30: "sync all holidays into announcements on calendar" - "avoid too many text
// just direct to the point"): read from the holiday list itself (/api/holidays - the built-in ones, the admin's added
// and moved ones), so the calendar follows every add, move and undo with nothing posted. A short tag: "HOLIDAY ·
// Bonifacio Day"; a moved one also tags its own date "MOVED · Bonifacio Day" and its new date "... (moved)". The rest
// (type, from / to) is only in the tag's tooltip.
let holidayTags={};
function readHolidays(list){
 const tags={},day=d=>new Date(d+'T00:00:00Z').toLocaleDateString('en-US',{timeZone:'UTC',month:'short',day:'numeric'}),add=(date,tag)=>(tags[date]=tags[date]||[]).push(tag);
 (Array.isArray(list)?list:[]).forEach(h=>{
  const kind=(h.type==='regular'?'Regular':'Special non-working')+' holiday';
  add(h.date,{text:'HOLIDAY · '+h.name+(h.moved_from?' (moved)':''),lead:'HOLIDAY · ',label:h.name+(h.moved_from?' (moved)':''),tip:h.name+' · '+kind+(h.moved_from?' · moved from '+day(h.moved_from):'')+(h.added?' · added by the admin':''),name:h.name+(h.moved_from?' (moved)':''),sub:kind+(h.moved_from?' · moved from '+day(h.moved_from):'')});
  if(h.moved_from)add(h.moved_from,{text:'MOVED · '+h.name,lead:'MOVED · ',label:h.name,moved:true,tip:h.name+' · moved to '+day(h.date),name:h.name,sub:'Moved to '+day(h.date)});
 });
 holidayTags=tags;
}
const htIcon={flag:"url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 21V4'/%3E%3Cpath d='M5 4h12l-2.5 4.5L17 13H5'/%3E%3C/svg%3E\")",arrow:"url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 12h14'/%3E%3Cpath d='m13 6 6 6-6 6'/%3E%3C/svg%3E\")"};
function holidayTagEls(date,cls){
 if(!document.getElementById('acHolidayTagStyle')){const style=document.createElement('style');style.id='acHolidayTagStyle';
  style.textContent='.ac-holiday-tag{display:block;flex:none;margin:2px 0;padding:3px 8px;border-radius:7px;font-size:12.5px;font-weight:800;letter-spacing:.02em;line-height:1.35;color:#b42318;background:#fde8e7;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow-wrap:anywhere;cursor:default}'
   +'.ac-holiday-tag.is-moved{color:#8a5a00;background:#fdf2d6}.aa-events .ac-holiday-tag{margin:0 0 6px;padding:6px 10px;font-size:13px;-webkit-line-clamp:3}'
   +'html[data-theme=dark] .ac-holiday-tag{color:#ffb4ab;background:rgba(240,82,82,.16)}html[data-theme=dark] .ac-holiday-tag.is-moved{color:#f5c56b;background:rgba(245,166,35,.15)}'
   // Computers, in a day of the month (owner, 2026-12-07, a picture of the tag: "can you redesign this on the announcements"; chose
   // "Red pill with a flag", admin and employee): a red pill like the posts' teal and blue ones - a white flag and the
   // holiday's name ("HOLIDAY ·" kept for screen readers only); a moved holiday's old date an amber pill with an arrow.
   +'@media (min-width:701px){.announcement-day-cell .ac-holiday-tag{position:relative;display:flex;align-items:center;gap:5px;width:100%;box-sizing:border-box;margin:0;padding:4px 10px 4px 8px;border-radius:999px;background:linear-gradient(120deg,#be123c,#e11d48);color:#fff;box-shadow:0 4px 10px -6px #e11d48;font-size:12px;font-weight:650;letter-spacing:.01em;line-height:1.35;white-space:nowrap;-webkit-line-clamp:unset}'
   +'.announcement-day-cell .ac-holiday-tag::before{content:"";flex:none;width:12px;height:12px;background:currentColor;-webkit-mask:'+htIcon.flag+' center/contain no-repeat;mask:'+htIcon.flag+' center/contain no-repeat}'
   +'.announcement-day-cell .ac-holiday-tag.is-moved{background:linear-gradient(120deg,#b45309,#d97706);color:#fff;box-shadow:0 4px 10px -6px #d97706}.announcement-day-cell .ac-holiday-tag.is-moved::before{-webkit-mask-image:'+htIcon.arrow+';mask-image:'+htIcon.arrow+'}'
   +'.announcement-day-cell .ac-ht-lead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}.announcement-day-cell .ac-ht-name{min-width:0;overflow:hidden;text-overflow:ellipsis}'
   +'html[data-theme=dark] .announcement-day-cell .ac-holiday-tag{background:linear-gradient(120deg,#9f1239,#be123c);color:#fff;box-shadow:none}html[data-theme=dark] .announcement-day-cell .ac-holiday-tag.is-moved{background:linear-gradient(120deg,#92400e,#b45309);color:#fff}}';
  document.head.append(style);}
 return (holidayTags[date]||[]).map(tag=>{const el=document.createElement('span');el.className='ac-holiday-tag'+(tag.moved?' is-moved':'')+(cls?' '+cls:'');if(tag.lead){const lead=document.createElement('span'),name=document.createElement('span');lead.className='ac-ht-lead';lead.textContent=tag.lead;name.className='ac-ht-name';name.textContent=tag.label;el.append(lead,name);}else el.textContent=tag.text;el.title=tag.tip;return el;});
}
// Admin phones (2026-12-03, the month list redesigned): each holiday as a card - a flag, its name and its kind (regular or
// special non-working), or for a moved one where it went; the employees keep the short tag above
const flagIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 21V4"/><path d="M5 4h12l-2.5 4.5L17 13H5"/></svg>';
function holidayCards(date){
 return (holidayTags[date]||[]).map(tag=>{const card=document.createElement('div');card.className='aa-holiday'+(tag.moved?' is-moved':'');card.title=tag.tip;
  card.innerHTML='<span class="aa-icon" aria-hidden="true">'+flagIcon+'</span><span class="aa-text"><strong></strong><span class="aa-sub"></span></span>';
  card.querySelector('strong').textContent=tag.name||tag.text;card.querySelector('.aa-sub').textContent=tag.sub||'';return card;});
}
// an announcement over several days (event_end_date, 2026-11-12) is on each of its days
function coversDay(post,date){const first=String(post.event_date||post.created_at||'').slice(0,10),last=post.event_end_date?String(post.event_end_date).slice(0,10):first;return first<=date&&date<=last;}
function postsOn(date){return items.filter(post=>coversDay(post,date));}
// Admin phones: the month's announcements, company events and holidays counted on the month card (a post over several
// days counts once; a moved holiday's old date does not count). Only on phones: on computers the card keeps its two parts.
// (a <p>, so the month box stays the card's last div for the rules that style it as div:last-child)
let summary=null;
function drawSummary(y,m){
 if(readOnly)return;
 const head=grid.closest('.announcement-calendar')?.querySelector('.announcement-calendar-head');if(!head)return;
 if(!summary){summary=document.createElement('p');summary.className='aa-month-summary';summary.setAttribute('aria-live','polite');}
 if(!summary.isConnected)head.append(summary);
 const first=key(y,m,1),last=key(y,m,new Date(Date.UTC(y,m+1,0)).getUTCDate());
 const inMonth=items.filter(post=>{const a=String(post.event_date||post.created_at||'').slice(0,10),b=post.event_end_date?String(post.event_end_date).slice(0,10):a;return a<=last&&b>=first;});
 const events=inMonth.filter(post=>post.event_date).length,posts=inMonth.length-events;
 const holidays=Object.entries(holidayTags).filter(([date])=>date>=first&&date<=last).reduce((n,[,tags])=>n+tags.filter(tag=>!tag.moved).length,0);
 const chip=(n,one,cls)=>n?'<span class="'+cls+'">'+n+' '+one+(n>1?'s':'')+'</span>':'';
 summary.innerHTML=chip(posts,'announcement','is-post')+chip(events,'event','is-event')+chip(holidays,'holiday','is-holiday')||'<span>Nothing posted this month</span>';
}
function drawAgenda(y,m){
 grid.classList.add('announcement-mobile-agenda');
 drawSummary(y,m);
 const days=new Date(Date.UTC(y,m+1,0)).getUTCDate();
 // Every day of the month
 const list=document.createElement('ol');list.className='aa-list';
 let week=0;
 for(let d=1;d<=days;d++){
  const date=key(y,m,d),posts=postsOn(date),when=new Date(date+'T00:00:00Z');
  // (employees: only the days with an announcement - owner 2026-10-28: "it will show only the posted announcement"; the admin keeps every day to add one on it)
  const tags=holidayCards(date); // (a holiday shows for employees too, posts or not; as a card for both since 2026-12-21)
  if(readOnly&&!posts.length&&!tags.length&&date!==today)continue; // (today is always listed - owner, 2026-12-21)
  // (the admin: a label over each week, Monday to Sunday - "Week 2 · Dec 7–13" (owner, 2026-12-03: "start the week on monday";
  // the month grid on computers keeps Sunday first))
  if(!readOnly&&(d===1||when.getUTCDay()===1)){week++;const end=Math.min(days,d+(7-when.getUTCDay())%7),label=document.createElement('li');label.className='aa-week';label.innerHTML='<strong>Week '+week+'</strong><span></span>';label.lastChild.textContent='· '+when.toLocaleDateString('en-US',{timeZone:'UTC',month:'short'})+' '+d+(end>d?'–'+end:'');list.append(label);}
  const row=document.createElement('li');row.className='aa-row'+(posts.length?' has-posts':' is-empty')+(posts.length>1?' has-many':'')+(tags.length?' has-holiday':'')+(date===today?' is-today':'')+(date<today?' is-past':'')+([0,6].includes(when.getUTCDay())?' is-weekend':'');row.dataset.date=date;
  row.innerHTML='<div class="aa-when" title="'+when.toLocaleDateString('en-US',{timeZone:'UTC',weekday:'long',month:'long',day:'numeric'})+'"><span>'+(date===today?'Today':when.toLocaleDateString('en-US',{timeZone:'UTC',weekday:'short'}))+'</span><strong>'+d+'</strong>'+(posts.length>1?'<em>'+posts.length+' posts</em>':'')+'</div>';
  const cards=document.createElement('div');cards.className='aa-events';
  cards.append(...tags);
  if(!posts.length&&!(readOnly&&tags.length)){const note=document.createElement(canCompose(date)?'button':'p');note.className='aa-note'+(canCompose(date)?' aa-add':'');note.textContent=date===today?'Nothing posted today':'Nothing posted';if(canCompose(date)){note.type='button';note.setAttribute('aria-label','Create an announcement on '+when.toLocaleDateString('en-US',{timeZone:'UTC',weekday:'long',month:'long',day:'numeric'}));note.onclick=()=>compose(date);}cards.append(note);}
  posts.forEach(post=>{
   const isReplied=replied.has(Number(post.id));
   const card=document.createElement('button');card.type='button';card.className='aa-event'+(post.event_date?' is-event':'')+(isReplied?' is-replied':'');
   const icon=document.createElement('span');icon.className='aa-icon';icon.setAttribute('aria-hidden','true');icon.innerHTML=isReplied?repliedIcon:(post.event_date?eventIcon:agendaIcon);
   const text=document.createElement('span');text.className='aa-text';
   const title=document.createElement('strong');title.textContent=post.title||'Untitled announcement';
   const sub=document.createElement('span');sub.className='aa-sub';
   const content=String(post.content||'').trim();
   sub.textContent=content&&content.toLowerCase()!==String(post.title||'').trim().toLowerCase()?content:(post.event_date?'Company event':'Announcement');
   text.append(title,sub);
   const chevron=document.createElement('span');chevron.className='aa-chevron';chevron.setAttribute('aria-hidden','true');chevron.textContent='›';
   // Acknowledged: a tag at the start of the second line (keeps the title's full width)
   if(isReplied){const tag=document.createElement('span');tag.className='aa-replied';tag.textContent='Acknowledged';sub.prepend(tag);card.setAttribute('aria-label',(post.title||'Announcement')+', acknowledged');}
   card.append(icon,text,chevron);card.onclick=()=>openPost(post,date);cards.append(card);
  });
  if(posts.length&&canCompose(date)){const add=document.createElement('button');add.type='button';add.className='aa-add-more';add.textContent='Add another';add.setAttribute('aria-label','Create another announcement on '+when.toLocaleDateString('en-US',{timeZone:'UTC',weekday:'long',month:'long',day:'numeric'}));add.onclick=()=>compose(date);cards.append(add);}
  row.append(cards);list.append(row);
 }
 // (employees: a month with none says so in one line)
 if(!list.children.length){const none=document.createElement('p');none.className='aa-month-empty';none.innerHTML='<span aria-hidden="true">'+agendaIcon+'</span><strong></strong><small>New announcements from the admin will show here.</small>';none.querySelector('strong').textContent='No announcements in '+new Date(Date.UTC(y,m,1)).toLocaleDateString('en-US',{timeZone:'UTC',month:'long',year:'numeric'});grid.append(none);return;}
 grid.append(list);
}
// Mobile agenda: slide the month label and the day groups in from the direction of travel.
function animateAgenda(direction){
 if(!direction||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 const shift=direction*28;
 const label=document.getElementById('announcementMonth');
 label.getAnimations().forEach(a=>a.cancel());
 label.animate([{opacity:0,transform:`translateX(${direction*14}px)`},{opacity:1,transform:'none'}],{duration:260,easing:'cubic-bezier(.2,.8,.2,1)'});
 // (the admin: the first days one after another, and the month's counts fade in; employees too since 2026-12-21, or the line
 // that says a month has none)
 const days=[...grid.querySelectorAll('.aa-list > li')].slice(0,12);
 (days.length?days:[...grid.children]).forEach((child,i)=>child.animate([{opacity:0,transform:`translateX(${shift}px)`},{opacity:1,transform:'none'}],{duration:320,delay:Math.min(i*30,275),easing:'cubic-bezier(.2,.8,.2,1)',fill:'backwards'}));
 if(!readOnly)summary?.animate([{opacity:0},{opacity:1}],{duration:300,easing:'ease-out'});
 const button=document.getElementById(direction<0?'announcementPrev':'announcementNext');
 button.animate([{transform:'scale(1)'},{transform:`scale(.9) translateX(${direction*3}px)`},{transform:'scale(1)'}],{duration:240,easing:'ease-out'});
}
// Admin phones, when the page opens: the month card rises in, then its counts and the first days one after another, once
// (afterwards a month change slides them in from the side: animateAgenda; nothing moves with "reduce motion")
let drawn=false;
function openAgenda(){
 if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 const ease='cubic-bezier(.2,.8,.2,1)';
 grid.closest('.announcement-calendar')?.querySelector('.announcement-calendar-head')?.animate([{opacity:0,transform:'translateY(14px) scale(.98)'},{opacity:1,transform:'none'}],{duration:420,easing:ease});
 summary?.querySelectorAll('span').forEach((chip,i)=>chip.animate([{opacity:0,transform:'translateY(6px) scale(.9)'},{opacity:1,transform:'none'}],{duration:320,delay:220+i*70,easing:ease,fill:'backwards'}));
 [...grid.querySelectorAll('.aa-list > li')].slice(0,12).forEach((li,i)=>li.animate([{opacity:0,transform:'translateY(16px)'},{opacity:1,transform:'none'}],{duration:380,delay:120+i*45,easing:ease,fill:'backwards'}));
}
function draw(direction){
 const y=view.getUTCFullYear(),m=view.getUTCMonth(),first=!drawn;drawn=true;
 document.getElementById('announcementMonth').innerHTML='<span class="aa-month-name">'+view.toLocaleDateString('en-US',{timeZone:'UTC',month:'long'})+'</span> <span class="aa-year">'+y+'</span>';
 if(todayButton){const t=new Date(today+'T00:00:00Z');todayButton.disabled=t.getUTCFullYear()===y&&t.getUTCMonth()===m;}
 grid.replaceChildren();
 grid.classList.remove('announcement-mobile-agenda');
 if(mobileAgenda.matches){drawAgenda(y,m);if(first&&!readOnly)openAgenda();else animateAgenda(direction);if(readOnly)window.dispatchEvent(new CustomEvent('announcement-calendar-drawn'));return;}
 summary?.remove(); // (computers: the month card as it was)
 ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].forEach(day=>{const el=document.createElement('span');el.textContent=day;grid.append(el);});
 for(let i=0;i<new Date(Date.UTC(y,m,1)).getUTCDay();i++)grid.append(document.createElement('span'));
 for(let d=1;d<=new Date(Date.UTC(y,m+1,0)).getUTCDate();d++){
  const date=key(y,m,d),posts=items.filter(a=>coversDay(a,date));
  const cell=document.createElement('div');cell.className='announcement-day-cell'+(posts.length?' has-announcements':'')+(date===today?' calendar-today':'')+(date<today?' is-past':'')+(!readOnly&&date<today?' is-closed':'')+(new Date(date+'T00:00:00Z').getUTCDay()===0?' is-sunday':'');
  const day=document.createElement(canCompose(date)?'button':'span');if(canCompose(date))day.type='button';day.className='calendar-date-action';day.textContent=d;day.setAttribute('aria-label',date+(canCompose(date)?' · Create announcement':''));if(canCompose(date))day.onclick=()=>compose(date);cell.append(day);
  const tags=holidayTagEls(date);if(tags.length){cell.classList.add('has-holiday');cell.append(...tags);}
  posts.forEach((post,index)=>{
   const title=document.createElement('button');title.type='button';title.className='calendar-post-action';title.textContent=post.title||'Untitled announcement';
   // Employees: company events and ones they've acknowledged are marked, and each post carries a short line of its message
   // (shown when the day has room — fitCell decides how many posts and how much detail fit)
   if(post.event_date)title.classList.add('is-event'); // company events get their own colour (employees and admins)
   if(readOnly){
    if(replied.has(Number(post.id))){title.classList.add('is-replied');title.setAttribute('aria-label',(post.title||'Announcement')+', acknowledged');}
    const name=document.createElement('span');name.className='cp-title';name.textContent=post.title||'Untitled announcement';
    title.replaceChildren(name);
    const body=String(post.content||'').trim();
    if(body&&body.toLowerCase()!==String(post.title||'').trim().toLowerCase()){const sub=document.createElement('span');sub.className='cp-sub';sub.textContent=body;title.append(sub);}
   }
   title.onclick=()=>openPost(post,date);
   if(window.attachAnnouncementPreview)window.attachAnnouncementPreview(title,()=>({
     title:post.title||'Untitled announcement',
     // (an event also says when it was posted: app.js announcementWhen)
     date:post.event_date&&window.announcementWhen?window.announcementWhen(String(post.event_date).slice(0,10),post.created_at,post.event_end_date):new Date(String(post.event_date||post.created_at||date).slice(0,10)+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}),
     message:post.content||''
   }));
   cell.append(title);
  });
  if(readOnly&&posts.length>1){
   // "+N more" when not every post fits; it opens the day as a floating card with all of them
   const more=document.createElement('button');more.type='button';more.className='calendar-more';more.hidden=true;
   more.onclick=()=>{if(cell.classList.contains('is-expanded')){collapseCell(cell);return;}grid.querySelectorAll('.announcement-day-cell.is-expanded').forEach(c=>{if(c!==cell)collapseCell(c);});expandCell(cell);};
   cell.append(more);
  }
  if(posts.length&&canCompose(date)){const add=document.createElement('button');add.type='button';add.className='calendar-add-action';add.textContent='+ Create another';add.setAttribute('aria-label','Create another announcement on '+date);add.onclick=()=>compose(date);cell.append(add);}
  // Employees: the day's contents sit in a layer over the cell, so the calendar sizes days from the window (not from
  // how many posts they hold) and fitCell can fit them; the same layer floats open for "+N more"
  if(readOnly){const inner=document.createElement('div');inner.className='ac-day-inner';inner.append(...cell.childNodes);cell.append(inner);}
  if(canCompose(date))cell.onclick=e=>{if(e.target===cell)compose(date);};grid.append(cell);
 }
 if(direction&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
  grid.classList.remove('calendar-slide-left','calendar-slide-right');
  void grid.offsetWidth;
  grid.classList.add(direction<0?'calendar-slide-left':'calendar-slide-right');
  grid.addEventListener('animationend',()=>grid.classList.remove('calendar-slide-left','calendar-slide-right'),{once:true});
 }
 if(readOnly){requestAnimationFrame(fitAll);window.dispatchEvent(new CustomEvent('announcement-calendar-drawn'));}
}
// Employees: what the navy header (announcement-calendar-clean-web.js) shows - read from here, so it asks
// the server for nothing itself. loaded: the first read has finished.
let loaded=false;
if(readOnly)window.announcementCalendarView={
 state:()=>({today,loaded,year:view.getUTCFullYear(),month:view.getUTCMonth(),items,replied,holidayTags}),
 open:post=>openPost(post,String(post.event_date||post.created_at||'').slice(0,10))
};
// Employees on the web: each day shows as many posts as its space allows — first with a line of each message, then
// titles only, then as many titles as fit plus "+N more". Day cells grow with the screen (the calendar fills the window),
// so a big or 4K screen shows more, and in more detail. Re-run on resize.
function fitCell(cell){
 const posts=[...cell.querySelectorAll('.calendar-post-action')],more=cell.querySelector('.calendar-more');
 if(!posts.length)return;
 const expanded=cell.classList.contains('is-expanded');
 const box=cell.querySelector('.ac-day-inner')||cell;
 const fits=()=>box.scrollHeight<=box.clientHeight+1;
 posts.forEach(p=>p.classList.remove('is-extra'));
 if(more)more.hidden=true;
 cell.classList.add('is-rich');
 if(expanded){if(more){more.hidden=false;more.textContent='Show less';more.setAttribute('aria-expanded','true');}return;}
 if(!fits()){
  cell.classList.remove('is-rich');
  if(!fits()&&more){
   more.hidden=false;
   for(let i=posts.length-1;i>0&&!fits();i--){posts[i].classList.add('is-extra');more.textContent='+'+(posts.length-i)+' more';}
  }
 }
 if(more){more.setAttribute('aria-expanded','false');if(!more.hidden)more.textContent='+'+posts.filter(p=>p.classList.contains('is-extra')).length+' more';}
}
function fitAll(){if(!readOnly||mobileAgenda.matches)return;grid.querySelectorAll('.announcement-day-cell.has-announcements').forEach(fitCell);}
// The floating day grows open from the day's own size, and "Show less" (or a click elsewhere / Esc) shrinks it back the
// same way while its card fades into the day underneath
const dayEase='cubic-bezier(.2, .8, .2, 1)';
function expandCell(cell){
 const inner=cell.querySelector('.ac-day-inner'),from=cell.getBoundingClientRect().height;
 cell.querySelector('.ac-day-inner')?.getAnimations().forEach(a=>a.cancel());
 cell.classList.remove('is-collapsing');cell.classList.add('is-expanded');fitCell(cell);
 if(!inner||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 const to=inner.getBoundingClientRect().height;
 if(to>from+1)inner.animate([{height:from+'px'},{height:to+'px'}],{duration:260,easing:dayEase});
}
function collapseCell(cell){
 if(!cell.classList.contains('is-expanded')||cell.classList.contains('is-collapsing'))return;
 const inner=cell.querySelector('.ac-day-inner');
 const finish=()=>{cell.classList.remove('is-expanded','is-collapsing');fitCell(cell);};
 if(!inner||matchMedia('(prefers-reduced-motion: reduce)').matches){finish();return;}
 const from=inner.getBoundingClientRect().height,to=cell.getBoundingClientRect().height,look=getComputedStyle(inner);
 cell.classList.add('is-collapsing');
 const faded=look.boxShadow.replace(/rgba?\([^)]*\)|#[0-9a-f]{3,8}/gi,'transparent');
 inner.getAnimations().forEach(a=>a.cancel());
 inner.animate([{height:from+'px',backgroundColor:look.backgroundColor,boxShadow:look.boxShadow},{height:to+'px',backgroundColor:'transparent',boxShadow:faded}],{duration:240,easing:dayEase}).onfinish=finish;
}
if(readOnly){
 let fitTimer=0;window.addEventListener('resize',()=>{clearTimeout(fitTimer);fitTimer=setTimeout(fitAll,120);});
 document.fonts?.ready?.then(fitAll);
 // a floating day closes on a click elsewhere or Esc
 const collapse=()=>grid.querySelectorAll('.announcement-day-cell.is-expanded').forEach(collapseCell);
 document.addEventListener('click',e=>{const open=grid.querySelector('.announcement-day-cell.is-expanded');if(open&&!open.contains(e.target))collapse();});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&grid.querySelector('.announcement-day-cell.is-expanded')&&!document.querySelector('#announcementDetail:not([hidden])'))collapse();});
}
async function loadReplied(){if(!readOnly)return;try{const response=await fetch('/api/my-acknowledgements');if(response.ok){const ids=await response.json();if(Array.isArray(ids))replied=new Set(ids.map(Number));}}catch{}}
async function fetchAll(){await Promise.all([(async()=>{try{const response=await fetch('/api/announcements');if(response.ok){const data=await response.json();if(Array.isArray(data))items=data;}}catch{}})(),loadReplied(),
 (async()=>{try{const response=await fetch('/api/holidays');if(response.ok){const data=await response.json();readHolidays(data&&data.holidays);}}catch{}})()]);} // (the holidays: holidayTags above)
async function load(){await fetchAll();loaded=true;draw();openAsked();}
// The list follows changes (owner, 2026-10-20: two new announcements showed only after a refresh): read again when the
// server signals a change (hr-data-changed: grouped by app.js, never in a hidden tab) and when the page is looked at
// again; redrawn only when something differs, so the month shown and what is open stay as they are.
let refreshing=false,refreshAgain=false;
async function refresh(){if(refreshing){refreshAgain=true;return;}refreshing=true;try{const before=JSON.stringify([items,[...replied],holidayTags]);await fetchAll();if(JSON.stringify([items,[...replied],holidayTags])!==before)draw();}finally{refreshing=false;if(refreshAgain){refreshAgain=false;refresh();}}}
window.addEventListener('hr-data-changed',refresh);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
// Admins: ?announcement=<id> (the bell's "New comment", 2026-10-19) opens that announcement, once
function openAsked(){if(readOnly)return;const params=new URLSearchParams(location.search),asked=params.get('announcement'),post=asked&&items.find(a=>String(a.id)===asked);if(!asked)return;params.delete('announcement');history.replaceState(null,'',location.pathname+(params.toString()?'?'+params:''));if(post)openPost(post,String(post.event_date||post.created_at||'').slice(0,10));}
// (acknowledged or taken back with Undo in the announcement window: the mark follows at once)
window.addEventListener('announcement-acknowledged',e=>{const id=Number(e.detail?.id);if(!id||replied.has(id)===!!e.detail.acknowledged)return;if(e.detail.acknowledged)replied.add(id);else replied.delete(id);if(readOnly)draw();});
// Today: back to this month, sliding in from the side it's on
if(todayButton)todayButton.onclick=()=>{const t=new Date(today+'T00:00:00Z');const dir=Math.sign((t.getUTCFullYear()-view.getUTCFullYear())*12+t.getUTCMonth()-view.getUTCMonth());view=new Date(Date.UTC(t.getUTCFullYear(),t.getUTCMonth(),1));draw(dir||undefined);};
document.getElementById('announcementPrev').onclick=()=>{view=new Date(Date.UTC(view.getUTCFullYear(),view.getUTCMonth()-1,1));draw(-1);};document.getElementById('announcementNext').onclick=()=>{view=new Date(Date.UTC(view.getUTCFullYear(),view.getUTCMonth()+1,1));draw(1);};if(input)input.onchange=()=>{if(input.value){selected=input.value;view=new Date(selected+'T00:00:00Z');draw();}};window.addEventListener('announcement-published',()=>{if(input)input.value=selected;load();if(dialog.open)setTimeout(closeComposer,1200);});if(input)input.value=selected;load();
})();
