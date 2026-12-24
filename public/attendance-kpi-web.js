// Attendance overview on computers: the six totals as one month summary (owner asked 2026-10-22: "redesign it to make it
// modern and professional look of it and make it easy to understand"; chose "Month summary bar"). Above the six totals
// (the page fills their numbers, employee-attendance-module.js) it adds the month and how many days are recorded, and a
// bar split by how the days went; each total gets its share ("44%"). attendance-kpi-web.css shows them on computers.
// As a navy header (owner, 2026-12-10, a picture of the Overview tab: "can you overhaul the design of this make it modern
// and professional look and every time the employee used it, it has a impact to it"; chose "A · Navy month header"):
// the head also gets "Month summary", a ring split by how the days went with the on-time share in its middle ("38%",
// "3 of 8 days"), and the on-time run read from the month's calendar (#monthChart): on-time days in a row up to today -
// rest days, leave, holidays off and today before its Time In do not break it - or, in an earlier month, its best run.
// Phones do not show these (they keep their card and bar).
// Lively (owner, 2026-12-10, part 3 of that new look: chose "Lively" motion): when a month comes on screen - the page
// opened, another month picked, the Overview tab opened again - the numbers count up, the ring fills round from the top,
// the six lines' colour edges grow and a running on-time run's flame flares up; a change to the month on screen only
// counts its numbers over. Computers only, and nothing moves with reduced motion.
// Phones as "A · Navy + glass" (owner, 2026-12-10, pictures of the phone Attendance page: "can you overhaul the design of
// this on the mobile version make it modern and professional look and every time the employee used it, it has a impact to
// it"; chose "A · Navy + glass" and "Lively + success moment"; part 1 of 6): On time, Late and Absent sit together in a
// box of their own (.ak-glass: the glass tiles in the navy card on phones; it is not a box on computers), and phones get
// the motion too - the numbers count up and the ring fills, and there the bar grows and the tiles rise one by one - and a
// tile presses in when tapped. attendance-overview-phone.css has the look. Nothing moves with reduced motion.
(() => {
  const host = document.querySelector('.dashboard > .attendance-kpis');
  if (!host) return;
  const cards = [...host.querySelectorAll('.attendance-kpi[data-attendance-status]')];
  const chart = document.getElementById('monthChart');
  const FLAME = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>';
  const head = document.createElement('div');
  head.className = 'ak-head';
  head.innerHTML = '<span class="ak-eyebrow">Month summary</span><strong class="ak-month"></strong><span class="ak-total"></span>'
    + '<div class="ak-rate"><span class="ak-ring" role="img"><svg viewBox="0 0 120 120" aria-hidden="true"></svg><b></b></span><span class="ak-rate-text"><b>On time</b><small></small></span></div>'
    + '<div class="ak-streak"><span class="ak-streak-ico">' + FLAME + '</span><span class="ak-streak-text"><small class="ak-streak-label"></small><b></b><span></span></span></div>';
  const bar = document.createElement('div');
  bar.className = 'ak-bar';
  bar.setAttribute('role', 'img');
  host.prepend(head, bar);
  // (On time, Late and Absent: the navy card's glass tiles on phones; on computers the box is not drawn)
  const glass = document.createElement('div');
  glass.className = 'ak-glass';
  const inCard = cards.filter((card) => ['present', 'late', 'absent'].includes(card.dataset.attendanceStatus));
  if (inCard.length) { inCard[0].before(glass); glass.append(...inCard); }
  cards.forEach((card) => { const share = document.createElement('span'); share.className = 'ak-share'; card.append(share); });

  const web = window.matchMedia('(min-width: 701px)');
  const lively = () => !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let seenMonth = null; // (the month on screen when last drawn; null: not on screen, so it comes in when it is)
  let shownValues = null;
  let counting = null; // (a count on its way: the number it wrote into each line, and the page's own number it counts to)

  const draw = () => {
    const counts = cards.map((card, i) => {
      const text = (card.querySelector('strong')?.textContent || '').trim();
      return counting && text === counting.frame[i] ? counting.to[i] : Number(text) || 0;
    });
    const total = counts.reduce((sum, n) => sum + n, 0);
    head.querySelector('.ak-month').textContent = (host.querySelector('.attendance-kpi-period')?.textContent || '').trim() || 'This month';
    head.querySelector('.ak-total').textContent = total ? total + (total === 1 ? ' day recorded' : ' days recorded') : 'No days recorded yet';
    bar.innerHTML = cards.map((card, i) => (counts[i] ? '<span data-k="' + card.dataset.attendanceStatus + '" style="flex: ' + counts[i] + ' 1 0"></span>' : '')).join('');
    bar.setAttribute('aria-label', cards.map((card, i) => (card.querySelector('h3')?.textContent || '').trim() + ' ' + counts[i]).join(', '));
    cards.forEach((card, i) => {
      card.querySelector('.ak-share').textContent = total ? Math.round(counts[i] / total * 100) + '%' : '—';
      card.dataset.empty = String(!counts[i]);
    });

    // the ring: one piece per kind of day (a small gap between them), starting at the top
    const onTime = counts[cards.findIndex((card) => card.dataset.attendanceStatus === 'present')] || 0;
    const parts = cards.map((card, i) => ({ k: card.dataset.attendanceStatus, n: counts[i] })).filter((part) => part.n);
    const gap = parts.length > 1 ? 1.2 : 0;
    let at = 0;
    // (the pieces sit under a mask, the round that fills from the top when the month comes on screen)
    head.querySelector('.ak-ring svg').innerHTML = '<defs><mask id="ak-ring-reveal" maskUnits="userSpaceOnUse" x="-10" y="-10" width="140" height="140">'
      + '<circle class="ak-reveal" cx="60" cy="60" r="52" pathLength="100" stroke="#fff" stroke-dasharray="100 100" stroke-dashoffset="0" style="stroke-width: 18"/></mask></defs>'
      + '<circle class="ak-track" cx="60" cy="60" r="52" pathLength="100"/><g mask="url(#ak-ring-reveal)">' + parts.map((part) => {
      const share = part.n / total * 100, shown = Math.max(share - gap, 0.4);
      const piece = '<circle class="ak-seg" data-k="' + part.k + '" cx="60" cy="60" r="52" pathLength="100" stroke-dasharray="' + shown.toFixed(2) + ' ' + (100 - shown).toFixed(2) + '" stroke-dashoffset="' + (-(at + gap / 2)).toFixed(2) + '"/>';
      at += share;
      return piece;
    }).join('') + '</g>';
    const rate = total ? Math.round(onTime / total * 100) : null;
    head.querySelector('.ak-ring > b').textContent = rate === null ? '—' : rate + '%';
    head.querySelector('.ak-ring').setAttribute('aria-label', total ? 'On time ' + rate + '%: ' + onTime + ' of ' + total + ' days' : 'No days recorded yet');
    head.querySelector('.ak-rate-text small').textContent = total ? onTime + ' of ' + total + (total === 1 ? ' day' : ' days') : 'No days yet';

    // the on-time run, from the calendar's days up to today
    const days = chart ? [...chart.querySelectorAll('.calendar-cell[data-ymd]')] : [];
    const thisMonth = days.some((day) => day.classList.contains('is-today'));
    let now = 0, best = 0;
    for (const day of days) {
      if (day.disabled) break; // (days still to come)
      const status = day.dataset.status;
      if (status === 'present') { now += 1; best = Math.max(best, now); }
      else if (['late', 'absent', 'undertime', 'halfday'].includes(status)) now = 0;
    }
    const count = (n) => n + (n === 1 ? ' day' : ' days');
    const monthName = head.querySelector('.ak-month').textContent.split(' ')[0];
    const [label, value, note, live] = !thisMonth
      ? ['Best on-time run', count(best), best ? 'In a row, in ' + monthName : 'No on-time days in ' + monthName, false]
      : now ? ['On-time run', count(now), best > now ? 'In a row · your best this month: ' + best : 'In a row · keep it going', true]
      : best ? ['Best run this month', count(best), 'Your next on-time day starts a new one', false]
      : ['On-time run', count(0), 'Your next on-time day starts one', false];
    const streak = head.querySelector('.ak-streak');
    streak.querySelector('.ak-streak-label').textContent = label;
    streak.querySelector('b').textContent = value;
    streak.querySelector('.ak-streak-text > span').textContent = note;
    streak.dataset.live = String(live);

    // the motion: a month just on screen counts up from nothing (or from the month before) and fills the ring; the
    // same month with new numbers counts over to them
    const values = { month: head.querySelector('.ak-month').textContent, counts, shares: counts.map((n) => (total ? Math.round(n / total * 100) : null)), rate, run: Number.parseInt(value, 10) || 0 };
    if (!days.length || !host.getClientRects().length) { seenMonth = null; return; }
    const before = seenMonth === null ? null : shownValues;
    const arrived = seenMonth !== values.month;
    seenMonth = values.month;
    shownValues = values;
    if (lively() && (arrived || JSON.stringify(before) !== JSON.stringify(values))) play(before, values, arrived);
  };

  const play = (from, to, arrived) => {
    if (counting) cancelAnimationFrame(counting.raf);
    const numbers = cards.map((card) => card.querySelector('strong'));
    const shares = cards.map((card) => card.querySelector('.ak-share'));
    const ringText = head.querySelector('.ak-ring > b'), runText = head.querySelector('.ak-streak b');
    const length = arrived ? 950 : 600;
    let start = null; // (from the first frame shown: a page opened behind another tab counts when it is looked at)
    const between = (a, b, k) => Math.round((a || 0) + ((b || 0) - (a || 0)) * k);
    const run = { to: to.counts, frame: [], raf: 0 };
    counting = run;
    const step = (time) => {
      if (counting !== run) return;
      if (start === null && time !== null) start = time;
      const t = time === null ? 0 : Math.min(1, Math.max(0, (time - start) / length)), k = 1 - Math.pow(1 - t, 3);
      numbers.forEach((number, i) => { if (number) number.textContent = run.frame[i] = String(between(from?.counts[i], to.counts[i], k)); });
      watch.takeRecords(); // (the count's own changes: not the page's)
      shares.forEach((share, i) => { if (to.shares[i] !== null) share.textContent = between(from?.shares[i], to.shares[i], k) + '%'; });
      if (to.rate !== null) ringText.textContent = between(from?.rate, to.rate, k) + '%';
      const days = between(from?.run, to.run, k);
      runText.textContent = days + (days === 1 ? ' day' : ' days');
      if (t < 1) run.raf = requestAnimationFrame(step); else counting = null;
    };
    step(null);
    if (!arrived) return;
    const ease = 'cubic-bezier(.2, .8, .2, 1)';
    head.querySelector('.ak-reveal')?.animate([{ strokeDashoffset: 100 }, { strokeDashoffset: 0 }], { duration: 1100, easing: 'cubic-bezier(.33, .7, .2, 1)' });
    cards.forEach((card, i) => card.animate([{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], { duration: 520, delay: 150 + i * 60, easing: ease, fill: 'backwards', pseudoElement: '::before' }));
    // (phones: the bar grows from the left and the tiles rise one by one, the card's three first)
    if (!web.matches) {
      bar.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: 760, delay: 180, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'backwards' });
      [head, ...glass.children, ...cards.filter((card) => !glass.contains(card))].forEach((el, i) => el.animate(
        [{ opacity: 0, translate: '0 ' + (i ? 14 : 8) + 'px' }, { opacity: 1, translate: '0 0' }],
        { duration: 480, delay: i ? 120 + i * 70 : 0, easing: ease, fill: 'backwards' }));
    }
    const streak = head.querySelector('.ak-streak');
    if (streak.dataset.live === 'true') {
      streak.querySelector('.ak-streak-ico').animate([
        { transform: 'scale(.55) rotate(-14deg)', filter: 'brightness(1)' },
        { transform: 'scale(1.14) rotate(5deg)', filter: 'brightness(1.25)', offset: .55 },
        { transform: 'none', filter: 'brightness(1)' }
      ], { duration: 720, delay: 380, easing: ease, fill: 'backwards' });
    }
  };
  // the page writes the numbers and the month when it loads and again when HR's changes come in: follow it
  const watch = new MutationObserver(draw);
  cards.forEach((card) => {
    const number = card.querySelector('strong'), period = card.querySelector('.attendance-kpi-period');
    if (number) watch.observe(number, { childList: true, characterData: true, subtree: true });
    if (period) watch.observe(period, { childList: true, characterData: true, subtree: true });
  });
  // (and the calendar, drawn again for each month and each change: the run is read from it)
  if (chart) watch.observe(chart, { childList: true });
  // (the Overview tab opened again, from Time In / Out: its month comes on screen again)
  new MutationObserver((records) => {
    if (document.documentElement.dataset.attendanceTab === 'overview' && records.some((record) => record.oldValue !== 'overview')) { seenMonth = null; draw(); }
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-attendance-tab'], attributeOldValue: true });
  draw();

  // phones: a tile presses in under the finger and springs back as it lets go (it opens its list of days as before)
  let pressed = null;
  const release = () => {
    if (!pressed) return;
    const tile = pressed; pressed = null;
    tile.getAnimations().forEach((anim) => { if (anim.id === 'ak-press') anim.cancel(); });
    tile.animate([{ scale: '.95' }, { scale: '1.03', offset: .55 }, { scale: '1' }], { id: 'ak-press', duration: 360, easing: 'cubic-bezier(.2, .8, .2, 1)' });
  };
  host.addEventListener('pointerdown', (event) => {
    const tile = event.target.closest('.attendance-kpi');
    if (!tile || web.matches || !lively()) return;
    release();
    pressed = tile;
    tile.animate([{ scale: '1' }, { scale: '.95' }], { id: 'ak-press', duration: 120, easing: 'ease-out', fill: 'forwards' });
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((type) => host.addEventListener(type, release));
})();

// Computers: the summary's lines only show the numbers (owner, 2026-10-22: "removed the clickable on this") - out of the
// Tab order, and a click or a key on one does not open the day list. Phones keep their tiles, which still open it.
(() => {
  const host = document.querySelector('.dashboard > .attendance-kpis');
  if (!host) return;
  const web = window.matchMedia('(min-width: 701px)');
  const cards = [...host.querySelectorAll('.attendance-kpi[data-attendance-status]')];
  const apply = () => cards.forEach((card) => {
    if (web.matches) { card.tabIndex = -1; card.setAttribute('aria-disabled', 'true'); }
    else { card.removeAttribute('tabindex'); card.removeAttribute('aria-disabled'); }
  });
  apply();
  web.addEventListener('change', apply);
  // (caught on the way down, before the line's own click opens the list)
  host.addEventListener('click', (event) => {
    if (web.matches && event.target.closest('.attendance-kpi')) { event.stopPropagation(); event.preventDefault(); }
  }, true);
})();

// Phones: the status sheets as "A · Navy + glass" (owner, 2026-12-10, part 2 of the phone overhaul: "Yes, do part 2").
// The list of days a tile opens (employee-attendance-module.js openStatusOverview, in the attendance window): its navy
// top gets the month, "3 of 9 days · 33%" with a bar and the number in a glass tile (.asp-sum; the summary card under
// it is hidden on phones), and each day a date tile (weekday, day) and its In and Out times (.asp-day, .asp-times; the
// weekday in place of "Dec 01", the whole date said to screen readers). Motion: the sheet springs up as it opens, the
// number counts up and its tile pops, the bar fills, the days rise one by one; a day presses in under the finger. Not
// with reduced motion. attendance-overview-phone.css has the look; computers do not open these lists.
(() => {
  const modal = document.getElementById('attendanceDetailModal');
  const head = modal?.querySelector('.modal-header'), body = modal?.querySelector('.modal-body'), card = modal?.querySelector('.modal-card');
  if (!head || !body || !card) return;
  const phone = window.matchMedia('(max-width: 700px)');
  const lively = () => phone.matches && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const none = (time) => !time || time.trim() === '—' || time.trim() === '-';
  const plain = (time) => time.trim().replace(/^0(\d)/, '$1');
  const ease = 'cubic-bezier(.2, .8, .2, 1)';

  const build = () => {
    head.querySelector('.asp-sum')?.remove();
    const status = modal.dataset.summaryStatus;
    const summary = body.querySelector('.attendance-status-summary');
    if (!status || !summary || !phone.matches) return null;
    const count = Number(summary.querySelector('.status-summary-count strong')?.textContent) || 0;
    const month = (summary.querySelector('h4')?.textContent || '').trim();
    // (the share of the month's recorded days: the Overview's total for the same month)
    const total = Number.parseInt(document.querySelector('.attendance-kpis .ak-total')?.textContent || '', 10) || 0;
    const share = total ? Math.min(100, Math.round(count / total * 100)) : 0;
    const sum = document.createElement('div');
    sum.className = 'asp-sum';
    sum.innerHTML = '<span class="asp-info"><b></b><span></span></span><span class="asp-count"><b></b><small></small></span><span class="asp-bar" aria-hidden="true"><i></i></span>';
    sum.querySelector('.asp-info b').textContent = month;
    sum.querySelector('.asp-info span').textContent = total ? count + ' of ' + total + (total === 1 ? ' day' : ' days') + ' · ' + share + '%' : 'No days recorded yet';
    sum.querySelector('.asp-count b').textContent = String(count);
    sum.querySelector('.asp-count small').textContent = count === 1 ? 'day' : 'days';
    sum.querySelector('.asp-bar').style.setProperty('--share', share + '%');
    if (!count) sum.querySelector('.asp-bar').dataset.empty = '';
    head.append(sum);

    const year = Number((month.match(/\d{4}/) || [])[0]) || new Date().getFullYear();
    body.querySelectorAll('.attendance-status-entry').forEach((row) => {
      if (row.querySelector('.asp-day')) return;
      const [mon, day] = (row.dataset.date || '').split(' ');
      const m = MONTHS.indexOf(mon), d = Number(day);
      const date = m >= 0 && d ? new Date(year, m, d) : null;
      const label = (row.querySelector(':scope > span:not(.status-entry-arrow)')?.textContent || '').trim();
      const tile = document.createElement('span');
      tile.className = 'asp-day';
      tile.setAttribute('aria-hidden', 'true');
      tile.innerHTML = '<small></small><b></b>';
      tile.querySelector('small').textContent = date ? DAYS[date.getDay()].slice(0, 3) : '';
      tile.querySelector('b').textContent = d ? String(d) : '';
      row.prepend(tile);
      const timeIn = row.dataset.timeIn || '', timeOut = row.dataset.timeOut || '';
      const times = document.createElement('span');
      times.className = 'asp-times';
      times.textContent = none(timeIn) && none(timeOut)
        ? ({ absent: 'No Time In recorded', leave: 'Approved leave · no Time In needed' }[row.dataset.status] || 'No times recorded')
        : 'In ' + (none(timeIn) ? '—' : plain(timeIn)) + ' · Out ' + (none(timeOut) ? (date && date.toDateString() === new Date().toDateString() ? 'not yet' : '—') : plain(timeOut));
      row.append(times);
      if (date) {
        row.querySelector('strong').textContent = DAYS[date.getDay()];
        row.setAttribute('aria-label', date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }) + ': ' + label + ', ' + times.textContent);
      }
    });
    return { count, sum };
  };

  const play = (built, fresh) => {
    if (!built || !lively()) return;
    if (fresh) {
      // (in place of the page's plain slide: the sheet comes up a little past its place and settles)
      card.getAnimations().forEach((anim) => { if (!(anim instanceof CSSTransition)) anim.cancel(); });
      card.animate([
        { translate: '0 100%', easing: 'cubic-bezier(.2, .8, .3, 1)' },
        { translate: '0 -6px', offset: .68, easing: 'ease-in-out' },
        { translate: '0 0' }
      ], { duration: 560 });
    }
    const start = fresh ? 160 : 0;
    const number = built.sum.querySelector('.asp-count b');
    const tile = built.sum.querySelector('.asp-count');
    tile.animate([{ opacity: 0, scale: '.6' }, { opacity: 1, scale: '1.08', offset: .6 }, { opacity: 1, scale: '1' }], { duration: 480, delay: start + 60, easing: ease, fill: 'backwards' });
    built.sum.querySelector('.asp-bar i').animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: 720, delay: start + 160, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'backwards' });
    if (built.count > 0) {
      let begin = null;
      const step = (time) => {
        if (!number.isConnected) return;
        if (begin === null) begin = time + start + 60;
        const t = Math.min(1, Math.max(0, (time - begin) / 520)), k = 1 - Math.pow(1 - t, 3);
        number.textContent = String(Math.round(built.count * k));
        if (t < 1) requestAnimationFrame(step);
      };
      number.textContent = '0';
      requestAnimationFrame(step);
    }
    [...body.querySelectorAll('.status-list-caption, .attendance-status-entry, .attendance-preview-card')].forEach((el, i) => el.animate(
      [{ opacity: 0, translate: '0 16px' }, { opacity: 1, translate: '0 0' }],
      { duration: 440, delay: start + 80 + Math.min(i, 9) * 55, easing: ease, fill: 'backwards' }));
  };

  // (built each time the list is written - opened, or back from a day - and moved as the sheet opens)
  let shown = false;
  const watch = new MutationObserver((records) => {
    const now = modal.style.display !== 'none' && !modal.hidden;
    const fresh = now && !shown;
    shown = now;
    if (!records.some((record) => record.target === body) && !fresh) return;
    const built = build();
    if (now) play(built, fresh);
  });
  watch.observe(modal, { attributes: true, attributeFilter: ['style', 'hidden'] });
  watch.observe(body, { childList: true });

  // a day presses in under the finger and springs back as it lets go (it opens its day as before)
  let pressed = null;
  const release = () => {
    if (!pressed) return;
    const row = pressed; pressed = null;
    row.getAnimations().forEach((anim) => { if (anim.id === 'asp-press') anim.cancel(); });
    row.animate([{ scale: '.97' }, { scale: '1.015', offset: .55 }, { scale: '1' }], { id: 'asp-press', duration: 340, easing: ease });
  };
  body.addEventListener('pointerdown', (event) => {
    const row = event.target.closest('.attendance-status-entry');
    if (!row || !lively()) return;
    release();
    pressed = row;
    row.animate([{ scale: '1' }, { scale: '.97' }], { id: 'asp-press', duration: 110, easing: 'ease-out', fill: 'forwards' });
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((type) => body.addEventListener(type, release));
})();

// Phones: "Recent days" under the Overview's tiles (owner, 2026-12-10, a picture of the phone Overview: "can you maximized
// the space of the overview in the mobile version is still has a empty space below"; chose "Recent days list"): the last
// 5 workdays up to today, newest first - the date as a tile, the day ("Today", "Yesterday", "Tuesday"), its Time In and
// Time Out, and how it went as a pill in the calendar's colours. The days are the calendar's own records
// (employee-attendance-module.js: window.attendanceDays), as This week on the Time In / Out tab, so they read the same as
// the calendar. A day opens its day sheet; "See calendar" opens the Calendar tab. Motion: the rows rise one by one when
// the Overview comes on screen, a row presses in under the finger; not with reduce motion. attendance-overview-phone.css
// has the look; computers do not show it.
(() => {
  const host = document.querySelector('.dashboard > .attendance-kpis');
  if (!host) return;
  const phone = window.matchMedia('(max-width: 700px)');
  const lively = () => phone.matches && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ease = 'cubic-bezier(.2, .8, .2, 1)';
  const esc = (text) => String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clock = (when) => when.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const short = (when) => when.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const TONES = { present: ['good', 'On time'], late: ['late', 'Late'], absent: ['absent', 'Absent'], leave: ['leave', 'On leave'], halfday: ['half', 'Half day'], undertime: ['under', 'Undertime'] };
  const SHOW = 5;

  const box = document.createElement('section');
  box.className = 'ak-recent';
  box.dataset.attendanceTab = 'overview';
  box.setAttribute('aria-labelledby', 'akRecentTitle');
  box.innerHTML = '<div class="akr-head"><h3 id="akRecentTitle">Recent days</h3><span class="akr-range"></span></div><ol class="akr-days"></ol>'
    + '<a class="akr-more" href="/attendance-calendar.html">See calendar</a>';
  host.after(box);
  const list = box.querySelector('.akr-days');

  // the days: back from today, workdays and any day with a record (a rest day with nothing on it is left out)
  let shownDays = [];
  const draw = () => {
    const days = window.attendanceDays, WS = window.WorkSchedule;
    if (!days || !days.ready || !WS) return false;
    const now = new Date(), today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const picked = [];
    for (let back = 0; back < 31 && picked.length < SHOW; back++) {
      const date = new Date(today); date.setDate(today.getDate() - back);
      const ymd = WS.localYmd(date), r = days.record(date), holiday = (window.PhilippineHolidays || {})[ymd];
      const isToday = back === 0, workday = WS.isWorkday(ymd);
      let tone = 'none', word = '', times = '';
      if (r && TONES[r.status]) [tone, word] = TONES[r.status];
      if (r && r.status === 'present' && !r.isOverride && !r.timeInTimestamp && r.timeOutTimestamp) [tone, word] = ['late', 'No time in'];
      if (r && r.holidayPresent) [tone, word] = ['holiday', 'Present'];
      if (!r) {
        if (holiday && holiday.nonWorking && workday) [tone, word, times] = ['holiday', 'Holiday', holiday.name];
        else if (isToday && workday) { word = 'Not yet'; const start = (WS.rulesFor(ymd) || {}).shiftStart; times = 'Not timed in yet' + (start ? ' · shift ' + clock(new Date(today.getFullYear(), today.getMonth(), today.getDate(), ...start.split(':').map(Number))) : ''); }
        else continue;
      }
      // (a past day with a Time In and no Time Out: the admin has to add it)
      const lost = !!r && !!r.timeInTimestamp && !r.timeOutTimestamp && !isToday && !['absent', 'leave'].includes(r.status);
      if (r && !times) {
        if (r.timeInTimestamp || r.timeOutTimestamp) {
          times = 'In ' + (r.timeInTimestamp ? clock(new Date(r.timeInTimestamp)) : '—') + ' · Out '
            + (r.timeOutTimestamp ? clock(new Date(r.timeOutTimestamp)) : isToday ? 'not yet' : lost ? 'missing' : '—');
        } else times = { absent: 'No Time In recorded', leave: 'Approved leave' }[r.status] || 'No times recorded';
      }
      const name = isToday ? 'Today' : back === 1 ? 'Yesterday' : date.toLocaleDateString('en-US', { weekday: 'long' });
      picked.push({ date, tone, word, times, name, lost, isToday });
    }
    shownDays = picked;
    const first = picked.length ? picked[picked.length - 1].date : null, last = picked.length ? picked[0].date : null;
    // ("Dec 4 – 10" in one month, "Nov 28 – Dec 4" across two)
    const range = !first ? '' : first.getTime() === last.getTime() ? short(last) : short(first) + ' – ' + (first.getMonth() === last.getMonth() ? last.getDate() : short(last));
    box.querySelector('.akr-range').textContent = range;
    const html = picked.length ? picked.map((day, i) => {
      const said = day.date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }) + (day.word ? ': ' + day.word : '') + ', ' + day.times;
      return '<li><button type="button" class="akr-day" data-i="' + i + '" data-tone="' + day.tone + '"' + (day.isToday ? ' data-today' : '') + (day.lost ? ' data-missing' : '')
        + ' aria-label="' + esc(said) + '"><span class="akr-date" aria-hidden="true"><small>' + esc(day.date.toLocaleDateString('en-US', { weekday: 'short' })) + '</small><b>' + day.date.getDate() + '</b></span>'
        + '<strong class="akr-name">' + esc(day.name) + '</strong>' + (day.word ? '<span class="akr-pill">' + esc(day.word) + '</span>' : '')
        + '<span class="akr-times">' + esc(day.times) + '</span><span class="akr-arrow" aria-hidden="true"></span></button></li>';
    }).join('') : '<li class="akr-empty">No days recorded yet.</li>';
    if (list.dataset.drawn === html) return false;
    list.innerHTML = html;
    list.dataset.drawn = html;
    return true;
  };

  // the rows rise one by one when the Overview comes on screen (and when the days first come in just after it)
  let arrivedAt = -1e9, played = true;
  const wave = () => {
    if (played || !lively() || document.documentElement.dataset.attendanceTab !== 'overview' || performance.now() - arrivedAt > 1800) return;
    const rows = [...box.querySelectorAll('.akr-head, .akr-days > li, .akr-more')];
    if (rows.length < 2) return;
    played = true;
    const wait = Math.max(0, 420 - (performance.now() - arrivedAt));
    rows.forEach((row, i) => row.animate([{ opacity: 0, translate: '0 14px' }, { opacity: 1, translate: '0 0' }], { duration: 440, delay: wait + i * 55, easing: ease, fill: 'backwards' }));
  };
  const arrive = () => { arrivedAt = performance.now(); played = false; draw(); wave(); };
  document.addEventListener('attendance-days-ready', () => { draw(); wave(); });
  new MutationObserver((records) => {
    if (document.documentElement.dataset.attendanceTab === 'overview' && records.some((record) => record.oldValue !== 'overview')) arrive();
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-attendance-tab'], attributeOldValue: true });
  if (document.documentElement.dataset.attendanceTab === 'overview') arrive(); else draw();

  // a day opens its day sheet; "See calendar" switches to the Calendar tab as its own tab does
  list.addEventListener('click', (event) => {
    const row = event.target.closest('.akr-day');
    const day = row && shownDays[Number(row.dataset.i)];
    if (day && window.attendanceDays && typeof window.attendanceDays.open === 'function') window.attendanceDays.open(day.date);
  });
  box.querySelector('.akr-more').addEventListener('click', (event) => {
    const tab = document.querySelector('.attendance-module-nav a[href="/attendance-calendar.html"]');
    if (!tab) return;
    event.preventDefault();
    tab.click();
    window.scrollTo({ top: 0, behavior: lively() ? 'smooth' : 'auto' });
  });

  // a row presses in under the finger and springs back as it lets go
  let pressed = null;
  const release = () => {
    if (!pressed) return;
    const row = pressed; pressed = null;
    row.getAnimations().forEach((anim) => { if (anim.id === 'akr-press') anim.cancel(); });
    row.animate([{ scale: '.97' }, { scale: '1.015', offset: .55 }, { scale: '1' }], { id: 'akr-press', duration: 340, easing: ease });
  };
  list.addEventListener('pointerdown', (event) => {
    const row = event.target.closest('.akr-day');
    if (!row || !lively()) return;
    release();
    pressed = row;
    row.animate([{ scale: '1' }, { scale: '.97' }], { id: 'akr-press', duration: 110, easing: 'ease-out', fill: 'forwards' });
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((type) => list.addEventListener(type, release));
})();
