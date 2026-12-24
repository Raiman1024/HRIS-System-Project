// The click animation of the admin pages' KPI cards (owner asked 2026-10-14, after it was made for the Overtime page:
// "can you apply it as well in the other kpi cards in the admin panel?"): a ripple in the card's colour spreading from
// the spot clicked (from the middle, with the keyboard), a quick press, and on the Overview cards the icon's little
// bounce (the Leave & Filings and Incident Reports cards already pop their icon when chosen). An Overview card opens
// another page: it opens a moment later (0.2 s), so the press is seen. Payroll's cards and the Employees cards (since
// 2026-11-11, owner: "removed the functionality of this kpi cards") do nothing when clicked, so they get none; the
// Overtime page has its own (admin-overtime.js). Nothing moves with "reduce motion". Styles: kpi-motion.css.
(() => {
  const GROUPS = [
    { cards: '.overview-metrics > a.overview-metric' },
    { cards: '.leave-summary-grid > [role="button"]' },
    { cards: '.incident-tiles .incident-tile' }
  ];
  const SELECTOR = GROUPS.map((group) => group.cards).join(', ');
  const still = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const channels = (color) => { const m = /(\d+(?:\.\d+)?)[ ,]+(\d+(?:\.\d+)?)[ ,]+(\d+(?:\.\d+)?)/.exec(color || ''); if (!m) return null; const k = /^color\(/.test(color) ? 255 : 1; return [m[1] * k, m[2] * k, m[3] * k]; };
  const isWhite = (color) => { const c = channels(color); return !!c && Math.min(...c) > 235; };
  const isClear = (color) => !color || color === 'transparent' || /rgba\([^)]*,\s*0\)$/.test(color);
  // the card's colour: its own --tone, else its icon's colour (or the icon's background, when the icon is white on colour)
  function toneOf(card) {
    const own = getComputedStyle(card).getPropertyValue('--tone').trim();
    if (own) return own;
    const icon = card.querySelector('[class*="icon"]');
    if (icon) {
      const style = getComputedStyle(icon);
      if (!isWhite(style.color) && !isClear(style.color)) return style.color;
      if (!isClear(style.backgroundColor)) return style.backgroundColor;
    }
    return getComputedStyle(card).color;
  }
  function animate(card, event) {
    if (still()) return;
    const group = GROUPS.find((one) => card.matches(one.cards));
    if (!group) return;
    const box = card.getBoundingClientRect();
    const x = event && event.clientX ? event.clientX - box.left : box.width / 2, y = event && event.clientY ? event.clientY - box.top : box.height / 2;
    const size = Math.ceil(Math.hypot(Math.max(x, box.width - x), Math.max(y, box.height - y)) * 2);
    if (getComputedStyle(card).position === 'static') card.style.position = 'relative';
    card.classList.add('kpi-motion');
    const clip = document.createElement('span');
    clip.className = 'kpi-ripple';
    clip.setAttribute('aria-hidden', 'true');
    const wave = document.createElement('i');
    wave.style.cssText = `left:${x}px;top:${y}px;width:${size}px;height:${size}px;margin:${-size / 2}px 0 0 ${-size / 2}px;background:${toneOf(card)}`;
    clip.append(wave);
    card.append(clip);
    wave.addEventListener('animationend', () => clip.remove(), { once: true });
    setTimeout(() => clip.remove(), 1200);
    card.classList.remove('kpi-pressed');
    void card.offsetWidth;
    card.classList.add('kpi-pressed');
    clearTimeout(card.kpiPress);
    card.kpiPress = setTimeout(() => card.classList.remove('kpi-pressed'), 600);
    // the list this card opens comes in row by row
    const host = group.rows ? document.querySelector(group.rows) : null;
    if (host) { host.classList.remove('kpi-rows-in'); void host.offsetWidth; host.classList.add('kpi-rows-in'); clearTimeout(host.kpiRows); host.kpiRows = setTimeout(() => host.classList.remove('kpi-rows-in'), 1600); }
  }
  // (on the way down, before the page's own handling of the click)
  document.addEventListener('click', (event) => {
    const card = event.target && event.target.closest ? event.target.closest(SELECTOR) : null;
    if (!card) return;
    animate(card, event.detail === 0 ? null : event);
    // a card that opens another page opens it a moment later, so the press is seen (not for a new tab or window)
    if (card.tagName === 'A' && card.href && !still() && event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey && card.target !== '_blank' && !event.defaultPrevented) {
      event.preventDefault();
      const href = card.href;
      setTimeout(() => { location.href = href; }, 200);
    }
  }, true);
  // cards that are not links or buttons answer Enter and Space themselves, without a click
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const card = event.target && event.target.closest ? event.target.closest(SELECTOR) : null;
    if (!card || event.target !== card || card.tagName === 'A' || card.tagName === 'BUTTON' || event.repeat) return;
    animate(card, null);
  }, true);
})();
