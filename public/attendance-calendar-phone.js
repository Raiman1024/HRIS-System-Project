// Phones: the Attendance page's Calendar tab as "A · Navy + glass" (owner, 2026-12-10, part 3 of the phone overhaul: "Yes,
// do part 3"). The month's navy card (attendance-overview-phone.css) gets a strip of the month's days - a bar a day in the
// colour of how it went, read from the list of days the page draws (employee-attendance-module.js, the agenda) - the
// colours named under it, and "Today", which brings today's day into view and makes it glow. The motion, not with reduced
// motion: when the Calendar comes on screen the bars rise in a wave, the days rise one by one and today glows; another
// month, the bars rise again (the page slides the days in itself); a day's card presses in under the finger.
// Computers never show the strip (the same card is the month switch above their calendar).
(() => {
  const agenda = document.getElementById('attendanceAgenda');
  const header = agenda?.parentElement?.querySelector(':scope > .calendar-header');
  if (!agenda || !header) return;
  const root = document.documentElement;
  const phone = window.matchMedia('(max-width: 700px)');
  const lively = () => phone.matches && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ease = 'cubic-bezier(.2, .8, .2, 1)';
  const KINDS = [['present', 'On time'], ['late', 'Late'], ['absent', 'Absent'], ['undertime', 'Undertime'], ['halfday', 'Half day'], ['leave', 'On leave'], ['holiday', 'Holiday']];

  const strip = document.createElement('div');
  strip.className = 'cal-strip';
  strip.setAttribute('aria-hidden', 'true');
  const key = document.createElement('div');
  key.className = 'cal-key';
  const todayButton = document.createElement('button');
  todayButton.type = 'button';
  todayButton.className = 'cal-today';
  todayButton.textContent = 'Today';
  todayButton.setAttribute('aria-label', 'Show today in the list');

  // a day from its row: the colour of its first entry; rest days, days still to come and days with nothing apart
  const kindOf = (row) => {
    const tone = ([...row.classList].find((name) => name.startsWith('tone-')) || '').slice(5);
    if (tone === 'no-work' || row.classList.contains('is-rest')) return 'rest';
    if (tone) return tone;
    return /no entries yet/i.test(row.textContent) ? 'future' : 'none';
  };
  const rowsNow = () => [...agenda.querySelectorAll('.agenda-list > .agenda-row')];
  const build = () => {
    const rows = rowsNow();
    if (!strip.isConnected || !key.isConnected) header.append(strip, key);
    // (the bars are kept and only coloured again, so a wave on its way carries on when the days are drawn again)
    while (strip.children.length < rows.length) strip.append(document.createElement('i'));
    while (strip.children.length > rows.length) strip.lastElementChild.remove();
    const seen = new Set();
    rows.forEach((row, i) => {
      const kind = kindOf(row);
      strip.children[i].dataset.k = kind;
      strip.children[i].classList.toggle('is-today', row.classList.contains('is-today'));
      seen.add(kind);
      if (row.querySelector('.agenda-holiday')) seen.add('holiday');
    });
    const names = KINDS.filter(([kind]) => seen.has(kind)).map(([kind, label]) => {
      const name = document.createElement('span');
      name.dataset.k = kind;
      name.textContent = label;
      name.setAttribute('aria-hidden', 'true');
      return name;
    });
    if (!names.length) {
      const none = document.createElement('span');
      none.className = 'cal-none';
      none.textContent = 'Nothing recorded yet';
      names.push(none);
    }
    key.replaceChildren(...names);
    const todayRow = rows.find((row) => row.classList.contains('is-today'));
    if (todayRow) key.append(todayButton);
    // (today's Time Out still to come reads "Out not yet", as in the lists of days, not "Out —")
    const out = todayRow?.querySelector('.agenda-lines > span.is-missing:last-child');
    if (out && out.lastChild?.nodeType === Node.TEXT_NODE && out.lastChild.textContent.trim() === '—') out.lastChild.textContent = ' not yet';
    return rows;
  };

  // today's tile swells a little and sends out a teal ring
  const glow = (row, delay) => {
    const tile = row?.querySelector('.agenda-when');
    if (!tile || !lively()) return;
    tile.animate([{ scale: '1' }, { scale: '1.1', offset: .4 }, { scale: '1' }], { duration: 560, delay, easing: ease });
    tile.animate([
      { boxShadow: '0 10px 20px -10px #0d9488, 0 0 0 0 #14b8a688' },
      { boxShadow: '0 10px 20px -10px #0d9488, 0 0 0 14px #14b8a600' }
    ], { duration: 900, delay, easing: 'ease-out' });
  };

  const WAVE_MS = 1000, GLOW_AT = 620;
  let waveAt = null, waveRows = false;
  // the days (drawn again while the wave is on its way - the records read just after the page's own copy - carry it on)
  const carry = (rows) => {
    if (waveAt === null || !lively()) return;
    const into = performance.now() - waveAt;
    if (into >= WAVE_MS) return;
    if (waveRows) rows.forEach((row, i) => row.animate(
      [{ opacity: 0, translate: '0 14px' }, { opacity: 1, translate: '0 0' }],
      { duration: 400, delay: 140 + Math.min(i, 9) * 45 - into, easing: ease, fill: 'backwards' }));
    if (into < GLOW_AT) glow(rows.find((row) => row.classList.contains('is-today')), GLOW_AT - into);
  };
  const wave = (rows, withRows) => {
    if (!lively()) return;
    waveAt = performance.now();
    waveRows = withRows;
    [...strip.children].forEach((bar, i) => {
      bar.getAnimations().forEach((animation) => animation.cancel());
      bar.animate([{ opacity: 0, transform: 'scaleY(0)' }, { opacity: 1, transform: 'scaleY(1)' }],
        { duration: 440, delay: 60 + i * 14, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'backwards' });
    });
    key.animate([{ opacity: 0, translate: '0 6px' }, { opacity: 1, translate: '0 0' }], { duration: 360, delay: 320, easing: ease, fill: 'backwards' });
    carry(rows);
  };

  const onCalendar = () => root.dataset.attendanceTab === 'calendar';
  const monthNow = () => (header.querySelector('.month-picker-trigger')?.textContent || '').replace(/\s+/g, ' ').trim();
  let month = null;
  const drawn = () => {
    const rows = build();
    const now = monthNow();
    if (onCalendar() && rows.length) {
      if (month === null) wave(rows, true); // (the page opened on the Calendar)
      else if (now !== month) wave(rows, false); // (another month: the page slides its days in)
      else carry(rows);
    }
    if (rows.length) month = now;
  };
  if (rowsNow().length) drawn();
  new MutationObserver(drawn).observe(agenda, { childList: true });
  // (the Calendar tab opened from another tab)
  new MutationObserver((records) => {
    if (onCalendar() && records.some((record) => record.oldValue !== 'calendar')) wave(rowsNow(), true);
  }).observe(root, { attributes: true, attributeFilter: ['data-attendance-tab'], attributeOldValue: true });

  todayButton.addEventListener('click', () => {
    const row = agenda.querySelector('.agenda-row.is-today');
    if (!row) return;
    row.scrollIntoView({ behavior: lively() ? 'smooth' : 'auto', block: 'center' });
    glow(row, 380);
  });

  // a day's card presses in under the finger and springs back as it lets go (it opens its day as before)
  let pressed = null;
  const release = () => {
    if (!pressed) return;
    const card = pressed;
    pressed = null;
    card.getAnimations().forEach((animation) => { if (animation.id === 'cal-press') animation.cancel(); });
    card.animate([{ scale: '.97' }, { scale: '1.015', offset: .55 }, { scale: '1' }], { id: 'cal-press', duration: 340, easing: ease });
  };
  agenda.addEventListener('pointerdown', (event) => {
    const card = event.target.closest('button.agenda-event');
    if (!card || !lively()) return;
    release();
    pressed = card;
    card.animate([{ scale: '1' }, { scale: '.97' }], { id: 'cal-press', duration: 110, easing: 'ease-out', fill: 'forwards' });
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((type) => agenda.addEventListener(type, release));
})();
