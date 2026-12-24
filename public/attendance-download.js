// "Download attendance" on the admin's Employees page (owner, 2026-11-11: "we add a downloadable for attendance and will go
// directly on excel"): a button beside "Manage admin accounts" opens a small window. The days are chosen BY CUTOFF - a
// month's 15th or 30th payroll cutoff - or as CUSTOM DATES, from - to (owner, the same day: "has option manual select
// date from and also theres every cut off"; no whole month). Then everyone or one employee, and the file comes as an
// Excel .xlsx (attendance-export.js on the server: a Summary sheet, then one sheet per employee named with their name,
// with payroll's own status for each day).
// THE WINDOW'S LOOK (owner, 2026-11-13, a picture of it: "redesign this make it modern and professional"; chose "App
// window"): like every other admin window on computers - the page heading's indigo-violet header with an icon tile, the
// title and the common x (close-buttons.css; the short line under the title - "Excel · a summary, then one sheet per
// employee" - removed on computers and phones, owner 2026-11-13: "removed this"). Then "Which days" as two choice cards (icon, name, one line;
// the chosen one ringed in indigo with a tick), the fields with small icons, a summary line saying what the file will
// hold (the sheets, the cutoff or the dates and how many days), and Cancel / Download Excel at the foot. The button
// spins while the file is made, shows a green tick once it is saved, and shakes on an error. Light and dark. No blur
// behind it. What it does is unchanged.
// PHONES (owner, 2026-11-13, a picture of the phone window: "redesign the mobile version of it make it modern and
// professional"; chose "Bottom sheet"): a sheet that slides up from the bottom like the Overview's phone sheets - a grab
// handle on the indigo-violet header and no x (pull it down, tap above it or Esc to close); By cutoff | Custom dates as
// one switch with a gliding pill; the month as ‹ November 2026 › (a tap on the month opens the phone's own picker); the
// cutoff as two chips (15th payroll | 30th payroll); the employee, the summary; one big Download Excel pinned at the foot.
// THE EMPLOYEE LIST (owner, 2026-11-13, a picture of the browser's own drop-down list: "this one also"; chose "Search list
// with photos"): the app's own list instead of the browser's - a search box, "All employees" first, then each person with
// their photo (or initials), name, and position · ID, a tick on the one chosen. Typing filters; arrow keys + Enter pick;
// Esc closes the list (not the window). Computers: it drops down under the field (or opens above it when there is no room
// below). Phones: it slides over the sheet (no ‹ Back drawn since 2026-11-13, owner: "removed this" - swipe right, a tap
// on a person or Esc go back). The hidden <select name="employee"> still holds the choice.
// SWIPE BACK (owner, 2026-11-13, a picture of the phone list: "can you do here swipe left add a animation on it"; chose
// "Swipe right = Back"): on phones the list follows the finger to the right, the sheet shows behind it under a shade
// that lightens as it goes; past a third of the way (or a quick flick) it slides out, a short swipe springs back. A tap on
// a person and Esc slide it out the same way.
(() => {
  const place = document.getElementById('toggleAdminAccounts');
  if (!place) return;
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ymd = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const now = new Date(), thisMonth = ymd(now).slice(0, 7), today = ymd(now);
  const MAX_DAYS = 93; // (as the server: attendance-export.js)
  const svg = (paths, size = 24) => `<svg viewBox="0 0 ${size} ${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
  const CAL = '<rect x="3" y="4.5" width="18" height="16" rx="2.5"/><path d="M16 2.5v4M8 2.5v4M3 10h18"/>';
  const ICON = {
    file: svg('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M12 11v6"/><path d="m9 14 3 3 3-3"/>'),
    cutoff: svg(CAL + '<path d="m9 15 2 2 4-4"/>'),
    custom: svg(CAL + '<path d="M7.5 15.5h9"/><path d="m9.5 13.5-2 2 2 2"/><path d="m14.5 13.5 2 2-2 2"/>'),
    month: svg(CAL),
    clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
    people: svg('<path d="M16 20v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 18.5V20"/><circle cx="10" cy="8" r="3.5"/><path d="M20 20v-1.5a3.5 3.5 0 0 0-2.6-3.4"/><path d="M15.5 4.7a3.5 3.5 0 0 1 0 6.6"/>'),
    sheet: svg('<rect x="3.5" y="3.5" width="17" height="17" rx="2.5"/><path d="M3.5 9.5h17M3.5 15h17M9.5 9.5v11"/>'),
    down: svg('<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>'),
    tick: svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>')
  };

  const button = document.createElement('button');
  button.type = 'button'; button.className = 'pa-edit-btn att-dl-open'; button.id = 'attendanceDownload';
  // (computers: the arrow and the words, as before; phones: an action card - the green Excel tile, the words with
  // "Excel · by cutoff or dates" under them, and an arrow on the right; owner, 2026-11-13, chose "Action card")
  button.innerHTML = '<svg class="att-dl-open-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/></svg>'
    + `<span class="att-dl-open-icon" aria-hidden="true">${ICON.file}</span><span class="att-dl-open-text"><span>Download attendance</span><small>Excel · by cutoff or dates</small></span>`
    + `<span class="att-dl-open-go" aria-hidden="true">${svg('<path d="m9 6 6 6-6 6"/>')}</span>`;
  place.before(button);

  const field = (label, icon, control) => `<label class="att-dl-field"><span class="att-dl-name">${label}</span><span class="att-dl-control">${icon}${control}</span></label>`;
  const choice = (mode, checked, icon, name, line) => `<button type="button" role="radio" aria-checked="${checked}" tabindex="${checked ? 0 : -1}" data-mode="${mode}"><span class="att-dl-mode-icon">${icon}</span><span class="att-dl-mode-text"><b>${name}</b><small>${line}</small></span><span class="att-dl-tick">${ICON.tick}</span></button>`;
  const dialog = document.createElement('dialog');
  dialog.className = 'att-dl'; dialog.setAttribute('aria-labelledby', 'attDlTitle'); dialog.tabIndex = -1;
  dialog.innerHTML = `
    <form method="dialog" class="att-dl-form">
      <header class="att-dl-head">
        <span class="att-dl-icon">${ICON.file}</span>
        <div><h3 id="attDlTitle">Download attendance</h3></div>
        <button type="button" class="ld-close att-dl-x" aria-label="Close">×</button>
      </header>
      <div class="att-dl-body">
        <p class="att-dl-name" id="attDlDays">Which days</p>
        <div class="att-dl-mode" role="radiogroup" aria-labelledby="attDlDays">
          ${choice('cutoff', true, ICON.cutoff, 'By cutoff', 'A payroll’s days')}
          ${choice('custom', false, ICON.custom, 'Custom dates', `Any days, up to ${MAX_DAYS}`)}
        </div>
        <div class="att-dl-row att-dl-cutoff">
          ${field('Month', ICON.month, `<input type="month" name="month" value="${thisMonth}"><button type="button" class="att-dl-step" data-step="-1" aria-label="Previous month">${svg('<path d="m15 6-6 6 6 6"/>')}</button><button type="button" class="att-dl-step" data-step="1" aria-label="Next month">${svg('<path d="m9 6 6 6-6 6"/>')}</button>`)}
          ${field('Cutoff', ICON.clock, `<select name="period"><option value="1"${now.getDate() <= 15 ? ' selected' : ''}>15th payroll cutoff</option><option value="2"${now.getDate() > 15 ? ' selected' : ''}>30th payroll cutoff</option></select>`)}
          <div class="att-dl-chipfield"><span class="att-dl-name" id="attDlCut">Cutoff</span><div class="att-dl-chips" role="radiogroup" aria-labelledby="attDlCut"><button type="button" role="radio" data-period="1">${ICON.tick}<span>15th payroll</span></button><button type="button" role="radio" data-period="2">${ICON.tick}<span>30th payroll</span></button></div></div>
        </div>
        <div class="att-dl-row att-dl-custom" hidden>
          ${field('From', ICON.month, `<input type="date" name="from" value="${thisMonth}-01">`)}
          ${field('To', ICON.month, `<input type="date" name="to" value="${today}">`)}
        </div>
        <div class="att-dl-field att-dl-who">
          <span class="att-dl-name" id="attDlWhoName">Employee</span>
          <span class="att-dl-control">${ICON.people}<button type="button" class="att-dl-who-btn" aria-haspopup="listbox" aria-expanded="false" aria-controls="attDlPick" aria-labelledby="attDlWhoName attDlWhoText"><span id="attDlWhoText">All employees</span></button><span class="att-dl-who-chev">${svg('<path d="m6 9 6 6 6-6"/>')}</span>
            <select name="employee" hidden tabindex="-1" aria-hidden="true"><option value="all">All employees</option></select></span>
          <div class="att-dl-pick" id="attDlPick" hidden>
            <div class="att-dl-pick-head"><button type="button" class="att-dl-pick-back" aria-label="Back">${svg('<path d="m15 6-6 6 6 6"/>')}</button><b>Choose an employee</b><span></span></div>
            <label class="att-dl-pick-search">${svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>')}<input type="search" placeholder="Search employees" aria-label="Search employees" aria-controls="attDlPickList" autocomplete="off" spellcheck="false"></label>
            <ul class="att-dl-pick-list" id="attDlPickList" role="listbox" aria-label="Employees"></ul>
            <p class="att-dl-pick-none" hidden></p>
          </div>
        </div>
        <div class="att-dl-sum"><span class="att-dl-sum-icon">${ICON.sheet}</span><span class="att-dl-sum-text"><b></b><small></small></span><em>.xlsx</em></div>
        <p class="att-dl-said" role="status"></p>
      </div>
      <footer class="att-dl-foot"><button type="button" class="att-dl-cancel" value="cancel">Cancel</button><button type="submit" class="att-dl-go" value="go"><span class="att-dl-go-icon">${ICON.down}</span><span class="att-dl-go-text">Download Excel</span></button></footer>
    </form>`;
  document.body.append(dialog);
  const form = dialog.querySelector('form'), said = dialog.querySelector('.att-dl-said'), go = dialog.querySelector('.att-dl-go'), who = form.elements.employee;
  const goText = go.querySelector('.att-dl-go-text'), goIcon = go.querySelector('.att-dl-go-icon');
  const cutoffBox = dialog.querySelector('.att-dl-cutoff'), customBox = dialog.querySelector('.att-dl-custom');
  const sumWhat = dialog.querySelector('.att-dl-sum-text b'), sumDays = dialog.querySelector('.att-dl-sum-text small'), sumBox = dialog.querySelector('.att-dl-sum');
  const choices = [...dialog.querySelectorAll('[data-mode]')], chips = [...dialog.querySelectorAll('[data-period]')], modeBox = dialog.querySelector('.att-dl-mode');
  const phoneSize = () => matchMedia('(max-width: 700px)').matches;
  let mode = 'cutoff', people = 0;

  // the summary line: what the file will hold, and which days
  const day = (text, year) => new Date(text + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(year ? { year: 'numeric' } : {}) });
  const range = (a, b) => (a === b ? day(a, true) : day(a, a.slice(0, 4) !== b.slice(0, 4)) + ' – ' + day(b, true));
  const sum = () => {
    const one = who.value !== 'all';
    sumWhat.textContent = one ? 'Summary + 1 employee sheet' : people ? `Summary + ${people} employee sheet${people === 1 ? '' : 's'}` : 'Summary + one sheet per employee';
    let days = '', warn = false;
    if (mode === 'cutoff') {
      const month = form.elements.month.value;
      days = /^\d{4}-\d{2}$/.test(month) ? `${form.elements.period.value === '2' ? '30th' : '15th'} payroll cutoff · ${new Date(month + '-01T00:00:00').toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}` : 'Choose a month';
      warn = !/^\d{4}-\d{2}$/.test(month);
    } else {
      const from = form.elements.from.value, to = form.elements.to.value;
      if (!from || !to) { days = 'Choose the From and To dates'; warn = true; }
      else if (to < from) { days = 'The To date is before the From date'; warn = true; }
      else {
        const n = Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86400000) + 1;
        days = `${range(from, to)} · ${n} day${n === 1 ? '' : 's'}${n > MAX_DAYS ? ` · at most ${MAX_DAYS}` : ''}`;
        warn = n > MAX_DAYS;
      }
    }
    sumDays.textContent = days; sumBox.classList.toggle('is-warn', warn);
    // (phones: the cutoff chips follow the cutoff chosen)
    chips.forEach((chip) => { const on = chip.dataset.period === form.elements.period.value; chip.setAttribute('aria-checked', String(on)); chip.tabIndex = on ? 0 : -1; });
  };
  const pick = (choice, focus) => {
    mode = choice.dataset.mode; modeBox.dataset.on = mode;
    choices.forEach((b) => { b.setAttribute('aria-checked', String(b === choice)); b.tabIndex = b === choice ? 0 : -1; });
    cutoffBox.hidden = mode !== 'cutoff'; customBox.hidden = mode !== 'custom';
    said.textContent = ''; said.className = 'att-dl-said';
    if (focus) choice.focus();
    sum();
  };
  choices.forEach((choice, i) => {
    choice.addEventListener('click', () => pick(choice));
    choice.addEventListener('keydown', (event) => { // (arrow keys move between the two, as radio buttons do)
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
      event.preventDefault(); pick(choices[(i + 1) % choices.length], true);
    });
  });
  modeBox.dataset.on = mode;
  // phones: the cutoff chips set the Cutoff choice; ‹ › step the month; a tap on the month opens the phone's own picker
  chips.forEach((chip, i) => {
    const choose = (target, focus) => { form.elements.period.value = target.dataset.period; form.elements.period.dispatchEvent(new Event('change', { bubbles: true })); if (focus) target.focus(); };
    chip.addEventListener('click', () => choose(chip));
    chip.addEventListener('keydown', (event) => {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
      event.preventDefault(); choose(chips[(i + 1) % chips.length], true);
    });
  });
  dialog.querySelectorAll('[data-step]').forEach((step) => step.addEventListener('click', () => {
    const input = form.elements.month, [y, m] = (/^\d{4}-\d{2}$/.test(input.value) ? input.value : thisMonth).split('-').map(Number);
    const next = new Date(y, m - 1 + Number(step.dataset.step), 1);
    input.value = next.getFullYear() + '-' + String(next.getMonth() + 1).padStart(2, '0');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }));
  form.elements.month.addEventListener('click', () => { if (phoneSize() && form.elements.month.showPicker) try { form.elements.month.showPicker(); } catch { /* (the phone opens its own) */ } });
  form.addEventListener('input', sum); form.addEventListener('change', sum);

  const style = document.createElement('style');
  style.textContent = `
    .att-dl-open { display: inline-flex; align-items: center; gap: 8px; }
    .att-dl-open svg { width: 16px; height: 16px; }
    .att-dl-open .att-dl-open-text { display: contents; }
    .att-dl-open :is(.att-dl-open-icon, .att-dl-open-go), .att-dl-open .att-dl-open-text small { display: none; }
    /* computers: the button beside "Manage admin accounts" in its shape and size (admin-employees-web.css: 42px, 13px
       corners, soft colour, a light border), in Excel green - a small green tile with the file icon, the words; it lifts a
       little when pointed at and presses in when clicked (owner, 2026-11-13: "redesign the button of the download
       attendance make it modern and professional"; chose "Page button, soft green") */
    @media (min-width: 701px) {
      html body.admin-employees-page #paDirectoryCard #attendanceDownload.att-dl-open,
      html[data-theme] body.admin-employees-page #paDirectoryCard #attendanceDownload.att-dl-open:is(:hover, :focus, :focus-visible, :active) {
        --dlw-green: #17856d; --dlw-ink: #116b58;
        display: inline-flex; align-items: center; gap: 10px; flex: none; box-sizing: border-box; height: 42px; margin: 0; padding: 0 16px 0 6px;
        border: 0; border-radius: 13px; outline: none; transform: none;
        background: color-mix(in srgb, var(--dlw-green) 9%, var(--ew-surface, #fff)); color: var(--dlw-ink);
        box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--dlw-green) 26%, transparent); font: inherit; font-size: 13px; font-weight: 750; cursor: pointer;
        transition: background-color .15s ease, box-shadow .18s ease, transform .15s ease;
      }
      html[data-theme=dark] body.admin-employees-page #paDirectoryCard #attendanceDownload.att-dl-open,
      html[data-theme=dark] body.admin-employees-page #paDirectoryCard #attendanceDownload.att-dl-open:is(:hover, :focus, :focus-visible, :active) { --dlw-green: #34d399; --dlw-ink: #6ee7b7; }
      html[data-theme] body.admin-employees-page #paDirectoryCard #attendanceDownload.att-dl-open:hover {
        background: color-mix(in srgb, var(--dlw-green) 15%, var(--ew-surface, #fff)); transform: translateY(-1px);
        box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--dlw-green) 38%, transparent), 0 10px 20px -14px color-mix(in srgb, var(--dlw-green) 80%, transparent);
      }
      html[data-theme] body.admin-employees-page #paDirectoryCard #attendanceDownload.att-dl-open:active { transform: scale(.97); }
      html[data-theme] body.admin-employees-page #paDirectoryCard #attendanceDownload.att-dl-open:focus-visible { outline: 2px solid var(--dlw-green); outline-offset: 2px; }
      html body.admin-employees-page #paDirectoryCard #attendanceDownload .att-dl-open-arrow { display: none; }
      html body.admin-employees-page #paDirectoryCard #attendanceDownload .att-dl-open-icon {
        display: grid; place-items: center; width: 30px; height: 30px; border-radius: 9px; background: #17856d; color: #fff;
        box-shadow: 0 6px 12px -8px #17856dcc;
      }
      html body.admin-employees-page #paDirectoryCard #attendanceDownload .att-dl-open-icon svg { width: 17px; height: 17px; stroke-width: 2.2; }
    }
    @media (min-width: 701px) and (prefers-reduced-motion: reduce) { html[data-theme] body.admin-employees-page #paDirectoryCard #attendanceDownload.att-dl-open:is(:hover, :active) { transform: none; } }
    /* phones: the action card - a card like the employee cards (the page's own --em- colours), the green Excel tile, the
       words and what the file is, an arrow; a gap before All | In | Late | Not in */
    @media (max-width: 700px) {
      html body.admin-employees-page #attendanceDownload.att-dl-open,
      html[data-theme=dark] body.admin-employees-page #attendanceDownload.att-dl-open {
        --dlb-tile: #e6f5ee; --dlb-tile-ink: #17663f;
        display: grid; grid-template-columns: 44px minmax(0, 1fr) 30px; align-items: center; column-gap: 12px; box-sizing: border-box;
        width: 100%; min-height: 66px; margin: 0 0 12px; padding: 10px 12px 10px 11px; border: 0; border-radius: 18px; outline: 0;
        background: var(--em-surface, #fff); color: var(--em-ink, #172033); font: inherit; text-align: left; cursor: pointer;
        box-shadow: inset 0 0 0 1px var(--em-line, #e3e8f2), 0 1px 2px #1018280a, 0 10px 24px -20px #1e2a5a4d;
        transform: none; -webkit-tap-highlight-color: transparent; transition: transform .15s ease, box-shadow .15s ease;
      }
      html[data-theme=dark] body.admin-employees-page #attendanceDownload.att-dl-open { --dlb-tile: #10291f; --dlb-tile-ink: #6ee7b7; box-shadow: inset 0 0 0 1px var(--em-line, #2c3a50); }
      html[data-theme] body.admin-employees-page #attendanceDownload.att-dl-open:active { transform: scale(.98); }
      html[data-theme] body.admin-employees-page #attendanceDownload.att-dl-open:focus-visible { outline: 0; box-shadow: inset 0 0 0 1px var(--em-line, #e3e8f2), 0 0 0 3px color-mix(in srgb, var(--em-brand, #5a55e0) 35%, transparent); }
      html body.admin-employees-page #attendanceDownload .att-dl-open-arrow { display: none; }
      html body.admin-employees-page #attendanceDownload .att-dl-open-icon { display: grid; place-items: center; width: 44px; height: 44px; border-radius: 13px; background: var(--dlb-tile); color: var(--dlb-tile-ink); }
      html body.admin-employees-page #attendanceDownload .att-dl-open-icon svg { width: 22px; height: 22px; }
      html body.admin-employees-page #attendanceDownload .att-dl-open-text { display: grid; gap: 2px; min-width: 0; }
      html body.admin-employees-page #attendanceDownload .att-dl-open-text span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 15px; line-height: 20px; font-weight: 800; letter-spacing: -.01em; color: var(--em-ink, #172033); }
      html body.admin-employees-page #attendanceDownload .att-dl-open-text small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12.5px; line-height: 17px; font-weight: 600; color: var(--em-muted, #5a6981); }
      html body.admin-employees-page #attendanceDownload .att-dl-open-go { display: grid; place-items: center; width: 30px; height: 30px; border-radius: 10px; background: var(--em-soft, #f5f7fc); color: var(--em-muted, #5a6981); }
      html body.admin-employees-page #attendanceDownload .att-dl-open-go svg { width: 16px; height: 16px; stroke-width: 2.4; }
    }
    @media (max-width: 700px) and (prefers-reduced-motion: reduce) { html body.admin-employees-page #attendanceDownload.att-dl-open { transition: none; } }
    /* (not while the admin accounts are shown - body[data-pa-admins], set by the page - on phones and computers; owner,
       2026-11-13: "when i click the manage admin accounts the download attendance will be not show". Back to employees
       brings it back.) */
    html body.admin-employees-page[data-pa-admins] #attendanceDownload.att-dl-open:not(#_) { display: none; }
    @keyframes attDlIn { from { opacity: 0; transform: translateY(12px) scale(.985); } }
    @keyframes attDlSpin { to { transform: rotate(360deg); } }
    @keyframes attDlShake { 20%, 60% { transform: translateX(-5px); } 40%, 80% { transform: translateX(5px); } }
    @keyframes attDlPop { from { transform: scale(.4); opacity: 0; } }
    html body dialog.att-dl {
      --ad-ink: #0f172a; --ad-muted: #64748b; --ad-line: #e4e9f1; --ad-surface: #ffffff; --ad-soft: #f6f8fb; --ad-field: #ffffff; --ad-field-line: #d7dce6;
      --ad-accent: #0d9488; --ad-accent-soft: #e8f6f4; --ad-accent-ring: #0d948826; --ad-green: #17856d; --ad-green-dark: #116b58; --ad-green-soft: #e6f5ee; --ad-green-ink: #17663f;
      --ad-rose: #be123c; --ad-amber: #b45309; --ad-amber-soft: #fff7e6;
      --ad-head: linear-gradient(120deg, #0f1e3d 0%, #12306a 55%, #0f5f6b 100%);
      --ad-chev: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%2364748b' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E");
      color-scheme: light; box-sizing: border-box; width: min(520px, calc(100vw - 32px)); max-width: none; max-height: calc(100dvh - 32px); margin: auto; padding: 0;
      border: 0; border-radius: 22px; background: var(--ad-surface); color: var(--ad-ink);
      box-shadow: 0 32px 70px -26px #0b142b80, 0 0 0 1px #0f172a0f; overflow-x: hidden; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: none;
    }
    html body dialog.att-dl::-webkit-scrollbar { display: none; }
    html body dialog.att-dl[open] { animation: attDlIn .22s cubic-bezier(.2, .8, .2, 1); }
    /* closing on computers: shrinks a little and fades out, the dimmed page clearing with it */
    @keyframes attDlOut { to { opacity: 0; transform: scale(.96); } }
    @keyframes attDlClear { to { opacity: 0; } }
    html body dialog.att-dl.is-leaving { animation: attDlOut .2s cubic-bezier(.4, 0, 1, 1) forwards; pointer-events: none; }
    html body dialog.att-dl.is-leaving::backdrop { animation: attDlClear .2s ease forwards; }
    html body dialog.att-dl:focus { outline: 0; }
    html body dialog.att-dl::backdrop { background: #0b142b6b; }
    html[data-theme=dark] body dialog.att-dl {
      --ad-ink: #edf2fb; --ad-muted: #8d9bb4; --ad-line: #243045; --ad-surface: #161f2e; --ad-soft: #111a28; --ad-field: #0f1724; --ad-field-line: #2b3a52;
      --ad-accent: #2dd4bf; --ad-accent-soft: #10302f; --ad-accent-ring: #2dd4bf2e; --ad-green-soft: #10291f; --ad-green-ink: #6ee7b7;
      --ad-rose: #fb7185; --ad-amber: #fbbf24; --ad-amber-soft: #2a2110;
      --ad-head: linear-gradient(120deg, #0a1834 0%, #10264d 55%, #0f3b56 100%);
      --ad-chev: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%238d9bb4' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E");
      color-scheme: dark; box-shadow: 0 32px 70px -26px #000, 0 0 0 1px #ffffff14;
    }
    html body dialog.att-dl .att-dl-form { display: block; margin: 0; padding: 0; }
    html body dialog.att-dl svg { display: block; flex: none; }

    /* the header: navy, as every other window (it was indigo-violet with a circle in the corner until 2026-12-04: owner,
       a picture of it, "this one is not the same design on the others fix it"; chose "Navy, blocks, teal" - the chosen
       option, the rings and the icons teal in place of indigo; the green Excel tile and Download Excel stay green) */
    html body dialog.att-dl .att-dl-head {
      position: relative; display: grid; grid-template-columns: 48px minmax(0, 1fr); align-items: center; column-gap: 14px;
      margin: 0; padding: 14px 76px 14px 24px; background: var(--ad-head); color: #fff; /* (14px: the icon and the title in line with the x, which sits 20px down in every window - close-buttons.css) */
    }
    html body dialog.att-dl .att-dl-icon {
      display: grid; place-items: center; width: 48px; height: 48px; border-radius: 15px; background: #ffffff26; color: #fff;
      box-shadow: inset 0 0 0 1px #ffffff40, 0 10px 20px -14px #061226;
    }
    html body dialog.att-dl .att-dl-icon svg { width: 24px; height: 24px; }
    html body dialog.att-dl .att-dl-head h3 { margin: 0; font-size: 20px; line-height: 25px; font-weight: 800; letter-spacing: -.02em; color: #fff; }
    html body dialog.att-dl .att-dl-x { position: absolute; top: 50%; right: 20px; margin: -18px 0 0; }
    @media (min-width: 701px) {
      html body dialog.att-dl .att-dl-head {
        --wb-place: right 64px center / auto calc(100% + 28px) no-repeat;
        isolation: isolate; background: var(--ph-blocks) var(--wb-place), var(--ad-head);
      }
      html body dialog.att-dl .att-dl-head::before,
      html body dialog.att-dl .att-dl-head::after { content: ''; position: absolute; inset: 0; z-index: -1; background: var(--ph-teal-a) var(--wb-place); pointer-events: none; }
      html body dialog.att-dl .att-dl-head::after { background-image: var(--ph-teal-b); }
    }
    @keyframes attDlFloat { from { transform: translateY(0); } to { transform: translateY(-6px); } }
    @media (min-width: 701px) and (prefers-reduced-motion: no-preference) {
      html body dialog.att-dl .att-dl-head::before { animation: attDlFloat 1.8s ease-in-out .5s infinite alternate both; }
      html body dialog.att-dl .att-dl-head::after { animation: attDlFloat 2.1s ease-in-out 1.1s infinite alternate both; }
    }

    /* the body */
    html body dialog.att-dl .att-dl-body { display: grid; gap: 16px; padding: 22px 24px 20px; }
    html body dialog.att-dl .att-dl-name { display: block; margin: 0; font-size: 11.5px; line-height: 16px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: var(--ad-muted); }
    html body dialog.att-dl .att-dl-body > .att-dl-name { margin-bottom: -6px; }
    /* "Which days": two choice cards */
    html body dialog.att-dl .att-dl-mode { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin: 0; padding: 0; background: none; border-radius: 0; }
    html body dialog.att-dl .att-dl-mode button {
      position: relative; box-sizing: border-box; display: grid; grid-template-columns: 38px minmax(0, 1fr); align-items: center; column-gap: 12px;
      width: 100%; min-height: 66px; margin: 0; padding: 12px 34px 12px 12px; border: 1px solid var(--ad-line); border-radius: 16px;
      background: var(--ad-field); color: var(--ad-ink); font: inherit; text-align: left; box-shadow: 0 1px 2px #0f172a0a; cursor: pointer;
      transition: border-color .15s ease, background-color .15s ease, box-shadow .15s ease;
    }
    html body dialog.att-dl .att-dl-mode button:hover { border-color: color-mix(in srgb, var(--ad-accent) 45%, var(--ad-line)); }
    html body dialog.att-dl .att-dl-mode button:focus-visible { outline: 0; box-shadow: 0 0 0 3px var(--ad-accent-ring); }
    html body dialog.att-dl .att-dl-mode button[aria-checked="true"] { border-color: var(--ad-accent); background: var(--ad-accent-soft); box-shadow: 0 0 0 3px var(--ad-accent-ring); }
    html body dialog.att-dl .att-dl-mode-icon { display: grid; place-items: center; width: 38px; height: 38px; border-radius: 12px; background: var(--ad-soft); color: var(--ad-muted); transition: background-color .15s ease, color .15s ease; }
    html body dialog.att-dl .att-dl-mode-icon svg { width: 20px; height: 20px; }
    html body dialog.att-dl .att-dl-mode button[aria-checked="true"] .att-dl-mode-icon { background: var(--ad-accent); color: #fff; }
    html[data-theme=dark] body dialog.att-dl .att-dl-mode button[aria-checked="true"] .att-dl-mode-icon { color: #12162e; }
    html body dialog.att-dl .att-dl-mode-text { display: grid; gap: 2px; min-width: 0; }
    html body dialog.att-dl .att-dl-mode-text b { font-size: 14.5px; line-height: 19px; font-weight: 800; color: var(--ad-ink); }
    html body dialog.att-dl .att-dl-mode-text small { font-size: 12.5px; line-height: 17px; font-weight: 600; color: var(--ad-muted); }
    html body dialog.att-dl .att-dl-tick {
      position: absolute; top: 10px; right: 10px; display: grid; place-items: center; width: 20px; height: 20px; border-radius: 50%;
      background: var(--ad-accent); color: #fff; opacity: 0; transform: scale(.4); transition: opacity .15s ease, transform .2s cubic-bezier(.2, .8, .2, 1.4);
    }
    html[data-theme=dark] body dialog.att-dl .att-dl-tick { color: #12162e; }
    html body dialog.att-dl .att-dl-tick svg { width: 12px; height: 12px; stroke-width: 3; }
    html body dialog.att-dl .att-dl-mode button[aria-checked="true"] .att-dl-tick { opacity: 1; transform: none; }
    /* the fields */
    html body dialog.att-dl .att-dl-row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    html body dialog.att-dl .att-dl-row[hidden] { display: none; }
    html body dialog.att-dl .att-dl-field { display: grid; gap: 7px; min-width: 0; margin: 0; }
    html body dialog.att-dl .att-dl-control { position: relative; display: block; }
    html body dialog.att-dl .att-dl-control > svg { position: absolute; top: 50%; left: 13px; width: 18px; height: 18px; margin-top: -9px; color: var(--ad-muted); pointer-events: none; }
    html body dialog.att-dl .att-dl-control :is(input, select) {
      display: block; width: 100%; box-sizing: border-box; height: 46px; min-height: 0; margin: 0; padding: 0 12px 0 40px;
      border: 1px solid var(--ad-field-line); border-radius: 12px; outline: 0; background-color: var(--ad-field); color: var(--ad-ink);
      font: inherit; font-size: 14px; font-weight: 700; box-shadow: none; transition: border-color .15s ease, box-shadow .15s ease;
    }
    html body dialog.att-dl .att-dl-control select { appearance: none; -webkit-appearance: none; padding-right: 38px; background-image: var(--ad-chev); background-repeat: no-repeat; background-position: right 12px center; background-size: 16px; cursor: pointer; }
    html body dialog.att-dl .att-dl-control :is(input, select):hover { border-color: color-mix(in srgb, var(--ad-accent) 35%, var(--ad-field-line)); }
    html body dialog.att-dl .att-dl-control :is(input, select):focus { border-color: var(--ad-accent); box-shadow: 0 0 0 3px var(--ad-accent-ring); }
    html body dialog.att-dl .att-dl-control:focus-within > svg { color: var(--ad-accent); }
    /* (dark: theme.css paints every field its own dark blue with !important and drops the select's arrow - not here) */
    html[data-theme=dark] body dialog.att-dl:not(#_) .att-dl-control :is(input, select) { background: var(--ad-field) !important; color: var(--ad-ink) !important; border-color: var(--ad-field-line) !important; }
    html[data-theme=dark] body dialog.att-dl:not(#_) .att-dl-control select { background: var(--ad-chev) no-repeat right 12px center / 16px, var(--ad-field) !important; }
    html[data-theme=dark] body dialog.att-dl:not(#_) .att-dl-control :is(input, select):hover { border-color: color-mix(in srgb, var(--ad-accent) 35%, var(--ad-field-line)) !important; }
    html[data-theme=dark] body dialog.att-dl:not(#_) .att-dl-control :is(input, select):focus { border-color: var(--ad-accent) !important; }
    /* the summary: what the file will hold */
    html body dialog.att-dl .att-dl-sum {
      display: grid; grid-template-columns: 38px minmax(0, 1fr) auto; align-items: center; column-gap: 12px; margin: 2px 0 0; padding: 12px 14px;
      border-radius: 14px; background: var(--ad-soft); box-shadow: inset 0 0 0 1px var(--ad-line);
    }
    html body dialog.att-dl .att-dl-sum-icon { display: grid; place-items: center; width: 38px; height: 38px; border-radius: 11px; background: var(--ad-green-soft); color: var(--ad-green-ink); }
    html body dialog.att-dl .att-dl-sum-icon svg { width: 20px; height: 20px; }
    html body dialog.att-dl .att-dl-sum-text { display: grid; gap: 1px; min-width: 0; }
    html body dialog.att-dl .att-dl-sum-text b { font-size: 13.5px; line-height: 18px; font-weight: 800; color: var(--ad-ink); }
    html body dialog.att-dl .att-dl-sum-text small { font-size: 12.5px; line-height: 17px; font-weight: 600; color: var(--ad-muted); overflow-wrap: anywhere; }
    html body dialog.att-dl .att-dl-sum em { padding: 3px 8px; border-radius: 999px; background: var(--ad-green-soft); color: var(--ad-green-ink); font-size: 11.5px; line-height: 16px; font-weight: 800; font-style: normal; }
    html body dialog.att-dl .att-dl-sum.is-warn { background: var(--ad-amber-soft); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--ad-amber) 30%, transparent); }
    html body dialog.att-dl .att-dl-sum.is-warn .att-dl-sum-text small { color: var(--ad-amber); }
    /* a message: an error in rose, "Downloaded" in green (nothing takes room while there is none) */
    html body dialog.att-dl .att-dl-said { margin: 0; font-size: 13px; line-height: 18px; font-weight: 700; color: var(--ad-rose); }
    html body dialog.att-dl .att-dl-said:empty { height: 0; margin-top: -16px; overflow: hidden; }
    html body dialog.att-dl .att-dl-said.is-ok { color: var(--ad-green-ink); }

    /* the foot: Cancel, Download Excel */
    html body dialog.att-dl .att-dl-foot { display: flex; justify-content: flex-end; gap: 10px; margin: 0; padding: 14px 24px 18px; border-top: 1px solid var(--ad-line); background: var(--ad-soft); }
    html body dialog.att-dl .att-dl-foot button {
      display: inline-flex; align-items: center; justify-content: center; gap: 8px; width: auto; min-height: 44px; margin: 0; padding: 0 18px;
      border-radius: 12px; font: inherit; font-size: 14.5px; font-weight: 800; letter-spacing: -.01em; white-space: nowrap; cursor: pointer; box-shadow: none;
      transition: background-color .15s ease, border-color .15s ease, box-shadow .15s ease, transform .1s ease;
    }
    html body dialog.att-dl .att-dl-foot button:active { transform: scale(.98); }
    html body dialog.att-dl .att-dl-cancel { border: 1px solid var(--ad-field-line); background: var(--ad-field); color: var(--ad-ink); }
    html body dialog.att-dl .att-dl-cancel:hover { border-color: color-mix(in srgb, var(--ad-ink) 25%, var(--ad-field-line)); }
    html body dialog.att-dl .att-dl-go { min-width: 182px; border: 0; background: var(--ad-green); color: #fff; box-shadow: 0 12px 22px -14px #17856dcc; }
    html body dialog.att-dl .att-dl-go:hover { background: var(--ad-green-dark); }
    html body dialog.att-dl .att-dl-go:focus-visible { outline: 0; box-shadow: 0 0 0 3px #17856d40; }
    html body dialog.att-dl .att-dl-go-icon { display: grid; place-items: center; width: 18px; height: 18px; }
    html body dialog.att-dl .att-dl-go-icon svg { width: 18px; height: 18px; stroke-width: 2.4; }
    html body dialog.att-dl .att-dl-go[data-state="busy"] { cursor: progress; }
    html body dialog.att-dl .att-dl-go[data-state="busy"] .att-dl-go-icon { border: 2.5px solid #ffffff55; border-top-color: #fff; border-radius: 50%; box-sizing: border-box; animation: attDlSpin .7s linear infinite; }
    html body dialog.att-dl .att-dl-go[data-state="busy"] .att-dl-go-icon svg { display: none; }
    html body dialog.att-dl .att-dl-go[data-state="done"] .att-dl-go-icon { animation: attDlPop .3s cubic-bezier(.2, .8, .2, 1.4); }
    html body dialog.att-dl .att-dl-go[data-state="error"] { animation: attDlShake .4s ease; }
    html body dialog.att-dl .att-dl-go:disabled { opacity: 1; }

    /* the Employee field: a button that opens the app's own list (the hidden select keeps the choice) */
    @keyframes attDlPickDown { from { opacity: 0; transform: translateY(-6px); } }
    @keyframes attDlPickUp { from { opacity: 0; transform: translateY(6px); } }
    html body dialog.att-dl .att-dl-who { position: relative; }
    html body dialog.att-dl .att-dl-control select[hidden] { display: none; } /* (the fields' display: block would draw it) */
    html body dialog.att-dl .att-dl-who-btn {
      display: block; width: 100%; box-sizing: border-box; height: 46px; min-height: 0; margin: 0; padding: 0 40px; border: 1px solid var(--ad-field-line); border-radius: 12px;
      background: var(--ad-field); color: var(--ad-ink); font: inherit; font-size: 14px; font-weight: 700; text-align: left; box-shadow: none; cursor: pointer;
      transition: border-color .15s ease, box-shadow .15s ease;
    }
    html body dialog.att-dl .att-dl-who-btn > span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    html body dialog.att-dl .att-dl-who-btn:hover { border-color: color-mix(in srgb, var(--ad-accent) 35%, var(--ad-field-line)); }
    html body dialog.att-dl .att-dl-who-btn:is(:focus-visible, [aria-expanded="true"]) { outline: 0; border-color: var(--ad-accent); box-shadow: 0 0 0 3px var(--ad-accent-ring); }
    html body dialog.att-dl .att-dl-who .att-dl-control:has([aria-expanded="true"]) > svg { color: var(--ad-accent); }
    html body dialog.att-dl .att-dl-who-chev { position: absolute; top: 50%; right: 12px; width: 16px; height: 16px; margin-top: -8px; color: var(--ad-muted); pointer-events: none; transition: transform .2s ease; }
    html body dialog.att-dl .att-dl-who-chev svg { width: 16px; height: 16px; stroke-width: 2.4; }
    html body dialog.att-dl .att-dl-who-btn[aria-expanded="true"] + .att-dl-who-chev { transform: rotate(180deg); color: var(--ad-accent); }
    /* the list: computers, a panel under the field (or above it); placed by the script */
    html body dialog.att-dl .att-dl-pick {
      position: fixed; z-index: 6; box-sizing: border-box; display: flex; flex-direction: column; min-height: 0; margin: 0; padding: 0;
      border-radius: 16px; background: var(--ad-surface); color: var(--ad-ink); box-shadow: 0 24px 60px -18px #0b142b85, 0 0 0 1px var(--ad-line); overflow: hidden;
      overscroll-behavior: contain; /* (it sits over the page, not inside the window: a swipe on it never reaches the page - a sideways one would go back a page) */
      animation: attDlPickDown .16s cubic-bezier(.2, .8, .2, 1);
    }
    html[data-theme=dark] body dialog.att-dl .att-dl-pick { background: #1a2436; box-shadow: 0 24px 60px -18px #000, 0 0 0 1px #2b3a52; }
    html body dialog.att-dl .att-dl-pick[data-up="true"] { animation-name: attDlPickUp; }
    html body dialog.att-dl .att-dl-pick[hidden], html body dialog.att-dl .att-dl-pick-head { display: none; }
    html body dialog.att-dl .att-dl-pick-search { position: relative; display: block; flex: none; margin: 0; padding: 10px 10px 9px; border-bottom: 1px solid var(--ad-line); }
    html body dialog.att-dl .att-dl-pick-search svg { position: absolute; top: 50%; left: 22px; width: 17px; height: 17px; margin-top: -8px; color: var(--ad-muted); pointer-events: none; }
    html body dialog.att-dl .att-dl-pick-search input {
      display: block; width: 100%; box-sizing: border-box; height: 40px; min-height: 0; margin: 0; padding: 0 12px 0 38px; border: 1px solid var(--ad-field-line); border-radius: 11px; outline: 0;
      background: var(--ad-field); color: var(--ad-ink); font: inherit; font-size: 14px; font-weight: 600; box-shadow: none; -webkit-appearance: none; appearance: none;
    }
    html body dialog.att-dl .att-dl-pick-search input:focus { border-color: var(--ad-accent); box-shadow: 0 0 0 3px var(--ad-accent-ring); }
    html body dialog.att-dl .att-dl-pick-search input::placeholder { color: var(--ad-muted); font-weight: 600; opacity: 1; }
    html[data-theme=dark] body dialog.att-dl:not(#_) .att-dl-pick-search input { background: var(--ad-field) !important; color: var(--ad-ink) !important; border-color: var(--ad-field-line) !important; }
    html[data-theme=dark] body dialog.att-dl:not(#_) .att-dl-pick-search input:focus { border-color: var(--ad-accent) !important; }
    html body dialog.att-dl .att-dl-pick-list { flex: 1 1 auto; min-height: 0; margin: 0; padding: 6px; list-style: none; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; }
    html body dialog.att-dl .att-dl-pick-list > li {
      display: grid; grid-template-columns: 38px minmax(0, 1fr) 22px; align-items: center; column-gap: 12px; margin: 0; padding: 8px 10px; border-radius: 11px;
      list-style: none; cursor: pointer; transition: background-color .12s ease;
    }
    html body dialog.att-dl .att-dl-pick-list > li[hidden] { display: none; }
    html body dialog.att-dl .att-dl-pick-list > li.is-active { background: var(--ad-soft); }
    html body dialog.att-dl .att-dl-pick-list > li[aria-selected="true"] { background: var(--ad-accent-soft); }
    html body dialog.att-dl .att-dl-pick-list > li[data-value="all"]:not([hidden]) { position: relative; margin-bottom: 9px; }
    html body dialog.att-dl .att-dl-pick-list > li[data-value="all"]::after { content: ''; position: absolute; left: 10px; right: 10px; bottom: -5px; height: 1px; background: var(--ad-line); }
    html body dialog.att-dl .att-dl-pick-face {
      display: grid; place-items: center; width: 38px; height: 38px; border-radius: 50%; overflow: hidden;
      background: var(--f-bg, #e0e7ff); color: var(--f-ink, #3730a3); font-size: 13px; font-weight: 800; letter-spacing: .02em;
    }
    html[data-theme=dark] body dialog.att-dl .att-dl-pick-face { background: color-mix(in srgb, var(--f-ink, #3730a3) 60%, #172131); color: var(--f-bg, #e0e7ff); }
    html body dialog.att-dl .att-dl-pick-face img { display: block; width: 100%; height: 100%; object-fit: cover; }
    html[data-theme] body dialog.att-dl .att-dl-pick-face.is-all { border-radius: 12px; background: var(--ad-accent); color: #fff; }
    html[data-theme=dark] body dialog.att-dl .att-dl-pick-face.is-all { color: #12162e; }
    html body dialog.att-dl .att-dl-pick-face.is-all svg { width: 20px; height: 20px; }
    html body dialog.att-dl .att-dl-pick-text { display: grid; gap: 1px; min-width: 0; }
    html body dialog.att-dl .att-dl-pick-text b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; line-height: 19px; font-weight: 800; color: var(--ad-ink); }
    html body dialog.att-dl .att-dl-pick-text small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12.5px; line-height: 17px; font-weight: 600; color: var(--ad-muted); }
    html body dialog.att-dl .att-dl-pick-list > li[aria-selected="true"] .att-dl-pick-text b { color: var(--ad-accent); }
    html body dialog.att-dl .att-dl-pick-tick {
      display: grid; place-items: center; width: 22px; height: 22px; border-radius: 50%; background: var(--ad-accent); color: #fff;
      opacity: 0; transform: scale(.5); transition: opacity .15s ease, transform .2s cubic-bezier(.2, .8, .2, 1.4);
    }
    html[data-theme=dark] body dialog.att-dl .att-dl-pick-tick { color: #12162e; }
    html body dialog.att-dl .att-dl-pick-tick svg { width: 12px; height: 12px; stroke-width: 3; }
    html body dialog.att-dl .att-dl-pick-list > li[aria-selected="true"] .att-dl-pick-tick { opacity: 1; transform: none; }
    html body dialog.att-dl .att-dl-pick-none { margin: 0; padding: 18px 16px 22px; text-align: center; font-size: 13px; font-weight: 700; color: var(--ad-muted); }
    html body dialog.att-dl .att-dl-pick-none[hidden] { display: none; }

    /* (the phones' own pieces - the month's ‹ ›, the cutoff chips - are not drawn on computers) */
    html body dialog.att-dl :is(.att-dl-step, .att-dl-chipfield) { display: none; }

    /* phones: a bottom sheet, as the Overview's phone sheets */
    @keyframes attDlUp { from { transform: translateY(100%); } }
    @keyframes attDlPickIn { from { transform: translateX(100%); } }
    @keyframes attDlShadeIn { from { opacity: 0; } }
    @media (max-width: 700px) {
      html body dialog.att-dl {
        --ad-track: #eef1f7; --ad-pill: #ffffff;
        position: fixed; inset: auto 0 0 0; width: 100%; max-width: 100%; max-height: 90dvh; margin: 0; border-radius: 24px 24px 0 0;
        box-shadow: 0 -20px 50px -18px #0b142b80;
      }
      html[data-theme=dark] body dialog.att-dl { --ad-track: #0f1724; --ad-pill: #27334c; box-shadow: 0 -20px 50px -18px #000, 0 0 0 1px #ffffff14; }
      html body dialog.att-dl[open] { animation: attDlUp .32s cubic-bezier(.2, .8, .2, 1); }
      html body dialog.att-dl::backdrop { background: #0b142b8c; }
      /* the header: a grab handle, the icon, the title; no x (pull down, tap above, Esc) */
      html body dialog.att-dl .att-dl-head { grid-template-columns: 44px minmax(0, 1fr); column-gap: 13px; padding: 27px 20px 18px; }
      html body dialog.att-dl .att-dl-head::before { content: ''; position: absolute; top: 9px; left: 50%; width: 40px; height: 5px; margin-left: -20px; border-radius: 999px; background: #ffffffa6; }
      html body dialog.att-dl .att-dl-icon { width: 44px; height: 44px; border-radius: 14px; }
      html body dialog.att-dl .att-dl-icon svg { width: 22px; height: 22px; }
      html body dialog.att-dl .att-dl-head h3 { font-size: 19px; line-height: 24px; }
      html body dialog.att-dl .att-dl-x { display: none; }
      html body dialog.att-dl .att-dl-body { gap: 14px; padding: 18px; }
      html body dialog.att-dl .att-dl-said:empty { margin-top: -14px; }
      html body dialog.att-dl .att-dl-row { grid-template-columns: 1fr; gap: 14px; }
      /* By cutoff | Custom dates: one switch with a gliding pill */
      html body dialog.att-dl .att-dl-mode { position: relative; gap: 0; padding: 4px; border-radius: 15px; background: var(--ad-track); box-shadow: inset 0 0 0 1px var(--ad-line); }
      html body dialog.att-dl .att-dl-mode::before {
        content: ''; position: absolute; top: 4px; bottom: 4px; left: 4px; width: calc(50% - 4px); border-radius: 11px; background: var(--ad-pill);
        box-shadow: 0 1px 2px #0f172a14, 0 6px 14px -8px #1e2a5a59; transition: transform .28s cubic-bezier(.2, .8, .2, 1);
      }
      html body dialog.att-dl .att-dl-mode[data-on="custom"]::before { transform: translateX(100%); }
      html body dialog.att-dl .att-dl-mode button, html body dialog.att-dl .att-dl-mode button[aria-checked="true"] {
        position: relative; z-index: 1; display: flex; align-items: center; justify-content: center; gap: 8px; min-height: 44px; padding: 0 8px;
        border: 0; border-radius: 11px; background: transparent; box-shadow: none; color: var(--ad-muted);
      }
      html body dialog.att-dl .att-dl-mode button[aria-checked="true"] { color: var(--ad-accent); }
      html body dialog.att-dl .att-dl-mode button:focus-visible { box-shadow: 0 0 0 3px var(--ad-accent-ring); }
      html[data-theme] body dialog.att-dl .att-dl-mode-icon, html[data-theme] body dialog.att-dl .att-dl-mode button[aria-checked="true"] .att-dl-mode-icon { width: auto; height: auto; border-radius: 0; background: none; color: inherit; }
      html body dialog.att-dl .att-dl-mode-icon svg { width: 18px; height: 18px; }
      html body dialog.att-dl .att-dl-mode-text b { font-size: 14px; color: inherit; }
      html body dialog.att-dl .att-dl-mode-text small, html body dialog.att-dl .att-dl-tick { display: none; }
      /* the month: ‹ November 2026 › */
      html body dialog.att-dl .att-dl-cutoff .att-dl-control:has(.att-dl-step) { display: grid; grid-template-columns: 46px minmax(0, 1fr) 46px; gap: 8px; }
      html body dialog.att-dl .att-dl-cutoff .att-dl-control:has(.att-dl-step) > svg { display: none; }
      html body dialog.att-dl .att-dl-step {
        display: grid; place-items: center; width: 46px; height: 46px; margin: 0; padding: 0; border: 1px solid var(--ad-field-line); border-radius: 12px;
        background: var(--ad-field); color: var(--ad-ink); box-shadow: none; cursor: pointer; transition: transform .1s ease;
      }
      html body dialog.att-dl .att-dl-step[data-step="-1"] { order: -1; } /* (after the month in the page, so "Month" names the month box; drawn before it) */
      html body dialog.att-dl .att-dl-step svg { width: 18px; height: 18px; stroke-width: 2.4; }
      html body dialog.att-dl .att-dl-step:active { transform: scale(.94); }
      html body dialog.att-dl .att-dl-cutoff .att-dl-control input[name=month] { padding: 0 10px; text-align: center; font-size: 15px; }
      html body dialog.att-dl .att-dl-cutoff input[name=month]::-webkit-calendar-picker-indicator { display: none; }
      /* the cutoff: two chips in place of the drop-down */
      html body dialog.att-dl .att-dl-cutoff .att-dl-field:has(select[name=period]) { display: none; }
      html body dialog.att-dl .att-dl-chipfield { display: grid; gap: 7px; }
      html body dialog.att-dl .att-dl-chips { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
      html body dialog.att-dl .att-dl-chips button {
        display: flex; align-items: center; justify-content: center; gap: 7px; min-height: 46px; margin: 0; padding: 0 10px; border: 1px solid var(--ad-field-line); border-radius: 12px;
        background: var(--ad-field); color: var(--ad-ink); font: inherit; font-size: 14px; font-weight: 800; box-shadow: none; cursor: pointer;
        transition: border-color .15s ease, background-color .15s ease, color .15s ease;
      }
      html body dialog.att-dl .att-dl-chips button svg { width: 0; height: 16px; stroke-width: 3; opacity: 0; transition: width .18s ease, opacity .18s ease; }
      html body dialog.att-dl .att-dl-chips button[aria-checked="true"] { border-color: var(--ad-accent); background: var(--ad-accent-soft); color: var(--ad-accent); box-shadow: 0 0 0 3px var(--ad-accent-ring); }
      html body dialog.att-dl .att-dl-chips button[aria-checked="true"] svg { width: 16px; opacity: 1; }
      html body dialog.att-dl .att-dl-chips button:focus-visible { outline: 0; box-shadow: 0 0 0 3px var(--ad-accent-ring); }
      /* the employee list: slides over the sheet, with ‹ Back; swiped to the right it goes back (a shade over the sheet
         under it lightens as it goes; the list's left edge casts a shadow while it moves) */
      html body dialog.att-dl .att-dl-pick-shade:not([hidden]) {
        display: block; position: fixed; inset: auto 0 0 0; z-index: 5; border-radius: 24px 24px 0 0; background: #0b142b; opacity: .42;
        pointer-events: none; animation: attDlShadeIn .26s ease;
      }
      html body dialog.att-dl .att-dl-pick.is-swiping { box-shadow: -18px 0 32px -16px #0b142bb3; }
      html body dialog.att-dl .att-dl-pick {
        inset: auto 0 0 0; width: auto; max-height: 90dvh; padding-bottom: env(safe-area-inset-bottom); border-radius: 24px 24px 0 0;
        box-shadow: 0 -20px 50px -18px #0b142b80; animation: attDlPickIn .26s cubic-bezier(.2, .8, .2, 1);
      }
      html[data-theme=dark] body dialog.att-dl .att-dl-pick { background: var(--ad-surface); box-shadow: 0 -20px 50px -18px #000, 0 0 0 1px #ffffff14; }
      html body dialog.att-dl .att-dl-pick-head { display: block; position: relative; flex: none; padding: 20px 16px 6px; text-align: center; }
      html body dialog.att-dl .att-dl-pick-head b { display: block; font-size: 17px; line-height: 22px; font-weight: 800; color: var(--ad-ink); }
      /* (‹ Back is not drawn - owner, 2026-11-13, a picture of it: "removed this"; swipe right, a tap on a person or Esc go
         back. It stays in the page, unseen, for phone screen readers) */
      html body dialog.att-dl .att-dl-pick-back { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; border: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
      html body dialog.att-dl .att-dl-pick-search { padding: 8px 16px 12px; }
      html body dialog.att-dl .att-dl-pick-search svg { left: 29px; margin-top: -11px; }
      html body dialog.att-dl .att-dl-pick-search input { height: 46px; border-radius: 12px; font-size: 16px; }
      html body dialog.att-dl .att-dl-pick-list { padding: 6px 10px 14px; scrollbar-width: none; }
      html body dialog.att-dl .att-dl-pick-list > li { grid-template-columns: 44px minmax(0, 1fr) 22px; min-height: 60px; padding: 8px 10px; box-sizing: border-box; }
      html body dialog.att-dl .att-dl-pick-face { width: 44px; height: 44px; font-size: 14px; }
      html body dialog.att-dl .att-dl-pick-text b { font-size: 15px; line-height: 20px; }

      /* the foot: one big Download Excel, pinned at the bottom of the sheet */
      html body dialog.att-dl .att-dl-foot { position: sticky; bottom: 0; z-index: 2; padding: 12px 18px max(16px, env(safe-area-inset-bottom)); }
      html body dialog.att-dl .att-dl-foot .att-dl-cancel { display: none; }
      html body dialog.att-dl .att-dl-foot .att-dl-go { flex: 1 1 auto; min-width: 0; min-height: 52px; border-radius: 14px; font-size: 15.5px; }
    }
    @media (prefers-reduced-motion: reduce) {
      html body dialog.att-dl[open], html body dialog.att-dl .att-dl-go[data-state] { animation: none; }
      html body dialog.att-dl .att-dl-go[data-state="busy"] .att-dl-go-icon { animation-duration: 1.6s; }
      html body dialog.att-dl .att-dl-mode::before { transition: none; }
    }`;
  document.head.append(style);

  // ---- the employee list: the app's own in place of the browser's (the hidden select keeps the choice) ----
  const picker = dialog.querySelector('.att-dl-pick'), pickList = picker.querySelector('.att-dl-pick-list'), pickFind = picker.querySelector('input[type=search]');
  const pickNone = picker.querySelector('.att-dl-pick-none'), whoBtn = dialog.querySelector('.att-dl-who-btn'), whoText = dialog.querySelector('#attDlWhoText');
  const TINTS = [['#e0e7ff', '#3730a3'], ['#dcfce7', '#166534'], ['#fef3c7', '#92400e'], ['#fce7f3', '#9d174d'], ['#e0f2fe', '#075985'], ['#ede9fe', '#5b21b6'], ['#ffedd5', '#9a3412']];
  const initialsOf = (name) => String(name || '').trim().split(/\s+/).slice(0, 2).map((w) => w[0] || '').join('').toUpperCase() || '?';
  const tintOf = (name) => { let h = 0; for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return TINTS[h % TINTS.length]; };
  const optionHtml = (value, face, name, line, search) => `<li role="option" id="attDlOpt-${esc(value)}" data-value="${esc(value)}" data-search="${esc(search.toLowerCase())}" aria-selected="false">${face}<span class="att-dl-pick-text"><b>${esc(name)}</b>${line ? `<small>${esc(line)}</small>` : ''}</span><span class="att-dl-pick-tick">${ICON.tick}</span></li>`;
  const options = () => [...pickList.querySelectorAll('[role=option]')];
  const shownOptions = () => options().filter((o) => !o.hidden);
  const markChosen = () => {
    options().forEach((o) => o.setAttribute('aria-selected', String(o.dataset.value === who.value)));
    whoText.textContent = (who.selectedOptions[0] || who.options[0]).textContent;
  };
  const fillPicker = (staff) => {
    const all = optionHtml('all', `<span class="att-dl-pick-face is-all">${ICON.people}</span>`, 'All employees', staff.length ? `${staff.length} ${staff.length === 1 ? 'person' : 'people'} · one sheet each` : 'Everyone', 'all employees everyone');
    pickList.innerHTML = all + staff.map((e) => {
      const name = e.full_name || e.username, [bg, ink] = tintOf(name);
      const face = e.profile_image
        ? `<span class="att-dl-pick-face" style="--f-bg:${bg};--f-ink:${ink}"><img src="${esc(e.profile_image)}" alt="" loading="lazy" data-initials="${esc(initialsOf(name))}"></span>`
        : `<span class="att-dl-pick-face" style="--f-bg:${bg};--f-ink:${ink}">${esc(initialsOf(name))}</span>`;
      const line = [e.position || e.department, e.employee_number].filter(Boolean).join(' · ');
      return optionHtml(e.id, face, name, line, [name, e.position, e.department, e.employee_number].filter(Boolean).join(' '));
    }).join('');
    // (a photo that does not load shows the initials instead)
    pickList.querySelectorAll('img[data-initials]').forEach((img) => img.addEventListener('error', () => { img.parentElement.textContent = img.dataset.initials; }, { once: true }));
    markChosen();
  };
  let activeOption = null;
  const activate = (option, scroll) => {
    if (activeOption) activeOption.classList.remove('is-active');
    activeOption = option || null;
    if (!option) { pickFind.removeAttribute('aria-activedescendant'); return; }
    option.classList.add('is-active'); pickFind.setAttribute('aria-activedescendant', option.id);
    if (scroll) option.scrollIntoView({ block: 'nearest' });
  };
  const filterPicker = () => {
    const q = pickFind.value.trim().toLowerCase();
    options().forEach((o) => { o.hidden = !!q && !o.dataset.search.includes(q); });
    const list = shownOptions();
    pickNone.hidden = list.length > 0; pickNone.textContent = list.length ? '' : `No one matches “${pickFind.value.trim()}”`;
    activate(list.find((o) => o.getAttribute('aria-selected') === 'true') || list[0], true);
  };
  // computers: under the field, or above it when there is no room below; phones: over the sheet, as tall as the sheet
  const placePicker = () => {
    if (phoneSize()) {
      const tall = Math.round(Math.min(innerHeight * 0.9, Math.max(dialog.getBoundingClientRect().height, 420)));
      Object.assign(picker.style, { top: '', bottom: '', left: '', width: '', maxHeight: '', height: tall + 'px' }); picker.dataset.up = 'false'; return;
    }
    const r = whoBtn.getBoundingClientRect(), below = innerHeight - r.bottom - 14, above = r.top - 14, up = below < 280 && above > below;
    Object.assign(picker.style, { height: '', left: Math.round(r.left) + 'px', width: Math.round(r.width) + 'px', maxHeight: Math.round(Math.min(380, up ? above : below)) + 'px',
      top: up ? '' : Math.round(r.bottom + 6) + 'px', bottom: up ? Math.round(innerHeight - r.top + 6) + 'px' : '' });
    picker.dataset.up = String(up);
  };
  // (phones: a shade over the sheet under the list - it lightens as the list is swiped away)
  const shade = document.createElement('div');
  shade.className = 'att-dl-pick-shade'; shade.hidden = true; picker.before(shade);
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const openPicker = () => {
    if (!picker.hidden) return;
    pickFind.value = ''; picker.hidden = false; placePicker(); filterPicker(); pickList.scrollTop = 0;
    if (phoneSize()) { shade.style.height = picker.style.height; shade.hidden = false; }
    activate(shownOptions().find((o) => o.getAttribute('aria-selected') === 'true') || shownOptions()[0], true);
    whoBtn.setAttribute('aria-expanded', 'true');
    if (!phoneSize()) pickFind.focus(); // (phones: no keyboard popping up unless the search is tapped)
  };
  // closing: phones slide the list out to the right (back to the sheet) unless asked to go at once
  let pickerLeaving = 0;
  const closePicker = (focusBack, now) => {
    if (picker.hidden || (pickerLeaving && !now)) return;
    const done = () => {
      clearTimeout(pickerLeaving); pickerLeaving = 0;
      picker.hidden = true; shade.hidden = true; picker.classList.remove('is-swiping');
      picker.style.transition = picker.style.transform = shade.style.transition = shade.style.opacity = '';
      whoBtn.setAttribute('aria-expanded', 'false'); activate(null);
      if (focusBack) whoBtn.focus();
    };
    if (now || !phoneSize() || calm()) { done(); return; }
    picker.style.transition = 'transform .22s cubic-bezier(.4, 0, 1, 1)'; picker.style.transform = 'translateX(100%)';
    shade.style.transition = 'opacity .22s ease'; shade.style.opacity = '0';
    pickerLeaving = setTimeout(done, 220);
  };
  // phones: swipe the list to the right to go back - it follows the finger; let go past a third of the way (or with a
  // quick flick) and it slides away; a short swipe springs back. Up and down still scroll the list.
  let swipe = null;
  picker.addEventListener('touchstart', (event) => {
    swipe = null;
    // (from anywhere on the list, the search box too: a sideways swipe left to the browser would go back a page)
    if (!phoneSize() || picker.hidden || pickerLeaving || event.touches.length !== 1) return;
    swipe = { x: event.touches[0].clientX, y: event.touches[0].clientY, t: Date.now(), dx: 0, on: false };
  }, { passive: true });
  picker.addEventListener('touchmove', (event) => {
    if (!swipe) return;
    const dx = event.touches[0].clientX - swipe.x, dy = event.touches[0].clientY - swipe.y;
    if (!swipe.on) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (dx <= 0 || Math.abs(dy) * 1.2 > Math.abs(dx)) { swipe = null; return; } // (up / down: the list scrolls)
      swipe.on = true; picker.getAnimations().forEach((a) => a.finish()); shade.getAnimations().forEach((a) => a.finish());
      picker.style.transition = shade.style.transition = 'none'; picker.classList.add('is-swiping');
    }
    event.preventDefault();
    swipe.dx = Math.max(0, dx);
    picker.style.transform = 'translateX(' + swipe.dx + 'px)';
    shade.style.opacity = String(0.42 * (1 - Math.min(1, swipe.dx / picker.getBoundingClientRect().width)));
  }, { passive: false });
  const letGo = () => {
    if (!swipe) return;
    const { on, dx, t } = swipe; swipe = null;
    if (!on) return;
    const width = picker.getBoundingClientRect().width;
    if (dx > width / 3 || dx / Math.max(1, Date.now() - t) > 0.5) { picker.classList.remove('is-swiping'); closePicker(); return; }
    picker.style.transition = 'transform .26s cubic-bezier(.2, .8, .2, 1)'; shade.style.transition = 'opacity .26s ease';
    picker.style.transform = ''; shade.style.opacity = '';
    setTimeout(() => { if (!swipe) picker.classList.remove('is-swiping'); }, 260);
  };
  picker.addEventListener('touchend', letGo);
  picker.addEventListener('touchcancel', () => { if (swipe) swipe.dx = 0; letGo(); });
  const chooseOption = (option) => {
    if (!option) return;
    who.value = option.dataset.value; who.dispatchEvent(new Event('change', { bubbles: true }));
    markChosen(); closePicker(!phoneSize());
  };
  whoBtn.addEventListener('click', () => (picker.hidden ? openPicker() : closePicker()));
  whoBtn.addEventListener('keydown', (event) => { if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); openPicker(); } });
  picker.querySelector('.att-dl-pick-back').addEventListener('click', () => closePicker());
  pickFind.addEventListener('input', filterPicker);
  pickFind.addEventListener('keydown', (event) => {
    const list = shownOptions(), i = list.indexOf(activeOption);
    if (event.key === 'ArrowDown') { event.preventDefault(); activate(list[Math.min(list.length - 1, i + 1)] || list[0], true); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); activate(list[Math.max(0, i - 1)] || list[0], true); }
    else if (event.key === 'Enter') { event.preventDefault(); chooseOption(activeOption); } // (never sends the form)
    else if (event.key === 'Tab') closePicker();
  });
  pickList.addEventListener('click', (event) => chooseOption(event.target.closest('[role=option]')));
  pickList.addEventListener('mousemove', (event) => { const o = event.target.closest('[role=option]'); if (o && o !== activeOption) activate(o); });
  // (computers: a click elsewhere in the window, or the window scrolling, closes the list)
  dialog.addEventListener('pointerdown', (event) => { if (!picker.hidden && !phoneSize() && !picker.contains(event.target) && !whoBtn.contains(event.target)) closePicker(); });
  dialog.addEventListener('scroll', () => { if (!picker.hidden && !phoneSize()) closePicker(); });
  addEventListener('resize', () => { if (!picker.hidden) placePicker(); });
  dialog.addEventListener('close', () => closePicker(false, true));
  who.addEventListener('change', markChosen);
  fillPicker([]);

  // (the employees to choose from, read once when the window first opens)
  let listed = false;
  const fillEmployees = async () => {
    if (listed) return;
    try {
      const response = await fetch('/api/employees', { cache: 'no-store' });
      const list = response.ok ? await response.json() : [];
      const staff = (Array.isArray(list) ? list : []).filter((e) => e.role !== 'admin').sort((a, b) => String(a.full_name || a.username).localeCompare(String(b.full_name || b.username)));
      staff.forEach((e) => who.insertAdjacentHTML('beforeend', `<option value="${esc(e.id)}">${esc(e.full_name || e.username)}</option>`));
      people = staff.length;
      if (people) who.options[0].textContent = `All employees (${people})`;
      fillPicker(staff);
      listed = true; sum();
    } catch { /* the list stays "All employees" */ }
  };
  // the Download button's states: busy (a spinner), done (a tick), error (a shake); back to normal after a moment
  let resetTimer = 0;
  const state = (name, text) => {
    clearTimeout(resetTimer);
    if (name) go.dataset.state = name; else delete go.dataset.state;
    goText.textContent = text || 'Download Excel';
    goIcon.innerHTML = name === 'done' ? ICON.tick : ICON.down;
    if (name === 'done' || name === 'error') resetTimer = setTimeout(() => state(''), name === 'done' ? 2400 : 450);
  };
  // closing: computers - the window shrinks a little and fades out while the dimmed page clears (owner, 2026-11-13: "add a
  // animation when click the x button"; chose "Shrink and fade"; the x stays pressed until it has gone, as close-buttons.css
  // does for every window that closes a moment later); the same for Cancel, Esc and a click outside. Phones: the sheet
  // slides down first.
  const xButton = dialog.querySelector('.att-dl-x');
  const close = () => {
    if (!dialog.open || dialog.classList.contains('is-closing') || dialog.classList.contains('is-leaving')) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { dialog.close(); xButton.classList.remove('is-clicked'); return; }
    if (!phoneSize()) {
      closePicker(false, true); // (the employee list first: it sits over the page and would not shrink with the window)
      dialog.classList.add('is-leaving');
      setTimeout(() => { dialog.close(); dialog.classList.remove('is-leaving'); xButton.classList.remove('is-clicked'); }, 200);
      return;
    }
    dialog.classList.add('is-closing');
    dialog.style.transition = 'transform .22s cubic-bezier(.4, 0, 1, 1)'; dialog.style.transform = 'translateY(105%)';
    setTimeout(() => { dialog.close(); dialog.classList.remove('is-closing'); dialog.style.transition = ''; dialog.style.transform = ''; }, 220);
  };
  // (opened, the window itself takes the focus - not the x, which would light up rose; Tab goes on from there)
  button.addEventListener('click', () => { said.textContent = ''; said.className = 'att-dl-said'; state(''); sum(); dialog.style.transition = ''; dialog.style.transform = ''; dialog.showModal(); dialog.focus(); fillEmployees(); });
  dialog.querySelector('.att-dl-cancel').addEventListener('click', close);
  xButton.addEventListener('click', () => { xButton.classList.add('is-clicked'); close(); });
  dialog.addEventListener('cancel', (event) => { event.preventDefault(); if (!picker.hidden) closePicker(!phoneSize()); else close(); }); // (Esc: the list first, then the window)
  dialog.addEventListener('click', (event) => { if (event.target === dialog) close(); }); // (a click outside the window; phones: a tap above the sheet)
  // phones: pull the sheet down to close it - only while it is scrolled to its top (as the Overview's sheets). A sideways
  // swipe on the sheet does nothing: left to the browser it went back a page, closing the window (seen 2026-11-13).
  let drag = null;
  dialog.addEventListener('touchstart', (event) => {
    drag = null;
    if (!phoneSize() || !picker.hidden || event.touches.length !== 1) return; // (not while the employee list is open)
    drag = { y: event.touches[0].clientY, x: event.touches[0].clientX, t: Date.now(), d: 0, on: false, side: false, pull: dialog.scrollTop <= 0 };
  }, { passive: true });
  dialog.addEventListener('touchmove', (event) => {
    if (!drag) return;
    const d = event.touches[0].clientY - drag.y, dx = event.touches[0].clientX - drag.x;
    if (drag.side) { event.preventDefault(); return; }
    if (!drag.on) {
      if (Math.abs(dx) < 8 && Math.abs(d) < 8) return;
      if (Math.abs(dx) > Math.abs(d)) { drag.side = true; event.preventDefault(); return; }
      if (d < 0 || !drag.pull) { drag = null; return; } // (up, or the sheet scrolled down: it scrolls)
      drag.on = true; dialog.getAnimations().forEach((a) => a.finish()); dialog.style.transition = 'none';
    }
    event.preventDefault(); drag.d = d; dialog.style.transform = 'translateY(' + Math.max(0, d) + 'px)';
  }, { passive: false });
  const release = () => {
    if (!drag) return;
    const { on, d, t } = drag; drag = null;
    if (!on) return;
    if (d > 100 || d / Math.max(1, Date.now() - t) > 0.6) { close(); return; }
    dialog.style.transition = 'transform .25s cubic-bezier(.2, .8, .2, 1)'; dialog.style.transform = '';
  };
  dialog.addEventListener('touchend', release);
  dialog.addEventListener('touchcancel', () => { if (drag) drag.d = 0; release(); });

  const fail = (message) => { said.className = 'att-dl-said'; said.textContent = message; state('error'); };
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (go.dataset.state === 'busy') return;
    const params = { employee_id: who.value };
    if (mode === 'cutoff') {
      const month = form.elements.month.value;
      if (!/^\d{4}-\d{2}$/.test(month)) return fail('Choose a month.');
      Object.assign(params, { month, period: form.elements.period.value });
    } else {
      const from = form.elements.from.value, to = form.elements.to.value;
      if (!from || !to) return fail('Choose the From and To dates.');
      if (to < from) return fail('The To date can’t be before the From date.');
      Object.assign(params, { from, to });
    }
    go.disabled = true; state('busy', 'Making the file…'); said.className = 'att-dl-said'; said.textContent = '';
    const started = Date.now();
    try {
      const response = await fetch('/api/attendance-export?' + new URLSearchParams(params), { cache: 'no-store' });
      if (!response.ok) { const out = await response.json().catch(() => ({})); throw new Error(out.message || 'The file could not be made. Try again.'); }
      const blob = await response.blob();
      const name = (/filename="([^"]+)"/.exec(response.headers.get('Content-Disposition') || '') || [])[1] || 'Attendance.xlsx';
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob); link.download = name;
      document.body.append(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 10000);
      await new Promise((r) => setTimeout(r, Math.max(0, 600 - (Date.now() - started)))); // (the spinner is seen, not a flash)
      said.className = 'att-dl-said is-ok'; said.textContent = 'Downloaded: ' + name;
      go.disabled = false; state('done', 'Downloaded');
    } catch (error) {
      go.disabled = false;
      fail(error.message || 'The file could not be made. Check your connection and try again.');
    }
  });
  sum();
})();
