// Employee Announcements → the window an announcement opens in, on computers (owner, 2026-12-21, a picture of it: "this
// one as well", after the calendar's navy look; then "Build it"). app.js draws the window as before; this adds what the
// new look needs: a date tile with how far away the event is, the picture beside the message with "View full size" (it
// presses the picture, so app.js's zoom opens), and a short motion when it is acknowledged. announcement-window-web.css
// lays it out, only while the window has the class aw-on set here. On phones the same pieces go into the sheet (owner,
// 2026-12-21: "this one also, and add also the blocks"): the class is aw-phone, the look announcement-window-navy-phone.css.
(() => {
  const host = document.getElementById('announcementDetail');
  if (!host || !document.body.classList.contains('employee-announcements-page')) return;
  const computer = matchMedia('(min-width: 701px)');
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const el = (tag, className, text) => { const node = document.createElement(tag); node.className = className; if (text !== undefined) node.textContent = text; return node; };
  const day = (date, options) => new Date(date + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', ...options });
  const ymd = (value) => (value ? String(value).slice(0, 10) : '');
  let asked = null; // the announcement the calendar just opened
  // (capture: before app.js draws the window)
  window.addEventListener('open-employee-announcement', (event) => { asked = event.detail; }, true);

  // the announcement in the window: the one the calendar opened, or (opened from the bell) the same one in its list
  function shown(content) {
    const title = content.querySelector('.employee-message-heading h3')?.textContent.trim();
    const text = content.querySelector('.employee-message-body p')?.textContent.trim();
    const same = (post) => post && String(post.title || '').trim() === title && String(post.content || '').trim() === text;
    return same(asked) ? asked : window.announcementCalendarView?.state().items.find(same) || null;
  }
  function away(first, last, today) {
    const left = Math.round((Date.parse(first + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 86400000);
    if (left < 0 && last >= today) return 'Happening now';
    if (left === 0) return 'Today';
    if (left === 1) return 'Tomorrow';
    if (left > 1) return 'In ' + left + ' days';
    const since = Math.round((Date.parse(today + 'T00:00:00Z') - Date.parse(last + 'T00:00:00Z')) / 86400000);
    return since === 1 ? 'Yesterday' : since + ' days ago';
  }
  function addDate(content) {
    if (content.querySelector('.aw-when')) return;
    const post = shown(content), message = content.querySelector('.employee-message-body');
    const view = window.announcementCalendarView?.state();
    if (!post?.event_date || !message || !view) return;
    const first = ymd(post.event_date), last = ymd(post.event_end_date) || first;
    const badge = content.querySelector('.employee-message-badge');
    if (badge?.textContent.trim() === 'Announcement') badge.textContent = 'Company event';
    const when = el('div', 'aw-when'), tile = el('span', 'aw-tile'), text = el('div', 'aw-when-text');
    tile.setAttribute('aria-hidden', 'true');
    tile.append(el('small', '', day(first, { month: 'short' })), el('b', '', String(Number(first.slice(8)))));
    const long = { weekday: 'long', month: 'long', day: 'numeric' };
    text.append(el('strong', '', last > first ? day(first, { month: 'long', day: 'numeric' }) + ' to ' + day(last, { month: 'long', day: 'numeric', year: 'numeric' }) : day(first, { ...long, year: 'numeric' })), el('span', '', away(first, last, view.today)));
    when.append(tile, text);
    message.before(when);
  }
  // a picture goes beside the message on computers, and stays under it on phones (a PDF or another file stays under it, with its own preview and buttons)
  function placePicture(content) {
    const layout = content.querySelector('.announcement-split-layout'), box = content.querySelector('.announcement-main-column > .announcement-attachment');
    const image = box?.querySelector(':scope > img');
    if (!layout || !image || box.classList.contains('aw-picture')) return;
    box.classList.add('aw-picture');
    const open = el('button', 'aw-zoom', 'View full size');
    open.type = 'button';
    open.onclick = () => image.click();
    box.append(open);
    if (host.classList.contains('aw-on')) { layout.prepend(box); layout.classList.add('has-picture'); }
    if (!still()) box.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' });
  }
  function followAck(content) {
    const ack = content.querySelector('#announcementAck');
    if (!ack) return;
    let before = ack.dataset.state;
    new MutationObserver(() => {
      const now = ack.dataset.state, given = now === 'done' && (before === 'open' || before === 'changed');
      if (now === before) return;
      before = now;
      if (!given || still()) return;
      const ease = 'cubic-bezier(.2, .8, .2, 1)';
      ack.querySelector('.announcement-ack-check')?.animate([{ transform: 'scale(0)' }, { transform: 'scale(1.25)', offset: .6 }, { transform: 'none' }], { duration: 460, easing: ease });
      ack.querySelector('.announcement-ack-done')?.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 340, easing: ease });
    }).observe(ack, { attributes: true, attributeFilter: ['data-state'] });
  }
  let current = null;
  function follow() {
    const content = host.querySelector('.announcement-detail-content');
    if (!content) { current = null; asked = null; host.classList.remove('aw-on', 'aw-phone'); return; }
    if (content !== current) {
      current = content;
      host.classList.toggle('aw-on', computer.matches);
      host.classList.toggle('aw-phone', !computer.matches);
      followAck(content);
      const audience = computer.matches ? null : content.querySelector('.employee-message-audience'); // (phones: one short line beside the blocks)
      if (audience) audience.textContent = audience.textContent.replace('Company updates · ', '');
      const posted = content.querySelector('.employee-message-date')?.lastChild; // (beside the event's own date: which one this is)
      if (posted?.nodeType === Node.TEXT_NODE) posted.textContent = 'Posted ' + posted.textContent.trim();
    }
    addDate(content);
    placePicture(content);
  }
  new MutationObserver(follow).observe(host, { childList: true, subtree: true });
  window.addEventListener('announcement-calendar-drawn', follow); // (opened before the list was read: its date comes with it)
  follow();
})();
