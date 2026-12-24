// The type of leave as a coloured badge with an icon in the leave lists on computers (owner asked 2026-10-22: "highlight
// the type of leave in the leave history so it can be easy to see and understand by the admin"; chose both lists and
// "Coloured badge with icon"): the admin's Leave & Filings request list (its Leave column) and the employee's Leave
// history table. The pages draw their lists as before (admin-leaves.js; app.js + leave-history-web.js); this marks each
// type label with its kind and puts the kind's icon in front. leave-type-badges.css colours them on computers; phones
// keep theirs. It runs before the page is painted (a MutationObserver), so a redrawn list never shows plain labels.
(() => {
  const LABELS = '#leaveRequestList .leave-request-row .leave-review-top > strong, #leaveHistoryList > .leave-history-card > .lt-who > strong';
  const lists = ['leaveRequestList', 'leaveHistoryList'].map((id) => document.getElementById(id)).filter(Boolean);
  if (!lists.length) return;
  const kindOf = (name) => {
    const n = name.toLowerCase();
    return /without pay/.test(n) ? 'unpaid' : /sick/.test(n) ? 'sick' : /vacation/.test(n) ? 'vacation' : /emergency/.test(n) ? 'emergency' : /paternity|maternity/.test(n) ? 'family'
      : /half/.test(n) ? 'halfday' : /incentive/.test(n) ? 'sil' : 'other';
  };
  const SVG = (d) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';
  const ICONS = {
    sick: SVG('<rect x="3" y="6" width="18" height="14" rx="3"/><path d="M9 6V4h6v2M12 10v6M9 13h6"/>'),
    vacation: SVG('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
    emergency: SVG('<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4M12 17h.01"/>'),
    family: SVG('<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8Z"/>'),
    halfday: SVG('<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18Z" fill="currentColor"/>'),
    // (Service Incentive Leave, 2026-10-28: the star of the admin's Leave credits)
    sil: SVG('<path d="M12 2 15 8.5 22 9.3l-5.2 4.8L18.2 21 12 17.6 5.8 21l1.4-6.9L2 9.3l7-.8Z"/>'),
    // (Leave Without Pay, 2026-11-09: a coin crossed out)
    unpaid: SVG('<circle cx="12" cy="12" r="9"/><path d="M9.5 8.5h3.2a2.3 2.3 0 0 1 0 4.6H9.5V8.5Zm0 4.6v3.4M8 10.6h7.5"/><path d="m4.5 19.5 15-15"/>'),
    other: SVG('<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Z"/><path d="M14 3v6h6"/>'),
  };
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // a trailing " Leave" goes in its own span: the admin's narrow Leave column leaves it out ("Emergency"), the full name
  // shows when pointing at the badge
  function mark(label) {
    if (label.dataset.leaveType) return;
    const name = label.textContent.replace(/\s+/g, ' ').trim(), kind = kindOf(name), tail = / Leave$/i.test(name);
    label.dataset.leaveType = kind;
    label.classList.add('leave-type-badge');
    label.title = name;
    label.innerHTML = '<i class="ltb-icon" aria-hidden="true">' + ICONS[kind] + '</i><span class="ltb-name">' +
      (tail ? esc(name.slice(0, -6)) + '<span class="ltb-tail">' + esc(name.slice(-6)) + '</span>' : esc(name)) + '</span>';
  }
  const run = () => document.querySelectorAll(LABELS).forEach(mark);
  lists.forEach((list) => new MutationObserver(run).observe(list, { childList: true, subtree: true }));
  run();
})();
