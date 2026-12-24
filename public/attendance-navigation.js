// Attendance module: Overview, Calendar and Time In / Out are one page. A tab tap only swaps which
// sections are shown (no page load), keeps the address in step (/employee-attendance.html,
// /attendance-calendar.html, /attendance-time.html) so refresh, back/forward and shared links work,
// and runs the camera only while Time In / Out is open.
(() => {
  const nav = document.querySelector('.attendance-module-nav');
  if (!nav) return;
  const TABS = [
    // (the browser tab says the same name on every page and tab - owner 2026-10-28; since 2026-12-03 just HRIS)
    { key: 'overview', path: '/employee-attendance.html', title: 'HRIS' },
    { key: 'calendar', path: '/attendance-calendar.html', title: 'HRIS' },
    { key: 'time', path: '/attendance-time.html', title: 'HRIS' }
  ];
  const links = [...nav.querySelectorAll('a')];
  const root = document.documentElement;
  const body = document.body;
  const indexOf = key => TABS.findIndex(tab => tab.key === key);
  const tabFromLocation = () => {
    const path = location.pathname;
    if (path.endsWith('/attendance-calendar.html')) return 'calendar';
    if (path.endsWith('/attendance-time.html')) return 'time';
    const requested = new URLSearchParams(location.search).get('tab');
    return requested === 'calendar' || requested === 'time' ? requested : 'overview';
  };

  let current = Math.max(0, indexOf(root.dataset.attendanceTab || tabFromLocation()));

  const pill = document.createElement('span');
  pill.className = 'attendance-nav-pill';
  pill.setAttribute('aria-hidden', 'true');
  nav.prepend(pill);
  nav.classList.add('has-sliding-pill');

  // Desktop shows the calendar inside Overview and hides the Calendar tab; phones keep all three tabs
  const desktop = window.matchMedia('(min-width: 701px)');
  const shownLinks = () => links.filter((link, i) => !(desktop.matches && TABS[i].key === 'calendar'));
  const markActive = index => {
    links.forEach((link, i) => {
      if (i === index) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    // The pill counts only the tabs that are shown
    const shown = shownLinks();
    nav.style.setProperty('--tab-count', shown.length);
    nav.style.setProperty('--tab-index', Math.max(0, shown.indexOf(links[index])));
    document.title = TABS[index].title;
  };
  if (desktop.matches && (TABS[current].key === 'calendar' || tabFromLocation() === 'calendar')) {
    // A Calendar link opened on a computer lands on Overview, where the calendar is
    current = indexOf('overview');
    root.dataset.attendanceTab = 'overview';
    history.replaceState(history.state, '', TABS[current].path + location.hash);
  }
  markActive(current);
  history.replaceState({ ...(history.state || {}), attendanceTab: TABS[current].key }, '', location.href);

  // Motion as Filings' tabs (owner 2026-10-27: "can you do the same animation on the my attendance the same on the filings
  // module"; filings-tabs.js): on the tap the pill glides to the tab chosen (CSS transition) while the sections under the
  // tab bar slip out to the other side; then the tab changes and its sections slip in from the side its tab is on. Web
  // Animations, so they run over the sections' own entrance animations. Back / forward: the tab changes and slips in.
  // Reduced motion: the tab simply changes.
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sections = () => [...document.querySelectorAll('.dashboard > .attendance-module-nav ~ [data-attendance-tab]')].filter(el => getComputedStyle(el).display !== 'none');
  let leaving = [], arriving = [];
  const show = (index, { push = true } = {}) => {
    if (index === current || index < 0) return;
    const from = current;
    const tab = TABS[index];
    current = index;
    markActive(index);
    const change = () => {
      [...leaving, ...arriving].forEach(slip => slip.cancel());
      leaving = [];
      arriving = [];
      const was = root.dataset.attendanceTab;
      root.dataset.attendanceTab = tab.key;
      // Each tab keeps the page styles it was designed with
      body.classList.toggle('attendance-capture-page', tab.key === 'time');
      body.classList.toggle('employee-attendance-page', tab.key !== 'time');
      if (push) history.pushState({ attendanceTab: tab.key }, '', tab.path);

      if (tab.key === 'overview') window.attendanceGoToCurrentMonth?.(); // Overview totals are for this month, as before
      if (tab.key === 'time') { window.startAttendanceCamera?.(); window.refreshTimeCaptureView?.(); }
      else if (was === 'time') window.stopAttendanceCamera?.();

      // Keep the tab bar in view if the previous tab had been scrolled down
      if (nav.getBoundingClientRect().top < 0) nav.scrollIntoView({ block: 'start' });
      // (a part shown again - the tab's banner too, which stays still as Filings' - would also rise in on its own:
      // styles.css pageContentEnter, even with reduced motion, or page-switch.css's rise on a page opened through the menu)
      document.querySelectorAll('.dashboard > [data-attendance-tab]').forEach(el => el.getAnimations().forEach(a => { if (a.animationName === 'pageContentEnter' || a.animationName === 'page-switch-rise') a.cancel(); }));
      if (still()) return;
      const dx = index > from ? 24 : -24;
      arriving = sections().map(el => el.animate([{ opacity: 0, transform: 'translateX(' + dx + 'px)' }, { opacity: 1, transform: 'none' }], { duration: 280, easing: 'cubic-bezier(.22, .61, .36, 1)', fill: 'backwards' }));
    };
    clearTimeout(show.timer);
    if (!push || still()) { change(); return; }
    leaving.forEach(slip => slip.cancel());
    const dx = index > from ? -24 : 24;
    leaving = sections().map(el => el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(' + dx + 'px)' }], { duration: 170, easing: 'ease-in', fill: 'forwards' }));
    show.timer = setTimeout(change, 190);
  };

  links.forEach((link, index) => link.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    show(index);
  }));
  const reachable = key => (desktop.matches && key === 'calendar' ? 'overview' : key);
  addEventListener('popstate', () => show(indexOf(reachable(tabFromLocation())), { push: false }));
  // Turning a window/phone between the two layouts: leave the Calendar tab if it no longer exists, re-place the pill
  desktop.addEventListener('change', () => {
    if (desktop.matches && TABS[current].key === 'calendar') {
      show(indexOf('overview'), { push: false });
      history.replaceState({ attendanceTab: 'overview' }, '', TABS[indexOf('overview')].path);
    }
    else markActive(current);
  });

  // Time In / Time Out switch: a pill that slides to the chosen side, and the capture card eases in from it
  const modeSwitch = document.getElementById('timeModeSwitch');
  if (modeSwitch) {
    const modeButtons = [...modeSwitch.querySelectorAll('button')];
    const modePill = document.createElement('span');
    modePill.className = 'time-mode-pill';
    modePill.setAttribute('aria-hidden', 'true');
    modeSwitch.prepend(modePill);
    modeSwitch.classList.add('has-sliding-pill');
    const pressedIndex = () => Math.max(0, modeButtons.findIndex(button => button.getAttribute('aria-pressed') === 'true'));
    let modeIndex = pressedIndex();
    modeSwitch.style.setProperty('--mode-index', modeIndex);
    let tapped = false;
    modeButtons.forEach(button => button.addEventListener('click', () => { tapped = true; }, { capture: true }));
    new MutationObserver(() => {
      const next = pressedIndex();
      if (next === modeIndex) return;
      const from = modeIndex;
      modeIndex = next;
      modeSwitch.style.setProperty('--mode-index', next);
      if (!tapped) return; // the page picking the step on its own only moves the pill
      tapped = false;
      root.dataset.timeModeDirection = next > from ? 'next' : 'prev';
      root.classList.remove('time-mode-arriving');
      void root.offsetWidth;
      root.classList.add('time-mode-arriving');
      clearTimeout(modeSwitch.timer);
      modeSwitch.timer = setTimeout(() => root.classList.remove('time-mode-arriving'), 600);
    }).observe(modeSwitch, { attributes: true, subtree: true, attributeFilter: ['aria-pressed'] });
  }

  // A saved Time In/Out (or any other change) makes this session's saved attendance copy old
  const nativeFetch = window.fetch;
  window.fetch = async function (input, init) {
    const response = await nativeFetch.apply(this, arguments);
    const method = (init && init.method) || (input && input.method) || 'GET';
    if (response.ok && method.toUpperCase() !== 'GET') {
      try { Object.keys(sessionStorage).filter(key => key.startsWith('hr-attendance-cache:')).forEach(key => sessionStorage.removeItem(key)); } catch {}
    }
    return response;
  };
})();
