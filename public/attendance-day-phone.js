// Attendance → a day's window on phones: "Status hero + timeline" (owner 2026-10-28, with a picture of the phone's day
// sheet: "redesign this mobile version to look more modern and professional and easy to understand on it and make a
// impact"; chose "Status hero + timeline"). employee-attendance-module.js fills the window as before; this reads what it
// wrote (as attendance-day-web.js does for computers) and adds, for phones:
// - in the header, the weekday over the date and the status as a coloured badge;
// - the shift as a bar (work-schedule.js) with the Time In and Time Out marks on it and the time at work filled in;
// - Time In and Time Out as two tiles, each with a plain word under it (On time, 17 min late, Not yet, Overtime...), and
//   the admin's changes to a time as a note;
// - the two photos as thumbnails with their time on them; a tap shows one full size.
// attendance-day-phone.css shows this on phones and hides the old boxes there; computers keep theirs.
(() => {
  const modal = document.getElementById('attendanceDetailModal');
  const body = document.getElementById('attendanceModalBody');
  if (!modal || !body) return;
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const svg = (paths) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths + '</svg>';
  const ICON = {
    in: svg('<path d="M12 4v13M6 11l6 6 6-6"/><path d="M5 20h14"/>'),
    out: svg('<path d="M12 20V7M6 13l6-6 6 6"/><path d="M5 4h14"/>'),
    camera: svg('<path d="M3 8h3l2-2.5h8L18 8h3v11H3z"/><circle cx="12" cy="13" r="3.5"/>'),
    info: svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>'),
    clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
    overtime: svg('<path d="M20.5 13A8.5 8.5 0 1 1 12 4.5"/><path d="M12 8.5V13l3 2"/><path d="M19 3v6M16 6h6"/>')
  };
  const TONES = { present: 'good', late: 'late', absent: 'absent', leave: 'leave', halfday: 'leave', undertime: 'under' };
  // "08:07 AM" -> minutes after midnight
  const minutesOf = (text) => {
    const m = /(\d{1,2}):(\d{2})\s*([AP]M)?/i.exec(String(text || ''));
    if (!m) return null;
    let h = Number(m[1]);
    if (m[3]) h = (h % 12) + (m[3].toUpperCase() === 'PM' ? 12 : 0);
    return h * 60 + Number(m[2]);
  };
  const hm = (text) => { const m = /^(\d{1,2}):(\d{2})/.exec(String(text || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
  const clock = (mins) => new Date(2000, 0, 1, Math.floor(mins / 60), mins % 60).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const length = (mins) => { const h = Math.floor(mins / 60), m = mins % 60; return [h ? h + ' hr' : '', m ? m + ' min' : ''].filter(Boolean).join(' ') || '0 min'; };

  function clear() {
    modal.querySelectorAll('.adp-eyebrow, .adp-badge').forEach((el) => el.remove());
    delete modal.dataset.adpTone;
  }

  function build() {
    const facts = body.querySelector('.attendance-detail-facts');
    if (body.querySelector('.adp')) return; // (already drawn for this day)
    clear();
    if (!facts) return;
    const fact = (name) => (facts.querySelector('.detail-row[data-fact="' + name + '"] span')?.textContent || '').trim();
    const adjusted = (kind) => (facts.querySelector('.detail-row[data-adjusted="' + kind + '"] span')?.textContent || '').trim();
    // (who adjusted it, by name - owner, 2026-11-11; the module's row carries it)
    const adjustedBy = (kind) => facts.querySelector('.detail-row[data-adjusted="' + kind + '"]')?.dataset.adjustedBy || 'the admin';
    const cards = [...body.querySelectorAll('.attendance-photo-card')];
    const photo = (card) => card?.querySelector('img')?.getAttribute('src') || '';
    const WS = window.WorkSchedule;
    const ymd = facts.dataset.ymd || '', day = ymd ? new Date(ymd + 'T12:00:00') : null, known = day && !Number.isNaN(day.getTime());
    const today = WS ? WS.localYmd(new Date()) : '';
    const isToday = !!ymd && ymd === today;

    // the status: a word and a tone (today with nothing yet: "Not yet", not "No Record")
    const status = modal.dataset.detailStatus || 'none';
    const label = isToday && status === 'none' && minutesOf(fact('in')) == null && minutesOf(fact('out')) == null ? 'Not yet' : fact('status') || 'No record';
    const satRow = facts.querySelector('.detail-row[data-fact="saturday"]'), satKind = satRow ? satRow.dataset.sat : '';
    const tone = satKind ? 'good' : label === 'No time in' ? 'late' : TONES[status] || 'none';
    modal.dataset.adpTone = tone;

    // the header: the weekday over the date, the status badge at the right
    const head = modal.querySelector('.modal-header > div');
    if (head && known) {
      const eyebrow = document.createElement('span');
      eyebrow.className = 'adp-eyebrow';
      eyebrow.textContent = day.toLocaleDateString('en-US', { weekday: 'long', ...(day.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) });
      head.prepend(eyebrow);
    }
    const badge = document.createElement('span');
    badge.className = 'adp-badge';
    badge.innerHTML = '<i aria-hidden="true"></i>' + esc(label);
    modal.querySelector('.modal-header')?.append(badge);

    // the times
    const inText = fact('in'), outText = fact('out');
    const inMin = minutesOf(inText), outMin = minutesOf(outText);
    const rule = WS && ymd ? WS.rulesFor(ymd) : null;
    const start = hm(rule?.shiftStart) ?? 8 * 60, end = hm(rule?.shiftEnd) ?? 18 * 60;
    const overtime = fact('overtime');
    const show = (mins) => (mins == null ? '—' : clock(mins));

    let inWord = '', inTone = '';
    if (inMin == null) { inWord = isToday ? 'Not yet' : status === 'leave' || status === 'halfday' ? 'On leave' : 'Not recorded'; inTone = 'quiet'; }
    // (how late: from 8:10, the end of the grace period, since Nov 12, 2026 - WorkSchedule.lateMinutes; an admin "Late" on a
    // Time In within the grace period is simply "Late")
    else if (label === 'Late' || status === 'late') { const late = WS && ymd ? (WS.lateMinutes || WS.minutesLate)(ymd, Math.floor(inMin / 60), inMin % 60) : Math.max(0, inMin - start); inWord = late > 0 ? length(late) + ' late' : 'Late'; inTone = 'late'; }
    else if (status === 'present') { inWord = 'On time'; inTone = 'good'; }
    if (inMin != null && adjusted('in')) inWord = (inWord ? inWord + ' · ' : '') + 'Adjusted';

    let outWord = '', outTone = '';
    if (outMin == null) { outWord = isToday ? 'Not yet' : 'Not recorded'; outTone = 'quiet'; }
    else if (outMin < end) { outWord = length(end - outMin) + ' early'; outTone = 'late'; }
    else { outWord = 'Shift complete'; outTone = 'good'; }
    if (outMin != null && adjusted('out')) outWord += ' · Adjusted';

    // the shift bar: the shift from start to end, stretched when a time falls outside it
    const from = Math.min(start, inMin ?? start, outMin ?? start), to = Math.max(end, outMin ?? end, inMin ?? end);
    const pct = (mins) => (Math.min(Math.max(mins, from), to) - from) / Math.max(1, to - from) * 100;
    const at = (mins) => pct(mins).toFixed(2) + '%';
    // (a mark's time leans to the inside of the bar; the two close together, Out's goes under it)
    const side = (mins) => (pct(mins) < 50 ? 'start' : 'end');
    const close = inMin != null && outMin != null && Math.abs(pct(outMin) - pct(inMin)) < 40;
    const endLabel = (mins) => { const p = pct(mins); return p < 12 ? 'left:0' : p > 88 ? 'right:0' : 'left:' + at(mins) + ';transform:translateX(-50%)'; };
    const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
    const fillTo = outMin ?? (isToday && inMin != null ? Math.max(inMin, Math.min(nowMin, to)) : null);
    const worked = inMin != null && outMin != null && outMin > inMin ? outMin - inMin : null;
    const top = worked != null ? '<span class="adp-shift-worked">' + ICON.clock + 'At work <b>' + length(worked) + '</b></span>'
      : inMin != null && outMin == null && isToday ? '<span class="adp-shift-worked is-live"><i aria-hidden="true"></i>At work now</span>' : '';
    const empty = inMin == null && outMin == null;
    const emptyWord = fact('restholiday') ? fact('restholiday') + ' - no work' : fact('saturday') ? fact('saturday') : fact('holiday') ? fact('holiday') + ' - no Time In needed' : status === 'leave' || status === 'halfday' ? 'On leave this day' : status === 'absent' ? 'No Time In or Time Out this day'
      : status === 'no-work' ? 'Rest day - no work scheduled' : isToday ? 'No Time In yet today' : 'Nothing recorded this day';
    const bar = '<div class="adp-shift">'
      + '<div class="adp-shift-top"><span class="adp-shift-label">Shift <b>' + clock(start) + ' – ' + clock(end) + '</b></span>' + top + '</div>'
      + '<div class="adp-bar' + (empty ? ' is-empty' : '') + (close ? ' is-close' : '') + '" aria-hidden="true">'
      + '<span class="adp-tick" style="left:' + at(start) + '"></span><span class="adp-tick" style="left:' + at(end) + '"></span>'
      + (inMin != null && fillTo != null && fillTo > inMin ? '<span class="adp-fill' + (outMin == null ? ' is-live' : '') + '" style="left:' + at(inMin) + ';right:calc(100% - ' + at(fillTo) + ')"></span>' : '')
      + (inMin != null ? '<span class="adp-mark" data-kind="in" data-side="' + side(inMin) + '" style="left:' + at(inMin) + '"><b>In ' + show(inMin) + '</b></span>' : '')
      + (outMin != null ? '<span class="adp-mark" data-kind="out" data-side="' + (close ? 'end' : side(outMin)) + '" style="left:' + at(outMin) + '"><b>Out ' + show(outMin) + '</b></span>' : '')
      + (empty ? '<span class="adp-bar-empty">' + esc(emptyWord) + '</span>' : '')
      + '</div>'
      + '<div class="adp-shift-ends" aria-hidden="true"><span style="' + endLabel(start) + '">' + clock(start) + '</span><span style="' + endLabel(end) + '">' + clock(end) + '</span></div>'
      + '</div>';

    const tile = (kind, name, mins, word, wordTone) => '<div class="adp-time" data-kind="' + kind + '"><span class="adp-time-icon">' + ICON[kind] + '</span>'
      + '<span class="adp-time-label">' + name + '</span><strong>' + show(mins) + '</strong>'
      + (word ? '<span class="adp-time-word" data-tone="' + wordTone + '">' + esc(word) + '</span>' : '') + '</div>';
    // the overtime: its own row under the two times - the hours big, whether the admin approved it as a coloured pill (it
    // was the Time Out tile's word and was cut off; owner 2026-11-10, pictures of the photos' "In · 8:07 AM" / "Out · 11:49 AM" labels and of the Time Out tile's cut-off "Overtime · 1 hr · approve...": "removed this on the mobile version of it, also the overtime make it more see move it somewhere else")
    const otRow = facts.querySelector('.detail-row[data-fact="overtime"]'), otState = otRow ? otRow.dataset.ot || '' : '', otHours = otRow ? Number(otRow.dataset.otHours) : NaN;
    const otLine = otRow ? '<div class="adp-ot" data-state="' + esc(otState) + '"><span class="adp-ot-icon">' + ICON.overtime + '</span>'
      + '<span class="adp-ot-text"><span class="adp-ot-label">Overtime</span><strong>' + (otHours > 0 ? esc(otHours + (otHours === 1 ? ' hr' : ' hrs')) : '—') + '</strong></span>'
      + '<span class="adp-ot-state">' + esc({ approved: 'Approved', pending: 'Waiting for the admin', declined: 'Not approved' }[otState] || overtime) + '</span></div>' : '';
    const note = (name, text, by) => text ? '<p class="adp-note">' + ICON.info + '<span><b>' + name + ' changed by ' + esc(by) + '</b> · ' + esc(text) + '</span></p>' : '';

    const shot = (kind, name, mins, src) => src
      ? '<button type="button" class="adp-photo" data-kind="' + kind + '" data-src="' + esc(src) + '" data-caption="' + esc(name + ' · ' + show(mins)) + '" aria-label="See the ' + name + ' photo full size">'
        + '<img src="' + esc(src) + '" alt="" /></button>'
      : '<div class="adp-photo is-empty" data-kind="' + kind + '">' + ICON.camera + '<small>No ' + name + ' photo</small></div>';

    // A leave day, a holiday or a Saturday with nothing recorded: only its status card, as on computers - no shift bar and
    // no Time In / Time Out tiles, not even today (owner 2026-11-10, pictures of the phone window's "Not yet" Time In / Time Out tiles on a leave day and of the status card: "in the mobile version if the employee is leave there's no time in and out on it only like this one")
    const satRowP = facts.querySelector('.detail-row[data-fact="saturday"]'), satKindP = satRowP ? satRowP.dataset.sat : '';
    const leaveType = fact('leave') || fact('status');
    const dayCardNow = !empty ? '' : fact('holiday') ? dayCard('holiday', 'holiday', 'Holiday', fact('holiday'), 'No Time In needed')
      : fact('restholiday') ? dayCard('holiday', 'holiday', 'Holiday', fact('restholiday'), 'No work')
      : satKindP ? dayCard('saturday', 'paid', 'Saturday', ...dayCardSplit(fact('saturday')))
      : status === 'leave' ? (/without pay/i.test(leaveType) ? dayCard('leave', 'lwop', 'On leave', 'Leave Without Pay', 'Not paid') : dayCard('leave', 'leave', 'On leave', leaveType, 'No Time In needed'))
      : '';
    const wrap = document.createElement('div');
    wrap.className = 'adp';
    if (dayCardNow) { wrap.innerHTML = dayCardNow; wrap.dataset.oneCard = ''; body.prepend(wrap); enter(wrap); return; }
    // (a day with nothing recorded is the bar's one line - and today the two tiles still to fill; no empty photo boxes)
    const photos = photo(cards[0]) || photo(cards[1]) || !empty;
    wrap.innerHTML = bar
      + (!empty || isToday ? '<div class="adp-times">' + tile('in', 'Time In', inMin, inWord, inTone) + tile('out', 'Time Out', outMin, outWord, outTone) + '</div>' : '')
      + otLine
      + note('Time In', adjusted('in'), adjustedBy('in')) + note('Time Out', adjusted('out'), adjustedBy('out'))
      + (photos ? '<div class="adp-photos-head">Photos</div>'
        + '<div class="adp-photos">' + shot('in', 'Time In', inMin, photo(cards[0])) + shot('out', 'Time Out', outMin, photo(cards[1])) + '</div>' : '');
    body.prepend(wrap);
    enter(wrap);
  }

  // the day's status card (the same as attendance-day-web.js; styles in day-photo-reason.css)
  const DAY_CARD_ICON = {
    rest: '<path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a7 7 0 0 0 11 11Z"/>',
    paid: '<rect x="3" y="4.5" width="18" height="16.5" rx="2.5"/><path d="M16 2.5v4M8 2.5v4M3 9.5h18"/><path d="m9 15 2 2 4-4"/>',
    leave: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    lwop: '<circle cx="12" cy="12" r="9"/><path d="M9.5 8.5h3.2a2.3 2.3 0 0 1 0 4.6H9.5V8.5Zm0 4.6v3.4M8 10.6h7.5"/><path d="m4.5 19.5 15-15"/>',
    holiday: '<path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5"/>'
  };
  const dayCard = (why, tone, kind, title, sub) => '<div class="day-card" data-why="' + why + '" data-tone="' + tone + '"><span class="day-card-ico" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + DAY_CARD_ICON[tone] + '</svg></span>'
    + '<span class="day-card-text"><small>' + esc(kind) + '</small><b>' + esc(title) + '</b>' + (sub ? '<em>' + esc(sub) + '</em>' : '') + '</span></div>';
  // "Not paid · Absent Fri, Nov 6 · not approved" -> ["Not paid", "Absent Fri, Nov 6 · not approved"] (the reason with a capital)
  const dayCardSplit = (text) => { const i = String(text).indexOf(' · '), head = i < 0 ? String(text) : String(text).slice(0, i), rest = i < 0 ? '' : String(text).slice(i + 3); return [head, rest ? rest.charAt(0).toUpperCase() + rest.slice(1) : '']; };

  // a photo full size: a tap anywhere (or Back / Esc) closes it
  // With motion (owner 2026-11-11: "add also animation on the mobile version as well", after the computers' photo got
  // one): the photo lifts out of its tile - the tile stays empty while it is open - and grows to full size as the screen
  // darkens; closing, it shrinks back into its tile and the tile lands with a small bounce and a violet glow (as on
  // computers, attendance-day-web.js). Nothing moves for "reduce motion".
  body.addEventListener('click', (event) => {
    const button = event.target.closest('.adp-photo[data-src]');
    if (!button) return;
    const viewer = document.createElement('dialog');
    viewer.className = 'adp-viewer slides-down';
    viewer.setAttribute('aria-label', button.dataset.caption || 'Photo');
    viewer.innerHTML = '<img src="' + esc(button.dataset.src) + '" alt="' + esc(button.dataset.caption || 'Photo') + '" /><p>' + esc(button.dataset.caption || '') + '</p>'
      + '<button type="button" class="modal-close" aria-label="Close the photo">×</button>';
    document.body.append(viewer);
    const big = viewer.querySelector('img'), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const extras = () => [viewer.querySelector('p'), viewer.querySelector('.modal-close')];
    let closing = false;
    // the tile now (null when it is gone or off screen), and where the big photo starts / ends to sit exactly over it:
    // scaled to cover the tile and cut to its rounded box, as the tile shows it
    const tileRect = () => { if (!button.isConnected) return null; const r = button.getBoundingClientRect(); return r.width && r.height && r.bottom > 0 && r.top < innerHeight ? r : null; };
    const overTile = (r) => {
      const b = big.getBoundingClientRect(); if (!b.width || !b.height) return null;
      const s = Math.max(r.width / b.width, r.height / b.height);
      const ix = Math.max(0, (b.width - r.width / s) / 2), iy = Math.max(0, (b.height - r.height / s) / 2);
      return { transform: `translate(${Math.round(r.left + r.width / 2 - (b.left + b.width / 2))}px, ${Math.round(r.top + r.height / 2 - (b.top + b.height / 2))}px) scale(${s.toFixed(4)})`, clipPath: `inset(${iy.toFixed(1)}px ${ix.toFixed(1)}px round ${(18 / s).toFixed(1)}px)` };
    };
    const REST = { transform: 'translate(0px, 0px) scale(1)', clipPath: 'inset(0px 0px round 18px)' };
    const grow = () => {
      if (still || closing) return;
      const r = tileRect(), from = r && overTile(r);
      big.animate([from ? { ...from, opacity: .6 } : { transform: 'translate(0px, 0px) scale(.9)', clipPath: REST.clipPath, opacity: 0 }, { ...REST, opacity: 1 }], { duration: 380, easing: 'cubic-bezier(.2, .9, .25, 1)' });
      extras().forEach((part) => part.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 220, delay: 160, easing: 'ease-out', fill: 'backwards' }));
    };
    // (slid: pulled down - it goes on down from where the finger left it)
    const shut = (slid = false) => {
      if (closing || !viewer.open) return;
      closing = true;
      if (still) { viewer.close(); return; }
      viewer.style.pointerEvents = 'none';
      viewer.classList.add('is-closing');
      const r = slid ? null : tileRect(), to = r && overTile(r);
      const away = big.animate([{ ...REST, ...(slid ? { transform: big.style.transform } : {}), opacity: 1 }, slid ? { transform: `translate(0px, ${viewer.clientHeight}px) scale(1)`, clipPath: REST.clipPath, opacity: .4 } : to ? { ...to, opacity: .6 } : { transform: 'translate(0px, 0px) scale(.88)', clipPath: REST.clipPath, opacity: 0 }], { duration: 280, easing: 'cubic-bezier(.4, 0, .2, 1)', fill: 'forwards' });
      extras().forEach((part) => part.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, fill: 'forwards' }));
      away.finished.then(() => viewer.close(), () => viewer.close());
    };
    // slid down to close, no x (owner, 2026-12-21: "to close it only slide down"); a short or slow pull springs back
    const phone = matchMedia('(max-width: 700px)');
    let pull = null, pulled = false;
    viewer.addEventListener('pointerdown', (e) => {
      pulled = false;
      pull = phone.matches && !closing && e.isPrimary && !e.target.closest('button') ? { id: e.pointerId, y: e.clientY, time: Date.now(), distance: 0 } : null;
    });
    viewer.addEventListener('pointermove', (e) => {
      if (!pull || pull.id !== e.pointerId) return;
      const distance = Math.max(0, e.clientY - pull.y);
      if (!pulled && distance < 8) return;
      if (!pulled) { pulled = true; viewer.setPointerCapture(e.pointerId); }
      pull.distance = distance;
      big.style.transform = `translate(0px, ${distance}px) scale(1)`;
    });
    const letGo = (e) => {
      if (!pull || pull.id !== e.pointerId) return;
      const { distance, time } = pull; pull = null;
      if (!pulled) return;
      if (e.type === 'pointerup' && (distance > 100 || (distance > 30 && distance / Math.max(1, Date.now() - time) > .65))) { shut(true); return; }
      big.style.transform = '';
      if (!still) big.animate([{ transform: `translate(0px, ${distance}px) scale(1)` }, { transform: REST.transform }], { duration: 240, easing: 'cubic-bezier(.2, .8, .2, 1)' });
    };
    viewer.addEventListener('pointerup', letGo);
    viewer.addEventListener('pointercancel', letGo);
    viewer.addEventListener('click', (e) => { if (pulled) { pulled = false; return; } e.target.closest('.modal-close')?.classList.add('is-clicked'); shut(); });
    viewer.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); shut(); } });
    viewer.addEventListener('cancel', (e) => { e.preventDefault(); shut(); }); // (Back)
    viewer.addEventListener('close', () => {
      viewer.remove(); button.classList.remove('is-out'); button.focus({ preventScroll: true });
      if (!still) button.animate([
        { transform: 'scale(1)', opacity: .6, boxShadow: '0 0 0 0 rgba(124, 92, 246, .55)' },
        { transform: 'scale(1.06)', opacity: 1, boxShadow: '0 0 0 7px rgba(124, 92, 246, .28)', offset: .4 },
        { transform: 'scale(1)', opacity: 1, boxShadow: '0 0 0 12px rgba(124, 92, 246, 0)' }
      ], { duration: 520, easing: 'cubic-bezier(.2, .9, .25, 1)' });
    });
    viewer.showModal();
    if (!still) button.classList.add('is-out');
    if (big.complete && big.naturalWidth) grow(); else big.addEventListener('load', grow, { once: true });
  });

  // The motion (owner, 2026-12-10, part 4 of the phone Attendance overhaul: "A · Navy + glass", "Lively + success moment";
  // "Yes, do part 4"): as a day comes on screen - opened from the Calendar or from a list of days - the sheet springs up a
  // little past its place and settles (in place of the page's plain slide), the status pill pops, the bar fills from Time
  // In to Time Out as the two marks pop and the time at work counts up, and the cards under it rise one by one. Phones only;
  // nothing with reduced motion (attendance-day-phone.css has the look).
  const ease = 'cubic-bezier(.2, .8, .2, 1)';
  function enter(wrap) {
    if (!matchMedia('(max-width: 700px)').matches || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const card = modal.querySelector('.modal-card');
    // (only as the page shows the sheet - its slide is running - not when the same day is drawn again)
    const slides = card ? card.getAnimations().filter((anim) => !(anim instanceof CSSTransition) && anim.playState === 'running') : [];
    if (!slides.length) return;
    slides.forEach((anim) => anim.cancel());
    card.animate([
      { translate: '0 100%', easing: 'cubic-bezier(.2, .8, .3, 1)' },
      { translate: '0 -6px', offset: .68, easing: 'ease-in-out' },
      { translate: '0 0' }
    ], { duration: 560 });
    const rise = (el, delay, from = 14) => el?.animate([{ opacity: 0, translate: '0 ' + from + 'px' }, { opacity: 1, translate: '0 0' }], { duration: 420, delay, easing: ease, fill: 'backwards' });
    const pop = (el, delay) => el?.animate([{ opacity: 0, scale: '.4' }, { opacity: 1, scale: '1.15', offset: .6 }, { opacity: 1, scale: '1' }], { duration: 440, delay, easing: ease, fill: 'backwards' });
    const t0 = 140;
    pop(modal.querySelector('.modal-header .adp-badge'), t0 + 80);
    const shift = wrap.querySelector(':scope > .adp-shift');
    let next = t0 + 240;
    if (shift) {
      rise(shift.querySelector('.adp-shift-top'), t0, 8);
      const FILL = 720, from = t0 + 260;
      const fill = shift.querySelector('.adp-fill'), markIn = shift.querySelector('.adp-mark[data-kind=in]'), markOut = shift.querySelector('.adp-mark[data-kind=out]');
      pop(markIn, from - 80);
      fill?.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: FILL, delay: from, easing: 'cubic-bezier(.65, 0, .35, 1)', fill: 'backwards' });
      pop(markOut, fill ? from + FILL - 140 : from);
      rise(shift.querySelector('.adp-shift-ends'), from, 6);
      rise(shift.querySelector('.adp-bar.is-empty'), t0 + 120, 8);
      // the time at work counts up with the bar ("10 hr 49 min")
      const worked = shift.querySelector('.adp-shift-worked:not(.is-live) b');
      const parts = worked ? /(?:(\d+) hr)?\s*(?:(\d+) min)?/.exec(worked.textContent) : null;
      const total = parts ? Number(parts[1] || 0) * 60 + Number(parts[2] || 0) : 0;
      if (worked && total > 0) {
        const final = worked.textContent;
        let begin = null;
        const step = (now) => {
          if (!worked.isConnected) return;
          if (begin === null) begin = now + from;
          const k = Math.min(1, Math.max(0, (now - begin) / FILL)), eased = k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
          worked.textContent = k >= 1 ? final : length(Math.round(total * eased));
          if (k < 1) requestAnimationFrame(step);
        };
        worked.textContent = length(0);
        requestAnimationFrame(step);
      }
      next = t0 + 300;
    }
    // the cards under it, one by one (the two times each on its own)
    [...wrap.children].filter((part) => part !== shift).flatMap((part) => (part.classList.contains('adp-times') ? [...part.children] : [part]))
      .forEach((part, i) => rise(part, next + Math.min(i, 6) * 70, 18));
    pop(wrap.querySelector(':scope > .day-card .day-card-ico'), next + 120);
  }

  new MutationObserver(build).observe(body, { childList: true });
  build();
})();
