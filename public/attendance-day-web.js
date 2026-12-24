// Attendance → a day's window on computers: the day summary and a timeline (owner asked 2026-10-22, with a picture of
// the "Attendance Detail" window: "redesign it to make it modern and professional look of it and make it easy to
// understand"; chose "Day summary + timeline"). employee-attendance-module.js fills the window as before; this reads
// what it wrote and adds: the long date as the title, the status as a coloured pill, then Time In and Time Out as a
// timeline - each time with its photo beside it and "Adjusted by HR" under the time it changed - and overtime as one
// line at the foot. attendance-day-web.css shows this on computers and hides the old boxes; phones keep theirs.
(() => {
  const modal = document.getElementById('attendanceDetailModal');
  const body = document.getElementById('attendanceModalBody');
  const title = document.getElementById('attendanceModalTitle');
  if (!modal || !body || !title) return;
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const TONES = { present: 'good', late: 'late', absent: 'absent', leave: 'leave', halfday: 'half', undertime: 'under' };
  const CAMERA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8h3l2-2.5h8L18 8h3v11H3z"/><circle cx="12" cy="13" r="3.5"/></svg>';
  const INFO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>';

  // why: no photo because of a leave or a holiday (owner 2026-11-10: "when on leave or holiday add on the picture leave or
  // holiday") - { kind: 'leave' | 'holiday', text, sub } - its box says so (day-photo-reason.css); otherwise "No photo"
  // The day's one line as a status card (owner 2026-11-10, a picture of the line "Saturday · Not paid · Absent Fri, Nov 6 · not approved": "can you redesign this part make it more modern and professional look of it"; chose "Status card"): a coloured left bar and icon tile,
  // the kind of day (SATURDAY / ON LEAVE / HOLIDAY), the result big and the reason under it - day-photo-reason.css.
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

  // (by: who adjusted it, by name - owner, 2026-11-11: not "HR"; the module's row carries it, data-adjusted-by - shot(), below)

  // ----- the navy day header and the photo cards (owner, 2026-12-10, a picture of this window: "this one as well"; chose
  // "A · Navy day header" and "Lively", in 2 parts: 1 this look, 2 the motion) -----
  // Under the date and the pill, in the navy top: three glass tiles - Time In (On time / 14m late), Time Out (Shift done /
  // Early out), Hours (from the Time In to the Time Out) - and the day's shift as a bar from its start to its end, filled
  // from the Time In to the Time Out. The body: the two photos as cards side by side, the time on each (a photo still
  // opens full screen to zoom); a missing one says why. Days shown as one card (holiday, leave, Saturday) keep that card
  // and have no tiles; so do days with neither time. attendance-day-web.css shows it on computers; phones keep theirs.
  const recorded = (v) => !!v && v !== '—';
  const minutesOf = (text) => {
    const m = String(text || '').match(/(\d{1,2}):(\d{2})\s*([AP]M)?/i);
    if (!m) return null;
    const h = m[3] ? Number(m[1]) % 12 + (/p/i.test(m[3]) ? 12 : 0) : Number(m[1]);
    return h * 60 + Number(m[2]);
  };
  const clockOf = (mins) => (Math.floor(mins / 60) % 12 || 12) + ':' + String(mins % 60).padStart(2, '0') + ' ' + (mins < 720 ? 'AM' : 'PM');
  const plain = (text) => String(text || '').replace(/^0(\d:)/, '$1'); // "07:30 AM" -> "7:30 AM"
  const span = (mins) => (mins >= 60 ? Math.floor(mins / 60) + 'h ' : '') + (mins % 60) + 'm';
  const tile = (kind, label, value, sub, tone) => '<span class="ad-tile" data-kind="' + kind + '"' + (value ? '' : ' data-empty') + '><small>' + label + '</small><b>' + esc(value || '—') + '</b>' +
    (sub ? '<em' + (tone ? ' data-tone="' + tone + '"' : '') + '>' + esc(sub) + '</em>' : '') + '</span>';
  function summary(ymd, status, inText, outText, changed) {
    const WS = window.WorkSchedule, rule = WS && ymd ? WS.rulesFor(ymd) : {};
    const a = recorded(inText) ? minutesOf(inText) : null, b = recorded(outText) ? minutesOf(outText) : null;
    if (a == null && b == null) return '';
    const start = minutesOf(rule.shiftStart), end = minutesOf(rule.shiftEnd), today = !!WS && ymd === WS.localYmd(new Date());
    let inSub = '', inTone = '', outSub = '', outTone = '';
    if (a != null && status === 'present') { inSub = 'On time'; inTone = 'good'; }
    else if (a != null && status === 'late') { const late = WS ? WS.lateMinutes(ymd, Math.floor(a / 60), a % 60) : 0; inSub = late ? span(late) + ' late' : 'Late'; inTone = 'late'; }
    // ("Early out" only when the day's status says so - Undertime, Half day - so the tile never disagrees with the pill)
    if (b != null && end != null && b < end && (status === 'undertime' || status === 'halfday')) { outSub = 'Early out · ' + span(end - b); outTone = 'late'; }
    else if (b != null && end != null && b >= end) { outSub = 'Shift done'; outTone = 'good'; }
    else if (b == null && today) outSub = 'Not yet';
    // (a time the admin changed: "Adjusted" on its tile when nothing else is said there; the note is under its photo)
    if (a != null && !inSub && changed.in) { inSub = 'Adjusted'; inTone = 'info'; }
    if (b != null && !outSub && changed.out) { outSub = 'Adjusted'; outTone = 'info'; }
    const tiles = '<div class="ad-tiles">' + tile('in', 'Time In', a == null ? '' : clockOf(a), inSub, inTone) + tile('out', 'Time Out', b == null ? '' : clockOf(b), outSub, outTone) +
      tile('hours', 'Hours', a != null && b != null && b > a ? span(b - a) : '', a != null && b != null && b > a ? 'In to Out' : '') + '</div>';
    if (start == null || end == null || end <= start) return tiles;
    const pct = (m) => Math.min(100, Math.max(0, (m - start) / (end - start) * 100)).toFixed(2) + '%';
    const late = status === 'late' || status === 'halfday' || status === 'undertime';
    const bar = '<div class="ad-shift" role="img" aria-label="Shift ' + clockOf(start) + ' to ' + clockOf(end) + '. Time In ' + (a == null ? 'not recorded' : clockOf(a)) + '. Time Out ' + (b == null ? 'not recorded' : clockOf(b)) + '.">' +
      '<span>' + clockOf(start) + '</span><span class="ad-track" data-in="' + (a != null) + '" data-out="' + (b != null) + '" data-fill="' + (a != null && b != null) + '"' + (late ? ' data-late' : '') +
      ' style="--from: ' + pct(a ?? start) + '; --to: ' + pct(b ?? a ?? start) + '; --in: ' + pct(a ?? start) + '; --out: ' + pct(b ?? end) + '"><span class="ad-fill"></span><i class="ad-mark" data-kind="in"></i><i class="ad-mark" data-kind="out"></i></span>' +
      '<span>' + clockOf(end) + '</span></div>';
    return tiles + bar;
  }
  function shot(kind, label, time, note, photo, why, by, today) {
    const has = recorded(time);
    const empty = (text) => '<span class="ad-photo is-empty">' + CAMERA + '<small>' + text + '</small></span>';
    return '<li class="ad-shot" data-kind="' + kind + '" data-state="' + (has ? 'done' : 'none') + '"><div class="ad-shot-pic">' +
      (photo ? '<img class="ad-photo" src="' + esc(photo) + '" alt="' + label + ' photo" data-photo-view role="button" tabindex="0" title="Click to zoom" />'
        : why ? '<span class="ad-photo is-empty" data-why="' + why.kind + '">' + CAMERA + '<small>' + esc(why.text) + (why.sub ? '<em>' + esc(why.sub) + '</em>' : '') + '</small></span>'
        : empty(has ? 'No photo' : today && kind === 'out' ? 'Not yet' : 'Not recorded')) +
      '<span class="ad-shot-tag"><i aria-hidden="true"></i><b>' + label + '</b>' + (has ? '<span>' + esc(plain(time)) + '</span>' : '') + '</span></div>' +
      (note ? '<p class="ad-note">' + INFO + '<span><b>Adjusted by ' + esc(by || 'your admin') + '</b> · ' + esc(note) + '</span></p>' : '') + '</li>';
  }

  function build() {
    const facts = body.querySelector('.attendance-detail-facts');
    const head = modal.querySelector('.modal-header > div');
    if (body.querySelector('.ad-day')) return; // (already drawn for this day)
    modal.querySelector('.ad-status')?.remove();
    modal.querySelector('.ad-sum')?.remove();
    if (!facts) return;
    const fact = (name) => (facts.querySelector('.detail-row[data-fact="' + name + '"] span')?.textContent || '').trim();
    const adjusted = (kind) => (facts.querySelector('.detail-row[data-adjusted="' + kind + '"] span')?.textContent || '').trim();
    const adjustedBy = (kind) => facts.querySelector('.detail-row[data-adjusted="' + kind + '"]')?.dataset.adjustedBy || '';
    const cards = [...body.querySelectorAll('.attendance-photo-card')];
    const photo = (card) => card?.querySelector('img')?.getAttribute('src') || '';
    // the title: "Wednesday, Oct 8" (the year too when it is not this year)
    const ymd = facts.dataset.ymd || '', day = ymd ? new Date(ymd + 'T12:00:00') : null;
    const long = day && !Number.isNaN(day.getTime())
      ? day.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', ...(day.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) })
      : fact('date');
    const t = document.createElement('span'); t.className = 'ad-title'; t.textContent = long; title.append(t);
    // the status as a pill beside it
    const status = modal.dataset.detailStatus || 'none', label = fact('status') || 'No record';
    const pill = document.createElement('span'); pill.className = 'ad-status';
    const satRow = facts.querySelector('.detail-row[data-fact="saturday"]'), satKind = satRow ? satRow.dataset.sat : '';
    pill.dataset.tone = satKind ? 'good' : label === 'No time in' ? 'late' : TONES[status] || 'none';
    pill.textContent = label;
    head?.append(pill);
    // the day: Time In, Time Out, then overtime
    const overtime = fact('overtime'), holiday = fact('holiday');
    const why = status === 'leave' ? { kind: 'leave', text: label, sub: /without pay/i.test(label) ? 'Not paid' : '' } : null;
    const wrap = document.createElement('div'); wrap.className = 'ad-day';
    // (a holiday that reads Present has nothing to show but the holiday, owner 2026-11-03; a leave day with no Time In or
    // Time Out the same - its kind of leave, owner 2026-11-10, a picture of the holiday window's one line: "can you do like this one" - chose "Leave days like this")
    const leaveType = fact('leave') || label;
    const leaveLine = status === 'leave' && !recorded(fact('in')) && !recorded(fact('out'))
      ? (/without pay/i.test(leaveType) ? dayCard('leave', 'lwop', 'On leave', 'Leave Without Pay', 'Not paid') : dayCard('leave', 'leave', 'On leave', leaveType, 'No Time In needed')) : '';
    // (a paid Saturday with nothing recorded: one line too - "Paid", "Rest day" (every one paid in full since 2026-12-09); owner 2026-11-10: "can you do it also on the sat the subject to approval if paid make it paid if not make it not paid")
    const satLine = satKind ? dayCard('saturday', 'paid', 'Saturday', ...dayCardSplit(fact('saturday'))) : '';
    // (a holiday on a rest day: the holiday's card, "No work"; owner 2026-11-10, a picture of Sunday Nov 1's window: "holiday of nov 1 make it like the same on the nov 2 but insert it no work")
    const restHoliday = fact('restholiday'), restLine = restHoliday ? dayCard('holiday', 'holiday', 'Holiday', restHoliday, 'No work') : '';
    wrap.innerHTML = holiday ? dayCard('holiday', 'holiday', 'Holiday', holiday, 'No Time In needed') : restLine ? restLine : satLine ? satLine : leaveLine ? leaveLine + (overtime ? '<div class="ad-foot"><span>Overtime</span><strong>' + esc(overtime) + '</strong></div>' : '') : '<ol class="ad-shots">' + shot('in', 'Time In', fact('in'), adjusted('in'), photo(cards[0]), why, adjustedBy('in')) + shot('out', 'Time Out', fact('out'), adjusted('out'), photo(cards[1]), why, adjustedBy('out'), !!window.WorkSchedule && ymd === window.WorkSchedule.localYmd(new Date())) + '</ol>' +
      (overtime ? '<div class="ad-foot"><span>Overtime</span><strong>' + esc(overtime) + '</strong></div>' : '');
    body.prepend(wrap);
    // (the navy top's tiles and shift bar: only on a day shown with its two photos)
    const sum = wrap.querySelector('.ad-shots') ? summary(ymd, status, fact('in'), fact('out'), { in: !!adjusted('in'), out: !!adjusted('out') }) : '';
    if (sum) { const box = document.createElement('div'); box.className = 'ad-sum'; box.innerHTML = sum; modal.querySelector('.modal-header')?.append(box); }
  }
  // A Time In / Time Out photo opens full screen to zoom, as the admin's day window does (owner 2026-11-11, a picture of
  // this window: "in the employee make the picture clickable and then zoom just like on the admin") - app.js
  // openPhotoViewer, the picture grows out of the small one; Esc closes the photo first, then the window.
  // With more motion (owner 2026-11-11: "add a animation when clicking it and closing it"): the small photo lifts out of
  // its place - its spot stays empty while the big one is open, so the big one is the photo itself - and when the big one
  // has shrunk back into it, it lands with a small bounce and a violet glow. Nothing moves for "reduce motion".
  const openDayPhoto = (img) => {
    if (!img || !window.openPhotoViewer) return;
    window.openPhotoViewer(img.currentSrc || img.src, img.alt + (title.querySelector('.ad-title') ? ' · ' + title.querySelector('.ad-title').textContent : ''), img);
    const viewer = [...document.querySelectorAll('dialog.photo-viewer[open]')].pop();
    if (!viewer || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    img.classList.add('is-out');
    viewer.addEventListener('close', () => {
      img.classList.remove('is-out');
      img.animate([
        { transform: 'scale(1)', opacity: .35, boxShadow: '0 0 0 0 rgba(124, 92, 246, .55)' },
        { transform: 'scale(1.07)', opacity: 1, boxShadow: '0 0 0 7px rgba(124, 92, 246, .28)', offset: .4 },
        { transform: 'scale(1)', opacity: 1, boxShadow: '0 0 0 12px rgba(124, 92, 246, 0)' }
      ], { duration: 520, easing: 'cubic-bezier(.2, .9, .25, 1)' });
    }, { once: true });
  };
  body.addEventListener('click', (event) => openDayPhoto(event.target.closest('.ad-photo[data-photo-view]')));
  body.addEventListener('keydown', (event) => {
    if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('.ad-photo[data-photo-view]')) { event.preventDefault(); openDayPhoto(event.target); }
  });
  // ----- the motion (part 2 of the navy day header, "Lively"; owner, 2026-12-10) -----
  // As the window opens: it rises in (in place of the page's short lift), the date follows, the pill pops, the three
  // tiles rise one by one, the shift bar fills from the Time In with its marks popping, the two photo cards rise one
  // after the other and the overtime line last. A day shown as one card has that card rise. Only when the window opens
  // (not when it is redrawn while open), only on computers, and nothing moves with reduce motion.
  const web = matchMedia('(min-width: 701px)'), still = matchMedia('(prefers-reduced-motion: reduce)');
  const play = (el, frames, opts) => el && el.animate(frames, { easing: 'cubic-bezier(.2, .8, .2, 1)', fill: 'backwards', ...opts });
  const rise = (el, delay, y, duration) => play(el, [{ opacity: 0, translate: '0 ' + y + 'px' }, { opacity: 1, translate: '0 0' }], { delay, duration });
  const pop = (el, delay, duration = 460) => play(el, [{ opacity: 0, scale: '.6' }, { opacity: 1, scale: '1.12', offset: .6 }, { opacity: 1, scale: '1' }], { delay, duration });
  function enter() {
    if (!web.matches || still.matches || modal.style.display === 'none') return;
    const card = modal.querySelector('.modal-card'), head = modal.querySelector('.modal-header');
    if (!card || !head) return;
    card.getAnimations().forEach((anim) => { if (!(anim instanceof CSSTransition)) anim.cancel(); });
    play(card, [{ opacity: 0, translate: '0 28px', scale: '.96' }, { opacity: 1, translate: '0 0', scale: '1' }], { duration: 480 });
    rise(title, 90, 10, 420);
    pop(head.querySelector('.ad-status'), 260);
    play(modal.querySelector('#closeAttendanceModal'), [{ opacity: 0 }, { opacity: 1 }], { delay: 220, duration: 300 });
    head.querySelectorAll('.ad-tile').forEach((el, i) => rise(el, 180 + i * 80, 14, 460));
    const track = head.querySelector('.ad-track');
    if (track) {
      rise(head.querySelector('.ad-shift'), 400, 8, 420);
      const filled = track.dataset.fill === 'true';
      if (filled) play(track.querySelector('.ad-fill'), [{ scale: '0 1' }, { scale: '1 1' }], { delay: 520, duration: 820, easing: 'cubic-bezier(.22, 1, .36, 1)' });
      if (track.dataset.in === 'true') pop(track.querySelector('.ad-mark[data-kind="in"]'), 480);
      if (track.dataset.out === 'true') pop(track.querySelector('.ad-mark[data-kind="out"]'), filled ? 1180 : 560);
    }
    body.querySelectorAll('.ad-shot').forEach((el, i) => rise(el, 300 + i * 100, 18, 520));
    rise(body.querySelector('.ad-day > .day-card'), 220, 14, 480);
    rise(body.querySelector('.ad-foot'), 520, 10, 420);
  }
  // (the page fills the window and opens it in one go; build() has drawn it by the next frame, so the motion starts there)
  let shown = false;
  new MutationObserver(() => {
    const now = modal.style.display !== 'none' && !modal.hidden;
    if (now && !shown) requestAnimationFrame(enter);
    shown = now;
  }).observe(modal, { attributes: true, attributeFilter: ['style', 'hidden'] });
  new MutationObserver(build).observe(body, { childList: true });
  build();
})();
