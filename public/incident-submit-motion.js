// Filings → Incident reports: an animation on "Submit report" on computers (owner asked 2026-10-22: "add a animation when
// clicking the submit report to look modern and professional"; chose "Plane flies, button turns to a check", computers
// only). app.js sends the report as before - it disables the button while sending and says how it went in
// #incidentMessage; this follows that: while sending, the plane flies off and a spinner takes its place ("Sending…");
// once sent, the button turns green with a check that draws itself ("Report sent") and comes back after 2 s; when the
// report did not go, or the form is missing something, the button shakes once. Phones keep the button as it is.
(() => {
  const form = document.getElementById('incidentForm');
  const button = form && form.querySelector('.ir-submit');
  const message = document.getElementById('incidentMessage');
  if (!button || !message) return;
  const web = window.matchMedia('(min-width: 701px)');
  // the plane, a spinner and a check share one icon box; the words get their own span
  const plane = button.querySelector(':scope > svg');
  const words = [...button.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim() || 'Submit report';
  [...button.childNodes].filter((n) => n.nodeType === 3).forEach((n) => n.remove());
  const icon = document.createElement('span');
  icon.className = 'ism-icon';
  icon.setAttribute('aria-hidden', 'true');
  if (plane) { plane.classList.add('ism-plane'); icon.append(plane); }
  icon.insertAdjacentHTML('beforeend', '<span class="ism-spin"></span><svg class="ism-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>');
  const label = document.createElement('span');
  label.className = 'ism-label';
  label.textContent = words;
  button.prepend(icon);
  button.append(label);

  // "Sending…" shows at least this long, so a quick save still reads as sending, then sent; the message under the button
  // waits for it too (owner asked 2026-10-22: "add a delay ... before ... the request sent animation")
  const MIN_SENDING = 1400;
  let timer = 0, tried = 0, since = 0;
  const set = (state, say) => {
    clearTimeout(timer);
    if (state) button.dataset.ism = state; else delete button.dataset.ism;
    label.textContent = say || words;
  };
  const shake = () => { set('error'); timer = setTimeout(() => set(''), 500); };
  const settle = () => { set('back'); timer = setTimeout(() => set(''), 450); };
  form.addEventListener('submit', () => { tried = Date.now(); }, true);
  // a box the browser itself finds empty (the form is not sent then): one shake for the click, not one per box
  form.addEventListener('invalid', () => { if (web.matches && button.dataset.ism !== 'error' && button.dataset.ism !== 'sending') shake(); }, true);
  // sending while app.js keeps the button disabled; then what #incidentMessage says decides, once "Sending…" had its time
  new MutationObserver(() => {
    if (!web.matches) return;
    if (button.disabled) { since = Date.now(); message.classList.add('ism-hold'); set('sending', 'Sending…'); return; }
    if (button.dataset.ism !== 'sending') return;
    const sent = /^Report submitted/.test(message.textContent.trim());
    clearTimeout(timer);
    timer = setTimeout(() => {
      message.classList.remove('ism-hold');
      if (sent) { set('sent', 'Report sent'); timer = setTimeout(settle, 2000); } else shake();
    }, Math.max(0, MIN_SENDING - (Date.now() - since)));
  }).observe(button, { attributes: true, attributeFilter: ['disabled'] });
  // the form was missing something (said at once, without sending)
  new MutationObserver(() => {
    if (web.matches && !button.disabled && button.dataset.ism !== 'sending' && message.dataset.tone === 'error' && Date.now() - tried < 800) shake();
  }).observe(message, { attributes: true, attributeFilter: ['data-tone'], childList: true, characterData: true, subtree: true });
})();
