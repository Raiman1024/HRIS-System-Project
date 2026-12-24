// Payslip records (owner, 2026-11-19: "can we make a window in hris which we can put what date on payslip"; chose "Payslip
// Records"): the Payroll page's window that finds every payslip by its payday - any dates, across months - with who,
// which payroll, take-home and whether it is signed; each one's View and signed PDF; the whole list as an Excel file and
// the signed PDFs as one ZIP (payslip-records.js on the server). The button sits beside Print payslips in the title card;
// the window opens and closes like the page's others (admin-payroll.js, [data-panel]). It only reads: nothing is changed.
// One request for the list each time the dates or a filter change; nothing is asked again by itself.
// The look (owner, 2026-11-20: "redesign this part to make it modern and professional"; chose "Summary tiles + clean
// table"): one toolbar - the month switch, a Month | Year switch, the three choices with icons; four number tiles
// (payslips, signed with a bar, waiting, take-home); the table with each person's photo or initials, the payroll as a
// tag, the status as a pill with a dot, and View / PDF as icon buttons; the downloads at the foot.
// The motion (owner, 2026-11-20: "add a animation when changing the month"; chose "Slide + count up"): the month's name
// slides out and the new one in from the side of the arrow pressed, the old list slides away, the new rows rise in one
// after another and the tiles' numbers run to their new values. The list is still asked for at once (the old one only
// waits, at most ~0.2 s, for its slide); with "reduce motion" set on the computer nothing moves.
// The choices (owner, 2026-11-20: "redesign this to look more modern ... also the dropdown"; chose "Menu cards + search"):
// each a soft button whose list is a floating card - Employee with a search box and each person's photo or initials,
// Payroll with its 15 / 30 tiles, Status with the pills' coloured dots - the chosen one ticked; one not on its default is
// tinted, with an × to clear it; arrows, Enter and Escape work; on phones the card comes up from the bottom. The <select>
// stays (hidden) and holds the value, so the list is asked for as before.
// Phones (owner, 2026-11-20: "redesign the mobile version"; chose "Hero card + slim rows", then "Big month title" for the
// top and "removed" the take-home card): the month as a large title with round arrows, a full-width Month | Year switch,
// the choices as soft chips to swipe, no summary, and slim rows in one list - the whole row opens the payslip.
(() => {
  const dialog = document.getElementById('payslipRecordsDialog'), opener = document.querySelector('[data-panel="payslipRecordsDialog"]');
  if (!dialog || !opener) return;
  const body = dialog.querySelector('[data-psr-body]');
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // (a developer account gets the amounts as *********: shown as they come)
  const peso = (v) => (typeof v === 'number' ? new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(v) : String(v ?? ''));
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
  const day = (ymd, year = true) => (/^\d{4}-\d{2}-\d{2}$/.test(String(ymd || '')) ? new Date(ymd + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', ...(year ? { year: 'numeric' } : {}) }) : '');
  const weekday = (ymd) => (/^\d{4}-\d{2}-\d{2}$/.test(String(ymd || '')) ? new Date(ymd + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long' }) : '');
  const signedDay = (at) => { const d = new Date(at); return isNaN(d) ? '' : d.toLocaleDateString('en-US', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric' }); };
  const payrollOf = (row) => { const [y, m] = String(row.month).split('-').map(Number); return { half: Number(row.period) === 2 ? '30th' : '15th', month: `${MONTHS[m - 1] ? MONTHS[m - 1].slice(0, 3) : ''} ${y}` }; };
  const STATES = { signed: 'Signed', waiting: 'Waiting for signature', changed: 'Sign again', open: 'Not final yet' };
  const SHORT = { signed: 'Signed', waiting: 'Waiting', changed: 'Sign again', open: 'Not final' }; // (the phones' rows)
  const initials = (s) => String(s || '').trim().split(/\s+/).map((v) => v[0] || '').slice(0, 2).join('').toUpperCase();
  const svg = (inner, w = 2.1) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
  const ICONS = {
    zip: svg('<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>'),
    excel: svg('<rect x="3.5" y="3.5" width="17" height="17" rx="2.5"/><path d="M3.5 9.5h17M3.5 15h17M9.5 9.5v11"/>'),
    view: svg('<path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="2.8"/>'),
    pdf: svg('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z"/><path d="M14 3v5h5"/><path d="M12 11.5v6"/><path d="m9.5 15 2.5 2.5 2.5-2.5"/>'),
    person: svg('<circle cx="12" cy="8" r="3.6"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/>'),
    payroll: svg('<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'),
    status: svg('<circle cx="12" cy="12" r="8.5"/><path d="m8.5 12.2 2.4 2.4 4.6-4.9"/>'),
    slips: svg('<path d="M7 3h10a2 2 0 0 1 2 2v16l-3-2-2 2-2-2-2 2-2-2-3 2V5a2 2 0 0 1 2-2Z"/><path d="M9 8h6M9 12h6"/>'),
    signed: svg('<path d="M4 17c2.5-.2 3.4-6.5 5.5-6.5 1.6 0 .9 4.5 2.4 4.5 1.3 0 2-2.6 3.3-2.6 1 0 1.2 1.6 2.3 1.6.8 0 1.6-.5 2.5-1.2"/><path d="M4 21h16"/>'),
    waiting: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'),
    pay: svg('<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><circle cx="12" cy="12" r="2.6"/><path d="M6 9.5v.01M18 14.5v.01"/>'),
    caret: svg('<path d="m6 9 6 6 6-6"/>', 2.4),
    check: svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>', 2.6),
    x: svg('<path d="M7 7l10 10M17 7 7 17"/>', 2.4),
    search: svg('<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>'),
    group: svg('<circle cx="9" cy="8.5" r="3.2"/><path d="M3 19.5a6 6 0 0 1 12 0"/><circle cx="17" cy="9.5" r="2.6"/><path d="M15.5 14.2A5 5 0 0 1 21 19.5"/>')
  };
  // the payday month shown (owner, 2026-11-19: "replace that with the 2nd picture method" - the Payroll page's own
  // "Viewing month" switch instead of two dates), or its whole year (Month | Year, 2026-11-20 - was a "Whole year" tick)
  const now = today().split('-').map(Number);
  const state = { ready: false, turn: 0, rows: [], totals: {}, slips: new Map(), people: new Map(), timer: null, year: now[0], month: now[1], whole: false,
    dir: 0, anim: false, shown: { count: 0, signed: 0, total: 0, waiting: 0 } }; // (dir: -1 / 1 = the arrow pressed, 0 = Month | Year or a choice)
  const still = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const CHEVRON = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
  // a choice: its <select> (hidden, the value), the button, an × to clear it, and its menu card (filled when opened)
  const choice = (name, label, icon, options) => `<div class="psr-pick" data-pick="${name}" data-label="${label}"><select data-psr-${name} class="psr-native" tabindex="-1" aria-hidden="true">${options}</select>`
    + `<button type="button" class="psr-pick-btn" data-pick-btn aria-haspopup="listbox" aria-expanded="false"><span class="psr-pick-icon">${ICONS[icon]}</span><span class="psr-pick-value" data-pick-text></span><span class="psr-pick-caret">${ICONS.caret}</span></button>`
    + `<button type="button" class="psr-pick-clear" data-pick-clear aria-label="Clear the ${label.toLowerCase()} choice" title="Clear" hidden>${ICONS.x}</button>`
    + `<div class="psr-menu" data-pick-menu hidden></div></div>`;
  const tile = (kind, icon, label) => `<div class="psr-tile" data-kind="${kind}"><span class="psr-tile-icon">${ICONS[icon]}</span><div class="psr-tile-text"><span class="psr-tile-label">${label}</span><strong data-psr-tile="${kind}">—</strong><small data-psr-tile-note="${kind}"></small></div>${kind === 'signed' ? '<span class="psr-tile-bar" aria-hidden="true"><i data-psr-bar></i></span>' : ''}</div>`;

  function shell() {
    // (the Payroll page's switch, by its own classes - admin-payroll.css; its buttons are marked data-psr-step, not the
    // page's data-step, so they never move the page's month)
    body.innerHTML = `<div class="psr-bar">
        <div class="psr-period">
          <div class="payroll-month-switch psr-month" role="group" aria-label="Payday month">
            <button type="button" class="payroll-month-step" data-psr-step="-1" aria-label="Previous month">${CHEVRON('m15 18-6-6 6-6')}</button>
            <div class="payroll-month-current"><span data-psr-unit>Viewing month</span><strong data-psr-label>—</strong></div>
            <button type="button" class="payroll-month-step" data-psr-step="1" aria-label="Next month">${CHEVRON('m9 18 6-6-6-6')}</button>
          </div>
          <div class="psr-seg" role="group" aria-label="Show a month or a whole year"><button type="button" data-psr-span="month">Month</button><button type="button" data-psr-span="year">Year</button></div>
        </div>
        <div class="psr-filters">
          ${choice('emp', 'Employee', 'person', '<option value="">Everyone</option>')}
          ${choice('period', 'Payroll', 'payroll', '<option value="">15th and 30th</option><option value="1">15th payroll</option><option value="2">30th payroll</option>')}
          ${choice('state', 'Status', 'status', `<option value="">Any status</option>${Object.entries(STATES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}`)}
        </div>
      </div>
      <div class="psr-tiles" aria-live="polite">${tile('count', 'slips', 'Payslips')}${tile('signed', 'signed', 'Signed')}${tile('waiting', 'waiting', 'Waiting')}</div>
      <div class="psr-list" data-psr-list></div>
      <footer class="psr-foot"><p class="psr-say" role="status" data-psr-say></p><div class="psr-foot-actions">
        <button type="button" class="psr-btn" data-psr-zip>${ICONS.zip}<span class="psr-long">Download signed PDFs <small>(.zip)</small></span><span class="psr-short">Signed PDFs</span></button>
        <button type="button" class="psr-btn is-primary" data-psr-excel>${ICONS.excel}<span>Export to Excel</span></button></div></footer>`;
    paint(); syncPicks();
    // the employees to choose from (the accounts list: the Payroll page's own, asked once when the window first opens);
    // their pictures go on the rows, as on the Payroll page
    fetch('/api/employees', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : [])).then((list) => {
      const select = body.querySelector('[data-psr-emp]');
      (Array.isArray(list) ? list : []).filter((u) => !Number(u.is_developer)).sort((a, b) => String(a.full_name || a.username).localeCompare(String(b.full_name || b.username)))
        .forEach((u) => { state.people.set(String(u.id), typeof u.profile_image === 'string' ? u.profile_image.trim() : ''); select.insertAdjacentHTML('beforeend', `<option value="${esc(u.id)}">${esc(u.full_name || u.username)}</option>`); });
      syncPicks(); if (state.rows.length) draw(state.totals);
    }).catch(() => {});
  }
  const field = (name) => body.querySelector(`[data-psr-${name}]`);
  // the switch: "November 2026" (paydays from its 1st to its last day), or "2026" with Year; the arrows step it
  const pad = (n) => String(n).padStart(2, '0');
  const span = () => (state.whole ? { from: `${state.year}-01-01`, to: `${state.year}-12-31`, words: String(state.year) }
    : { from: `${state.year}-${pad(state.month)}-01`, to: `${state.year}-${pad(state.month)}-${pad(lastDay(state.year, state.month))}`, words: `${MONTHS[state.month - 1]} ${state.year}` });
  // the month's name: out to one side, the new one in from the other (dir 0: a short fade up)
  function slideLabel(words) {
    const el = field('label'); if (!el.animate || el.textContent === '—' || still()) { el.textContent = words; return; }
    el.getAnimations().forEach((a) => a.cancel());
    if (el.textContent === words) return;
    const dir = state.dir, off = (s) => (dir ? `translateX(${s * dir * 22}px)` : `translateY(${s * 7}px)`);
    const out = el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: off(-1) }], { duration: 130, easing: 'ease-in', fill: 'forwards' });
    out.onfinish = () => { el.textContent = words; out.cancel(); el.animate([{ opacity: 0, transform: off(1) }, { opacity: 1, transform: 'none' }], { duration: 280, easing: 'cubic-bezier(.2, .8, .2, 1)' }); };
  }
  function paint() {
    const unit = state.whole ? 'year' : 'month';
    slideLabel(span().words); field('unit').textContent = 'Viewing ' + unit;
    body.querySelector('[data-psr-step="-1"]').setAttribute('aria-label', 'Previous ' + unit);
    body.querySelector('[data-psr-step="1"]').setAttribute('aria-label', 'Next ' + unit);
    body.querySelectorAll('[data-psr-span]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.psrSpan === unit)));
  }
  function step(by) {
    state.dir = by > 0 ? 1 : -1;
    if (state.whole) state.year += by;
    else { const k = state.year * 12 + (state.month - 1) + by; state.year = Math.floor(k / 12); state.month = (k % 12) + 1; }
    paint();
  }
  const query = () => { const s = span(), q = new URLSearchParams({ from: s.from, to: s.to }); [['emp', 'employee_id'], ['period', 'period'], ['state', 'state']].forEach(([f, k]) => { if (field(f).value) q.set(k, field(f).value); }); return q.toString(); };
  const say = (text, tone) => { const el = field('say'); el.textContent = text || ''; el.dataset.tone = tone || ''; };

  async function load() {
    const turn = ++state.turn, list = field('list'), anim = state.anim && !still(); state.anim = false;
    say('');
    const old = list.firstElementChild, leaving = anim && state.rows.length && old && old.animate
      ? old.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: state.dir ? `translateX(${-state.dir * 18}px)` : 'translateY(6px)' }], { duration: 180, easing: 'ease-in', fill: 'forwards' }).finished.catch(() => {}) : null;
    list.setAttribute('aria-busy', 'true');
    if (!state.rows.length) list.innerHTML = '<p class="psr-state"><span class="psr-spin" aria-hidden="true"></span>Loading payslips…</p>';
    try {
      const response = await fetch('/api/payslips/records?' + query(), { cache: 'no-store' }), data = await response.json().catch(() => ({}));
      if (leaving) await leaving;
      if (turn !== state.turn) return;
      if (!response.ok) { state.rows = []; state.totals = {}; tiles({}); list.innerHTML = `<p class="psr-state is-error"><b>The payslips could not be listed.</b>${esc(data.message || 'Try again in a moment.')}</p>`; return; }
      state.rows = Array.isArray(data.rows) ? data.rows : []; state.totals = data.totals || {};
      draw(state.totals, anim);
    } catch { if (turn === state.turn) list.innerHTML = '<p class="psr-state is-error"><b>The payslips could not be listed.</b>Check the connection, then try again.</p>'; }
    finally { if (turn === state.turn) list.removeAttribute('aria-busy'); }
  }
  // the three tiles: how many, how many signed (with a bar), how many wait for a signature (the Take-home tile was removed:
  // owner, 2026-12-02, a picture of it + "removed this")
  // a number that runs from what it showed to the new one (about half a second, slowing at the end)
  function run(el, frame, anim) {
    cancelAnimationFrame(el.psrRaf || 0);
    if (!anim) { el.textContent = frame(1); return; }
    const t0 = performance.now(), ms = 560;
    const tick = (now) => { const k = Math.max(0, Math.min(1, (now - t0) / ms)), e = 1 - Math.pow(1 - k, 3); el.textContent = frame(e); if (k < 1) el.psrRaf = requestAnimationFrame(tick); };
    el.psrRaf = requestAnimationFrame(tick);
  }
  const lerp = (a, b, e) => Math.round(a + (b - a) * e);
  function tiles(t, anim = false) {
    const n = state.rows.length, signed = Number(t.signed) || 0, changed = Number(t.changed) || 0, waiting = (Number(t.waiting) || 0) + changed, open = Number(t.open) || 0;
    const was = state.shown;
    const set = (k, frame, note) => { run(body.querySelector(`[data-psr-tile="${k}"]`), frame, anim); body.querySelector(`[data-psr-tile-note="${k}"]`).textContent = note || ''; };
    set('count', (e) => String(lerp(was.count, n, e)), open ? `${open} not final yet` : span().words);
    set('signed', (e) => (n ? `${lerp(was.signed, signed, e)} / ${lerp(was.total || n, n, e)}` : '0'), n ? `${Math.round((signed / n) * 100)}% signed` : 'Nothing to sign');
    set('waiting', (e) => String(lerp(was.waiting, waiting, e)), changed ? `${changed} to sign again` : waiting ? 'For a signature' : 'All caught up');
    state.shown = { count: n, signed, total: n, waiting };
    body.querySelector('[data-psr-bar]').style.width = n ? `${Math.round((signed / n) * 100)}%` : '0%';
    body.querySelector('.psr-tiles').dataset.empty = n ? 'false' : 'true';
  }
  const face = (r) => { const photo = state.people.get(String(r.employee_id)) || ''; return `<div class="payroll-employee-avatar psr-face${photo ? ' has-photo' : ''}" aria-hidden="true"><span>${esc(initials(r.name))}</span>${photo ? `<img src="${esc(photo)}" alt="" loading="lazy" decoding="async">` : ''}</div>`; };
  function draw(t, anim = false) {
    const list = field('list'), rows = state.rows, rise = anim ? ' is-rising' : '';
    tiles(t, anim);
    field('zip').disabled = !rows.some((r) => r.state === 'signed');
    field('excel').disabled = !rows.length;
    if (!rows.length) { list.innerHTML = '<div class="psr-state psr-empty' + rise + '"><span class="psr-empty-icon" aria-hidden="true">' + ICONS.slips + '</span><b>No payslips</b>None has a payday in ' + esc(span().words) + (field('emp').value || field('period').value || field('state').value ? ' with these choices' : '') + '.</div>'; return; }
    list.innerHTML = `<table class="psr-table${rise}"><thead><tr><th scope="col">Employee</th><th scope="col">Payroll</th><th scope="col">Payday</th><th scope="col" class="is-num">Take-home</th><th scope="col">Status</th><th scope="col" class="psr-acts-head"><span class="visually-hidden">View or download</span></th></tr></thead><tbody>${rows.map((r, i) => {
      const url = `/api/payslips/signed-pdf?month=${encodeURIComponent(r.month)}&period=${Number(r.period) === 2 ? 2 : 1}&employee_id=${encodeURIComponent(r.employee_id)}`, p = payrollOf(r);
      return `<tr data-state="${esc(r.state)}" style="--i: ${Math.min(i, 10)}"><td class="psr-who">${face(r)}<span class="psr-who-text"><b>${esc(r.name)}</b><small>${esc([r.employee_number, r.position].filter(Boolean).join(' · ') || ' ')}</small></span></td>
        <td class="psr-payroll"><span class="psr-tag" data-half="${p.half}">${esc(p.half)} · ${esc(p.month)}</span><small>${esc(day(r.cutoff_start, false) + ' – ' + day(r.cutoff_end, false))}</small></td>
        <td class="psr-payday"><span class="psr-label" aria-hidden="true">Payday</span><b>${esc(day(r.payday))}</b><small>${esc(weekday(r.payday))}</small><i class="psr-day-short">${esc(day(r.payday, false))}</i></td>
        <td class="is-num psr-pay"><span class="psr-label" aria-hidden="true">Take-home</span>${esc(peso(r.take_home_pay))}</td>
        <td class="psr-status"><span class="psr-chip" data-state="${esc(r.state)}"><i aria-hidden="true"></i><span class="psr-chip-long">${esc(STATES[r.state] || r.state)}</span><span class="psr-chip-short">${esc(SHORT[r.state] || STATES[r.state] || r.state)}</span></span>${r.state === 'signed' && r.signed_at ? `<small>on ${esc(signedDay(r.signed_at))}</small>` : ''}</td>
        <td class="psr-acts"><button type="button" class="psr-act" data-psr-view="${i}" title="View the payslip" aria-label="View ${esc(r.name)}’s payslip">${ICONS.view}<span>View</span></button>${r.state === 'signed' ? `<span class="psr-pdf"><button type="button" class="psr-act is-pdf" data-signed-pdf="${esc(url)}" title="${r.pdf ? 'Download the signed PDF' : 'The signed PDF is being made'}" aria-label="Download ${esc(r.name)}’s signed PDF">${ICONS.pdf}<span>PDF</span></button><p class="ep-signed-pdf-status" role="status"></p></span>` : ''}</td></tr>`;
    }).join('')}</tbody></table>`;
  }

  // ---- the choices' menu cards ----
  let openPick = null;
  const picks = () => [...body.querySelectorAll('.psr-pick')];
  function syncPicks() {
    picks().forEach((p) => {
      const sel = field(p.dataset.pick), opt = sel.options[sel.selectedIndex], set = !!sel.value, words = opt ? opt.text : '';
      p.querySelector('[data-pick-text]').textContent = words; p.classList.toggle('is-set', set); p.querySelector('[data-pick-clear]').hidden = !set;
      p.querySelector('[data-pick-btn]').setAttribute('aria-label', `${p.dataset.label}: ${words}`);
    });
  }
  // each option with what goes before it: a person's photo or initials (Everyone: a group), the payroll's 15 / 30, a status's dot
  function menuItems(name) {
    const sel = field(name);
    return [...sel.options].map((o) => {
      const lead = name === 'emp' ? (o.value ? face({ employee_id: o.value, name: o.text }) : `<span class="psr-mi-tile">${ICONS.group}</span>`)
        : name === 'period' ? `<span class="psr-mi-tile" data-half="${o.value}">${o.value === '1' ? '15' : o.value === '2' ? '30' : ICONS.payroll}</span>`
        : o.value ? `<span class="psr-mi-dot" data-state="${esc(o.value)}" aria-hidden="true"></span>` : `<span class="psr-mi-tile">${ICONS.status}</span>`;
      return `<button type="button" class="psr-mi" role="option" data-v="${esc(o.value)}" data-find="${esc(o.text.toLowerCase())}" aria-selected="${o.value === sel.value}">${lead}<span class="psr-mi-text">${esc(o.text)}</span><span class="psr-mi-check">${ICONS.check}</span></button>`;
    }).join('');
  }
  const phoneSize = () => !!(window.matchMedia && window.matchMedia('(max-width: 700px)').matches);
  function closePick(focus = false) {
    if (!openPick) return; const p = openPick; openPick = null;
    const m = p.querySelector('[data-pick-menu]'); m.hidden = true; m.innerHTML = ''; m.style.transform = m.style.transition = ''; p.classList.remove('is-open');
    p.querySelector('[data-pick-btn]').setAttribute('aria-expanded', 'false'); p.querySelectorAll('.psr-scrim').forEach((s) => s.remove());
    if (focus) p.querySelector('[data-pick-btn]').focus({ preventScroll: true });
  }
  function showPick(p) {
    closePick(); openPick = p;
    const name = p.dataset.pick, m = p.querySelector('[data-pick-menu]');
    m.innerHTML = (phoneSize() ? `<p class="psr-menu-title">${esc(p.dataset.label)}</p>` : '')
      + (name === 'emp' ? `<label class="psr-menu-search"><span aria-hidden="true">${ICONS.search}</span><input type="search" data-pick-search placeholder="Search employees" aria-label="Search employees" autocomplete="off" spellcheck="false"></label>` : '')
      + `<div class="psr-menu-list" role="listbox" aria-label="${esc(p.dataset.label)}">${menuItems(name)}</div><p class="psr-menu-none" hidden>No one by that name</p>`;
    if (phoneSize()) m.insertAdjacentHTML('beforebegin', '<div class="psr-scrim" aria-hidden="true"></div>');
    m.hidden = false; p.classList.add('is-open'); p.querySelector('[data-pick-btn]').setAttribute('aria-expanded', 'true');
    const chosen = m.querySelector('.psr-mi[aria-selected="true"]'); if (chosen) chosen.scrollIntoView({ block: 'nearest' });
    const first = phoneSize() ? null : (m.querySelector('[data-pick-search]') || chosen || m.querySelector('.psr-mi'));
    if (first) first.focus({ preventScroll: true });
  }
  function choose(p, value) {
    const sel = field(p.dataset.pick); closePick(true);
    if (sel.value === value) return;
    sel.value = value; sel.dispatchEvent(new Event('change', { bubbles: true }));
  }
  const shown = (m) => [...m.querySelectorAll('.psr-mi')].filter((b) => !b.hidden);
  function find(input) {
    const m = input.closest('[data-pick-menu]'), q = input.value.trim().toLowerCase();
    m.querySelectorAll('.psr-mi').forEach((b) => { b.hidden = !!q && !(b.dataset.find || '').includes(q); });
    m.querySelector('.psr-menu-none').hidden = shown(m).length > 0;
  }
  body.addEventListener('input', (e) => { if (e.target.matches('[data-pick-search]')) find(e.target); });
  body.addEventListener('keydown', (e) => {
    const btn = e.target.closest('[data-pick-btn]');
    if (btn && (e.key === 'ArrowDown' || e.key === 'ArrowUp') && !openPick) { e.preventDefault(); showPick(btn.closest('.psr-pick')); return; }
    if (!openPick || !openPick.contains(e.target)) return;
    const m = openPick.querySelector('[data-pick-menu]'), list = shown(m), at = list.indexOf(e.target);
    // (Escape closes only the card: the window stays open)
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePick(true); return; }
    if (e.key === 'Tab') { closePick(); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const k = e.key === 'ArrowDown' ? (at < 0 ? 0 : Math.min(list.length - 1, at + 1)) : (at <= 0 ? -1 : at - 1); if (k < 0) { const s = m.querySelector('[data-pick-search]'); if (s) s.focus(); } else if (list[k]) list[k].focus(); return; }
    if (e.key === 'Home' && at >= 0) { e.preventDefault(); list[0].focus(); return; }
    if (e.key === 'End' && at >= 0) { e.preventDefault(); list[list.length - 1].focus(); return; }
    if (e.key === 'Enter' && e.target.matches('[data-pick-search]')) { e.preventDefault(); if (list[0]) choose(openPick, list[0].dataset.v); }
  });
  // a press anywhere else closes the card
  document.addEventListener('pointerdown', (e) => { if (openPick && !openPick.contains(e.target)) closePick(); }, true);
  // (phones: a tap on the dim layer closes the card on its click, so the tap ends there - closed on the press, the
  // click fell through to the payslip row under it and opened it, 2026-11-20)
  body.addEventListener('click', (e) => { if (openPick && e.target.closest('.psr-scrim')) { e.stopPropagation(); closePick(); } });
  dialog.addEventListener('close', () => closePick());
  // Phones: a choice's card slides down to close (owner, 2026-11-20: "the slide down to close this row is not working" -
  // the slide closed the whole window, or did nothing on the list). The card follows the finger from its handle or title,
  // the dim layer above it, or anywhere while its list is at the top; past 90px or on a quick flick it closes, else it
  // springs back. The window under it stays open: these touches stop here, so the window's own slide-down
  // (admin-leaves-mobile.js) never gets them.
  let drag = null;
  body.addEventListener('touchstart', (e) => {
    drag = null;
    if (!openPick || !phoneSize() || !e.target.closest('[data-pick-menu], .psr-scrim')) return;
    e.stopPropagation();
    const m = openPick.querySelector('[data-pick-menu]'), list = e.target.closest('.psr-menu-list');
    if (e.touches.length !== 1 || !openPick.contains(e.target) || e.target.closest('input') || (list && list.scrollTop > 0)) return;
    drag = { m, scrim: m.previousElementSibling && m.previousElementSibling.matches('.psr-scrim') ? m.previousElementSibling : null, y0: e.touches[0].clientY, x0: e.touches[0].clientX, t0: Date.now(), dy: 0, on: false };
  }, { passive: true });
  body.addEventListener('touchmove', (e) => {
    if (!drag) return;
    e.stopPropagation();
    const t = e.touches[0]; drag.dy = t.clientY - drag.y0;
    if (!drag.on) {
      if (drag.dy < 0 || Math.abs(t.clientX - drag.x0) > Math.abs(drag.dy)) { drag = null; return; }
      if (drag.dy < 10) return;
      drag.on = true; drag.m.getAnimations().forEach((a) => a.finish()); drag.m.style.transition = 'none';
      if (drag.scrim) { drag.scrim.getAnimations().forEach((a) => a.finish()); drag.scrim.style.transition = 'none'; }
    }
    if (e.cancelable) e.preventDefault();
    const dy = Math.max(0, drag.dy);
    drag.m.style.transform = `translateY(${dy}px)`;
    if (drag.scrim) drag.scrim.style.opacity = String(Math.max(0, 1 - dy / Math.max(1, drag.m.offsetHeight)));
  }, { passive: false });
  const letGo = (e) => {
    if (!drag) return;
    if (e) e.stopPropagation();
    const d = drag; drag = null;
    if (!d.on) return;
    const fast = d.dy / Math.max(1, Date.now() - d.t0) > 0.6, ease = still() ? 'none' : 'transform .2s cubic-bezier(.4, 0, 1, 1), opacity .2s ease';
    if (d.dy > 90 || (d.dy > 30 && fast)) {
      d.m.style.transition = ease; d.m.style.transform = 'translateY(105%)';
      if (d.scrim) { d.scrim.style.transition = still() ? 'none' : 'opacity .2s ease'; d.scrim.style.opacity = '0'; }
      setTimeout(() => { if (openPick && openPick.contains(d.m)) closePick(); }, still() ? 0 : 190);
    } else {
      d.m.style.transition = still() ? 'none' : 'transform .26s cubic-bezier(.2, .8, .2, 1)'; d.m.style.transform = '';
      if (d.scrim) { d.scrim.style.transition = still() ? 'none' : 'opacity .26s ease'; d.scrim.style.opacity = ''; }
    }
  };
  body.addEventListener('touchend', letGo);
  body.addEventListener('touchcancel', letGo);

  // View: the payslip itself, read-only, as the page's View shows it (payslips.js)
  async function view(row, button) {
    if (typeof window.openPayslipView !== 'function') return;
    button.disabled = true;
    try {
      let slips = state.slips.get(String(row.employee_id));
      if (!slips) { const r = await fetch('/api/payslips?employee_id=' + encodeURIComponent(row.employee_id), { cache: 'no-store' }); slips = r.ok ? await r.json() : []; state.slips.set(String(row.employee_id), slips); }
      const slip = (Array.isArray(slips) ? slips : []).find((s) => s.month === row.month && Number(s.period) === Number(row.period));
      if (!slip) { say('This payslip is no longer there. The list is loaded again.', 'error'); load(); return; }
      await window.openPayslipView(slip, { id: row.employee_id, full_name: row.name }, button);
    } catch { say('The payslip could not be opened. Try again.', 'error'); }
    finally { button.disabled = false; }
  }
  // a file from the server, saved with its own name; what went wrong is said in words
  async function download(kind, button) {
    button.disabled = true; say(kind === 'excel' ? 'Making the Excel file…' : 'Collecting the signed PDFs…');
    try {
      const r = await fetch(`/api/payslips/records/${kind}?` + query(), { cache: 'no-store' });
      if (!r.ok) { const j = await r.json().catch(() => null); say((j && j.message) || 'The file could not be made. Try again in a moment.', 'error'); return; }
      const blob = await r.blob(), cd = r.headers.get('Content-Disposition') || '', m = /filename="([^"]+)"/i.exec(cd);
      const url = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = url; a.download = m ? m[1] : kind === 'excel' ? 'Payslip records.xlsx' : 'Signed payslips.zip';
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
      say(kind === 'excel' ? 'Excel file downloaded.' : 'Signed PDFs downloaded.', 'good');
    } catch { say('The file could not be downloaded. Check the connection and try again.', 'error'); }
    finally { button.disabled = false; }
  }

  body.addEventListener('click', (e) => {
    const pb = e.target.closest('[data-pick-btn]'); if (pb) { const p = pb.closest('.psr-pick'); if (openPick === p) closePick(); else showPick(p); return; }
    const pc = e.target.closest('[data-pick-clear]'); if (pc) { choose(pc.closest('.psr-pick'), ''); return; }
    const mi = e.target.closest('.psr-mi'); if (mi) { choose(mi.closest('.psr-pick'), mi.dataset.v); return; }
    const q = e.target.closest('[data-psr-step]'); if (q) { step(Number(q.dataset.psrStep)); state.anim = true; load(); return; }
    const u = e.target.closest('[data-psr-span]'); if (u) { const whole = u.dataset.psrSpan === 'year'; if (whole !== state.whole) { state.whole = whole; state.dir = 0; paint(); state.anim = true; load(); } return; }
    const v = e.target.closest('[data-psr-view]'); if (v) { const row = state.rows[Number(v.dataset.psrView)]; if (row) view(row, v); return; }
    if (e.target.closest('[data-psr-excel]')) { download('excel', field('excel')); return; }
    if (e.target.closest('[data-psr-zip]')) download('zip', field('zip'));
  });
  body.addEventListener('change', (e) => {
    if (e.target.matches('select')) { syncPicks(); clearTimeout(state.timer); state.timer = setTimeout(() => { state.dir = 0; state.anim = true; load(); }, 200); }
  });
  // each opening reads the list again (the payslips may have changed or been signed since)
  opener.addEventListener('click', () => { if (!state.ready) { state.ready = true; shell(); } state.slips.clear(); state.dir = 0; state.anim = true; load(); });
})();
