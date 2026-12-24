// Incident Report page on computers (owner asked 2026-10-20 for a more modern, easier page, "Like the Overtime page"):
// three cards on top - Submitted / Resolved / Dismissed with how many of the employee's reports each holds. A card
// chooses the list: it presses the status tab app.js draws (hidden on computers) and follows it - the counts come from
// the tabs, the chosen card is the chosen tab. app.js itself is left as it is. Phones keep their tabs.
(() => {
  const host = document.getElementById('incidentKpis');
  const tabs = document.getElementById('incidentTabs');
  if (!host || !tabs) return;
  const svg = (paths) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
  const CARDS = [
    ['pending', 'Submitted', svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'), 'Waiting for the admin'],
    ['approved', 'Resolved', svg('<circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.7 2.7L16.2 9.5"/>'), 'Taken care of'],
    ['rejected', 'Dismissed', svg('<circle cx="12" cy="12" r="9"/><path d="M15 9l-6 6M9 9l6 6"/>'), 'Closed with no action']
  ];
  host.innerHTML = CARDS.map(([key, label, icon, caption]) => `<button type="button" class="ir-kpi" data-tone="${key}" data-ir-kpi="${key}" aria-pressed="false">`
    + `<span>${label}</span><i class="ir-kpi-ico" aria-hidden="true">${icon}</i><strong>0</strong><small>${caption}</small></button>`).join('');
  // the counts and the chosen card follow the tabs (redrawn by app.js whenever the reports or the choice change)
  // (since 2026-10-21 the cards are hidden on computers and the tabs show inside My reports; once the reports are in, a
  // computer starts on the first tab that has any - Submitted, else Resolved, else Dismissed - like the Overtime tab)
  let started = false;
  const tally = (key) => parseInt((tabs.querySelector(`[data-ir-filter="${key}"] .ir-tab-count`) || {}).textContent, 10) || 0;
  const follow = () => {
    if (!started && tabs.querySelector('[data-ir-filter]')) {
      started = true;
      const first = ['pending', 'approved', 'rejected'].find(tally);
      if (matchMedia('(min-width: 701px)').matches && first && first !== (tabs.dataset.active || 'pending')) { tabs.querySelector(`[data-ir-filter="${first}"]`).click(); return; }
    }
    const chosen = tabs.dataset.active || 'pending';
    host.querySelectorAll('[data-ir-kpi]').forEach((card) => {
      const key = card.dataset.irKpi, count = tabs.querySelector(`[data-ir-filter="${key}"] .ir-tab-count`);
      card.querySelector('strong').textContent = count ? count.textContent : '0';
      card.setAttribute('aria-pressed', String(key === chosen));
      card.classList.toggle('is-active', key === chosen);
    });
    // the "My reports" button (2026-10-21): how many reports wait; phones too, on the switch's "My reports" (2026-10-27)
    const waiting = parseInt((tabs.querySelector('[data-ir-filter="pending"] .ir-tab-count') || {}).textContent, 10) || 0;
    document.querySelectorAll('[data-ir-go="reports"] b, [data-ir-tab="reports"] b').forEach((badge) => { badge.textContent = waiting; badge.hidden = !waiting; });
  };
  host.addEventListener('click', (event) => {
    const card = event.target.closest('[data-ir-kpi]');
    const tab = card && tabs.querySelector(`[data-ir-filter="${card.dataset.irKpi}"]`);
    if (tab) tab.click();
    follow();
    // (one card at a time on computers: a card shows its list)
    if (card) document.dispatchEvent(new CustomEvent('ir-part', { detail: 'reports' }));
  });
  new MutationObserver(follow).observe(tabs, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-active'] });
  follow();
})();

// The incident report form on computers (owner asked 2026-10-21 for a modern, professional form; chose "Category tiles",
// then asked for the category as a drop-down again - "make it the incident category drop down" - so the tiles went): date
// and time side by side with "Now", the parties as name chips. The form's own date-and-time and parties boxes stay (hidden
// here) and are kept in step - app.js reads them when the report is sent, and phones use them as they are.
(() => {
  const form = document.getElementById('incidentForm');
  const when = document.getElementById('incidentWhen');
  const parties = document.getElementById('incidentParties');
  if (!form || !when || !parties) return;
  const web = window.matchMedia('(min-width: 701px)');
  const fieldOf = (input) => input.closest('.ir-field');

  // ----- date and time side by side, and "Now" -----
  const row = document.createElement('div');
  row.className = 'ir-when'; row.dataset.web = '';
  row.innerHTML = '<label class="ir-when-box"><span class="ir-sr">Date</span><input type="date" id="incidentWhenDate" /></label>'
    + '<label class="ir-when-box"><span class="ir-sr">Time</span><input type="time" id="incidentWhenTime" /></label>'
    + '<button type="button" class="ir-now">Now</button>';
  fieldOf(when).after(row);
  const date = row.querySelector('#incidentWhenDate'), time = row.querySelector('#incidentWhenTime');
  const nowLocal = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
  // (the form's box changes by itself - filled in on opening, after sending, when the page is shown again: read it back)
  const showWhen = () => { const [d, t] = (when.value || '').split('T'); date.value = d || ''; time.value = t || ''; date.max = nowLocal().slice(0, 10); };
  const setWhen = (value) => { when.value = value; when.dispatchEvent(new Event('input', { bubbles: true })); };
  const fromBoxes = () => { if (date.value && time.value) setWhen(date.value + 'T' + time.value); else when.value = ''; };
  date.addEventListener('input', fromBoxes); time.addEventListener('input', fromBoxes);
  row.querySelector('.ir-now').addEventListener('click', () => { setWhen(nowLocal()); showWhen(); });
  when.addEventListener('input', showWhen);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(showWhen, 0); });

  // ----- the parties as name chips -----
  const box = document.createElement('div');
  box.className = 'ir-chips'; box.dataset.web = '';
  box.innerHTML = '<input type="text" id="incidentPartyInput" placeholder="Type a name, then Enter" aria-label="Parties involved" />';
  fieldOf(parties).after(box);
  const typed = box.querySelector('input');
  let names = [];
  const write = () => { parties.value = [...names, typed.value.trim()].filter(Boolean).join(', ').slice(0, 500); };
  const drawChips = () => {
    box.querySelectorAll('.ir-chip').forEach((c) => c.remove());
    names.forEach((name, i) => {
      const chip = document.createElement('span'); chip.className = 'ir-chip';
      chip.innerHTML = `<span></span><button type="button" aria-label="Remove ${name.replace(/"/g, '&quot;')}">×</button>`;
      chip.firstChild.textContent = name;
      chip.querySelector('button').addEventListener('click', () => { names.splice(i, 1); drawChips(); write(); typed.focus(); });
      box.insertBefore(chip, typed);
    });
    typed.placeholder = names.length ? 'Add another name' : 'Type a name, then Enter';
  };
  const commit = () => { const name = typed.value.replace(/,/g, ' ').trim(); if (name && !names.includes(name) && [...names, name].join(', ').length <= 500) names.push(name); typed.value = ''; drawChips(); write(); };
  typed.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ',') { event.preventDefault(); commit(); }
    else if (event.key === 'Backspace' && !typed.value && names.length) { names.pop(); drawChips(); write(); }
  });
  typed.addEventListener('input', write);
  box.addEventListener('click', (event) => { if (event.target === box) typed.focus(); });
  // (an x keeps the typing where it is)
  box.addEventListener('mousedown', (event) => { if (event.target.closest('.ir-chip button')) event.preventDefault(); });
  const readParties = () => { names = parties.value.split(',').map((n) => n.trim()).filter(Boolean); typed.value = ''; drawChips(); };
  parties.addEventListener('input', readParties);

  // ----- after sending (the form is emptied), and which boxes the browser checks -----
  form.addEventListener('reset', () => setTimeout(() => { showWhen(); readParties(); }, 0));
  // computers: the hidden date-and-time box is checked by app.js (its own message), the date and time boxes here by the
  // browser - like the drop-down. Phones: as before.
  const mode = () => { const w = web.matches; when.required = !w; date.required = w; time.required = w; };
  web.addEventListener('change', mode);
  form.classList.add('has-web-fields');
  mode(); readParties();
  // (app.js fills in the date and time once the page is read - after this script: show it then)
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(showWhen, 0)); else showWhen();
})();

// The incident category on computers (owner asked 2026-10-21: "revise the design of the incident category including the
// icon keep it just do it the drop down"): a drop-down with the categories' icons - the box shows the chosen one with its
// icon, the list each category with its icon, the chosen one ticked. The form's own drop-down stays hidden and in step
// (app.js reads it). Phones too since 2026-10-26, in Leave's picker look (filings-form-phone.css).
(() => {
  const form = document.getElementById('incidentForm');
  const select = document.getElementById('incidentCategory');
  if (!form || !select) return;
  const web = window.matchMedia('(min-width: 701px)');
  const esc = (value) => String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const svg = (paths) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
  const TAG = '<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/>';
  const ICONS = {
    'Accident — vehicular or on person': '<path d="M5 17h14v-5l-2.2-5H7.2L5 12z"/><path d="M5 12h14"/><circle cx="8" cy="17" r="1.6"/><circle cx="16" cy="17" r="1.6"/>',
    'Damage to property': '<path d="M3 11 12 4l9 7"/><path d="M5 9.5V20h14V9.5"/><path d="m11 20 1.5-3.5L10.5 14l2.5-2.5"/>',
    'Loss of property': '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/><path d="M11 8v3.2M11 14h.01"/>',
    'Theft': '<path d="M6 8h12l1 12H5z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/><path d="M12 12v3M12 17.5h.01"/>',
    'Acts of aggression / violence': '<path d="M13 2 4.5 13.5H11l-1 8.5 8.5-11.5H12z"/>',
    'Harassment': '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/><path d="M12 8v4M12 15h.01"/>',
    'Misconduct': '<circle cx="12" cy="12" r="9"/><path d="m5.7 5.7 12.6 12.6"/>'
  };
  // each category's colour, like Leave's types (app.js leaveTypeStyle): [accent, tint]; phones show them
  const TONES = {
    'Accident — vehicular or on person': ['#c2410c', '#ffedd5'],
    'Damage to property': ['#a76a08', '#fff5df'],
    'Loss of property': ['#3b6dc4', '#edf3ff'],
    'Theft': ['#7954c0', '#f2ecff'],
    'Acts of aggression / violence': ['#b42318', '#fee4e2'],
    'Harassment': ['#c4546e', '#fdeef2'],
    'Misconduct': ['#0d8f86', '#e3f6f3']
  };
  const NONE = ['#677b97', '#eef2f7'];
  const tone = (value) => { const [accent, tint] = TONES[value] || NONE; return `--cat:${accent};--cat-tint:${tint}`; };
  const options = [...select.options].filter((o) => o.value);
  const menu = document.createElement('div');
  menu.className = 'ir-catmenu';
  menu.innerHTML = '<button type="button" class="ir-catmenu-box" aria-haspopup="listbox" aria-expanded="false" aria-label="Incident category"><i aria-hidden="true"></i><span></span><b aria-hidden="true"></b></button>'
    + `<ul class="ir-catmenu-list" role="listbox" aria-label="Incident category" tabindex="-1" hidden>${options.map((o, n) => `<li role="option" id="irCatOption${n}" data-cat="${esc(o.value)}" aria-selected="false" style="${tone(o.value)}"><i>${svg(ICONS[o.value] || TAG)}</i><span>${esc(o.textContent)}</span></li>`).join('')}</ul>`;
  select.closest('.ir-field').after(menu);
  const box = menu.querySelector('.ir-catmenu-box'), list = menu.querySelector('.ir-catmenu-list'), items = [...list.children];
  const paint = () => {
    const chosen = select.value;
    box.querySelector('i').innerHTML = svg(ICONS[chosen] || TAG);
    box.querySelector('span').textContent = chosen ? (select.selectedOptions[0] || {}).textContent || chosen : 'Choose a category';
    box.classList.toggle('is-empty', !chosen);
    box.setAttribute('style', tone(chosen));
    items.forEach((li) => li.setAttribute('aria-selected', String(li.dataset.cat === chosen)));
  };
  let active = -1;
  const mark = (n) => {
    active = (n + items.length) % items.length;
    items.forEach((li, i) => li.classList.toggle('is-active', i === active));
    list.setAttribute('aria-activedescendant', items[active].id);
  };
  const open = () => {
    if (!list.hidden) return;
    list.hidden = false; menu.classList.add('is-open'); box.setAttribute('aria-expanded', 'true');
    const at = items.findIndex((li) => li.dataset.cat === select.value);
    mark(at < 0 ? 0 : at); list.focus({ preventScroll: true });
  };
  const close = (refocus) => {
    if (list.hidden) return;
    list.hidden = true; menu.classList.remove('is-open'); box.setAttribute('aria-expanded', 'false');
    if (refocus) box.focus({ preventScroll: true });
  };
  const choose = (li) => {
    select.value = li.dataset.cat; select.dispatchEvent(new Event('change', { bubbles: true }));
    menu.classList.remove('is-missing'); paint(); close(true);
  };
  box.addEventListener('click', () => (list.hidden ? open() : close(true)));
  box.addEventListener('keydown', (event) => { if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) { event.preventDefault(); open(); } });
  list.addEventListener('click', (event) => { const li = event.target.closest('li'); if (li) choose(li); });
  list.addEventListener('mousemove', (event) => { const li = event.target.closest('li'); if (li && items.indexOf(li) !== active) mark(items.indexOf(li)); });
  list.addEventListener('keydown', (event) => {
    const k = event.key;
    if (k === 'ArrowDown' || k === 'ArrowUp') { event.preventDefault(); mark(active + (k === 'ArrowDown' ? 1 : -1)); }
    else if (k === 'Home' || k === 'End') { event.preventDefault(); mark(k === 'Home' ? 0 : items.length - 1); }
    else if (k === 'Enter' || k === ' ') { event.preventDefault(); choose(items[active]); }
    else if (k === 'Escape') { event.preventDefault(); close(true); }
    else if (k === 'Tab') close(false);
    else if (/^[a-z]$/i.test(k)) {
      // a letter: the next category starting with it
      const starts = (li) => li.textContent.trim().toLowerCase().startsWith(k.toLowerCase());
      const n = items.findIndex((li, i) => i > active && starts(li)), m = n >= 0 ? n : items.findIndex(starts);
      if (m >= 0) mark(m);
    }
  });
  document.addEventListener('click', (event) => { if (!menu.contains(event.target)) close(false); });
  list.addEventListener('focusout', (event) => { if (!menu.contains(event.relatedTarget)) close(false); });
  select.addEventListener('change', paint);
  form.addEventListener('reset', () => setTimeout(() => { paint(); menu.classList.remove('is-missing'); }, 0));
  form.addEventListener('submit', () => { if (!select.value) { menu.classList.add('is-missing'); box.focus({ preventScroll: true }); } });
  // the hidden drop-down is checked by app.js (its own message) - on phones too since they have the menu (2026-10-26)
  select.required = false;
  web.addEventListener('change', () => close(false));
  form.classList.add('has-cat-menu');
  paint();
})();
