// Employee Filings → Leave: the leave history on computers as a table like the Overtime tab's "My overtime" (owner asked
// 2026-10-22 with a picture of the history cards: "redesign this just look like on the overtime"). app.js draws the
// cards as before; this adds to each card the parts of a table row - a date tile, the leave and when it was filed, the
// dates, the days, the status chip, the reason / the admin's note and "View details" - and a header line on top of the
// list. leave-history-web.css shows them on computers; phones keep their cards. It runs before the page is painted
// (a MutationObserver), so a redrawn list never shows its cards first.
(() => {
  const list = document.getElementById('leaveHistoryList');
  if (!list) return;
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const text = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
  // the words of a reason / a reply without its small label
  const words = (el) => (el ? [...el.childNodes].filter((n) => !(n.nodeType === 1 && n.classList.contains('lh-label'))).map((n) => n.textContent).join('').replace(/\s+/g, ' ').trim() : '');
  const FIRST_DAY = /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{1,2})\b/;
  const HEAD = '<div class="lt-thead" aria-hidden="true"><span>Leave</span><span>Dates</span><span>Days</span><span>Status</span></div>';

  function row(card) {
    if (card.querySelector(':scope > .lt-who')) return;
    const tone = card.dataset.tone || 'pending';
    const when = text(card.querySelector('.lh-chips > .lh-chip:not(.lh-chip-soft)'));
    const day = when.match(FIRST_DAY);
    const files = card.querySelector('.lh-chips .rqf-chip');
    const reason = card.querySelector('.lh-reason'), reply = card.querySelector('.lh-reply');
    card.insertAdjacentHTML('afterbegin',
      '<span class="lt-date" aria-hidden="true"><small>' + (day ? day[1] : '') + '</small><b>' + (day ? day[2] : '—') + '</b></span>' +
      '<span class="lt-who"><strong>' + esc(text(card.querySelector('.lh-title'))) + '</strong><span>' + esc(text(card.querySelector('.lh-foot > span:first-child'))) + '</span></span>' +
      '<span class="lt-when">' + esc(when) + '</span>' +
      '<span class="lt-days">' + esc(text(card.querySelector('.lh-chips > .lh-chip-soft'))) + '</span>' +
      '<span class="lt-state"><span class="lt-chip is-' + esc(tone) + '">' + esc(text(card.querySelector('.lh-status'))) + '</span></span>' +
      '<span class="lt-notes">' + (reason ? '<span class="lt-reason"><b>Reason:</b> ' + esc(words(reason)) + '</span>' : '') +
        // (a cancelled leave: its note is the admin's reason for cancelling - 2026-11-09)
        (reply ? '<span class="lt-reason"><b>' + (tone === 'cancelled' ? 'Why cancelled:' : 'Note from the admin:') + '</b> ' + esc(words(reply)) + '</span>' : '') + (files ? files.outerHTML : '') + '</span>' +
      '<span class="lt-more">View details <span aria-hidden="true">→</span></span>');
  }
  function run() {
    const cards = list.querySelectorAll(':scope > .leave-history-card');
    cards.forEach(row);
    const head = list.querySelector(':scope > .lt-thead');
    if (cards.length && !head) list.insertAdjacentHTML('afterbegin', HEAD);
    if (!cards.length && head) head.remove();
  }
  new MutationObserver(run).observe(list, { childList: true });
  run();
})();
