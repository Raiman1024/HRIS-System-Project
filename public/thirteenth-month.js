// 13th month pay (owner, 2026-12-02: "is it possible to add the 13 month pay?", then "Yes, build part 1"): the Payroll
// page's window that works out each person's 13th month pay for a year - the basic pay earned in it ÷ 12 (the rule and
// the numbers come from thirteenth-month.js on the server). Per person: the basic pay of their payslips in the HRIS
// (after absences and late), the payrolls not made yet (their days still to come as full days), the last days of December
// on next year's January 15th payroll (year_end - the year is its days, January 1 to December 31: owner, 2026-12-09), a box for the basic pay
// of the year's payrolls made before the HRIS (typed once by the admin), and the 13th month pay - worked out, or an
// amount the admin typed over it ("Use it" brings the worked-out one back). It goes on the December 15th payslip as the
// line "13th month pay" when that payslip is made (thirteenth-month.js onNewPayslip). Counting starts on the date
// hired (owner, 2026-12-09; the probationary start, 2 months after it, before), unless the admin types another day.
// The look (owner, 2026-12-02: "can you make that simple design so it can be easy to understand it"; chose "Simple list
// + details"): one line per person - photo, name, where counting starts, ONE status ("Type pay before Oct 15th", "Ready",
// "On the Dec 15th payslip" ...) and the amount; a click opens the person's card with the sum step by step (payslips +
// payrolls not made yet + pay before the HRIS = basic pay counted, ÷ 12 = 13th month pay) and the boxes to type in (the
// pay before the HRIS, the amount, the counting start). Above: the rule in one line ("How is it worked out?" opens the
// rest) and the sending bar. (The three tiles - 13th month pay in all / Needs your input / On payslips - were removed:
// owner, 2026-12-02, a picture of them + "removed this"; chose "Both", with Payslip records' Take-home tile.)
// It opens and closes like the page's other windows (admin-payroll.js, [data-panel]); each opening asks for the year
// again, unless changes are still unsaved - those stay (with "Not saved yet") until they are saved or undone. Nothing
// is asked again by itself. A new counting start is worked out by the server when it is saved.
(() => {
  const dialog = document.getElementById('thirteenthMonthDialog'), opener = document.querySelector('[data-panel="thirteenthMonthDialog"]');
  if (!dialog || !opener) return;
  const body = dialog.querySelector('[data-tm-body]');
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // (a developer account gets the amounts as *********: shown as they come, with nothing to type)
  const money = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' });
  const plainMoney = new Intl.NumberFormat('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const peso = (v) => (typeof v === 'number' ? money.format(v) : String(v ?? ''));
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const thisYear = () => Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric' }).format(new Date()));
  const day = (ymd) => (/^\d{4}-\d{2}-\d{2}$/.test(String(ymd || '')) ? new Date(ymd + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' }) : '');
  const payrollWords = (p) => { if (!p) return ''; const m = Number(String(p.month).slice(5, 7)); return `${(MONTHS[m - 1] || '').slice(0, 3)} ${Number(p.period) === 2 ? '30th' : '15th'}`; };
  const initials = (s) => String(s || '').trim().split(/\s+/).map((v) => v[0] || '').slice(0, 2).join('').toUpperCase();
  const svg = (inner, w = 2.1) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
  const ICONS = {
    gift: svg('<rect x="3.5" y="8" width="17" height="4.5" rx="1.2"/><path d="M5 12.5V20h14v-7.5M12 8v12"/><path d="M12 8C10.6 5 8.7 4.3 7.8 5.2c-1 1 .2 2.8 4.2 2.8Zm0 0c1.4-3 3.3-3.7 4.2-2.8 1 1-.2 2.8-4.2 2.8Z"/>'),
    type: svg('<path d="M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17Z"/><path d="m14.5 7.5 3 3"/>'),
    slip: svg('<path d="M7 3h10a2 2 0 0 1 2 2v16l-3-2-2 2-2-2-2 2-2-2-3 2V5a2 2 0 0 1 2-2Z"/><path d="M9 8h6M9 12h6"/>'),
    info: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8v.01"/>', 2.2),
    caret: svg('<path d="m6 9 6 6 6-6"/>', 2.4),
    save: svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>', 2.6),
    undo: svg('<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'),
    send: svg('<path d="M21 3 10 14"/><path d="m21 3-7 18-4-7-7-4 18-7Z"/>'),
    clock: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'),
    calendar: svg('<rect x="4" y="5.5" width="16" height="14.5" rx="2.2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>'),
    equals: svg('<path d="M6 9.5h12M6 14.5h12"/>', 2.4)
  };
  const CHEVRON = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
  const still = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const state = { ready: false, turn: 0, year: thisYear(), data: null, drafts: new Map(), people: new Map(), saving: false, anim: false, open: new Set(), editing: new Set() };

  // pesos as typed: '' = cleared (null); else the amount in cents, or NaN when it is not an amount (commas and ₱ allowed)
  const MAX = 9999999999;
  const readCents = (text) => { const t = String(text ?? '').trim().replace(/,/g, '').replace(/^₱\s*/, ''); if (!t) return null; if (!/^\d+(\.\d{1,2})?$/.test(t)) return NaN; const c = Math.round(Number(t) * 100); return c > MAX ? NaN : c; };
  const toCents = (v) => (typeof v === 'number' ? Math.round(v * 100) : null);
  const typedText = (c) => (c === null ? '' : plainMoney.format(c / 100));
  const masked = () => !!(state.data && state.data.rows.some((r) => typeof r.final_amount !== 'number'));

  // each person's draft: the before-the-HRIS box, the amount box and the counting start as typed, next to what the server has
  const draftOf = (row) => {
    const id = String(row.employee_id);
    if (!state.drafts.has(id)) state.drafts.set(id, { before: typedText(toCents(row.before_pay)), amount: typedText(toCents(row.amount)), from: typeof row.count_from === 'string' ? row.count_from : '' });
    return state.drafts.get(id);
  };
  // "Counting starts" as picked: '' (empty = the date hired) or a day of the window's year; anything else is wrong
  const fromOk = (text) => !text || (/^\d{4}-\d{2}-\d{2}$/.test(text) && text.startsWith(`${state.data.year}-`));
  // the numbers of a row as its boxes say now (stale: "Counting starts" changed and not saved yet - the server works the
  // year out again from that day when it is saved)
  function figures(row) {
    const d = draftOf(row), before = readCents(d.before), earned = (toCents(row.earned_pay) || 0) + (toCents(row.to_come_pay) || 0) + (toCents(row.year_end_pay) || 0);
    const counted = earned + (Number.isNaN(before) ? 0 : before || 0), worked = Math.round(counted / 12);
    const typed = readCents(d.amount), changed = typed !== null && !Number.isNaN(typed) && typed !== worked;
    const badFrom = !fromOk(d.from), stale = (d.from || null) !== (row.count_from || null);
    return { before, counted, worked, typed, changed, final: changed ? typed : worked, stale, badFrom, bad: Number.isNaN(before) || Number.isNaN(typed) || badFrom };
  }
  // what a save sends for a row, and whether it differs from what the server has
  const sendOf = (row) => { const f = figures(row), d = draftOf(row); return { employee_id: row.employee_id, before_pay: f.before === null ? null : f.before / 100, amount: f.changed ? f.typed / 100 : null, count_from: d.from || null }; };
  const differs = (row) => { const s = sendOf(row); return toCents(s.before_pay) !== toCents(row.before_pay) || toCents(s.amount) !== toCents(row.amount) || s.count_from !== (row.count_from || null); };
  const changedRows = () => (state.data ? state.data.rows.filter((row) => !figures(row).bad && differs(row)) : []);
  const badRows = () => (state.data ? state.data.rows.filter((row) => figures(row).bad) : []);
  const unsaved = (row) => figures(row).bad || differs(row);
  // ("Aug 22" for a day of the year shown; "Jan 1, 2027" with its year for one in another year)
  const short = (ymd) => (String(ymd || '').startsWith(`${state.data ? state.data.year : ''}-`) ? day(ymd).replace(/, \d{4}$/, '') : day(ymd));
  // the first payroll in the HRIS for this person (the payrolls before it are typed: "pay before Oct 15th")
  const firstOf = (row) => row.hris_from || row.first_payroll || null;
  // whether the pay before the HRIS still has to be typed (the server's before_needed), and for which days
  const needsBefore = (row) => row.before_needed !== false && !(Number(row.final_amount) === 0 && hiredAfterYear(row));
  const hiredAfterYear = (row) => typeof row.counts_from === 'string' && row.counts_from > `${state.data.year}-12-31`;
  const beforeWords = (row) => { const first = firstOf(row); return first ? `Pay before ${payrollWords(first)}` : `Pay in ${state.data.year}`; };
  // the date hired, and the date hired when it falls in the year shown
  const hiredOf = (row) => (/^\d{4}-\d{2}-\d{2}$/.test(String(row.date_hired || '')) ? String(row.date_hired) : '');
  const hiredIn = (row) => (hiredOf(row).startsWith(`${state.data.year}-`) ? hiredOf(row) : '');

  function shell() {
    body.innerHTML = `<div class="tm-bar">
        <div class="payroll-month-switch tm-year" role="group" aria-label="Year">
          <button type="button" class="payroll-month-step" data-tm-step="-1" aria-label="Previous year">${CHEVRON('m15 18-6-6 6-6')}</button>
          <div class="payroll-month-current"><span>13th month pay for</span><strong data-tm-label>—</strong></div>
          <button type="button" class="payroll-month-step" data-tm-step="1" aria-label="Next year">${CHEVRON('m9 18 6-6-6-6')}</button>
        </div>
        <div class="tm-rule"><p><span class="tm-rule-icon">${ICONS.info}</span><b>13th month pay = basic pay earned this year ÷ 12</b></p>
          <button type="button" class="tm-how-btn" data-tm-how aria-expanded="false">How is it worked out?<span>${ICONS.caret}</span></button></div>
      </div>
      <ul class="tm-how" data-tm-how-text hidden></ul>
      <div class="tm-send" data-tm-send-bar>
        <span class="tm-send-icon" aria-hidden="true">${ICONS.slip}</span>
        <div class="tm-send-text"><b data-tm-send-title>—</b><small data-tm-send-note></small></div>
        <label class="tm-switch"><input type="checkbox" role="switch" data-tm-auto-switch><span class="tm-switch-track" aria-hidden="true"><i></i></span><span class="tm-switch-label">Add it to the Dec 15th payslips by itself</span></label>
        <button type="button" class="tm-btn is-primary tm-send-btn" data-tm-send>${ICONS.send}<span>Send 13th month pay</span></button>
      </div>
      <div class="tm-list" data-tm-list></div>
      <div class="tm-sheet-wrap" data-tm-sheet hidden><div class="tm-sheet" role="dialog" aria-modal="true" aria-labelledby="tmSheetTitle" data-tm-sheet-card></div></div>
      <footer class="tm-foot"><p class="tm-say" role="status" data-tm-say></p><div class="tm-foot-actions">
        <button type="button" class="tm-btn" data-tm-undo hidden>${ICONS.undo}<span>Undo changes</span></button>
        <button type="button" class="tm-btn is-primary" data-tm-save disabled>${ICONS.save}<span>Save</span><span class="tm-count" data-tm-count hidden></span></button></div></footer>`;
    // the photos on the rows: the accounts list, asked once when the window first opens (as Payslip records does)
    fetch('/api/employees', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : [])).then((list) => {
      (Array.isArray(list) ? list : []).forEach((u) => { state.people.set(String(u.id), typeof u.profile_image === 'string' ? u.profile_image.trim() : ''); });
      body.querySelectorAll('[data-tm-face]').forEach((el) => { const photo = state.people.get(el.dataset.tmFace); if (photo && !el.querySelector('img')) { el.classList.add('has-photo'); el.insertAdjacentHTML('beforeend', `<img src="${esc(photo)}" alt="" loading="lazy" decoding="async">`); } });
    }).catch(() => {});
  }
  const field = (name) => body.querySelector(`[data-tm-${name}]`);
  const say = (text, tone) => { const el = field('say'); el.textContent = text || ''; el.dataset.tone = tone || ''; };
  // "How is it worked out?": the rule in a few short lines (the first payroll in the HRIS named, as this year has it)
  function howText() {
    const firsts = state.data ? state.data.rows.map(firstOf).filter(Boolean).map((p) => `${p.month}|${p.period}`).sort() : [];
    const first = firsts.length ? payrollWords({ month: firsts[0].slice(0, 7), period: Number(firsts[0].slice(8)) }) : '';
    return [
      '<b>Counted:</b> the days from January 1 to December 31 - basic pay, minus absences (Leave Without Pay too) and late. Paid leave and paid Saturdays count.',
      '<b>Not counted:</b> holiday pay, overtime, allowances and other items.',
      '<b>Counting starts</b> on the date hired (the whole year for anyone hired before it). You can type another day for one person.',
      '<b>Payrolls not made yet</b> are counted too: their days still to come as full days.',
      '<b>The year\'s ends:</b> the January 15th payroll starts in late December - only its days from January 1 count. The last days of December are on next January\'s payroll - they count in this year.',
      first ? `<b>Before the HRIS:</b> the system has payslips from the ${esc(first)} payroll. Type each person's basic pay before it once.` : '<b>Before the HRIS:</b> type each person\'s basic pay of the payrolls not in the system once.',
      '<b>Sending:</b> with the switch on, each December 15th payslip gets the line "13th month pay" by itself. Or press "Send 13th month pay" to put it on a payroll you choose (payday up to December 24). Each person gets it once a year.'
    ].map((t) => `<li>${t}</li>`).join('');
  }

  // the server's answer kept: the year, its people and totals, the switch, the payroll it goes on, the payrolls to send on
  const keep = (data) => { state.data = { year: data.year, rows: Array.isArray(data.rows) ? data.rows : [], totals: data.totals || {}, auto: data.auto !== false, target: data.target || null, sendPayrolls: Array.isArray(data.send_payrolls) ? data.send_payrolls : [] }; };
  const targetWords = () => (state.data && state.data.target ? payrollWords(state.data.target) : '');
  async function load() {
    const turn = ++state.turn, list = field('list'), anim = state.anim && !still(); state.anim = false;
    field('label').textContent = String(state.year);
    say(''); list.setAttribute('aria-busy', 'true');
    if (!state.data) list.innerHTML = '<p class="tm-state"><span class="tm-spin" aria-hidden="true"></span>Working out the 13th month pay…</p>';
    try {
      const response = await fetch('/api/payroll/thirteenth-month?year=' + state.year, { cache: 'no-store' }), data = await response.json().catch(() => ({}));
      if (turn !== state.turn) return;
      if (!response.ok) { state.data = null; list.innerHTML = `<p class="tm-state is-error"><b>The 13th month pay could not be worked out.</b>${esc(data.message || 'Try again in a moment.')}</p>`; foot(); return; }
      keep(data); state.drafts.clear(); state.editing.clear();
      draw(anim);
    } catch { if (turn === state.turn) list.innerHTML = '<p class="tm-state is-error"><b>The 13th month pay could not be worked out.</b>Check the connection, then try again.</p>'; }
    finally { if (turn === state.turn) list.removeAttribute('aria-busy'); }
  }

  // the sending bar: where it goes (sent / by itself / not yet), the switch, and Send
  function sendBar() {
    const bar = field('send-bar'); if (!bar || !state.data) return;
    const t = state.data.target, hide = masked(), canSend = !hide && state.data.sendPayrolls.length > 0;
    const when = t && t.at ? new Date(t.at).toLocaleDateString('en-US', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric' }) : '';
    field('send-title').textContent = !t ? 'Not sent yet' : t.source === 'sent' ? `Sent on the ${payrollWords(t)} payroll` : 'Goes on the Dec 15th payslips by itself';
    field('send-note').textContent = !t ? (canSend ? 'Send it on a payroll, or switch on "by itself"' : 'Switch on "by itself", or send it on a payroll up to December 24')
      : t.source === 'sent' ? `${when ? when + ' · ' : ''}${t.by ? 'by ' + t.by + ' · ' : ''}payslips made later get it too` : 'When each payslip is made, from 12 noon on payday';
    const sw = field('auto-switch'); sw.checked = !!state.data.auto; sw.disabled = hide; sw.closest('.tm-switch').hidden = !!(t && t.source === 'sent');
    const btn = field('send'); btn.hidden = hide; btn.disabled = !canSend;
    btn.title = canSend ? '' : 'No payroll of ' + state.data.year + ' left to send it on (payday up to December 24)';
    bar.dataset.state = !t ? 'none' : t.source;
  }
  const face = (row) => { const photo = state.people.get(String(row.employee_id)) || ''; return `<div class="payroll-employee-avatar tm-face${photo ? ' has-photo' : ''}" data-tm-face="${esc(row.employee_id)}" aria-hidden="true"><span>${esc(initials(row.name))}</span>${photo ? `<img src="${esc(photo)}" alt="" loading="lazy" decoding="async">` : ''}</div>`; };
  // where the year counts from, in a few words (under the name)
  function fromWords(row) {
    const from = typeof row.counts_from === 'string' ? row.counts_from : '';
    if (!from) return 'Whole year';
    if (hiredAfterYear(row)) return `Hired ${short(from)}`;
    return `Counts from ${short(from)}${row.count_source === 'typed' ? ' (typed)' : row.count_source === 'hired' ? ' (hired)' : ''}`;
  }
  // the one status of a person: what to do, or where it stands
  function statusOf(row, f) {
    if (f.bad) return ['bad', 'Fix the amount'];
    if (unsaved(row)) return ['warn', 'Not saved yet'];
    // (once it is on a payslip, that comes first: the payslip's amount is what was paid)
    const on = row.on_payslip, onAmount = on && typeof on.thirteenth_pay === 'number' ? on.thirteenth_pay : 0;
    if (on && onAmount > 0) return toCents(onAmount) === f.final ? ['good', `On the ${payrollWords(on)} payslip`] : ['info', `${payrollWords(on)} payslip has ${peso(onAmount)}`];
    if (f.before === null && needsBefore(row)) return ['todo', `Type ${beforeWords(row).replace(/^Pay/, 'pay')}`];
    if (on) return ['muted', `${payrollWords(on)} payslip made without it`];
    if (f.final <= 0 && hiredAfterYear(row)) return ['muted', `Hired after ${state.data.year}`];
    if (row.left_out) return ['muted', 'Left out of the send'];
    if (f.changed) return ['warn', 'Typed amount'];
    return ['good', 'Ready'];
  }
  const chip = ([tone, words]) => `<span class="tm-chip" data-tone="${tone}"><i aria-hidden="true"></i>${esc(words)}</span>`;
  // a money box: ₱ before it, the amount as typed
  const box = (kind, row, value, label, extra = '') => `<label class="tm-box${extra}"><span class="tm-peso" aria-hidden="true">₱</span><input type="text" inputmode="decimal" autocomplete="off" spellcheck="false" placeholder="0.00" value="${esc(value)}" data-tm-input="${kind}" data-tm-id="${esc(row.employee_id)}" aria-label="${esc(label)}"></label>`;
  // one person: the line (photo, name, counting start, status, amount) and, when open, the card with the sum
  function itemHtml(row, i) {
    const f = figures(row), hide = masked(), open = state.open.has(String(row.employee_id));
    return `<li class="tm-item${open ? ' is-open' : ''}" data-tm-row="${esc(row.employee_id)}" style="--i: ${Math.min(i, 10)}">
      <button type="button" class="tm-item-head" data-tm-toggle="${esc(row.employee_id)}" aria-expanded="${open}">
        ${face(row)}<span class="tm-who"><b>${esc(row.name)}</b><small data-tm-from-words>${esc(fromWords(row))}</small></span>
        <span class="tm-item-status" data-tm-status>${hide ? '' : chip(statusOf(row, f))}</span>
        <span class="tm-item-amount" data-tm-amt>${esc(hide ? peso(row.final_amount) : peso(f.final / 100))}</span>
        <span class="tm-item-caret" aria-hidden="true">${ICONS.caret}</span>
      </button>
      <div class="tm-detail" data-tm-detail${open ? '' : ' hidden'}>${open ? detailHtml(row) : ''}</div>
    </li>`;
  }
  // the card (owner, 2026-12-02: "redesign this"; chose "Result first + receipt"): the 13th month pay big at the top
  // ("₱32,465.00 basic pay ÷ 12" under its name, "Change" to type another amount), then a receipt of the parts - each
  // with an icon, the box to type in marked - and the basic pay counted; at the foot the counting start and the payslip
  // it goes on, as two chips
  const editing = (row, f) => state.editing.has(String(row.employee_id)) || f.changed || Number.isNaN(f.typed);
  function detailHtml(row) {
    const d = draftOf(row), f = figures(row), hide = masked(), year = state.data.year;
    const slips = row.payslips ? `${row.payslips} payslip${row.payslips === 1 ? '' : 's'} · ${payrollWords(row.first_payroll)}${row.payslips > 1 ? ' – ' + payrollWords(row.last_payroll) : ''}` : 'No payslip yet';
    const off = (typeof row.absent_deduction === 'number' ? row.absent_deduction : 0) + (typeof row.late_deduction === 'number' ? row.late_deduction : 0);
    const out = Number(row.payslips_left_out) || 0, part = Number(row.payslips_part) || 0, from = typeof row.counts_from === 'string' ? row.counts_from : '';
    const notes = [off > 0 ? `after ${peso(off)} absences & late` : '', out ? `${out} payslip${out === 1 ? '' : 's'} before ${short(from)} left out` : '', part ? `${part} counted from ${short(from || `${year}-01-01`)}` : ''].filter(Boolean).join(' · ');
    const coming = (row.to_come_payrolls || []).map(payrollWords), opens = Number(row.to_come_open) || 0;
    const comingNote = row.rate_missing ? 'No daily rate: not counted' : [coming.length ? coming.join(', ') : '', opens ? `days to come of ${opens} open payslip${opens === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · ');
    const showBefore = needsBefore(row) || d.before, edit = editing(row, f);
    const item = (icon, tone, label, note, value, cls = '') => `<li class="tm-rc${cls}" data-tone="${tone}"><span class="tm-rc-icon" aria-hidden="true">${ICONS[icon]}</span><span class="tm-rc-text"><b>${label}</b>${note ? `<small>${esc(note)}</small>` : ''}</span><span class="tm-rc-value">${value}</span></li>`;
    const result = (amount, words) => `<div class="tm-result${f.changed ? ' is-typed' : ''}"><span class="tm-result-icon" aria-hidden="true">${ICONS.gift}</span><div class="tm-result-text"><span class="tm-result-label">13th month pay</span><small data-tm-counted-words>${words}</small></div><div class="tm-result-amount">${amount}</div></div>`;
    if (hide) return `<div class="tm-card">${result(`<strong>${esc(peso(row.final_amount))}</strong>`, `${esc(peso(row.counted_pay))} basic pay ÷ 12`)}</div>`;
    return `<div class="tm-card">
        ${result(`${edit ? box('amount', row, d.amount || typedText(f.worked), `${row.name}: 13th month pay`, (Number.isNaN(f.typed) ? ' is-bad' : '') + (f.changed ? ' is-changed' : '')) : `<strong data-tm-final>${esc(peso(f.final / 100))}</strong>`}<small data-tm-note>${noteHtml(row, f)}</small>`, `${esc(peso(f.counted / 100))} basic pay ÷ 12`)}
        <ul class="tm-receipt">
          ${item('slip', 'slips', 'Payslips in the HRIS', `${slips}${notes ? ' · ' + notes : ''}`, esc(peso(row.earned_pay)))}
          ${(row.to_come_payrolls || []).length || opens || row.rate_missing ? item('clock', 'coming', 'Payrolls not made yet', `${comingNote}${comingNote && !row.rate_missing ? ' · days to come as full days' : ''}`, `+ ${esc(peso(row.to_come_pay))}`) : ''}
          ${row.year_end ? item('calendar', 'coming', esc(short(row.year_end.from) + (row.year_end.from !== row.year_end.to ? ' – ' + short(row.year_end.to) : '')), `Last days of the year, on the ${payrollWords(row.year_end.payroll)} payroll of ${String(row.year_end.payroll.month).slice(0, 4)}${row.year_end.days_to_come ? ' · days to come as full days' : ''}`, `+ ${esc(peso(row.year_end_pay))}`) : ''}
          ${showBefore ? item('type', 'before', esc(beforeWords(row)), Number.isNaN(f.before) ? 'Type an amount, like 25,000.00' : `${from ? `from ${short(from)} · ` : ''}type it from your old payroll records`, `<span class="tm-plus">+</span>${box('before', row, d.before, `${row.name}: ${beforeWords(row).replace(/^Pay/, 'basic pay')}`, Number.isNaN(f.before) ? ' is-bad' : f.before === null ? ' is-todo' : '')}`, ` is-input${f.before === null ? ' is-todo' : ''}`) : ''}
          <li class="tm-rc is-total${f.stale ? ' is-stale' : ''}" data-tone="total"><span class="tm-rc-icon" aria-hidden="true">${ICONS.equals}</span><span class="tm-rc-text"><b>Basic pay counted</b><small data-tm-stale>${f.stale ? 'Save to work it out from the new date' : 'This ÷ 12 is the 13th month pay'}</small></span><span class="tm-rc-value"><b data-tm-counted>${esc(peso(f.counted / 100))}</b></span></li>
        </ul>
        <div class="tm-card-foot">
          <div class="tm-foot-chip"><span class="tm-foot-icon" aria-hidden="true">${ICONS.calendar}</span><label class="tm-from${f.badFrom ? ' is-bad' : ''}${d.from ? ' is-set' : ''}"><span>Counts from</span><input type="date" min="${year}-01-01" max="${year}-12-31" value="${esc(d.from || hiredIn(row))}" data-tm-input="from" data-tm-id="${esc(row.employee_id)}" aria-label="${esc(row.name)}: 13th month counting starts (empty = the date hired)"></label><small class="tm-from-hint" data-tm-from-hint>${fromHint(row, f)}</small></div>
          <div class="tm-foot-chip is-pay"><span class="tm-foot-icon" aria-hidden="true">${ICONS.slip}</span><span class="tm-pay" data-tm-pay>${payslipHtml(row, f)}</span></div>
        </div>
      </div>`;
  }
  // under the date box (HTML): where the day comes from, or that a new date waits for Save
  function fromHint(row, f) {
    const year = state.data.year, hired = hiredOf(row);
    if (f.badFrom) return esc(`Choose a day in ${year}`);
    if (f.stale) return 'Not saved yet';
    if (draftOf(row).from) return hired ? `Typed · <button type="button" class="tm-use" data-tm-auto="${esc(row.employee_id)}">${hiredIn(row) ? 'Use the date hired (' + esc(short(hired)) + ')' : hired < `${year}-01-01` ? 'Count the whole year' : 'Use the date hired'}</button>` : 'Typed by the admin';
    if (!hired) return 'No date hired: the whole year counts';
    if (hiredIn(row)) return 'The date hired';
    return hired < `${year}-01-01` ? esc(`Hired ${day(hired)}: the whole year counts`) : esc(`Hired ${day(hired)}: nothing counts in ${year}`);
  }
  // the payslip it goes on (the payroll it was sent for, or the December 15th one by itself): on it already (and with
  // which amount), made without it, still to come, or not sent yet
  function payslipHtml(row, f) {
    const on = row.on_payslip, year = state.data.year, t = state.data.target;
    if (on) {
      const amount = typeof on.thirteenth_pay === 'number' ? on.thirteenth_pay : 0, w = payrollWords(on);
      if (amount <= 0) return `<span data-state="missing">The ${esc(w)} payslip was made without it</span>`;
      if (toCents(amount) === f.final) return `<span data-state="paid">On the ${esc(w)} payslip</span>`;
      return `<span data-state="differs">The ${esc(w)} payslip has ${esc(peso(amount))} (worked out that day)</span>`;
    }
    if (year < thisYear()) return '';
    if (row.left_out) return '<span data-state="missing">Left out of the send</span>';
    // (₱0.00 - hired after the year, say - puts no line on it: thirteenth-month.js onNewPayslip)
    if (f.final <= 0) return '<span data-state="next">Nothing to put on a payslip</span>';
    return t ? `<span data-state="next">Goes on the ${esc(payrollWords(t))} payslip</span>` : '<span data-state="next">Not sent yet</span>';
  }
  const noteHtml = (row, f) => (Number.isNaN(f.typed) ? 'Type an amount, like 18,200.00'
    : f.changed ? `<span class="tm-changed">Typed</span> Worked out ${esc(peso(f.worked / 100))} · <button type="button" class="tm-use" data-tm-use="${esc(row.employee_id)}">Use it</button>`
      : editing(row, f) ? 'Worked out · type another amount to change it'
        : `Worked out${row.updated_by_name && (row.before_pay !== null || row.amount !== null) && !unsaved(row) ? ' · saved by ' + esc(row.updated_by_name) : ''} · <button type="button" class="tm-use" data-tm-change="${esc(row.employee_id)}">Change</button>`);
  function draw(anim = false) {
    const list = field('list'), rows = state.data.rows;
    sendBar(); foot();
    const how = field('how-text'); if (how) how.innerHTML = howText();
    if (!rows.length) { list.innerHTML = `<div class="tm-state tm-empty${anim ? ' is-rising' : ''}"><span class="tm-empty-icon" aria-hidden="true">${ICONS.gift}</span><b>No one to list</b>No employee was hired by ${esc(state.data.year)}, and no one has a payslip in it.</div>`; return; }
    list.innerHTML = `<ul class="tm-items${anim ? ' is-rising' : ''}">${rows.map(itemHtml).join('')}</ul>`;
  }
  // one person again after a box changed: the line's amount and status; in the card the counted pay, the amount box when
  // it follows the worked-out amount, and the notes (the boxes being typed in are left as they are)
  function refresh(id, from) {
    const row = state.data.rows.find((r) => String(r.employee_id) === String(id)), li = body.querySelector(`[data-tm-row="${CSS.escape(String(id))}"]`);
    if (!row || !li) return;
    const d = draftOf(row), f = figures(row);
    li.querySelector('[data-tm-amt]').textContent = peso(f.final / 100);
    li.querySelector('[data-tm-status]').innerHTML = chip(statusOf(row, f));
    const card = li.querySelector('[data-tm-detail]');
    if (card && !card.hidden) {
      card.querySelector('[data-tm-counted]').textContent = peso(f.counted / 100);
      card.querySelector('[data-tm-counted-words]').textContent = `${peso(f.counted / 100)} basic pay ÷ 12`;
      const big = card.querySelector('[data-tm-final]'); if (big) big.textContent = peso(f.final / 100);
      const amount = card.querySelector('[data-tm-input="amount"]'), before = card.querySelector('[data-tm-input="before"]');
      // (the amount box follows the worked-out amount while nothing is typed over it: d.amount is then empty)
      if (amount) {
        if (from === 'before' && !d.amount) amount.value = typedText(f.worked);
        amount.closest('.tm-box').classList.toggle('is-changed', f.changed);
        amount.closest('.tm-box').classList.toggle('is-bad', Number.isNaN(f.typed));
      }
      card.querySelector('.tm-result').classList.toggle('is-typed', f.changed);
      if (before) { before.closest('.tm-box').classList.toggle('is-bad', Number.isNaN(f.before)); before.closest('.tm-box').classList.toggle('is-todo', f.before === null); before.closest('.tm-rc').classList.toggle('is-todo', f.before === null); }
      card.querySelector('[data-tm-note]').innerHTML = noteHtml(row, f);
      card.querySelector('[data-tm-pay]').innerHTML = payslipHtml(row, f);
      const fromInput = card.querySelector('[data-tm-input="from"]');
      fromInput.closest('.tm-from').classList.toggle('is-bad', f.badFrom); fromInput.closest('.tm-from').classList.toggle('is-set', !!d.from);
      card.querySelector('[data-tm-from-hint]').innerHTML = fromHint(row, f);
      const total = card.querySelector('.tm-rc.is-total');
      total.classList.toggle('is-stale', f.stale);
      card.querySelector('[data-tm-stale]').textContent = f.stale ? 'Save to work it out from the new date' : 'This ÷ 12 is the 13th month pay';
    }
    sendBar(); foot();
  }
  // open or close a person's card
  function toggle(id, open) {
    const li = body.querySelector(`[data-tm-row="${CSS.escape(String(id))}"]`), row = state.data.rows.find((r) => String(r.employee_id) === String(id));
    if (!li || !row) return;
    const card = li.querySelector('[data-tm-detail]'), willOpen = open === undefined ? card.hidden : open;
    if (willOpen) { state.open.add(String(id)); card.innerHTML = detailHtml(row); card.hidden = false; }
    else { state.open.delete(String(id)); state.editing.delete(String(id)); card.hidden = true; card.innerHTML = ''; }
    li.classList.toggle('is-open', willOpen); li.querySelector('[data-tm-toggle]').setAttribute('aria-expanded', String(willOpen));
  }
  // Save (with how many people changed) and Undo, and what the foot says
  function foot() {
    const save = field('save'), undo = field('undo'), count = field('count'), n = changedRows().length, bad = badRows().length, hide = masked();
    save.hidden = hide; undo.hidden = hide || (!n && !bad);
    save.disabled = state.saving || !n || !!bad;
    count.hidden = !n; count.textContent = String(n);
    if (hide) { say('A developer account can only view the 13th month pay.'); return; }
    if (state.saving) return;
    if (bad) say('Fix what is marked in red before saving.', 'error');
    else if (n) say(`Not saved yet: ${n} ${n === 1 ? 'person' : 'people'} changed.`, 'warn');
    else if (field('say').dataset.tone !== 'good') say('');
  }

  async function save() {
    const rows = changedRows(); if (!rows.length || state.saving) return;
    state.saving = true; foot(); say('Saving…');
    try {
      const response = await fetch('/api/payroll/thirteenth-month', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ year: state.data.year, rows: rows.map(sendOf) }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { state.saving = false; foot(); say(data.message || 'The changes could not be saved. Try again in a moment.', 'error'); return; }
      keep(data); state.drafts.clear(); state.editing.clear(); state.saving = false;
      draw(); say(`Saved: ${rows.length} ${rows.length === 1 ? 'person' : 'people'}.`, 'good');
    } catch { state.saving = false; foot(); say('The changes could not be saved. Check the connection and try again.', 'error'); }
  }

  // ---- sending (owner, 2026-12-02: "can you do like there's a option can be send the 13 month pay?"; chose "Send button
  // + on/off"): the switch saves at once; Send opens a small window - the payroll to send it on, everyone with a tick
  // (who gets how much, and whether it goes on now or when their payslip is made), the total - and sends.
  async function setAuto(on) {
    const sw = field('auto-switch'); sw.disabled = true;
    try {
      const response = await fetch('/api/payroll/thirteenth-month/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ year: state.data.year, auto: on }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { say(data.message || 'The switch could not be saved. Try again.', 'error'); sendBar(); return; }
      const drafts = state.drafts; keep(data); state.drafts = drafts; draw();
      say(on ? 'On: the December 15th payslips get the 13th month pay by themselves.' : 'Off: nothing is put on the payslips until you send it.', 'good');
    } catch { say('The switch could not be saved. Check the connection and try again.', 'error'); sendBar(); }
    finally { sw.disabled = false; }
  }
  const sheet = { payroll: '', skip: new Set() };
  const payrollKey = (p) => `${p.month}|${p.period}`;
  const paydayWords = (ymd) => new Date(ymd + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });
  // each person in the send window: what happens to them on the chosen payroll
  function sendState(row, p) {
    const f = figures(row);
    if (row.on_payslip && row.on_payslip.thirteenth_pay > 0) return { can: false, words: `Already on the ${payrollWords(row.on_payslip)} payslip` };
    if (f.final <= 0) return { can: false, words: hiredAfterYear(row) ? `Hired after ${state.data.year}: nothing to send` : 'Nothing to send (₱0.00)' };
    return { can: true, words: p && p.made.includes(Number(row.employee_id)) ? 'Goes on the payslip now' : 'Goes on it when the payslip is made' };
  }
  function openSend() {
    if (changedRows().length || badRows().length) { say('Save or undo the changes first, then send.', 'error'); return; }
    const list = state.data.sendPayrolls; if (!list.length) return;
    const t = state.data.target, wanted = t && list.find((p) => p.month === t.month && p.period === t.period);
    sheet.payroll = payrollKey(wanted || list[0]); sheet.skip = new Set(state.data.rows.filter((r) => r.left_out).map((r) => Number(r.employee_id)));
    clearTimeout(closing); field('sheet').classList.remove('is-closing');
    drawSheet(); field('sheet').hidden = false;
    const first = [...field('sheet-card').querySelectorAll('[data-tm-sheet-pick][aria-checked="true"], select')].find((el) => el.getClientRects().length); if (first) first.focus();
  }
  // closing (the ×, Cancel, Escape, a click beside it, or once sent) - smoothly (owner, 2026-12-04: "when clicking the x
  // button add a animation on it"; chose "Window closes smoothly"): it shrinks a little and fades out with the dim layer
  // (on phones it slides down - thirteenth-month.css .is-closing), and is emptied once that is over; with "reduce motion"
  // set on the computer it closes at once. Opened again meanwhile, it stays open.
  let closing = 0;
  function closeSend() {
    const wrap = field('sheet');
    if (wrap.hidden || wrap.classList.contains('is-closing')) return;
    const done = () => { wrap.classList.remove('is-closing'); wrap.hidden = true; field('sheet-card').innerHTML = ''; };
    field('send').focus();
    if (still()) { done(); return; }
    wrap.classList.add('is-closing');
    clearTimeout(closing); closing = setTimeout(done, 190);
  }
  // the payroll as cards on computers (owner, 2026-12-04, a picture of the open payroll list: "this one as well"; chose
  // "Payroll cards"): each payroll it can go on with its 15 / 30 tile, its payday and "Payslips made", the chosen one
  // solid teal; a click or the arrow keys choose. Phones keep the list (the <select>, which also holds the choice).
  const cards = (list, p) => `<div class="tm-sheet-picks" role="radiogroup" aria-labelledby="tmSheetPayrollWord">${list.map((x) => { const on = payrollKey(x) === payrollKey(p); return `<button type="button" class="tm-sheet-pick" role="radio" aria-checked="${on}" tabindex="${on ? 0 : -1}" data-tm-sheet-pick="${esc(payrollKey(x))}"><i aria-hidden="true">${Number(x.period) === 2 ? 30 : 15}</i><span><b>${esc(payrollWords(x))} payroll</b><small>Payday ${esc(paydayWords(x.payday))}</small>${x.made.length ? '<em>Payslips made</em>' : ''}</span></button>`; }).join('')}</div>`;
  function drawSheet() {
    const card = field('sheet-card'), list = state.data.sendPayrolls, p = list.find((x) => payrollKey(x) === sheet.payroll) || list[0];
    const rows = state.data.rows.map((row) => ({ row, st: sendState(row, p) }));
    card.innerHTML = `<div class="tm-sheet-head"><span class="tm-sheet-icon" aria-hidden="true">${ICONS.send}</span><div><h4 id="tmSheetTitle">Send 13th month pay</h4><p>${esc(state.data.year)} · each person gets it once</p></div>
        <button type="button" class="tm-sheet-x" data-tm-sheet-close aria-label="Close">×</button></div>
      <div class="tm-sheet-field"><span id="tmSheetPayrollWord">On which payroll?</span><select data-tm-sheet-payroll aria-labelledby="tmSheetPayrollWord">${list.map((x) => `<option value="${esc(payrollKey(x))}"${payrollKey(x) === payrollKey(p) ? ' selected' : ''}>${esc(payrollWords(x))} payroll · payday ${esc(paydayWords(x.payday))}${x.made.length ? ' · payslips made' : ''}</option>`).join('')}</select>${cards(list, p)}</div>
      <ul class="tm-sheet-list">${rows.map(({ row, st }) => { const on = st.can && !sheet.skip.has(Number(row.employee_id)); return `<li${st.can ? '' : ' class="is-off"'}><label><input type="checkbox" data-tm-sheet-person="${esc(row.employee_id)}"${on ? ' checked' : ''}${st.can ? '' : ' disabled'}>
          <span class="tm-sheet-who"><b>${esc(row.name)}</b><small>${esc(st.can && !on ? 'Left out' : st.words)}</small></span><span class="tm-sheet-amt">${esc(peso(figures(row).final / 100))}</span></label></li>`; }).join('')}</ul>
      <div class="tm-sheet-foot"><p data-tm-sheet-total></p><div><button type="button" class="tm-btn" data-tm-sheet-close>Cancel</button><button type="button" class="tm-btn is-primary" data-tm-sheet-send>${ICONS.send}<span>Send</span></button></div></div>`;
    sheetTotal();
  }
  function sheetTotal() {
    const ticked = state.data.rows.filter((row) => sendState(row, null).can && !sheet.skip.has(Number(row.employee_id)));
    const sum = ticked.reduce((t, row) => t + figures(row).final, 0);
    field('sheet-total').innerHTML = `<b>${ticked.length} ${ticked.length === 1 ? 'person' : 'people'}</b> · ${esc(peso(sum / 100))}`;
    field('sheet-send').disabled = !ticked.length;
  }
  async function sendNow() {
    const btn = field('sheet-send'), [month, period] = sheet.payroll.split('|');
    btn.disabled = true; btn.querySelector('span').textContent = 'Sending…';
    try {
      const response = await fetch('/api/payroll/thirteenth-month/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ year: state.data.year, month, period: Number(period), skip: [...sheet.skip] }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { btn.disabled = false; btn.querySelector('span').textContent = 'Send'; field('sheet-total').innerHTML = `<span class="tm-sheet-error">${esc(data.message || 'It could not be sent. Try again in a moment.')}</span>`; return; }
      keep(data); state.drafts.clear(); state.editing.clear(); closeSend(); draw();
      const s = data.sent || {}, n = (k) => (Array.isArray(s[k]) ? s[k].length : 0);
      say([n('now') ? `${n('now')} on their payslip now` : '', n('later') ? `${n('later')} when their payslip is made` : '', n('already') ? `${n('already')} had it already` : '', n('skipped') ? `${n('skipped')} left out` : ''].filter(Boolean).join(' · ').replace(/^/, `Sent on the ${payrollWords({ month, period: Number(period) })} payroll: `) || 'Sent.', 'good');
    } catch { btn.disabled = false; btn.querySelector('span').textContent = 'Send'; field('sheet-total').innerHTML = '<span class="tm-sheet-error">It could not be sent. Check the connection and try again.</span>'; }
  }
  body.addEventListener('change', (e) => {
    if (e.target.matches('[data-tm-auto-switch]')) { setAuto(e.target.checked); return; }
    if (e.target.matches('[data-tm-sheet-payroll]')) { sheet.payroll = e.target.value; drawSheet(); return; }
    const person = e.target.closest('[data-tm-sheet-person]');
    if (person) { const id = Number(person.dataset.tmSheetPerson); if (person.checked) sheet.skip.delete(id); else sheet.skip.add(id); const small = person.closest('label').querySelector('small'); const row = state.data.rows.find((r) => Number(r.employee_id) === id); const p = state.data.sendPayrolls.find((x) => payrollKey(x) === sheet.payroll); if (small && row) small.textContent = person.checked ? sendState(row, p).words : 'Left out'; sheetTotal(); }
  });
  // (the payroll cards: the arrow keys move to the next or the one before, and choose it)
  body.addEventListener('keydown', (e) => {
    const pick = e.target.closest('[data-tm-sheet-pick]'); if (!pick || !/^Arrow(Left|Right|Up|Down)$/.test(e.key)) return;
    e.preventDefault();
    const all = [...field('sheet-card').querySelectorAll('[data-tm-sheet-pick]')], next = all[(all.indexOf(pick) + (/Right|Down/.test(e.key) ? 1 : all.length - 1)) % all.length];
    if (next) next.click();
  });
  body.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !field('sheet').hidden) { e.preventDefault(); e.stopPropagation(); closeSend(); } }, true);

  function step(by) {
    if (changedRows().length || badRows().length) { say('Save or undo the changes first, then change the year.', 'error'); return; }
    const next = state.year + by; if (next < 2000 || next > thisYear() + 1) return;
    state.year = next; state.open.clear(); state.anim = true; load();
  }

  body.addEventListener('input', (e) => {
    const input = e.target.closest('[data-tm-input]'); if (!input || !state.data) return;
    const row = state.data.rows.find((r) => String(r.employee_id) === input.dataset.tmId); if (!row) return;
    // (the date box set back to the date hired is not typed: it keeps following the date hired)
    if (input.dataset.tmInput === 'amount') state.editing.add(String(row.employee_id));
    draftOf(row)[input.dataset.tmInput] = input.dataset.tmInput === 'from' && input.value === hiredIn(row) ? '' : input.value;
    if (field('say').dataset.tone === 'good') say('');
    refresh(row.employee_id, input.dataset.tmInput);
  });
  // a box left: its amount written neatly (25000 → 25,000.00); an emptied 13th month box goes back to the worked-out one
  body.addEventListener('focusout', (e) => {
    const input = e.target.closest('[data-tm-input]'); if (!input || !state.data) return;
    const row = state.data.rows.find((r) => String(r.employee_id) === input.dataset.tmId); if (!row) return;
    const d = draftOf(row), kind = input.dataset.tmInput, c = readCents(input.value);
    // (an amount box emptied, or left with the worked-out amount in it, is not typed over: it keeps following)
    if (kind === 'amount' && (c === null || c === figures(row).worked)) { d.amount = ''; input.value = typedText(figures(row).worked); refresh(row.employee_id, kind); return; }
    if (c !== null && !Number.isNaN(c)) { d[kind] = typedText(c); input.value = d[kind]; }
  });
  // Enter in the pay-before box: the next person who still needs it opens, with their box ready, and this card closes (so
  // a list of amounts from the old payroll can be typed one after another); in the other boxes: the box is left
  body.addEventListener('keydown', (e) => {
    const input = e.target.closest('[data-tm-input]'); if (!input || e.key !== 'Enter') return;
    e.preventDefault();
    if (input.dataset.tmInput !== 'before') { input.blur(); return; }
    const rows = state.data.rows, at = rows.findIndex((r) => String(r.employee_id) === input.dataset.tmId), here = input.dataset.tmId;
    const next = rows.slice(at + 1).find((r) => needsBefore(r));
    if (!next) { input.blur(); return; }
    toggle(next.employee_id, true);
    const box = body.querySelector(`[data-tm-input="before"][data-tm-id="${CSS.escape(String(next.employee_id))}"]`);
    // (the focus moves first - the box just left is written neatly - then its card closes)
    if (box) { box.focus(); box.select(); toggle(here, false); box.closest('.tm-item').scrollIntoView({ block: 'nearest', behavior: still() ? 'auto' : 'smooth' }); }
  });
  body.addEventListener('click', (e) => {
    const how = e.target.closest('[data-tm-how]');
    if (how) { const list = field('how-text'), open = list.hidden; list.innerHTML = howText(); list.hidden = !open; how.setAttribute('aria-expanded', String(open)); return; }
    const head = e.target.closest('[data-tm-toggle]'); if (head) { toggle(head.dataset.tmToggle); return; }
    const use = e.target.closest('[data-tm-use]');
    if (use) { const row = state.data.rows.find((r) => String(r.employee_id) === use.dataset.tmUse); if (row) { const d = draftOf(row); d.amount = ''; const input = body.querySelector(`[data-tm-input="amount"][data-tm-id="${CSS.escape(use.dataset.tmUse)}"]`); if (input) input.value = typedText(figures(row).worked); refresh(row.employee_id, 'amount'); } return; }
    // "Change": the big amount becomes a box to type another amount in, ready to type
    const change = e.target.closest('[data-tm-change]');
    if (change) {
      const id = change.dataset.tmChange, row = state.data.rows.find((r) => String(r.employee_id) === id), card = row && body.querySelector(`[data-tm-row="${CSS.escape(id)}"] [data-tm-detail]`);
      if (card) { state.editing.add(id); card.innerHTML = detailHtml(row); const input = card.querySelector('[data-tm-input="amount"]'); if (input) { input.focus(); input.select(); } }
      return;
    }
    // "Use the date hired" (or "Count the whole year"): the typed date cleared, the box back on the date hired
    const auto = e.target.closest('[data-tm-auto]');
    if (auto) { const row = state.data.rows.find((r) => String(r.employee_id) === auto.dataset.tmAuto); if (row) { draftOf(row).from = ''; const input = body.querySelector(`[data-tm-input="from"][data-tm-id="${CSS.escape(auto.dataset.tmAuto)}"]`); if (input) input.value = hiredIn(row); refresh(row.employee_id, 'from'); } return; }
    const s = e.target.closest('[data-tm-step]'); if (s) { step(Number(s.dataset.tmStep)); return; }
    if (e.target.closest('[data-tm-send]')) { openSend(); return; }
    const pick = e.target.closest('[data-tm-sheet-pick]');
    if (pick) { if (pick.dataset.tmSheetPick !== sheet.payroll) { sheet.payroll = pick.dataset.tmSheetPick; drawSheet(); } const now = field('sheet-card').querySelector(`[data-tm-sheet-pick="${CSS.escape(sheet.payroll)}"]`); if (now) now.focus(); return; }
    if (e.target.closest('[data-tm-sheet-close]') || e.target.matches('[data-tm-sheet]')) { closeSend(); return; }
    if (e.target.closest('[data-tm-sheet-send]')) { sendNow(); return; }
    if (e.target.closest('[data-tm-save]')) { save(); return; }
    if (e.target.closest('[data-tm-undo]')) { state.drafts.clear(); state.editing.clear(); say(''); draw(); }
  });
  // each opening asks for the year again (payslips may have been made since), unless changes are still unsaved
  opener.addEventListener('click', () => {
    if (!state.ready) { state.ready = true; shell(); }
    if (state.data && (changedRows().length || badRows().length)) { draw(); return; }
    state.anim = true; load();
  });
})();
