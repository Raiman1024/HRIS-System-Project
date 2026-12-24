// Employee Attendance → a day's Time In and Time Out in the month calendar on computers as one card with two lines
// (owner asked 2026-10-22 with a picture of the "In 08:07 AM" / "Out 11:49 AM" boxes: "this one also"; chose "One card,
// two lines"). The page draws the calendar as before (employee-attendance-module.js); this puts the day's two time
// boxes in one card (.cd-card) and splits each into a small label and the time ("IN  8:07 AM"); a missing time reads
// "—", a missing Time In keeps "No time in". attendance-day-times-web.css shows it on computers; elsewhere the boxes
// keep their words.
(() => {
  const chart = document.getElementById('monthChart');
  if (!chart) return;
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // the box keeps its words (shown on phones) and gets the label and the time beside them (shown on computers)
  function split(box, label) {
    const words = box.textContent.replace(/\s+/g, ' ').trim();
    const said = words.match(/^(In|Out) (.+)$/);
    const value = box.classList.contains('calendar-time-placeholder') ? '—' : said ? said[2].replace(/^0(\d:)/, '$1') : words;
    const shown = said || !words ? label : '';
    box.innerHTML = (words ? '<span class="cd-full">' + esc(words) + '</span>' : '') + '<span class="cd-split" aria-hidden="true">' +
      (shown ? '<span class="cd-label">' + shown + '</span>' : '') + '<b class="cd-time">' + esc(value) + '</b></span>';
  }
  function decorate(stack) {
    if (stack.querySelector(':scope > .cd-card')) return;
    const boxes = [...stack.querySelectorAll(':scope > .calendar-time-badge:not(.calendar-ot):not(.calendar-adj)')];
    if (boxes.length !== 2) return;
    boxes.forEach((box, index) => split(box, index ? 'Out' : 'In'));
    const card = document.createElement('span');
    card.className = 'cd-card';
    card.append(...boxes);
    stack.prepend(card);
  }
  let queued = false;
  const run = () => { queued = false; chart.querySelectorAll('.calendar-time-stack').forEach(decorate); };
  new MutationObserver(() => { if (!queued) { queued = true; requestAnimationFrame(run); } }).observe(chart, { childList: true, subtree: true });
  run();
})();
