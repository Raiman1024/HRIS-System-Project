// Pay setup (admin Payroll page; owner's request, 2026-10-08). HR types each employee's pay items once — the daily
// rate, the allowances, SSS / PhilHealth / Pag-IBIG and the loans, each with an amount for the 15th payroll and one for
// the 30th — and every payroll after that fills itself from it (payslips.js reads the same setup). Late and absences
// are never typed: they come from attendance. The window lists everyone with whether they are set up; a row opens
// that employee's form. Saved by pay-setup.js on the server.
(() => {
  const button = document.querySelector('[data-pay-setup]');
  if (!button) return;

  // SSS, PhilHealth and Pag-IBIG each have two amounts of their own on each payroll: the employee's share (deducted)
  // and the company's share (item key + '_er': paid by the company, shown on the payslip, never deducted)
  const SHARES = [['sss', 'SSS'], ['philhealth', 'PhilHealth'], ['pagibig', 'Pag-IBIG']];
  const GROUPS = [
    ['Allowances', 'Added on top of basic pay. Leave a box empty when there is none.', [['transport_allowance', 'Transportation'], ['medical_allowance', 'Medical']]],
    ['Government contributions', 'SSS, PhilHealth and Pag-IBIG. The employee’s share is deducted from the pay. The company’s share is paid by the company and only shown on the payslip.', SHARES],
    ['Loans & advances', 'Deducted from the pay each payroll. Set one back to 0 when it is fully paid.', [['salary_loan', 'SSS salary loan'], ['pagibig_salary_loan', 'Pag-IBIG salary loan'], ['calamity_loan', 'SSS calamity loan'], ['pagibig_calamity_loan', 'Pag-IBIG calamity loan'], ['company_loan', 'Company loan'], ['cash_advance', 'Cash advance']]]
  ];
  const SHARED = new Set(SHARES.map(([key]) => key));
  const ITEMS = GROUPS.flatMap((group) => group[2].flatMap(([key]) => (SHARED.has(key) ? [key, key + '_er'] : [key])));
  const PAYROLLS = ['15th', '30th'];
  // Custom items (owner's request, 2026-10-08): besides the fixed items, HR can add items of this employee's own — a
  // name, whether it is added to the pay or deducted, and an amount for each payroll
  const CUSTOM_MAX = 10, NAME_MAX = 40;

  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const money = (value) => new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(value);
  const num = (value) => { const n = Number(value); return Number.isFinite(n) ? n : 0; };
  const nameOf = (emp) => emp.full_name || emp.username || 'Employee';
  const initials = (text) => String(text || '').split(/\s+/).filter(Boolean).map((word) => word[0]).slice(0, 2).join('').toUpperCase();
  // who a row is about: their profile picture when they have one (owner asked 2026-10-12), else their initials. A picture
  // that cannot load turns back into the initials by itself (app.js, any <img data-initials>).
  const avatarOf = (emp) => {
    const photo = typeof emp.profile_image === 'string' ? emp.profile_image.trim() : '', letters = esc(initials(nameOf(emp)));
    return `<span class="pst-avatar${photo ? ' has-photo' : ''}" aria-hidden="true">${photo ? `<img src="${esc(photo)}" alt="" data-initials="${letters}">` : letters}</span>`;
  };
  const amountOf = (setup, key, i) => num(((setup && setup.items && setup.items[key]) || [])[i]);
  // the contributions with an employee's share on a payroll but no company's share on it: [[key, label, payroll index]]
  const missingIn = (amountAt) => SHARES.flatMap(([key, label]) => [0, 1].filter((i) => amountAt(key, i) > 0 && !(amountAt(key + '_er', i) > 0)).map((i) => [key, label, i]));
  const missingCompany = (setup) => missingIn((key, i) => amountOf(setup, key, i));
  const customOf = (setup) => (setup && Array.isArray(setup.custom) ? setup.custom : []);
  // a custom item named Meal is an amount a day, times the days worked (owner, 2026-11-09 - payslips.js isMeal)
  const isMeal = (name) => /^meals?\b/i.test(String(name || '').trim());
  // a custom item's row: a button to take it out, its name, added or deducted, and an amount for each payroll
  let customSeq = 0;
  const customRow = (item) => {
    const n = ++customSeq, kind = item && item.kind === 'deduct' ? 'deduct' : 'add', value = (i) => (item && num((item.amounts || [])[i]) > 0 ? num(item.amounts[i]).toFixed(2) : '');
    const amount = (i) => `<label class="pst-amount"><span class="pst-amount-label">${PAYROLLS[i]}</span><span class="pst-money"><span aria-hidden="true">₱</span><input type="number" min="0" max="99999999" step="0.01" inputmode="decimal" placeholder="0.00" name="custom_${n}_${i + 1}" value="${value(i)}" aria-label="Custom item, ${PAYROLLS[i]} payroll"><span class="pst-custom-perday" data-perday title="A Meal is paid for each day worked in the payroll"${item && isMeal(item.name) ? '' : ' hidden'}>/day</span></span></label>`;
    return `<div class="pst-item pst-custom" data-custom="${n}" data-kind="${kind}"><div class="pst-custom-what">`
      + '<button type="button" class="pst-custom-x" data-pst-remove-custom aria-label="Remove this custom item" title="Remove">×</button>'
      + `<label class="pst-text"><span class="visually-hidden">Name of the custom item</span><input type="text" name="custom_name_${n}" maxlength="${NAME_MAX}" placeholder="Name, e.g. Rice allowance" value="${esc(item ? item.name : '')}" autocomplete="off"></label>`
      + `<span class="pst-kind" role="radiogroup" aria-label="Added to the pay or deducted">${[['add', 'Added'], ['deduct', 'Deducted']].map(([value, label]) => `<label><input type="radio" name="custom_kind_${n}" value="${value}"${value === kind ? ' checked' : ''}><span>${label}</span></label>`).join('')}</span>`
      + `</div>${amount(0)}${amount(1)}</div>`;
  };
  // what a setup holds, in a few words ("SSS · PhilHealth · 1 loan")
  const summaryOf = (setup) => {
    const has = (key) => amountOf(setup, key, 0) > 0 || amountOf(setup, key, 1) > 0;
    const loans = GROUPS[2][2].filter(([key]) => has(key)).length, allowances = GROUPS[0][2].filter(([key]) => has(key)).length;
    const parts = [...SHARES.filter(([key]) => has(key) || has(key + '_er')).map(([, label]) => label), allowances ? `${allowances} ${allowances === 1 ? 'allowance' : 'allowances'}` : '', loans ? `${loans} ${loans === 1 ? 'loan' : 'loans'}` : '', customOf(setup).length ? `${customOf(setup).length} custom ${customOf(setup).length === 1 ? 'item' : 'items'}` : ''].filter(Boolean);
    if (missingCompany(setup).length) parts.push('company share not typed');
    return parts.join(' · ') || 'Daily rate only';
  };

  // the custom items behind a row's "2 custom items", spelled out as a tip on that line (an attribute, or nothing)
  const customTip = (setup) => (customOf(setup).length ? ` title="${esc('Custom items:\n' + customOf(setup).map((item) => `${item.name}: ${item.kind === 'deduct' ? 'deducted' : 'added'}, ${money(num((item.amounts || [])[0]))}${isMeal(item.name) ? ' a day' : ''} on the 15th and ${money(num((item.amounts || [])[1]))}${isMeal(item.name) ? ' a day' : ''} on the 30th`).join('\n'))}"` : '');

  // tab: which way of creating payslips is shown ('auto' | 'manual'); manual: the payroll chosen there and everyone's
  // payslips (employee id -> their payslips, null while loading). Both are kept while the page stays open.
  const state = { employees: [], setups: new Map(), query: '', savedId: null, auto: null, autoError: '', dates: [], tab: 'auto', manual: { month: '', period: 0, slips: null, turn: 0,
      // figs: for the payroll chosen there, what the payslip of each employee who has none yet would hold now (as on Automatic)
      figs: new Map(), figKey: '', figTurn: 0 },
    // live: on the Automatic tab, what each employee's payslip of the payroll being worked on now would hold this minute
    live: { month: '', period: 0, rows: new Map(), at: 0, turn: 0 },
    // holidays: every non-working holiday the system knows (null when they could not be read), and the card's own state:
    // the add form open or not, what is typed in it, the day about to be taken back, the last message
    holidays: { list: null, open: false, draft: null, armed: '', moving: false, move: null, undo: '', message: '', tone: '' },
    // late: the late deduction rule for everyone (late-rule.js; null when it could not be read) and its card: the form
    // open or not, what is chosen and typed in it, the last message
    late: { rule: null, open: false, draft: null, message: '', tone: '' },
    // ws: the admin's work schedule changes (work-schedule-admin.js; null when they could not be read), the last day a change
    // can start, and its card: the form open or not, what is in it, the change about to be taken back, the last message
    ws: { list: null, latest: '', open: false, draft: null, armed: '', message: '', tone: '' } };
  let dialog = null;
  // the form has something typed that is not saved yet; leaving was asked once already (the next press leaves)
  let dirty = false, leaveAsked = false;
  // which tab the open form was reached from: from Automatic it only shows the payslip, from Manual it can make it too
  let formFrom = 'auto', liveTimer = 0;
  // Motion (owner asked 2026-10-12: "add a animation on it when clicking the row and the tab"): quick and quiet - the
  // highlight slides between the tabs and the tab's content comes in from its side with its rows one after another; a
  // pressed row gives way to its form, which slides in. None of it runs when the device asks for less motion.
  const calm = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
  const EASE = 'cubic-bezier(.2, .8, .2, 1)', PRESS = 130; // PRESS: how long a pressed row shows before it gives way
  const enter = (el, from, ms = 300, delay = 0) => { if (el && el.animate && !calm()) el.animate([{ opacity: 0, transform: from }, { opacity: 1, transform: 'none' }], { duration: ms, delay, easing: EASE, fill: 'backwards' }); };
  const cascade = () => { if (!dialog || calm()) return; [...dialog.querySelectorAll('.pst-list > li, .pst-man-list > li')].slice(0, 16).forEach((item, i) => enter(item, 'translateY(8px)', 260, 30 + i * 20)); };
  // Manual's payroll changed (owner asked 2026-10-20: "add a animation when changing the payroll"): the drop-down presses
  // in and glows once (pay-setup-list.css), the list comes in from the side of the payroll chosen - a later one from the
  // right, an earlier one from the left - with its rows one after another, the count pops in, and for a few seconds the
  // pay figures that arrive for it fade in (fillManual)
  const payrollMotion = (later) => {
    if (!dialog || calm()) return;
    const pick = dialog.querySelector('.pst-man-pick');
    if (pick) { pick.classList.add('is-changed'); pick.addEventListener('animationend', () => pick.classList.remove('is-changed'), { once: true }); }
    enter(dialog.querySelector('.pst-manual .pst-man-list, .pst-manual .pst-empty'), later ? 'translateX(24px)' : 'translateX(-24px)', 320);
    cascade();
    enter(dialog.querySelector('.pst-manual .pst-count'), 'scale(.85)', 260, 140);
    state.manual.fadeUntil = Date.now() + 4000;
  };
  let pressing = false;
  const firstName = (emp) => { const name = nameOf(emp); return name.length > 22 ? name.split(/\s+/)[0] : name; };
  // The payslip preview beside the form (owner asked 2026-10-09: "add in the pay setup the preview of the payslips"). It is
  // the employee's real payslip for one payroll, made from the amounts in the form as they are typed (saved or not) and
  // that cutoff's attendance - drawn by payslips.js exactly as the employee will see it. "15th / 30th" switches the
  // payroll; it opens on the one being worked on now (the next payday). pv: { emp, month, period, checks: { 1, 2 }, slips, dates }
  let pv = null, pvFull = null, pvFrame = 0;
  const todayYmd = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const isoOf = (date) => (date instanceof Date && !isNaN(date) ? date.toISOString().slice(0, 10) : '');
  const scheduleOf = (month) => { try { const [year, m] = month.split('-').map(Number); return window.PayrollCalendar.schedule(year, m, state.dates); } catch { return null; } };
  // the payroll being worked on now: the next payday - this month's 15th or 30th, else next month's 15th
  const currentPayroll = () => {
    const today = todayYmd(), [year, month] = today.split('-').map(Number), name = (y, m) => `${y}-${String(m).padStart(2, '0')}`;
    const pick = (y, m) => { const parts = scheduleOf(name(y, m)), i = parts ? parts.findIndex((part) => isoOf(part.release) >= today) : -1; return i < 0 ? null : { month: name(y, m), period: i + 1 }; };
    return pick(year, month) || pick(month === 12 ? year + 1 : year, month === 12 ? 1 : month + 1) || { month: name(year, month), period: 1 };
  };

  async function load() {
    // (?view=payslip: the list with the government numbers, which the payslip preview shows - the plain list leaves them
    // out, so the preview said "Not on file" for numbers typed in on the Employees page; owner, 2026-11-12)
    const [employees, setups, auto, dates, holidays, lateRule, workSchedule] = await Promise.all([
      fetch('/api/employees?view=payslip', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : Promise.reject(new Error('The employees could not be loaded.')))),
      fetch('/api/pay-setup', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : Promise.reject(new Error('The pay setup could not be loaded. Sign in again and try again.')))),
      fetch('/api/auto-payroll', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch('/api/payroll-dates', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : [])).catch(() => []),
      fetch('/api/holidays', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch('/api/late-rule', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch('/api/work-schedule', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null)
    ]);
    Object.assign(state.late, { rule: lateRule && typeof lateRule.mode === 'string' ? lateRule : null, open: false, draft: null, message: '', tone: '' });
    Object.assign(state.ws, { list: null, latest: '', open: false, draft: null, armed: '', message: '', tone: '' });
    if (workSchedule && Array.isArray(workSchedule.changes)) { wsUse(workSchedule); state.ws.latest = workSchedule.latest_day || ''; }
    Object.assign(state.holidays,{ list: holidays && Array.isArray(holidays.holidays) ? holidays.holidays : null, open: false, draft: null, armed: '', moving: false, move: null, undo: '', message: '', tone: '' });
    state.auto = auto; state.autoError = '';
    state.dates = (Array.isArray(dates) ? dates : []).filter((row) => Number(row.employee_id) === 0);
    state.employees = (Array.isArray(employees) ? employees : []).filter((emp) => emp.role !== 'admin').sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
    state.setups = new Map((Array.isArray(setups) ? setups : []).map((setup) => [String(setup.employee_id), setup]));
    state.manual.slips = null; // (read again each time the window opens)
  }

  // Automatic payroll (owner's choice, 2026-10-08): on each payday from 12 noon (since 2026-11-10; the day after the cutoff
  // before) the server creates - and sends - the payslips of the
  // employees who are set up and have nothing unsettled; the rest wait for HR. This card shows it and switches it.
  const BOLT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2 4.5 13.5H11L10 22l8.5-11.5H12z"/></svg>';
  const dayOf = (ymd) => { const d = new Date(String(ymd) + 'T00:00:00Z'); return isNaN(d) ? '' : d.toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' }); };
  const shortOf = (ymd) => { const d = new Date(String(ymd) + 'T00:00:00Z'); return isNaN(d) ? '' : d.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }); };
  const dateTile = (ymd, cls) => { const d = new Date(String(ymd) + 'T00:00:00Z'); if (isNaN(d)) return ''; const part = (o) => d.toLocaleDateString('en-US', { timeZone: 'UTC', ...o });
    return `<span class="${cls}" aria-hidden="true"><small>${part({ month: 'short' })}</small><b>${d.getUTCDate()}</b><small>${part({ weekday: 'short' })}</small></span>`; };
  function autoHtml() {
    const auto = state.auto;
    if (!auto) return '';
    const on = !!auto.enabled, next = auto.next;
    // (no "Waiting for an admin" box - phones' "Needs you" - and no "N of N employees are not set up yet" note: owner
    // 2026-11-13, a picture of both: "removed this same on the mobile as well"; chose "Both". The automatic payroll still
    // waits for anyone not set up or with something unsettled; payslips are made by hand in the Manual tab.)
    // (no list of the payslips it made: computers lost their "N payslips created automatically" lines and phones their
    // "Done" list - owner 2026-11-10, pictures of each: "removed this" / "removed this on the mobile version of it")
    // one row: what it is and what happens next, "Check now", the switch; under it only what needs HR (who is waiting,
    // what was just created, who is not set up)
    // (the hour they are made from on that day - 12 noon since owner 2026-11-10: "can you do make the payslip send to the employees every 12pm not am")
    const startHour = Number.isInteger(Number(auto.start_hour)) ? Number(auto.start_hour) : 12, at = (startHour % 12 || 12) + (startHour < 12 ? ' AM' : ' PM');
    const line = !on ? 'Off — payslips are made by hand, in the <b>Manual</b> tab.'
      : next ? `Next: <b>${next.period === 2 ? '30th' : '15th'} payroll</b> · payslips sent <b>${esc(dayOf(next.creates_on))} · ${at}</b>`
        : `Payslips are sent by themselves on each payday, at ${at}.`;
    return `<section class="pst-auto" data-state="${on ? 'on' : 'off'}" aria-label="Automatic payroll">`
      + `<div class="pst-auto-head"><span class="pst-auto-ico" aria-hidden="true">${BOLT}</span><div class="pst-auto-what"><b>Automatic payroll<em>${on ? 'On' : 'Off'}</em></b><small>${line}</small></div>`
      // (computers: the next payroll as a small panel, Check now beside it - pay-setup-list.css, owner asked 2026-10-16)
      + (on && next ? `<div class="pst-auto-hero" data-phone>${dateTile(next.creates_on, 'pst-auto-tile')}<span class="pst-auto-hero-text"><small>Next run</small><b>${next.period === 2 ? '30th' : '15th'} payroll</b><span>Payslips sent <b>${esc(dayOf(next.creates_on))} · ${at}</b></span></span></div>` : '')
      + (on && next ? `<div class="pst-auto-next" data-web><span>Next payroll</span><b>${next.period === 2 ? '30th' : '15th'} payroll</b><small>Payslips sent <b>${esc(dayOf(next.creates_on))} · ${at}</b></small></div>` : '')
      + (on ? '<button type="button" class="pst-auto-run" data-pst-auto-run><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 5v6h-6"/></svg><span>Check now</span></button>' : '')
      + `<label class="pst-switch"><input type="checkbox" data-pst-auto${on ? ' checked' : ''} aria-label="Automatic payroll"><span aria-hidden="true"></span></label></div>`
      + (state.autoError ? `<p class="pst-auto-error" role="alert">${esc(state.autoError)}</p>` : '')
      + '</section>';
  }
  // switch it (PUT) or check now (POST); the answer is the card's new state
  async function setAuto(method, url, body) {
    if (!dialog || dialog.dataset.busy) return;
    dialog.dataset.busy = '1';
    const card = dialog.querySelector('.pst-auto');
    if (card) card.classList.add('is-busy');
    let created = 0;
    try {
      const response = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'The automatic payroll could not be changed.');
      state.auto = data; state.autoError = '';
      created = (data.ran && data.ran.created) || 0;
    } catch (error) { state.autoError = (error.message || 'The automatic payroll could not be changed.').replace(/\.?$/, '.') + ' Nothing was changed.'; }
    if (!dialog) return;
    delete dialog.dataset.busy;
    if (dialog.dataset.view === 'list') show('list');
    if (created) document.dispatchEvent(new Event('payslip-saved')); // the Payroll page counts the new payslips
  }

  // ---- Late deduction (owner, 2026-11-13: "add a option that admin can adjust the late fee"; chose "Admin picks the rule",
  // for everyone, and this card between Automatic payroll and Holidays). By pay = the daily rate ÷ the day's paid minutes for
  // each minute late, as it always was; or a fixed amount a minute; or a fixed amount for each late day; or Custom (same day:
  // "can you add a custom on the late deduction"; chose "Brackets by minutes"): an amount for each late day by how late,
  // in brackets the admin makes - 1-15 min ₱20, 16-30 min ₱50, 31 min or more ₱100. Saved by late-rule.js: the payslips
  // worked out from attendance follow it (automatic, made by hand, open ones as their days pass); a final payslip and an
  // amount typed by hand never change. When a day is late (8:10 on time) stays as it is. The card is on the Manual tab too
  // (owner asked how Manual gets it; chose "Yes, on both tabs").
  const CLOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="13.5" r="7.5"/><path d="M12 10v3.6l2.4 1.6"/><path d="M9.5 2.5h5"/><path d="m18.6 5.4 1.4 1.4"/></svg>';
  const LATE_MODES = [
    ['pay', 'By pay', () => `Daily rate ÷ ${paidMinutes()}, each minute`, ''],
    ['per_minute', 'Per minute', () => 'A fixed amount each minute', 'a minute'],
    ['per_late', 'Per late', () => 'A fixed amount each late day', 'a day'],
    ['brackets', 'Custom', () => 'By how late, each late day', '']
  ];
  const LATE_MAX = 100000, BRACKETS_MAX = 10;
  let latePointer = false; // the last choice was tapped or clicked (not made with the keys)
  const paidMinutes = () => { try { return Number(window.WorkSchedule.rulesFor(todayYmd()).paidMinutes) || 540; } catch { return 540; } };
  // where each bracket starts: 1, then one minute after the one before ends ('' once a minute above is not typed yet)
  const bracketStarts = (rows) => { let from = 1; return rows.map((row, i) => { const at = from; const end = /^\d+$/.test(String(row.up_to ?? '').trim()) ? Number(row.up_to) : NaN; from = i < rows.length - 1 && from !== '' && end >= from ? end + 1 : ''; return at; }); };
  // the saved brackets as small labels ("1–15 min ₱20.00")
  const bracketPills = (rule) => { const starts = bracketStarts(rule.brackets); return `<ul class="pst-late-pills" aria-label="Late brackets">${rule.brackets.map((row, i) => `<li><span>${row.up_to == null ? `${starts[i]} min or more` : `${starts[i]}–${row.up_to} min`}</span><b>${money(row.amount)}</b></li>`).join('')}</ul>`; };
  // the rule in a few words ("₱2.00 a minute late")
  const lateWords = (rule) => (rule.mode === 'per_minute' ? `<b>${money(rule.amount)}</b> a minute late`
    : rule.mode === 'per_late' ? `<b>${money(rule.amount)}</b> a late day`
      : rule.mode === 'brackets' ? '<b>Custom</b> · by how late, each late day' : `<b>By pay</b> · daily rate ÷ ${paidMinutes()} a minute`);
  // what the form holds now: the rule saved, else what was chosen and typed since it opened (new brackets start as
  // 1-15, 16-30, 31 or more, with the amounts to type)
  const lateDraft = () => {
    const late = state.late, rule = late.rule || { mode: 'pay', amount: 0 };
    if (!late.draft) late.draft = { mode: rule.mode, amounts: { per_minute: rule.mode === 'per_minute' ? num(rule.amount).toFixed(2) : '', per_late: rule.mode === 'per_late' ? num(rule.amount).toFixed(2) : '' },
      brackets: rule.mode === 'brackets' && Array.isArray(rule.brackets) ? rule.brackets.map((row) => ({ up_to: row.up_to == null ? '' : String(row.up_to), amount: num(row.amount).toFixed(2) }))
        : [{ up_to: '15', amount: '' }, { up_to: '30', amount: '' }, { up_to: '', amount: '' }] };
    return late.draft;
  };
  // how late minutes count, in one line, from today's work rule ("Minutes count from 8:10, so a Time In at 8:12 is 2 min
  // late." - from the end of the grace period since Nov 12, 2026: work-schedule.js lateMinutes)
  const lateNote = () => {
    try {
      const W = window.WorkSchedule, day = todayYmd(), rule = W.rulesFor(day), [h, m] = rule.shiftStart.split(':').map(Number), at = h * 60 + m + rule.graceMinutes + 2;
      const text = (hhmm) => hhmm.replace(/^0/, ''), clock = String(Math.floor(at / 60)).padStart(2, '0') + ':' + String(at % 60).padStart(2, '0');
      return `Minutes count from ${text(W.lateCountsFrom(day))}, so a Time In at ${text(clock)} is ${W.lateMinutes(day, Math.floor(at / 60), at % 60)} min late.`;
    } catch { return 'Minutes count from the end of the grace period.'; }
  };
  // Custom: one row a bracket - where it starts, the minute it ends (the last: "or more"), its amount, × to take it out
  function bracketsHtml(draft) {
    const rows = draft.brackets, starts = bracketStarts(rows), many = rows.length > 1;
    const row = (b, i) => {
      const last = i === rows.length - 1;
      return `<li class="pst-late-br-row" data-br="${i}">`
        + `<span class="pst-late-br-range"><b data-br-from>${starts[i] === '' ? '…' : starts[i]}</b>`
        + (last ? '<span class="pst-late-br-more">min or more</span>'
          : `<span class="pst-late-br-dash" aria-hidden="true">–</span><label class="pst-late-br-min"><input type="number" min="1" max="1439" step="1" inputmode="numeric" placeholder="15" autocomplete="off" value="${esc(b.up_to)}" data-pst-br-to aria-label="Bracket ${i + 1}: the minute it ends"><em>min</em></label>`)
        + '</span>'
        + `<label class="pst-late-money pst-late-br-amount"><span aria-hidden="true">₱</span><input type="number" min="0" max="${LATE_MAX}" step="0.01" inputmode="decimal" placeholder="0.00" autocomplete="off" value="${esc(b.amount)}" data-pst-br-amount aria-label="Bracket ${i + 1}: the amount in pesos, a late day"><em>a day</em></label>`
        + (many ? `<button type="button" class="pst-late-br-x" data-pst-br-x aria-label="Remove bracket ${i + 1}" title="Remove">×</button>` : '<span class="pst-late-br-x-gap" aria-hidden="true"></span>')
        + '</li>';
    };
    return `<div class="pst-late-br"${draft.mode === 'brackets' ? '' : ' hidden'}>`
      + '<div class="pst-late-br-head" aria-hidden="true"><span>Late by</span><span>Deduct</span><span></span></div>'
      + `<ol class="pst-late-br-list">${rows.map(row).join('')}</ol>`
      + (rows.length < BRACKETS_MAX ? '<button type="button" class="pst-late-br-add" data-pst-br-add><span aria-hidden="true">+</span>Add a bracket</button>' : '')
      + `<p class="pst-late-br-note">${esc(lateNote())}</p>`
      + '</div>';
  }
  function lateHtml() {
    const late = state.late, rule = late.rule;
    if (!rule) return '';
    const draft = late.open ? lateDraft() : null;
    const option = ([mode, title, hint, unit]) => `<div class="pst-late-opt" data-opt="${mode}"${draft.mode === mode ? ' data-on' : ''}>`
      + `<label class="pst-late-pick"><input type="radio" name="pst_late_mode" value="${mode}"${draft.mode === mode ? ' checked' : ''}><span class="pst-late-dot" aria-hidden="true"></span><span class="pst-late-txt"><b>${title}</b><small>${esc(hint())}</small></span></label>`
      + (unit ? `<label class="pst-late-money"><span aria-hidden="true">₱</span><input type="number" min="0.01" max="${LATE_MAX}" step="0.01" inputmode="decimal" placeholder="0.00" autocomplete="off" value="${esc(draft.amounts[mode] || '')}" data-pst-late-amount="${mode}" aria-label="${title}: the amount in pesos, ${unit}"><em>${unit}</em></label>` : '')
      + '</div>';
    return `<section class="pst-late" data-mode="${esc(rule.mode)}"${late.open ? ' data-open' : ''} aria-label="Late deduction">`
      + `<div class="pst-late-head"><span class="pst-late-ico" aria-hidden="true">${CLOCK}</span><div class="pst-late-what"><b>Late deduction</b><small>${lateWords(rule)}</small></div>`
      + (late.open ? '' : '<button type="button" class="pst-late-change" data-pst-late-open>Change</button>') + '</div>'
      + (!late.open && rule.mode === 'brackets' && Array.isArray(rule.brackets) ? bracketPills(rule) : '')
      + (late.open ? `<div class="pst-late-form"><div class="pst-late-opts" role="radiogroup" aria-label="How a late is deducted">${LATE_MODES.map(option).join('')}</div>`
        + bracketsHtml(draft)
        + '<div class="pst-late-acts"><button type="button" class="pst-late-cancel" data-pst-late-cancel>Cancel</button><button type="button" class="pst-late-save" data-pst-late-save>Save</button></div></div>' : '')
      + (late.message ? `<p class="pst-late-msg" role="${late.tone === 'error' ? 'alert' : 'status'}" data-tone="${late.tone === 'error' ? 'error' : 'ok'}">${esc(late.message)}</p>` : '')
      + '</section>';
  }
  // only the card is drawn again (the cards and the list around it keep their place and their motion)
  function drawLate(focus) {
    const card = dialog && dialog.dataset.view === 'list' ? dialog.querySelector('.pst-late') : null;
    if (!card) return;
    const box = document.createElement('div');
    box.innerHTML = lateHtml();
    if (box.firstElementChild) card.replaceWith(box.firstElementChild); else card.remove();
    const at = focus ? dialog.querySelector(focus) : null;
    if (at) at.focus({ preventScroll: true });
  }
  // the form's choice, amounts and brackets, kept as they are (so drawing the card again leaves them)
  function readLate() {
    const draft = lateDraft(), chosen = dialog.querySelector('[name="pst_late_mode"]:checked');
    if (chosen) draft.mode = chosen.value;
    dialog.querySelectorAll('[data-pst-late-amount]').forEach((box) => { draft.amounts[box.dataset.pstLateAmount] = box.value; });
    const rows = [...dialog.querySelectorAll('.pst-late-br-row')];
    if (rows.length) draft.brackets = rows.map((row) => ({ up_to: (row.querySelector('[data-pst-br-to]') || {}).value || '', amount: (row.querySelector('[data-pst-br-amount]') || {}).value || '' }));
    return draft;
  }
  // a minute typed in a bracket: where the brackets after it start follows at once
  function bracketStartsNow() {
    const draft = readLate(), starts = bracketStarts(draft.brackets);
    dialog.querySelectorAll('.pst-late-br-row [data-br-from]').forEach((b, i) => { b.textContent = starts[i] === '' ? '…' : String(starts[i]); });
  }
  // a choice made, or an amount box used (which chooses its rule): lit up in place - nothing is drawn again, so the typing
  // and the focus stay; typing or another choice takes away an error from before (the cursor put back in the box after
  // one does not: clear false). Custom shows its brackets under the choices.
  function lateChosen(el, clear = true) {
    const inBrackets = !!el.closest('.pst-late-br');
    const opt = inBrackets ? dialog.querySelector('.pst-late-opt[data-opt="brackets"]') : el.closest('.pst-late-opt'), radio = opt && opt.querySelector('[name="pst_late_mode"]');
    if (radio && !radio.checked) radio.checked = true;
    dialog.querySelectorAll('.pst-late-opt').forEach((one) => one.toggleAttribute('data-on', one === opt));
    const panel = dialog.querySelector('.pst-late-br'), custom = !!opt && opt.dataset.opt === 'brackets';
    if (panel && panel.hidden === custom) { panel.hidden = !custom; if (custom) enter(panel, 'translateY(-6px)', 240); }
    readLate();
    // (a choice tapped or clicked hands the typing to its amount box - Custom: its first empty box; one made with the
    // arrow keys keeps the focus there)
    const box = el.matches('[name="pst_late_mode"]') && opt && latePointer
      ? (custom ? [...dialog.querySelectorAll('.pst-late-br [data-pst-br-to], .pst-late-br [data-pst-br-amount]')].find((input) => !input.value) || dialog.querySelector('.pst-late-br [data-pst-br-amount]') : opt.querySelector('[data-pst-late-amount]')) : null;
    latePointer = false;
    if (box && document.activeElement !== box) box.focus({ preventScroll: true });
    if (clear && state.late.message) { state.late.message = ''; state.late.tone = ''; const msg = dialog.querySelector('.pst-late-msg'); if (msg) msg.remove(); }
  }
  // + Add a bracket: a new one just above "or more", 15 minutes long, its amount to type; × takes one out (the one under
  // it then starts where it started; the last one left becomes "or more")
  function addBracket() {
    const draft = readLate(), rows = draft.brackets, at = rows.length - 1, starts = bracketStarts(rows);
    if (rows.length >= BRACKETS_MAX) return;
    const from = starts[at] === '' ? 1 : starts[at];
    rows.splice(at, 0, { up_to: String(from + 14), amount: '' });
    Object.assign(state.late, { message: '', tone: '' });
    drawLate(`.pst-late-br-row[data-br="${at}"] [data-pst-br-amount]`);
    const added = dialog.querySelector(`.pst-late-br-row[data-br="${at}"]`);
    enter(added, 'translateY(-6px)', 240);
  }
  function removeBracket(i) {
    const draft = readLate(), rows = draft.brackets;
    if (rows.length <= 1 || i < 0 || i >= rows.length) return;
    rows.splice(i, 1);
    Object.assign(state.late, { message: '', tone: '' });
    const next = Math.min(i, rows.length - 1);
    drawLate(`.pst-late-br-row[data-br="${next}"] ${next === rows.length - 1 ? '[data-pst-br-amount]' : '[data-pst-br-to]'}`);
  }
  async function saveLate() {
    if (!dialog || dialog.dataset.busy) return;
    const late = state.late, draft = readLate(), mode = draft.mode, raw = String(draft.amounts[mode] || '').trim().replace(/,/g, '');
    const body = { mode };
    if (mode === 'brackets') {
      // (checked by the server, which says which bracket is wrong: the cursor goes to that box)
      body.brackets = draft.brackets.map((row, i) => ({ up_to: i === draft.brackets.length - 1 ? null : String(row.up_to).trim(), amount: String(row.amount).trim().replace(/,/g, '') }));
    } else if (mode !== 'pay') {
      const bad = !raw ? 'Type the amount.' : !/^\d+(\.\d{1,2})?$/.test(raw) ? 'Type the amount in pesos, with up to 2 decimals.'
        : !(Number(raw) > 0) ? 'Type an amount above ₱0.00.' : Number(raw) > LATE_MAX ? 'The amount can be ₱100,000.00 at most.' : '';
      if (bad) { Object.assign(late, { message: bad, tone: 'error' }); drawLate(`[data-pst-late-amount="${mode}"]`); return; }
      body.amount = raw;
    }
    // (nothing changed: the form just closes)
    const sameBrackets = () => Array.isArray(late.rule.brackets) && late.rule.brackets.length === body.brackets.length
      && late.rule.brackets.every((row, i) => (row.up_to == null ? null : Number(row.up_to)) === (body.brackets[i].up_to == null ? null : Number(body.brackets[i].up_to)) && /^\d+(\.\d{1,2})?$/.test(body.brackets[i].amount) && Math.round(num(row.amount) * 100) === Math.round(Number(body.brackets[i].amount) * 100));
    if (late.rule && late.rule.mode === mode && (mode === 'pay' || (mode === 'brackets' ? sameBrackets() : Math.round(num(late.rule.amount) * 100) === Math.round(Number(raw) * 100)))) {
      Object.assign(late, { open: false, draft: null, message: '', tone: '' }); drawLate('[data-pst-late-open]'); return;
    }
    dialog.dataset.busy = '1';
    const card = dialog.querySelector('.pst-late');
    if (card) card.classList.add('is-busy');
    let ok = false, focus = '[data-pst-late-save]';
    try {
      const response = await fetch('/api/late-rule', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || typeof data.mode !== 'string') {
        if (mode === 'brackets' && Number.isInteger(data.index)) focus = `.pst-late-br-row[data-br="${Math.min(data.index, draft.brackets.length - 1)}"] ${data.field === 'up_to' ? '[data-pst-br-to]' : '[data-pst-br-amount]'}`;
        throw new Error(data.message || 'The late deduction could not be saved.');
      }
      Object.assign(late, { rule: data, open: false, draft: null, message: 'Saved. Open and new payslips use it; final payslips stay as they are.', tone: 'ok' });
      ok = true;
    } catch (error) { Object.assign(late, { message: (error.message || 'The late deduction could not be saved.').replace(/\.?$/, '.') + ' Nothing was changed.', tone: 'error' }); }
    if (!dialog) return;
    delete dialog.dataset.busy;
    drawLate(ok ? '[data-pst-late-open]' : focus);
    if (ok) {
      const card2 = dialog.querySelector('.pst-late');
      if (card2) { card2.classList.add('is-saved'); setTimeout(() => card2.classList.remove('is-saved'), 1400); }
      // each row's pay so far follows the new rule at once
      if (dialog.dataset.view === 'list') { if (state.tab === 'auto') loadLive(); else loadManualFigs(); }
    }
  }

  // ---- Work schedule (owner, 2026-12-09: "can you do the admin can make manually change like they can say no office work
  // saturday or they can activate again the office work of saturday, and then the time of working hours they can change";
  // chose "From a date on", "Paid in full" and "Start and end time"; part 3 of 3: this card, under Late deduction, on
  // both tabs like it). Folded: the schedule now on its navy bar, and under it the days it changes later - the admin's
  // changes (one that has not started has × to take it back, asked once more) and the system's own (the new workweek from
  // Dec 12, 2026). Change: from which day, Saturday office work or not, the shift's start and end; the paid hours follow
  // as they are typed (less the 1-hour lunch, 12:00 - 1:00 PM). Saved by work-schedule-admin.js: attendance, late,
  // absences, overtime, the pay calendar and the payslips not final follow from that day; the days before keep theirs.
  // The card borrows the Late deduction card's parts (head, icon, Change, Cancel, Save, message): pay-setup-schedule.css.
  const WS_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4.5" width="18" height="16" rx="3"/><path d="M8 2.5v4M16 2.5v4M3 10h18"/><circle cx="12" cy="15.3" r="3.2"/><path d="M12 13.8v1.6l1 .7"/></svg>';
  const WS = () => window.WorkSchedule;
  const wsReady = () => !!(WS() && typeof WS().useChanges === 'function');
  const clock12 = (hhmm) => { const [h, m] = String(hhmm || '').split(':').map(Number); return Number.isFinite(h) ? `${h % 12 || 12}:${String(m || 0).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}` : ''; };
  const YMD_TEXT = /^\d{4}-\d{2}-\d{2}$/;
  // the first Saturday on or after a day: a change of Saturday counts from it (as the server does)
  const firstSaturday = (ymd) => { const d = new Date(ymd + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + ((6 - d.getUTCDay() + 7) % 7)); return d.toISOString().slice(0, 10); };
  // a day's schedule in words
  const wsWords = (ymd) => {
    const rule = WS().rulesFor(ymd), paidSat = (rule.paidRestDays || []).includes(6);
    return { week: WS().workweekText(ymd), hours: rule.shiftEnd ? `${clock12(rule.shiftStart)} – ${clock12(rule.shiftEnd)}` : `from ${clock12(rule.shiftStart)}`, sat: rule.workdays.includes(6) ? 'Saturday office work' : paidSat ? 'Saturday paid, no office work' : 'No work on Saturday', paidSat };
  };
  // the days after today where the schedule changes (what the admin set and what the system has planned), in order
  const wsComing = () => {
    const today = todayYmd(), out = [], sig = (r) => [r.workdays.join(), (r.paidRestDays || []).includes(6), r.shiftStart, r.shiftEnd].join('|');
    let last = sig(WS().rulesFor(today));
    for (const rule of WS().RULES) {
      if (rule.from <= today) continue;
      const now = sig(rule), change = (state.ws.list || []).find((c) => c.from === rule.from) || null;
      if (now !== last || change) out.push({ from: rule.from, change });
      last = now;
    }
    return out;
  };
  // the server's answer into this page's rules (the Payroll page behind follows it too)
  const wsUse = (data) => { state.ws.list = data.changes; if (wsReady()) WS().useChanges(data.changes.map((c) => ({ from: c.from, saturday: c.saturday, shiftStart: c.shift_start, shiftEnd: c.shift_end }))); };
  // what the form holds: from tomorrow, with that day's schedule (Saturday as its first Saturday has it)
  const wsDefaults = (from) => { const rule = WS().rulesFor(from); return { sat: WS().rulesFor(firstSaturday(from)).workdays.includes(6) ? 'on' : 'off', start: rule.shiftStart, end: rule.shiftEnd || '' }; };
  const wsDraft = () => { const ws = state.ws; if (!ws.draft) { const from = nextDay(todayYmd()); ws.draft = { from, ...wsDefaults(from), touched: {} }; } return ws.draft; };
  // the line under the boxes: the paid hours and when on time ends, or what to fix in the hours
  const wsSum = (draft) => {
    if (!draft.start || !draft.end) return { text: 'Type the start and the end of the shift.', bad: true };
    if (draft.start > '12:00' || draft.end < '13:00') return { text: 'The shift takes in the lunch hour: start by 12:00 noon and end at 1:00 PM or later.', bad: true };
    const paid = WS().paidMinutesOf(draft.start, draft.end);
    if (paid == null || paid < 240) return { text: 'Too short: the shift gives at least 4 paid hours.', bad: true };
    if (paid > 720) return { text: 'Too long: the shift gives 12 paid hours at most.', bad: true };
    const [h, m] = draft.start.split(':').map(Number), grace = Number(WS().rulesFor(YMD_TEXT.test(draft.from) ? draft.from : todayYmd()).graceMinutes) || 0, on = h * 60 + m + grace;
    return { text: `${Number((paid / 60).toFixed(2))} paid hours a day (less the 1-hour lunch, 12:00 – 1:00 PM) · on time until ${clock12(String(Math.floor(on / 60)).padStart(2, '0') + ':' + String(on % 60).padStart(2, '0'))}`, bad: false };
  };
  // the line under that: what Saturday means, and from which day
  const wsNote = (draft) => {
    if (!YMD_TEXT.test(draft.from)) return 'Choose the day the change starts.';
    const sat = firstSaturday(draft.from), from = `From ${holDay(draft.from)}${sat !== draft.from ? ` (Saturday from ${holDay(sat)})` : ''}`;
    return draft.sat === 'off' ? `${from}: Saturday is paid in full with no office work - no Time In, late or absence; a payday on it moves to Friday. The days before keep their schedule.`
      : `${from}: Saturday is a workday like the others. The days before keep their schedule.`;
  };
  function wsHtml() {
    const ws = state.ws;
    if (!ws.list || !wsReady()) return '';
    const now = wsWords(todayYmd()), coming = wsComing(), draft = ws.open ? wsDraft() : null;
    const item = ({ from, change }) => {
      const words = wsWords(from), d = new Date(from + 'T00:00:00Z'), part = (o) => d.toLocaleDateString('en-US', { timeZone: 'UTC', ...o });
      return `<li class="pst-ws-item"${change ? ' data-admin' : ''}>`
        + `<span class="pst-ws-date" aria-hidden="true"><small>${esc(part({ month: 'short' }))}</small><b>${esc(part({ day: 'numeric' }))}</b><small>${esc(part({ weekday: 'short' }))}</small></span>`
        + `<span class="pst-ws-text"><b>${esc(words.week)} · ${esc(words.hours)}</b><small>From ${esc(holDay(from))} · ${esc(words.sat)} · ${change ? `set by ${esc(change.by || 'the admin')}` : 'planned in the system'}</small></span>`
        + (change && !change.started ? `<button type="button" class="pst-ws-x${ws.armed === from ? ' is-armed' : ''}" data-pst-ws-x="${esc(from)}" aria-label="Take back the change from ${esc(holDay(from))}" title="Take back this change">${ws.armed === from ? 'Take back?' : '×'}</button>` : '')
        + '</li>';
    };
    const sum = draft ? wsSum(draft) : null;
    return `<section class="pst-ws"${ws.open ? ' data-open' : ''} aria-label="Work schedule">`
      + `<div class="pst-late-head pst-ws-head"><span class="pst-late-ico" aria-hidden="true">${WS_ICON}</span><div class="pst-late-what"><b>Work schedule</b><small>Now: <b>${esc(now.week)}</b> · ${esc(now.hours)}${now.paidSat ? ' · Saturday paid, no office work' : ''}</small></div>`
      + (ws.open ? '' : '<button type="button" class="pst-late-change" data-pst-ws-open>Change</button>') + '</div>'
      + (coming.length ? `<div class="pst-ws-later"><p class="pst-ws-label">Changes ahead</p><ol class="pst-ws-list">${coming.map(item).join('')}</ol></div>` : '')
      + (ws.open ? '<div class="pst-ws-form">'
        + '<div class="pst-ws-fields">'
        + `<label class="pst-ws-field pst-ws-from"><span>Starts on</span><input type="date" min="${esc(todayYmd())}" max="${esc(ws.latest || '')}" value="${esc(draft.from)}" data-pst-ws-from></label>`
        + `<div class="pst-ws-field pst-ws-sat"><span id="pstWsSat">Saturday</span><span class="pst-ws-seg" role="radiogroup" aria-labelledby="pstWsSat">${[['on', 'Office work'], ['off', 'No office work']].map(([value, label]) => `<label${draft.sat === value ? ' data-on' : ''}><input type="radio" name="pst_ws_sat" value="${value}"${draft.sat === value ? ' checked' : ''}><span>${label}</span></label>`).join('')}</span></div>`
        + `<label class="pst-ws-field"><span>Starts at</span><input type="time" value="${esc(draft.start)}" data-pst-ws-start></label>`
        + `<label class="pst-ws-field"><span>Ends at</span><input type="time" value="${esc(draft.end)}" data-pst-ws-end></label>`
        + '</div>'
        + `<p class="pst-ws-sum" data-pst-ws-sum${sum.bad ? ' data-bad' : ''}>${esc(sum.text)}</p>`
        + `<p class="pst-ws-note" data-pst-ws-note>${esc(wsNote(draft))}</p>`
        + '<div class="pst-late-acts"><button type="button" class="pst-late-cancel" data-pst-ws-cancel>Cancel</button><button type="button" class="pst-late-save" data-pst-ws-save>Save</button></div></div>' : '')
      + (ws.message ? `<p class="pst-late-msg" role="${ws.tone === 'error' ? 'alert' : 'status'}" data-tone="${ws.tone === 'error' ? 'error' : 'ok'}">${esc(ws.message)}</p>` : '')
      + '</section>';
  }
  // only the card is drawn again (as Late deduction's)
  function drawWs(focus) {
    const card = dialog && dialog.dataset.view === 'list' ? dialog.querySelector('.pst-ws') : null;
    if (!card) return;
    const box = document.createElement('div');
    box.innerHTML = wsHtml();
    if (box.firstElementChild) card.replaceWith(box.firstElementChild); else card.remove();
    const at = focus ? dialog.querySelector(focus) : null;
    if (at) at.focus({ preventScroll: true });
  }
  // a box typed in or a choice made: kept, and the lines under the boxes follow in place (nothing drawn again, so the
  // typing and the focus stay). Another day: the Saturday choice and the hours not touched yet follow that day's schedule.
  function wsTyped(el) {
    const draft = wsDraft(), box = (name) => dialog.querySelector(name);
    if (el.matches('[data-pst-ws-from]')) {
      draft.from = el.value;
      if (YMD_TEXT.test(draft.from)) {
        const was = wsDefaults(draft.from);
        if (!draft.touched.sat) { draft.sat = was.sat; const radio = box(`[name="pst_ws_sat"][value="${was.sat}"]`); if (radio) radio.checked = true; }
        if (!draft.touched.hours) { draft.start = was.start; draft.end = was.end; box('[data-pst-ws-start]').value = was.start; box('[data-pst-ws-end]').value = was.end; }
      }
    } else if (el.name === 'pst_ws_sat') { draft.sat = el.value; draft.touched.sat = true; }
    else { draft.start = box('[data-pst-ws-start]').value; draft.end = box('[data-pst-ws-end]').value; draft.touched.hours = true; }
    dialog.querySelectorAll('.pst-ws-seg > label').forEach((label) => label.toggleAttribute('data-on', !!label.querySelector('input:checked')));
    const sum = wsSum(draft), sumLine = box('[data-pst-ws-sum]'), note = box('[data-pst-ws-note]');
    if (sumLine) { sumLine.textContent = sum.text; sumLine.toggleAttribute('data-bad', sum.bad); }
    if (note) note.textContent = wsNote(draft);
    if (state.ws.message) { Object.assign(state.ws, { message: '', tone: '' }); const msg = dialog.querySelector('.pst-ws > .pst-late-msg'); if (msg) msg.remove(); }
  }
  // after a save or a take-back: the card with its ring, the Late deduction's line (its paid minutes), each row's pay so far
  function wsDone(ok, focus) {
    if (!dialog) return;
    delete dialog.dataset.busy;
    drawWs(focus);
    if (!ok) return;
    drawLate();
    const card = dialog.querySelector('.pst-ws');
    if (card) { card.classList.add('is-saved'); setTimeout(() => card.classList.remove('is-saved'), 1400); }
    if (dialog.dataset.view === 'list') { if (state.tab === 'auto') loadLive(); else loadManualFigs(); }
  }
  async function saveWs() {
    if (!dialog || dialog.dataset.busy) return;
    const ws = state.ws, draft = wsDraft();
    const stop = (message, focus) => { Object.assign(ws, { message, tone: 'error' }); drawWs(focus); };
    if (!YMD_TEXT.test(draft.from)) return stop('Choose the day the change starts.', '[data-pst-ws-from]');
    if (draft.from < todayYmd()) return stop('A change starts today at the earliest: the days before keep their schedule.', '[data-pst-ws-from]');
    if (!draft.start || !draft.end) return stop('Type the start and the end of the shift.', draft.start ? '[data-pst-ws-end]' : '[data-pst-ws-start]');
    dialog.dataset.busy = '1';
    const card = dialog.querySelector('.pst-ws');
    if (card) card.classList.add('is-busy');
    let ok = false, focus = '[data-pst-ws-save]';
    try {
      const response = await fetch('/api/work-schedule', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ from: draft.from, saturday: draft.sat, shift_start: draft.start, shift_end: draft.end }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !Array.isArray(data.changes)) {
        focus = { from: '[data-pst-ws-from]', saturday: '[name="pst_ws_sat"]:checked', shift_start: '[data-pst-ws-start]', shift_end: '[data-pst-ws-end]' }[data.field] || focus;
        // (409: nothing would change - said as it is, nothing to add)
        const error = new Error(data.message || 'The work schedule could not be saved.'); error.same = response.status === 409; throw error;
      }
      wsUse(data);
      Object.assign(ws, { open: false, draft: null, armed: '', message: `Saved. From ${holDay(draft.from)}, attendance, late, overtime and the payslips not final follow it; the days before keep their schedule.`, tone: 'ok' });
      ok = true; focus = '[data-pst-ws-open]';
    } catch (error) { Object.assign(ws, { message: (error.message || 'The work schedule could not be saved.').replace(/\.?$/, '.') + (error.same ? '' : ' Nothing was changed.'), tone: 'error' }); }
    wsDone(ok, focus);
  }
  // × on a change that has not started: asked once more ("Take back?"), then taken back
  async function takeBackWs(from) {
    if (!dialog || dialog.dataset.busy) return;
    const ws = state.ws;
    if (ws.armed !== from) { Object.assign(ws, { armed: from, message: '', tone: '' }); drawWs(`[data-pst-ws-x="${from}"]`); return; }
    dialog.dataset.busy = '1';
    const card = dialog.querySelector('.pst-ws');
    if (card) card.classList.add('is-busy');
    let ok = false;
    try {
      const response = await fetch('/api/work-schedule/' + encodeURIComponent(from), { method: 'DELETE' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !Array.isArray(data.changes)) throw new Error(data.message || 'The change could not be taken back.');
      wsUse(data);
      Object.assign(ws, { armed: '', message: `Taken back. The change from ${holDay(from)} is gone.`, tone: 'ok' });
      ok = true;
    } catch (error) { Object.assign(ws, { armed: '', message: (error.message || 'The change could not be taken back.').replace(/\.?$/, '.') + ' Nothing was changed.', tone: 'error' }); }
    wsDone(ok, ok ? '[data-pst-ws-open]' : null);
  }

  // ---- Holidays (owner asked 2026-10-12: "on the automatic can you add as well the holiday if possible"; asked what it
  // should do, chose "Let HR add holidays"). A card on the Automatic tab: the holidays of the cutoff being worked on and
  // the next one to come, and "Add holiday" for a day of HR's own - a newly declared holiday, a local one - with its
  // date, its name and whether it is a special or a regular holiday. An added day is a paid day off like the built-in
  // ones: attendance, payslips and the automatic payroll read it at once (holidays.js on the server). A day HR added can
  // be taken back (the × asks once more); the built-in Philippine holidays cannot.
  // "Move holiday" (the owner's boss, 2026-10-22: an "offset holiday" - everyone takes the day off on another date): a
  // holiday from a month ago to six months ahead, weekends too, goes to another office day up to three months from its
  // own date (holidays.js); its own date is an ordinary workday then. A moved one says "Moved from …", with Undo move.
  const MOVE_DAYS = 92;
  const HOLIDAY = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4.5" width="18" height="16" rx="3"/><path d="M8 2.5v4M16 2.5v4M3 10h18"/><path d="m12 12.4.95 1.9 2.1.3-1.5 1.5.35 2.1-1.9-1-1.9 1 .35-2.1-1.5-1.5 2.1-.3z"/></svg>';
  // "Thu, Oct 15" - with the year when it is not this year's
  const holDay = (ymd) => dayOf(ymd) + (String(ymd).slice(0, 4) === todayYmd().slice(0, 4) ? '' : ', ' + String(ymd).slice(0, 4));
  // (the Add holiday form on a computer: the picked date in words, "Wednesday, November 4, 2026 · Special holiday" - the
  // date box writes it differently with each computer's date setting; owner asked 2026-10-16 for a clearer form)
  // an office day? (owner asked 2026-10-19: a holiday on a Saturday or a Sunday is "no office, no work" - not listed,
  // not counted; the schedule's own workdays, the same rule the payroll uses: Monday to Friday since Sep 28, 2026)
  const officeDay = (ymd) => { const day = String(ymd || ''); if (window.WorkSchedule && typeof window.WorkSchedule.isWorkday === 'function') return window.WorkSchedule.isWorkday(day); const d = new Date(day + 'T00:00:00Z').getUTCDay(); return d >= 1 && d <= 5; };
  // (holidays of several days, 2026-10-22: the days a break added in one go takes, and where days moved in one go land -
  // the same rules as holidays.js: office days only, none that is a holiday already)
  const YMD = /^\d{4}-\d{2}-\d{2}$/;
  const nextDay = (ymd) => new Date(Date.parse(ymd + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);
  const takenDays = () => { const list = state.holidays.list || []; return new Set([...list.map((x) => x.date), ...list.filter((x) => x.moved_from).map((x) => x.moved_from)]); };
  const rangeDays = (from, until) => { const taken = takenDays(), out = []; for (let day = from, n = 0; day <= until && n < 40; day = nextDay(day), n++) if (officeDay(day) && !taken.has(day)) out.push(day); return out; };
  const placesFor = (block, to) => { const taken = new Set((state.holidays.list || []).map((x) => x.date)), places = [to]; for (let day = to, n = 0; places.length < block.length && n < 400; n++) { day = nextDay(day); if (officeDay(day) && !taken.has(day)) places.push(day); } return places; };
  const holWhen = (ymd, type, until) => {
    const d = ymd ? new Date(String(ymd) + 'T00:00:00Z') : null;
    if (!d || isNaN(d)) return '<span>Pick the date of the holiday.</span>';
    const kind = type === 'regular' ? 'Regular holiday' : 'Special holiday';
    if (YMD.test(String(until || '')) && until > ymd) {
      const days = rangeDays(ymd, until);
      return `<b>${esc(holDay(ymd))} – ${esc(holDay(until))}</b>${days.length ? `<span>${days.length} office ${days.length === 1 ? 'day' : 'days'} · ${kind}</span><span class="is-note">rest days and days already a holiday are left out</span>` : '<span class="is-off">No office day free in those dates</span>'}`;
    }
    return `<b>${esc(d.toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }))}</b>${officeDay(ymd) ? `<span>${kind}</span>` : '<span class="is-off">No office that day</span>'}`;
  };
  // (the Move form: which holiday goes where, in words - and that its own date becomes a workday; with the days that
  // belong to it when they move together)
  const moveWhen = (mv) => {
    const list = state.holidays.list || [], h = list.find((x) => x.date === (mv && mv.date));
    if (!h) return '<span>Choose the holiday to move.</span>';
    const block = mv.together !== false && Array.isArray(h.block) && h.block.length > 1 ? h.block : null;
    if (!YMD.test(String(mv.to || ''))) return `<b>${esc(block ? `${block.length} days` : h.name)}</b><span>Pick ${block ? 'the first new date' : 'its new date'}.</span>`;
    if (block) {
      const places = placesFor(block, mv.to), nameOf = (day) => (list.find((x) => x.date === day) || {}).name || 'Holiday';
      return `<b>${block.length} days</b>${block.map((day, i) => `<span>${esc(nameOf(day))} → ${esc(holDay(places[i]))}</span>`).join('')}<span class="is-off">their own dates become ordinary days</span>`;
    }
    return `<b>${esc(h.name)}</b><span>${esc(holDay(h.date))} → ${esc(holDay(mv.to))}</span><span class="is-off">${esc(holDay(h.date))} becomes a workday</span>`;
  };
  // The announcement a move or a new holiday posts (owner, 2026-10-27: its title, message and a file are given in the
  // form, not edited after it is posted): the boxes start with the short words holidays.js would use - one announcement
  // for the days moved or added together - and follow the form until the admin types their own. state.holidays.ann: what
  // was typed ({ title, content }: null until then) and the file chosen, for the form that is open.
  // (the files an announcement can carry, by ending, as the Announcements page takes them - announcement-files.js)
  const ATTACH_ENDINGS = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'pdf', 'doc', 'docx', 'xls', 'xlsx', 'csv', 'ppt', 'pptx', 'txt', 'zip'], ATTACH_MAX = 5 * 1024 * 1024;
  const ATTACH_ACCEPT = ATTACH_ENDINGS.map((ending) => '.' + ending).join(',');
  const attachable = (file) => ATTACH_ENDINGS.includes((file.name.toLowerCase().match(/\.([a-z0-9]+)$/) || [])[1]);
  const monthDayOf = (ymd) => new Date(ymd + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
  // "Nov 5", "Nov 5–6" (days in a row), "Oct 30 and Nov 2" - as holidays.js writes them
  const daysText = (days) => {
    const list = days.slice().sort(), row = list.length > 1 && list.every((day, i) => !i || nextDay(list[i - 1]) === day);
    if (row) return `${monthDayOf(list[0])}–${list[0].slice(0, 7) === list[list.length - 1].slice(0, 7) ? Number(list[list.length - 1].slice(8, 10)) : monthDayOf(list[list.length - 1])}`;
    return list.length > 1 ? `${list.slice(0, -1).map(monthDayOf).join(', ')} and ${monthDayOf(list[list.length - 1])}` : monthDayOf(list[0]);
  };
  const moveWords = (mv) => {
    const list = state.holidays.list || [], h = list.find((x) => x.date === (mv && mv.date));
    if (!h) return { title: '', content: '' };
    const block = mv.together !== false && Array.isArray(h.block) && h.block.length > 1 ? h.block : [h.date];
    const names = [...new Set(block.map((day) => (list.find((x) => x.date === day) || {}).name || 'Holiday'))];
    const title = (names.length > 1 ? `Holidays moved: ${names.join(', ')}` : `Holiday moved: ${names[0]}`).slice(0, 200);
    return { title, content: YMD.test(String(mv.to || '')) ? `${block.length > 1 ? 'Holidays' : 'Holiday'} moved to ${daysText(placesFor(block, mv.to))}.` : '' };
  };
  // a new holiday: "Holiday: <name>" / "Nov 20 is a special holiday." ("… are special holidays." for several days); past:
  // every day of it is past, and holidays.js posts nothing (an announcement is never dated in the past)
  const addWords = (draft) => {
    const d = draft || {}, name = String(d.name || '').replace(/\s+/g, ' ').trim(), kind = d.type === 'regular' ? 'regular' : 'special';
    const days = !YMD.test(String(d.date || '')) ? [] : YMD.test(String(d.until || '')) && d.until > d.date ? rangeDays(d.date, d.until) : [d.date];
    return { title: name ? `Holiday: ${name}`.slice(0, 200) : '', content: !days.length ? '' : days.length > 1 ? `${daysText(days)} are ${kind} holidays.` : `${monthDayOf(days[0])} is a ${kind} holiday.`, past: days.length > 0 && days.every((day) => day < todayYmd()) };
  };
  const ADD_NOTE = 'Employees get it on their bell, dated on the holiday.', PAST_NOTE = 'Not posted: the holiday’s days are past.', MOVE_NOTE = 'Employees get it on their bell, dated on the new day off.';
  // the Announcement part of a form: Title, Message, and Attachment ("Choose file", or the file chosen with Remove)
  const annHtml = (words, note, [titleHint, contentHint], stepNo) => {
    const ann = state.holidays.ann || {}, file = ann.file || null;
    return `<div class="pst-hol-ann"><p class="pst-hol-ann-head"><b>${stepNo ? `<i class="pst-step" aria-hidden="true">${stepNo}</i>` : ''}Tell employees</b><small data-pst-ann-note>${esc(note)}</small></p>`
      + `<label class="pst-hol-field"><span>Title</span><span class="pst-text"><input type="text" maxlength="200" value="${esc(ann.title != null ? ann.title : words.title)}" placeholder="${esc(titleHint)}" data-pst-ann-title autocomplete="off"></span></label>`
      + `<label class="pst-hol-field"><span>Message</span><span class="pst-text"><textarea rows="3" maxlength="10000" placeholder="${esc(contentHint)}" data-pst-ann-content>${esc(ann.content != null ? ann.content : words.content)}</textarea></span></label>`
      + `<div class="pst-hol-field pst-hol-file"><span>Attachment <small>(optional)</small></span>${file
        ? `<span class="pst-hol-chip"><b title="${esc(file.name)}">${esc(file.name)}</b><button type="button" class="pst-link" data-pst-ann-file-x aria-label="Remove the attachment">Remove</button></span>`
        : `<span class="pst-hol-pick-row"><label class="pst-hol-pick"><input type="file" accept="${ATTACH_ACCEPT}" data-pst-ann-file>Choose file</label><small>Picture, PDF, Office, text or ZIP, under 5 MB</small></span>`}</div></div>`;
  };
  // the boxes still holding the form's own words follow it (what the admin typed stays)
  const fillAnn = (words) => {
    const ann = state.holidays.ann || {}, title = dialog.querySelector('[data-pst-ann-title]'), content = dialog.querySelector('[data-pst-ann-content]');
    if (title && ann.title == null) title.value = words.title;
    if (content && ann.content == null) content.value = words.content;
  };
  // the Move form as it is now
  const readMove = () => {
    const before = state.holidays.move || {}, pick = dialog.querySelector('[data-pst-move-pick]'), to = dialog.querySelector('[data-pst-move-to]'), tick = dialog.querySelector('[data-pst-move-together]');
    return { ...before, date: pick ? pick.value : before.date || '', to: to ? to.value : before.to || '', together: !tick || tick.checked };
  };
  // the Add form as it is now
  const readDraft = () => {
    const value = (name) => (dialog.querySelector(name) || {}).value || '';
    return { date: value('[data-pst-hol-date]'), until: value('[data-pst-hol-until]'), name: value('[data-pst-hol-name]'), type: value('[name="pst_hol_type"]:checked') === 'regular' ? 'regular' : 'special' };
  };
  // both forms kept as they are before the card is drawn again (a file chosen or removed)
  const keepForms = () => {
    if (dialog.querySelector('[data-pst-hol-date]')) state.holidays.draft = readDraft();
    if (dialog.querySelector('[data-pst-move-pick]')) state.holidays.move = readMove();
  };
  // the announcement to send: the boxes (an emptied one: the short words) and the file
  const annBody = () => {
    const value = (name) => String((dialog.querySelector(name) || {}).value || '').trim(), file = (state.holidays.ann || {}).file;
    return { title: value('[data-pst-ann-title]'), content: value('[data-pst-ann-content]'), ...(file ? { attachment: { name: file.name, mime: file.mime, data: file.data } } : {}) };
  };
  // what the answer says of the announcement
  const annSaid = (data) => (data.announcement_note ? ' ' + data.announcement_note : data.announced === false ? ' No announcement: the day is past.' : ' The announcement is posted.');
  function holidaysHtml() {
    const hol = state.holidays;
    if (!Array.isArray(hol.list)) return '';
    const today = todayYmd(), now = currentPayroll(), part = (scheduleOf(now.month) || [])[now.period - 1], from = part ? isoOf(part.payStart || part.start) : '', to = part ? isoOf(part.end) : '';
    const inCutoff = (h) => !!from && !!to && h.date >= from && h.date <= to;
    // (only holidays on an office day are counted: none on a Saturday or a Sunday)
    const office = hol.list.filter((h) => officeDay(h.date));
    const mine = office.filter(inCutoff), next = office.find((h) => h.date > today && !inCutoff(h));
    // listed: the holidays of this cutoff, and the days HR added that are still to come or not long past
    const recent = new Date(Date.parse(today + 'T00:00:00Z') - 45 * 86400000).toISOString().slice(0, 10);
    const shown = hol.list.filter((h) => (officeDay(h.date) && inCutoff(h)) || ((h.added || h.moved_from) && h.date >= recent));
    const line = (mine.length ? `<b>${mine.length} ${mine.length === 1 ? 'holiday' : 'holidays'}</b> in this cutoff` : 'No holiday in this cutoff') + (from && to ? ` (${esc(shortOf(from))} – ${esc(shortOf(to))})` : '')
      + (next ? ` · Next: <b>${esc(holDay(next.date))}</b> — ${esc(next.name)}` : '');
    // ---- The layout (owner 2026-11-10, a picture of the phone's Holidays with Move open: "can you make it easy to understand this part the holidays in pay set up?" - chose "Labelled sections + Move on each", phones and computers): two labelled groups - "This payroll" (the holidays it pays; a past one says Passed)
    // and "Coming up" (the next ones, each with its own Move) - then "+ Add a holiday". Move opens a form titled with that
    // holiday, its steps numbered (pay-setup-holidays.css). A row: its date as a tile, its name, Special / Regular and what
    // the day is, and its buttons - Move, Undo move (a moved one), the x (one the admin added).
    const dayAt = (shift) => new Date(Date.parse(today + 'T00:00:00Z') + shift * 86400000).toISOString().slice(0, 10);
    const weekdayOf = (ymd) => new Date(String(ymd) + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long' });
    const busy = hol.open || hol.moving;
    const row = (h, inPay) => {
      const passed = h.date < today, office = officeDay(h.date), canMove = !busy && !passed && !h.moved_from && h.date <= dayAt(183);
      const what = [inPay && office ? 'Paid day off' : weekdayOf(h.date) + (office ? '' : ' · rest day'), passed ? 'Passed' : h.date === today ? 'Today' : '',
        h.moved_from ? `Moved from ${holDay(h.moved_from)}` : '', h.added ? 'Added by the admin' + (h.run_days > 1 ? ` · ${h.run_days} days` : '') : ''].filter(Boolean).join(' · ');
      const acts = (canMove ? `<button type="button" class="pst-hg-move" data-pst-hol-move="${esc(h.date)}" aria-label="Move ${esc(h.name)}, ${esc(holDay(h.date))}">Move</button>` : '')
        + (h.moved_from && !busy ? `<button type="button" class="pst-hol-undo${hol.undo === h.date ? ' is-armed' : ''}" data-pst-hol-undo="${esc(h.date)}" aria-label="Move the holiday back to ${esc(holDay(h.moved_from))}">${hol.undo === h.date ? (h.moved_together > 1 ? `Move all ${h.moved_together} back?` : 'Move back?') : 'Undo move'}</button>` : '')
        // (a day of a break added in one go: taken back that day only, or all of its days)
        + (busy ? '' : (!h.added ? '' : hol.armed === h.date && h.run_days > 1
        ? `<div class="pst-hol-xs"><button type="button" class="pst-hol-x is-armed" data-pst-hol-x-one="${esc(h.date)}">This day</button><button type="button" class="pst-hol-x is-armed" data-pst-hol-x-all="${esc(h.date)}">All ${h.run_days} days</button></div>`
        : `<button type="button" class="pst-hol-x${hol.armed === h.date ? ' is-armed' : ''}" data-pst-hol-x="${esc(h.date)}" aria-label="Take back the holiday on ${esc(holDay(h.date))}" title="Take back this holiday">${hol.armed === h.date ? 'Take back?' : '×'}</button>`));
      return `<li class="pst-hg-item" data-date="${esc(h.date)}"${passed ? ' data-passed' : ''}${hol.moving && hol.move && hol.move.date === h.date ? ' data-moving' : ''}>`
        + `<span class="pst-hg-tile" aria-hidden="true"><small>${esc(new Date(String(h.date) + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short' }))}</small><b>${Number(String(h.date).slice(8, 10))}</b></span>`
        + `<span class="pst-hg-text"><b>${esc(h.name)}</b><small><em class="pst-hg-kind" data-kind="${h.type === 'regular' ? 'regular' : 'special'}">${h.type === 'regular' ? 'Regular' : 'Special'}</em>${esc(what)}</small></span>`
        + (acts ? `<span class="pst-hg-acts">${acts}</span>` : '') + '</li>';
    };
    // A holiday of several days in one row (owner, 2026-11-12: "if the holiday are the same and multiple days ... it should
    // be inputed 16-18 not individually"): "NOV 16–18" - the days of a holiday added in one go, or the same holiday on days
    // in a row (a weekend between them is fine). A moved one keeps its own row and its own Undo move. Its × asks: all of its
    // days, or one of them (owner chose "All days, or pick one").
    const restBetween = (a, b) => { for (let day = nextDay(a), n = 0; day < b && n < 40; day = nextDay(day), n++) if (officeDay(day)) return false; return true; };
    const joins = (a, b) => !a.moved_from && !b.moved_from && a.name === b.name && a.type === b.type && a.added === b.added && restBetween(a.date, b.date)
      && (!a.added || (!!a.block && String(a.block) === String(b.block)));
    const groupsOf = (list) => list.reduce((out, h) => { const last = out[out.length - 1]; if (last && joins(last[last.length - 1], h)) last.push(h); else out.push([h]); return out; }, []);
    const monthOf = (ymd) => new Date(String(ymd) + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short' });
    const weekdayShort = (ymd) => new Date(String(ymd) + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short' });
    const groupRow = (g, inPay) => {
      if (g.length === 1) return row(g[0], inPay);
      const first = g[0], last = g[g.length - 1], dates = g.map((h) => h.date), dayNo = (ymd) => Number(String(ymd).slice(8, 10));
      const sameMonth = first.date.slice(0, 7) === last.date.slice(0, 7);
      const range = `${shortOf(first.date)}–${sameMonth ? dayNo(last.date) : shortOf(last.date)}`;
      const passed = last.date < today, ahead = g.find((h) => h.date >= today);
      const canMove = !busy && !!ahead && ahead.date <= dayAt(183);
      const what = [inPay && g.every((h) => officeDay(h.date)) ? 'Paid days off' : `${weekdayShort(first.date)}–${weekdayShort(last.date)}`,
        passed ? 'Passed' : dates.includes(today) ? 'Today' : first.date < today ? 'Under way' : '', first.added ? 'Added by the admin' : '', `${g.length} days`].filter(Boolean).join(' · ');
      const armed = !busy && first.added && dates.includes(hol.armed);
      const acts = (canMove ? `<button type="button" class="pst-hg-move" data-pst-hol-move="${esc(ahead.date)}" aria-label="Move ${esc(first.name)}, ${esc(range)}">Move</button>` : '')
        + (busy || !first.added ? '' : armed
          ? `<div class="pst-hol-xs"><button type="button" class="pst-hol-x is-armed" data-pst-hol-x-all="${esc(first.date)}">All ${first.run_days || g.length} days</button>`
            + g.map((h) => `<button type="button" class="pst-hol-x is-armed" data-pst-hol-x-one="${esc(h.date)}" aria-label="Take back only ${esc(holDay(h.date))}">${esc(shortOf(h.date))}</button>`).join('') + '</div>'
          : `<button type="button" class="pst-hol-x" data-pst-hol-x="${esc(first.date)}" aria-label="Take back ${esc(first.name)}, ${esc(range)}" title="Take back this holiday">×</button>`);
      return `<li class="pst-hg-item" data-date="${esc(first.date)}" data-days="${esc(dates.join(' '))}"${passed ? ' data-passed' : ''}${hol.moving && hol.move && dates.includes(hol.move.date) ? ' data-moving' : ''}>`
        + `<span class="pst-hg-tile" data-range aria-hidden="true"><small>${esc(sameMonth ? monthOf(first.date) : monthOf(first.date) + '–' + monthOf(last.date))}</small><b>${dayNo(first.date)}–${dayNo(last.date)}</b></span>`
        + `<span class="pst-hg-text"><b><span class="visually-hidden">${esc(range)}: </span>${esc(first.name)}</b><small><em class="pst-hg-kind" data-kind="${first.type === 'regular' ? 'regular' : 'special'}">${first.type === 'regular' ? 'Regular' : 'Special'}</em>${esc(what)}</small></span>`
        + (acts ? `<span class="pst-hg-acts">${acts}</span>` : '') + '</li>';
    };
    // This payroll: its holidays on office days (what it pays); Coming up: the ones after it, only the next one (owner,
    // 2026-11-11: "on coming up only display 1"; it was the next 3) - all of them up to
    // six months ahead with Show all)
    const later = hol.list.filter((h) => h.date >= today && !inCutoff(h) && h.date <= dayAt(183)).sort((a, b) => (a.date < b.date ? -1 : 1));
    // (a holiday of several days counts as one: "Coming up" shows the next holiday with all its days)
    const laterGroups = groupsOf(later);
    const COMING_SHOWN = 1, comingUp = hol.all ? laterGroups : laterGroups.slice(0, COMING_SHOWN);
    const groups = `<div class="pst-hg" data-group="payroll"><p class="pst-hg-label"><b>This payroll</b>${from && to ? `<span>${esc(shortOf(from))} – ${esc(shortOf(to))}</span>` : ''}</p>`
      + (mine.length ? `<ul class="pst-hg-list">${groupsOf(mine).map((g) => groupRow(g, true)).join('')}</ul>` : '<p class="pst-hg-empty">No holiday in this payroll</p>') + '</div>'
      + `<div class="pst-hg" data-group="next"><p class="pst-hg-label"><b>Coming up</b></p>`
      + (comingUp.length ? `<ul class="pst-hg-list">${comingUp.map((g) => groupRow(g, false)).join('')}</ul>` : '<p class="pst-hg-empty">No holiday ahead</p>')
      + (laterGroups.length > COMING_SHOWN ? `<button type="button" class="pst-hg-more" data-pst-hol-more>${hol.all ? 'Show fewer' : `Show all ${laterGroups.length}`}</button>` : '') + '</div>';
    const step = (n) => `<i class="pst-step" aria-hidden="true">${n}</i>`;
    const draft = hol.draft || { date: '', until: '', name: '', type: 'special' };
    const form = hol.open ? '<div class="pst-hol-form">'
      + '<div class="pst-hol-form-head"><b>Add a holiday</b><small data-web>A paid day off for everyone: nobody is absent or late that day, and one day’s pay is added to the payslip. For a break of several days, give its last day too.</small></div>'
      + `<label class="pst-hol-field"><span>${step(1)}Date</span><span class="pst-text"><input type="date" min="2000-01-01" max="2100-12-31" value="${esc(draft.date)}" data-pst-hol-date aria-label="Date of the holiday"></span></label>`
      + `<label class="pst-hol-field"><span>Until <small>(several days)</small></span><span class="pst-text"><input type="date" min="2000-01-01" max="2100-12-31" value="${esc(draft.until || '')}" data-pst-hol-until aria-label="Last day, for a holiday of several days"></span></label>`
      + `<label class="pst-hol-field"><span>${step(2)}Name of the holiday</span><span class="pst-text"><input type="text" maxlength="80" placeholder="e.g. Company anniversary" value="${esc(draft.name)}" data-pst-hol-name autocomplete="off"></span></label>`
      + `<div class="pst-hol-field"><span>${step(3)}Kind</span><span class="pst-kind" role="radiogroup" aria-label="A special or a regular holiday">${[['special', 'Special'], ['regular', 'Regular']].map(([value, label]) => `<label><input type="radio" name="pst_hol_type" value="${value}"${value === draft.type ? ' checked' : ''}><span>${label}<small data-web>${value === 'regular' ? 'e.g. Christmas Day' : 'e.g. All Saints’ Day'}</small></span></label>`).join('')}</span></div>`
      + annHtml(addWords(draft), addWords(draft).past ? PAST_NOTE : ADD_NOTE, ['Holiday: the holiday’s name', 'The holiday’s date.'], 4)
      + `<p class="pst-hol-when" data-web aria-live="polite">${holWhen(draft.date, draft.type, draft.until)}</p>`
      + '<button type="button" class="pst-hol-save" data-pst-hol-save>Add holiday</button><button type="button" class="pst-link" data-pst-hol-cancel>Cancel</button></div>' : '';
    // Move holiday: the holidays from a month ago to six months ahead (weekends too: a Saturday holiday taken on a weekday)
    const movable = hol.list.filter((h) => !h.moved_from && h.date >= dayAt(-31) && h.date <= dayAt(183));
    const mv = hol.move || { date: (movable.find((h) => h.date >= today) || movable[0] || {}).date || '', to: '', together: true };
    const picked = movable.find((h) => h.date === mv.date), block = picked && Array.isArray(picked.block) && picked.block.length > 1 ? picked.block : null;
    const announcement = annHtml(moveWords(mv), MOVE_NOTE, ['Holiday moved: the holiday’s name', 'Holiday moved to the new date.'], 2);
    const moveForm = !hol.moving ? '' : '<div class="pst-hol-form" data-move>'
      // (no explaining sentence under the title - owner 2026-11-10, a picture of it: "removed it")
      + `<div class="pst-hol-form-head"><b>${picked ? `Move ${esc(picked.name)}` : 'Move a holiday'}</b>${picked ? `<small>${esc(holDay(picked.date))}${block ? ` · ${block.length} days` : ''}</small>` : ''}</div>`
      + (movable.length
        ? `<input type="hidden" value="${esc(mv.date)}" data-pst-move-pick>`
          + `<label class="pst-hol-field"><span>${step(1)}${block && mv.together !== false ? 'First new day off' : 'New day off'}</span><span class="pst-text"><input type="date" min="${dayAt(-31 - MOVE_DAYS)}" max="${dayAt(183 + MOVE_DAYS)}" value="${esc(mv.to)}" data-pst-move-to aria-label="The new date of the holiday"></span></label>`
          // (a holiday of several days - one break, or holidays on days next to each other: they move together, unless unticked)
          + (block ? `<label class="pst-hol-together"><input type="checkbox" data-pst-move-together${mv.together !== false ? ' checked' : ''}><span>Move all ${block.length} days together <small>${esc(holDay(block[0]))} – ${esc(holDay(block[block.length - 1]))}</small></span></label>` : '')
          + announcement
          + `<p class="pst-hol-when" aria-live="polite">${moveWhen(mv)}</p>`
          + '<button type="button" class="pst-hol-save" data-pst-move-save>Move holiday</button>'
        : '<p class="pst-hol-when">No holiday from a month ago to six months ahead to move.</p>')
      + '<button type="button" class="pst-link" data-pst-move-cancel>Cancel</button></div>';
    return '<section class="pst-hol" data-layout="groups" aria-label="Holidays">'
      + `<div class="pst-hol-head"><span class="pst-hol-ico" aria-hidden="true">${HOLIDAY}</span><div class="pst-hol-what"><b>Holidays</b></div></div>`
      + groups
      + (busy ? '' : '<button type="button" class="pst-hg-add" data-pst-hol-add><span aria-hidden="true">+</span>Add a holiday</button>')
      + form + moveForm
      + (hol.message ? `<p class="pst-hol-msg" role="status" data-tone="${hol.tone === 'error' ? 'error' : 'ok'}">${esc(hol.message)}</p>` : '')
      // (no sentence under the holidays - "A holiday is a paid day off..." - on computers either: owner, 2026-11-09, "removed this";
      // phones lost it on 2026-11-03)
      + '</section>';
  }
  // (Add holiday's motion, owner asked 2026-10-16: a class that plays its animation once - pay-setup-list.css - and goes)
  function holMotion(el, cls, ms = 1000) {
    if (!el || calm()) return;
    el.classList.add(cls);
    setTimeout(() => el.classList.remove(cls), ms);
  }
  // only the card is drawn again (the list under it keeps its place and its motion)
  function drawHolidays() {
    const card = dialog && dialog.dataset.view === 'list' ? dialog.querySelector('.pst-hol') : null;
    if (!card) return;
    const box = document.createElement('div');
    box.innerHTML = holidaysHtml();
    if (box.firstElementChild) card.replaceWith(box.firstElementChild); else card.remove();
  }
  // add one (POST) or take one back (DELETE); the answer is the new list
  async function changeHoliday(method, url, body, done) {
    if (!dialog || dialog.dataset.busy) return;
    const hol = state.holidays, card = dialog.querySelector('.pst-hol');
    dialog.dataset.busy = '1';
    if (card) card.classList.add('is-busy');
    let ok = false;
    try {
      const response = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'The holidays could not be changed.');
      if (Array.isArray(data.holidays)) hol.list = data.holidays;
      Object.assign(hol, { open: false, draft: null, armed: '', moving: false, move: null, ann: null, undo: '', message: typeof done === 'function' ? done(data) : done, tone: 'ok' });
      ok = true;
    } catch (error) { Object.assign(hol, { armed: '', undo: '', message: (error.message || 'The holidays could not be changed.').replace(/\.?$/, '.'), tone: 'error' }); }
    if (!dialog) return;
    delete dialog.dataset.busy;
    drawHolidays();
    // a holiday just added or moved slides into the list; the message comes in with its tick
    const landed = method === 'POST' && body ? body.to || body.date : '';
    if (ok) { holMotion(landed ? dialog.querySelector(`.pst-hol-list > li[data-date="${landed}"]`) : null, 'is-new', 2200); holMotion(dialog.querySelector('.pst-hol-msg'), 'is-entering', 900); }
    // each row's pay and attendance follow the new list at once
    if (ok && dialog.dataset.view === 'list') { if (state.tab === 'auto') loadLive(); else loadManualFigs(); }
  }
  function saveHoliday() {
    if (!dialog || dialog.dataset.busy) return;
    const hol = state.holidays, value = (name) => (dialog.querySelector(name) || {}).value || '';
    const date = value('[data-pst-hol-date]'), until = value('[data-pst-hol-until]'), name = String(value('[data-pst-hol-name]')).replace(/\s+/g, ' ').trim(), type = value('[name="pst_hol_type"]:checked') === 'regular' ? 'regular' : 'special';
    hol.draft = { date, until, name, type };
    const dateOk = YMD.test(date), several = dateOk && YMD.test(until) && until !== date, weekend = dateOk && !several && !officeDay(date);
    const days = several && until > date ? rangeDays(date, until) : [];
    const bad = !dateOk ? 'Choose the date of the holiday.'
      : until && !YMD.test(until) ? 'Choose the last day, or leave it empty for one day.' : several && until < date ? 'Choose a last day on or after the first one.'
      : several && (Date.parse(until + 'T00:00:00Z') - Date.parse(date + 'T00:00:00Z')) / 86400000 >= 31 ? 'A holiday of several days can be 31 days long at most.'
      : several && !days.length ? 'No office day in those dates is free to be a holiday.'
      : weekend ? `${new Date(date + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long' })} is not an office day — no work, so it is not a holiday here. Choose a weekday.` : !name ? 'Give the holiday a name.' : '';
    if (bad) { Object.assign(hol, { message: bad, tone: 'error' }); drawHolidays(); const at = dialog.querySelector(!dateOk || weekend ? '[data-pst-hol-date]' : /last day|31 days|office day/.test(bad) ? '[data-pst-hol-until]' : '[data-pst-hol-name]'); if (at) at.focus({ preventScroll: true }); return; }
    changeHoliday('POST', '/api/holidays', { ...(several ? { date, until, name, type } : { date, name, type }), ...annBody() }, (data) => {
      const added = Array.isArray(data.added_days) ? data.added_days : [date];
      return (added.length > 1 ? `Added. ${name}: ${added.length} days, ${holDay(added[0])} – ${holDay(added[added.length - 1])}, are holidays now: attendance and payslips follow them.` : `Added. ${holDay(added[0])} is a holiday now: attendance and payslips follow it.`) + annSaid(data);
    });
  }
  function saveMove() {
    if (!dialog || dialog.dataset.busy) return;
    const hol = state.holidays, value = (name) => (dialog.querySelector(name) || {}).value || '';
    const date = value('[data-pst-move-pick]'), to = value('[data-pst-move-to]'), tick = dialog.querySelector('[data-pst-move-together]');
    const h = hol.list.find((x) => x.date === date), block = h && Array.isArray(h.block) && h.block.length > 1 && (!tick || tick.checked) ? h.block : null;
    hol.move = readMove();
    const ann = annBody();
    const toOk = YMD.test(to), there = toOk && hol.list.find((x) => x.date === to);
    const places = block && toOk ? placesFor(block, to) : null;
    const far = h && toOk && (block ? block.some((day, i) => Math.abs(Date.parse(places[i] + 'T00:00:00Z') - Date.parse(day + 'T00:00:00Z')) > MOVE_DAYS * 86400000) : Math.abs(Date.parse(to + 'T00:00:00Z') - Date.parse(date + 'T00:00:00Z')) > MOVE_DAYS * 86400000);
    const bad = !h ? 'Choose the holiday to move.' : !toOk ? 'Choose the new date of the holiday.' : to === date ? 'The holiday is on that day already. Choose another date.'
      : !officeDay(to) ? `${new Date(to + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long' })} is not an office day. Choose a weekday.`
      : there ? `That day is already a holiday: ${there.name}.` : far ? 'A holiday can be moved up to three months before or after its own date.' : '';
    if (bad) { Object.assign(hol, { message: bad, tone: 'error' }); drawHolidays(); const at = dialog.querySelector(h ? '[data-pst-move-to]' : '[data-pst-move-pick]'); if (at) at.focus({ preventScroll: true }); return; }
    if (block) changeHoliday('POST', '/api/holidays/' + encodeURIComponent(date) + '/move', { to, together: true, ...ann }, (data) => { const moved = Array.isArray(data.moved) ? data.moved : []; return `Moved. ${moved.length} holidays are on ${moved.map((m) => holDay(m.to)).join(', ')} now; their own dates are ordinary days.` + annSaid(data); });
    else changeHoliday('POST', '/api/holidays/' + encodeURIComponent(date) + '/move', { to, ...ann }, (data) => `Moved. ${h.name} is on ${holDay(to)} now; ${holDay(date)} is an ordinary workday.` + annSaid(data));
  }

  // ---- Automatic | Manual (owner asked 2026-10-12: "can you do here separated the automatic and the manual creation of
  // the payslips?" - chosen: two tabs). Automatic: the switch, what happens next, who waits for HR, and each employee's
  // pay setup, as before. Manual: choose a payroll, see every employee with whether that payslip is made, and "Create"
  // beside each one - the payslip opens in the editor, filled in from the pay setup and attendance, for HR to check
  // and save. Closing the payslip comes back to this list.
  const PEN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';
  const monthWord = (month) => { const d = new Date(String(month) + '-01T00:00:00Z'); return isNaN(d) ? String(month) : d.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', year: 'numeric' }); };
  function tabsHtml() {
    const on = !!(state.auto && state.auto.enabled);
    const tab = (key, icon, title, hint, chip) => `<button type="button" role="tab" class="pst-tab" data-pst-tab="${key}" aria-selected="${state.tab === key}" tabindex="${state.tab === key ? 0 : -1}"><i aria-hidden="true">${icon}</i><span><b>${title}${chip || ''}</b><small>${hint}</small></span></button>`;
    return `<div class="pst-tabs" role="tablist" aria-label="How payslips are created" data-at="${state.tab}"><span class="pst-tabs-glider" aria-hidden="true"></span>${tab('auto', BOLT, 'Automatic', 'Made by the system', state.auto ? `<em data-state="${on ? 'on' : 'off'}">${on ? 'On' : 'Off'}</em>` : '')}${tab('manual', PEN, 'Manual', 'Made by an admin, one at a time')}</div>`;
  }
  // the payrolls a payslip can be made for by hand: those whose cutoff has begun, the latest first
  function payrollChoices() {
    const today = todayYmd(), [year, month] = today.split('-').map(Number), out = [];
    for (let back = -1; back <= 3; back += 1) {
      const first = new Date(Date.UTC(year, month - 1 - back, 1)), name = `${first.getUTCFullYear()}-${String(first.getUTCMonth() + 1).padStart(2, '0')}`, parts = scheduleOf(name) || [];
      for (const i of [1, 0]) {
        const part = parts[i], start = part ? isoOf(part.payStart || part.start) : '', end = part ? isoOf(part.end) : '';
        if (start && end && start <= today && out.length < 6) out.push({ month: name, period: i + 1, start, end, open: end >= today });
      }
    }
    return out;
  }
  // everyone's payslips, for the Manual tab (asked once per opening of the window)
  function loadManual() {
    const man = state.manual, turn = (man.turn += 1), people = state.employees.slice();
    // (in one request; it was one per employee until 2026-10-19. Only the months of the payrolls offered here - three months
    // back at most, payrollChoices - every payslip ever made came until 2026-10-21)
    const [year, month] = todayYmd().split('-').map(Number), first = new Date(Date.UTC(year, month - 4, 1));
    const from = `${first.getUTCFullYear()}-${String(first.getUTCMonth() + 1).padStart(2, '0')}`;
    fetch('/api/payslips?employee_id=all&from=' + from, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : Promise.reject(new Error('unavailable')))).catch(() => null)
      .then((all) => {
        if (man.turn !== turn) return;
        man.slips = new Map(people.map((emp) => [String(emp.id), Array.isArray(all) ? all.filter((p) => String(p.employee_id) === String(emp.id)) : null]));
        fillManual();
        if (dialog && dialog.dataset.view === 'list' && state.tab === 'manual') loadManualFigs();
      });
  }
  // The payslips (or the figures of the chosen payroll) have arrived while the Manual tab is showing: each row's pay,
  // attendance and button are filled in where they are. Nothing is drawn again and no motion is restarted (drawing the tab a second time is what made it blink on the
  // first click). Only when the rows on screen are not the ones the tab would draw now is its inside drawn afresh.
  function fillManual() {
    const panel = dialog && dialog.dataset.view === 'list' && state.tab === 'manual' ? dialog.querySelector('.pst-panel[data-panel="manual"]') : null;
    if (!panel) return;
    const fresh = document.createElement('div');
    fresh.innerHTML = manualHtml();
    const rows = [...panel.querySelectorAll('.pst-man-row')], next = [...fresh.querySelectorAll('.pst-man-row')];
    if (rows.length && rows.length === next.length && rows.every((row, i) => row.dataset.emp === next[i].dataset.emp)) {
      rows.forEach((row, i) => {
        const line = row.querySelector('.pst-row'), now = next[i].querySelector('.pst-row');
        row.dataset.state = next[i].dataset.state;
        // (only what reads differently is touched: the rest of the line stays as it is, with its motion)
        for (const part of ['[data-pst-man-live]', '.pst-sum']) { const old = line.querySelector(part), fresh = now.querySelector(part); if (old.innerHTML !== fresh.innerHTML) { old.innerHTML = fresh.innerHTML; if (Date.now() < (state.manual.fadeUntil || 0)) enter(old, 'translateY(3px)', 240); } }
        // (a button that had the focus hands it to the one that takes its place - Create becoming View)
        if (line.lastElementChild.outerHTML !== now.lastElementChild.outerHTML) { const had = line.lastElementChild.contains(document.activeElement); line.lastElementChild.replaceWith(now.lastElementChild); const b = had ? (line.lastElementChild.matches('button') ? line.lastElementChild : line.lastElementChild.querySelector('button')) : null; if (b) b.focus({ preventScroll: true }); }
      });
      const count = panel.querySelector('.pst-progress-wrap'), counted = fresh.querySelector('.pst-progress-wrap');
      if (count && counted && count.outerHTML !== counted.outerHTML) count.replaceWith(counted); // (the same count is left as it is, with its motion)
      const waiting = panel.querySelector('.pst-loading');
      if (waiting) waiting.remove();
      return;
    }
    const at = document.activeElement, typing = !!at && !!at.matches && at.matches('[data-pst-search]') && panel.contains(at), caret = typing ? at.selectionStart : 0;
    // (only the Manual part: the Late deduction card above it stays as it is)
    const part = panel.querySelector('.pst-manual');
    if (part && fresh.firstElementChild) part.replaceWith(fresh.firstElementChild); else panel.innerHTML = fresh.innerHTML;
    if (typing) { const again = panel.querySelector('[data-pst-search]'); if (again) { again.focus({ preventScroll: true }); try { again.setSelectionRange(caret, caret); } catch { /* no caret on a search box in some browsers */ } } }
  }
  function manualHtml() {
    const man = state.manual, choices = payrollChoices();
    let chosen = choices.find((c) => c.month === man.month && c.period === man.period);
    if (!chosen) { const now = currentPayroll(); chosen = choices.find((c) => c.month === now.month && c.period === now.period) || choices[0] || null; if (chosen) { man.month = chosen.month; man.period = chosen.period; } }
    // (the payroll to work on, beside Search - owner asked 2026-10-20; the heading over it and the cutoff line removed)
    const pick = chosen ? `<label class="pst-man-pick"><span class="visually-hidden">Payroll</span><select data-pst-payroll aria-label="Which payroll">${choices.map((c) => `<option value="${c.month}|${c.period}"${c === chosen ? ' selected' : ''}>${esc(`${PAYROLLS[c.period - 1]} payroll · ${monthWord(c.month)}`)}</option>`).join('')}</select></label>` : '';
    if (!chosen) return `<section class="pst-manual" aria-label="Manual"><p class="pst-empty">No payroll’s cutoff has begun yet.</p></section>`;
    // what the automatic payroll did with this payroll: who it made a payslip for, who it left to HR and why
    const run = state.auto && Array.isArray(state.auto.payrolls) ? state.auto.payrolls.find((p) => p.month === chosen.month && Number(p.period) === chosen.period) : null;
    const byItself = new Set(run ? run.created.map((row) => String(row.employee_id)) : []), waits = new Map(run ? run.waiting.map((row) => [String(row.employee_id), row]) : []);
    // an employee's payslip for the chosen payroll: the payslip, null (none), or undefined (their payslips did not load)
    const slipOf = manSlipOf;
    const query = state.query.trim().toLowerCase();
    const shown = state.employees.filter((emp) => !query || `${nameOf(emp)} ${emp.position || ''}`.toLowerCase().includes(query));
    const total = state.employees.length, made = man.slips ? state.employees.filter((emp) => slipOf(emp)).length : 0;
    // One employee's line: a row of the Automatic table - who, the daily rate over what is set up, the pay and the
    // attendance of the chosen payroll - with how the payslip stands under the amount and the line's one button at the end.
    const NONE = '<span class="pst-man-none"></span>';
    const row = (emp) => {
      const id = String(emp.id), name = esc(nameOf(emp)), slip = slipOf(emp), setup = state.setups.get(id) || null, rate = num(emp.salary_per_day), ready = !!setup && rate > 0, wait = waits.get(id);
      let kind = 'none', cells = '', action = `<button type="button" class="pst-man-btn is-main" data-pst-slip="${esc(id)}" aria-label="Create ${name}’s payslip">Create</button>`;
      if (slip) {
        kind = 'made';
        cells = window.PayslipPreview ? figureHtml({ kind: 'made', net: window.PayslipPreview.net(slip), word: slipWord(slip) }, byItself.has(id) ? { word: 'made automatically' } : null) : `<small class="pst-att"><i>${esc(slipWord(slip))}</i></small>`;
        action = `<button type="button" class="pst-man-btn" data-pst-slip="${esc(id)}" aria-label="View ${name}’s payslip">View</button>`;
      } else if (slip === undefined && !man.slips) { kind = 'wait'; cells = '<small class="pst-att is-wait">Checking…</small>'; action = NONE; } // (their payslips are still being read: filled in where it is, by fillManual)
      else if (slip === undefined) { kind = 'unknown'; cells = '<small class="pst-att is-wait">Their payslips could not be loaded</small>'; action = NONE; }
      else if (!ready) { kind = 'todo'; action = `<button type="button" class="pst-man-btn" data-pst-open="${esc(id)}" aria-label="Set up ${name}’s pay">Set up</button>`; }
      else {
        // not made yet: what it would hold if it were made now - and why the automatic payroll left it to HR, when it did
        // (not "Take-home pay is N% lower / higher than ..." - payroll-check.js's pay_change - owner 2026-11-13, a picture of
        // it: "removed this on the manual in the pay set up"; chose "Only the take-home comparison"; the other reasons stay)
        const hold = wait ? wait.reasons.filter((reason) => reason.code !== 'pay_change').map((reason) => `<u data-k="hold" title="Why the automatic payroll left this payslip to you">${esc(reason.text)}</u>`).join(' ') : '';
        cells = window.PayslipPreview ? figureHtml(manFigOf(emp), { kind: 'todo', word: 'not made yet', more: hold }) : hold ? `<small class="pst-att">${hold}</small>` : '';
      }
      // (phones - owner, 2026-10-29: "Status cards + progress": the amount's label, inside its box so it is redrawn with it)
      const label = kind === 'made' ? 'Take-home' : kind === 'none' ? (chosen.open ? 'Pay so far' : 'Take-home') : '';
      return `<li class="pst-man-row" data-state="${kind}" data-emp="${esc(id)}"><div class="pst-row" data-state="${ready ? 'ready' : 'todo'}">${avatarOf(emp)}`
        + `<span class="pst-who"><b>${name}</b><small>${esc(emp.position || 'No position')}</small></span>`
        + `<span class="pst-live" data-pst-man-live>${label ? `<small class="pst-live-label" data-phone>${label}</small>` : ''}${cells}</span>`
        + `<span class="pst-rate">${rate > 0 ? `<b>${esc(money(rate))}</b><small>a day</small>` : '<b class="is-missing">No rate</b>'}</span>`
        + `<span class="pst-sum"><small${customTip(setup)}>${setup ? esc(summaryOf(setup)) : 'Set up their pay first'}</small>${kind === 'todo' ? `<em data-state="todo">${setup ? 'No daily rate' : 'Not set up'}</em>` : ''}</span>`
        + `${action}</div></li>`;
    };
    const all = !!man.slips && total > 0 && made === total;
    return `<section class="pst-manual" aria-label="Manual">`
      // (phones: a bar under the count, in its box - it follows as payslips are made)
      + `<div class="pst-tools"><div class="pst-progress-wrap" data-all="true"><h4 class="pst-list-title">Employees</h4>${man.slips ? `<p class="pst-count" data-made="${all}">${all ? `All <b>${total}</b> made` : `<b>${made}</b> of ${total} made`}</p>` : ''}`
      + `${man.slips && total ? `<span class="pst-count-bar" data-phone aria-hidden="true"><i style="width:${Math.round(made / total * 100)}%"></i></span>` : ''}</div>${pick}`
      + `<label class="pst-search"><span class="visually-hidden">Search employees</span><input type="search" placeholder="Search" value="${esc(state.query)}" data-pst-search></label></div>`
      + (!man.slips ? '<p class="pst-loading visually-hidden" role="status">Loading the payslips…</p>' : '')
      + (shown.length ? `<ul class="pst-man-list"><li class="pst-cols-head" aria-hidden="true"><span>Employee</span><span>Daily rate</span><span>${chosen.open ? 'Pay so far' : 'Take-home pay'}</span><span>Attendance this cutoff</span><span>Payslip</span></li>${shown.map(row).join('')}</ul>` : `<p class="pst-empty">${total ? 'No employee matches that search.' : 'No employees yet.'}</p>`)
      + '</section>';
  }
  // by hand, from the Manual tab: this window steps aside for that payslip and comes back when the payslip is closed
  // (Manual: the payslip opens on top of this window, which stays behind it as for a row of the Automatic tab - owner
  // asked 2026-10-16; closing the payslip shows this window again, its list read again and the focus on that button)
  function openFromManual(emp) {
    const { month, period } = state.manual;
    if (!month || typeof window.openPayslipEditor !== 'function') return;
    const before = new Set(document.querySelectorAll('dialog.payslip-editor-dialog'));
    Promise.resolve(window.openPayslipEditor(emp.id, nameOf(emp), month, period, { alone: true })).catch(() => {}); // (Manual is one payslip at a time: no "Apply to others" there)
    if (dialog) dialog.querySelectorAll('.is-pressed').forEach((el) => el.classList.remove('is-pressed'));
    const editor = [...document.querySelectorAll('dialog.payslip-editor-dialog')].find((d) => !before.has(d));
    if (!editor) return;
    // (as an Automatic row opens its form - owner asked 2026-10-16: the page only darkened, not blurred, and the same
    // smooth motion: this window steps aside as the payslip slides in, and comes back as it slides out - pay-setup-list.css)
    // (the payslip's window starts where this one is and grows to its own size, as this window grows to an employee's
    // form; closing, it shrinks back into this window, whose list then slides in as "All employees" brings it back)
    const a = dialog.getBoundingClientRect(), b = editor.getBoundingClientRect(), px = (n) => `${Math.max(0, Math.round(n))}px`;
    editor.style.setProperty('--pst-from', `inset(${px(a.top - b.top)} ${px(b.right - a.right)} ${px(b.bottom - a.bottom)} ${px(a.left - b.left)} round 24px)`);
    editor.classList.add('is-over-setup');
    dialog.classList.add('is-under');
    const comeBack = () => { if (dialog) dialog.classList.remove('is-under'); };
    const closing = new MutationObserver(() => { if (editor.classList.contains('payslip-closing')) { closing.disconnect(); comeBack(); } });
    closing.observe(editor, { attributes: true, attributeFilter: ['class'] });
    editor.addEventListener('close', () => {
      closing.disconnect();
      comeBack();
      if (!dialog || !dialog.open) return;
      enter(dialog.querySelector('.pst-panel'), 'translateX(-22px)', 300);
      loadManual();
      const again = dialog.querySelector(`.pst-man-row[data-emp="${String(emp.id).replace(/"/g, '')}"] .pst-man-btn`);
      if (again) again.focus({ preventScroll: true });
    }, { once: true });
  }
  // the payslip that was just opened: once it is closed, this window opens again (on the tab it was left on)
  function backAfterEditor() {
    const editor = [...document.querySelectorAll('dialog.payslip-editor-dialog')].pop();
    if (editor) editor.addEventListener('close', () => setTimeout(() => { if (!dialog && !document.querySelector('dialog.payslip-editor-dialog[open]')) open(); }, 0), { once: true });
  }

  // ---- Live (owner asked 2026-10-12: "every time the admin check the automatic the payroll realtime based on the
  // attendance, late, etc of the employee"). On the Automatic tab each employee who is set up shows what their payslip
  // of the payroll being worked on now would hold if it were made this minute - worked out by the payslip preview
  // itself (payslips.js) from their saved pay setup and that cutoff's attendance, so it is the same figure the
  // payslip will carry: the take-home so far, the days counted, late and absences. A payslip already made shows as
  // made. Read again each time the tab is shown, after "Check now", and every minute while the tab stays open.
  const isReadyEmp = (emp) => state.setups.has(String(emp.id)) && num(emp.salary_per_day) > 0;
  const minutesText = (minutes) => (minutes >= 60 ? `${Math.floor(minutes / 60)} hr${minutes % 60 ? ` ${minutes % 60} min` : ''}` : `${minutes} min`);
  const dayCount = (n) => `${n} ${n === 1 ? 'day' : 'days'}`;
  // An employee's figures as the two cells of their row: the amount with its word, and the attendance chips.
  // as (the Manual tab): { kind, word } say under the amount how the payslip stands; more = chips after the attendance
  function figureHtml(info, as) {
    const more = as && as.more ? ' ' + as.more : '';
    if (!info) return '<small class="pst-att is-wait">Checking attendance…</small>';
    if (info.kind === 'error') return `<small class="pst-att is-wait">Could not be checked${more}</small>`;
    const amount = `<b${info.net < 0 ? ' class="is-neg"' : ''}>${esc(money(info.net))}</b>`;
    const pay = (kind, word, own) => `<span class="pst-pay">${amount}<em data-kind="${!own && as && as.kind ? as.kind : kind}">${!own && as && as.word ? as.word : word}</em></span>`;
    if (info.kind === 'made') return `${pay('made', 'payslip made')} <small class="pst-att"><i>${esc(info.word)}</i></small>`;
    // (no day is counted yet: the amount is the whole cutoff's, and says so on both tabs)
    if (info.kind === 'planned') return `${pay('planned', 'whole cutoff', true)} <small class="pst-att"><i>No day counted yet${info.start ? ' · starts ' + esc(shortOf(info.start)) : ''}</i>${more}</small>`;
    // (never present: nothing from the pay setup is on the payslip - no deductions, no allowances - so it is ₱0.00, not less)
    const off = info.off ? ' <u data-k="off" title="Not present on any day of this cutoff: nothing from the pay setup is on this payslip, so nothing is deducted">no day worked yet</u>' : '';
    const marks = [info.late ? `<u data-k="late">${info.late} late${info.lateMin ? ` (${esc(minutesText(info.lateMin))})` : ''}</u>` : '', info.absent ? `<u data-k="absent">${info.absent} absent</u>` : '', info.leave ? `<u data-k="leave">${info.leave} on leave</u>` : '',
      // (a holiday that has come: a paid day off, named in the chip's tip)
      info.holidays && info.holidays.length ? `<u data-k="holiday" title="${esc(info.holidays.map((h) => `${dayOf(h.date)} — ${h.name}`).join('\n'))}">${info.holidays.length} ${info.holidays.length === 1 ? 'holiday' : 'holidays'}</u>` : ''].filter(Boolean);
    return `${pay(info.kind, info.kind === 'open' ? 'so far' : 'cutoff over')} `
      + `<small class="pst-att"><i style="--d:${info.kind === 'open' && info.daysFull ? Math.min(1, info.days / info.daysFull).toFixed(3) : 1}" title="${info.kind === 'open' ? `${info.days} of this cutoff’s ${dayCount(info.daysFull)} are counted so far` : `All ${dayCount(info.days)} of this cutoff are counted`}">${info.kind === 'open' ? `Day ${info.days} of ${info.daysFull}` : `All ${dayCount(info.days)}`}</i> ${marks.length ? marks.join(' ') : '<u data-k="ok">no late or absence</u>'}${off}${more}</small>`;
  }
  // (phones - owner, 2026-10-29: the list as the Manual tab's cards: the amount's label, drawn with it so each refresh keeps it)
  function liveInner(emp) { const fig = state.live.rows.get(String(emp.id)); return (fig && fig.kind !== 'error' ? `<small class="pst-live-label" data-phone>${fig.kind === 'open' ? 'Pay so far' : 'Take-home'}</small>` : '') + figureHtml(fig); }
  // how a payslip that is made stands, in a word or two
  const slipWord = (slip) => (slip.attendance_detail && slip.attendance_detail.open === true ? 'not final yet · follows attendance' : slip.attendance_detail && slip.attendance_detail.stale ? 'changed since it was made · needs a look' : slip.signature_state === 'signed' ? 'signed' : slip.signature_state === 'changed' ? 'to sign again' : 'waiting for signature');
  const getJson = (url) => fetch(url, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : Promise.reject(new Error('unavailable'))));
  // what one employee's payslip of a payroll would hold if it were made now: their saved pay setup and that cutoff's
  // attendance (det: the attendance check), through the payslip preview
  const figureFrom = (emp, which, det) => {
    if (!det || typeof det !== 'object' || !det.deductions || typeof det.deductions !== 'object') throw new Error('no attendance');
    ['absent', 'late', 'undertime', 'leave'].forEach((key) => { if (!det[key] || typeof det[key] !== 'object') det[key] = {}; });
    const out = window.PayslipPreview.fromSetup({ emp, month: which.month, period: which.period, setup: state.setups.get(String(emp.id)), rate: num(emp.salary_per_day), det, dates: state.dates });
    if (out.reason) throw new Error('no rate');
    return { kind: out.state, net: out.net, off: out.off === true, days: out.days, daysFull: out.daysFull, start: out.start, late: num(det.late.count), lateMin: num(det.late.minutes), absent: num(det.absent.days), leave: num(det.leave.days),
      holidays: (Array.isArray(det.holidays) ? det.holidays : []).filter((h) => h && h.date && !h.upcoming).map((h) => ({ date: h.date, name: h.name || 'Holiday' })) };
  };
  // everyone's attendance check of a payroll in one answer, { employee id: check } (2026-10-22, a test with 1000 employees:
  // one request per employee - two with the payslips - never finished), and each employee's figure from it
  const detectAll = (which) => getJson(`/api/payslips/detect?employee_id=all&month=${encodeURIComponent(which.month)}&period=${which.period}`).then((data) => (data && data.employees) || {});
  const figuresFor = (people, which, dets) => new Map(people.map((emp) => { let fig; try { fig = figureFrom(emp, which, dets[emp.id]); } catch (error) { fig = { kind: 'error' }; } return [String(emp.id), fig]; }));
  const allError = (people) => new Map(people.map((emp) => [String(emp.id), { kind: 'error' }]));
  // ---- the same figures on the Manual tab (owner asked 2026-10-12: "the manual is just like the same on the automated"),
  // for the payroll chosen there: an employee whose payslip is made shows that payslip; one who has none yet shows what
  // it would hold if it were made now. While the chosen payroll is the one Automatic is showing, its figures are used
  // until Manual's own have been read.
  const manSlipOf = (emp) => { const man = state.manual, list = man.slips ? man.slips.get(String(emp.id)) : null; return Array.isArray(list) ? list.find((slip) => slip.month === man.month && Number(slip.period) === man.period) || null : undefined; };
  const manFigOf = (emp) => {
    const man = state.manual, id = String(emp.id);
    if (man.figKey === man.month + '|' + man.period && man.figs.has(id)) return man.figs.get(id);
    const live = state.live.month === man.month && state.live.period === man.period ? state.live.rows.get(id) : null;
    return live && live.kind !== 'made' && live.kind !== 'error' ? live : undefined;
  };
  function loadManualFigs() {
    const man = state.manual;
    if (!dialog || !window.PayslipPreview || !man.slips || !man.month) return;
    const key = man.month + '|' + man.period, turn = (man.figTurn += 1), which = { month: man.month, period: man.period };
    if (man.figKey !== key) { man.figKey = key; man.figs = new Map(); }
    const people = state.employees.filter((emp) => isReadyEmp(emp) && manSlipOf(emp) === null);
    (people.length ? detectAll(which) : Promise.resolve({})).then((dets) => figuresFor(people, which, dets), () => allError(people)).then((figs) => {
      if (man.figTurn !== turn || man.figKey !== key) return;
      figs.forEach((fig, id) => man.figs.set(id, fig));
      fillManual();
    });
  }
  // the line over the list: which payroll the live figures are for, and when they were last read
  function liveHead() {
    if (!window.PayslipPreview || !state.employees.some(isReadyEmp)) return '';
    const now = currentPayroll(), part = (scheduleOf(now.month) || [])[now.period - 1], start = part ? isoOf(part.payStart || part.start) : '', end = part ? isoOf(part.end) : '';
    return `<p class="pst-live-line" data-pst-live-head><i aria-hidden="true"></i><b>Live</b><span><strong class="pst-live-pay" data-half="${now.period}">${PAYROLLS[now.period - 1]} payroll · ${esc(monthWord(now.month))}</strong>${start && end ? `<span class="pst-live-sep"> · </span><span class="pst-live-cut"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4.5" width="18" height="16.5" rx="3"/><path d="M8 2.5v4M16 2.5v4M3 10h18"/></svg>cutoff <b>${esc(shortOf(start))} – ${esc(shortOf(end))}</b></span>` : ''}</span>`
      + `<em data-pst-live-at>${state.live.at ? 'updated ' + esc(new Date(state.live.at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })) : 'checking…'}</em></p>`;
  }
  function paintLive() {
    if (!dialog || dialog.dataset.view !== 'list') return;
    const byId = new Map(state.employees.map((e) => [String(e.id), e]));
    dialog.querySelectorAll('[data-pst-live]').forEach((cell) => { const emp = byId.get(cell.dataset.pstLive); if (emp && isReadyEmp(emp)) cell.innerHTML = liveInner(emp); });
    const at = dialog.querySelector('[data-pst-live-at]');
    if (at && state.live.at) at.textContent = 'updated ' + new Date(state.live.at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  }
  function loadLive() {
    if (!dialog || !window.PayslipPreview) return;
    const live = state.live, turn = (live.turn += 1), now = currentPayroll(), people = state.employees.filter(isReadyEmp);
    if (live.month !== now.month || live.period !== now.period) { live.month = now.month; live.period = now.period; live.rows = new Map(); live.at = 0; }
    // (everyone in two requests: this payroll's payslips, and the attendance check of all - figuresFor above)
    const [year, month] = now.month.split('-').map(Number), after = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 7);
    Promise.all([
      people.length ? getJson(`/api/payslips?employee_id=all&from=${now.month}&before=${after}`) : [],
      people.length ? detectAll(now) : {}
    ]).then(([slips, dets]) => {
      const saved = new Map();
      (Array.isArray(slips) ? slips : []).forEach((slip) => { if (slip.month === now.month && Number(slip.period) === now.period) saved.set(String(slip.employee_id), slip); });
      const figs = figuresFor(people.filter((emp) => !saved.has(String(emp.id))), now, dets);
      return new Map(people.map((emp) => {
        const id = String(emp.id), slip = saved.get(id);
        if (!slip) return [id, figs.get(id)];
        try { return [id, { kind: 'made', net: window.PayslipPreview.net(slip), word: slipWord(slip) }]; } catch (error) { return [id, { kind: 'error' }]; }
      }));
    }, () => allError(people)).then((rows) => {
      if (live.turn !== turn) return;
      rows.forEach((row, id) => live.rows.set(id, row));
      live.at = Date.now();
      paintLive();
    });
  }

  function listHtml() {
    const query = state.query.trim().toLowerCase();
    const isReady = (emp) => state.setups.has(String(emp.id)) && num(emp.salary_per_day) > 0;
    // those still to set up come first, so what is left to do is at the top
    const shown = state.employees.filter((emp) => !query || `${nameOf(emp)} ${emp.position || ''}`.toLowerCase().includes(query)).sort((a, b) => Number(isReady(a)) - Number(isReady(b)));
    const done = state.employees.filter(isReady).length, total = state.employees.length;
    const row = (emp) => {
      const setup = state.setups.get(String(emp.id)) || null, rate = num(emp.salary_per_day);
      const ready = !!setup && rate > 0;
      const status = ready ? 'Set up' : setup ? 'No daily rate' : 'Not set up';
      // one line per employee: who, the daily rate, what is set up — a tick when it is, a word when it is not
      return `<li><button type="button" class="pst-row${String(emp.id) === String(state.savedId) ? ' is-saved' : ''}" data-pst-open="${esc(emp.id)}" data-state="${ready ? 'ready' : 'todo'}">`
        + avatarOf(emp)
        + `<span class="pst-who"><b>${esc(nameOf(emp))}</b><small>${esc(emp.position || 'No position')}</small></span>`
        + `<span class="pst-live" data-pst-live="${esc(emp.id)}">${ready && window.PayslipPreview ? liveInner(emp) : ''}</span>`
        + `<span class="pst-rate">${rate > 0 ? `<b>${esc(money(rate))}</b><small>a day</small>` : '<b class="is-missing">No rate</b>'}</span>`
        + `<span class="pst-sum"><small${customTip(setup)}>${setup ? esc(summaryOf(setup)) : 'Tap to set up'}</small><em data-state="${ready ? 'ready' : 'todo'}">${status}</em></span>`
        + '<span class="pst-chevron" aria-hidden="true">›</span></button></li>';
    };
    const todo = shown.filter((emp) => !isReady(emp)), ready = shown.filter(isReady);
    // the two headings only when there are both kinds: with everyone set up (or nobody) the list needs none
    const both = todo.length > 0 && ready.length > 0;
    const group = (title, list) => (list.length ? `${both ? `<li class="pst-list-head" aria-hidden="true">${title} · ${list.length}</li>` : ''}${list.map(row).join('')}` : '');
    const saved = state.savedId != null ? state.employees.find((emp) => String(emp.id) === String(state.savedId)) : null;
    const all = total > 0 && done === total;
    const savedNote = saved ? `<p class="pst-saved-note" role="status"><span aria-hidden="true">✓</span> Saved. ${esc(nameOf(saved))}’s pay setup is used from the next payroll on.</p>` : '';
    if (state.tab === 'manual') return savedNote + tabsHtml() + `<div class="pst-panel" data-panel="manual">${lateHtml()}${wsHtml()}${manualHtml()}</div>`;
    const live = liveHead();
    const colsHead = `<li class="pst-cols-head" aria-hidden="true"><span>Employee</span><span>Daily rate</span><span>${live ? 'Pay so far' : ''}</span><span>${live ? 'Attendance this cutoff' : ''}</span></li>`;
    return savedNote + tabsHtml() + '<div class="pst-panel" data-panel="auto">'
      // (the two status cards side by side on a computer: pay-setup-list.css - owner asked 2026-10-16)
      + '<div class="pst-overview">' + autoHtml() + lateHtml() + wsHtml() + holidaysHtml() + '</div>'
      + `<div class="pst-tools"><div class="pst-progress-wrap" data-all="${all}"><h4 class="pst-list-title">Employees</h4><p class="pst-count">${all ? `All <b>${total}</b> set up` : `<b>${done}</b> of ${total} set up`}</p><span class="pst-progress" aria-hidden="true"><i style="width:${total ? Math.round(done / total * 100) : 0}%"></i></span></div>`
      + `<label class="pst-search"><span class="visually-hidden">Search employees</span><input type="search" placeholder="Search" value="${esc(state.query)}" data-pst-search></label></div>`
      + live
      + (shown.length ? `<ul class="pst-list">${colsHead}${group('To set up', todo)}${group('Set up', ready)}</ul>` : `<p class="pst-empty">${state.employees.length ? 'No employee matches that search.' : 'No employees yet.'}</p>`)
      // (nothing under the list: the "Pay so far ..." line and the "How pay setup works" guide were removed 2026-10-19,
      // owner's request)
      + '</div>';
  }

  function formHtml(emp) {
    const setup = state.setups.get(String(emp.id)) || null, rate = num(emp.salary_per_day);
    const input = (key, i, label) => `<span class="pst-money"><span aria-hidden="true">₱</span><input type="number" min="0" max="99999999" step="0.01" inputmode="decimal" placeholder="0.00" name="${key}_${i + 1}" value="${amountOf(setup, key, i) > 0 ? amountOf(setup, key, i).toFixed(2) : ''}" aria-label="${esc(label)}, ${PAYROLLS[i]} payroll"></span>`;
    const box = (key, i, label) => `<label class="pst-amount"><span class="pst-amount-label">${PAYROLLS[i]}</span>${input(key, i, label)}</label>`;
    // a contribution is one row of four boxes: for each payroll, the employee's share and then the company's
    const pair = (key, i, label) => `<div class="pst-pair"><b class="pst-pair-name">${PAYROLLS[i]} payroll</b>`
      + `<label class="pst-amount"><span class="pst-amount-label">Employee</span>${input(key, i, `${label}, employee’s share`)}</label>`
      + `<label class="pst-amount is-company"><span class="pst-amount-label">Company</span>${input(key + '_er', i, `${label}, company’s share`)}</label></div>`;
    const who = esc(firstName(emp));
    // a numbered heading, its title only (the sentence under each title was removed 2026-10-19, owner's request);
    // "Same on the 30th" fills each 30th box with the 15th's amount, so nothing is typed twice
    const head = (number, title, copy) => `<header><span class="pst-num" aria-hidden="true">${number}</span><div class="pst-head-text"><h4>${title}</h4></div>`
      + (copy !== undefined ? `<button type="button" class="pst-copy" data-pst-copy="${copy}" title="Fill each 30th payroll box with the amount of the 15th">Same on the 30th</button>` : '') + '</header>';
    const STEPS = ['add', 'gov', 'loans'];
    const groups = GROUPS.map(([title, , items], g) => {
      const shared = items === SHARES;
      // loans stay folded away until there is one (most employees have none)
      const folded = g === 2 && !items.some(([key]) => amountOf(setup, key, 0) > 0 || amountOf(setup, key, 1) > 0);
      return `<section class="pst-group${folded ? ' is-folded' : ''}" data-group="${g}" data-step="${STEPS[g]}">${head(g + 2, esc(title), g)}`
        + (g === 2 ? `<p class="pst-none">No loans or advances for ${who}. <button type="button" class="pst-link" data-pst-unfold>Add a loan or advance</button></p>` : '')
        + (shared ? `<div class="pst-cols is-shared" aria-hidden="true"><span></span>${PAYROLLS.map((name) => `<div class="pst-pair"><b>${name} payroll</b><em data-share="ee">Employee</em><em data-share="er">Company</em></div>`).join('')}</div>`
          : '<div class="pst-cols" aria-hidden="true"><span></span><b>15th payroll</b><b>30th payroll</b></div>')
        + items.map(([key, label]) => (shared ? `<div class="pst-item is-shared" data-item="${key}"><span class="pst-item-name">${esc(label)}</span>${pair(key, 0, label)}${pair(key, 1, label)}</div>`
          : `<div class="pst-item" data-item="${key}"><span class="pst-item-name">${esc(label)}</span>${box(key, 0, label)}${box(key, 1, label)}</div>`)).join('')
        + (shared ? '<p class="pst-company-note" hidden></p>' : '') + '</section>';
    }).join('');
    const custom = customOf(setup);
    const customGroup = `<section class="pst-group pst-custom-group" data-group="custom" data-step="custom">${head(5, 'Custom items', 'custom')}`
      + `<div class="pst-cols" aria-hidden="true"${custom.length ? '' : ' hidden'}><span></span><b>15th payroll</b><b>30th payroll</b></div>`
      + `<div class="pst-custom-list">${custom.map(customRow).join('')}</div>`
      + '<button type="button" class="pst-add" data-pst-add-custom><span aria-hidden="true">+</span><b>Add custom item</b></button></section>';
    // the steps, as buttons that jump to each part; a part with something typed gets a tick
    const steps = '<nav class="pst-steps" aria-label="Parts of the pay setup">' + [['rate', 'Daily rate'], ['add', 'Allowances'], ['gov', 'Contributions'], ['loans', 'Loans'], ['custom', 'Custom'], ['preview', 'Preview']]
      .map(([key, label], i) => `<button type="button" data-pst-step="${key}"><i aria-hidden="true">${i < 5 ? i + 1 : EYE}</i><span>${label}</span></button>`).join('') + '</nav>';
    return `<form class="pst-form" novalidate data-emp="${esc(emp.id)}">`
      + `<div class="pst-person">${avatarOf(emp)}<span class="pst-who"><b>${esc(nameOf(emp))}</b><small>${esc(emp.position || 'No position')}</small></span>`
      + `<small class="pst-last" data-state="${setup && setup.updated_at ? 'saved' : 'new'}">${setup && setup.updated_at ? 'Last saved ' + esc(new Date(setup.updated_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })) + (setup.updated_by_name ? ' by ' + esc(setup.updated_by_name) : '') : 'Not set up yet'}</small></div>`
      // (no line on top - "Type each amount once..." was removed 2026-10-19, owner's request)
      + steps
      + `<section class="pst-group pst-rate-group" data-step="rate">${head(1, 'Daily rate')}`
      + `<label class="pst-rate-box"><span class="pst-money is-big"><span aria-hidden="true">₱</span><input type="number" min="0.01" max="99999999.99" step="0.01" inputmode="decimal" placeholder="0.00" name="daily_rate" value="${rate > 0 ? rate.toFixed(2) : ''}" aria-label="Daily rate"><em aria-hidden="true">/day</em></span></label></section>`
      // (phones - owner, 2026-10-29: "separate the preview": Pay setup | Payslip preview, one side at a time - setSide)
      + '<div class="pst-side" role="tablist" aria-label="The pay setup or its payslip preview" data-phone data-at="setup">'
      + [['setup', 'Pay setup'], ['preview', 'Payslip preview']].map(([key, label]) => `<button type="button" role="tab" data-pst-side="${key}" aria-selected="${key === 'setup'}" tabindex="${key === 'setup' ? 0 : -1}">${label}</button>`).join('') + '</div>'
      + groups + customGroup
      + '<p class="pst-message" role="status"></p></form>';
  }

  const EYE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
  // the preview's frame: which payroll, a line about what is shown, the payslip, the take-home and what can be done with it
  function previewHtml() {
    return '<aside class="pst-preview" data-step="preview" data-state="quiet" aria-label="Payslip preview">'
      + '<header class="pst-pv-head"><div class="pst-pv-title"><h4>Payslip preview</h4><small data-pv-when></small></div>'
      // (Full view beside the 15th / 30th switch - owner asked 2026-10-19)
      + `<div class="pst-pv-tools"><div class="pst-pv-switch" role="group" aria-label="Which payroll to preview">${PAYROLLS.map((name, i) => `<button type="button" data-pv-period="${i + 1}" aria-pressed="false">${name}</button>`).join('')}</div>`
      + '<button type="button" class="pst-pv-btn pst-pv-full" data-pv-full hidden>Full view</button></div></header>'
      + '<p class="pst-pv-saved" data-pv-saved hidden></p>'
      + '<div class="pst-pv-doc ep-doc-host" data-pv-doc></div>'
      + '<footer class="pst-pv-foot" data-pv-foot hidden><button type="button" class="pst-pv-btn is-main" data-pv-make hidden>Create this payslip now</button></footer></aside>';
  }
  // the attendance of the previewed payroll (asked once per payroll, again on "Try again")
  function checkAttendance(again) {
    if (!pv || (pv.checks[pv.period] && !again)) return;
    const mine = pv, period = pv.period;
    pv.checks[period] = 'wait';
    fetch(`/api/payslips/detect?employee_id=${encodeURIComponent(pv.emp.id)}&month=${encodeURIComponent(pv.month)}&period=${period}`, { cache: 'no-store' })
      .then((response) => response.json().then((body) => { if (!response.ok) throw new Error(body.message || 'no answer'); return body; }))
      .then((det) => {
        if (!det || typeof det !== 'object' || !det.deductions || typeof det.deductions !== 'object') throw new Error('no attendance');
        ['absent', 'late', 'undertime', 'leave'].forEach((key) => { if (!det[key] || typeof det[key] !== 'object') det[key] = {}; });
        if (pv === mine) { pv.checks[period] = { det }; drawPreview(); }
      })
      .catch(() => { if (pv === mine) { pv.checks[period] = { error: true }; drawPreview(); } });
  }
  function startPreview(emp) {
    // (from the Manual tab the preview opens on the payroll chosen there: that is the payslip HR is about to make)
    const now = formFrom === 'manual' && state.manual.month ? { month: state.manual.month, period: state.manual.period } : currentPayroll(), id = encodeURIComponent(emp.id);
    const mine = pv = { emp, month: now.month, period: now.period, checks: {}, slips: null, dates: null };
    pvFull = null;
    // their saved payslips (one for this payroll keeps its amounts, whatever the setup says) and their pay dates
    fetch('/api/payslips?employee_id=' + id, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((rows) => { if (pv === mine && Array.isArray(rows)) { pv.slips = rows; drawPreview(); } }).catch(() => {});
    fetch('/api/payroll-dates?employee_id=' + id).then((r) => (r.ok ? r.json() : null)).then((rows) => { if (pv === mine && Array.isArray(rows)) { pv.dates = rows; drawPreview(); } }).catch(() => {});
    checkAttendance();
  }
  // drawn again on every change of the form: once per frame is enough
  function schedulePreview() { if (pvFrame) return; pvFrame = requestAnimationFrame(() => { pvFrame = 0; drawPreview(); }); }
  function drawPreview() {
    const box = dialog && dialog.querySelector('.pst-preview'), form = dialog && dialog.querySelector('.pst-form');
    if (!box || !form || !pv) return;
    const emp = pv.emp, who = firstName(emp), period = pv.period, part = (scheduleOf(pv.month) || [])[period - 1];
    const short = (date) => date.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
    const el = (name) => box.querySelector(`[data-pv-${name}]`);
    box.querySelectorAll('[data-pv-period]').forEach((tab) => tab.setAttribute('aria-pressed', String(Number(tab.dataset.pvPeriod) === period)));
    // (the dates and the payday each kept whole when the line wraps beside the switch and Full view)
    el('when').innerHTML = part && isoOf(part.end) ? `<span>${esc(short(part.payStart || part.start))} – ${esc(short(part.end))}</span> · <span>payday ${esc(short(part.release))}</span>` : esc(`${PAYROLLS[period - 1]} payroll`);
    // a payslip already saved for this payroll keeps its amounts: said plainly, with a way to open it
    const saved = pv.slips ? pv.slips.find((slip) => slip.month === pv.month && Number(slip.period) === period) : null;
    const savedBox = el('saved');
    savedBox.hidden = !saved;
    if (saved) {
      const word = saved.signature_state === 'signed' ? 'signed' : saved.signature_state === 'changed' ? 'to sign again' : saved.attendance_detail && saved.attendance_detail.open === true ? 'not final yet' : 'waiting for signature';
      savedBox.innerHTML = `<span><b>${esc(who)} already has a payslip for this payroll</b>${window.PayslipPreview ? ` — ${esc(money(window.PayslipPreview.net(saved)))}, ${word}` : ''}. It keeps its amounts; this preview shows what the pay setup gives now.</span><button type="button" class="pst-pv-btn" data-pv-open>Open it</button>`;
    }
    const host = el('doc'), foot = el('foot'), make = el('make'), full = el('full');
    const quiet = (html) => { host.innerHTML = `<p class="pst-pv-quiet">${html}</p>`; make.hidden = true; full.hidden = true; foot.hidden = true; box.dataset.state = 'quiet'; pvFull = null; };
    const check = pv.checks[period];
    if (!check || check === 'wait') return quiet(`Checking ${esc(who)}’s attendance…`);
    if (check.error) return quiet('The attendance could not be checked, so the payslip cannot be shown. <button type="button" class="pst-link" data-pv-retry>Try again</button>');
    if (!window.PayslipPreview) return quiet('The payslip preview is not available on this page.');
    const typed = read(form), rate = Number.isFinite(typed.dailyRate) && typed.dailyRate > 0 ? typed.dailyRate : 0;
    if (!typed.ok) return quiet('Fix the amounts to see the payslip.');
    if (!rate) return quiet('Type the daily rate to see the payslip.');
    // (a setup saved before the company's share had its own boxes still has it worked out on a payslip, until it is saved again)
    const kept = state.setups.get(String(emp.id)), olderSetup = !dirty && !!kept && kept.company_typed === false;
    const out = window.PayslipPreview.fromSetup({ emp, month: pv.month, period, setup: { items: typed.items, custom: typed.custom, company_typed: !olderSetup }, rate, det: check.det, dates: pv.dates });
    if (out.reason) return quiet('Type the daily rate to see the payslip.');
    const dates = !!host.querySelector('.ep-ded-dates[open]');
    host.innerHTML = out.html;
    if (dates) { const again = host.querySelector('.ep-ded-dates'); if (again) again.open = true; }
    box.dataset.state = out.state; pvFull = out.full;
    // (no explanation box above the payslip - the days counted, the expected pay, "was not present": removed 2026-10-19,
    // owner's request; the payslip itself says how far the cutoff is counted)
    full.hidden = false;
    // by hand: this payroll's payslip in the editor. A new payslip is made from the SAVED pay setup, so anything typed
    // and not saved is saved first. Not offered for a cutoff with no day counted, or when a payslip is already saved.
    // Offered only in a form reached from the Manual tab (owner asked 2026-10-12: on the Automatic tab "there's no create
    // this payslip now"): from Automatic the preview is to look at. (The line that said so - "The system makes this payslip
    // by itself... use the Manual tab" - was removed 2026-10-19, owner's request.)
    const offered = pv.slips !== null && !saved && out.state !== 'planned' && typeof window.openPayslipEditor === 'function';
    make.hidden = !offered || formFrom !== 'manual';
    make.textContent = dirty || !state.setups.has(String(emp.id)) ? 'Save and create this payslip' : 'Create this payslip now';
    foot.hidden = make.hidden; // (the foot is that button alone)
  }

  // computers (owner asked 2026-10-19, the form redesigned): the step of the part being looked at is marked as the form
  // scrolls - the last part whose top has passed under the steps, or the last part at the very end. The form scrolls by
  // itself beside the preview on a wide window, the whole window's body (the form, then the preview) on a narrower one.
  // A step pressed keeps its mark until HR scrolls by hand (near the end its part's top cannot reach the steps).
  let jumpedTo = '';
  // Phones: which side of an employee's form shows - 'setup' (the steps and the parts) or 'preview' (pay-setup-form.css);
  // the switch is brought into view when it was scrolled past
  function setSide(name) {
    if (!dialog) return;
    dialog.dataset.side = name;
    const sw = dialog.querySelector('.pst-side'), body = dialog.querySelector('.pst-body');
    if (!sw) return;
    sw.dataset.at = name;
    sw.querySelectorAll('[data-pst-side]').forEach((b) => { const on = b.dataset.pstSide === name; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
    const above = sw.getBoundingClientRect().top - body.getBoundingClientRect().top - 8;
    if (above < 0) body.scrollTop += above;
    markStep();
  }
  function markStep() {
    const form = dialog && dialog.querySelector('.pst-form');
    if (!form) return;
    const body = form.parentElement, scroller = form.scrollHeight > form.clientHeight + 1 ? form : body;
    const nav = form.querySelector('.pst-steps'), line = (nav ? nav.getBoundingClientRect().bottom : scroller.getBoundingClientRect().top) + 24;
    const steps = [...form.querySelectorAll('[data-pst-step]')], shown = new Set(steps.filter((step) => step.getClientRects().length).map((step) => step.dataset.pstStep));
    const parts = [...body.querySelectorAll('[data-step]')].filter((part) => shown.has(part.dataset.step) && part.getClientRects().length);
    let current = parts.length ? parts[0].dataset.step : '';
    parts.forEach((part) => { if (part.getBoundingClientRect().top <= line) current = part.dataset.step; });
    if (jumpedTo && shown.has(jumpedTo)) current = jumpedTo;
    else if (parts.length && scroller.scrollTop > 0 && scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4) current = parts[parts.length - 1].dataset.step;
    steps.forEach((step) => { const on = step.dataset.pstStep === current; step.classList.toggle('is-current', on); if (on) step.setAttribute('aria-current', 'step'); else step.removeAttribute('aria-current'); });
  }

  function show(view, emp) {
    const body = dialog.querySelector('.pst-body'), back = dialog.querySelector('[data-pst-back]'), save = dialog.querySelector('[data-pst-save]'), foot = dialog.querySelector('.pst-foot');
    dialog.dataset.view = view;
    dirty = false; leaveAsked = false; jumpedTo = '';
    delete dialog.dataset.dirty;
    const schedule = dialog.querySelector('.pst-sched');
    if (schedule) schedule.hidden = view === 'form';
    foot.hidden = view !== 'form';
    if (view === 'form') {
      dialog.dataset.side = 'setup';
      body.innerHTML = formHtml(emp) + previewHtml();
      dialog.querySelector('.pst-title').textContent = 'Pay setup';
      Object.assign(dialog.querySelector('.pst-sub'), { textContent: 'Type the amounts once. Every 15th and 30th payroll fills itself from here.', hidden: false });
      back.hidden = false; save.hidden = false;
      startPreview(emp);
      syncCustom(); totals();
      // (the steps follow whichever scrolls - the form, or the whole body; HR scrolling by hand lets go of a pressed step)
      const form = body.querySelector('.pst-form');
      if (form && !body.dataset.marks) { body.dataset.marks = '1'; body.addEventListener('scroll', markStep, { passive: true, capture: true }); ['wheel', 'touchstart', 'mousedown', 'keydown'].forEach((type) => body.addEventListener(type, () => { jumpedTo = ''; }, { passive: true, capture: true })); }
      markStep();
      const first = body.querySelector('[name="daily_rate"]');
      if (first && !first.value) first.focus({ preventScroll: true });
    } else {
      pv = null; pvFull = null;
      body.innerHTML = listHtml();
      if (state.tab === 'auto') loadLive(); else loadManualFigs(); // every look at a tab reads the attendance again
      dialog.querySelector('.pst-title').textContent = 'Pay setup';
      // (no sentence under the title on the list: owner asked 2026-10-15, "removed it on the pay setup")
      Object.assign(dialog.querySelector('.pst-sub'), { textContent: '', hidden: true });
      back.hidden = true; save.hidden = true;
    }
    body.scrollTop = 0;
  }

  // the form's amounts: { ok, dailyRate, items } — an empty box is 0
  function read(form) {
    const value = (name) => { const el = form.elements[name]; if (!el || el.value === '') return 0; const n = Number(el.value); return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN; };
    const items = Object.fromEntries(ITEMS.map((key) => [key, [value(key + '_1'), value(key + '_2')]]));
    const dailyRate = value('daily_rate');
    // the custom rows (a row with no name and no amount is simply not saved)
    const custom = [], seen = new Set(); let customError = '';
    form.querySelectorAll('.pst-custom').forEach((row) => {
      const n = row.dataset.custom, name = form.elements['custom_name_' + n].value.replace(/\s+/g, ' ').trim(), amounts = [value(`custom_${n}_1`), value(`custom_${n}_2`)];
      const kind = (form.querySelector(`[name="custom_kind_${n}"]:checked`) || {}).value === 'deduct' ? 'deduct' : 'add';
      row.dataset.kind = kind;
      if (!name && amounts.every((a) => a === 0)) return;
      if (!name) customError = customError || 'Give each custom item a name.';
      else if (seen.has(name.toLowerCase())) customError = customError || `Two custom items are both named “${name}”. Give each its own name.`;
      seen.add(name.toLowerCase());
      custom.push({ name, kind, amounts });
    });
    const valid = (n) => Number.isFinite(n) && n >= 0 && n <= 99999999;
    const ok = Object.values(items).every((pair) => pair.every(valid)) && custom.every((item) => item.amounts.every(valid));
    return { ok, dailyRate, items, custom, customError };
  }
  function totals() {
    const form = dialog.querySelector('.pst-form');
    if (!form) return;
    const { items, custom, dailyRate } = read(form);
    const rate = Number.isFinite(dailyRate) && dailyRate > 0 ? dailyRate : 0;
    // the steps: a tick on each part that has something typed
    const any = (keys) => keys.some((key) => items[key].some((n) => n > 0));
    const filled = { rate: rate > 0, add: any(GROUPS[0][2].map(([key]) => key)), gov: any(SHARES.flatMap(([key]) => [key, key + '_er'])), loans: any(GROUPS[2][2].map(([key]) => key)), custom: custom.length > 0 };
    form.querySelectorAll('[data-pst-step]').forEach((step) => step.classList.toggle('is-done', !!filled[step.dataset.pstStep]));
    // a loan with an amount is never left folded away
    if (filled.loans) form.querySelector('[data-group="2"]').classList.remove('is-folded');
    form.querySelectorAll('.pst-item[data-item]').forEach((row) => { const key = row.dataset.item; row.classList.toggle('is-filled', (SHARED.has(key) ? [key, key + '_er'] : [key]).some((k) => items[k].some((n) => n > 0))); });
    // a reminder, never a stop: an employee's share typed with no company's share beside it
    const missing = missingIn((key, i) => (Number.isFinite(items[key][i]) ? items[key][i] : 0));
    form.querySelectorAll('.pst-amount.is-company').forEach((label) => { const input = label.querySelector('input'), key = input.name.replace(/_er_[12]$/, ''), i = Number(input.name.slice(-1)) - 1; label.classList.toggle('needs-amount', missing.some((m) => m[0] === key && m[2] === i)); });
    const note = form.querySelector('.pst-company-note');
    if (note) { note.hidden = !missing.length; note.textContent = missing.length ? 'Company’s share not typed yet: ' + missing.map(([, label, i]) => `${label} (${PAYROLLS[i]})`).join(', ') + '. It will show as ₱0.00 on the payslip.' : ''; }
    schedulePreview();
  }

  // the column headings show only while there is a custom item; Add stops at the most allowed
  function syncCustom() {
    const group = dialog && dialog.querySelector('.pst-custom-group');
    if (!group) return;
    const count = group.querySelectorAll('.pst-custom').length, add = group.querySelector('[data-pst-add-custom]');
    group.querySelector('.pst-cols').hidden = !count;
    group.querySelector('.pst-copy').hidden = !count; // nothing to copy yet
    add.disabled = count >= CUSTOM_MAX;
    add.querySelector('b').textContent = count >= CUSTOM_MAX ? `${CUSTOM_MAX} custom items at most` : count ? 'Add another custom item' : 'Add custom item';
  }
  function addCustom() {
    const rows = dialog.querySelector('.pst-custom-list');
    if (!rows || rows.children.length >= CUSTOM_MAX) return;
    rows.insertAdjacentHTML('beforeend', customRow(null));
    syncCustom(); totals();
    rows.lastElementChild.scrollIntoView({ block: 'nearest' });
    rows.lastElementChild.querySelector('input[type="text"]').focus({ preventScroll: true });
  }

  async function save(then) {
    const form = dialog.querySelector('.pst-form');
    if (!form || dialog.dataset.busy) return;
    const message = form.querySelector('.pst-message'), say = (text, tone) => { message.textContent = text; message.dataset.tone = tone || ''; if (tone === 'error') message.scrollIntoView({ block: 'nearest' }); };
    const { ok, dailyRate, items, custom, customError } = read(form);
    // Saved even with nothing typed (owner, 2026-11-12: "on the save pay setup even it don't have inputed make it saved"):
    // an empty box is ₱0. An empty (or ₱0) daily rate box CLEARS the rate (sent as null; owner, same day: "it's not
    // working when i removed the number in the daily rate" - it had kept the old rate), so the employee goes back to
    // "To set up" and the automatic payroll waits for a rate. Only a rate that cannot be right stops it.
    const rateTyped = dailyRate !== 0;
    if (rateTyped && !(Number.isFinite(dailyRate) && dailyRate > 0 && dailyRate <= 99999999.99)) { form.elements.daily_rate.focus(); return say('The daily rate must be above ₱0 and at most ₱99,999,999.99 — or leave it empty.', 'error'); }
    if (!ok) return say('Each amount must be from ₱0 to ₱99,999,999.', 'error');
    if (customError) return say(customError, 'error');
    const id = Number(form.dataset.emp), buttons = dialog.querySelectorAll('button');
    dialog.dataset.busy = '1'; buttons.forEach((b) => { b.disabled = true; }); say('Saving…');
    try {
      const response = await fetch('/api/pay-setup', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ employeeId: id, dailyRate: rateTyped ? dailyRate : null, items, custom }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.message || 'The pay setup was not saved.');
      state.setups.set(String(id), body.setup);
      const emp = state.employees.find((e) => Number(e.id) === id);
      const rate = rateTyped ? dailyRate : 0;
      if (emp) emp.salary_per_day = rate;
      state.savedId = id;
      // the Payroll page's own list follows the new daily rate (0 when it was cleared)
      document.dispatchEvent(new CustomEvent('employee-rate-saved', { detail: { id, rate } }));
      delete dialog.dataset.busy; buttons.forEach((b) => { b.disabled = false; });
      if (typeof then === 'function') { then(); return; }
      show('list'); enter(dialog.querySelector('.pst-panel'), 'translateX(-22px)', 300);
      const row = dialog.querySelector('.pst-row.is-saved');
      if (row) row.scrollIntoView({ block: 'nearest' });
    } catch (error) {
      delete dialog.dataset.busy; buttons.forEach((b) => { b.disabled = false; });
      say((error.message || 'The pay setup was not saved.').replace(/\.?$/, '.') + ' Nothing was changed.', 'error');
    }
  }

  // the Pay schedule button's second line: the next payday ("Next payday · Fri, Oct 30"; "Payday today" on the day)
  function scheduleHint() {
    const now = currentPayroll(), part = (scheduleOf(now.month) || [])[now.period - 1], pay = part ? isoOf(part.release) : '';
    if (!pay) return 'Cutoffs &amp; paydays';
    return pay === todayYmd() ? 'Payday <em>today</em>' : `Next payday · <em>${esc(dayOf(pay))}</em>`;
  }
  function paintSchedule() { const hint = dialog && dialog.querySelector('.pst-sched small'); if (hint) hint.innerHTML = scheduleHint(); }

  async function open() {
    if (dialog) return;
    dialog = document.createElement('dialog');
    dialog.className = 'leave-request-dialog pay-setup-dialog';
    dialog.id = 'paySetupDialog';
    dialog.setAttribute('aria-labelledby', 'paySetupTitle');
    // the Pay schedule's button (owner asked 2026-10-15: "moved the pay schedule button inside the pay set up"): beside the
    // ×, on the list of employees; it opens the Payroll page's Pay schedule window on top of this one (admin-payroll.js)
    const schedule = document.getElementById('payrollScheduleDialog') ? '<button type="button" class="pst-sched" data-panel="payrollScheduleDialog" aria-haspopup="dialog" aria-expanded="false"><i class="pst-sched-ico" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4.5" width="18" height="16.5" rx="3"/><path d="M8 2.5v4M16 2.5v4M3 10h18M8 14.5h2M14 14.5h2M8 17.5h2"/></svg></i><span class="pst-sched-text"><b>Pay schedule</b><small>' + scheduleHint() + '</small></span><span class="pst-sched-go" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></span></button>' : '';
    dialog.innerHTML = '<header class="pst-head"><div><h3 class="pst-title" id="paySetupTitle">Pay setup</h3><p class="pst-sub" hidden></p></div>' + schedule + '<button type="button" class="pst-x" data-pst-x aria-label="Close" autofocus>×</button></header>'
      + '<div class="pst-body"><p class="pst-loading">Loading employees…</p></div>'
      // (no "Close" button: the × closes it - owner asked 2026-10-15; the bar shows only on an employee's form)
      + '<footer class="pst-foot" hidden><button type="button" class="pst-btn" data-pst-back hidden>‹ All employees</button><span class="pst-unsaved" aria-live="polite">Unsaved changes</span><button type="button" class="pst-btn is-main" data-pst-save hidden>Save pay setup</button></footer>';
    document.body.append(dialog);
    // Leaving the form with something typed and not saved is asked once: the same press again leaves.
    const mayLeave = () => {
      if (dialog.dataset.view !== 'form' || !dirty || leaveAsked) return true;
      leaveAsked = true;
      const message = dialog.querySelector('.pst-message');
      if (message) { message.textContent = 'You changed something that is not saved yet. Press “Save pay setup” to keep it — or press the same button again to leave without saving.'; message.dataset.tone = 'warn'; message.scrollIntoView({ block: 'nearest' }); }
      return false;
    };
    const touched = () => { dirty = true; leaveAsked = false; dialog.dataset.dirty = '1'; };
    // Closing (owner asked 2026-10-15: "add a animation when clicking the x button"): the × turns a quarter and shrinks,
    // and the window shrinks away (slides down on a phone); Esc and a click outside close it the same way, without the
    // turn. At once with "reduce motion".
    const shut = (x) => {
      const box = dialog;
      if (!box || box.classList.contains('pst-closing')) return;
      if (calm()) { box.close(); return; }
      if (x) x.classList.add('is-spun');
      box.classList.add('pst-closing');
      setTimeout(() => { if (box.open) box.close(); }, 340);
    };
    const close = (x) => { if (!dialog.dataset.busy && mayLeave()) shut(x); };
    dialog.addEventListener('click', (event) => {
      const x = event.target.closest('[data-pst-x]');
      // (on computers only the × closes it - a click outside does not, owner asked 2026-10-20; a phone's sheet still closes
      // with a tap above it)
      if (x || (event.target === dialog && matchMedia('(max-width: 700px)').matches)) { close(x); return; }
      if (event.target === dialog) return;
      if (dialog.dataset.busy) return;
      // Automatic | Manual
      const tab = event.target.closest('[data-pst-tab]');
      if (tab) {
        if (state.tab !== tab.dataset.pstTab && !pressing) {
          const from = state.tab, side = (key) => (key === 'manual' ? 'translateX(calc(100% + 6px))' : 'translateX(0)');
          state.tab = tab.dataset.pstTab === 'manual' ? 'manual' : 'auto'; state.query = ''; state.savedId = null; show('list'); if (state.tab === 'manual' && !state.manual.slips) loadManual();
          const glider = dialog.querySelector('.pst-tabs-glider');
          if (glider && glider.animate && !calm()) glider.animate([{ transform: side(from) }, { transform: side(state.tab) }], { duration: 340, easing: EASE });
          enter(dialog.querySelector('.pst-panel'), state.tab === 'manual' ? 'translateX(20px)' : 'translateX(-20px)', 300);
          cascade();
        }
        const again = dialog.querySelector(`[data-pst-tab="${state.tab}"]`); if (again) again.focus({ preventScroll: true });
        return;
      }
      // Manual: a click anywhere on an employee's line does what the button of that line does (as a row of Automatic
      // opens its form) - unless the click ends a selection of its text
      const manLine = event.target.closest('.pst-man-row'), picked = manLine && window.getSelection ? window.getSelection() : null;
      const hit = manLine && !(picked && !picked.isCollapsed && manLine.contains(picked.anchorNode)) && !event.target.closest('button, a, input, select, label') ? manLine.querySelector('.pst-man-btn') || event.target : event.target;
      // Manual: Create (or View) one employee's payslip of the chosen payroll
      const byHand = hit.closest('[data-pst-slip]');
      if (byHand) {
        const emp = state.employees.find((e) => String(e.id) === byHand.dataset.pstSlip);
        if (emp && !pressing) {
          if (calm()) openFromManual(emp);
          else { pressing = true; const line = byHand.closest('.pst-row, .pst-man-row'); if (line) line.classList.add('is-pressed'); setTimeout(() => { pressing = false; if (dialog) openFromManual(emp); }, PRESS); }
        }
        return;
      }
      const row = hit.closest('[data-pst-open]');
      if (row) {
        const emp = state.employees.find((e) => String(e.id) === row.dataset.pstOpen);
        if (emp && !pressing) {
          state.savedId = null; formFrom = state.tab;
          const go = () => { pressing = false; if (!dialog) return; show('form', emp); enter(dialog.querySelector('.pst-form'), 'translateX(28px)', 340); enter(dialog.querySelector('.pst-preview'), 'translateX(36px)', 380, 50); };
          if (calm()) go();
          else { pressing = true; const line = row.closest('.pst-row, .pst-man-row'); if (line) line.classList.add('is-pressed'); setTimeout(go, PRESS); }
        }
        return;
      }
      if (event.target.closest('[data-pst-back]')) { if (mayLeave()) { show('list'); enter(dialog.querySelector('.pst-panel'), 'translateX(-22px)', 300); } return; }
      // the steps jump to their part of the form
      const step = event.target.closest('[data-pst-step]');
      if (step) { const part = dialog.querySelector(`.pst-body [data-step="${step.dataset.pstStep}"]`); if (part) { part.classList.remove('is-folded'); part.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); jumpedTo = step.dataset.pstStep; markStep(); } return; }
      if (event.target.closest('[data-pst-unfold]')) { const part = event.target.closest('.pst-group'); part.classList.remove('is-folded'); const first = part.querySelector('.pst-item input'); if (first) first.focus({ preventScroll: true }); return; }
      // "Same on the 30th": each 30th box of that part takes the amount of its 15th box
      const copy = event.target.closest('[data-pst-copy]');
      if (copy) {
        const part = copy.closest('.pst-group');
        part.querySelectorAll('input[type="number"][name$="_1"]').forEach((from) => { const to = dialog.querySelector(`.pst-form [name="${from.name.slice(0, -1)}2"]`); if (to) to.value = from.value; });
        touched(); totals();
        copy.textContent = 'Copied ✓'; clearTimeout(copy._back); copy._back = setTimeout(() => { copy.textContent = 'Same on the 30th'; }, 1600);
        return;
      }
      // Holidays: add a day of HR's own, or take one back (the × asks once more)
      // (the button presses in, then the form unfolds and its parts come in; Cancel folds it away - at once with "reduce motion")
      const holAdd = event.target.closest('[data-pst-hol-add]');
      if (holAdd) {
        const go = () => { if (!dialog) return; Object.assign(state.holidays, { open: true, ann: null, armed: '', message: '', tone: '' }); drawHolidays(); holMotion(dialog.querySelector('.pst-hol-form'), 'is-entering'); const first = dialog.querySelector('[data-pst-hol-date]'); if (first) first.focus({ preventScroll: true }); };
        if (calm()) go(); else if (!holAdd.classList.contains('is-pressed')) { holAdd.classList.add('is-pressed'); setTimeout(go, PRESS); }
        return;
      }
      if (event.target.closest('[data-pst-hol-cancel]')) {
        const form = dialog.querySelector('.pst-hol-form'), go = () => { if (!dialog) return; Object.assign(state.holidays, { open: false, draft: null, ann: null, message: '', tone: '' }); drawHolidays(); holMotion(dialog.querySelector('.pst-hol-add'), 'is-entering', 600); };
        if (calm() || !form) go(); else if (!form.classList.contains('is-leaving')) { form.classList.add('is-leaving'); setTimeout(go, 200); }
        return;
      }
      if (event.target.closest('[data-pst-hol-save]')) { saveHoliday(); return; }
      const takeBack = event.target.closest('[data-pst-hol-x]');
      if (takeBack) {
        const hol = state.holidays, date = takeBack.dataset.pstHolX;
        if (hol.armed !== date) { Object.assign(hol, { armed: date, message: '', tone: '' }); drawHolidays(); const again = dialog.querySelector('.pst-hol-x.is-armed'); if (again) again.focus({ preventScroll: true }); }
        else changeHoliday('DELETE', '/api/holidays/' + encodeURIComponent(date), null, (data) => `Taken back. ${holDay(date)} is an ordinary day again.` + annSaid(data));
        return;
      }
      // (a day of a break added in one go, once asked: that day only, or all of its days)
      const takeOne = event.target.closest('[data-pst-hol-x-one]'), takeAll = event.target.closest('[data-pst-hol-x-all]');
      if (takeOne) { const date = takeOne.dataset.pstHolXOne; changeHoliday('DELETE', '/api/holidays/' + encodeURIComponent(date), null, (data) => `Taken back. ${holDay(date)} is an ordinary day again.` + annSaid(data)); return; }
      if (takeAll) { const date = takeAll.dataset.pstHolXAll; changeHoliday('DELETE', '/api/holidays/' + encodeURIComponent(date) + '?all=1', null, (data) => { const days = Array.isArray(data.taken_back) ? data.taken_back : [date]; return `Taken back. ${days.length} days, ${holDay(days[0])} – ${holDay(days[days.length - 1])}, are ordinary days again.` + annSaid(data); }); return; }
      // Move holiday: the form opens in the card (as Add holiday's does); Undo move asks once more, like the ×
      if (event.target.closest('[data-pst-hol-more]')) { state.holidays.all = !state.holidays.all; drawHolidays(); return; }
      const holMove = event.target.closest('[data-pst-hol-move]');
      if (holMove) {
        const pick = holMove.dataset.pstHolMove, go = () => { if (!dialog) return; Object.assign(state.holidays, { moving: true, open: false, move: pick ? { date: pick, to: '', together: true } : null, ann: null, armed: '', undo: '', message: '', tone: '' }); drawHolidays(); holMotion(dialog.querySelector('.pst-hol-form'), 'is-entering'); const first = dialog.querySelector('[data-pst-move-to]'); if (first) first.focus({ preventScroll: true }); };
        if (calm()) go(); else if (!holMove.classList.contains('is-pressed')) { holMove.classList.add('is-pressed'); setTimeout(go, PRESS); }
        return;
      }
      if (event.target.closest('[data-pst-move-cancel]')) {
        const form = dialog.querySelector('.pst-hol-form'), go = () => { if (!dialog) return; Object.assign(state.holidays, { moving: false, move: null, ann: null, message: '', tone: '' }); drawHolidays(); holMotion(dialog.querySelector('[data-pst-hol-move]'), 'is-entering', 600); };
        if (calm() || !form) go(); else if (!form.classList.contains('is-leaving')) { form.classList.add('is-leaving'); setTimeout(go, 200); }
        return;
      }
      if (event.target.closest('[data-pst-move-save]')) { saveMove(); return; }
      if (event.target.closest('[data-pst-ann-file-x]')) { keepForms(); state.holidays.ann = { ...(state.holidays.ann || {}), file: null }; drawHolidays(); return; }
      const moveBack = event.target.closest('[data-pst-hol-undo]');
      if (moveBack) {
        const hol = state.holidays, date = moveBack.dataset.pstHolUndo, h = (hol.list || []).find((x) => x.date === date);
        if (hol.undo !== date) { Object.assign(hol, { undo: date, armed: '', message: '', tone: '' }); drawHolidays(); const again = dialog.querySelector('.pst-hol-undo.is-armed'); if (again) again.focus({ preventScroll: true }); }
        else if (h) changeHoliday('DELETE', '/api/holidays/' + encodeURIComponent(date) + '/move', null, (data) => (Array.isArray(data.moved_back) && data.moved_back.length > 1 ? `Moved back. ${data.moved_back.length} holidays are on their own dates again.` : `Moved back. ${h.name} is on ${holDay(h.moved_from)} again; ${holDay(date)} is an ordinary workday.`));
        return;
      }
      if (event.target.closest('[data-pst-auto-run]')) { setAuto('POST', '/api/auto-payroll/run'); return; }
      // Late deduction: Change opens its three choices in the card; Cancel folds them away; Save
      if (event.target.closest('[data-pst-late-open]')) {
        Object.assign(state.late, { open: true, draft: null, message: '', tone: '' });
        drawLate('[name="pst_late_mode"]:checked');
        enter(dialog.querySelector('.pst-late-form'), 'translateY(-6px)', 260);
        return;
      }
      if (event.target.closest('[data-pst-late-cancel]')) { Object.assign(state.late, { open: false, draft: null, message: '', tone: '' }); drawLate('[data-pst-late-open]'); return; }
      if (event.target.closest('[data-pst-late-save]')) { saveLate(); return; }
      if (event.target.closest('[data-pst-br-add]')) { addBracket(); return; }
      // Work schedule: Change opens its form in the card; Cancel folds it away; Save; × takes back a change not started
      if (event.target.closest('[data-pst-ws-open]')) {
        Object.assign(state.ws, { open: true, draft: null, armed: '', message: '', tone: '' });
        drawWs('[data-pst-ws-from]');
        enter(dialog.querySelector('.pst-ws-form'), 'translateY(-6px)', 260);
        return;
      }
      if (event.target.closest('[data-pst-ws-cancel]')) { Object.assign(state.ws, { open: false, draft: null, armed: '', message: '', tone: '' }); drawWs('[data-pst-ws-open]'); return; }
      if (event.target.closest('[data-pst-ws-save]')) { saveWs(); return; }
      const wsX = event.target.closest('[data-pst-ws-x]');
      if (wsX) { takeBackWs(wsX.dataset.pstWsX); return; }
      const brX = event.target.closest('[data-pst-br-x]');
      if (brX) { removeBracket(Number(brX.closest('.pst-late-br-row').dataset.br)); return; }
      // the preview: which payroll, the payslip at full size, and the payslip itself in the editor (this window steps aside)
      const which = event.target.closest('[data-pv-period]');
      if (which) { if (pv && pv.period !== Number(which.dataset.pvPeriod)) { pv.period = Number(which.dataset.pvPeriod); checkAttendance(); drawPreview(); } return; }
      if (event.target.closest('[data-pv-retry]')) { checkAttendance(true); drawPreview(); return; }
      const fullView = event.target.closest('[data-pv-full]');
      if (fullView) { if (pv && pvFull && window.PayslipPreview) window.PayslipPreview.fullView(pvFull(), `Payslip preview, ${nameOf(pv.emp)}, ${PAYROLLS[pv.period - 1]} payroll`, fullView); return; }
      const slip = event.target.closest('[data-pv-make], [data-pv-open]');
      if (slip) {
        if (!pv || typeof window.openPayslipEditor !== 'function') return;
        const who = pv.emp, month = pv.month, period = pv.period, go = () => { const back = formFrom === 'manual'; dialog.close(); window.openPayslipEditor(who.id, nameOf(who), month, period, back ? { alone: true } : undefined); if (back) backAfterEditor(); };
        if (slip.matches('[data-pv-make]') && (dirty || !state.setups.has(String(who.id)))) save(go);
        else if (mayLeave()) go();
        return;
      }
      if (event.target.closest('[data-pst-add-custom]')) { addCustom(); return; }
      const out = event.target.closest('[data-pst-remove-custom]');
      if (out) { out.closest('.pst-custom').remove(); touched(); syncCustom(); totals(); const message = dialog.querySelector('.pst-message'); if (message) { message.textContent = ''; message.dataset.tone = ''; } return; }
      const sideBtn = event.target.closest('[data-pst-side]');
      if (sideBtn) { setSide(sideBtn.dataset.pstSide); return; }
      if (event.target.closest('[data-pst-save]')) { if (dialog.dataset.side === 'preview') setSide('setup'); save(); }
    });
    dialog.addEventListener('input', (event) => {
      // (a custom item's name: its amounts say "/day" while it is a Meal)
      if (event.target.matches && event.target.matches('.pst-custom input[name^="custom_name_"]')) { const meal = isMeal(event.target.value); event.target.closest('.pst-custom').querySelectorAll('[data-perday]').forEach((tag) => { tag.hidden = !meal; }); }
      // the Add holiday form: the picked date, in words, follows the date box and the kind; the announcement's boxes follow
      // the name too, and its note says when nothing will be posted (every day past)
      if (event.target.matches('[data-pst-hol-date], [data-pst-hol-until], [name="pst_hol_type"], [data-pst-hol-name]')) {
        const when = dialog.querySelector('.pst-hol-when'), draft = readDraft(), words = addWords(draft), note = dialog.querySelector('[data-pst-ann-note]');
        if (when && !event.target.matches('[data-pst-hol-name]')) when.innerHTML = holWhen(draft.date, draft.type, draft.until);
        fillAnn(words);
        if (note) note.textContent = words.past ? PAST_NOTE : ADD_NOTE;
        return;
      }
      // the Move form: which holiday goes where, in words, follows the boxes; another holiday, or the "together" tick, draws
      // the form again (whether it moves with others, and what the date box is called)
      if (event.target.matches('[data-pst-move-pick], [data-pst-move-to], [data-pst-move-together]')) {
        const when = dialog.querySelector('.pst-hol-when'), pick = dialog.querySelector('[data-pst-move-pick]'), to = dialog.querySelector('[data-pst-move-to]'), tick = dialog.querySelector('[data-pst-move-together]');
        const before = state.holidays.move || {};
        state.holidays.move = { ...before, date: pick ? pick.value : '', to: to ? to.value : '', together: event.target.matches('[data-pst-move-pick]') ? true : !tick || tick.checked };
        if (event.target.matches('[data-pst-move-pick], [data-pst-move-together]') && (before.date !== state.holidays.move.date || before.together !== state.holidays.move.together)) {
          const focus = event.target.matches('[data-pst-move-pick]') ? '[data-pst-move-pick]' : '[data-pst-move-together]';
          drawHolidays(); const again = dialog.querySelector(focus); if (again) again.focus({ preventScroll: true });
        } else {
          if (when) when.innerHTML = moveWhen(state.holidays.move);
          fillAnn(moveWords(state.holidays.move)); // (the announcement's boxes follow the new date)
        }
        return;
      }
      // the announcement's words (Add or Move), kept as typed
      if (event.target.matches('[data-pst-ann-title], [data-pst-ann-content]')) {
        state.holidays.ann = { ...(state.holidays.ann || {}), [event.target.matches('[data-pst-ann-title]') ? 'title' : 'content']: event.target.value };
        return;
      }
      // a file for the announcement, read here: a picture, PDF, Office, text or ZIP file under 5 MB, as the Announcements
      // page takes
      if (event.target.matches('[data-pst-ann-file]')) {
        const chosen = event.target.files && event.target.files[0], hol = state.holidays;
        if (!chosen) return;
        const problem = !attachable(chosen) ? 'Attach a picture (JPG, PNG, WebP, GIF), PDF, Word, Excel, PowerPoint, text or ZIP file under 5 MB.'
          : !chosen.size ? 'This file is empty. Choose another one.' : chosen.size > ATTACH_MAX ? 'Attachment must be under 5 MB.' : '';
        if (problem) { keepForms(); Object.assign(hol, { message: problem, tone: 'error' }); drawHolidays(); return; }
        const reader = new FileReader();
        reader.onload = () => { if (!dialog) return; keepForms(); hol.ann = { ...(hol.ann || {}), file: { name: chosen.name, mime: chosen.type, data: String(reader.result).split(',')[1] || '' } }; Object.assign(hol, { message: '', tone: '' }); drawHolidays(); };
        reader.readAsDataURL(chosen);
        return;
      }
      if (event.target.matches('[data-pst-auto]')) { setAuto('PUT', '/api/auto-payroll', { enabled: event.target.checked }); return; }
      // Late deduction: the choice lights up (its amount box takes the typing); an amount typed is kept
      if (event.target.matches('[name="pst_late_mode"], [data-pst-late-amount], [data-pst-br-amount]')) { lateChosen(event.target); return; }
      if (event.target.matches('[data-pst-br-to]')) { lateChosen(event.target); bracketStartsNow(); return; }
      // Work schedule: the day, the Saturday choice and the hours are kept as they are typed
      if (event.target.matches('[data-pst-ws-from], [data-pst-ws-start], [data-pst-ws-end], [name="pst_ws_sat"]')) { wsTyped(event.target); return; }
      // Manual: another payroll (with its motion - payrollMotion)
      if (event.target.matches('[data-pst-payroll]')) {
        const [month, period] = String(event.target.value).split('|');
        const later = `${month}|${Number(period)}` > `${state.manual.month}|${state.manual.period}`;
        state.manual.month = month; state.manual.period = Number(period);
        dialog.querySelector('.pst-body').innerHTML = listHtml();
        const again = dialog.querySelector('[data-pst-payroll]'); if (again) again.focus({ preventScroll: true });
        payrollMotion(later);
        loadManualFigs();
        return;
      }
      if (event.target.matches('[data-pst-search]')) {
        state.query = event.target.value;
        const at = event.target.selectionStart;
        dialog.querySelector('.pst-body').innerHTML = listHtml();
        const again = dialog.querySelector('[data-pst-search]'); again.focus(); try { again.setSelectionRange(at, at); } catch (error) { /* some browsers have no caret on a search box */ }
        return;
      }
      if (event.target.closest('.pst-form')) { touched(); const message = dialog.querySelector('.pst-message'); if (message) { message.textContent = ''; message.dataset.tone = ''; } totals(); }
    });
    dialog.addEventListener('submit', (event) => { event.preventDefault(); save(); });
    dialog.addEventListener('keydown', (event) => { if (event.key === 'Enter' && event.target.matches('[data-pst-hol-date], [data-pst-hol-until], [data-pst-hol-name]')) { event.preventDefault(); saveHoliday(); } });
    dialog.addEventListener('keydown', (event) => { if (event.key === 'Enter' && event.target.matches('[data-pst-move-to]')) { event.preventDefault(); saveMove(); } });
    dialog.addEventListener('keydown', (event) => { if (event.key === 'Enter' && event.target.matches('[data-pst-late-amount], [data-pst-br-to], [data-pst-br-amount]')) { event.preventDefault(); saveLate(); } });
    dialog.addEventListener('keydown', (event) => { if (event.key === 'Enter' && event.target.matches('[data-pst-ws-from], [data-pst-ws-start], [data-pst-ws-end]')) { event.preventDefault(); saveWs(); } });
    dialog.addEventListener('pointerdown', (event) => { latePointer = !!(event.target.closest && event.target.closest('.pst-late-pick')); });
    // (a click in an amount box chooses that rule too)
    dialog.addEventListener('focusin', (event) => { if (event.target.matches && event.target.matches('[data-pst-late-amount], [data-pst-br-to], [data-pst-br-amount]')) lateChosen(event.target, false); });
    dialog.addEventListener('keydown', (event) => { if (event.key === 'Enter' && event.target.matches('.pst-form input')) { event.preventDefault(); save(); } });
    // the two tabs answer to the arrow keys, like any pair of tabs
    dialog.addEventListener('keydown', (event) => { if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && event.target.matches('.pst-tab')) { event.preventDefault(); const other = dialog.querySelector('.pst-tab[aria-selected="false"]'); if (other) other.click(); } });
    dialog.addEventListener('cancel', (event) => { if (!event.cancelable) return; event.preventDefault(); close(null); });
    dialog.addEventListener('close', () => { clearInterval(liveTimer); pressing = false; dialog.remove(); dialog = null; pv = null; pvFull = null; state.query = ''; state.savedId = null; button.focus({ preventScroll: true }); });
    // Phones (owner, 2026-10-29: "removed the x button instead drag down for closing it"): no × there - the window is pulled
    // down by its head, or from anywhere while it is scrolled to its top (not by a sideways swipe); a short or slow pull
    // springs back; an unsaved form springs back the first time with the usual warning (mayLeave), as the × does
    const dragToClose = () => {
      const box = dialog, body = () => box.querySelector('.pst-body');
      let y0 = null, x0 = 0, dy = 0, t0 = 0, way = '';
      const reset = () => { y0 = null; box.style.transition = 'transform .22s cubic-bezier(.2, .8, .2, 1)'; box.style.transform = ''; };
      // (the page's shared pull-down for sheets - admin-leaves-mobile.js - is kept out of this window: it would slide it away
      // without closing it, as it looks for another kind of close button)
      box.addEventListener('touchstart', (e) => {
        e.stopPropagation();
        if (e.touches.length !== 1 || box.classList.contains('pst-closing') || box.dataset.busy || e.target.closest('select, textarea')) return;
        if (!e.target.closest('.pst-head') && body() && body().scrollTop > 0) return;
        y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; dy = 0; way = ''; t0 = Date.now(); box.style.transition = 'none';
      }, { passive: true });
      box.addEventListener('touchmove', (e) => {
        if (y0 == null) return;
        const dx = e.touches[0].clientX - x0; dy = e.touches[0].clientY - y0;
        if (!way) { if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return; way = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'; }
        if (way === 'x') { y0 = null; box.style.transform = ''; return; }
        if (dy <= 0) { box.style.transform = ''; return; }
        if (e.cancelable) e.preventDefault();
        box.style.transform = `translateY(${dy}px)`;
      }, { passive: false });
      const end = () => {
        if (y0 == null) return;
        const fast = dy / Math.max(1, Date.now() - t0) > 0.6;
        if (!(dy > 110 || (dy > 40 && fast))) { reset(); return; }
        // (the warning is on the Pay setup side: an unsaved form pulled from the preview turns back to it)
        if (box.dataset.view === 'form' && box.dataset.side === 'preview' && dirty && !leaveAsked) setSide('setup');
        if (!mayLeave()) { reset(); return; }
        y0 = null;
        if (calm()) { box.close(); return; }
        box.classList.add('pst-closing', 'is-swiped'); box.style.transition = 'transform .2s ease-in'; box.style.transform = 'translateY(105%)';
        setTimeout(() => { if (box.open) box.close(); }, 200);
      };
      box.addEventListener('touchend', end); box.addEventListener('touchcancel', reset);
    };
    dialog.showModal();
    if (matchMedia('(max-width: 700px)').matches) { dialog.tabIndex = -1; dialog.focus({ preventScroll: true }); dragToClose(); }
    // the live figures of the tab being looked at: read again every minute
    clearInterval(liveTimer);
    liveTimer = setInterval(() => { if (dialog && dialog.dataset.view === 'list' && !document.hidden && !dialog.dataset.busy) { if (state.tab === 'auto') loadLive(); else loadManualFigs(); } }, 60000);
    // (everyone's payslips are read now, whichever tab is showing: they are there before Manual is clicked, so that tab is drawn once)
    try { await load(); if (dialog) { paintSchedule(); show('list'); loadManual(); enter(dialog.querySelector('.pst-panel'), 'translateY(10px)', 320); cascade(); } }
    catch (error) { if (dialog) dialog.querySelector('.pst-body').innerHTML = `<p class="pst-empty" data-tone="error">${esc(error.message || 'The pay setup could not be loaded.')}</p>`; }
  }

  // a cutoff changed in the Pay schedule (from this window's header, or for everyone from an employee's payroll): the
  // list's live figures, its cutoff line and the holidays of the cutoff follow it at once
  document.addEventListener('payroll-cutoff-saved', (event) => {
    const { row, scope } = event.detail || {};
    if (!row || scope !== 'all') return;
    state.dates = (state.dates || []).filter((o) => o.payday || !(o.month === row.month && Number(o.period) === Number(row.period))).concat([row]); // (a moved payday stays)
    paintSchedule();
    if (!dialog || dialog.dataset.view !== 'list' || dialog.dataset.busy) return;
    dialog.querySelector('.pst-body').innerHTML = listHtml();
    if (state.tab === 'auto') loadLive(); else loadManualFigs();
  });

  button.disabled = false;
  button.addEventListener('click', open);
  // coming back to the page with the list open: the live figures of its tab are read again at once
  document.addEventListener('visibilitychange', () => { if (!document.hidden && dialog && dialog.dataset.view === 'list' && !dialog.dataset.busy) { if (state.tab === 'auto') loadLive(); else loadManualFigs(); } });
  // a notice about the automatic payroll opens this window
  if (location.hash === '#auto-payroll') { state.tab = 'auto'; open(); }
  window.addEventListener('hashchange', () => { if (location.hash === '#auto-payroll') { state.tab = 'auto'; open(); } });
})();
