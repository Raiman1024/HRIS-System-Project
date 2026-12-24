// Phones, admin Overview (Events tab) and admin Announcements: an update opened from the list (app.js's admin
// announcement dialog, and a reply opened from it) and the new-announcement form are bottom sheets like the employee's
// (admin-announcement-sheet.css). The header gets chips (publish date, replies, poll votes), the replies label gets a count,
// and a sheet closes by pulling it down or tapping above it (no ×).
(()=>{
  const phone=matchMedia('(max-width: 700px)');
  const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
  const SHEETS='dialog.leave-request-dialog:is(.admin-announcement-dialog,.reply-message-dialog,.announcement-compose-dialog)[open]';
  const closeSheet=dialog=>{
    // The form's dialog is reused, so it must come back without the pull's leftovers
    dialog.addEventListener('close',()=>{dialog.style.transform='';dialog.style.transition='';dialog.classList.remove('ao-swiped');},{once:true});
    dialog.querySelector('.leave-dialog-close')?.click();
  };
  new MutationObserver(records=>records.forEach(record=>record.addedNodes.forEach(node=>{
    if(!phone.matches||!(node instanceof HTMLDialogElement)||!node.classList.contains('admin-announcement-dialog'))return;
    const meta=node.querySelector('.admin-announcement-meta'),heading=node.querySelector('.leave-dialog-head > div');
    // Header chips: the publish date (shortened, full text on hover), then replies and poll votes once they load
    const chips=document.createElement('div');chips.className='as-chips';
    if(meta){const text=meta.querySelector('span'),m=text?.textContent.match(/^Published (\w+) (\d+), (\d+) at (.+)$/);if(m){text.title=text.textContent;text.textContent=m[1].slice(0,3)+' '+m[2]+', '+m[3]+' · '+m[4];}chips.append(meta);}
    const chip=kind=>{const el=document.createElement('span');el.className='as-chip is-'+kind;el.hidden=true;chips.append(el);return el;};
    const repliesChip=chip('replies'),votesChip=chip('votes');
    heading?.append(chips);
    const replies=node.querySelector('#adminAnnouncementReplies'),label=replies?.closest('.admin-announcement-section')?.querySelector('h4');
    if(replies)new MutationObserver(()=>{
      const count=replies.querySelectorAll('.admin-announcement-reply').length;
      if(label)label.dataset.count=count;
      repliesChip.hidden=!count&&!/^No replies/.test(replies.textContent.trim());
      repliesChip.textContent=count?count+(count===1?' reply':' replies'):'No replies yet';
    }).observe(replies,{childList:true});
    const poll=node.querySelector('#adminAnnouncementPoll');
    if(poll)new MutationObserver(()=>{const total=poll.querySelector('.admin-announcement-poll-total');votesChip.hidden=!total;if(total)votesChip.textContent=total.textContent.trim();}).observe(poll,{childList:true});
  }))).observe(document.body,{childList:true});
  document.addEventListener('click',event=>{
    const dialog=event.target;
    if(!phone.matches||!(dialog instanceof HTMLDialogElement)||!dialog.matches(SHEETS))return;
    if(event.clientY<dialog.getBoundingClientRect().top)closeSheet(dialog);
  });
  // Pull down: only while everything under the finger is scrolled to the top, and not from a form field
  const atTop=(target,dialog)=>{for(let el=target;el&&el!==dialog.parentNode;el=el.parentElement)if(el.scrollTop>0)return false;return true;};
  let sheet=null,startY=0,startX=0,startTime=0,distance=0,dragging=false;
  document.addEventListener('touchstart',event=>{
    sheet=null;
    if(!phone.matches||event.touches.length!==1)return;
    const dialog=event.target.closest?.(SHEETS);
    if(!dialog||dialog.classList.contains('payslip-closing')||!atTop(event.target,dialog))return;
    if(event.target.closest('input, textarea, select, [contenteditable="true"]'))return;
    sheet=dialog;startY=event.touches[0].clientY;startX=event.touches[0].clientX;startTime=Date.now();distance=0;dragging=false;
  },{passive:true});
  document.addEventListener('touchmove',event=>{
    if(!sheet)return;
    distance=event.touches[0].clientY-startY;
    if(!dragging){
      if(distance<0||Math.abs(event.touches[0].clientX-startX)>Math.abs(distance)){sheet=null;return;}
      if(distance<10)return;
      dragging=true;sheet.getAnimations().forEach(animation=>animation.finish());sheet.style.transition='none';
    }
    event.preventDefault();
    sheet.style.transform='translateY('+Math.max(0,distance)+'px)';
  },{passive:false});
  const release=()=>{
    if(!sheet||!dragging){sheet=null;return;}
    const dialog=sheet,velocity=distance/Math.max(1,Date.now()-startTime);
    sheet=null;dragging=false;
    if(distance>110||velocity>0.6){
      dialog.style.transition=reduced()?'none':'transform .2s cubic-bezier(.4, 0, 1, 1)';
      dialog.style.transform='translateY(105%)';
      setTimeout(()=>{dialog.classList.add('ao-swiped');closeSheet(dialog);},reduced()?0:190);
    }else{
      dialog.style.transition=reduced()?'none':'transform .26s cubic-bezier(.2, .8, .2, 1)';
      dialog.style.transform='';
      setTimeout(()=>{dialog.style.transition='';},280);
    }
  };
  document.addEventListener('touchend',release);
  document.addEventListener('touchcancel',()=>{if(dragging)distance=0;release();});
})();
