// Filings: moving between Leave, Overtime and Incident reports. Owner asked 2026-10-20 for a smooth change, and on
// 2026-10-21 and again on 2026-10-26 said it "is lagging". The change now starts on the page you are on: on the click the
// filled tab glides to the one chosen and the section under the tabs slips out (filings-tabs.js); the next page then
// opens and its section slips in from the side its tab is on. (Before, a page-to-page view transition held a still
// picture of the old page until the new one was ready - up to half a second - and blended the two sections as they
// moved.) This part, loaded in the page's head, marks a page opened from one of the other two: "filings-moving" stops
// the page's own rise-in (styles.css pageShellEnter) and data-filings-arrive says the side ("forward" = from a tab on
// the left), for filings-tabs.js. A page prepared in the background (below) is marked when it is opened.
(() => {
  const ORDER = ['/leave-requests.html', '/employee-overtime.html', '/employee-leaves.html'];
  const root = document.documentElement;
  const mark = () => {
    const act = window.navigation && navigation.activation;
    let from = act && act.from && act.navigationType === 'push' ? ORDER.indexOf(new URL(act.from.url).pathname) : -1;
    // (browsers without the Navigation API: the page clicked from, noted by filings-tabs.js a moment ago)
    if (!act) { try { const note = JSON.parse(sessionStorage.getItem('filings-from') || 'null'); if (note && Date.now() - note.t < 5000) from = ORDER.indexOf(note.page); } catch (e) {} }
    try { sessionStorage.removeItem('filings-from'); } catch (e) {}
    const here = ORDER.indexOf(location.pathname);
    if (from < 0 || here < 0 || from === here) return;
    root.classList.add('filings-moving');
    root.dataset.filingsArrive = here > from ? 'forward' : 'back';
    document.dispatchEvent(new CustomEvent('filings-arrive'));
  };
  if (document.prerendering) document.addEventListener('prerenderingchange', mark, { once: true }); else mark();
})();

// The page under the pointer made ready in the background (2026-10-21; the change "is lagging"). Resting the pointer on
// another tab (or pressing it) lets the browser prepare that page out of sight - load it, run its scripts, fetch its
// lists - so on the click it is shown at once and slides in without still setting itself up. Only on hover / press
// ("moderate"), so a page is never prepared long before it is opened and what it shows is fresh. Browsers without this
// load the page on the click as before.
(() => {
  const others = ['/leave-requests.html', '/employee-overtime.html', '/employee-leaves.html'].filter((page) => page !== location.pathname);
  if (others.length !== 2 || !(window.HTMLScriptElement && HTMLScriptElement.supports && HTMLScriptElement.supports('speculationrules'))) return;
  const rules = document.createElement('script');
  rules.type = 'speculationrules';
  rules.textContent = JSON.stringify({ prerender: [{ urls: others, eagerness: 'moderate' }] });
  document.head.append(rules);
})();
