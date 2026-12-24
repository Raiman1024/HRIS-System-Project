// Attendance → Time In / Out on computers: the camera card with the Time In | Time Out switch and a live clock in its
// head, and beside it your photo, name and today as a timeline (owner asked 2026-10-22: "redesign this to look more
// modern and professional", chose "Camera + today timeline"). The switch moves into the camera card on computers and
// back above it on phones; the timeline reads today's records itself (the first Time In and the last Time Out, as
// app.js shows them) and is drawn again whenever app.js redraws today's photos. attendance-time-web.css; phones keep
// their layout.
(() => {
  const form = document.getElementById('attendanceTimeForm');
  const modeSwitch = document.getElementById('timeModeSwitch');
  const head = document.querySelector('.capture-layout .at-head');
  const layout = document.querySelector('.capture-layout');
  if (!form || !modeSwitch || !head || !layout) return;
  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // the switch: in the camera card's head on computers, above the layout on phones
  const web = window.matchMedia('(min-width: 701px)');
  const place = () => { if (web.matches) { if (modeSwitch.parentNode !== head) head.prepend(modeSwitch); } else if (modeSwitch.nextElementSibling !== layout) layout.before(modeSwitch); };
  place();
  web.addEventListener('change', place);

  // ----- computers: the navy shift header (owner, 2026-12-10, a picture of this tab: "can you overhaul the design of
  // this make it modern and professional look and every time the employee used it, it has a impact to it"; chose
  // "A · Navy shift header" and "Lively + success moment", in 4 parts: 1 this header, 2 the camera card, 3 today's
  // photos and the week, 4 the motion). Above the camera: the live clock, today in words (not timed in yet, on the
  // clock since 7:52 AM, done for today...) and today's shift as a bar from its start to its end, filled from the Time In
  // to the Time Out or to now. attendance-time-web.css shows it on computers only; draw() below fills it. -----
  const hero = document.createElement('section');
  hero.className = 'at-hero';
  hero.dataset.attendanceTab = 'time';
  hero.setAttribute('aria-label', 'Today');
  hero.innerHTML = '<div class="ath-in">'
    + '<div class="ath-now"><span class="ath-eyebrow"></span><strong class="ath-clock"><span class="ath-hm">--:--</span><span class="ath-sec"></span><span class="ath-ap"></span></strong></div>'
    + '<div class="ath-status"><span class="ath-badge" hidden><i aria-hidden="true"></i><span></span></span><b class="ath-title">Checking today…</b><span class="ath-note"></span></div>'
    + '<div class="ath-shift"><div class="ath-shift-head"><span>Today\'s shift</span><b class="ath-range"></b></div>'
    + '<div class="ath-track" aria-hidden="true"><span class="ath-fill"></span><span class="ath-mark" data-kind="in"></span><span class="ath-mark" data-kind="out"></span><span class="ath-dot"></span></div>'
    + '<div class="ath-ends"><span class="ath-end-in"></span><span class="ath-end-out"></span></div></div>'
    + '</div>';
  // (phones, 2026-12-10, part 5 of the phone overhaul: above the Time In | Time Out switch, which is its foot there -
  // attendance-time-phone.css; on computers the switch is in the camera card)
  (web.matches ? layout : modeSwitch).before(hero);
  let heroDay = null; // (today's Time In and Time Out as draw() last read them)
  // (part 4, motion: the Time In or Time Out just saved, for its moment; when the tab last came on screen, and which of
  // its parts have risen in since - the photo cards and the week arrive with the records, a moment later)
  let justSaved = null;
  let arrivedAt = -1e9, barPlayed = true, stepsPlayed = true, weekPlayed = true;
  // (the photo window's saved check stays a moment after a save - its part 2, below: what moves behind it waits for it)
  let leavingUntil = 0;
  const afterLeave = (fn) => { const wait = leavingUntil - performance.now(); if (wait > 0) setTimeout(fn, wait); else fn(); };

  // ----- computers: the camera as a viewfinder (part 2 of the same request): over the preview a LIVE chip, which photo
  // this is (Time In or Time Out) with the time, an oval to put the face in and a line saying so; while the camera is
  // not on, a panel in its place saying so, with the camera's own note from app.js (that note then leaves the line
  // under the button, kept for screen readers). Only looks: app.js still runs the camera and the capture. -----
  const preview = form.querySelector('.camera-shell-preview');
  const video = $('attendanceVideo');
  const note = $('attendanceMessage');
  const finder = document.createElement('div');
  finder.className = 'at-finder';
  finder.setAttribute('aria-hidden', 'true');
  finder.innerHTML = '<span class="atf-oval"></span>'
    + '<span class="atf-live"><i></i>Live</span>'
    + '<span class="atf-mode"><b></b><span class="atf-time"></span></span>'
    + '<span class="atf-hint">Center your face in the oval</span>'
    + '<span class="atf-off"><span class="atf-off-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8h3l2-2.5h8L18 8h3v11H3z"/><circle cx="12" cy="13" r="3.5"/></svg></span><b class="atf-off-title"></b><span class="atf-off-note"></span></span>';
  if (preview) preview.append(finder);
  const camState = () => {
    if (!preview) return;
    const live = !!video && !!video.srcObject && video.readyState >= 2 && !video.paused && !video.ended;
    preview.dataset.cam = live ? 'live' : 'off';
    const problem = note && note.dataset.camera ? note.textContent.trim() : '';
    finder.querySelector('.atf-off-title').textContent = problem ? 'The camera is off' : 'Starting the camera…';
    finder.querySelector('.atf-off-note').textContent = problem || 'If your browser asks, allow the camera for this site.';
  };
  if (video) ['playing', 'pause', 'emptied', 'loadeddata', 'ended'].forEach((type) => video.addEventListener(type, camState));
  if (note) new MutationObserver(camState).observe(note, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['data-camera'] });
  const modeShown = () => {
    const out = (modeSwitch.querySelector('[aria-pressed="true"]') || {}).dataset?.mode === 'out';
    finder.dataset.mode = out ? 'out' : 'in';
    finder.querySelector('.atf-mode b').textContent = out ? 'Time Out' : 'Time In';
  };
  new MutationObserver(modeShown).observe(modeSwitch, { subtree: true, attributes: true, attributeFilter: ['aria-pressed'] });
  camState();
  modeShown();

  // the live clock
  let shownMinute = -1;
  const tick = () => {
    const now = new Date();
    if ($('atClock')) $('atClock').textContent = now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit' });
    if ($('atDate')) $('atDate').textContent = now.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
    const [hms, ap] = now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit' }).split(' ');
    hero.querySelector('.ath-hm').textContent = hms.slice(0, -3);
    hero.querySelector('.ath-sec').textContent = hms.slice(-3);
    hero.querySelector('.ath-ap').textContent = ap || '';
    hero.querySelector('.ath-eyebrow').textContent = 'Today · ' + now.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
    finder.querySelector('.atf-time').textContent = now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    // (the words and the bar move on with each minute)
    if (now.getMinutes() !== shownMinute) { shownMinute = now.getMinutes(); if (heroDay) heroDraw(); }
  };
  (function run() { tick(); setTimeout(run, 1000 - (Date.now() % 1000) + 5); })();

  // name, and position · employee number, from the employee details app.js fills
  const copy = () => {
    if ($('atName')) $('atName').textContent = ($('dashboardEmployeeName')?.textContent || '').trim() || 'Employee';
    const parts = ['dashboardEmployeePosition', 'dashboardEmployeeNumber'].map((id) => ($(id)?.textContent || '').trim()).filter((t) => t && !/^not (assigned|specified)$/i.test(t));
    if ($('atMeta')) { $('atMeta').textContent = parts.join(' · '); $('atMeta').hidden = !parts.length; }
  };
  const watch = new MutationObserver(copy);
  ['dashboardEmployeeName', 'dashboardEmployeePosition', 'dashboardEmployeeNumber'].forEach((id) => { if ($(id)) watch.observe($(id), { childList: true, characterData: true, subtree: true }); });
  copy();

  // today's shift (work-schedule.js)
  const shiftLine = () => {
    const el = $('atShift'), WS = window.WorkSchedule;
    if (!el || !WS) return;
    const day = WS.localYmd(new Date()), rule = WS.rulesFor(day);
    const label = (hm) => { const [h, m] = String(hm).split(':').map(Number); return new Date(2000, 0, 1, h, m).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); };
    el.textContent = !WS.isWorkday(day) ? 'Rest day' : rule.shiftStart && rule.shiftEnd ? 'Shift ' + label(rule.shiftStart) + ' – ' + label(rule.shiftEnd) : '';
  };

  // ----- today: Time In, then Time Out (as two photo cards on computers) -----
  const typeOf = (e) => String(e.attendance_type || e.attendanceType || e.type || '').toLowerCase().replace(/[^a-z\s-]/g, '').trim();
  const whenOf = (e) => new Date(e.timestamp || e.createdAt || e.created_at);
  const photoOf = (e) => {
    if (!e) return '';
    const path = String(e.image_path || e.imagePath || '');
    if (path) return /^(https?:)?\//.test(path) ? path : '/' + path;
    const data = e.image_data || e.imageData || '';
    return typeof data === 'string' && data.startsWith('data:') ? data : '';
  };
  const HR_WORDS = { present: 'On time', late: 'Late', 'half day': 'Half day', undertime: 'Undertime', absent: 'Absent' };
  const clock = (d) => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const CAMERA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8h3l2-2.5h8L18 8h3v11H3z"/><circle cx="12" cy="13" r="3.5"/></svg>';
  function step(kind, label, time, word, state, photo) {
    return '<li class="at-step" data-kind="' + kind + '" data-state="' + state + '"><span class="at-dot" aria-hidden="true"></span>' +
      '<div class="at-step-body"><span class="at-step-label">' + label + '</span><strong>' + esc(time) + '</strong><small>' + esc(word) + '</small></div>' +
      (photo ? '<img class="at-thumb" src="' + esc(photo) + '" alt="' + label + ' photo" loading="lazy" />' : '<span class="at-thumb is-empty">' + CAMERA + '</span>') + '</li>';
  }

  // the navy header's words and bar, from today's Time In and Time Out and today's shift (work-schedule.js)
  const lasted = (ms) => { const m = Math.max(0, Math.round(ms / 60000)); return (m >= 60 ? Math.floor(m / 60) + 'h ' : '') + (m % 60) + 'm'; };
  function heroDraw() {
    const WS = window.WorkSchedule, now = new Date();
    const ymd = WS ? WS.localYmd(now) : '';
    const rule = WS ? WS.rulesFor(ymd) : {};
    const holiday = (window.PhilippineHolidays || {})[ymd];
    const offDay = holiday && holiday.nonWorking ? holiday.name : WS && !WS.isWorkday(ymd) ? 'Rest day' : '';
    const at = (text) => { const [h, m] = String(text || '').split(':').map(Number); return Number.isFinite(h) ? new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m || 0) : null; };
    const start = at(rule.shiftStart), end = at(rule.shiftEnd);
    const { first, last, word, state, failed } = heroDay;
    let tone = 'wait', badge = 'Not timed in', title, note = '';
    if (failed) { tone = ''; badge = ''; title = 'Today is unavailable right now'; note = 'Your Time In and Time Out still save as usual.'; }
    else if (state === 'absent') { tone = 'absent'; badge = 'Absent'; title = 'Marked absent today'; note = 'Set by the admin'; }
    else if (!first && !last && word) { tone = state === 'late' ? 'late' : 'done'; badge = word; title = word + ' today'; note = 'Set by the admin'; }
    else if (first && last) { tone = 'done'; badge = 'Done for today'; title = clock(first) + ' – ' + clock(last); note = word + ' · ' + lasted(last - first); }
    else if (first) { tone = 'working'; badge = 'On the clock'; title = 'Since ' + clock(first); note = word + ' · ' + lasted(now - first) + ' so far'; }
    else if (last) { tone = 'done'; badge = 'Timed out'; title = 'Out at ' + clock(last); note = 'No Time In today'; }
    else if (offDay) { tone = 'rest'; badge = holiday && holiday.nonWorking ? 'Holiday' : 'Rest day'; title = holiday && holiday.nonWorking ? holiday.name : 'No work today'; note = 'No shift today'; }
    else if (start && now < start) { title = 'Shift starts at ' + clock(start); note = 'Time In when you arrive'; }
    else if (end && now > end) { tone = 'late'; badge = 'No Time In'; title = 'No Time In today'; note = 'Ask the admin if you worked today'; }
    else { tone = 'late'; title = 'Not timed in yet'; note = start ? 'Your shift started at ' + clock(start) : ''; }
    // (part 4: for a minute after a save the header says what was saved - "Timed in at 7:52 AM · On time")
    let cheer = '';
    if (justSaved && Date.now() - justSaved.at < 60000 && !failed && state !== 'absent') {
      if (justSaved.kind === 'in' && first && !last) { title = 'Timed in at ' + clock(first); note = word || note; cheer = 'in'; }
      else if (justSaved.kind === 'out' && last) { title = 'Timed out at ' + clock(last); note = first ? word + ' · ' + lasted(last - first) + ' today' : note; cheer = 'out'; }
    }
    const badgeEl = hero.querySelector('.ath-badge');
    badgeEl.hidden = !badge;
    badgeEl.dataset.tone = tone;
    badgeEl.querySelector('span').textContent = badge;
    hero.querySelector('.ath-title').textContent = title;
    hero.querySelector('.ath-note').textContent = note;
    hero.querySelector('.ath-note').dataset.word = /^(Late|Undertime|Half day)/.test(note) ? 'late' : '';

    // the bar: today's shift from its start to its end; filled from the Time In to the Time Out (or to now)
    const shift = hero.querySelector('.ath-shift');
    const showBar = !!(start && end && end > start) && (!offDay || first || last);
    shift.hidden = !showBar;
    const cheerNow = !!cheer && !justSaved.hero;
    if (cheerNow) justSaved.hero = true;
    if (!showBar) { if (cheerNow) cheerHero(cheer, false); return; }
    const pct = (d) => Math.min(100, Math.max(0, (d - start) / (end - start) * 100)).toFixed(2) + '%';
    const track = hero.querySelector('.ath-track');
    track.style.setProperty('--from', first ? pct(first) : '0%');
    track.style.setProperty('--to', first ? pct(last || now) : '0%');
    track.style.setProperty('--now', pct(now));
    track.style.setProperty('--in', first ? pct(first) : '0%');
    track.style.setProperty('--out', last ? pct(last) : '0%');
    track.dataset.in = String(!!first);
    track.dataset.out = String(!!last);
    track.dataset.now = String(!last && now >= start && now <= end);
    track.dataset.late = String(/^(Late|Undertime|Half day)/.test(word || ''));
    hero.querySelector('.ath-range').textContent = clock(start) + ' – ' + clock(end);
    hero.querySelector('.ath-end-in').innerHTML = '<i>In</i> ' + (first ? esc(clock(first)) + (word ? ' · ' + esc(word) : '') : '—');
    hero.querySelector('.ath-end-out').innerHTML = '<i>Out</i> ' + (last ? esc(clock(last)) : '—');
    shift.setAttribute('aria-label', 'Today\'s shift ' + clock(start) + ' to ' + clock(end) + '. Time In ' + (first ? clock(first) : 'not yet') + '. Time Out ' + (last ? clock(last) : 'not yet') + '.');
    // (part 4: the bar fills as the tab comes on screen, and again after a save)
    if (cheerNow) cheerHero(cheer, true);
    growBar();
  }
  // ----- under the two cards: this week, Monday to Friday (owner 2026-10-22: "can you do other not the shift something
  // usefull on the time in / out", chose "This week"): each day's In and Out and its status in the calendar's colours,
  // today ringed, a past day with a Time In but no Time Out flagged. The days are the calendar's own records
  // (employee-attendance-module.js: window.attendanceDays), so they read the same as the calendar. -----
  const TONES = { present: ['good', 'On time'], late: ['late', 'Late'], absent: ['absent', 'Absent'], leave: ['leave', 'On leave'], halfday: ['half', 'Half day'], undertime: ['under', 'Undertime'] };
  const SUMS = { good: 'on time', late: 'late', under: 'undertime', half: 'half day', absent: 'absent', leave: 'on leave' };
  const hm = (ms) => { const [t, ap] = clock(new Date(ms)).split(' '); return t + '<small> ' + ap + '</small>'; };
  const dayName = (d, o) => d.toLocaleDateString('en-US', o);
  function week() {
    const box = $('atWeek'), days = window.attendanceDays, WS = window.WorkSchedule;
    if (!box || !days || !days.ready || !WS) return;
    const now = new Date(), today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const monday = new Date(today); monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
    const friday = new Date(monday); friday.setDate(monday.getDate() + 4);
    const missing = [], counts = {};
    let tiles = '';
    for (let i = 0; i < 5; i++) {
      const date = new Date(monday); date.setDate(monday.getDate() + i);
      const ymd = WS.localYmd(date), r = days.record(date), holiday = (window.PhilippineHolidays || {})[ymd];
      const isToday = date.getTime() === today.getTime(), future = date > today;
      let tone = 'none', word = '';
      if (r && TONES[r.status]) [tone, word] = TONES[r.status];
      if (r && r.status === 'present' && !r.isOverride && !r.timeInTimestamp && r.timeOutTimestamp) [tone, word] = ['late', 'No time in'];
      if (r && r.holidayPresent) [tone, word] = ['holiday', 'Present'];
      if (!r && holiday && holiday.nonWorking) [tone, word] = ['holiday', 'Holiday'];
      else if (!r && isToday) word = 'Not yet';
      else if (!r && !future && !WS.isWorkday(ymd)) word = 'Rest day';
      // (a past day with a Time In and no Time Out: the admin has to add it)
      const lost = !!r && !!r.timeInTimestamp && !r.timeOutTimestamp && date < today && !['absent', 'leave'].includes(r.status);
      if (lost) missing.push(date);
      if (r && SUMS[tone]) counts[tone] = (counts[tone] || 0) + 1;
      const time = (ms, label, gone) => '<span class="wk-time"' + (gone ? ' data-missing' : '') + '>' + (ms ? '<i>' + label + '</i> ' + hm(ms) : gone ? '<i>' + label + '</i> missing' : future ? '' : '—') + '</span>';
      const said = dayName(date, { weekday: 'long', month: 'short', day: 'numeric' }) + (word ? ': ' + word : '') +
        (r && r.timeInTimestamp ? ', in ' + clock(new Date(r.timeInTimestamp)) : '') + (r && r.timeOutTimestamp ? ', out ' + clock(new Date(r.timeOutTimestamp)) : lost ? ', no Time Out' : '');
      tiles += '<li class="wk-day" data-tone="' + tone + '"' + (isToday ? ' data-today' : '') + (future ? ' data-future' : '') + (lost ? ' data-missing' : '') + ' title="' + esc(said) + '" aria-label="' + esc(said) + '">' +
        '<span class="wk-date"><span class="wk-name">' + dayName(date, { weekday: 'short' }) + '</span><strong class="wk-num">' + date.getDate() + '</strong></span>' +
        time(r && r.timeInTimestamp, 'In', false) + time(r && r.timeOutTimestamp, 'Out', lost) + '<span class="wk-word">' + esc(word) + '</span></li>';
    }
    const range = monday.getMonth() === friday.getMonth() ? dayName(monday, { month: 'short', day: 'numeric' }) + '–' + friday.getDate() : dayName(monday, { month: 'short', day: 'numeric' }) + ' – ' + dayName(friday, { month: 'short', day: 'numeric' });
    const names = missing.map((d) => dayName(d, { weekday: 'short', month: 'short', day: 'numeric' }));
    const note = names.length ? '<p class="wk-note">' + esc(names.join(' and ')) + (names.length > 1 ? ' have' : ' has') + ' no Time Out. Ask the admin to add ' + (names.length > 1 ? 'them.' : 'it.') + '</p>' : '';
    // (computers, 2026-12-10: the week so far in a few words beside the title - "4 on time · 1 late"; phones hide it)
    const sum = Object.keys(SUMS).filter((tone) => counts[tone]).map((tone) => '<em data-tone="' + tone + '">' + counts[tone] + ' ' + SUMS[tone] + '</em>').join('');
    const html = '<div class="wk-head"><strong>This week</strong><span>' + esc(range) + '</span>' + (sum ? '<span class="wk-sum">' + sum + '</span>' : '') + '</div><ol class="wk-days">' + tiles + '</ol>' + note;
    if (box.dataset.drawn !== html) { box.innerHTML = html; box.dataset.drawn = html; }
    waveWeek();
    fillToday();
  }
  (() => { const steps = $('atSteps'); if (steps && !$('atWeek')) { const box = document.createElement('div'); box.className = 'at-week'; box.id = 'atWeek'; steps.after(box); } })();
  // phones (owner 2026-10-27, "Five small tiles"): the week under the Take Time In photo button and its message; computers:
  // under today's two cards (attendance-time-phone.css)
  const placeWeek = () => {
    const box = $('atWeek'), at = web.matches ? $('atSteps') : $('attendanceMessage');
    if (box && at && box.previousElementSibling !== at) at.after(box);
  };
  placeWeek();
  web.addEventListener('change', placeWeek);
  document.addEventListener('attendance-days-ready', week);

  // (computers, 2026-12-10: beside "Today", how many of today's two photos are in - "1 of 2 photos" - in place of the
  // shift, which the navy header shows)
  const progress = document.createElement('span');
  progress.className = 'at-progress';
  progress.innerHTML = '<i></i><i></i><span></span>';
  if ($('atShift')) $('atShift').after(progress);

  let drawing = null;
  async function draw() {
    const list = $('atSteps'), id = window.employeeId;
    if (!list || id == null) return;
    shiftLine();
    let rows = null;
    try { const r = await fetch('/api/attendance-history/' + encodeURIComponent(id) + '?photos=0', { cache: 'no-store' }); rows = r.ok ? await r.json() : null; } catch { rows = null; }
    if (!Array.isArray(rows)) {
      if (!list.children.length) list.innerHTML = '<li class="at-step-note">Today\'s attendance is unavailable right now.</li>';
      if (!heroDay) { heroDay = { failed: true }; heroDraw(); }
      return;
    }
    const now = new Date(), start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const today = rows.filter((e) => { const d = whenOf(e); return !Number.isNaN(d.getTime()) && d >= start; });
    const ins = today.filter((e) => typeOf(e).includes('time in')).sort((a, b) => whenOf(a) - whenOf(b));
    const outs = today.filter((e) => typeOf(e).includes('time out')).sort((a, b) => whenOf(b) - whenOf(a));
    const hr = today.map(typeOf).find((t) => HR_WORDS[t]) || '';
    const first = ins[0], last = outs[0];
    let inWord = 'Not yet', inState = 'waiting';
    if (hr) { inWord = HR_WORDS[hr]; inState = hr === 'absent' ? 'absent' : hr === 'late' || hr === 'undertime' || hr === 'half day' ? 'late' : 'done'; }
    else if (first) { const d = whenOf(first), late = window.WorkSchedule ? window.WorkSchedule.isLate(window.WorkSchedule.localYmd(d), d.getHours(), d.getMinutes()) : false; inWord = late ? 'Late' : 'On time'; inState = late ? 'late' : 'done'; }
    const html = step('in', 'Time In', first ? clock(whenOf(first)) : '--:--', inWord, inState, photoOf(first)) +
      step('out', 'Time Out', last ? clock(whenOf(last)) : '--:--', last ? 'Recorded' : first ? 'Still on the clock' : 'Not yet', last ? 'done' : first ? 'working' : 'waiting', photoOf(last));
    // (drawn only when it reads differently, so the photos never blink)
    if (list.dataset.drawn !== html) { list.innerHTML = html; list.dataset.drawn = html; }
    riseSteps();
    landPhoto();
    heroDay = { first: first ? whenOf(first) : null, last: last ? whenOf(last) : null, word: first || hr ? inWord : '', state: inState };
    heroDraw();
    const taken = (first ? 1 : 0) + (last ? 1 : 0);
    progress.dataset.n = String(taken);
    progress.querySelector('span').textContent = taken + ' of 2 photos';
    week();
  }
  const redraw = () => { clearTimeout(drawing); drawing = setTimeout(draw, 250); };
  // app.js redraws today's photos after a capture is saved and when it looks again: follow it
  const history = $('timeInOutHistoryList');
  if (history) new MutationObserver(redraw).observe(history, { childList: true });
  redraw();
  setInterval(() => { if (!document.hidden) redraw(); }, 60000);

  // ----- computers: motion (part 4 of the same request, "Lively + success moment") -----
  // Each time the tab comes on screen: the header's three parts, the camera card and the side card rise in, the shift
  // bar fills to now with its marks, today's two photo cards and the week's days follow. Taking a photo: a quick flash
  // on it. After a save: a check pops on the camera with "Time In saved · 7:52 AM", the photo drops into its card, today's
  // tile in the week fills, the header says "Timed in at 7:52 AM · On time" and the line under the button turns green.
  // Nothing moves with reduce motion (the words still change); phones keep their own moment (attendance-time-phone.css).
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  const lively = () => web.matches && !still.matches;
  const EASE = 'cubic-bezier(.2, .8, .2, 1)';
  const play = (el, frames, opts) => { if (!el || !el.animate) return null; try { return el.animate(frames, { easing: EASE, fill: 'backwards', ...opts }); } catch { return null; } };
  const rise = (el, delay, y = 14, duration = 480) => play(el, [{ opacity: 0, translate: '0 ' + y + 'px' }, { opacity: 1, translate: '0 0' }], { duration, delay });
  const pop = (el, delay, duration = 460, opts = {}) => play(el, [{ scale: '0', opacity: 0 }, { scale: '1.18', opacity: 1, offset: .6 }, { scale: '1', opacity: 1 }], { duration, delay, easing: 'ease-out', ...opts });
  const since = () => performance.now() - arrivedAt;
  const later = (ms) => Math.max(0, ms - since());

  // the tab comes on screen
  function arrive() {
    if (!lively() || document.documentElement.dataset.attendanceTab !== 'time' || document.hidden) return;
    arrivedAt = performance.now();
    barPlayed = stepsPlayed = weekPlayed = false;
    ['.ath-now', '.ath-status', '.ath-shift'].forEach((sel, i) => rise(hero.querySelector(sel), 40 + i * 70, 12));
    rise(form.closest('.page-card'), 120, 18, 520);
    rise(document.querySelector('.capture-layout > .hero-profile'), 200, 18, 520);
    growBar();
    riseSteps();
    waveWeek();
  }
  function growBar() {
    // (only once today's records are in: the marks are placed from them)
    if (barPlayed || since() > 1600 || !lively() || !heroDay || heroDay.failed || hero.querySelector('.ath-shift').hidden) return;
    barPlayed = true;
    const track = hero.querySelector('.ath-track');
    play(hero.querySelector('.ath-fill'), [{ scale: '0 1' }, { scale: '1 1' }], { duration: 900, delay: later(320), easing: 'cubic-bezier(.22, 1, .36, 1)' });
    if (track.dataset.in === 'true') pop(hero.querySelector('.ath-mark[data-kind="in"]'), later(300));
    if (track.dataset.out === 'true') pop(hero.querySelector('.ath-mark[data-kind="out"]'), later(1120));
    if (track.dataset.now === 'true') play(hero.querySelector('.ath-dot'), [{ opacity: 0, scale: '1 0' }, { opacity: 1, scale: '1 1' }], { duration: 360, delay: later(1100) });
  }
  function riseSteps() {
    if (stepsPlayed || since() > 1600 || !lively()) return;
    const steps = [...document.querySelectorAll('#atSteps > .at-step')];
    if (!steps.length) return;
    stepsPlayed = true;
    // (one after the other even when the records come late)
    steps.forEach((step, i) => rise(step, Math.max(i * 90, later(300 + i * 90)), 16, 520));
    progress.querySelectorAll('i').forEach((bar, i) => play(bar, [{ scale: '0 1' }, { scale: '1 1' }], { duration: 420, delay: Math.max(260 + i * 120, later(560 + i * 120)) }));
  }
  function waveWeek() {
    if (weekPlayed || since() > 1800 || !lively()) return;
    const tiles = [...document.querySelectorAll('#atWeek .wk-day')];
    if (!tiles.length) return;
    weekPlayed = true;
    tiles.forEach((tile, i) => play(tile, [{ opacity: 0, translate: '0 10px', scale: '.94' }, { opacity: 1, translate: '0 0', scale: '1' }], { duration: 440, delay: Math.max(i * 55, later(460 + i * 55)) }));
  }
  if (document.documentElement.dataset.attendanceTab === 'time') arrive();
  new MutationObserver(() => { if (document.documentElement.dataset.attendanceTab === 'time') arrive(); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ['data-attendance-tab'] });

  // taking a photo: a quick flash on it as the photo window opens (a new photo only: not a window opened again after a
  // failed save), and on the camera behind it
  const flash = document.createElement('span');
  flash.className = 'atf-flash';
  finder.append(flash);
  const modal = $('imagePreviewModal');
  let flashedSrc = '';
  if (modal) new MutationObserver(() => {
    const img = $('imagePreviewModalImage');
    if (!modal.classList.contains('is-open') || !img) return;
    const src = img.getAttribute('src') || '';
    if (!src || src === flashedSrc) return;
    flashedSrc = src;
    if (!lively()) return;
    play(img, [{ filter: 'brightness(2.6) saturate(.3)' }, { filter: 'brightness(1) saturate(1)' }], { duration: 600, easing: 'ease-out' });
    play(flash, [{ opacity: .9 }, { opacity: 0 }], { duration: 480, easing: 'ease-out' });
  }).observe(modal, { attributes: true, attributeFilter: ['class'] });

  // a save: the check on the camera
  const done = document.createElement('span');
  done.className = 'atf-saved';
  done.innerHTML = '<span class="atf-saved-mark"><span class="atf-saved-ring"></span><svg viewBox="0 0 24 24"><path d="m6.5 12.5 3.6 3.6 7.4-7.6" pathLength="100"/></svg></span><b></b><span class="atf-saved-time"></span>';
  finder.append(done);
  let doneTimer = null;
  function burst(kind, when) {
    done.dataset.kind = kind;
    done.querySelector('b').textContent = (kind === 'out' ? 'Time Out' : 'Time In') + ' saved';
    done.querySelector('.atf-saved-time').textContent = Number.isNaN(when.getTime()) ? '' : clock(when);
    clearTimeout(doneTimer);
    done.getAnimations({ subtree: true }).forEach((a) => a.cancel());
    done.classList.add('is-on');
    if (lively()) {
      play(done, [{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
      pop(done.querySelector('.atf-saved-mark'), 80, 540);
      play(done.querySelector('path'), [{ strokeDashoffset: 100 }, { strokeDashoffset: 0 }], { duration: 380, delay: 330, fill: 'both' });
      play(done.querySelector('.atf-saved-ring'), [{ scale: '1', opacity: .75 }, { scale: '1.9', opacity: 0 }], { duration: 850, delay: 260, easing: 'ease-out', fill: 'both' });
      rise(done.querySelector('b'), 300, 8, 380);
      rise(done.querySelector('.atf-saved-time'), 380, 8, 380);
    }
    doneTimer = setTimeout(() => {
      const out = lively() ? play(done, [{ opacity: 1 }, { opacity: 0 }], { duration: 340, easing: 'ease-in', fill: 'forwards' }) : null;
      (out ? out.finished.catch(() => {}) : Promise.resolve()).then(() => { done.classList.remove('is-on'); if (out) out.cancel(); });
    }, 2400);
  }
  window.addEventListener('attendance-entry-saved', (event) => {
    if (!web.matches) return;
    // (a photo just saved only: the calendar sends the same signal when it fills in past absent days)
    const entry = event.detail || {};
    const type = String(entry.attendance_type || entry.attendanceType || entry.type || '').trim().toLowerCase();
    const when = new Date(entry.timestamp || 0);
    if (!/^time (in|out)$/.test(type) || !(entry.imageData || entry.image_data) || !(Math.abs(Date.now() - when) < 120000)) return;
    const kind = type === 'time out' ? 'out' : 'in';
    justSaved = { kind, at: Date.now() };
    pcLeave(kind);
    afterLeave(() => burst(kind, when));
    // (the line under the button turns green: app.js writes its words just after this)
    setTimeout(() => { if (note && note.textContent.trim() && !note.dataset.camera) note.dataset.saved = kind; }, 0);
  });

  // a save: the photo drops into its card, which glows in its colour, its check and its word pop
  function landPhoto() {
    if (!justSaved || justSaved.card || Date.now() - justSaved.at > 20000) return;
    const card = document.querySelector('#atSteps > .at-step[data-kind="' + justSaved.kind + '"]');
    if (!card || card.dataset.state === 'waiting') return;
    justSaved.card = true;
    if (!lively()) return;
    const kind = justSaved.kind;
    afterLeave(() => dropPhoto(kind));
  }
  function dropPhoto(kind) {
    const card = document.querySelector('#atSteps > .at-step[data-kind="' + kind + '"]');
    if (!card) return;
    const colour = getComputedStyle(card).getPropertyValue('--s').trim() || '#13a27d', base = getComputedStyle(card).boxShadow;
    const ring = (size, mix) => (base && base !== 'none' ? base + ', ' : '') + '0 0 0 ' + size + ' color-mix(in srgb, ' + colour + ' ' + mix + ', transparent)';
    play(card.querySelector('.at-thumb'), [{ opacity: 0, translate: '0 -28px', scale: '1.08' }, { opacity: 1, translate: '0 4px', scale: '1', offset: .7 }, { opacity: 1, translate: '0 0', scale: '1' }], { duration: 680, delay: 120, easing: 'cubic-bezier(.3, .7, .4, 1)' });
    play(card, [{ boxShadow: ring('0px', '40%') }, { boxShadow: ring('8px', '0%') }], { duration: 900, delay: 520, easing: 'ease-out', fill: 'none' });
    play(card, [{ scale: '0 1' }, { scale: '1 1' }], { pseudoElement: '::before', duration: 520, delay: 300 });
    pop(card, 560, 460, { pseudoElement: '::after' });
    pop(card.querySelector('.at-step-body small'), 640, 420);
    if (progress.dataset.n !== '0') pop(progress.querySelectorAll('i')[Number(progress.dataset.n) - 1], 700, 420);
  }
  // a save: today's tile in the week fills with its colour
  function fillToday() {
    if (!justSaved || justSaved.tile || Date.now() - justSaved.at > 20000) return;
    const tile = document.querySelector('#atWeek .wk-day[data-today]');
    const shown = tile && tile.querySelectorAll('.wk-time')[justSaved.kind === 'out' ? 1 : 0];
    if (!shown || !/\d/.test(shown.textContent)) return;
    justSaved.tile = true;
    if (!lively()) return;
    const kind = justSaved.kind;
    afterLeave(() => fillTile(kind));
  }
  function fillTile(kind) {
    const tile = document.querySelector('#atWeek .wk-day[data-today]');
    const shown = tile && tile.querySelectorAll('.wk-time')[kind === 'out' ? 1 : 0];
    if (!shown) return;
    play(tile, [{ scale: '.9' }, { scale: '1.07', offset: .55 }, { scale: '1' }], { duration: 560, delay: 200, easing: 'ease-out' });
    play(tile, [{ scale: '0 1' }, { scale: '1 1' }], { pseudoElement: '::before', duration: 520, delay: 260 });
    rise(shown, 320, 6, 360);
    pop(tile.querySelector('.wk-word'), 480, 420);
  }
  // a save: the header's new words rise, its badge and the new mark pop, the bar fills again
  function cheerHero(kind, bar) {
    if (lively()) afterLeave(() => cheerNow(kind, bar));
  }
  function cheerNow(kind, bar) {
    pop(hero.querySelector('.ath-badge'), 0, 480);
    rise(hero.querySelector('.ath-title'), 80, 10, 420);
    rise(hero.querySelector('.ath-note'), 160, 10, 420);
    if (!bar) return;
    play(hero.querySelector('.ath-fill'), [{ scale: '0 1' }, { scale: '1 1' }], { duration: 800, delay: 120, easing: 'cubic-bezier(.22, 1, .36, 1)' });
    pop(hero.querySelector('.ath-mark[data-kind="' + kind + '"]'), kind === 'out' ? 820 : 120, 520);
  }

  // ----- computers: the photo window as a navy side panel (owner, 2026-12-10, a picture of the photo confirmation
  // window: "this one also" - the same overhaul as the tab; chose "A · Navy side panel" and "Lively + saving ring", in
  // 2 parts: 1 this look, 2 the motion and the saving ring). The photo on the left framed like the camera, with a
  // "TIME IN · 1:38 PM" tag on it; on the right a navy panel: the chip, the time big, the date, a card with today's shift
  // and what this photo reads as (On time, Late, Early out... by the calendar's own rules - the server still decides),
  // and the name with its initials. Styles in attendance-time-web.css; phones keep their own sheet. -----
  const pcBody = modal && modal.querySelector('.modal-body');
  if (pcBody) {
    const frame = document.createElement('span');
    frame.className = 'pc-frame';
    frame.setAttribute('aria-hidden', 'true');
    frame.innerHTML = '<span class="pc-tag"><i></i><b></b><span></span></span>';
    const shiftCard = document.createElement('div');
    shiftCard.className = 'pc-shift';
    shiftCard.innerHTML = '<span class="pc-shift-head"><span>Today\'s shift</span><b></b></span><span class="pc-shift-row"><em></em><span></span></span>';
    const who = document.createElement('div');
    who.className = 'pc-who';
    who.innerHTML = '<span class="pc-who-mark" aria-hidden="true"></span><span class="pc-who-text"><b></b><span></span></span>';
    pcBody.append(frame, shiftCard, who);
    // (phones show the shift card too since 2026-12-10, part 6 of the phone overhaul - attendance-time-phone.css)
    const pcDraw = () => {
      if (modal.style.display === 'none') return;
      const out = $('timeModeSwitch')?.dataset.mode === 'out', now = new Date();
      const shown = ($('photoConfirmationTime')?.textContent || '').trim().replace(/^0(\d)/, '$1');
      frame.querySelector('b').textContent = out ? 'Time Out' : 'Time In';
      frame.querySelector('.pc-tag > span').textContent = shown;
      // today's shift, and what a photo taken now reads as
      const WS = window.WorkSchedule, ymd = WS ? WS.localYmd(now) : '', rule = WS ? WS.rulesFor(ymd) : {};
      const at = (text) => { const [h, m] = String(text || '').split(':').map(Number); return Number.isFinite(h) ? new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m || 0) : null; };
      const start = at(rule.shiftStart), end = at(rule.shiftEnd);
      const holiday = (window.PhilippineHolidays || {})[ymd];
      const offDay = holiday && holiday.nonWorking ? holiday.name : WS && !WS.isWorkday(ymd) ? 'Rest day' : '';
      const first = heroDay && !heroDay.failed ? heroDay.first : null, h = now.getHours(), m = now.getMinutes();
      let tone = 'good', pill, note;
      if (offDay) { tone = 'rest'; pill = holiday && holiday.nonWorking ? 'Holiday' : 'Rest day'; note = holiday && holiday.nonWorking ? holiday.name : 'No shift today'; }
      else if (!out && first) { tone = 'working'; pill = 'Retake'; note = 'Replaces your ' + clock(first) + ' photo'; }
      else if (!out) {
        const late = WS ? WS.isLate(ymd, h, m) : !!(start && now > start);
        if (late) { tone = 'late'; pill = 'Late'; note = lasted((WS ? WS.lateMinutes(ymd, h, m) : Math.round((now - start) / 60000)) * 60000) + ' late'; }
        else { pill = 'On time'; note = start && now < start ? 'Your shift starts at ' + clock(start) : 'Within the ' + (rule.graceMinutes || 0) + '-minute grace'; }
      }
      else if (!first) { tone = 'late'; pill = 'No Time In'; note = 'No Time In today'; }
      else { const early = !!(end && now < end); tone = early ? 'late' : 'good'; pill = early ? 'Early out' : 'Shift done'; note = 'In at ' + clock(first) + ' · ' + lasted(now - first); }
      shiftCard.querySelector('.pc-shift-head b').textContent = start && end && !offDay ? clock(start) + ' – ' + clock(end) : 'No shift';
      const em = shiftCard.querySelector('em');
      em.dataset.tone = tone;
      em.textContent = pill;
      shiftCard.querySelector('.pc-shift-row > span').textContent = note;
      // the name with its initials, and the line the side card shows under it ("Technical · 2026-0000")
      const name = ($('photoConfirmationEmployeeName')?.textContent || '').trim();
      who.querySelector('.pc-who-mark').textContent = name.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]).join('').toUpperCase();
      who.querySelector('b').textContent = name;
      const meta = ($('atMeta') && !$('atMeta').hidden ? $('atMeta').textContent : '').trim();
      who.querySelector('.pc-who-text > span').textContent = meta;
      who.querySelector('.pc-who-text > span').hidden = !meta;
    };
    new MutationObserver(pcDraw).observe(modal, { attributes: true, attributeFilter: ['style', 'class'] });
    pcDraw();
  }

  // ----- computers: the photo window moves (part 2 of its new look, "Lively + saving ring") -----
  // Opening: the window rises in, the corners close in on the photo and its tag slides in, the details follow one by
  // one and the pill pops. Confirm & Submit: a white ring fills beside "Saving Time In…" while the photo is sent (and
  // turns if it takes long); once saved the ring closes with a check, "Time In saved", the button turns green, and the
  // window stays a moment before it falls away; then the camera's check and the side card's motion (above) follow.
  // app.js hides the window the moment the photo is saved: .pc-leaving keeps it on screen for that moment
  // (attendance-time-web.css), and it goes at once if the camera is used again. With reduce motion nothing moves and
  // the window closes at once, as before; phones keep their own ring (app.js, attendance-time-phone.css).
  const pcCard = modal && modal.querySelector('.photo-confirmation-modal'), submit = $('confirmPhotoSubmitBtn');
  const SHOT = '<span class="pc-shot" aria-hidden="true"><svg viewBox="0 0 24 24"><circle class="pc-shot-track" cx="12" cy="12" r="9"/><circle class="pc-shot-fill" cx="12" cy="12" r="9" pathLength="100"/><path class="pc-shot-check" d="m8.2 12.4 2.6 2.6 5-5.2" pathLength="100"/></svg></span>';
  let pcShown = false, leaveTimer = null, leaveText = '';
  function pcEnter() {
    if (!lively()) return;
    play(pcCard, [{ opacity: 0, translate: '0 28px', scale: '.96' }, { opacity: 1, translate: '0 0', scale: '1' }], { duration: 480 });
    play(pcCard.querySelector('.pc-frame'), [{ scale: '1.07', opacity: 0 }, { scale: '1', opacity: .9 }], { pseudoElement: '::after', duration: 560, delay: 160 });
    play(pcCard.querySelector('.pc-tag'), [{ opacity: 0, translate: '-12px 0' }, { opacity: 1, translate: '0 0' }], { duration: 420, delay: 300 });
    play(pcCard.querySelector('.modal-close'), [{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 260 });
    ['.pc-chip', '.pc-time', '.pc-date', '.pc-shift', '.pc-who', '.photo-confirmation-status', '.photo-confirmation-actions']
      .map((sel) => pcCard.querySelector(sel)).filter((el) => el && !el.hidden)
      .forEach((el, i) => rise(el, 140 + i * 60, 12, 440));
    pop(pcCard.querySelector('.pc-shift-row em'), 560, 460);
  }
  // a photo just saved (the 'attendance-entry-saved' listener above): the check, then the window falls away
  function pcLeave(kind) {
    if (!pcCard || !submit || !lively() || modal.style.display !== 'none') return;
    clearTimeout(leaveTimer);
    leaveText = submit.textContent;
    submit.dataset.pcShot = 'saved';
    submit.innerHTML = SHOT + '<span>' + (kind === 'out' ? 'Time Out' : 'Time In') + ' saved</span>';
    modal.classList.add('pc-leaving');
    const HOLD = 800, OUT = 360;
    leavingUntil = performance.now() + HOLD + OUT;
    play(submit, [{ scale: '1' }, { scale: '1.04', offset: .45 }, { scale: '1' }], { duration: 420, easing: 'ease-out' });
    play(pcCard, [{ opacity: 1, translate: '0 0', scale: '1' }, { opacity: 0, translate: '0 14px', scale: '.96' }], { duration: OUT, delay: HOLD, easing: 'cubic-bezier(.4, 0, 1, 1)', fill: 'forwards' });
    play(modal, [{ opacity: 1 }, { opacity: 0 }], { duration: OUT, delay: HOLD, easing: 'ease-in', fill: 'forwards' });
    leaveTimer = setTimeout(pcLeaveEnd, HOLD + OUT + 30);
  }
  function pcLeaveEnd() {
    clearTimeout(leaveTimer);
    leavingUntil = 0;
    if (!modal.classList.contains('pc-leaving')) return;
    modal.classList.remove('pc-leaving');
    [modal, pcCard, submit].forEach((el) => el.getAnimations().forEach((a) => a.cancel()));
    if (submit.dataset.pcShot === 'saved') { delete submit.dataset.pcShot; submit.textContent = leaveText || 'Confirm & Submit'; }
  }
  if (pcCard && submit) {
    new MutationObserver(() => {
      // (opened again while it was falling away: it goes at once)
      if (modal.style.display !== 'none' && modal.classList.contains('pc-leaving')) pcLeaveEnd();
      const shown = modal.style.display !== 'none' && modal.classList.contains('is-open');
      if (shown && !pcShown && web.matches) pcEnter();
      pcShown = shown;
    }).observe(modal, { attributes: true, attributeFilter: ['class', 'style'] });
    // the ring while the photo is sent: app.js writes "Saving…" on the button
    new MutationObserver(() => {
      const text = submit.textContent.trim();
      if (submit.dataset.pcShot === 'saving' && !text.startsWith('Saving')) delete submit.dataset.pcShot;
      if (!web.matches || submit.dataset.pcShot || text !== 'Saving…') return;
      submit.dataset.pcShot = 'saving';
      submit.innerHTML = SHOT + '<span>Saving ' + ($('timeModeSwitch')?.dataset.mode === 'out' ? 'Time Out' : 'Time In') + '…</span>';
    }).observe(submit, { childList: true, characterData: true, subtree: true });
  }
})();

// The photo confirmation window on computers (the "Photo beside details" design, 2026-10-22): a Time In / Time Out chip
// and the weekday with the date app.js writes ("Thursday, Oct 22, 2026"), brought up to date each time it opens.
(() => {
  const modal = document.getElementById('imagePreviewModal');
  const card = modal && modal.querySelector('.photo-confirmation-modal');
  const body = card && card.querySelector('.modal-body');
  if (!body) return;
  const chip = document.createElement('span'); chip.className = 'pc-chip';
  const longDate = document.createElement('span'); longDate.className = 'pc-date';
  body.prepend(chip, longDate);
  // phones ("Photo hero", 2026-10-27; attendance-time-phone.css): the time big on the photo ("9:11 AM"), the name's
  // initials in a circle and a line under the name
  const bigTime = document.createElement('span'); bigTime.className = 'pc-time';
  const initials = document.createElement('span'); initials.className = 'pc-initials'; initials.setAttribute('aria-hidden', 'true');
  const hint = document.createElement('span'); hint.className = 'pc-hint'; hint.textContent = 'Make sure your face is clear.';
  chip.after(bigTime);
  (body.querySelector('.photo-confirmation-status') || body.lastElementChild).before(initials, hint);
  const update = () => {
    const out = document.getElementById('timeModeSwitch')?.dataset.mode === 'out';
    card.dataset.mode = out ? 'out' : 'in';
    chip.textContent = out ? 'Time Out' : 'Time In';
    const text = (document.getElementById('photoConfirmationDate')?.textContent || '').trim(), day = new Date(text);
    longDate.textContent = Number.isNaN(day.getTime()) ? text : day.toLocaleDateString('en-US', { weekday: 'long' }) + ', ' + text;
    bigTime.textContent = (document.getElementById('photoConfirmationTime')?.textContent || '').trim().replace(/^0(\d)/, '$1');
    const name = (document.getElementById('photoConfirmationEmployeeName')?.textContent || '').trim();
    initials.textContent = name.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]).join('').toUpperCase();
  };
  new MutationObserver(update).observe(modal, { attributes: true, attributeFilter: ['style', 'class'] });
  ['photoConfirmationDate', 'photoConfirmationTime', 'photoConfirmationEmployeeName'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) new MutationObserver(update).observe(el, { childList: true, characterData: true, subtree: true });
  });
  update();
})();

// The Time In / Time Out switch on computers ("Two cards with a line", 2026-10-22): each choice's word in its own span
// and a short line under it; attendance-time-web.css shows the line on computers only.
(() => {
  const LINES = { in: 'Start your day', out: 'End your day' };
  document.querySelectorAll('#timeModeSwitch button[data-mode]').forEach((button) => {
    if (button.querySelector('.tm-word')) return;
    const words = [...button.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
    if (!words.length) return;
    const word = document.createElement('span');
    word.className = 'tm-word';
    word.textContent = words.map((node) => node.textContent.trim()).join(' ');
    words.forEach((node) => node.remove());
    const line = document.createElement('small');
    line.className = 'tm-line';
    line.textContent = LINES[button.dataset.mode] || '';
    button.append(word, line);
  });
})();

// Phones (owner 2026-10-26, "Mode cards + camera"; attendance-time-phone.css): the time on the camera, the button named
// for the choice ("Take Time In photo" - only while it rests: app.js's own words while the camera starts or a photo is
// prepared stay). (The "Today" line with the day's Time In and Time Out under it went on 2026-10-27: "removed this".)
(() => {
  const btn = document.getElementById('capturePhotoBtn');
  const modeSwitch = document.getElementById('timeModeSwitch');
  const preview = document.querySelector('.capture-layout .camera-shell-preview');
  const actions = btn && btn.closest('.hero-actions');
  if (!btn || !modeSwitch || !preview || !actions) return;
  const phone = window.matchMedia('(max-width: 700px)');
  const chip = document.createElement('span'); chip.className = 'at-cam-time'; chip.setAttribute('aria-hidden', 'true');
  preview.append(chip);
  const tick = () => { const now = new Date(); chip.textContent = now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) + ' · ' + now.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }); };
  (function run() { tick(); setTimeout(run, 60000 - (Date.now() % 60000) + 50); })();
  // the button's words: "Take Time In photo" / "Take Time Out photo" on phones while it rests
  const RESTING = /^(Capture photo|Open phone camera|Take Time (In|Out) photo)$/;
  const name = () => {
    const text = btn.textContent.replace('◎', '').trim();
    if (!RESTING.test(text)) return;
    const want = phone.matches ? 'Take ' + (modeSwitch.dataset.mode === 'out' ? 'Time Out' : 'Time In') + ' photo' : (document.body.classList.contains('phone-camera-mode') ? 'Open phone camera' : 'Capture photo');
    if (text !== want) btn.innerHTML = '<span aria-hidden="true">◎</span> ' + want;
  };
  new MutationObserver(name).observe(btn, { childList: true, characterData: true, subtree: true });
  new MutationObserver(name).observe(modeSwitch, { attributes: true, attributeFilter: ['data-mode'] });
  phone.addEventListener('change', name);
  name();
})();
