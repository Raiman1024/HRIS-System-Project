(() => {
  const host = document.getElementById('employeeOverviewCalendar');
  if (!host) return;
  const hrefFor = (item) => '/announcements.html?message=announcement-' + encodeURIComponent(item.id);
  // Drawn when the page opens, and again when the announcements changed (owner, 2026-10-20: new ones showed only after
  // a refresh): on the server's change signal (hr-data-changed) and when the page is looked at again - redrawn only
  // when the list differs, as a redraw goes back to this month.
  let shown = null;
  const show = async () => {
    try {
      const res = await fetch('/api/announcements');
      const items = res.ok ? await res.json() : null;
      if (!Array.isArray(items)) throw new Error();
      const key = JSON.stringify(items);
      if (key === shown) return;
      shown = key;
      renderOverviewCalendar(host, items, {
        hrefFor,
        mobileAgenda: true, // phones get the compact month + update cards (events-calendar-mobile.css)
        tileCards: true, // ... as date tile cards with a month bar and a count (owner 2026-10-26)
        monthNav: true, // web: ‹ Today › to move between months (phones hide the web toolbar)
        openItem: (item) => { window.location.href = hrefFor(item); }
      });
    } catch {
      if (shown === null) host.textContent = 'Announcements are unavailable. Check your connection and sign in again.';
    }
  };
  show();
  window.addEventListener('hr-data-changed', show);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) show(); });
})();


// Phones: a tab bar under the header (like the attendance module) shows one section at a time —
// Overview (profile + time cards) or Events (no Leave requests tab since 2026-10-27, owner: "removed this on the mobile
// version of it"). Desktop CSS ignores the selection.
(() => {
  const tabs = [...document.querySelectorAll('.dashboard-mobile-tabs [role="tab"]')];
  const root = document.querySelector('.dashboard[data-mobile-tab]');
  if (!tabs.length || !root) return;
  const bar = tabs[0].closest('.dashboard-mobile-tabs');
  const select = (tab, focus) => {
    const from = tabs.findIndex(t => t.getAttribute('aria-selected') === 'true');
    const to = tabs.indexOf(tab);
    tabs.forEach(t => {
      const active = t === tab;
      t.setAttribute('aria-selected', String(active));
      t.tabIndex = active ? 0 : -1;
    });
    bar.style.setProperty('--tab-index', to);
    if (focus) tab.focus();
    if (from === to) return;
    root.dataset.mobileTab = tab.dataset.tab;
    // Replay the entrance animation on the newly shown section, sliding in from the side of the chosen tab
    root.dataset.tabDirection = to > from ? 'next' : 'prev';
    root.classList.remove('is-tab-switching');
    void root.offsetWidth;
    root.classList.add('is-tab-switching');
  };
  root.addEventListener('animationend', event => {
    // (the Overview's own part too: the switching class stayed on after a switch to Overview)
    if (event.target.matches('#dashboardPanelEvents, #dashboardPanelLeaves, .stats-row, .dashboard > .mobile-overview')) root.classList.remove('is-tab-switching');
  });
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => select(tab));
    tab.addEventListener('keydown', event => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      select(tabs[(i + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length], true);
    });
  });
})();
