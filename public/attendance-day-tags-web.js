// Employee Attendance → the labels under a day's times in the month calendar on computers as small tags in one row
// (owner asked 2026-10-22 with a picture of "OT 2 hrs approved" / "Adjusted by HR": "can you redesign this part"; chose
// "Small tags in one row"). The page draws the calendar as before (employee-attendance-module.js); this puts a day's
// overtime and "Adjusted by HR" labels side by side, each with an icon and short words ("OT 2 hrs", "Adjusted"), the
// full words showing when pointing at a tag. attendance-day-tags-web.css shows them on computers; elsewhere the full
// words stay as they were.
(() => {
  const chart = document.getElementById('monthChart');
  if (!chart) return;
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const SVG = (d, w) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + (w || 2.4) + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  const ICONS = {
    clock: SVG('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
    pencil: SVG('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>'),
    check: SVG('<path d="M5 12.5l4.5 4.5L19 7.5"/>', 3),
    cross: SVG('<path d="M7 7l10 10M17 7 7 17"/>', 3),
  };
  // the label keeps its full words (shown on phones) and gets the short ones beside them (shown on computers; "tiny"
  // in a narrow day)
  function tag(label, icon, short, tiny, mark) {
    const words = label.textContent.replace(/\s+/g, ' ').trim();
    label.title = words;
    label.innerHTML = '<span class="ct-full">' + esc(words) + '</span><span class="ct-short" aria-hidden="true">' + ICONS[icon] +
      '<b class="ct-word">' + esc(short) + '</b>' + (tiny ? '<b class="ct-tiny">' + esc(tiny) + '</b>' : '') + (mark ? ICONS[mark] : '') + '</span>';
  }
  function decorate(stack) {
    if (stack.querySelector(':scope > .ct-tags')) return;
    const ot = stack.querySelector(':scope > .calendar-ot'), adj = stack.querySelector(':scope > .calendar-adj');
    if (!ot && !adj) return;
    const row = document.createElement('span');
    row.className = 'ct-tags';
    if (ot) {
      const hours = (ot.textContent.match(/OT ([\d.]+) hrs?/) || [])[1];
      const mark = ot.classList.contains('is-approved') ? 'check' : ot.classList.contains('is-declined') ? 'cross' : '';
      tag(ot, 'clock', hours ? 'OT ' + hours + (hours === '1' ? ' hr' : ' hrs') : 'OT', hours ? 'OT ' + hours + 'h' : 'OT', mark);
      row.append(ot);
    }
    if (adj) {
      tag(adj, 'pencil', 'Adjusted', '');
      row.append(adj);
    }
    stack.append(row);
  }
  let queued = false;
  const run = () => { queued = false; chart.querySelectorAll('.calendar-time-stack').forEach(decorate); };
  new MutationObserver(() => { if (!queued) { queued = true; requestAnimationFrame(run); } }).observe(chart, { childList: true, subtree: true });
  run();
})();
