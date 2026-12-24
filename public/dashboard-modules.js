// The employee Dashboard on computers: a summary of every module (owner asked 2026-10-22: "redesign this to look more
// modern and professional ... make like a simple of all the basic information of the module is in the dashboard"; chose
// "Module cards", without the big calendar). It fills the header's line under the greeting and today's Time In / Time Out
// (copied from the page's own Today card), and four cards: Attendance (this pay period, as payroll counts it), Payroll
// (the next payday, the last take-home, payslips to sign), Filings (leave credits, what still waits) and Announcements
// (the latest three). dashboard-modules.css shows them on computers only; phones keep their Dashboard.
(() => {
  const $ = (id) => document.getElementById(id);
  if (!$('dmModules')) return;
  const get = (url) => fetch(url, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const set = (id, text) => { const el = $(id); if (el && el.textContent !== text) el.textContent = text; };
  // (the Command center's numbers count up from 0 the first time they show on each visit - owner, 2026-12-10, chose "Lively";
  // set at once with "reduce motion", and always ending on the real words, even where the screen draws no frames)
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const counted = new WeakSet();
  const countTo = (id, text) => {
    const el = $(id);
    if (!el || el.textContent === text) return;
    const parts = /^(\D*)(\d[\d,]*(?:\.\d+)?)(.*)$/.exec(text), first = !counted.has(el);
    counted.add(el);
    el.dataset.goal = text;
    if (!parts || !first || still()) { el.textContent = text; return; }
    const [, before, digits, after] = parts, goal = Number(digits.replace(/,/g, '')), places = (digits.split('.')[1] || '').length;
    const show = (v) => before + v.toLocaleString('en-US', { minimumFractionDigits: places, maximumFractionDigits: places }) + after;
    const from = performance.now(), length = 900;
    const step = (now) => {
      if (el.dataset.goal !== text) return;
      const p = Math.min(1, (now - from) / length);
      el.textContent = p < 1 ? show(goal * (1 - Math.pow(1 - p, 3))) : text;
      if (p < 1) requestAnimationFrame(step);
    };
    el.textContent = show(0);
    requestAnimationFrame(step);
    setTimeout(() => { if (el.dataset.goal === text) el.textContent = text; }, length + 120);
  };
  const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const day = (key) => new Date(String(key).slice(0, 10) + 'T12:00:00');
  // "Oct 12 – 26", or "Sep 27 – Oct 11" across two months
  const range = (from, to) => {
    const a = day(from), b = day(to), md = (d) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    return a.getMonth() === b.getMonth() ? md(a) + ' – ' + b.getDate() : md(a) + ' – ' + md(b);
  };

  // ----- the header: position · employee number; today's times; and the leave credits, all from what the page shows -----
  const copy = () => {
    const parts = ['dashboardEmployeePosition', 'dashboardEmployeeNumber'].map((id) => ($(id)?.textContent || '').trim()).filter((t) => t && !/^not (assigned|specified)$/i.test(t));
    const meta = $('dmWelcomeMeta');
    if (meta) { meta.textContent = parts.join(' · '); meta.hidden = !parts.length; }
    [['moTimeIn', 'dmTodayIn'], ['moTimeOut', 'dmTodayOut']].forEach(([from, to]) => {
      const text = ($(from)?.textContent || '').trim() || '--:--';
      set(to, text); $(to)?.classList.toggle('is-empty', text === '--:--');
    });
    set('dmTodayState', ($('moStateText')?.textContent || '').trim());
    const strip = $('dmToday');
    if (strip) strip.dataset.state = document.querySelector('.mo-today')?.dataset.state || 'idle';
    [['dashboardLeaveSick', 'dmLeaveSick'], ['dashboardLeaveVacation', 'dmLeaveVacation'], ['dashboardLeaveSil', 'dmLeaveSil']].forEach(([from, to]) => set(to, ($(from)?.textContent || '').trim() || '—'));
    // (part 2 of the Command center: each credit's bar - the days left of the year's allowance the admin set for this
    // employee, or the usual 15 / 15 / 5, as app.js's LEAVE_CREDITS counts them; the bar slides to its length)
    const user = window.currentUser || {};
    [['dmLeaveSick', 'sick_leave_total', 15], ['dmLeaveVacation', 'vacation_leave_total', 15], ['dmLeaveSil', 'sil_leave_total', 5]].forEach(([id, key, usual]) => {
      const total = user[key] === null || user[key] === undefined || user[key] === '' ? usual : Number(user[key]);
      const text = ($(id)?.textContent || '').replace(/,/g, ''), left = Number(text), known = /[0-9]/.test(text) && Number.isFinite(left);
      // (dm…: the computers' Filings card; pf…: the phones' Leave credits card)
      [id, id.replace('dm', 'pf')].forEach((base) => {
        set(base + 'Of', known ? 'of ' + total : '');
        const bar = $(base + 'Bar');
        if (bar) bar.style.width = (known && total > 0 ? Math.min(100, Math.round(left / total * 100)) : 0) + '%';
      });
    });
  };
  // the Command center (computers, 2026-12-10): "Good morning · Thursday, December 10", the clock, today's state, the one
  // button for the next step (Time in now / Time out / See my attendance) with its line, and the Today figure - all from
  // the phones' Today card, which the page keeps up to date (its clock every second)
  const hello = () => {
    const now = new Date(), h = now.getHours();
    // (phones: "Good morning · Thu, Dec 10", to fit beside the photo)
    const short = matchMedia('(max-width: 700px)').matches;
    set('ovHello', (h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening') + ' · ' + now.toLocaleDateString('en-US', short ? { weekday: 'short', month: 'short', day: 'numeric' } : { weekday: 'long', month: 'long', day: 'numeric' }));
    set('ovClock', ($('moClock')?.textContent || '').trim() || '--:--');
  };
  const today = () => {
    const card = document.querySelector('.mo-today'), box = $('ovNow');
    if (box && card) { box.dataset.state = card.dataset.state || 'idle'; box.dataset.next = card.dataset.next || 'in'; }
    set('ovState', ($('moNowTitle')?.textContent || '').trim());
    set('ovActionText', ($('moActionText')?.textContent || '').trim());
    const note = ($('moNowNote')?.textContent || '').trim();
    set('ovActionNote', note);
    if ($('ovActionNote')) $('ovActionNote').hidden = !note;
    const action = $('ovAction'), from = $('moAction');
    if (action && from && action.getAttribute('href') !== from.getAttribute('href')) action.setAttribute('href', from.getAttribute('href'));
    const icon = $('ovActionIcon'), fromIcon = $('moActionIcon');
    if (icon && fromIcon && icon.dataset.icon !== fromIcon.dataset.icon) { icon.innerHTML = fromIcon.innerHTML; icon.dataset.icon = fromIcon.dataset.icon || ''; }
    // (Today: the time in, or "Not timed in"; under it on time / late and the time out, or "Still in")
    const time = (id) => { const text = ($(id)?.textContent || '').trim(); return /[0-9]/.test(text) ? text : ''; };
    const timeIn = time('moTimeIn'), timeOut = time('moTimeOut'), inNote = ($('moTimeInNote')?.textContent || '').trim();
    set('ovFigToday', timeIn ? 'In ' + timeIn : inNote === 'Absent' ? 'Absent' : 'Not timed in');
    set('ovFigTodayNote', timeIn ? [inNote, timeOut ? 'Out ' + timeOut : 'Still in'].filter(Boolean).join(' · ') : inNote === 'Absent' ? 'Marked absent today' : 'No time in yet');
    // (phones: the navy Today card's In and Out chips, as the old Today card's)
    [['ovTimeIn', timeIn], ['ovTimeOut', timeOut]].forEach(([id, text]) => { set(id, text || '--:--'); $(id)?.classList.toggle('is-empty', !text); });
    set('ovTimeInNote', inNote || 'Not yet');
    set('ovTimeOutNote', ($('moTimeOutNote')?.textContent || '').trim() || 'Not yet');
    moment();
  };
  // part 3 of the Command center (owner, 2026-12-10, chose "Lively": "a short 'You're in, on time' moment after Time in"):
  // the first time the Overview sees today's Time In, within an hour of it - back from the Time In page, or a Time In
  // that came in while it was open - a check draws itself in over the navy header with "You're in, on time" and the
  // time, for about three seconds (a click or Esc closes it sooner); once a day for each employee on this computer. A late
  // Time In gets a calm "You're in" without the burst. Still with "reduce motion".
  // Phones too (owner, 2026-12-10, part 3 of the navy Today card: "Yes, do part 3"): over the navy Today card, and only
  // while the Overview tab shows - a Time In seen on the Events tab waits for the Overview tab (still within the hour).
  let momentShown = false, waitingTab = null;
  function moment() {
    const box = $('ovMoment'), state = document.querySelector('.mo-today')?.dataset.state;
    if (momentShown || !box || (state !== 'working' && state !== 'late')) return;
    const tabBox = document.querySelector('.dashboard[data-mobile-tab]');
    if (tabBox && tabBox.dataset.mobileTab === 'events' && !matchMedia('(min-width: 701px)').matches) {
      if (!waitingTab) {
        waitingTab = new MutationObserver(() => { if (tabBox.dataset.mobileTab !== 'events') { waitingTab.disconnect(); waitingTab = null; moment(); } });
        waitingTab.observe(tabBox, { attributes: true, attributeFilter: ['data-mobile-tab'] });
      }
      return;
    }
    const shown = ($('moTimeIn')?.textContent || '').trim(), hm = /^(\d{1,2}):(\d{2})\s*([AP])M$/i.exec(shown);
    if (!hm) return;
    const now = new Date(), at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), Number(hm[1]) % 12 + (/p/i.test(hm[3]) ? 12 : 0), Number(hm[2]));
    if (now - at > 3600000 || at - now > 300000) return;
    if (document.hidden) { document.addEventListener('visibilitychange', moment, { once: true }); return; }
    // (the signed-in employee: app.js's, or the one this browser keeps - the moment can come before app.js has it)
    let user = window.currentUser;
    try { user = user || JSON.parse(localStorage.getItem('hr-platform-current-user') || 'null'); } catch {}
    const key = 'hr-overview-moment:' + (user?.id ?? user?.employee_id ?? '');
    try { if (localStorage.getItem(key) === ymd(now)) return; localStorage.setItem(key, ymd(now)); } catch {}
    momentShown = true;
    const late = state === 'late';
    box.dataset.kind = late ? 'late' : 'on-time';
    box.hidden = false;
    set('ovMomentTitle', late ? 'You\u2019re in' : 'You\u2019re in, on time');
    set('ovMomentNote', 'Timed in at ' + shown + (late ? ' · Marked late today' : ' · Have a great day'));
    const close = () => {
      if (box.hidden || box.classList.contains('is-leaving')) return;
      document.removeEventListener('keydown', onKey);
      box.classList.add('is-leaving');
      setTimeout(() => { box.hidden = true; box.classList.remove('is-leaving'); }, still() ? 0 : 450);
    };
    const onKey = (event) => { if (event.key === 'Escape') close(); };
    box.addEventListener('click', close, { once: true });
    document.addEventListener('keydown', onKey);
    setTimeout(close, 3600);
  }
  hello(); today();
  if ($('moClock')) new MutationObserver(hello).observe($('moClock'), { childList: true, characterData: true, subtree: true });
  const followToday = new MutationObserver(today);
  ['moNowTitle', 'moNowNote', 'moActionText', 'moActionIcon', 'moTimeIn', 'moTimeOut', 'moTimeInNote', 'moTimeOutNote'].forEach((id) => { if ($(id)) followToday.observe($(id), { childList: true, characterData: true, subtree: true }); });
  if ($('moAction')) followToday.observe($('moAction'), { attributes: true, attributeFilter: ['href'] });
  if (document.querySelector('.mo-today')) followToday.observe(document.querySelector('.mo-today'), { attributes: true, attributeFilter: ['data-state', 'data-next'] });

  // what needs the employee (payslips to sign) and what waits for the admin (leave, overtime, incident reports), as chips
  // under the header; drawn once all four are known, and again only when one changes
  const needs = { sign: null, leave: null, overtime: null, incident: null };
  const svg = (paths) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + paths + '</svg>';
  const NEED_ICON = {
    sign: svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>'),
    leave: svg('<rect x="3" y="4.5" width="18" height="16" rx="3"/><path d="M8 2.5v4M16 2.5v4M3 10h18"/>'),
    overtime: svg('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9.5 2.5h5"/>'),
    incident: svg('<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>'),
    clear: svg('<path d="M20 6 9 17l-5-5"/>')
  };
  const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
  const renderNeeds = () => {
    const box = $('ovNeeds');
    if (!box || Object.values(needs).some((n) => n === null)) return;
    const chips = [];
    if (needs.sign) chips.push(['act', '/employee-payroll.html', 'sign', plural(needs.sign, 'payslip') + ' to sign', 'Needs you']);
    if (needs.leave) chips.push(['wait', '/leave-requests.html', 'leave', plural(needs.leave, 'leave request') + ' waiting', 'With the admin']);
    if (needs.overtime) chips.push(['wait', '/employee-overtime.html', 'overtime', plural(needs.overtime, 'overtime filing') + ' waiting', 'With the admin']);
    if (needs.incident) chips.push(['wait', '/employee-leaves.html', 'incident', plural(needs.incident, 'incident report') + ' open', 'With the admin']);
    const html = chips.length
      ? chips.map(([kind, href, icon, text, small], i) => '<a class="ov-chip" data-kind="' + kind + '" href="' + href + '" style="--i:' + i + '"><span class="ov-chip-icon" aria-hidden="true">' + NEED_ICON[icon] + '</span><span class="ov-chip-text"><b>' + esc(text) + '</b><small>' + small + '</small></span><span class="ov-chip-go" aria-hidden="true">›</span></a>').join('')
      : '<span class="ov-chip" data-kind="clear" style="--i:0"><span class="ov-chip-icon" aria-hidden="true">' + NEED_ICON.clear + '</span><span class="ov-chip-text"><b>You\'re all caught up</b><small>Nothing waits for you or the admin</small></span></span>';
    if (box.dataset.drawn !== html) { box.innerHTML = html; box.dataset.drawn = html; }
  };

  const watch = new MutationObserver(copy);
  ['dashboardEmployeePosition', 'dashboardEmployeeNumber', 'moTimeIn', 'moTimeOut', 'moStateText', 'dashboardLeaveSick', 'dashboardLeaveVacation', 'dashboardLeaveSil']
    .forEach((id) => { if ($(id)) watch.observe($(id), { childList: true, characterData: true, subtree: true }); });
  const todayCard = document.querySelector('.mo-today');
  if (todayCard) watch.observe(todayCard, { attributes: true, attributeFilter: ['data-state'] });
  window.addEventListener('current-user-updated', copy); // (an allowance the admin changed)
  copy();

  // ----- Attendance: the pay period running today, counted as payroll counts it (/api/my-attendance-summary) -----
  async function attendance() {
    const s = await get('/api/my-attendance-summary');
    if (!s) { set('dmAttPeriod', 'Not available right now'); set('ovFigOnTimeNote', 'Not available right now'); set('pfOnTimeNote', 'Not available'); return; }
    set('dmAttPeriod', 'This pay period · ' + range(s.period_start, s.period_end));
    countTo('dmAttOnTime', String(s.on_time));
    countTo('dmAttLate', String(s.late));
    countTo('dmAttAbsent', String(s.absent));
    countTo('dmAttLeave', String(s.leave));
    // (part 2: the ring - each kind of day its share of the workdays counted so far, on time first, drawn in on each
    // visit; in the middle the share on time)
    const days = Number(s.workdays) || (s.on_time + s.late + s.absent + s.leave);
    const arcs = $('dmAttArcs');
    if (arcs) {
      const kinds = [['on-time', s.on_time], ['late', s.late], ['absent', s.absent], ['leave', s.leave]].filter(([, n]) => Number(n) > 0);
      const gap = kinds.length > 1 ? 1.4 : 0;
      let at = 0;
      const html = days ? kinds.map(([kind, n], i) => {
        const share = Math.min(100 - at, Number(n) / days * 100);
        const arc = '<circle class="dm-arc" data-k="' + kind + '" cx="60" cy="60" r="50" pathLength="100" style="--len:' + Math.max(0, share - gap).toFixed(2) + ';--off:' + at.toFixed(2) + ';--i:' + i + '"/>';
        at += share;
        return arc;
      }).join('') : '';
      if (arcs.dataset.drawn !== html) { arcs.innerHTML = html; arcs.dataset.drawn = html; }
    }
    countTo('dmAttRate', days ? Math.round(s.on_time / days * 100) + '%' : '—');
    // (the Command center's figure: on time of the workdays counted so far)
    countTo('ovFigOnTime', s.on_time + ' of ' + (s.workdays || (s.on_time + s.late + s.absent + s.leave)));
    set('ovFigOnTimeNote', [s.late ? s.late + ' late' : '', s.absent ? s.absent + ' absent' : '', s.leave ? s.leave + ' on leave' : ''].filter(Boolean).join(' · ') || 'Every counted day on time');
    // (phones: the same, in a small tile - "4 of 9", "1 late · 2 absent")
    countTo('pfOnTime', s.on_time + ' of ' + (s.workdays || (s.on_time + s.late + s.absent + s.leave)));
    set('pfOnTimeNote', [s.late ? s.late + ' late' : '', s.absent ? s.absent + ' absent' : '', s.leave ? s.leave + ' leave' : ''].filter(Boolean).join(' · ') || 'All on time');
    // how far the period is counted: "Counted through Thu, Oct 22 · 9 of 11 workdays"
    const note = $('dmAttNote');
    if (note) {
      note.hidden = !s.counted_through;
      if (s.counted_through) note.textContent = (s.final ? 'Whole period counted' : 'Counted through ' + day(s.counted_through).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })) + ' · ' + s.workdays + (s.workdays === 1 ? ' workday' : ' workdays');
    }
  }

  // ----- Payroll: the next payday (payroll-calendar.js with HR's dates), the last final payslip's take-home, to sign -----
  // (take-home as payslips.js works it out: every earning less the deductions)
  const EARN = ['basic', 'allowance', 'transport_allowance', 'medical_allowance', 'overtime', 'night_diff', 'excess_pay', 'holiday_regular_pay', 'holiday_special_pay', 'custom_pay'];
  const net = (p) => Math.round((EARN.reduce((sum, k) => sum + (Number(p[k]) || 0), 0) - (Number(p.deductions) || 0)) * 100) / 100 || 0;
  const isOpen = (p) => !!(p && p.attendance_detail && typeof p.attendance_detail === 'object' && p.attendance_detail.open === true);
  const peso = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' });
  // (the payroll dates the page itself has just read for its chart - employee-dashboard.html - so they are not asked twice)
  const payrollDates = async () => (window.hrPayrollDates && await window.hrPayrollDates) || get('/api/payroll-dates');
  async function payroll() {
    const [slips, dates] = await Promise.all([get('/api/payslips'), payrollDates()]);
    if (window.PayrollCalendar) {
      const now = new Date(), today = ymd(now), saved = Array.isArray(dates) ? dates : [];
      const paydays = [-1, 0, 1].flatMap((add) => { const d = new Date(now.getFullYear(), now.getMonth() + add, 1); return window.PayrollCalendar.schedule(d.getFullYear(), d.getMonth() + 1, saved).map((p) => p.release); });
      const keys = paydays.map((d) => d.toISOString().slice(0, 10)).sort();
      const next = keys.find((key) => key >= today), before = keys.filter((key) => key < today).pop();
      if (next) {
        const left = Math.round((Date.parse(next + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 86400000);
        set('dmPayNext', day(next).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }));
        set('dmPayNextIn', left === 0 ? 'Today' : left === 1 ? 'Tomorrow' : 'In ' + left + ' days');
        set('ovFigPayday', left === 0 ? 'Today' : left === 1 ? 'Tomorrow' : 'In ' + left + ' days');
        set('ovFigPaydayNote', day(next).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }));
        // (part 2: how far the pay period has gone - the days since the last payday, of the days between the two)
        const md = (key) => day(key).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        const span = before ? Math.round((Date.parse(next + 'T00:00:00Z') - Date.parse(before + 'T00:00:00Z')) / 86400000) : 0;
        set('dmPayFrom', before ? 'Last payday ' + md(before) : '');
        set('dmPayTo', left === 0 ? 'Payday today' : left + (left === 1 ? ' day' : ' days') + ' to go');
        if ($('dmPayBar')) $('dmPayBar').style.width = (span ? Math.max(4, Math.min(100, Math.round((span - left) / span * 100))) : 100) + '%';
        // (phones: "In 5 days", "Tue, Dec 15" and the same bar, in a small tile)
        set('pfPayday', left === 0 ? 'Today' : left === 1 ? 'Tomorrow' : 'In ' + left + ' days');
        set('pfPaydayNote', day(next).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }));
        if ($('pfPaydayBar')) $('pfPaydayBar').style.width = (span ? Math.max(4, Math.min(100, Math.round((span - left) / span * 100))) : 100) + '%';
      }
    }
    if (!Array.isArray(slips)) { set('dmPayLastWhich', 'Not available right now'); set('ovFigPayNote', 'Not available right now'); set('pfPayNote', 'Not available'); needs.sign = 0; renderNeeds(); return; }
    const last = slips.find((p) => !isOpen(p));
    if (last) {
      const [y, m] = String(last.month).split('-').map(Number);
      countTo('dmPayLast', peso.format(net(last)));
      set('dmPayLastWhich', (Number(last.period) === 2 ? '30th' : '15th') + ' payroll · ' + new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }));
      countTo('ovFigPay', peso.format(net(last)));
      set('ovFigPayNote', (Number(last.period) === 2 ? '30th' : '15th') + ' payroll · ' + new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'short', year: 'numeric' }));
      // (phones: the amount without centavos, to fit a small tile - "₱8,840" - and "30th · Nov")
      countTo('pfPay', '₱' + Math.round(net(last)).toLocaleString('en-US'));
      set('pfPayNote', (Number(last.period) === 2 ? '30th' : '15th') + ' · ' + new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'short' }));
    } else { set('dmPayLast', '—'); set('dmPayLastWhich', 'No payslip yet'); set('ovFigPay', '—'); set('ovFigPayNote', 'No payslip yet'); set('pfPay', '—'); set('pfPayNote', 'No payslip yet'); }
    const toSign = slips.filter((p) => !isOpen(p) && (p.signature_state || 'unsigned') !== 'signed').length;
    set('dmPaySign', toSign ? toSign + (toSign === 1 ? ' payslip' : ' payslips') : 'All signed');
    $('dmPaySign')?.closest('div')?.setAttribute('data-state', toSign ? 'to-sign' : 'done');
    needs.sign = toSign;
    renderNeeds();
  }

  // ----- Filings: what still waits, counted as the Filings tabs count it (filings-tabs.js) -----
  async function filings() {
    const from = ymd(new Date(Date.now() - 92 * 86400000));
    const [leaves, overtime, incidents] = await Promise.all([get('/api/leave-requests'), get('/api/overtime/queue?from=' + from), get('/api/incident-reports')]);
    const show = (id, n, word) => { set(id, n ? n + ' ' + word : 'None'); $(id)?.closest('div')?.setAttribute('data-state', n ? 'waiting' : 'clear'); };
    show('dmWaitLeave', Array.isArray(leaves) ? leaves.filter((l) => /^pending$/i.test(String(l.status || '').trim())).length : 0, 'waiting');
    show('dmWaitOvertime', Array.isArray(overtime) ? overtime.filter((i) => i.status === 'pending').length : 0, 'waiting');
    show('dmWaitIncident', Array.isArray(incidents) ? incidents.filter((i) => !/^(resolved|closed|dismissed|rejected)$/i.test(String(i.status || '').trim())).length : 0, 'open');
    needs.leave = Array.isArray(leaves) ? leaves.filter((l) => /^pending$/i.test(String(l.status || '').trim())).length : 0;
    needs.overtime = Array.isArray(overtime) ? overtime.filter((i) => i.status === 'pending').length : 0;
    needs.incident = Array.isArray(incidents) ? incidents.filter((i) => !/^(resolved|closed|dismissed|rejected)$/i.test(String(i.status || '').trim())).length : 0;
    renderNeeds();
  }

  // ----- Announcements: the latest three -----
  async function announcements() {
    const list = $('dmNews');
    const items = await get('/api/announcements');
    if (!list) return;
    if (!Array.isArray(items)) { list.innerHTML = '<li class="dm-news-empty">Announcements are unavailable right now.</li>'; return; }
    const latest = items.slice().sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).slice(0, 3);
    list.innerHTML = latest.length ? latest.map((item) => {
      const event = !!item.event_date, when = event ? day(item.event_date) : new Date(item.created_at);
      const tile = '<span class="dm-news-date"><small>' + esc(when.toLocaleDateString('en-US', { month: 'short' })) + '</small><b>' + when.getDate() + '</b></span>';
      return '<li><a href="/announcements.html?message=announcement-' + encodeURIComponent(item.id) + '"' + (event ? ' data-kind="event"' : '') + '>' + tile +
        '<span class="dm-news-text"><strong>' + esc(item.title || 'Untitled announcement') + '</strong><small>' + (event ? 'Event' : 'Announcement') + (Date.now() - new Date(item.created_at) < 3 * 86400000 ? '<em class="dm-news-new">New</em>' : '') + '</small></span><span class="dm-news-go" aria-hidden="true">›</span></a></li>';
    }).join('') : '<li class="dm-news-empty">No announcements yet.</li>';
  }

  // When the cards read (2026-10-26: measured with 1000 employees, the dashboard went from instant to 13 s at 8 AM, as the
  // cards read eight things on every phone too and again every minute):
  // - only where they show: screens wider than 700 px (dashboard-modules.css). A phone never reads for hidden cards; a
  //   window widened later reads then.
  // - at the same moment as the page's own reads, so the announcements and leave filings both ask for are one request
  //   (app.js shares a request made within 0.25 s; read a second later, they were asked twice - measured)
  // - again when something changed (hr-data-changed, from app.js, as every page follows changes) or when the page is
  //   looked at again after a minute away - no timer. Never two reads at once: one asked meanwhile runs after.
  // - phones (owner, 2026-12-10, the navy Today card's figures and chips: chose "Read them, after the page"): the same reads
  //   but the announcements (phones show them in the Events tab), only once the page's own reads are done (its
  //   'hr-overview-drawn'; or 5 s after it opened, if that never comes), only while the Overview tab is shown, and again on
  //   the same rules as computers - when the Overview tab comes back after a minute or more, too.
  const wide = matchMedia('(min-width: 701px)');
  const board = document.querySelector('.dashboard[data-mobile-tab]');
  const overviewShown = () => wide.matches || !board || board.dataset.mobileTab !== 'events';
  let readAt = 0, reading = false, again = false, pageDrawn = false;
  const load = async () => {
    if (document.hidden || (!wide.matches && (!pageDrawn || !overviewShown()))) return;
    if (reading) { again = true; return; }
    reading = true;
    try { await Promise.all(wide.matches ? [attendance(), payroll(), filings(), announcements()] : [attendance(), payroll(), filings()]); }
    finally { reading = false; readAt = Date.now(); if (again) { again = false; load(); } }
  };
  load();
  const drawn = () => { if (pageDrawn) return; pageDrawn = true; if (!wide.matches) load(); };
  if (window.hrOverviewDrawn) drawn(); // (the page may be done before this file runs)
  else { window.addEventListener('hr-overview-drawn', drawn, { once: true }); setTimeout(drawn, 5000); }
  if (board) new MutationObserver(() => { if (!wide.matches && overviewShown() && (!readAt || Date.now() - readAt > 60000)) load(); }).observe(board, { attributes: true, attributeFilter: ['data-mobile-tab'] });
  wide.addEventListener('change', () => { if (wide.matches && !readAt) load(); });
  window.addEventListener('hr-data-changed', load);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - readAt > 60000) load(); });
})();
