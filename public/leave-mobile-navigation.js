(() => {
  const nav = document.querySelector('.leave-mobile-switch');
  if (!nav) return;
  const panels = [...document.querySelectorAll('.leave-dashboard-panel[data-leave-panel]')];
  const buttons = [...nav.querySelectorAll('button')];
  // phones (owner 2026-10-27: "change the animation what i want is the same on the my reports"): the highlight slides to
  // the chosen part and the part slides in from that side, like Incidents' "New report | My reports" (filings-tabs.css)
  const glider = document.createElement('span');
  glider.className = 'mobile-switch-glider';
  glider.setAttribute('aria-hidden', 'true');
  nav.prepend(glider);
  const reduced = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
  function placeGlider(animate) {
    const active = buttons.find(button => button.dataset.mobileLeave === selected);
    if (!active || !active.offsetWidth) return;
    glider.style.transition = animate && !reduced() ? '' : 'none';
    glider.style.width = active.offsetWidth + 'px';
    glider.style.transform = 'translateX(' + active.offsetLeft + 'px)';
    glider.classList.add('is-placed');
  }
  // computers (2026-10-21): one part at a time too - "Leave history" in the Requests heading, "New request" in the history's
  const goes = [...document.querySelectorAll('[data-leave-go]')];
  const mobile = matchMedia('(max-width:700px)');
  const params = new URLSearchParams(location.search);
  let selected = params.get('tab') === 'history' || (params.get('message') || '').startsWith('leave-') || location.hash.includes('history') ? 'history' : 'requests';
  function render(animate) {
    panels.forEach(panel => {
      const inactive = panel.dataset.leavePanel !== selected;
      panel.classList.toggle('mobile-leave-inactive', mobile.matches && inactive);
      panel.classList.toggle('leave-part-off', !mobile.matches && inactive);
      panel.inert = inactive;
    });
    buttons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.mobileLeave === selected)));
    // computers (2026-10-21): the leave balance cards with Requests only - Leave history shows without them
    document.body.classList.toggle('leave-history-only', !mobile.matches && selected === 'history');
    placeGlider(animate);
  }
  function arrive(direction) {
    const panel = panels.find(panel => panel.dataset.leavePanel === selected);
    if (!reduced()) {
      if (mobile.matches && direction) panel?.animate([{opacity:0,transform:'translateX(' + direction * 24 + 'px)'},{opacity:1,transform:'none'}],{duration:280,easing:'cubic-bezier(.22, .61, .36, 1)'});
      else panel?.animate([{opacity:0,transform:'translateY(8px)'},{opacity:1,transform:'translateY(0)'}],{duration:180});
      // (the balance cards come back with Requests the same way)
      if (!mobile.matches && selected === 'requests') document.querySelector('.leave-kpis')?.animate([{opacity:0,transform:'translateY(8px)'},{opacity:1,transform:'translateY(0)'}],{duration:180});
    }
    return panel;
  }
  buttons.forEach(button => button.addEventListener('click', () => {
    if (button.dataset.mobileLeave === selected) return;
    selected = button.dataset.mobileLeave;
    render(true);
    arrive(selected === 'history' ? 1 : -1);
  }));
  goes.forEach(button => button.addEventListener('click', () => {
    selected = button.dataset.leaveGo;
    render();
    arrive()?.querySelector('[data-leave-go]')?.focus({ preventScroll: true });
  }));
  // the "Leave history" button shows how many requests are waiting (the history's Pending count); phones too, on the
  // switch's "Leave history" (owner 2026-10-27: "can you moved that on the history in the filings same on others")
  const tabs = document.getElementById('leaveHistoryTabs'), badges = [...document.querySelectorAll('[data-leave-go="history"] b, [data-mobile-leave="history"] b')];
  if (tabs && badges.length) {
    const count = () => { const n = parseInt(tabs.querySelector('.lh-tab-pending .lh-tab-count')?.textContent, 10) || 0; badges.forEach((badge) => { badge.textContent = n; badge.hidden = !n; }); };
    new MutationObserver(count).observe(tabs, { childList: true, subtree: true, characterData: true });
    count();
  }
  mobile.addEventListener('change', () => render(false));
  addEventListener('resize', () => placeGlider(false));
  render(false);
  requestAnimationFrame(() => placeGlider(false));
})();
