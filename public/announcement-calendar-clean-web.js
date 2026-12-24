// Employee Announcements → the month calendar on computers as one clean sheet (owner asked 2026-10-22: "redesign it to
// make it modern and professional"; chose "Clean month grid"). announcement-calendar.js draws the month as before; this
// marks the blank boxes before the 1st and adds blank ones after the last day, so every week is a full row of the sheet
// (and its corners can be rounded). announcement-calendar-clean-web.css draws the sheet; phones keep their agenda.
(() => {
  const grid = document.getElementById('announcementCalendar');
  if (!grid || grid.dataset.readonly !== 'true') return;
  function fill() {
    if (grid.classList.contains('announcement-mobile-agenda') || grid.querySelector(':scope > .ac-fill-end')) return;
    const boxes = [...grid.children].slice(7); // (the first seven are Sun–Sat)
    if (!boxes.length) return;
    boxes.forEach((box) => { if (box.tagName === 'SPAN' && !box.textContent.trim()) box.classList.add('ac-fill'); });
    for (let i = (7 - (boxes.length % 7)) % 7; i > 0; i--) {
      const blank = document.createElement('span');
      blank.className = 'ac-fill ac-fill-end';
      blank.setAttribute('aria-hidden', 'true');
      grid.append(blank);
    }
  }
  new MutationObserver(fill).observe(grid, { childList: true });
  fill();
})();

// The calendar's navy header on computers (owner, 2026-12-21, a picture of the calendar: "redesign this make it look modern
// and professional look and have a impact when the employee use this one"; then "proceed on the design"): the month in
// large type, what comes next with the days to go (a holiday or a company event), what still needs an acknowledgement with
// a button that opens it, and the month's counts. Selecting a holiday shows its own days in the header. Everything comes
// from announcement-calendar.js (window.announcementCalendarView): no request of its own. On phones the same card is over
// the list of days (owner, 2026-12-21: "redesign this the mobile version"; announcements-agenda-navy-phone.css).
(() => {
  const grid = document.getElementById('announcementCalendar');
  const head = grid?.closest('.announcement-calendar')?.querySelector('.announcement-calendar-head');
  const calendar = window.announcementCalendarView;
  if (!grid || !head || !calendar) return;
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ease = 'cubic-bezier(.2, .8, .2, 1)';
  const el = (tag, className, text) => { const node = document.createElement(tag); node.className = className; if (text !== undefined) node.textContent = text; return node; };
  const icon = (paths) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths + '</svg>';
  const icons = {
    holiday: icon('<path d="M5 21V4"/><path d="M5 4h12l-2.5 4.5L17 13H5"/>'),
    event: icon('<rect x="3" y="4.5" width="18" height="16" rx="3"/><path d="M8 2.5v4M16 2.5v4M3 10h18"/>'),
    none: icon('<circle cx="12" cy="12" r="9"/><path d="m8.5 12 2.3 2.3 4.7-4.6"/>'),
    ack: icon('<path d="M3 10v4a1 1 0 0 0 1 1h2l5 4V5L6 9H4a1 1 0 0 0-1 1z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/>')
  };
  const longDay = (date) => new Date(date + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  const phone = matchMedia('(max-width: 700px)'); // (phones: a short date, so the card stays low)
  const shortDay = (date) => new Date(date + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });
  const daysTo = (from, to) => Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86400000);
  const manila = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' });
  const firstDay = (post) => String(post.event_date || post.created_at || '').slice(0, 10);
  const lastDay = (post) => (post.event_end_date ? String(post.event_end_date).slice(0, 10) : firstDay(post));

  const month = el('strong', 'ac-month');
  head.querySelector('h3')?.after(month);
  // (a <section> between the header's two <div>s: the rules that style its first and last <div> keep working)
  const board = el('section', 'ac-board');
  board.setAttribute('aria-label', 'Coming up');
  const next = el('div', 'ac-next'), ack = el('div', 'ac-ack'), counts = el('p', 'ac-counts');
  next.setAttribute('aria-live', 'polite');
  board.append(next, ack, counts);
  head.insertBefore(board, head.lastElementChild);

  let picked = null; // the holiday selected in the grid: { date, index }
  let shownMonth = '', shownNext = '', opened = false;

  // the nearest holiday or company event from today on (one over several days that has started: now)
  function comingUp(s) {
    const list = [];
    Object.entries(s.holidayTags).forEach(([date, tags]) => { if (date >= s.today) tags.filter((tag) => !tag.moved).forEach((tag) => list.push({ kind: 'holiday', date, title: tag.name, sub: tag.sub })); });
    s.items.forEach((post) => { if (post.event_date && lastDay(post) >= s.today) list.push({ kind: 'event', date: firstDay(post) < s.today ? s.today : firstDay(post), started: firstDay(post) < s.today, title: post.title || 'Untitled announcement', post }); });
    return list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.kind === 'event' ? 0 : 1) - (b.kind === 'event' ? 0 : 1)))[0] || null;
  }
  // close to what the bell asks for (acknowledgements.js, RECENT_DAYS): posted, changed or dated within the last 30 days, or still to come
  function toAcknowledge(s) {
    const recent = (value) => value && daysTo(manila.format(new Date(value)), s.today) <= 30;
    return s.items.filter((post) => !s.replied.has(Number(post.id)) && (recent(post.created_at) || recent(post.edited_at) || (post.event_date && daysTo(lastDay(post), s.today) <= 30)));
  }
  function drawNext(s) {
    const tag = picked && s.holidayTags[picked.date]?.[picked.index];
    if (!tag) picked = null;
    const item = tag ? { kind: 'holiday', moved: tag.moved, date: picked.date, title: tag.name, sub: tag.sub } : comingUp(s);
    const same = JSON.stringify([item?.kind, item?.date, item?.title, item?.sub, !!tag, item?.post, phone.matches]);
    if (same === shownNext) return;
    shownNext = same;
    next.className = 'ac-next' + (item ? ' is-' + item.kind : ' is-none') + (item?.moved ? ' is-moved' : '');
    const mark = el('span', 'ac-next-icon'); mark.innerHTML = icons[item ? item.kind : 'none'];
    const text = el('div', 'ac-next-text');
    if (!item) {
      text.append(el('small', '', 'Coming up next'), el('strong', '', 'Nothing scheduled yet'), el('span', '', 'New events from the admin will show here.'));
      next.replaceChildren(mark, text);
      return;
    }
    const left = daysTo(s.today, item.date);
    const title = el('strong', '', item.title); title.title = item.title;
    text.append(el('small', '', tag ? (item.moved ? 'Moved holiday' : 'Holiday') : item.started ? 'Happening now' : 'Coming up next'), title, el('span', '', phone.matches ? shortDay(item.date) : longDay(item.date) + (item.sub ? ' · ' + item.sub : '')));
    if (item.post) { const open = el('button', 'ac-link', 'Read it'); open.type = 'button'; open.setAttribute('aria-label', 'Read ' + item.title); open.onclick = () => calendar.open(item.post); text.append(open); }
    else if (tag) { const back = el('button', 'ac-link', 'Back to what is next'); back.type = 'button'; back.onclick = () => { picked = null; draw(); }; text.append(back); }
    const count = el('div', 'ac-count' + (left ? '' : ' is-today'));
    count.append(el('b', '', left ? String(Math.abs(left)) : 'Today'));
    if (left) count.append(el('span', '', (Math.abs(left) === 1 ? 'day ' : 'days ') + (left > 0 ? 'to go' : 'ago')));
    next.replaceChildren(mark, text, count);
    if (still()) return;
    text.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: ease });
    count.animate([{ opacity: 0, transform: 'scale(.8)' }, { opacity: 1, transform: 'none' }], { duration: 380, easing: ease });
  }
  function drawAck(s) {
    const waiting = toAcknowledge(s);
    ack.hidden = !waiting.length;
    if (!waiting.length) { ack.replaceChildren(); return; }
    const mark = el('span', 'ac-next-icon'); mark.innerHTML = icons.ack;
    const text = el('div', 'ac-next-text');
    const title = el('strong', '', waiting[0].title || 'Untitled announcement'); title.title = title.textContent;
    text.append(el('small', '', waiting.length + ' to acknowledge'), title);
    const open = el('button', 'ac-ack-open', 'Read it'); open.type = 'button'; open.setAttribute('aria-label', 'Read and acknowledge ' + title.textContent);
    open.onclick = () => calendar.open(waiting[0]);
    ack.replaceChildren(mark, text, open);
  }
  function drawCounts(s) {
    const start = s.year + '-' + String(s.month + 1).padStart(2, '0'), first = start + '-01', last = start + '-31';
    const posts = s.items.filter((post) => firstDay(post) <= last && lastDay(post) >= first), events = posts.filter((post) => post.event_date).length;
    const holidays = Object.entries(s.holidayTags).filter(([date]) => date >= first && date <= last).reduce((n, [, tags]) => n + tags.filter((tag) => !tag.moved).length, 0);
    const chip = (n, one, kind) => (n ? [el('span', 'is-' + kind, n + ' ' + one + (n > 1 ? 's' : ''))] : []);
    const chips = [...chip(holidays, 'holiday', 'holiday'), ...chip(events, 'event', 'event'), ...chip(posts.length - events, 'announcement', 'post')];
    counts.replaceChildren(...(chips.length ? chips : [el('span', '', 'Nothing posted this month')]));
  }
  // a holiday in the grid shows its days in the header
  function pick(date, index) { picked = picked && picked.date === date && picked.index === index ? null : { date, index }; draw(); }
  function markHolidays(s) {
    grid.querySelectorAll('.announcement-day-cell.has-holiday').forEach((cell) => {
      const date = s.year + '-' + String(s.month + 1).padStart(2, '0') + '-' + String(parseInt(cell.querySelector('.calendar-date-action').textContent, 10)).padStart(2, '0');
      cell.classList.toggle('is-picked', picked?.date === date);
      cell.querySelectorAll('.ac-holiday-tag').forEach((tag, index) => {
        tag.setAttribute('role', 'button'); tag.tabIndex = 0; tag.setAttribute('aria-pressed', String(picked?.date === date && picked.index === index));
        tag.onclick = () => pick(date, index);
        tag.onkeydown = (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); pick(date, index); } };
      });
    });
  }
  // phones: how far away a coming holiday is, after its kind
  function markAway(s) {
    grid.querySelectorAll('.aa-row').forEach((row) => {
      const left = daysTo(s.today, row.dataset.date);
      if (left < 1) return;
      row.querySelectorAll('.aa-holiday:not(.is-moved) .aa-sub').forEach((sub) => { sub.textContent += ' · ' + (left === 1 ? 'Tomorrow' : 'In ' + left + ' days'); });
    });
  }
  function draw(event) {
    const s = calendar.state();
    if (!s.loaded) return;
    const name = new Date(Date.UTC(s.year, s.month, 1)).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long' });
    if (shownMonth !== name + s.year) {
      if (shownMonth) picked = null; // (another month: back to what is next)
      shownMonth = name + s.year;
      month.replaceChildren(name + ' ', el('span', '', String(s.year)));
      if (!still()) month.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: ease });
    }
    drawNext(s); drawAck(s); drawCounts(s); markHolidays(s);
    if (event) markAway(s); // (the days were just drawn anew)
    if (opened) return;
    opened = true; // once, when the page opens: the days rise in one after another
    if (still()) return;
    grid.querySelectorAll('.announcement-day-cell, .aa-list > li').forEach((cell, i) => cell.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 360, delay: i * 14, easing: ease, fill: 'backwards' }));
  }
  window.addEventListener('announcement-calendar-drawn', draw);
  draw(true);
})();
