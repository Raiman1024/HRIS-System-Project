// Filings → Leave: "Submit request" animates on computers like the Incident reports' "Submit report" and Overtime's
// "File overtime" (owner asked 2026-10-22: "do also on the submit request as well"). app.js sends the request as before -
// it disables the button and says "Sending…" while sending, and how it went in #leaveMessage; this follows that: a
// spinner in front of "Sending…" for at least 1.4 s (no second click, the message waits), then green with a check that
// draws itself ("Request sent") and back 2 s later; one shake when something is missing or it did not go. The button
// keeps its width meanwhile. Phones keep the button as it is.
(() => {
  const form = document.getElementById('leaveForm');
  const button = document.getElementById('leaveSubmit');
  const words = button && button.querySelector('.lf-submit-text');
  const message = document.getElementById('leaveMessage');
  if (!form || !button || !words || !message) return;
  const web = window.matchMedia('(min-width: 701px)');
  const IDLE = words.textContent.trim() || 'Submit request', MIN_SENDING = 1400;
  button.insertAdjacentHTML('afterbegin', '<span class="lsm-icon" aria-hidden="true"><span class="lsm-spin"></span><svg class="lsm-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>');

  let timer = 0, since = 0, tried = 0, restWidth = 0;
  const show = (look, say) => { clearTimeout(timer); button.dataset.lsm = look; if (say) words.textContent = say; };
  const idle = () => { clearTimeout(timer); delete button.dataset.lsm; button.style.minWidth = ''; if (!button.disabled) words.textContent = IDLE; };
  const shake = () => { show('error'); timer = setTimeout(idle, 500); };
  // (the width is taken here, before app.js puts the shorter "Sending…" on the button)
  form.addEventListener('submit', () => { tried = Date.now(); if (!button.dataset.lsm) restWidth = button.offsetWidth; }, true);
  // sending while app.js keeps the button disabled; then what #leaveMessage says decides, once "Sending…" had its time
  new MutationObserver(() => {
    if (!web.matches) return;
    if (button.disabled) {
      if (button.dataset.lsm !== 'sending') { since = Date.now(); button.style.minWidth = (restWidth || button.offsetWidth) + 'px'; message.classList.add('lsm-hold'); show('sending'); }
      return;
    }
    if (button.dataset.lsm !== 'sending') return;
    words.textContent = 'Sending…'; // (app.js put "Submit request" back; it stays "Sending…" for its time)
    const sent = /^(Request sent|Filed)\b/.test(message.textContent.trim());
    clearTimeout(timer);
    timer = setTimeout(() => {
      message.classList.remove('lsm-hold');
      if (sent) { show('sent', 'Request sent'); timer = setTimeout(() => { show('back', IDLE); timer = setTimeout(idle, 450); }, 2000); } else shake();
    }, Math.max(0, MIN_SENDING - (Date.now() - since)));
  }).observe(button, { attributes: true, attributeFilter: ['disabled'] });
  // the form was missing something: said at once without sending, or a box the browser itself finds empty
  new MutationObserver(() => {
    if (web.matches && !button.disabled && !button.dataset.lsm && message.dataset.tone === 'error' && Date.now() - tried < 800) shake();
  }).observe(message, { attributes: true, attributeFilter: ['data-tone'], childList: true, characterData: true, subtree: true });
  form.addEventListener('invalid', () => { if (web.matches && !button.dataset.lsm) shake(); }, true);
})();
