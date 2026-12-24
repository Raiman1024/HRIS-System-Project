// Filings, one module for the employee (owner asked 2026-10-20: "merge the overtime and the incident reports into the
// filings in 1 module"; chose "One module, three tabs"). The Leave, Overtime and Incident report pages share one head -
// "Filings" and the tabs Leave · Overtime · Incident reports (the markup is in each page) - in place of the page's own
// heading, which filings-tabs.css hides. This script gives the head that heading's margins, so it sits where the heading
// sat on every page and screen size, and shows on each tab how many of its filings still wait: leave requests not
// decided, overtime waiting for approval, incident reports not yet resolved or dismissed.
// The counts are read on opening and when the page is shown again - no timer.
(() => {
  const head = document.querySelector('.filings-head');
  if (!head) return;
  const old = document.querySelector(head.dataset.replaces);
  // (and the same distance under the top bar on the three pages - 24px, 16px on a phone - so the head stays put when
  // changing tab now that nothing glides it there: Leave's sat 1.6px higher, Overtime's 4px higher on a phone; measured
  // with the page at its top and kept while scrolled)
  let lift = 0;
  const place = () => {
    if (!old) return;
    const cs = getComputedStyle(old);
    ['Top', 'Right', 'Bottom', 'Left'].forEach((side) => { head.style['margin' + side] = cs['margin' + side]; });
    const topbar = document.querySelector('.main-content .topbar') || document.querySelector('.topbar');
    if (topbar && window.scrollY === 0) {
      const shift = topbar.getBoundingClientRect().bottom + (matchMedia('(max-width: 700px)').matches ? 16 : 24) - head.getBoundingClientRect().top;
      lift = Math.abs(shift) < 12 ? shift : 0;
    }
    if (lift) head.style.marginTop = (parseFloat(cs.marginTop) + lift) + 'px';
  };
  place();
  matchMedia('(max-width: 700px)').addEventListener('change', place);
  window.addEventListener('resize', place);

  const badge = (key, count) => {
    const b = head.querySelector(`[data-filings="${key}"] b`);
    if (!b) return;
    b.textContent = count ? String(count) : '';
    b.hidden = !count;
    b.setAttribute('aria-label', count ? `${count} waiting` : '');
  };
  const get = (url) => fetch(url, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  async function count() {
    const [leaves, overtime, incidents] = await Promise.all([
      get('/api/leave-requests'), get('/api/overtime/queue?from=' + ymd(new Date(Date.now() - 92 * 86400000))), get('/api/incident-reports')
    ]);
    badge('leave', Array.isArray(leaves) ? leaves.filter((l) => /^pending$/i.test(String(l.status || '').trim())).length : 0);
    badge('overtime', Array.isArray(overtime) ? overtime.filter((i) => i.status === 'pending').length : 0);
    badge('incident', Array.isArray(incidents) ? incidents.filter((i) => !/^(resolved|closed|dismissed|rejected)$/i.test(String(i.status || '').trim())).length : 0);
  }
  count();
  // (again when the page is shown again, and when a page prepared in the background - filings-motion.js - is opened;
  // the two can come together, so once)
  let again = -1e9;
  const recount = () => { const now = performance.now(); if (now - again < 400) return; again = now; count(); };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) recount(); });
  document.addEventListener('prerenderingchange', recount);
})();

// The change between the three, starting on the click (2026-10-26; owner: still "lagging"). The filled tab is one pill
// that glides to the tab chosen while the section under the tabs slips out - on this page, which is idle, so it moves
// smoothly - and the next page opens a moment later (filings-motion.js has been preparing it since the pointer came to
// the tab); there the pill is already in place and the section slips in from the side its tab is on. The slips are Web
// Animations: they run apart from the page's own work and over the sections' own entrance animations. A plain click
// only - with Ctrl / Shift / the middle button the tab opens as the browser does; back to this page from the browser's
// memory, it is as before the click; with reduced motion the page simply changes.
(() => {
  const head = document.querySelector('.filings-head'), bar = head && head.querySelector('.filings-tabs');
  if (!bar) return;
  const root = document.documentElement;
  const tabs = [...bar.querySelectorAll('a[data-filings]')], here = tabs.findIndex((a) => a.getAttribute('aria-current') === 'page');
  if (here < 0) return;
  const pill = document.createElement('span');
  pill.className = 'filings-pill';
  pill.setAttribute('aria-hidden', 'true');
  bar.prepend(pill);
  const show = (i) => { bar.style.setProperty('--on', i); tabs.forEach((a, k) => a.classList.toggle('is-on', k === i)); };
  show(here);
  bar.classList.add('has-pill');
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  // the section: everything under the head, as shown
  const section = () => {
    const parts = [];
    for (let el = head.nextElementSibling; el; el = el.nextElementSibling) if (!/^(SCRIPT|TEMPLATE|DIALOG|STYLE|LINK)$/.test(el.tagName) && getComputedStyle(el).display !== 'none') parts.push(el);
    return parts;
  };
  let leaving = [], going = false;
  bar.addEventListener('click', (event) => {
    const a = event.target.closest('a[data-filings]'), to = tabs.indexOf(a);
    if (to < 0 || to === here || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (going) return;
    going = true;
    try { sessionStorage.setItem('filings-from', JSON.stringify({ page: location.pathname, t: Date.now() })); } catch (e) {}
    if (still()) { location.assign(a.href); return; }
    show(to);
    const dx = to > here ? -24 : 24;
    leaving = section().map((el) => el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(' + dx + 'px)' }], { duration: 170, easing: 'ease-in', fill: 'forwards' }));
    setTimeout(() => location.assign(a.href), 190);
  });
  addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    going = false;
    show(here);
    leaving.forEach((x) => x.cancel());
    leaving = [];
  });
  // opened from one of the other two (filings-motion.js): the section slips in from the side its tab is on
  const arrive = () => {
    const side = root.dataset.filingsArrive;
    if (!side) return;
    delete root.dataset.filingsArrive;
    if (still()) return;
    const dx = side === 'forward' ? 24 : -24;
    section().forEach((el) => el.animate([{ opacity: 0, transform: 'translateX(' + dx + 'px)' }, { opacity: 1, transform: 'none' }], { duration: 280, easing: 'cubic-bezier(.22, .61, .36, 1)', fill: 'backwards' }));
  };
  arrive();
  document.addEventListener('filings-arrive', arrive);
})();

// The real rows fade in over the grey loading rows (owner, 2026-12-22: "... like a smooth one can see the loading?";
// then "Build both"). Computers only, once per page: the first time a list's filings arrive (filings-history-web.css
// draws the grey rows while it waits); later redraws (a tab, a change from the admin) show at once.
(() => {
  if (!matchMedia('(min-width: 701px)').matches || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const list = document.querySelector('#otList, #myIncidentReports, #leaveHistoryList');
  if (!list) return;
  const rows = () => list.querySelectorAll(':scope > :is(.ot-card, .ir-report, .leave-history-card, .ot-empty, .ir-empty, .empty-state, p)');
  if (rows().length) return;
  const watch = new MutationObserver(() => {
    const shown = rows();
    if (!shown.length) return;
    watch.disconnect();
    shown.forEach((row, i) => row.animate([{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: 240, delay: Math.min(i, 5) * 30, easing: 'cubic-bezier(.22, .61, .36, 1)', fill: 'backwards' }));
  });
  watch.observe(list, { childList: true });
  setTimeout(() => watch.disconnect(), 15000);
})();
