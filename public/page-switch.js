// Employee modules: a smooth change between them (owner 2026-10-27: "can you add a smooth animation on the attendance,
// payroll, announcements, filings module in the employee to have a smooth transition changing module"; chose "Smooth
// crossfade", "Phones and computers"). The look is in page-switch.css; this part, loaded in the page's head:
// - names the side menu and the top bar only while the page-to-page transition runs ("page-switching"), so they keep
//   their place and only the page under them fades over - a name makes its part a layer of its own, which would change
//   how the page's pop-ups stack if it stayed;
// - marks a page opened this way ("page-switched"), so its content rises with the transition instead of on its own -
//   once: when the transition and the rise are over ("page-switch-done") a part shown again later, such as an
//   Attendance tab, does not rise again (owner 2026-10-27: "the banner is moving fix it");
// - leaves the change between Filings' Leave, Overtime and Incident reports to their tabs (filings-tabs.js), which
//   start it on the click.
(() => {
  const root = document.documentElement;
  const FILINGS = ['/leave-requests.html', '/employee-overtime.html', '/employee-leaves.html'];
  const inFilings = (url) => { try { return FILINGS.includes(new URL(url, location.href).pathname); } catch (e) { return false; } };
  const run = (transition, own) => {
    if (own) { transition.skipTransition(); return; }
    root.classList.add('page-switching');
    transition.finished.finally(() => root.classList.remove('page-switching'));
  };
  // the page being left
  addEventListener('pageswap', (event) => {
    if (!event.viewTransition) return;
    const to = event.activation && event.activation.entry && event.activation.entry.url;
    run(event.viewTransition, !!to && inFilings(to) && inFilings(location.href));
  });
  // the page being opened
  addEventListener('pagereveal', (event) => {
    if (!event.viewTransition) return;
    const from = window.navigation && navigation.activation && navigation.activation.from;
    const own = !!from && inFilings(from.url) && inFilings(location.href);
    if (!own) {
      root.classList.add('page-switched');
      Promise.all([event.viewTransition.finished, new Promise((done) => setTimeout(done, 300))]).then(() => root.classList.add('page-switch-done'));
    }
    run(event.viewTransition, own);
  });
  // (a page kept for the Back button and shown again starts without the names)
  addEventListener('pageshow', (event) => { if (event.persisted) root.classList.remove('page-switching'); });
})();

// The menu's modules made ready in the background, so the one chosen opens at once (as Filings' tabs do,
// filings-motion.js): only on hover / press ("moderate"), so a page is never prepared long before it is opened and what
// it shows is fresh; employees only. A page made ready this way opens its live connection to the server only once it is
// shown (app.js). Browsers without this load the page on the click as before.
(() => {
  let who = null;
  try { who = JSON.parse(localStorage.getItem('hr-platform-current-user') || 'null'); } catch (e) {}
  if (!who || who.role === 'admin') return;
  if (!(window.HTMLScriptElement && HTMLScriptElement.supports && HTMLScriptElement.supports('speculationrules'))) return;
  const pages = ['/employee-dashboard.html', '/employee-attendance.html', '/employee-payroll.html', '/announcements.html', '/leave-requests.html', '/employee-profile.html']
    .filter((page) => page !== location.pathname);
  const rules = document.createElement('script');
  rules.type = 'speculationrules';
  rules.textContent = JSON.stringify({ prerender: [{ urls: pages, eagerness: 'moderate' }] });
  document.head.append(rules);
})();
