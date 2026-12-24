// Employee Overtime module (owner's rules, 2026-10-08): the employee files the overtime they worked — the day, the
// hours (in half hours) and what it was for. HR approves or declines it in the admin Overtime module; approved hours
// are paid on that cutoff's payslip. A filing can be changed or cancelled until HR decides. Only filed overtime is
// overtime (since 2026-10-20, owner's rule): a late Time Out alone is not listed - the form shows it as a hint when filing. Data: /api/overtime/queue and /api/overtime/file.
// Computers (owner asked 2026-10-20 for a more modern, easier page): cards like the admin's, the form as numbered steps
// with the day's times as chips, and the list as a table (employee-overtime-web.css; the parts only a computer shows are
// marked data-web, the old ones data-phone). "HR" became plain words, phones too.
(() => {
  const list = document.getElementById('otList');
  const form = document.getElementById('otForm');
  if (!list || !form) return;
  const tilesEl = document.getElementById('otTiles');
  const head = document.getElementById('otHead');
  const web = window.matchMedia('(min-width: 701px)');
  const svg = (paths) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
  const ICON = {
    ok: svg('<circle cx="12" cy="12" r="9"/><path d="m8 12.3 2.7 2.7L16 9.6"/>'),
    wait: svg('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9.5 2.5h5"/>'),
    no: svg('<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6M15 9l-6 6"/>'),
    arrow: svg('<path d="M5 12h14M13 6l6 6-6 6"/>')
  };
  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ymd = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const dayOf = (text) => { const [y, m, d] = text.split('-').map(Number); return new Date(y, m - 1, d); };
  const hrs = (hours) => `${hours} ${Number(hours) === 1 ? 'hr' : 'hrs'}`;
  const clock = (hhmm) => { if (!hhmm) return '—'; const [h, m] = hhmm.split(':').map(Number); return new Date(2000, 0, 1, h, m).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); };
  const BACK_DAYS = 31;
  const today = () => ymd(new Date());
  const me = (() => { try { const user = JSON.parse(localStorage.getItem('hr-platform-current-user')); return user ? (user.id ?? user.employee_id) : null; } catch { return null; } })();
  // (closed: the server's note while filing is closed - the last 3 days of each cutoff, overtime.js filingClosed - else '';
  // windows: this month's closed stretches from the server, [['2026-11-13', '2026-11-15'], ...] - overtime.js closedWindows)
  const state = { items: [], punches: [], loaded: false, error: '', hours: 1, hoursTouched: false, busy: false, filter: '', closed: '', windows: [] };
  const dateInput = form.elements.date, reasonInput = form.elements.reason, output = form.querySelector('output');
  const hint = document.getElementById('otHint'), message = document.getElementById('otMessage'), submit = form.querySelector('[type=submit]'), formTitle = document.getElementById('otFormTitle');
  const rulesEl = document.getElementById('otRules');
  const itemOn = (date) => state.items.find((i) => i.date === date) || null;

  // "Before you file", always on top of the form (owner, 2026-11-11: "put a notice in there like they cannot apply when
  // cutoff etc", the closed days kept as they are): the rules the server holds a filing to, with this month's closed days;
  // while filing is closed the box turns amber and its title is the server's note (it replaces the amber note alone)
  const shortDay = (text) => dayOf(text).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const stretch = ([from, to]) => `${shortDay(from)}–${Number(to.slice(8))}`;
  function paintRules(closed) {
    if (!rulesEl) return;
    const month = state.windows.length ? ` (this month: ${state.windows.map(stretch).join(' and ')})` : '';
    rulesEl.innerHTML = `<b>${closed ? esc(closed) : 'Before you file'}</b><ul>`
      + `<li>No filing on the 13th to 15th and the last 3 days of each month${esc(month)}, while the admin prepares payroll.</li>`
      + '<li>You can change or cancel a filing until the admin decides. Only approved hours are paid.</li></ul>';
    rulesEl.classList.toggle('is-closed', !!closed);
  }

  // computers (2026-10-22): "File overtime" / "Update filing" animates like the Incident reports' "Submit report" (owner:
  // "do it also on the update filing") - "Sending…" with a spinner for at least 1.4 s, then green with a check that draws
  // itself ("Overtime filed" / "Filing updated") and back 2 s later; one shake when something is missing or it did not
  // go. The words sit in their own span and the animation keeps them while it runs. Phones keep the button as it is.
  submit.innerHTML = '<span class="osm-icon" aria-hidden="true"><span class="osm-spin"></span><svg class="osm-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span><span class="osm-label">File overtime</span>';
  const submitWords = submit.querySelector('.osm-label');
  const MIN_SENDING = 1400;
  const motion = (() => {
    let timer = 0, since = 0;
    const show = (look, words) => { clearTimeout(timer); submit.dataset.osm = look; if (words) submitWords.textContent = words; };
    const idle = () => { clearTimeout(timer); delete submit.dataset.osm; paintForm(); };
    const wait = () => new Promise((resolve) => { timer = setTimeout(resolve, Math.max(0, MIN_SENDING - (Date.now() - since))); });
    const shake = () => { if (!web.matches) return; show('error'); timer = setTimeout(idle, 500); };
    return {
      start() { if (web.matches) { since = Date.now(); show('sending', 'Sending…'); } },
      async sent(words) {
        if (submit.dataset.osm !== 'sending') return;
        await wait();
        show('sent', words);
        timer = setTimeout(() => { show('back'); paintForm(); timer = setTimeout(idle, 450); }, 2000);
      },
      async failed() { if (submit.dataset.osm === 'sending') await wait(); shake(); },
      shake,
    };
  })();

  // computers (2026-10-21): one card at a time, like Leave - "My overtime" in the form's heading (with how many wait),
  // "File overtime" in the list's; "Change" on a filing opens the form. Phones too since 2026-10-26 (owner: "make the
  // separation of the my overtime the same on the leave"): the switch "File overtime | My overtime" under the strip,
  // like the Leave tab's "New request | Leave history".
  const parts = [...document.querySelectorAll('[data-ot-part]')], phoneSwitch = [...document.querySelectorAll('[data-ot-mobile]')];
  let part = 'form';
  // phones (owner 2026-10-27: "change the animation what i want is the same on the my reports"): the highlight slides to
  // the chosen part and the part slides in from that side, like Incidents' "New report | My reports" (filings-tabs.css)
  const glider = document.createElement('span');
  glider.className = 'mobile-switch-glider';
  glider.setAttribute('aria-hidden', 'true');
  document.querySelector('.ot-mobile-switch')?.prepend(glider);
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const placeGlider = (animate) => {
    const active = phoneSwitch.find((button) => button.dataset.otMobile === part);
    if (!active || !active.offsetWidth) return;
    glider.style.transition = animate && !reduced() ? '' : 'none';
    glider.style.width = active.offsetWidth + 'px';
    glider.style.transform = 'translateX(' + active.offsetLeft + 'px)';
    glider.classList.add('is-placed');
  };
  function showPart(next, moved) {
    const from = part;
    if (next) part = next;
    parts.forEach((panel) => { const off = panel.dataset.otPart !== part; panel.classList.toggle('ot-part-off', off); panel.inert = off; });
    phoneSwitch.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.otMobile === part)));
    placeGlider(moved && part !== from);
    const shown = parts.find((panel) => panel.dataset.otPart === part);
    if (moved && shown && !reduced()) {
      if (!web.matches) { if (part !== from) shown.animate([{ opacity: 0, transform: 'translateX(' + (part === 'list' ? 24 : -24) + 'px)' }, { opacity: 1, transform: 'none' }], { duration: 280, easing: 'cubic-bezier(.22, .61, .36, 1)' }); }
      else shown.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 180 });
    }
    return shown;
  }
  document.querySelectorAll('[data-ot-go]').forEach((button) => button.addEventListener('click', () => {
    showPart(button.dataset.otGo, true)?.querySelector('[data-ot-go]')?.focus({ preventScroll: true });
  }));
  phoneSwitch.forEach((button) => button.addEventListener('click', () => showPart(button.dataset.otMobile, true)));
  web.addEventListener('change', () => showPart());
  addEventListener('resize', () => placeGlider(false));
  showPart();
  requestAnimationFrame(() => placeGlider(false));

  // that day's first time in and last time out, and the overtime attendance shows for it (work-schedule.js)
  function attendanceOn(date) {
    const day = dayOf(date);
    const same = (stamp) => { const d = new Date(stamp); return d.getFullYear() === day.getFullYear() && d.getMonth() === day.getMonth() && d.getDate() === day.getDate(); };
    const stamps = (type) => state.punches.filter((p) => String(p.attendance_type || '').toLowerCase() === type && same(p.timestamp)).map((p) => new Date(p.timestamp).getTime());
    const ins = stamps('time in'), outs = stamps('time out');
    const first = ins.length ? new Date(Math.min(...ins)) : null, last = outs.length ? new Date(Math.max(...outs)) : null;
    const fmt = (d) => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    const found = first && last && last > first && window.WorkSchedule ? WorkSchedule.overtimeHours(date, last.getHours(), last.getMinutes()) : 0;
    return { timeIn: first ? fmt(first) : '', timeOut: last ? fmt(last) : '', found };
  }

  function paintForm() {
    const date = dateInput.value;
    const existing = date ? itemOn(date) : null;
    const filed = existing && existing.status === 'pending' && existing.source === 'filed';
    const decided = existing && existing.status !== 'pending';
    // (closed: the note on top, the fields greyed out and nothing to send)
    const closed = state.closed;
    paintRules(closed);
    form.classList.toggle('is-closed', !!closed);
    dateInput.disabled = reasonInput.disabled = !!closed;
    output.textContent = hrs(state.hours);
    form.querySelector('[data-ot-step="-0.5"]').disabled = state.busy || !!closed || state.hours <= 0.5;
    form.querySelector('[data-ot-step="0.5"]').disabled = state.busy || !!closed || state.hours >= 16;
    formTitle.textContent = filed ? 'Change your filing' : 'File overtime';
    if (!submit.dataset.osm || submit.dataset.osm === 'back') submitWords.textContent = state.busy ? 'Sending…' : filed ? 'Update filing' : 'File overtime';
    submit.disabled = state.busy || !!decided || !date || !!closed;
    if (!date || closed) { hint.hidden = true; return; }
    const att = attendanceOn(date);
    const seen = att.timeIn || att.timeOut ? `That day: time in <b>${esc(att.timeIn || '—')}</b> · time out <b>${esc(att.timeOut || '—')}</b>. ` : 'No time in or time out is recorded for that day. ';
    hint.hidden = false;
    const done = `The admin already ${existing && existing.status === 'approved' ? `approved <b>${hrs(existing.hours)}</b>` : 'declined overtime'} for this day, so it cannot be filed again.`;
    // phones: the sentence; computers: the day's times and what attendance found as chips, a line only when it helps
    const chip = (label, value) => `<span class="ot-day-chip"><small>${label}</small>${esc(value || '—')}</span>`;
    const chips = `<span class="ot-day-chips">${chip('In', att.timeIn)}${chip('Out', att.timeOut)}<span class="ot-day-chip is-${att.found ? 'found' : 'none'}">${att.found ? `${hrs(att.found)} found` : 'No overtime found'}</span></span>`
      + (att.found ? '' : '<span class="ot-day-note">Say clearly what the work was — the admin will check it.</span>');
    hint.innerHTML = decided ? done
      : `<span data-phone>${seen + (att.found ? `Attendance shows <b>${hrs(att.found)}</b> of overtime.` : 'Attendance shows no overtime, so say clearly what the work was — the admin will check it.')}</span><span class="ot-day" data-web>${chips}</span>`;
    hint.dataset.decided = decided ? 'yes' : '';
  }

  // choosing a day: a filing that still waits is loaded to be changed; else the hours start from what attendance found
  function pickDate() {
    const existing = dateInput.value ? itemOn(dateInput.value) : null;
    if (existing && existing.status === 'pending' && existing.source === 'filed') { state.hours = Number(existing.requested_hours) || 1; reasonInput.value = existing.reason || ''; state.hoursTouched = true; }
    else if (!state.hoursTouched && dateInput.value) { const found = attendanceOn(dateInput.value).found; state.hours = found || 1; }
    paintForm();
  }

  function renderTiles() {
    const month = today().slice(0, 7), monthName = new Date().toLocaleDateString('en-US', { month: 'long' });
    const approved = state.items.filter((i) => i.status === 'approved' && i.date.startsWith(month));
    const hours = approved.reduce((sum, i) => sum + Math.round(Number(i.hours) * 2), 0) / 2;
    const waiting = state.items.filter((i) => i.status === 'pending').length;
    const declined = state.items.filter((i) => i.status === 'declined' && i.date.startsWith(month)).length;
    // (how many wait, on the "My overtime" buttons: the computer's, and the phone switch's since 2026-10-27)
    document.querySelectorAll('[data-ot-go="list"] b, [data-ot-mobile="list"] b').forEach((badge) => { badge.textContent = waiting; badge.hidden = !waiting; });
    const monthHours = document.getElementById('otMonthHours');
    if (monthHours) { monthHours.textContent = hours ? `${hrs(hours)} approved in ${monthName}` : ''; monthHours.hidden = !hours; }
    // (computers: short names, the month in the caption, an icon tile - like the admin's cards)
    const wide = web.matches;
    tilesEl.innerHTML = [
      ['green', ICON.ok, wide ? 'Approved' : `Approved in ${monthName}`, `${hours}<em>${hours === 1 ? 'hr' : 'hrs'}</em>`, wide ? `${monthName} · paid on your payslip` : 'Paid on your payslip'],
      ['violet', ICON.wait, 'Waiting for approval', waiting, waiting ? 'The admin will approve or decline' : 'Nothing is waiting'],
      ['grey', ICON.no, wide ? 'Not approved' : `Not approved in ${monthName}`, declined, wide ? `${monthName} · not paid` : 'Not paid']
    ].map(([tone, icon, label, value, caption]) => `<div class="ot-tile" data-tone="${tone}"><span>${label}</span><i class="ot-tile-ico" aria-hidden="true" data-web>${icon}</i><strong>${value}</strong><small>${caption}</small></div>`).join('');
  }

  function card(item) {
    const date = dayOf(item.date);
    const status = item.status === 'approved' ? `Approved · ${hrs(item.hours)}` : item.status === 'declined' ? 'Not approved' : 'Waiting for approval';
    const facts = [['Time in', clock(item.time_in)], ['Time out', clock(item.time_out)]];
    if (item.requested_hours) facts.push(['You asked', hrs(item.requested_hours), true]);
    if (item.found_hours) facts.push(['Attendance found', hrs(item.found_hours)]);
    const filedPending = item.status === 'pending' && item.source === 'filed', foundOnly = item.status === 'pending' && item.source === 'attendance';
    const actions = filedPending ? `<button type="button" class="ot-btn" data-ot-act="cancel">Cancel filing</button>${state.closed ? '' : '<button type="button" class="ot-btn" data-ot-act="edit">Change</button>'}`
      : foundOnly ? `<span>Found by attendance · the admin will review it</span>${state.closed ? '' : '<button type="button" class="ot-btn" data-ot-act="edit">Add a reason</button>'}` : '';
    // computers: the times and the hours asked in columns of their own
    const times = `<div class="ot-time" data-web>${item.time_in || item.time_out ? `${esc(clock(item.time_in))}${ICON.arrow}${esc(clock(item.time_out))}` : '<span>No time recorded</span>'}</div>`;
    const asked = `<div class="ot-asked" data-web>${item.requested_hours ? hrs(item.requested_hours) : '—'}</div>`;
    // phones (2026-10-26, "Status tabs + compact cards"): the hours as the card's title (no line with the times under the
    // day since 2026-10-27, owner: "removed this"; the day of the week in the date tile and no date under the hours since
    // 2026-10-27, owner: "removed the first picture … add like monday, tuesday")
    const big = item.status === 'approved' ? `${hrs(item.hours)} approved` : item.status === 'declined' ? 'Not approved'
      : item.requested_hours ? `${hrs(item.requested_hours)} asked` : item.found_hours ? `${hrs(item.found_hours)} found` : 'Waiting for approval';
    return `<li class="ot-card" data-status="${item.status}" data-ot-date="${item.date}">
      <button type="button" class="ot-open" data-ot-act="open" aria-haspopup="dialog">See details for ${date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</button>
      <span class="ot-date-tile" aria-hidden="true"><small>${date.toLocaleDateString('en-US', { month: 'short' })}</small><b>${date.getDate()}</b><i data-phone>${date.toLocaleDateString('en-US', { weekday: 'short' })}</i></span>
      <strong class="ot-big" data-phone>${big}</strong>
      <div class="ot-who"><strong><span data-web>${date.toLocaleDateString('en-US', { weekday: 'long' })}</span></strong><span>${item.source === 'filed' ? 'You filed this' : item.source === 'attendance' ? 'Found by attendance' : 'Added by the admin'}</span></div>
      ${times}${asked}
      <div class="ot-state"><span class="ot-chip is-${item.status}">${status}</span></div>
      <dl class="ot-facts">${facts.map(([label, value, key]) => `<div${key ? ' class="is-key"' : ''}><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>
      ${item.reason ? `<p class="ot-reason"><b><span data-web>Reason:</span><span data-phone>Reason</span></b> ${esc(item.reason)}</p>` : ''}${item.admin_note ? `<p class="ot-reason"><b><span data-web>Note from the admin:</span><span data-phone>Admin's note</span></b> ${esc(item.admin_note)}</p>` : ''}
      ${actions ? `<div class="ot-actions">${actions}</div>` : ''}</li>`;
  }

  // computers (2026-10-21): the totals inside My overtime as Leave history's status tabs - Waiting for approval, Approved,
  // Not approved, each with its number; a tab shows only its filings (to begin with the first that has any; after filing,
  // Waiting). Phones too since 2026-10-26 ("Status tabs + compact cards"), with short names; since 2026-10-27 in the
  // Incidents tabs' design there (employee-overtime-phone.css).
  const TABS = [['pending', 'Waiting for approval', 'Waiting'], ['approved', 'Approved', 'Approved'], ['declined', 'Not approved', 'Declined']];
  const NONE = { pending: 'Nothing is waiting for approval', approved: 'No approved overtime yet', declined: 'Nothing was declined' };
  const tabsEl = document.getElementById('otStatusTabs');
  // phones (owner 2026-10-27: "the waiting, approved, declined is not the same animation on the leave fix it"): the chosen
  // tab's highlight slides across, as Leave history's (app.js placeLeaveHistoryGlider); with `from` (the old tab's box) it
  // slides from there
  function placeStatusGlider(from) {
    const glider = tabsEl && tabsEl.querySelector('.ot-stab-glider');
    const active = tabsEl && tabsEl.querySelector('.ot-stab[aria-selected="true"]');
    if (!glider || !active || !active.offsetWidth) return;
    const place = (box) => { glider.style.width = box.width + 'px'; glider.style.transform = 'translateX(' + box.left + 'px)'; };
    glider.style.transition = 'none';
    place(from || { left: active.offsetLeft, width: active.offsetWidth });
    glider.classList.add('is-placed');
    if (!from || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    void glider.offsetWidth;
    glider.style.transition = '';
    place({ left: active.offsetLeft, width: active.offsetWidth });
  }
  function renderList() {
    const tabbed = !!tabsEl;
    if (state.loaded && !state.filter) state.filter = (TABS.find(([key]) => state.items.some((i) => i.status === key)) || TABS[0])[0];
    const shown = tabbed ? state.items.filter((i) => i.status === state.filter) : state.items;
    if (tabsEl) {
      tabsEl.hidden = !state.loaded;
      tabsEl.innerHTML = '<span class="ot-stab-glider" aria-hidden="true"></span>' + TABS.map(([key, label, short]) => `<button type="button" role="tab" class="ot-stab ot-stab-${key}" data-ot-filter="${key}" aria-selected="${key === state.filter}">${short === label ? label : `<span data-web>${label}</span><span data-phone>${short}</span>`}<b>${state.items.filter((i) => i.status === key).length}</b></button>`).join('');
      placeStatusGlider();
    }
    if (head) head.hidden = !(state.loaded && shown.length);
    if (!state.loaded) { list.innerHTML = `<li class="ot-load"${state.error ? ' data-tone="error"' : ''}>${esc(state.error || 'Loading your overtime…')}</li>`; return; }
    list.innerHTML = shown.length ? shown.map(card).join('') : state.items.length ? `<li class="ot-empty"><strong>${NONE[state.filter]}</strong></li>`
      : '<li class="ot-empty"><strong>No overtime yet</strong><p>File the overtime you worked with the form. Once it is approved, it is paid on your payslip.</p></li>';
    refreshDetail();
  }

  // prefill: load the day's waiting filing into the form (on opening, after filing, on choosing a day) — a refresh in
  // the background never overwrites what is being typed
  async function load(prefill = false) {
    try {
      const from = ymd(new Date(Date.now() - 92 * 86400000));
      const [queue, punches] = await Promise.all([
        fetch('/api/overtime/queue?from=' + from, { cache: 'no-store' }),
        me == null ? Promise.resolve(null) : fetch('/api/attendance-history/' + encodeURIComponent(me) + '?photos=0').catch(() => null)
      ]);
      if (!queue.ok) throw new Error((await queue.json().catch(() => ({}))).message || 'Your overtime could not be loaded. Sign in again and try again.');
      state.closed = queue.headers.get('X-Filing-Closed') || '';
      state.windows = (queue.headers.get('X-Filing-Windows') || '').split(',').map((part) => part.split('/')).filter((pair) => pair.length === 2 && pair.every((day) => /^\d{4}-\d{2}-\d{2}$/.test(day)));
      const items = await queue.json();
      state.items = Array.isArray(items) ? items : [];
      if (punches && punches.ok) { const rows = await punches.json().catch(() => []); if (Array.isArray(rows)) state.punches = rows; }
      state.loaded = true;
      state.error = '';
    } catch (error) {
      if (!state.loaded) state.error = error.message || 'Your overtime could not be loaded.';
    }
    renderTiles();
    renderList();
    if (prefill) pickDate(); else paintForm();
  }

  const say = (text, tone = '') => { message.textContent = text; message.dataset.tone = tone; };

  // A filing's details (owner 2026-10-27: "in my overtime can you do the row clickable just like on the leave history";
  // chose "Phones and computers"): a row (computers) or card (phones) opens a window like Leave history's - the day and its
  // status on top, the steps (filed, under review, decided), the admin's note once decided, the hours and the times, the
  // reason, and for a waiting filing Cancel filing / Change. Phones: a sheet from the bottom, swiped down to close
  // (overtime-detail.css).
  const detail = document.createElement('div');
  detail.id = 'otDetail';
  detail.hidden = true;
  document.body.append(detail);
  let detailDate = '', detailShown = '';
  const stamp = (value) => {
    const d = value ? new Date(value) : null;
    return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) + ' · ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '';
  };
  function detailHtml(item) {
    const tone = item.status === 'approved' ? 'approved' : item.status === 'declined' ? 'declined' : 'pending';
    const word = tone === 'approved' ? 'Approved' : tone === 'declined' ? 'Not approved' : 'Waiting for approval';
    const decided = tone !== 'pending';
    const day = dayOf(item.date).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
    const steps = [
      [item.source === 'attendance' ? 'Found' : item.source === 'filed' ? 'Filed' : 'Added', stamp(item.filed_at) || (item.source === 'attendance' ? 'Found by attendance' : item.source === 'filed' ? 'You filed this' : 'Added by the admin'), 'done'],
      ['Under review', decided ? 'Reviewed by the admin' : 'Waiting for the admin', decided ? 'done' : 'current'],
      [decided ? word : 'Decision', stamp(item.decided_at) || (decided ? word : 'Not decided yet'), decided ? 'done' : 'upcoming']
    ];
    const hours = tone === 'approved' ? `${hrs(item.hours)} approved` : item.requested_hours ? `${hrs(item.requested_hours)} asked` : item.found_hours ? `${hrs(item.found_hours)} found` : '—';
    // (phones: no Time in / Time out boxes - the card shows them; owner 2026-10-27, "removed this")
    const tiles = [['Hours', hours, true], ['Time in', clock(item.time_in), false, true], ['Time out', clock(item.time_out), false, true]];
    if (item.found_hours) tiles.push(['Attendance found', hrs(item.found_hours)]);
    const verdict = decided ? `<section class="od-verdict"><div class="od-verdict-head"><span class="od-verdict-icon" aria-hidden="true">${tone === 'approved' ? '✓' : '✕'}</span><div><h4>${word}</h4><small>${esc(stamp(item.decided_at) || 'Decided by the admin')}</small></div></div>`
      + `<p${item.admin_note ? '' : ' class="is-muted"'}>${esc(item.admin_note || 'The admin didn’t add a note for this decision.')}</p></section>` : '';
    const filedPending = item.status === 'pending' && item.source === 'filed', foundOnly = item.status === 'pending' && item.source === 'attendance';
    const actions = filedPending ? '<button type="button" class="od-btn" data-od-act="cancel">Cancel filing</button><button type="button" class="od-btn is-primary" data-od-act="edit">Change</button>'
      : foundOnly ? '<button type="button" class="od-btn is-primary" data-od-act="edit">Add a reason</button>' : '';
    return `<div class="od-overlay" role="dialog" aria-modal="true" aria-labelledby="otDetailTitle">
      <div class="od-card" data-tone="${tone}">
        <header class="od-head">
          <span class="od-icon" aria-hidden="true">${tone === 'approved' ? ICON.ok : tone === 'declined' ? ICON.no : ICON.wait}</span>
          <div class="od-head-text"><span class="od-eyebrow">Overtime</span><h3 id="otDetailTitle">${esc(day)}</h3></div>
          <span class="od-status">${word}</span>
          <button type="button" class="od-close" aria-label="Close the overtime details">×</button>
        </header>
        <div class="od-body">
          <ol class="od-steps" aria-label="Filing progress">${steps.map(([label, note, step]) => `<li class="od-step ${step}"><span class="od-step-dot" aria-hidden="true"></span><strong>${label}</strong><small>${esc(note)}</small></li>`).join('')}</ol>
          ${verdict}
          <dl class="od-tiles" style="--od-n:${tiles.length}">${tiles.map(([label, value, key, web]) => `<div class="od-tile${key ? ' is-key' : ''}"${web ? ' data-web' : ''}><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>
          <section class="od-block"><h4>Reason</h4><p${item.reason ? '' : ' class="is-muted"'}>${esc(item.reason || 'No reason was given.')}</p></section>
        </div>
        ${actions ? `<div class="od-foot">${actions}</div>` : ''}
      </div>
    </div>`;
  }
  // phones: the sheet follows a finger dragged down (from anywhere while its body is at the top) and closes past 70px or on
  // a quick flick, like Leave history's
  function swipeDown(card) {
    const phone = window.matchMedia('(max-width: 700px)');
    let startY = null, since = 0, distance = 0, dragging = false;
    card.addEventListener('touchstart', (event) => {
      startY = null;
      if (!phone.matches || event.touches.length !== 1 || event.target.closest('button')) return;
      const body = card.querySelector('.od-body');
      if (body && body.contains(event.target) && body.scrollTop > 0) return;
      startY = event.touches[0].clientY; since = Date.now(); distance = 0; dragging = false;
    }, { passive: true });
    card.addEventListener('touchmove', (event) => {
      if (startY === null) return;
      distance = event.touches[0].clientY - startY;
      if (!dragging) {
        if (distance < 8) { if (distance < 0) startY = null; return; }
        dragging = true;
        card.style.animation = 'none';
        card.style.transition = 'none';
      }
      event.preventDefault();
      card.style.transform = `translateY(${Math.max(0, distance)}px)`;
    }, { passive: false });
    const end = () => {
      if (startY === null) return;
      startY = null;
      if (!dragging) return;
      dragging = false;
      const close = distance > 70 || (distance > 20 && distance / Math.max(1, Date.now() - since) > .5);
      card.style.transition = 'transform .2s ease';
      card.style.transform = close ? 'translateY(105%)' : '';
      setTimeout(() => { card.style.transition = ''; if (close) closeDetail({ swiped: true }); }, 210);
    };
    card.addEventListener('touchend', end);
    card.addEventListener('touchcancel', end);
  }
  const onDetailKey = (event) => { if (event.key === 'Escape') closeDetail(); };
  function showDetail(item, still) {
    const html = detailHtml(item);
    if (html === detailShown) return;
    detailShown = html;
    detail.innerHTML = html;
    const overlay = detail.querySelector('.od-overlay'), card = detail.querySelector('.od-card');
    if (still) overlay.classList.add('is-static'); // (drawn again while open: no entrance)
    overlay.addEventListener('click', (event) => { if (event.target === overlay) closeDetail(); });
    detail.querySelector('.od-close').addEventListener('click', () => closeDetail());
    detail.querySelectorAll('[data-od-act]').forEach((button) => button.addEventListener('click', () => act(button.dataset.odAct, detailDate, button)));
    swipeDown(card);
  }
  function openDetail(date) {
    const item = itemOn(date);
    if (!item) return;
    detailDate = date;
    detailShown = '';
    detail.hidden = false;
    showDetail(item, false);
    document.removeEventListener('keydown', onDetailKey);
    document.addEventListener('keydown', onDetailKey);
    detail.querySelector('.od-close').focus({ preventScroll: true });
  }
  function closeDetail(options = {}) {
    if (detail.hidden) return;
    const overlay = detail.querySelector('.od-overlay'), date = detailDate;
    const finish = () => {
      document.removeEventListener('keydown', onDetailKey);
      detail.hidden = true;
      detail.innerHTML = '';
      detailShown = '';
      detailDate = '';
      if (!options.quiet) list.querySelector(`[data-ot-date="${date}"] .ot-open`)?.focus({ preventScroll: true });
    };
    if (options.now || options.swiped || !overlay || overlay.classList.contains('is-closing') || matchMedia('(prefers-reduced-motion: reduce)').matches) { finish(); return; }
    overlay.classList.remove('is-static');
    overlay.classList.add('is-closing');
    setTimeout(finish, 200);
  }
  // the list read again: the open window follows its filing; a filing that went (cancelled) closes it
  function refreshDetail() {
    if (detail.hidden || !detailDate) return;
    const item = itemOn(detailDate);
    if (item) showDetail(item, true); else closeDetail({ quiet: true });
  }

  form.addEventListener('click', (event) => {
    const step = event.target.closest('[data-ot-step]');
    if (!step || state.busy) return;
    state.hours = Math.min(16, Math.max(0.5, state.hours + Number(step.dataset.otStep)));
    state.hoursTouched = true;
    paintForm();
  });
  dateInput.addEventListener('change', () => { state.hoursTouched = false; say(''); pickDate(); });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (state.busy) return;
    const date = dateInput.value, reason = reasonInput.value.trim();
    if (!date) { say('Choose the day you worked overtime.', 'error'); motion.shake(); return; }
    if (reason.length < 3) { say('Say what the overtime was for.', 'error'); reasonInput.focus(); motion.shake(); return; }
    state.busy = true;
    say('');
    motion.start();
    paintForm();
    try {
      const response = await fetch('/api/overtime/file', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ date, hours: state.hours, reason }) });
      const body = await response.json().catch(() => ({}));
      if (body.filingClosed) { state.closed = body.message; renderList(); }
      if (!response.ok) throw new Error(body.message || 'Your overtime was not filed. Try again.');
      reasonInput.value = '';
      state.hoursTouched = false;
      state.busy = false;
      state.filter = 'pending';
      await load(true);
      await motion.sent(/updated/i.test(body.message || '') ? 'Filing updated' : 'Overtime filed');
      say(body.message || 'Overtime filed. The admin will review it.', 'success');
    } catch (error) {
      state.busy = false;
      await motion.failed();
      paintForm();
      say(state.closed ? '' : error.message || 'Your overtime was not filed. Check the connection and try again.', 'error'); // (closed: the note on top says it)
    }
  });
  // a filing's actions, from its row / card or from its details: open them, change it (in the form), cancel it
  async function act(kind, date, button) {
    const item = itemOn(date);
    if (!item || state.busy) return;
    if (kind === 'open') { openDetail(date); return; }
    if (kind === 'edit') {
      closeDetail({ now: true, quiet: true });
      dateInput.value = date;
      state.hoursTouched = false;
      if (item.source !== 'filed') { state.hours = Number(item.found_hours) || 1; state.hoursTouched = true; reasonInput.value = ''; }
      say('');
      pickDate();
      showPart('form', true);
      form.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      reasonInput.focus({ preventScroll: true });
      return;
    }
    button.disabled = true;
    button.textContent = 'Cancelling…';
    try {
      const response = await fetch('/api/overtime/file?date=' + encodeURIComponent(date), { method: 'DELETE' });
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).message || 'The filing was not cancelled.');
      if (dateInput.value === date) { reasonInput.value = ''; state.hoursTouched = false; }
      await load(true);
      say('Filing cancelled.');
    } catch (error) { detailShown = ''; await load(); say(error.message || 'The filing was not cancelled. Try again.', 'error'); } // (its details drawn again)
  }
  // a click on a row / card opens its details; on one of its buttons, does what the button says
  list.addEventListener('click', (event) => {
    const button = event.target.closest('[data-ot-act]'), row = event.target.closest('.ot-card[data-ot-date]');
    if (button) act(button.dataset.otAct, button.closest('[data-ot-date]').dataset.otDate, button);
    else if (row && !event.target.closest('a, button, input, select, textarea, label')) act('open', row.dataset.otDate);
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !state.busy) load(); });
  web.addEventListener('change', () => { renderTiles(); renderList(); });
  if (tabsEl) tabsEl.addEventListener('click', (event) => {
    const tab = event.target.closest('[data-ot-filter]');
    if (!tab || tab.dataset.otFilter === state.filter) return;
    const order = TABS.map(([key]) => key);
    const direction = order.indexOf(tab.dataset.otFilter) > order.indexOf(state.filter) ? 1 : -1;
    const old = tabsEl.querySelector('.ot-stab[aria-selected="true"]');
    const from = old && old.offsetWidth ? { left: old.offsetLeft, width: old.offsetWidth } : null;
    state.filter = tab.dataset.otFilter;
    renderList();
    placeStatusGlider(from);
    tabsEl.querySelector(`[data-ot-filter="${state.filter}"]`)?.focus({ preventScroll: true });
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // (phones: the cards slide in from the chosen tab's side, one after another, as Leave history's do)
    if (web.matches) list.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 180 });
    else [...list.children].forEach((item, i) => item.animate([{ opacity: 0, transform: `translateX(${direction * 22}px)` }, { opacity: 1, transform: 'none' }],
      { duration: 300, delay: Math.min(i * 45, 225), easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' }));
  });
  // phones: the list can start hidden ("File overtime | My overtime"): its highlight is placed once it has a size
  document.addEventListener('click', (event) => { if (event.target.closest('[data-ot-mobile]')) setTimeout(() => placeStatusGlider(), 60); });
  addEventListener('resize', () => placeStatusGlider());

  dateInput.max = today();
  dateInput.min = ymd(new Date(Date.now() - BACK_DAYS * 86400000));
  dateInput.value = today();
  renderTiles();
  renderList();
  paintForm();
  load(true);
})();
