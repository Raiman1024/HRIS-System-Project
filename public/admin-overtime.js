// Admin Overtime module (owner's rules, 2026-10-08): everything that waits for HR in one place — overtime an employee
// filed, and overtime attendance found that nobody filed. HR approves (the hours can be changed, in half hours) or
// declines; a decision can be changed or removed. Only approved hours are paid: they fill the Overtime box of that
// cutoff's payslip. Data: /api/overtime/queue (overtime.js).
// Redesign (owner asked 2026-10-14: "make it modern look and professional make it more vibrant"), computers only: the
// KPI cards choose the list (the tab bar was taken away the same day: "removed this on the overtime" - computers and
// phones), the chosen card marked as on the Employees page, and the requests are a table - one line each
// under a header (employee, date and times, asked / found, the decision, the buttons), the reason under its line. The
// parts only a computer shows are marked data-web (admin-overtime.css); phones keep their cards exactly as they were.
// Month switch in the heading (owner asked 2026-10-20, like Payroll's): the chosen month is what the Approved and
// Declined cards count and their lists show; To approve always shows everything still waiting. On phones (owner,
// 2026-10-29) it sits under the cards' switch, in a card of its own.
(() => {
  const list = document.getElementById('otList');
  if (!list) return;
  const tilesEl = document.getElementById('otTiles');
  const search = document.getElementById('otSearch');
  const note = document.getElementById('otListNote');
  const head = document.getElementById('otHead');
  const countEl = document.getElementById('otCount');
  const panel = list.closest('.ot-panel');
  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ymd = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const dayOf = (text) => { const [y, m, d] = text.split('-').map(Number); return new Date(y, m - 1, d); };
  const hrs = (hours) => `${hours} ${Number(hours) === 1 ? 'hr' : 'hrs'}`;
  const clock = (hhmm) => { if (!hhmm) return '—'; const [h, m] = hhmm.split(':').map(Number); return new Date(2000, 0, 1, h, m).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); };
  const shortDay = (value) => { const d = new Date(value); return isNaN(d) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); };
  const initials = (name) => { const parts = String(name || '').trim().split(/\s+/).filter(Boolean); return parts.length ? (parts[0][0] + (parts[1] ? parts[1][0] : '')).toUpperCase() : '?'; };
  // the lists the KPI cards choose; "all" only from the address (?tab=all). (No "Filed by employees" card since 2026-10-20:
  // only filed overtime is overtime, so To approve is the filings waiting - owner's request.)
  const TABS = [['pending', 'Waiting for your decision'], ['approved', 'Approved overtime'], ['declined', 'Declined overtime'], ['all', 'All overtime']];
  const title = document.getElementById('otListTitle');
  const SOURCE = { filed: 'Filed by employee', attendance: 'Found by attendance', hr: 'Added by admin' };
  const state = { items: [], tab: 'pending', query: '', loaded: false, error: '', month: ymd(new Date()).slice(0, 7) };
  const thisMonth = () => ymd(new Date()).slice(0, 7);
  const monthName = (month, year) => new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1).toLocaleDateString('en-US', year ? { month: 'long', year: 'numeric' } : { month: 'long' });
  // the chosen month - on computers and, since 2026-10-29, on phones too (until then phones kept this month's cards
  // and the last three months' lists)
  const web = window.matchMedia('(min-width: 701px)');
  const shownMonth = () => state.month;
  // (Pending review shows everything still waiting, from any month: computers since 2026-10-20; phones too since
  // 2026-12-10 - they followed the chosen month from 2026-10-29 - with no month switch on that list, as Incident Reports'
  // - owner: "can you removed the calendar in the pending review so all the submitted will be there any date of it?";
  // chose "Leave + Overtime")
  const inMonth = (item) => item.date.startsWith(state.month) || item.status === 'pending';
  // computers (2026-10-30): the month control at the top of the list, as Leave & Filings' (renderMonthBar, below)
  const monthBar = document.getElementById('otMonthBar');
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const calendarIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4.5" width="18" height="16" rx="3"/><path d="M8 2.5v4M16 2.5v4M3 10h18"/></svg>';
  let pickerOpen = false, pickerYear = Number(state.month.slice(0, 4));
  // a notification about a filing HR already decided opens the page on that tab (?tab=approved / declined / all)
  const askedTab = new URLSearchParams(location.search).get('tab');
  if (TABS.some(([key]) => key === askedTab)) state.tab = askedTab;
  // the hours HR is offered first: what the employee asked for, else what attendance found
  const suggested = (item) => Number(item.requested_hours) || Number(item.found_hours) || 0.5;
  const keyOf = (item) => `${item.employee_id}|${item.date}`;
  const svg = (paths) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" data-web>${paths}</svg>`;
  const ICON = {
    wait: svg('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9.5 2.5h5"/>'),
    filed: svg('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>'),
    ok: svg('<path d="m5 12.5 4.2 4.2L19 7"/>'),
    okRound: svg('<circle cx="12" cy="12" r="9"/><path d="m8 12.3 2.7 2.7L16 9.6"/>'),
    no: svg('<path d="M7 7l10 10M17 7 7 17"/>'),
    noRound: svg('<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6M15 9l-6 6"/>'),
    eye: svg('<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>'),
    pen: svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>'),
    arrow: svg('<path d="M5 12h14M13 6l6 6-6 6"/>'),
    note: svg('<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/>'),
    search: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
    calm: svg('<path d="M20 6 9 17l-5-5"/>'),
    lock: svg('<rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>')
  };
  const CHIP_ICON = { pending: ICON.wait, approved: ICON.ok, declined: ICON.no };

  function renderTiles() {
    const month = shownMonth();
    const pending = state.items.filter((i) => i.status === 'pending');
    const approved = state.items.filter((i) => i.status === 'approved' && i.date.startsWith(month));
    const declined = state.items.filter((i) => i.status === 'declined' && i.date.startsWith(month));
    const hours = approved.reduce((sum, i) => sum + Math.round(Number(i.hours) * 2), 0) / 2;
    // (a developer account gets ********* for the hours - developer.js: the total reads so too, not "NaN")
    const hoursShown = Number.isNaN(hours) ? '*********' : `${hours}<em>${hours === 1 ? 'hr' : 'hrs'}</em>`;
    // (just "Approved" / "Declined": on computers the month switch says which month - owner, 2026-10-20; on phones the
    // cards are one switch, "To approve | Approved | Declined" - owner, 2026-10-28 - with the month card under it, 2026-10-29)
    // each card chooses its list, and the chosen one is marked
    tilesEl.classList.add('is-three');
    // (the computer cards, admin-overtime.css: the number light grey at 0, and a slim bar of the card's share of all the
    // requests the three count - Approved by its requests, not its hours)
    const total = pending.length + approved.length + declined.length;
    const share = (n) => (total ? Math.round(n / total * 100) : 0) + '%';
    tilesEl.innerHTML = [
      // ("Pending review", as the Leave page's first card - owner, 2026-12-10, "can you do on the leave in the pending review is
      // the same on the incident reports do also in the overtime"; chose "Rename the first card". Phones say "Pending", as
      // the Leave page's switch does: [data-web] is hidden there)
      ['violet', 'pending', ICON.wait, 'Pending<span data-web> review</span>', pending.length, pending.length > 0, pending.length, pending.length],
      ['green', 'approved', ICON.okRound, 'Approved', hoursShown, false, approved.length, hours],
      ['grey', 'declined', ICON.noRound, 'Declined', declined.length, false, declined.length, declined.length]
    ].map(([tone, tab, icon, label, value, hot, requests, amount]) => `<div class="ot-tile${state.tab === tab ? ' is-active' : ''}" data-tone="${tone}" data-ot-go="${tab}" role="button" tabindex="0" aria-pressed="${state.tab === tab}"${hot ? ' data-hot' : ''} style="--share:${share(requests)}"><i class="ot-tile-ico" aria-hidden="true" data-web>${icon}</i><span>${label}</span><strong data-count="${Number.isNaN(amount) ? '' : amount}">${value}</strong></div>`).join('');
  }


  function card(item, index = 0) {
    const date = dayOf(item.date);
    const avatar = item.profile_image ? `<img src="${esc(item.profile_image)}" alt="" data-initials="${esc(initials(item.name))}">` : esc(initials(item.name));
    const status = item.status === 'approved' ? `Approved · ${hrs(item.hours)}` : item.status === 'declined' ? 'Declined' : 'To approve';
    const facts = [['Date', date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })], ['Time in', clock(item.time_in)], ['Time out', clock(item.time_out)], ['Found', item.found_hours ? hrs(item.found_hours) : 'None']];
    if (item.requested_hours) facts.push(['Asked', hrs(item.requested_hours), true]);
    const decided = item.decided_at ? shortDay(item.decided_at) : '';
    const label = (text) => `<span class="ot-btn-label">${text}</span>`;
    // (no Review button since 2026-10-30, asked: "the row is not clickable ... removed the review button instead make it
    // clickable" - the row itself opens the review; Decline and Approve stay as quick decisions. Phones have their own
    // Review on the card, .otc-go)
    const actions = item.status === 'pending'
      ? `<button type="button" class="ot-btn is-decline" data-ot-act="decline">${ICON.no}${label('Decline')}</button><button type="button" class="ot-btn is-primary" data-ot-act="approve">${ICON.ok}${label('Approve ' + hrs(suggested(item)))}</button>`
      : item.status === 'approved' ? `<span>Approved${decided ? ' on ' + decided : ''}</span>` // (no "Change" on an approved one - owner, 2026-10-14: it only opens, to read)
      : `<span>Declined${decided ? ' on ' + decided : ''}</span><button type="button" class="ot-btn" data-ot-act="review">${ICON.pen}${label('Change')}</button>`;
    // computers: the date and the times, asked / found, what happened and when, the reason and HR's note
    const when = `<div class="ot-when" data-web><span class="ot-when-tile"><small>${date.toLocaleDateString('en-US', { weekday: 'short' })}</small><b>${date.getDate()}</b></span><span class="ot-when-text"><b>${date.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}</b><small>${esc(clock(item.time_in))}${ICON.arrow}${item.time_out ? esc(clock(item.time_out)) : 'No time out'}</small></span></div>`;
    const hours = `<div class="ot-hours" data-web><span${item.requested_hours ? ' class="is-key"' : ''}><small>Asked</small><b>${item.requested_hours ? hrs(item.requested_hours) : 'Not filed'}</b></span><span><small>Found</small><b>${item.found_hours ? hrs(item.found_hours) : 'None'}</b></span></div>`;
    const meta = item.status === 'approved' ? `Approved${decided ? ' ' + decided : ''}` : item.status === 'declined' ? `Declined${decided ? ' ' + decided : ''}`
      : item.source === 'filed' ? `Filed${item.filed_at ? ' ' + shortDay(item.filed_at) : ''}` : SOURCE[item.source] || '';
    // (in a wide table the reason has a column of its own: two lines at most there, the whole of it on hover)
    const why = item.reason || item.admin_note ? `<div class="ot-why" data-web>${item.reason ? `<span>${ICON.note}<b>Reason</b><i class="ot-why-text" title="${esc(item.reason)}">${esc(item.reason)}</i></span>` : ''}${item.admin_note ? `<span class="is-note">${ICON.pen}<b>Your note</b><i class="ot-why-text" title="${esc(item.admin_note)}">${esc(item.admin_note)}</i></span>` : ''}</div>` : '';
    // phones (owner, 2026-10-29: "the same design" as the admin incident report cards - admin-incidents.js phoneParts): the
    // day as a tile, the hours as the title - approved, else asked, else found - the times on one line, the reason and the
    // admin's note as quotes, and who filed it with Review / Change / View (admin-overtime.css shows these on phones only)
    const big = item.status === 'approved' ? [hrs(item.hours), 'approved'] : item.requested_hours ? [hrs(item.requested_hours), 'asked'] : item.found_hours ? [hrs(item.found_hours), 'found'] : [hrs(suggested(item)), 'to approve'];
    const known = item.status === 'approved' ? (item.requested_hours ? `Asked <b>${esc(hrs(item.requested_hours))}</b>` : '') : big[1] !== 'found' ? `Found <b>${item.found_hours ? esc(hrs(item.found_hours)) : 'none'}</b>` : '';
    const times = item.time_in || item.time_out ? `In <b>${esc(clock(item.time_in))}</b> · ${item.time_out ? `Out <b>${esc(clock(item.time_out))}</b>` : 'no time out'}` : 'No attendance that day';
    const go = item.status === 'approved' ? '<span class="otc-go">View</span>' : `<button type="button" class="otc-go" data-ot-act="review">${item.status === 'declined' ? 'Change' : 'Review'}</button>`;
    const phone = `<span class="otc-date" aria-hidden="true"><small>${date.toLocaleDateString('en-US', { month: 'short' })}</small><b>${date.getDate()}</b><i>${date.toLocaleDateString('en-US', { weekday: 'short' })}</i></span>`
      + `<strong class="otc-title">${esc(big[0])} <span>${big[1]}</span></strong><span class="otc-line">${times}${known ? ' · ' + known : ''}</span>`
      + (item.reason ? `<span class="otc-quote"><b>Reason</b>${esc(item.reason)}</span>` : '') + (item.admin_note ? `<span class="otc-quote"><b>Your note</b>${esc(item.admin_note)}</span>` : '')
      + `<span class="otc-foot"><span class="otc-avatar" aria-hidden="true">${avatar}</span><span class="otc-who"><strong>${esc(item.name)}</strong><small>${esc(item.filed_at ? 'Filed ' + shortDay(item.filed_at) : SOURCE[item.source] || '')}</small></span>${go}</span>`;
    // an approved request's row opens it, with the employee's message; on computers (2026-10-30) a waiting or declined
    // request's row opens its review window (phones open those from the card already, below)
    const opens = item.status === 'approved' ? ' data-ot-open tabindex="0" title="Click to see the message"'
      : web.matches ? ` data-ot-open tabindex="0" title="${item.status === 'declined' ? 'Click to change the decision' : 'Click to review'}"` : '';
    return `<li class="ot-card" data-status="${item.status}" data-ot-key="${esc(keyOf(item))}" style="--i:${Math.min(index, 8)}"${opens}>
      <span class="ot-avatar" aria-hidden="true">${avatar}</span>
      <div class="ot-who"><strong>${esc(item.name)}</strong><span>${esc(item.position || item.department || 'Employee')}</span></div>
      ${when}${hours}
      <div class="ot-state"><span class="ot-chip is-source">${SOURCE[item.source] || ''}</span><span class="ot-chip is-${item.status}">${CHIP_ICON[item.status] || ''}${status}</span><span class="ot-meta" data-web>${esc(meta)}</span></div>
      <dl class="ot-facts">${facts.map(([label, value, key]) => `<div${key ? ' class="is-key"' : ''}><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>
      ${item.reason ? `<p class="ot-reason"><b>Reason:</b> ${esc(item.reason)}</p>` : ''}${item.admin_note ? `<p class="ot-reason"><b>Your note:</b> ${esc(item.admin_note)}</p>` : ''}${why}
      <div class="ot-actions">${actions}</div>${phone}</li>`;
  }

  function renderList() {
    renderMonthBar();
    const done = (rows) => {
      // the header over the columns only over rows; the buttons' column as wide as the buttons it holds
      if (head) head.hidden = !rows.length;
      if (countEl) countEl.textContent = rows.length ? `${rows.length} ${rows.length === 1 ? 'request' : 'requests'}` : '';
      if (panel) panel.dataset.actions = rows.some((i) => i.status === 'pending') ? 'wide' : rows.some((i) => i.status === 'declined') ? 'narrow' : 'none';
    };
    if (!state.loaded) { done([]); list.innerHTML = `<li class="ot-load"${state.error ? ' data-tone="error"' : ''}>${esc(state.error || 'Loading overtime…')}</li>`; return; }
    const query = state.query.trim().toLowerCase();
    const inList = (i) => (state.tab === 'all' || i.status === state.tab) && inMonth(i);
    const shown = state.items.filter((i) => inList(i) && (!query || `${i.name} ${i.position} ${i.department}`.toLowerCase().includes(query)));
    if (title) title.textContent = (TABS.find(([key]) => key === state.tab) || TABS[0])[1];
    note.textContent = state.tab === 'pending' ? 'Approve or decline each one. Only approved hours are paid.' : state.tab === 'approved' ? 'Paid on the payslip of the cutoff each day falls in.' : state.tab === 'declined' ? 'Not paid. A decision can be changed.' : 'Everything from the last three months.';
    done(shown);
    if (!shown.length) {
      const empty = query ? ['No match', 'No overtime matches that search.', ICON.search]
        : state.tab === 'pending' ? ['Nothing to approve', 'New overtime shows here when an employee files it.', ICON.calm]
        : state.tab === 'approved' ? ['No approved overtime', `Nothing was approved for ${monthName(state.month, true)}.`, ICON.okRound]
        : state.tab === 'declined' ? ['No declined overtime', `Nothing was declined for ${monthName(state.month, true)}.`, ICON.noRound] : ['No overtime yet', 'Nothing was filed in the last three months.', ICON.wait];
      list.innerHTML = `<li class="ot-empty"><span class="ot-empty-ico" aria-hidden="true" data-web>${empty[2]}</span><strong>${empty[0]}</strong><p>${empty[1]}</p></li>`;
      return;
    }
    list.innerHTML = shown.map(card).join('');
  }

  const render = () => { renderTiles(); renderList(); };
  const openTab = (key) => { if (!TABS.some(([tab]) => tab === key)) return; state.tab = key; renderTiles(); renderList(); };
  // A click on a KPI card (owner asked 2026-10-14 for an animation): a ripple in the card's colour from where it was
  // clicked (the middle, with the keyboard), a quick press, the chosen mark moving to it - the cards stay, only their
  // mark changes - and the list's title, count and rows coming in one after another. None of it with "reduce motion".
  const still = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let switching = 0;
  function chooseCard(tile, event) {
    const key = tile.dataset.otGo;
    if (!TABS.some(([tab]) => tab === key)) return;
    state.tab = key;
    tilesEl.querySelectorAll('[data-ot-go]').forEach((card) => { const on = card.dataset.otGo === key; card.classList.toggle('is-active', on); card.setAttribute('aria-pressed', String(on)); });
    if (!still()) {
      const box = tile.getBoundingClientRect(), x = event && event.clientX ? event.clientX - box.left : box.width / 2, y = event && event.clientY ? event.clientY - box.top : box.height / 2;
      const ripple = document.createElement('i');
      ripple.className = 'ot-ripple';
      ripple.setAttribute('aria-hidden', 'true');
      ripple.style.cssText = `left:${x}px;top:${y}px;--d:${Math.ceil(Math.hypot(Math.max(x, box.width - x), Math.max(y, box.height - y)) * 2)}px`;
      tile.append(ripple);
      ripple.addEventListener('animationend', () => ripple.remove(), { once: true });
      setTimeout(() => ripple.remove(), 1200);
      tile.classList.remove('is-pressed'); void tile.offsetWidth; tile.classList.add('is-pressed');
      setTimeout(() => tile.classList.remove('is-pressed'), 600);
      if (panel) { panel.classList.remove('is-switching'); void panel.offsetWidth; panel.classList.add('is-switching'); clearTimeout(switching); switching = setTimeout(() => panel.classList.remove('is-switching'), 1100); }
    }
    renderList();
  }

  let loads = 0;
  const recentFrom = () => ymd(new Date(Date.now() - 92 * 86400000));
  async function load() {
    const ticket = ++loads;
    try {
      const get = async (query) => {
        const response = await fetch('/api/overtime/queue?' + query, { cache: 'no-store' });
        if (!response.ok) throw new Error((await response.json().catch(() => ({}))).message || 'Overtime could not be loaded. Sign in again and try again.');
        const items = await response.json();
        return Array.isArray(items) ? items : [];
      };
      // the last three months, as always; a chosen month older than that is fetched on its own
      const from = recentFrom(), first = state.month + '-01';
      const last = ymd(new Date(Number(state.month.slice(0, 4)), Number(state.month.slice(5, 7)), 0)), today = ymd(new Date());
      const [recent, older] = await Promise.all([get('from=' + from), first < from ? get('from=' + first + '&to=' + (last < today ? last : today)) : []]);
      if (ticket !== loads) return;
      const have = new Set(recent.map(keyOf));
      state.items = [...recent, ...older.filter((i) => !have.has(keyOf(i)))];
      state.loaded = true;
      state.error = '';
    } catch (error) {
      if (ticket !== loads) return;
      if (!state.loaded) state.error = error.message || 'Overtime could not be loaded.';
    }
    render();
  }

  // the month switch: < and > step a month (none after this one); a month the page has not loaded yet is fetched
  const monthBox = document.querySelector('.ot-month-switch');
  const showMonth = () => {
    if (!monthBox) return;
    monthBox.querySelector('#otMonthText').textContent = monthName(state.month, true); // (on computers the switch is off the page)
    const later = monthBox.querySelector('[data-ot-month="1"]');
    later.disabled = state.month >= thisMonth();
  };
  // (one way to another month, for the phones' switch and the computers' month control)
  const shiftMonth = (by) => { const [y, m] = state.month.split('-').map(Number); return ymd(new Date(y, m - 1 + by, 1)).slice(0, 7); };
  function goToMonth(month) {
    if (month > thisMonth() || month === state.month) return;
    state.month = month;
    showMonth();
    if (panel && !still()) { panel.classList.remove('is-switching'); void panel.offsetWidth; panel.classList.add('is-switching'); clearTimeout(switching); switching = setTimeout(() => panel.classList.remove('is-switching'), 1100); }
    if (month + '-01' < recentFrom()) { state.loaded = false; state.error = ''; render(); load(); } else render();
  }
  if (monthBox) monthBox.addEventListener('click', (event) => {
    const step = event.target.closest('[data-ot-month]');
    if (!step || step.disabled) return;
    goToMonth(shiftMonth(Number(step.dataset.otMonth)));
  });
  showMonth();
  // phones (owner, 2026-10-29: "add this on the overtime"): the switch goes under the cards' switch, in a card of its own
  // drawn as Leave & Filings' month card (admin-overtime.css); computers have the month control on the list instead
  // (2026-10-30), so the heading keeps only its title
  const monthCard = document.createElement('div');
  monthCard.className = 'ot-month-card';
  const placeMonth = () => {
    if (!monthBox) return;
    if (!web.matches && monthBox.parentElement !== monthCard) { tilesEl.after(monthCard); monthCard.append(monthBox); monthBox.removeAttribute('data-web'); }
    else if (web.matches) { monthBox.remove(); monthCard.remove(); }
  };
  placeMonth();

  // Computers (2026-10-30, asked with a picture of the heading's month switch: "moved it just like on the leave & filings
  // also the same design"): Leave & Filings' month control at the top of the list - ← [📅 Month of overtime · October
  // 2026 ▾] → - and the month grid it opens (the requests of the list chosen on the cards, per month; no month after this
  // one). admin-incidents-month.css draws it, as on Incident Reports; its place here is admin-overtime.css's.
  function renderMonthBar() {
    // (no month switch on Pending review, the phones' month card nor the computers' control: it lists every waiting
    // request - 2026-12-10, above)
    const anyMonth = state.tab === 'pending';
    monthCard.hidden = anyMonth;
    if (!monthBar) return;
    monthBar.hidden = anyMonth;
    if (anyMonth) { pickerOpen = false; return; }
    const counts = new Map();
    state.items.filter((i) => state.tab === 'all' || i.status === state.tab).forEach((i) => { const key = i.date.slice(0, 7); counts.set(key, (counts.get(key) || 0) + 1); });
    const now = thisMonth(), [name, year] = monthName(state.month, true).split(' ');
    const yearTotal = [...counts].filter(([key]) => key.startsWith(pickerYear + '-')).reduce((sum, [, n]) => sum + n, 0);
    const word = (n) => `${n} ${n === 1 ? 'request' : 'requests'}`;
    monthBar.innerHTML = `
      <div class="lmp${pickerOpen ? ' is-open' : ''}">
        <button type="button" class="lmp-trigger" aria-haspopup="dialog" aria-expanded="${pickerOpen}">
          <span class="lmp-trigger-icon">${calendarIcon}</span>
          <span class="lmp-trigger-text"><small>Month of overtime</small><strong><span class="lmp-m">${name}</span> <span class="lmp-y">${year}</span></strong></span>
          <span class="lmp-caret" aria-hidden="true"></span>
        </button>
        <span class="lmp-steps"><button type="button" class="lmp-step" data-month-step="-1" aria-label="Previous month">←</button><button type="button" class="lmp-step" data-month-step="1" aria-label="Next month"${state.month >= now ? ' disabled' : ''}>→</button></span>
        <div class="lmp-panel" role="dialog" aria-label="Choose a month"${pickerOpen ? '' : ' hidden'}>
          <div class="lmp-year">
            <button type="button" class="lmp-nav" data-year-step="-1" aria-label="Previous year">‹</button>
            <div><strong>${pickerYear}</strong><small>${word(yearTotal)} this year</small></div>
            <button type="button" class="lmp-nav" data-year-step="1" aria-label="Next year"${pickerYear >= Number(now.slice(0, 4)) ? ' disabled' : ''}>›</button>
          </div>
          <div class="lmp-grid">${MONTHS.map((short, index) => {
            const key = pickerYear + '-' + String(index + 1).padStart(2, '0');
            const n = counts.get(key) || 0;
            return `<button type="button" class="lmp-month${n ? ' has-leave' : ''}${key === now ? ' is-now' : ''}" data-month="${key}" aria-pressed="${key === state.month}" aria-label="${monthName(key, true)}, ${word(n)}"${key > now ? ' disabled' : ''}><span>${short}</span>${n ? `<b>${n}</b>` : '<i>—</i>'}</button>`;
          }).join('')}</div>
        </div>
      </div>`;
  }
  function setPicker(open) {
    pickerOpen = open;
    if (open) pickerYear = Number(state.month.slice(0, 4));
    renderMonthBar();
    if (open && !still()) monthBar.querySelector('.lmp-panel')?.animate([{ opacity: 0, transform: 'translateY(-6px) scale(.98)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }
  function pickMonth(month, direction) {
    pickerOpen = false;
    goToMonth(month);
    renderMonthBar();
    const title = monthBar.querySelector('.lmp-trigger strong');
    if (direction && title && !still()) title.animate([{ opacity: 0, transform: `translateX(${direction * 16}px)` }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }
  if (monthBar) {
    monthBar.addEventListener('click', (event) => {
      event.stopPropagation();
      if (event.target.closest('.lmp-trigger')) { setPicker(!pickerOpen); return; }
      const yearStep = event.target.closest('[data-year-step]');
      if (yearStep && !yearStep.disabled) { pickerYear += Number(yearStep.dataset.yearStep); renderMonthBar(); monthBar.querySelector(`[data-year-step="${yearStep.dataset.yearStep}"]`)?.focus(); return; }
      const monthStep = event.target.closest('[data-month-step]');
      if (monthStep && !monthStep.disabled) { const by = Number(monthStep.dataset.monthStep); pickMonth(shiftMonth(by), by); monthBar.querySelector(`[data-month-step="${by}"]:not(:disabled)`)?.focus(); return; }
      const month = event.target.closest('[data-month]');
      if (month && !month.disabled) { if (month.dataset.month === state.month) setPicker(false); else pickMonth(month.dataset.month, month.dataset.month > state.month ? 1 : -1); }
    });
    document.addEventListener('click', () => { if (pickerOpen) setPicker(false); });
    document.addEventListener('keydown', (event) => { if (event.key === 'Escape' && pickerOpen) { setPicker(false); monthBar.querySelector('.lmp-trigger')?.focus(); } });
  }
  web.addEventListener('change', placeMonth);
  web.addEventListener('change', render);

  async function send(item, what, hours, text) {
    const response = what === 'undo'
      ? await fetch('/api/overtime?employee_id=' + encodeURIComponent(item.employee_id) + '&date=' + encodeURIComponent(item.date), { method: 'DELETE' })
      : await fetch('/api/overtime', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ employeeId: Number(item.employee_id), date: item.date, status: what, hours: what === 'approved' ? hours : 0, note: text || '' }) });
    if (!response.ok) throw new Error((await response.json().catch(() => ({}))).message || 'The decision was not saved.');
  }

  // HR's decision window for one overtime: the hours to pay, a note to the employee, approve / decline / remove
  function review(item, opener, startWith, event) {
    const date = dayOf(item.date);
    // overtime an employee filed is paid as filed (asked 2026-10-30: "the admin cannot change the hours to pay on it
    // because it is filed by the employee"): its hours are shown locked, with no − / +; only overtime nobody filed (found
    // by attendance, added by HR) has its hours set here
    const fixed = item.source === 'filed' && Number(item.requested_hours) > 0;
    let hours = item.status === 'approved' ? Number(item.hours) : fixed ? Number(item.requested_hours) : suggested(item);
    // computers (2026-10-30, asked with a picture of this window: "redesign this like the same on the leave & filings also
    // removed the found"): Leave & Filings' leave request window, as Incident Reports' is - leave-request-window.css draws
    // it (admin-overtime.html loads it; the dialog carries its classes, plus .ot-review-web for this page's own parts).
    // Phones keep their "Story card" below. Neither shows what attendance found any more.
    const wide = web.matches;
    const dialog = document.createElement('dialog');
    dialog.className = wide ? 'leave-request-dialog leave-detail-redesign ot-review-web' : 'ot-dialog';
    dialog.dataset.status = item.status;
    dialog.setAttribute('aria-labelledby', 'otDialogTitle');
    const status = item.status === 'approved' ? `Approved · ${hrs(item.hours)} will be paid` : item.status === 'declined' ? 'Declined · not paid' : 'Waiting for your decision';
    const payRow = fixed
      ? `<div class="ot-dialog-row is-fixed"><span>Hours to pay<small>As filed by the employee</small></span><div class="ot-hours-fixed" title="Filed by the employee: paid as filed">${ICON.lock.replace(' data-web', '')}<output></output></div></div>`
      : `<div class="ot-dialog-row"><span>Hours to pay${wide ? '<small>In half hours, up to 16</small>' : ''}</span><div class="ot-stepper"><button type="button" data-ot-step="-0.5" aria-label="Half an hour less">−</button><output aria-live="polite"></output><button type="button" data-ot-step="0.5" aria-label="Half an hour more">+</button></div></div>`;
    const placeholder = fixed ? 'Why it was declined, or a note to the employee…' : 'Why it was changed or declined…';
    const worked = date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    if (wide) {
      // the header (the day worked, its status), who filed it and when, where it stands (Worked -> Filed -> your
      // decision), the day and the times as three tiles, the reason, the hours to pay, the note as a message (quick
      // replies, how much is written), and the decision at the foot
      const name = item.name || 'Employee';
      const face = item.profile_image ? `<img src="${esc(item.profile_image)}" alt="">` : esc(initials(name));
      const stamp = (value) => { const d = value ? new Date(value) : null; return d && !isNaN(d) ? d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : ''; };
      const pending = item.status === 'pending', word = item.status === 'approved' ? 'Approved' : item.status === 'declined' ? 'Declined' : 'Waiting for your decision';
      const state = pending ? 'pending' : item.status === 'approved' ? 'approved' : 'rejected';
      const steps = [['done', 'Worked', worked], item.filed_at ? ['done', 'Filed', stamp(item.filed_at)] : ['done', SOURCE[item.source] || 'Not filed', 'Not filed'],
        pending ? ['now', 'Your decision', 'Approve or decline it below'] : ['done', word, stamp(item.decided_at) || '—']];
      const tile = (label, big, small) => `<div><dt>${label}</dt><dd>${esc(big)}<small>${esc(small)}</small></dd></div>`;
      const QUICK = [['Thanks for the extra hours', 'Approved. Thank you for the extra hours!'], ['No time out', 'Declined: there is no Time Out for that day.'], ['Ask first next time', 'Please check with the admin before working overtime.']];
      const note = item.admin_note || '';
      dialog.innerHTML = `
        <div class="leave-dialog-head">
          <div><small>OVERTIME · ${esc((SOURCE[item.source] || '').toUpperCase())}</small><h3 id="otDialogTitle">${date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</h3><span class="ldx-status" data-state="${state}">${word}</span></div>
          <button type="button" class="leave-dialog-close ot-dialog-close" aria-label="Close">×</button>
        </div>
        <div class="leave-dialog-person">
          <span class="ldx-avatar" aria-hidden="true">${face}</span>
          <div class="ldx-who"><b>${esc(name)}</b><small>${[esc(item.position || item.department || ''), item.filed_at ? 'Filed ' + esc(stamp(item.filed_at)) : esc(SOURCE[item.source] || '')].filter(Boolean).join(' · ')}</small></div>
        </div>
        <ol class="ldx-steps" data-result="${state}" aria-label="Where this overtime stands">${steps.map(([done, label, when]) => `<li data-state="${done}"><b>${esc(label)}</b><small>${esc(when)}</small></li>`).join('')}</ol>
        <div class="leave-dialog-content">
          <dl class="leave-dialog-fields" data-kind="overtime">
            ${tile('Date', date.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }), date.toLocaleDateString('en-US', { weekday: 'long' }))}
            ${tile('Time in → out', `${clock(item.time_in)} → ${item.time_out ? clock(item.time_out) : '—'}`, item.time_out ? 'From attendance' : 'No Time Out yet')}
            ${tile('Asked', item.requested_hours ? hrs(item.requested_hours) : 'Not filed', item.requested_hours ? 'Filed by the employee' : SOURCE[item.source] || '')}
          </dl>
          ${item.reason ? `<div class="leave-dialog-reason is-reason"><h4>Reason for overtime</h4><p>${esc(item.reason)}</p></div>` : ''}
          ${payRow}
          <label class="leave-admin-reply"><span><i class="ldx-note-face" aria-hidden="true">${face}</i>Note to ${esc(name)} <small>Optional</small></span><textarea maxlength="500" rows="4" aria-describedby="leaveReplyHint" placeholder="${placeholder}">${esc(note)}</textarea><span class="ldx-quick">${QUICK.map(([text, line]) => `<button type="button" data-quick="${esc(line)}" title="${esc(line)}">${esc(text)}</button>`).join('')}</span><small class="ldx-count" aria-hidden="true">${note.length} / 500</small></label>
          <p class="leave-review-muted" id="leaveReplyHint">${esc(name)} sees this note with your decision.</p>
          <p class="leave-dialog-feedback ot-message" role="status"></p>
        </div>
        <div class="leave-dialog-footer">
          ${pending ? '<span><b class="ldx-foot-what">Your decision</b><small class="ot-deciding"></small></span>' : '<button type="button" class="ldx-cancel" data-ot-do="undo">Remove decision</button>'}
          <div class="pa-leave-actions"><button type="button" data-dialog-decision="Rejected" data-ot-do="declined">${item.status === 'declined' ? 'Keep declined' : 'Decline'}</button><button type="button" data-dialog-decision="Approved" data-ot-do="approved"></button></div>
        </div>`;
      // a quick reply goes into the note (after what is there), still editable; the count follows the note
      const countEl = dialog.querySelector('.ldx-count');
      dialog.querySelector('textarea').addEventListener('input', (input) => { countEl.textContent = `${input.target.value.length} / 500`; });
      dialog.querySelectorAll('[data-quick]').forEach((chip) => chip.addEventListener('click', (click) => {
        click.preventDefault();
        const box = dialog.querySelector('textarea');
        box.value = ((box.value.trim() ? box.value.replace(/\s*$/, ' ') : '') + chip.dataset.quick).slice(0, 500);
        box.dispatchEvent(new Event('input', { bubbles: true }));
        box.focus(); box.setSelectionRange(box.value.length, box.value.length);
      }));
    } else {
      // phones, a "Story card" like the incident report window's (owner, 2026-10-29): the day and the times as two tiles,
      // the hours asked as a chip, the reason as a quote, the decision as one card (admin-overtime.css shows these on phones)
      const story = `<div class="ots-when"><div class="ots-tile"><span class="ots-label">Day</span><strong>${date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</strong><small>${date.toLocaleDateString('en-US', { weekday: 'long' })}</small></div>`
        + `<div class="ots-tile"><span class="ots-label">Times</span><strong>${item.time_in ? 'In ' + esc(clock(item.time_in)) : 'No time in'}</strong><small>${item.time_out ? 'Out ' + esc(clock(item.time_out)) : 'No time out'}</small></div></div>`
        + (item.requested_hours ? `<div class="ots-chips"><span class="ots-chip is-key">Asked <b>${hrs(item.requested_hours)}</b></span></div>` : '')
        + (item.reason ? `<p class="ots-quote"><b>Reason</b>${esc(item.reason)}</p>` : '');
      dialog.innerHTML = `
        <div class="ot-dialog-head"><div><small>OVERTIME · ${esc((SOURCE[item.source] || '').toUpperCase())}</small><h3 id="otDialogTitle">${esc(item.name)}</h3><p>${date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</p></div>
          <button type="button" class="ot-dialog-close" aria-label="Close">×</button></div>
        <div class="ot-dialog-body">
          <span class="ot-chip is-${item.status}" style="justify-self:start">${status}</span>
          <dl class="ot-facts"><div><dt>Time in</dt><dd>${esc(clock(item.time_in))}</dd></div><div><dt>Time out</dt><dd>${esc(clock(item.time_out))}</dd></div>${item.requested_hours ? `<div class="is-key"><dt>Asked</dt><dd>${hrs(item.requested_hours)}</dd></div>` : ''}</dl>
          ${item.reason ? `<p class="ot-reason"><b>Reason:</b> ${esc(item.reason)}</p>` : ''}${story}
          <h4 class="ots-head">Your decision</h4>
          ${payRow}
          <label class="ot-field"><span>Note to the employee <small>Optional</small></span><textarea maxlength="500" rows="2" placeholder="${placeholder}">${esc(item.admin_note || '')}</textarea></label>
          <p class="ot-message" role="status"></p>
        </div>
        <div class="ot-dialog-actions">${item.status === 'pending' ? '' : '<button type="button" class="ot-btn is-quiet" data-ot-do="undo">Remove decision</button>'}<button type="button" class="ot-btn" data-ot-do="declined">${item.status === 'declined' ? 'Keep declined' : 'Decline'}</button><button type="button" class="ot-btn is-primary" data-ot-do="approved"></button></div>`;
    }
    document.body.append(dialog);
    const output = dialog.querySelector('output'), approve = dialog.querySelector('[data-ot-do="approved"]'), message = dialog.querySelector('.ot-message'), noteBox = dialog.querySelector('textarea');
    const deciding = dialog.querySelector('.ot-deciding');
    const paint = () => {
      output.textContent = hrs(hours);
      approve.textContent = `Approve ${hrs(hours)}`;
      if (deciding) deciding.textContent = `${hrs(hours)} · ${worked}`;
      if (fixed) return;
      dialog.querySelector('[data-ot-step="-0.5"]').disabled = hours <= 0.5;
      dialog.querySelector('[data-ot-step="0.5"]').disabled = hours >= 16;
    };
    paint();
    let busy = false;
    // phones: the window slides back down as it closes, as the incident report's does (owner, 2026-10-29;
    // admin-overtime.css slides it up); computers: it leaves as a leave request's window does (styles.css payslip-closing)
    const closing = wide ? 'payslip-closing' : 'is-closing';
    const shut = () => {
      if (still()) { dialog.close(); return; }
      if (dialog.classList.contains(closing)) return;
      dialog.classList.add(closing);
      setTimeout(() => { if (dialog.open) dialog.close(); }, wide ? 260 : 220);
    };
    const close = () => { if (!busy) shut(); };
    dialog.querySelector('.ot-dialog-close').onclick = close;
    dialog.addEventListener('cancel', (event) => { event.preventDefault(); close(); });
    // (opened from its row: the row stays lit while the window is open, as an approved one's does)
    const litRow = opener && opener.matches && opener.matches('.ot-card[data-ot-open]') ? opener : null;
    if (litRow) litRow.classList.add('is-opened');
    dialog.addEventListener('close', () => { dialog.remove(); if (litRow) litRow.classList.remove('is-opened'); if (opener && opener.isConnected) opener.focus({ preventScroll: true }); });
    dialog.addEventListener('click', async (event) => {
      if (event.target === dialog) { close(); return; }
      const step = event.target.closest('[data-ot-step]');
      if (step && !busy) { hours = Math.min(16, Math.max(0.5, hours + Number(step.dataset.otStep))); paint(); return; }
      const action = event.target.closest('[data-ot-do]');
      if (!action || busy) return;
      busy = true;
      dialog.querySelectorAll('button, textarea').forEach((el) => { el.disabled = true; });
      message.textContent = 'Saving…';
      message.dataset.tone = '';
      try {
        await send(item, action.dataset.otDo, hours, noteBox.value.trim());
        busy = false;
        shut();
        await load();
      } catch (error) {
        busy = false;
        dialog.querySelectorAll('button, textarea').forEach((el) => { el.disabled = false; });
        paint();
        message.textContent = error.message || 'The decision was not saved. Sign in again and try again.';
        message.dataset.tone = 'error';
      }
    });
    dialog.showModal();
    // computers: it grows open from the spot clicked on the row (the middle, otherwise), as an approved one's does
    if (web.matches && event && event.clientX && !still()) { const box = dialog.getBoundingClientRect(); dialog.style.transformOrigin = `${Math.round(event.clientX - box.left)}px ${Math.round(event.clientY - box.top)}px`; }
    if (startWith === 'decline') noteBox.focus();
  }

  // An approved request, opened from its row (owner asked 2026-10-14): what the employee wrote when filing, HR's note,
  // the hours paid and the day's times, when it was filed and approved. Only to read: no buttons (owner, same day) - it
  // closes with ×, Esc or a click outside. An approved request has no "Change" button either (owner, same day).
  const longDay = (value) => { const d = new Date(value); return isNaN(d) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) + ', ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); };
  const VIEW_ICON = { msg: ICON.note.replace(' data-web', ''), pen: ICON.pen.replace(' data-web', ''), ok: ICON.ok.replace(' data-web', '') };
  // (a click on a row: a quick press (2026-10-30, asked for "a animation when clicking the row"), a ripple from the spot
  // clicked - the middle, with the keyboard - and the row lit while its window is open)
  function rowRipple(row, event) {
    if (still()) return;
    // (played here, not by a class: a class would swap the row's CSS entrance animation out and in, replaying it)
    row.animate([{ scale: 1 }, { scale: 0.988, offset: 0.3 }, { scale: 1.004, offset: 0.7 }, { scale: 1 }], { duration: 420, easing: 'cubic-bezier(.3, .7, .3, 1)' });
    const box = row.getBoundingClientRect(), x = event && event.clientX ? event.clientX - box.left : box.width / 2, y = event && event.clientY ? event.clientY - box.top : box.height / 2;
    const wave = document.createElement('i');
    wave.className = 'ot-row-ripple';
    wave.setAttribute('aria-hidden', 'true');
    const size = Math.ceil(Math.hypot(Math.max(x, box.width - x), Math.max(y, box.height - y)) * 2);
    wave.style.cssText = `left:${x}px;top:${y}px;width:${size}px;height:${size}px;margin:${-size / 2}px 0 0 ${-size / 2}px`;
    row.append(wave);
    wave.addEventListener('animationend', () => wave.remove(), { once: true });
    setTimeout(() => wave.remove(), 1200);
  }
  function view(item, opener, event) {
    const date = dayOf(item.date);
    const dialog = document.createElement('dialog');
    dialog.className = 'ot-dialog ot-view';
    dialog.setAttribute('aria-labelledby', 'otViewTitle');
    const facts = [['Time in', clock(item.time_in)], ['Time out', item.time_out ? clock(item.time_out) : 'No time out'], ['Found', item.found_hours ? hrs(item.found_hours) : 'None'], ['Asked', item.requested_hours ? hrs(item.requested_hours) : 'Not filed']];
    const message = item.reason
      ? `<section class="ot-view-msg" data-kind="message"><header><i aria-hidden="true">${VIEW_ICON.msg}</i><b>Message from ${esc(item.name)}</b>${item.filed_at ? `<small>Filed ${esc(longDay(item.filed_at))}</small>` : ''}</header><p>${esc(item.reason)}</p></section>`
      : `<section class="ot-view-msg is-empty" data-kind="message"><header><i aria-hidden="true">${VIEW_ICON.msg}</i><b>No message</b></header><p>${item.source === 'attendance' ? 'This overtime was found by attendance — the employee did not file it, so there is no message.' : 'The employee did not write a message.'}</p></section>`;
    const noteHtml = `<section class="ot-view-msg is-note${item.admin_note ? '' : ' is-empty'}" data-kind="note"><header><i aria-hidden="true">${VIEW_ICON.pen}</i><b>Your note</b>${item.decided_at ? `<small>Approved ${esc(longDay(item.decided_at))}</small>` : ''}</header><p>${item.admin_note ? esc(item.admin_note) : 'No note was added to this approval.'}</p></section>`;
    dialog.innerHTML = `
      <div class="ot-dialog-head"><div><small>OVERTIME · APPROVED</small><h3 id="otViewTitle">${esc(item.name)}</h3><p>${date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</p></div>
        <button type="button" class="ot-dialog-close" aria-label="Close">×</button></div>
      <div class="ot-dialog-body">
        <div class="ot-view-paid"><span aria-hidden="true">${VIEW_ICON.ok}</span><div><b>${hrs(item.hours)} approved</b><small>Paid on the payslip of the cutoff this day falls in</small></div></div>
        ${message}${noteHtml}
        <dl class="ot-facts">${facts.map(([label, value]) => `<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>
      </div>`;
    document.body.append(dialog);
    // it grows open from the spot clicked, and shrinks away when it closes (×, Esc, a click outside)
    const shut = () => {
      if (dialog.classList.contains('is-closing')) return;
      if (still()) { dialog.close(); return; }
      dialog.classList.add('is-closing');
      const done = () => { if (dialog.open) dialog.close(); };
      dialog.addEventListener('animationend', (end) => { if (end.target === dialog) done(); });
      setTimeout(done, 320);
    };
    dialog.addEventListener('close', () => { dialog.remove(); if (opener) opener.classList.remove('is-opened'); if (opener && opener.isConnected) opener.focus({ preventScroll: true }); });
    dialog.addEventListener('cancel', (cancel) => { cancel.preventDefault(); shut(); });
    dialog.addEventListener('click', (click) => { if (click.target === dialog || click.target.closest('.ot-dialog-close')) shut(); });
    if (opener) opener.classList.add('is-opened');
    dialog.showModal();
    if (event && event.clientX && !still()) { const box = dialog.getBoundingClientRect(); dialog.style.transformOrigin = `${Math.round(event.clientX - box.left)}px ${Math.round(event.clientY - box.top)}px`; }
    dialog.querySelector('.ot-dialog-close').focus({ preventScroll: true });
  }

  tilesEl.addEventListener('click', (event) => { const tile = event.target.closest('[data-ot-go]'); if (tile) chooseCard(tile, event); });
  tilesEl.addEventListener('keydown', (event) => { const tile = event.target.closest('[data-ot-go]'); if (tile && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); chooseCard(tile, null); } });
  search.addEventListener('input', () => { state.query = search.value; renderList(); });
  list.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-ot-act]');
    if (!button) {
      // phones: a waiting or declined request opens its review from anywhere on its card (owner, 2026-10-29)
      const tapped = !web.matches && event.target.closest('.ot-card[data-status="pending"], .ot-card[data-status="declined"]');
      const tappedItem = tapped ? state.items.find((i) => keyOf(i) === tapped.dataset.otKey) : null;
      if (tappedItem) { review(tappedItem, tapped, 'review'); return; }
      // a click anywhere else on a row (not while selecting its text) opens it: an approved one to read, a waiting or
      // declined one (computers) its review window
      const row = event.target.closest('[data-ot-open]'), picked = window.getSelection ? String(window.getSelection()).trim() : '';
      const item = row && !picked ? state.items.find((i) => keyOf(i) === row.dataset.otKey) : null;
      if (item) { rowRipple(row, event); if (item.status === 'approved') view(item, row, event); else review(item, row, 'review', event); }
      return;
    }
    const item = state.items.find((i) => keyOf(i) === button.closest('[data-ot-key]').dataset.otKey);
    if (!item) return;
    if (button.dataset.otAct !== 'approve') { review(item, button, button.dataset.otAct); return; }
    // one tap approves the hours shown on the button (what was asked, else what attendance found)
    const row = button.closest('.ot-card');
    row.querySelectorAll('button').forEach((el) => { el.disabled = true; });
    button.textContent = 'Saving…';
    try { await send(item, 'approved', suggested(item), ''); await load(); }
    catch (error) { await load(); const again = [...list.querySelectorAll('[data-ot-key]')].find((li) => li.dataset.otKey === keyOf(item)); if (again) again.querySelector('.ot-actions').insertAdjacentHTML('afterbegin', `<span class="ot-error" style="color:var(--ot-rose);font-weight:650">${esc(error.message || 'Not saved. Try again.')}</span>`); }
  });
  list.addEventListener('keydown', (event) => {
    const row = event.target.closest('[data-ot-open]');
    if (!row || event.target !== row || (event.key !== 'Enter' && event.key !== ' ')) return;
    event.preventDefault();
    const item = state.items.find((i) => keyOf(i) === row.dataset.otKey);
    if (item) { rowRipple(row, null); if (item.status === 'approved') view(item, row, null); else review(item, row, 'review'); }
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });

  // Phones: the review and approved-request windows have no × - pull them down to close (owner, 2026-10-29: "removed the
  // x button on the mobile version of the overtime instead do a slide down on it"), as admin-leaves-mobile.js does for the
  // incident report's sheet: the window follows the finger while it is scrolled to the top; past 110px (or a quick flick)
  // it slides out and closes, otherwise it springs back. With the × hidden, the window takes the focus itself when it
  // opens, so no field is focused and no keyboard comes up. Esc and a tap outside still close it.
  (() => {
    const SHEET = 'dialog.ot-dialog[open]';
    const atTop = (target, dialog) => { for (let el = target; el && el !== dialog.parentNode; el = el.parentElement) if (el.scrollTop > 0) return false; return true; };
    new MutationObserver((records) => records.forEach(({ target: dialog }) => {
      if (web.matches || !dialog.open || !dialog.matches('dialog.ot-dialog')) return;
      dialog.tabIndex = -1; dialog.focus({ preventScroll: true });
    })).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] });
    let sheet = null, startY = 0, startX = 0, startTime = 0, distance = 0, dragging = false;
    document.addEventListener('touchstart', (event) => {
      sheet = null;
      if (web.matches || event.touches.length !== 1) return;
      const dialog = event.target.closest && event.target.closest(SHEET);
      // (not while a decision is being saved, nor from the note or the hours)
      if (!dialog || dialog.classList.contains('is-closing') || dialog.querySelector('[data-ot-do]:disabled') || !atTop(event.target, dialog)) return;
      if (event.target.closest('textarea, input, .ot-stepper')) return;
      sheet = dialog; startY = event.touches[0].clientY; startX = event.touches[0].clientX; startTime = Date.now(); distance = 0; dragging = false;
    }, { passive: true });
    document.addEventListener('touchmove', (event) => {
      if (!sheet) return;
      distance = event.touches[0].clientY - startY;
      if (!dragging) {
        if (distance < 0 || Math.abs(event.touches[0].clientX - startX) > Math.abs(distance)) { sheet = null; return; }
        if (distance < 10) return;
        dragging = true;
        sheet.getAnimations().forEach((animation) => animation.finish());
        sheet.style.transition = 'none';
      }
      event.preventDefault();
      sheet.style.transform = `translateY(${Math.max(0, distance)}px)`;
    }, { passive: false });
    const finish = () => {
      if (!sheet || !dragging) { sheet = null; return; }
      const dialog = sheet, velocity = distance / Math.max(1, Date.now() - startTime);
      sheet = null; dragging = false;
      if (distance > 110 || velocity > 0.6) {
        dialog.style.transition = still() ? 'none' : 'transform .2s cubic-bezier(.4, 0, 1, 1)';
        dialog.style.transform = 'translateY(105%)';
        setTimeout(() => { if (dialog.open) dialog.close(); }, still() ? 0 : 190);
      } else {
        dialog.style.transition = still() ? 'none' : 'transform .26s cubic-bezier(.2, .8, .2, 1)';
        dialog.style.transform = '';
        setTimeout(() => { dialog.style.transition = ''; }, 280);
      }
    };
    document.addEventListener('touchend', finish);
    document.addEventListener('touchcancel', () => { if (dragging) distance = 0; finish(); });
  })();

  renderTiles();
  renderList();
  load();
})();
