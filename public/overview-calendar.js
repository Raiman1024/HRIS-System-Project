// The day (yyyy-mm-dd) of a date or time, in Manila
function overviewDayKey(value){
  if(!value)return '';
  if(/^\d{4}-\d{2}-\d{2}$/.test(String(value)))return value;
  const date=new Date(value);
  if(!Number.isFinite(date.getTime()))return '';
  const parts=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Manila',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
  return ['year','month','day'].map(type=>parts.find(p=>p.type===type).value).join('-');
}
// The posts that are current (owner 2026-12-04, "Not over + last 30 days"): events from today on - one over several days
// until its last day - soonest first, then announcements posted in the last 30 days, newest first. Each with its first
// and last day: an event's dates, or the day an announcement was posted.
function overviewCurrentPosts(items,now=new Date()){
  const today=overviewDayKey(now),since=overviewDayKey(new Date(now.getTime()-30*86400000));
  const events=[],notes=[];
  (items||[]).forEach(item=>{
    if(item.event_date){
      const start=String(item.event_date).slice(0,10),last=item.event_end_date?String(item.event_end_date).slice(0,10):'',end=last>start?last:start;
      if(end>=today)events.push({item,start,end,event:true});
    }else{
      const posted=overviewDayKey(item.created_at);
      if(posted&&posted>=since&&posted<=today)notes.push({item,start:posted,end:posted,event:false});
    }
  });
  events.sort((a,b)=>a.start.localeCompare(b.start)||a.end.localeCompare(b.end));
  notes.sort((a,b)=>(Date.parse(b.item.created_at)||0)-(Date.parse(a.item.created_at)||0));
  return events.concat(notes);
}
function renderOverviewCalendar(host,items,options={}) {
  const dateKey=overviewDayKey;
  const today=dateKey(new Date());
  let selected=today, month=new Date(today+'T12:00:00');
  const entries=new Map();
  // (an announcement over several days - event_end_date, 2026-11-12 - on each of its days)
  items.forEach(item=>{const key=dateKey(item.event_date||item.created_at);if(!key)return;const last=item.event_end_date&&String(item.event_end_date).slice(0,10)>key?String(item.event_end_date).slice(0,10):key;for(let day=key;day<=last;day=new Date(Date.parse(day+'T00:00:00Z')+86400000).toISOString().slice(0,10)){if(!entries.has(day))entries.set(day,[]);entries.get(day).push(item);}});
  const make=(tag,className,text)=>{const el=document.createElement(tag);el.className=className;if(text!==undefined)el.textContent=text;return el;};
  const toPreviewData=item=>({
    title:item.title||'Untitled announcement',
    date:(item.event_date?'Event · ':'Published · ')+(item.event_date&&item.event_end_date&&String(item.event_end_date).slice(0,10)>String(item.event_date).slice(0,10)&&window.announcementRange?window.announcementRange(String(item.event_date).slice(0,10),item.event_end_date):new Date((item.event_date||item.created_at||'')+(item.event_date?'T12:00:00':'')).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})),
    message:item.content||''
  });
  function openAnnouncement(item,trigger){
    if(options.openItem){options.openItem(item,trigger);return;}
    const button=document.createElement('button');
    const attrs={'data-id':item.id,'data-title':encodeURIComponent(item.title||''),'data-content':encodeURIComponent(item.content||''),'data-created':item.created_at||'','data-poll-a':encodeURIComponent(item.poll_option_a||''),'data-poll-b':encodeURIComponent(item.poll_option_b||''),'data-poll-options':encodeURIComponent(JSON.stringify(item.poll_options||[item.poll_option_a,item.poll_option_b].filter(Boolean)))};
    Object.entries(attrs).forEach(([name,value])=>button.setAttribute(name,value));
    window.dispatchEvent(new CustomEvent('open-calendar-announcement',{detail:{announcementButton:button}}));
    document.querySelector('.admin-announcement-dialog')?.addEventListener('close',()=>{if(trigger.isConnected)trigger.focus();},{once:true});
  }
  function openDayAnnouncements(key, events, trigger){
    const dialog=make('dialog','leave-request-dialog overview-day-dialog');
    dialog.setAttribute('aria-labelledby','overviewDayTitle');
    const header=make('div','leave-dialog-head');
    const day=new Date(key+'T12:00:00');
    const title=make('h3','',day.toLocaleDateString('en-US',{weekday:'long',month:'short',day:'numeric'}));
    title.id='overviewDayTitle';
    // Date tile + a short count of what's on this day
    const tile=make('span','overview-day-tile');tile.setAttribute('aria-hidden','true');
    tile.append(make('small','',day.toLocaleDateString('en-US',{weekday:'short'})),make('strong','',String(day.getDate())));
    const eventCount=events.filter(item=>item.event_date).length,postCount=events.length-eventCount;
    const summary=make('div','overview-day-summary');
    if(eventCount)summary.append(make('span','is-event',eventCount+(eventCount===1?' event':' events')));
    if(postCount)summary.append(make('span','is-announcement',postCount+(postCount===1?' announcement':' announcements')));
    const heading=make('div','overview-day-heading');heading.append(title,summary);
    const close=make('button','leave-dialog-close','×');close.type='button';close.setAttribute('aria-label','Close announcements');const closeWithAnimation=options=>{
      if(!dialog.open||dialog.dataset.closing)return;
      if(options?.swiped){dialog.close();return;} // (it already slid off the screen)
      if(window.matchMedia('(prefers-reduced-motion: reduce)').matches){dialog.close();return;}
      dialog.dataset.closing='true';
      const animation=dialog.animate([{opacity:1,transform:'translateY(0) scale(1)'},{opacity:0,transform:'translateY(10px) scale(.97)'}],{duration:180,easing:'ease-in',fill:'forwards'});
      animation.finished.catch(()=>{}).then(()=>{if(dialog.open)dialog.close();});
    };
    close.onclick=closeWithAnimation;
    dialog.addEventListener('cancel',event=>{event.preventDefault();closeWithAnimation();});
    header.append(tile,heading,close);
    const body=make('div','overview-day-list');
    body.append(make('p','',events.length+' announcements · Select an update to read its message.'));
    events.forEach(item=>{
      const entry=make('button','overview-day-entry');entry.type='button';entry.dataset.kind=item.event_date?'event':'announcement';
      const icon=make('span','overview-day-icon');icon.setAttribute('aria-hidden','true');
      icon.innerHTML=item.event_date
        ?'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4.5" width="18" height="16" rx="3"/><path d="M8 2.5v4M16 2.5v4M3 10h18"/><circle cx="12" cy="15" r="1.6"/></svg>'
        :'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10v4a1 1 0 0 0 1 1h2l5 4V5L6 9H4a1 1 0 0 0-1 1z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/></svg>';
      const text=make('span','overview-day-text');
      const preview=String(item.content||'').trim();
      text.append(make('small','',item.event_date?'Scheduled event':'Announcement'),make('strong','',item.title||'Untitled announcement'));
      if(preview&&preview.toLowerCase()!==String(item.title||'').trim().toLowerCase())text.append(make('em','',preview));
      entry.append(icon,text,make('span','overview-day-read','Read announcement →'));
      entry.onclick=()=>openAnnouncement(item,entry);
      body.append(entry);
    });
    dialog.append(header,body);
    dialog.addEventListener('close',()=>{dialog.remove();if(trigger.isConnected)trigger.focus();});
    // (phones: a sheet from the bottom, slid down to close, no x - owner, 2026-12-21; app.js)
    window.attachSheetSwipe?.(dialog,closeWithAnimation);
    document.body.append(dialog);dialog.showModal();
  }
  function render(){
    host.replaceChildren();
    const toolbar=make('div','oc-toolbar');
    const heading=make('strong','',month.toLocaleDateString('en-US',{month:'long',year:'numeric'}));
    toolbar.append(heading);
    // options.monthNav (web): ‹ Today › to move the month grid (phones use their own month card)
    if(options.monthNav){
      const nav=make('div','oc-web-nav');
      const step=(glyph,label,delta)=>{const b=make('button','oc-web-step',glyph);b.type='button';b.setAttribute('aria-label',label);b.onclick=()=>{month=new Date(month.getFullYear(),month.getMonth()+delta,1,12);selected=today.startsWith(monthPrefix())?today:(monthKeysWithEvents()[0]||firstOfMonth());render();host.querySelector('.oc-web-step[aria-label="'+label+'"]')?.focus();if(!matchMedia('(prefers-reduced-motion: reduce)').matches)host.querySelector('.oc-grid')?.animate([{opacity:0,transform:'translateX('+(delta*24)+'px)'},{opacity:1,transform:'none'}],{duration:300,easing:'cubic-bezier(.2,.8,.2,1)'});};return b;};
      const todayBtn=make('button','oc-web-today','Today');todayBtn.type='button';
      todayBtn.onclick=()=>{month=new Date(today+'T12:00:00');selected=today;render();host.querySelector('.oc-web-today')?.focus();};
      nav.append(step('‹','Previous month',-1),todayBtn,step('›','Next month',1));
      toolbar.append(nav);
    }
    host.append(toolbar);
    const grid=make('div','oc-grid');
    ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].forEach(day=>grid.append(make('span','oc-weekday',day)));
    for(let i=0;i<new Date(month.getFullYear(),month.getMonth(),1).getDay();i++){const blank=make('span','oc-blank');blank.setAttribute('aria-hidden','true');grid.append(blank);}
    const count=new Date(month.getFullYear(),month.getMonth()+1,0).getDate();
    for(let day=1;day<=count;day++){
      const date=new Date(month.getFullYear(),month.getMonth(),day,12),key=dateKey(date),events=entries.get(key)||[];
      const cell=make('div','oc-day-cell'+(key===today?' is-today':'')+(key===selected?' is-selected':'')+(events.length?' has-events':''));
      const button=make('button','oc-day-number',String(day));button.type='button';
      button.setAttribute('aria-pressed',String(key===selected));button.dataset.date=key;
      button.setAttribute('aria-label',date.toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric'})+', '+events.length+' announcements');
      if(key===today)button.setAttribute('aria-current','date');
      button.onclick=()=>{selected=key;render();host.querySelector('[data-date="'+key+'"]').focus();};
      cell.append(button);
      events.slice(0,2).forEach(item=>{
        const post=make('a','oc-post',item.title||'Untitled announcement');
        post.href=options.hrefFor?options.hrefFor(item):'/admin-announcements.html';
        post.onclick=event=>{event.preventDefault();openAnnouncement(item,post);};
        if(window.attachAnnouncementPreview)window.attachAnnouncementPreview(post,()=>toPreviewData(item));
        cell.append(post);
      });
      if(events.length>2){
        const more=make('button','oc-more','+'+(events.length-2)+' more');more.type='button';
        more.setAttribute('aria-haspopup','dialog');
        more.onclick=()=>openDayAnnouncements(key,events,more);
        cell.append(more);
      }
      grid.append(cell);
    }
    host.append(grid);
    if(options.mobileAgenda)host.append(renderMobile());
    if(options.currentList)host.append(renderCurrent());
  }
  // Phones (options.mobileAgenda): the same layout as the attendance calendar — a month card with a Sun–Sat
  // week strip, then a list of the days that have announcements (days without any are left out).
  // The desktop grid above stays as it is; CSS decides which one shows.
  const monthPrefix=()=>month.getFullYear()+'-'+String(month.getMonth()+1).padStart(2,'0')+'-';
  const monthKeysWithEvents=()=>[...entries.keys()].filter(key=>key.startsWith(monthPrefix())).sort();
  const firstOfMonth=()=>monthPrefix()+'01';
  const ICONS={
    event:'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4.5" width="18" height="16" rx="3"/><path d="M8 2.5v4M16 2.5v4M3 10h18"/></svg>',
    announcement:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10v4a1 1 0 0 0 1 1h2l6 4V5L7 9H5a1 1 0 0 0-1 1z"/><path d="M17 9a4 4 0 0 1 0 6"/></svg>'
  };
  const pollOptionsOf=item=>Array.isArray(item.poll_options)?item.poll_options.filter(Boolean):[item.poll_option_a,item.poll_option_b].filter(Boolean);
  function goToMonth(delta,focusStep=true){
    month=new Date(month.getFullYear(),month.getMonth()+delta,1,12);
    selected=today.startsWith(monthPrefix())?today:(monthKeysWithEvents()[0]||firstOfMonth());
    render();
    if(focusStep)host.querySelector('.oc-a-step[data-step="'+delta+'"]')?.focus();
    animateMonthChange(delta);
  }
  // The new month slides in from the side of the arrow that was tapped: the title first, then each day's row
  function animateMonthChange(delta){
    if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const shift=(delta>0?1:-1)*28;
    const ease='cubic-bezier(.2,.8,.2,1)';
    host.querySelector('.oc-a-title')?.animate([{opacity:0,transform:'translateX('+shift+'px)'},{opacity:1,transform:'none'}],{duration:320,easing:ease});
    [...host.querySelectorAll('.oc-a-list > .oc-a-row, .oc-a > .oc-a-empty, .oc-a > .oc-c-next, .oc-a > .oc-c-group')].forEach((el,i)=>{
      el.animate([{opacity:0,transform:'translateX('+shift+'px)'},{opacity:1,transform:'none'}],{duration:360,delay:60+Math.min(i,6)*45,easing:ease,fill:'backwards'});
    });
  }
  function selectDay(key,{scroll=true,focus=true}={}){
    selected=key;render();
    if(focus)host.querySelector('[data-a-day="'+key+'"]')?.focus({preventScroll:true});
    if(scroll)host.querySelector('[data-a-row="'+key+'"]')?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'nearest'});
  }
  // when a day is, in plain words: "Today", "Tomorrow", "In 5 days", "2 weeks ago"
  function relativeDay(key){
    const diff=Math.round((new Date(key+'T12:00:00')-new Date(today+'T12:00:00'))/86400000);
    if(diff===0)return 'Today';
    if(diff===1)return 'Tomorrow';
    if(diff===-1)return 'Yesterday';
    const days=Math.abs(diff),span=days<14?days+' days':Math.round(days/7)+' weeks';
    return diff>0?'In '+span:span+' ago';
  }
  function itemCard(item){
    const key=dateKey(item.event_date||item.created_at),isEvent=Boolean(item.event_date);
    const date=new Date(key+'T12:00:00');
    const card=make('a','oc-a-item '+(isEvent?'is-event':'is-announcement'));
    card.setAttribute('aria-label',(item.title||'Untitled announcement')+', '+(isEvent?'event':'announcement')+', '+date.toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'}));
    card.href=options.hrefFor?options.hrefFor(item):'/admin-announcements.html';
    card.onclick=event=>{event.preventDefault();openAnnouncement(item,card);};
    const pollOptions=pollOptionsOf(item);
    if(options.tileCards){
      // (the employee Dashboard on phones, owner 2026-10-26, "Date tile cards"): a calendar-page tile, the title, the kind
      // with the weekday, and when in plain words
      card.classList.add('is-tile');
      if(key===today)card.classList.add('is-today');
      const tile=make('span','oc-a-tile');tile.setAttribute('aria-hidden','true');
      tile.append(make('b','',date.toLocaleDateString('en-US',{month:'short'}).toUpperCase()),make('strong','',String(date.getDate())));
      const text=make('span','oc-a-text');
      text.append(make('strong','',item.title||'Untitled announcement'));
      const kind=make('span','oc-a-kind');
      kind.append(make('i',''),document.createTextNode((isEvent?'Event':'Announcement')+' · '+date.toLocaleDateString('en-US',{weekday:'short'})));
      if(pollOptions.length)kind.append(make('span','oc-a-chip is-poll','Poll'));
      text.append(kind,make('span','oc-a-rel'+(key===today?' is-today':''),relativeDay(key)));
      card.append(tile,text);
      return card;
    }
    const icon=make('span','oc-a-icon');icon.setAttribute('aria-hidden','true');icon.innerHTML=isEvent?ICONS.event:ICONS.announcement;
    const body=make('span','oc-a-text');
    body.append(make('strong','',item.title||'Untitled announcement'));
    const meta=make('span','oc-a-meta');
    meta.append(make('span','oc-a-chip',isEvent?'Event':'Announcement'));
    if(pollOptions.length)meta.append(make('span','oc-a-chip is-poll','Poll'));
    body.append(meta);
    const chevron=make('span','oc-a-chevron','›');chevron.setAttribute('aria-hidden','true');
    card.append(icon,body,chevron);
    return card;
  }
  function renderMobile(){
    if(!selected||!selected.startsWith(monthPrefix()))selected=today.startsWith(monthPrefix())?today:(monthKeysWithEvents()[0]||firstOfMonth());
    const wrap=make('div','oc-a');
    // Month card: title + arrows, then the week that holds the selected day
    const card=make('div','oc-a-card');
    const head=make('div','oc-a-head');
    const title=make('h3','oc-a-title');
    title.append(make('span','oc-a-month',month.toLocaleDateString('en-US',{month:'long'})),make('span','oc-a-year',String(month.getFullYear())));
    const nav=make('div','oc-a-nav');
    [[-1,'Previous month','←'],[1,'Next month','→']].forEach(([delta,label,glyph])=>{
      const step=make('button','oc-a-step',glyph);step.type='button';step.dataset.step=delta;step.setAttribute('aria-label',label);
      step.onclick=()=>goToMonth(delta);nav.append(step);
    });
    head.append(title,nav);
    // (tile cards: one bar, ‹ month year ›; under the month, "This month" or a way back to it - owner 2026-12-10, the
    // Events tab "Coming up + Earlier", part 1)
    if(options.tileCards){
      const [prev,next]=[...nav.children],center=make('div','oc-a-center');
      center.append(title);
      if(today.startsWith(monthPrefix()))center.append(make('span','oc-a-sub','This month'));
      else{
        const back=make('button','oc-a-sub is-back','Back to this month');back.type='button';
        back.onclick=()=>{const now=new Date(today+'T12:00:00');goToMonth((now.getFullYear()-month.getFullYear())*12+now.getMonth()-month.getMonth(),false);focusTitle();};
        center.append(back);
      }
      head.replaceChildren(prev,center,next);head.classList.add('is-bar');
    }
    const week=make('div','oc-a-week');week.setAttribute('role','group');
    const selectedDate=new Date(selected+'T12:00:00');
    const start=new Date(selectedDate);start.setDate(selectedDate.getDate()-selectedDate.getDay());
    week.setAttribute('aria-label','Week of '+start.toLocaleDateString('en-US',{month:'long',day:'numeric'}));
    for(let i=0;i<7;i++){
      const date=new Date(start);date.setDate(start.getDate()+i);
      const key=dateKey(date),inMonth=key.startsWith(monthPrefix()),events=inMonth?(entries.get(key)||[]):[];
      const day=make('button','oc-a-day'+(inMonth?'':' is-outside')+(key===selected?' is-selected':'')+(key===today?' is-today':'')+(events.length?' has-events':''));
      day.type='button';
      if(inMonth){day.dataset.aDay=key;day.onclick=()=>selectDay(key);}else{day.disabled=true;day.tabIndex=-1;}
      day.setAttribute('aria-pressed',String(key===selected));
      day.setAttribute('aria-label',date.toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'})+', '+(events.length?events.length+(events.length===1?' announcement':' announcements'):'no announcements'));
      if(key===today)day.setAttribute('aria-current','date');
      day.append(make('span','oc-a-weekday',date.toLocaleDateString('en-US',{weekday:'short'})),make('span','oc-a-date',String(date.getDate())));
      const dot=make('span','oc-a-dot'+(events.some(item=>item.event_date)?' is-event':''));dot.setAttribute('aria-hidden','true');
      day.append(dot);
      week.append(day);
    }
    // Swipe the week strip to move a week; past the month's edge it turns the month
    let swipe=null;
    week.addEventListener('touchstart',event=>{swipe={x:event.touches[0].clientX,y:event.touches[0].clientY};},{passive:true});
    week.addEventListener('touchend',event=>{
      if(!swipe)return;
      const dx=event.changedTouches[0].clientX-swipe.x,dy=event.changedTouches[0].clientY-swipe.y;swipe=null;
      if(Math.abs(dx)<40||Math.abs(dx)<Math.abs(dy))return;
      const next=new Date(selected+'T12:00:00');next.setDate(next.getDate()+(dx<0?7:-7));
      const nextKey=dateKey(next);
      if(!nextKey.startsWith(monthPrefix())){month=new Date(next.getFullYear(),next.getMonth(),1,12);selected=nextKey;render();}
      else selectDay(nextKey,{scroll:false,focus:false});
      const strip=host.querySelector('.oc-a-week');
      if(strip&&!matchMedia('(prefers-reduced-motion: reduce)').matches)strip.animate([{opacity:0,transform:'translateX('+(dx<0?24:-24)+'px)'},{opacity:1,transform:'none'}],{duration:260,easing:'cubic-bezier(.2,.8,.2,1)'});
    });
    card.append(head,week);
    // (tile cards: the posts as the next one large, then "Coming up" and "Earlier this month" - owner 2026-12-10, part 2)
    if(options.tileCards){
      const keys=monthKeysWithEvents();
      wrap.append(card);
      if(keys.length)wrap.append(...monthPosts(keys));else wrap.append(emptyMonth());
      return wrap;
    }

    // Only the days that have announcements, in date order
    const list=make('ol','oc-a-list');
    const keys=monthKeysWithEvents();
    keys.forEach(key=>{
      const date=new Date(key+'T12:00:00'),events=entries.get(key);
      const row=make('li','oc-a-row'+(key===selected?' is-selected':'')+(key===today?' is-today':'')+(events.some(item=>item.event_date)?' has-event':''));
      row.dataset.aRow=key;
      const when=make('div','oc-a-when');when.title=date.toLocaleDateString('en-US',{month:'short',day:'numeric'});
      when.append(make('span','',date.toLocaleDateString('en-US',{weekday:'short'})),make('strong','',String(date.getDate())));
      const stack=make('div','oc-a-events');
      events.forEach(item=>stack.append(itemCard(item)));
      row.append(when,stack);
      list.append(row);
    });
    wrap.append(card);
    if(keys.length)wrap.append(list);
    else{
      const empty=make('p','oc-a-empty','No announcements in '+month.toLocaleDateString('en-US',{month:'long',year:'numeric'})+'.');
      // (the admin Overview on phones, owner 2026-12-07, "Navy month + Post button": options.emptyHref, a way to post one from here)
      if(options.emptyHref){const go=make('a','oc-a-post','Post an announcement');go.href=options.emptyHref;empty.append(go);}
      wrap.append(empty);
    }
    return wrap;
  }
  // The month's posts, tile cards (owner 2026-12-10, the Events tab "Coming up + Earlier", part 2): each post once (one over
  // several days too), split at today - "Coming up" (still to come, or on today), soonest first, and "Earlier this month",
  // latest first. In this month the next event (or else a post made today) comes first as a large card with its countdown.
  // Another month: only "Coming up" (a month ahead) or "Earlier" (a month past).
  function monthPosts(keys){
    const seen=new Set(),posts=[];
    keys.forEach(key=>entries.get(key).forEach(item=>{
      if(seen.has(item))return;seen.add(item);
      const start=dateKey(item.event_date||item.created_at);
      const end=item.event_date&&item.event_end_date&&String(item.event_end_date).slice(0,10)>start?String(item.event_end_date).slice(0,10):start;
      posts.push({item,start,end,isEvent:Boolean(item.event_date),now:start<=today&&today<=end});
    }));
    const coming=posts.filter(p=>p.end>=today).sort((a,b)=>a.start.localeCompare(b.start)||Number(b.isEvent)-Number(a.isEvent));
    const earlier=posts.filter(p=>p.end<today).sort((a,b)=>b.start.localeCompare(a.start));
    const out=[],thisMonth=today.startsWith(monthPrefix());
    const next=thisMonth?(coming.find(p=>p.isEvent)||coming.find(p=>!p.isEvent&&p.start===today)):null;
    if(next){out.push(nextCard(next));coming.splice(coming.indexOf(next),1);}
    if(coming.length)out.push(postGroup('Coming up',coming,'is-coming'));
    if(earlier.length)out.push(postGroup(thisMonth?'Earlier this month':'Earlier',earlier,'is-earlier'));
    return out;
  }
  const nowWord=p=>p.start===today?'Today':'On now';
  const shortDay=key=>new Date(key+'T12:00:00').toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'});
  function postLink(p,className,when){
    const {item}=p,link=make('a',className+(p.isEvent?' is-event':' is-announcement')+(p.now?' is-now':''));
    link.href=options.hrefFor?options.hrefFor(item):'/admin-announcements.html';
    link.onclick=event=>{event.preventDefault();openAnnouncement(item,link);};
    link.setAttribute('aria-label',(item.title||'Untitled announcement')+', '+(p.isEvent?'event':'announcement')+', '+new Date(p.start+'T12:00:00').toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'})+', '+when);
    return link;
  }
  // the next one: "Next up · Event" (or Today / On now; "New today · Announcement"), its date tile, title, day and countdown
  function nextCard(p){
    const when=p.now?nowWord(p):relativeDay(p.start),date=new Date(p.start+'T12:00:00');
    const link=postLink(p,'oc-c-next',when);
    const label=make('span','oc-c-label');label.append(make('i',''),document.createTextNode((p.isEvent?(p.now?nowWord(p):'Next up'):'New today')+' · '+(p.isEvent?'Event':'Announcement')));
    const tile=make('span','oc-c-tile');tile.setAttribute('aria-hidden','true');
    tile.append(make('b','',date.toLocaleDateString('en-US',{month:'short'}).toUpperCase()),make('strong','',String(date.getDate())));
    const text=make('span','oc-c-next-text');
    text.append(make('strong','',p.item.title||'Untitled announcement'),make('small','',p.end>p.start?shortDay(p.start)+' – '+shortDay(p.end):shortDay(p.start)));
    const foot=make('span','oc-c-foot');foot.append(make('span','oc-c-count',when));
    if(pollOptionsOf(p.item).length)foot.append(make('span','oc-c-poll','Poll'));
    link.append(label,tile,text,foot);
    return link;
  }
  // a group: its heading, then its posts as rows in one card - a small calendar tile (month, day, weekday), the title, the
  // first line of its message, its kind and when, › or Today; an edge in its kind's colour (owner 2026-12-10, a picture of
  // November's rows: "this one as well", chose "Richer rows")
  function postGroup(title,list,className){
    const group=make('section','oc-c-group '+className);
    const ol=make('ol','oc-c-list');
    list.forEach((p,i)=>{
      const when=p.now?nowWord(p):relativeDay(p.start),date=new Date(p.start+'T12:00:00');
      const li=make('li','oc-c-item');li.style.setProperty('--i',String(Math.min(i,8)));
      const link=postLink(p,'oc-c-row',when);
      const day=make('span','oc-c-date');day.setAttribute('aria-hidden','true');
      day.append(make('b','',date.toLocaleDateString('en-US',{month:'short'}).toUpperCase()),make('strong','',String(date.getDate())),make('small','',date.toLocaleDateString('en-US',{weekday:'short'})));
      const text=make('span','oc-c-text'),meta=make('span','oc-c-meta');
      const line=String(p.item.content||'').split(String.fromCharCode(10)).map(part=>part.trim()).find(Boolean);
      meta.append(make('span','oc-c-kind',p.isEvent?'Event':'Announcement'));
      if(pollOptionsOf(p.item).length)meta.append(make('span','oc-c-poll','Poll'));
      if(!p.now)meta.append(make('span','oc-c-when',when));
      text.append(make('strong','',p.item.title||'Untitled announcement'));
      if(line&&line!==String(p.item.title||'').trim())text.append(make('span','oc-c-line',line));
      text.append(meta);
      const end=p.now?make('span','oc-c-today',when):make('span','oc-c-chevron','›');end.setAttribute('aria-hidden','true');
      link.append(day,text,end);li.append(link);ol.append(li);
    });
    group.append(make('h4','oc-c-head',title),ol);
    return group;
  }
  // An empty month, tile cards (owner 2026-12-10, the Events tab "Coming up + Earlier", part 1): a calendar icon, "Nothing
  // posted in December", and a button to the nearest month that has posts (the later one when two are as near).
  function emptyMonth(){
    const empty=make('div','oc-a-empty is-rich');
    const icon=make('span','oc-a-empty-icon');icon.setAttribute('aria-hidden','true');icon.innerHTML=ICONS.event;
    const name=(date)=>date.toLocaleDateString('en-US',date.getFullYear()===new Date(today+'T12:00:00').getFullYear()?{month:'long'}:{month:'long',year:'numeric'});
    empty.append(icon,make('strong','','Nothing posted in '+name(month)),make('small','','New announcements from the admin will show here.'));
    const here=month.getFullYear()*12+month.getMonth(),counts=new Map();
    entries.forEach((items,key)=>{const at=Number(key.slice(0,4))*12+Number(key.slice(5,7))-1;if(at!==here)counts.set(at,(counts.get(at)||0)+items.length);});
    let best=null;
    counts.forEach((count,at)=>{const delta=at-here;if(!best||Math.abs(delta)<Math.abs(best.delta)||(Math.abs(delta)===Math.abs(best.delta)&&delta>0))best={delta,count};});
    if(best){
      const target=new Date(month.getFullYear(),month.getMonth()+best.delta,1,12);
      const go=make('button','oc-a-go'+(best.delta<0?' is-back':''));go.type='button';
      go.append(make('span','','See '+name(target)),make('small','',best.count+(best.count===1?' post':' posts')));
      const arrow=make('i','');arrow.setAttribute('aria-hidden','true');go.append(arrow);
      go.onclick=()=>{goToMonth(best.delta,false);focusTitle();};
      empty.append(go);
    }
    return empty;
  }
  // (after a month change from a button that is redrawn away: the month's title takes the focus)
  function focusTitle(){const title=host.querySelector('.oc-a-title');if(title){title.tabIndex=-1;title.focus({preventScroll:true});}}
  // Computers, the admin Overview (options.currentList; owner 2026-12-04: "only see the current announcements and events
  // and then showing the date on it", chose "Not over + last 30 days" and "Date-tile cards"): the current posts
  // (overviewCurrentPosts) as cards, each with a date tile, in place of the month. Hidden until admin-overview-web.css
  // shows it, so phones keep their month card and list. options.allHref: "See all"; options.emptyHref: "Post an
  // announcement" when nothing is current.
  function renderCurrent(){
    const wrap=make('section','oc-now');wrap.hidden=true;wrap.setAttribute('aria-labelledby','ocNowTitle');
    const head=make('div','oc-now-head'),titles=make('div','oc-now-titles');
    const title=make('h3','','Current events & announcements');title.id='ocNowTitle';
    titles.append(title,make('p','','Events from today on · announcements from the last 30 days'));
    head.append(titles);
    if(options.allHref){const all=make('a','oc-now-all','See all announcements');all.href=options.allHref;head.append(all);}
    wrap.append(head);
    const posts=overviewCurrentPosts(items);
    if(!posts.length){
      const empty=make('div','oc-now-empty');
      empty.append(make('strong','','Nothing current right now'),make('span','','New events and announcements show up here, each with its date.'));
      if(options.emptyHref){const go=make('a','oc-now-go','Post an announcement');go.href=options.emptyHref;empty.append(go);}
      wrap.append(empty);
      return wrap;
    }
    const grid=make('div','oc-now-grid');
    posts.forEach(post=>grid.append(currentCard(post)));
    wrap.append(grid);
    return wrap;
  }
  // One post: the date tile (month, day, weekday: an event's first day, or the day it was posted) with when in plain words
  // and its kind beside it, then the title, its dates and the start of the message
  function currentCard({item,start,end,event}){
    const first=new Date(start+'T12:00:00'),last=new Date(end+'T12:00:00'),onNow=event&&start<today&&end>=today;
    const short=date=>date.toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'});
    const dates=event?(end>start?short(first)+' – '+short(last):short(first)):'Posted '+short(first);
    const card=make('a','oc-now-card '+(event?'is-event':'is-announcement')+(start===today||onNow?' is-today':''));
    card.href=options.hrefFor?options.hrefFor(item):'/admin-announcements.html';
    card.onclick=click=>{click.preventDefault();openAnnouncement(item,card);};
    card.setAttribute('aria-label',(item.title||'Untitled announcement')+', '+(event?'event':'announcement')+', '+dates);
    const tile=make('span','oc-now-tile');tile.setAttribute('aria-hidden','true');
    tile.append(make('b','',first.toLocaleDateString('en-US',{month:'short'}).toUpperCase()),make('strong','',String(first.getDate())),make('small','',first.toLocaleDateString('en-US',{weekday:'short'}).toUpperCase()));
    const side=make('span','oc-now-side');
    side.append(make('span','oc-now-when',onNow?'On now':relativeDay(start)));
    const kinds=make('span','oc-now-kinds');
    kinds.append(make('span','oc-now-chip',event?'Event':'Announcement'));
    if(pollOptionsOf(item).length)kinds.append(make('span','oc-now-chip is-poll','Poll'));
    side.append(kinds);
    const top=make('span','oc-now-top');top.append(tile,side);
    card.append(top,make('strong','oc-now-title',item.title||'Untitled announcement'),make('span','oc-now-date',dates));
    const preview=String(item.content||'').trim();
    if(preview&&preview.toLowerCase()!==String(item.title||'').trim().toLowerCase())card.append(make('span','oc-now-text',preview));
    return card;
  }
  render();
}
