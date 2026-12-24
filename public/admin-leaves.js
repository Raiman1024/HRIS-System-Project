(() => {
  const list = document.getElementById('leaveRequestList');
  if (!list) return;

  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const initials = (name) => {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    return (parts[0][0] + (parts[1] ? parts[1][0] : '')).toUpperCase();
  };
  const formatDate = (value) => new Date(value).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  const formatDateShort = (value) => new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  const isHalfDay = (leave) => String(leave.leave_type || '').toLowerCase() === 'half day';
  const formatTime = (value) => (value ? new Date('1970-01-01T' + String(value).slice(0, 5) + ':00').toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '');
  const dayCount = (start, end) => Math.max(1, Math.round((new Date(end) - new Date(start)) / 86400000) + 1);

  let leaves = [];
  let employeesById = new Map();
  let activeFilter = 'pending';
  let searchQuery = '';
  let activeMonth = 'all'; // "YYYY-MM" of the leave's start date: the month calendar on Approved / Rejected / Cancelled
  const monthKey = (leave) => String(leave.start_date || leave.created_at || '').slice(0, 7);
  const monthLabel = (key) => { const [y, m] = key.split('-').map(Number); return y && m ? new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) : 'No date'; };

  function statusClass(status) {
    const s = String(status).toLowerCase();
    if (s === 'pending') return 'pa-status-late';
    if (s === 'approved') return 'pa-status-present';
    if (s === 'cancelled') return 'pa-status-cancelled';
    return 'pa-status-absent';
  }

  function employeeFor(leave) {
    return employeesById.get(String(leave.employee_id));
  }

  function renderSummary() {
    // One month is shown at a time, so Approved / Rejected / Cancelled count the month being viewed; Pending review counts
    // every request still waiting, whatever its month (its list has no month switch - owner, 2026-12-10, below)
    const byMonth = activeMonth !== 'all';
    const inView = byMonth ? leaves.filter((l) => monthKey(l) === activeMonth) : leaves;
    const count = (status) => (status === 'pending' ? leaves : inView).filter((l) => String(l.status).toLowerCase() === status).length;
    const motion = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const counts = [['leaveSummaryPending', count('pending')], ['leaveSummaryApproved', count('approved')], ['leaveSummaryRejected', count('rejected')], ['leaveSummaryCancelled', count('cancelled')]];
    // (the computer cards, kpi-cards.css: each number light grey at 0, and a slim bar of its share of the month's requests)
    const all = counts.reduce((sum, [, value]) => sum + value, 0);
    counts.forEach(([id, value]) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.dataset.count = value;
      el.parentElement.style.setProperty('--share', (all ? Math.round(value / all * 100) : 0) + '%');
      if (el.textContent === String(value)) return;
      const first = el.textContent === '—';
      el.textContent = value;
      if (motion && !first) el.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' });
    });
    // phones' status switch: the badge on Pending only while something waits
    document.querySelector('[data-leave-kpi="pending"]')?.toggleAttribute('data-hot', count('pending') > 0);
    const totalEl = document.getElementById('leaveSummaryTotal');
    if (totalEl) totalEl.textContent = leaves.length;
    const staff = document.getElementById('leaveSummaryEmployees');
    if (staff) {
      const people = [...employeesById.values()].filter((e) => e.role === 'employee').length;
      staff.textContent = people;
      // (phones show it as "12 employees" under "Leave credits")
      staff.dataset.unit = people === 1 ? 'employee' : 'employees';
    }
  }

  const requestsSection = document.getElementById('leaveRequestsSection');
  const creditsPanel = document.getElementById('leaveCreditsPanel');
  const creditsBody = document.getElementById('leaveCreditsBody');
  const creditsCard = document.querySelector('[data-leave-credits]');
  // the heading's Leave credits button (computers - owner asked 2026-10-20; the All employees card stays on phones only)
  const creditsHead = document.querySelector('[data-leave-credits-head]');
  const creditNum = (v, d) => (v === null || v === undefined || v === '' ? d : Number(v));
  const LEAVE_TYPES = [
    { key: 'sick', field: 'sick_leave_total', body: 'sickLeaveTotal', label: 'Sick Leave', def: 15 },
    { key: 'vacation', field: 'vacation_leave_total', body: 'vacationLeaveTotal', label: 'Vacation Leave', def: 15 },
    { key: 'sil', field: 'sil_leave_total', body: 'silLeaveTotal', label: 'Service Incentive Leave', def: 5 }
  ];
  const avatarHtml = (e) => (e.profile_image ? `<img src="${esc(e.profile_image)}" alt="" data-initials="${esc(initials(e.full_name || e.username))}">` : esc(initials(e.full_name || e.username)));
  // the leave types that use up an allowance: its own, and an Emergency Leave uses Sick Leave days (owner 2026-11-03, "the
  // emergency leave can you connect it in the sick leave also"; chose all approved ones - the employee's side, app.js, the same)
  const CREDIT_ALSO = { 'sick leave': ['emergency leave'] };
  const usesCredit = (type, label) => { const t = String(type || '').toLowerCase(), l = String(label || '').toLowerCase(); return t === l || (CREDIT_ALSO[l] || []).includes(t); };
  const creditTypeOf = (leaveType) => LEAVE_TYPES.find((t) => usesCredit(leaveType, t.label));
  const usedDays = (emp, label) => leaves
    .filter((l) => String(l.employee_id) === String(emp.id) && String(l.status).toLowerCase() === 'approved' && usesCredit(l.leave_type, label))
    .reduce((sum, l) => sum + dayCount(l.start_date, l.end_date), 0);
  const balance = (emp, t) => {
    const total = creditNum(emp[t.field], t.def);
    const used = usedDays(emp, t.label);
    return { total, used, left: Math.max(0, total - used) };
  };
  // A waiting request for more days than the employee has left (owner 2026-10-28, "add it the warning"): "Only 1 left"
  // under its dates, and a note in its window. It only warns - the admin still decides (the employee was warned too).
  const overLeft = (leave) => {
    const t = creditTypeOf(leave.leave_type);
    const emp = employeeFor(leave);
    if (!t || !emp || String(leave.status).toLowerCase() !== 'pending') return null;
    const days = dayCount(leave.start_date, leave.end_date), b = balance(emp, t);
    return days > b.left ? { days, left: b.left, label: t.label } : null;
  };
  const dayWord = (n) => n.toLocaleString() + ' day' + (n === 1 ? '' : 's');

  // computers (owner asked 2026-10-19: the leave credits list as a table; 2026-10-20: roomy - "don't compress"): each kind
  // in its own box - the days left large, "of 15" on the right, a thick bar of what is left, and what is used under it
  // (data-web: phones keep "15 days allocated" / "remaining")
  const figure = (b) => {
    if (!b.total) return '<span class="lcx" data-web data-state="none"><span class="lcx-top"><b>—</b><span>No credits set</span></span></span>';
    const state = b.left ? 'ok' : 'empty';
    return `<span class="lcx" data-web data-state="${state}"><span class="lcx-top"><b>${b.left}</b><span>${b.left === 1 ? 'day' : 'days'} left</span><em>of ${b.total}</em></span>`
      + `<span class="lcx-bar" aria-hidden="true"><i style="width:${Math.round(b.left / b.total * 100)}%"></i></span>`
      + `<small class="lcx-foot">${!b.used ? 'None used yet' : !b.left ? 'All used' : b.used + ' used'}</small></span>`;
  };
  // phones (owner, 2026-10-29: chose "Ring meters"): each employee's own cell - the photo, the name, the position, the days
  // left in all, and a ring per leave type filled to the share still left (admin-leaves-mobile.css shows it on phones only)
  const RING_NAMES = { sick: 'Sick', vacation: 'Vacation', sil: 'SIL' };
  const ringsCell = (e) => {
    const all = LEAVE_TYPES.map((t) => [t, balance(e, t)]);
    const left = all.reduce((sum, [, b]) => sum + b.left, 0);
    const rings = all.map(([t, b]) => `<div class="lcr-type" data-type="${t.key}"><span class="lcr-ring" style="--lcr-p:${b.total ? Math.round(Math.min(1, b.left / b.total) * 1000) / 10 : 0}"><b>${esc(b.left.toLocaleString())}</b><small>left</small></span>`
      + `<strong>${RING_NAMES[t.key]}</strong><small>of ${esc(b.total.toLocaleString())}${b.used ? ` · ${esc(b.used.toLocaleString())} used` : ''}</small></div>`).join('');
    return `<td class="lcr"><div class="lcr-head"><span class="lcr-avatar" aria-hidden="true">${avatarHtml(e)}</span><span class="lcr-who"><strong>${esc(e.full_name || e.username)}</strong><small>${esc(e.position || e.email || '—')}</small></span>`
      + `<span class="lcr-total"><b>${esc(left.toLocaleString())}</b> days left</span></div><div class="lcr-rings">${rings}</div></td>`;
  };
  function renderCredits() {
    const staff = [...employeesById.values()].filter((e) => e.role === 'employee');
    creditsBody.innerHTML = staff.length ? staff.map((e) => `<tr data-id="${esc(e.id)}" tabindex="0">
        <td><div class="lc-identity"><span class="lc-avatar" aria-hidden="true">${avatarHtml(e)}</span><div><div class="lc-name">${esc(e.full_name || e.username)}</div><div class="lc-email">${esc(e.email || '—')}</div></div></div></td>
        <td><span class="lc-pos">${esc(e.position || '—')}</span></td>
        ${LEAVE_TYPES.map((t) => { const b = balance(e, t); return `<td><div class="lc-balance" data-type="${t.key}" style="--left:${b.total ? Math.round(b.left / b.total * 100) : 0}%"><span class="lc-total">${b.total}<small> days allocated</small></span><span class="lc-sub">${b.left} remaining · ${b.used} used</span>${figure(b)}<i class="lc-bar" aria-hidden="true"></i></div></td>`; }).join('')}
        ${ringsCell(e)}
      </tr>`).join('') : '<tr><td colspan="5" class="lc-empty">No employee accounts found.</td></tr>';
    document.getElementById('leaveCreditsSubtitle').textContent = 'As of ' + new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
    document.getElementById('leaveCreditsFooter').textContent = `${staff.length} employee account${staff.length === 1 ? '' : 's'} · Select an employee to view or edit their leave`;
  }

  function openEmployeeCredits(emp, trigger) {
    const dialog = document.createElement('dialog');
    dialog.className = 'leave-request-dialog leave-credits-dialog';
    dialog.setAttribute('aria-labelledby', 'leaveCreditsHeading');
    const typeIcons = {
      sick: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7Z"/></svg>',
      vacation: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
      sil: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2 15 8.5 22 9.3l-5.2 4.8L18.2 21 12 17.6 5.8 21l1.4-6.9L2 9.3l7-.8Z"/></svg>'
    };
    const pct = (left, total) => (total > 0 ? Math.round(Math.min(1, left / total) * 100) : 0);
    const cards = LEAVE_TYPES.map((t) => {
      const b = balance(emp, t);
      return `<div class="lc-card" data-type="${t.key}">
        <div class="lc-card-head"><span class="lc-card-icon" aria-hidden="true">${typeIcons[t.key]}</span><h4>${t.label}</h4></div>
        <div class="lc-card-stats"><div><strong data-role="left">${b.left}</strong><span>Remaining</span></div><div><strong>${b.used}</strong><span>Used</span></div></div>
        <p class="lcw-figure" data-web><b data-role="left">${b.left}</b><span>of <i data-role="total">${b.total}</i> days left</span><em>${b.used ? b.used + ' used' : 'none used yet'}</em></p>
        <div class="lc-meter" data-role="meter" style="--left:${pct(b.left, b.total)}%" aria-hidden="true"><i></i></div>
        <label class="lc-credit"><span>Total credits<small class="lcw-was" data-web>was ${b.total}</small></span>
          <span class="lc-stepper"><button type="button" data-step="-1" aria-label="One day less">−</button><input type="number" min="0" step="1" name="${t.key}" value="${b.total}" aria-label="${t.label} total credits"><button type="button" data-step="1" aria-label="One day more">+</button></span>
        </label>
      </div>`;
    }).join('');
    dialog.innerHTML = `<div class="leave-dialog-head"><div class="lc-identity"><span class="lc-avatar lc-avatar-lg" aria-hidden="true">${avatarHtml(emp)}</span><div><span class="lc-eyebrow">MANAGE LEAVE CREDITS</span><h3 id="leaveCreditsHeading">${esc(emp.full_name || emp.username)}</h3><div class="lc-email">${esc([emp.position, emp.department].filter(Boolean).join(' · ') || 'Employee')}</div></div></div><button type="button" class="leave-dialog-close" aria-label="Close">×</button></div>
      <div class="leave-dialog-content"><p class="lcw-hint" data-web>Days left = total credits − approved leave days. Use − / + or type a number, then save.</p><div class="lc-cards">${cards}</div></div>
      <div class="leave-dialog-footer"><span class="lc-status" role="status"></span><button type="button" class="lc-cancel">Cancel</button><button type="button" class="lc-save" disabled>Save changes</button></div>`;
    const closeDialog = () => {
      if (dialog.classList.contains('payslip-closing')) return;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { dialog.close(); return; }
      dialog.classList.add('payslip-closing');
      const finish = () => { if (dialog.open) dialog.close(); };
      dialog.addEventListener('animationend', (ev) => { if (ev.target === dialog && ev.animationName === 'payslipDialogExit') finish(); });
      setTimeout(finish, 260);
    };
    dialog.querySelector('.leave-dialog-close').addEventListener('click', closeDialog);
    dialog.addEventListener('cancel', (ev) => { ev.preventDefault(); closeDialog(); });
    dialog.addEventListener('click', (ev) => { if (ev.target === dialog) closeDialog(); });
    // The row may have been redrawn by a save: return focus to this employee's current row
    dialog.addEventListener('close', () => { dialog.remove(); const row = trigger?.isConnected ? trigger : creditsBody.querySelector(`tr[data-id="${CSS.escape(String(emp.id))}"]`); row?.focus(); });
    const status = dialog.querySelector('.lc-status');
    const save = dialog.querySelector('.lc-save');
    const original = Object.fromEntries(LEAVE_TYPES.map((t) => [t.key, String(balance(emp, t).total)]));
    // Keep remaining + bar in step with the typed total; Save only lights up when something changed
    const syncCard = (input) => {
      const t = LEAVE_TYPES.find((x) => x.key === input.name);
      const card = input.closest('.lc-card');
      const total = Math.max(0, Number(input.value) || 0);
      const left = Math.max(0, total - usedDays(emp, t.label));
      card.querySelectorAll('[data-role="left"]').forEach((el) => { el.textContent = left; });
      // (computers: the total in the figure line, and what it was before this change)
      const shownTotal = card.querySelector('[data-role="total"]'); if (shownTotal) shownTotal.textContent = total;
      const was = card.querySelector('.lcw-was'); if (was) was.textContent = 'was ' + original[t.key];
      card.querySelector('[data-role="meter"]').style.setProperty('--left', pct(left, total) + '%');
      card.classList.toggle('is-changed', input.value !== original[t.key]);
      const changed = [...dialog.querySelectorAll('.lc-card input')].some((i) => i.value !== original[i.name]);
      save.disabled = !changed;
      // the foot says how many totals are changed and not saved yet
      const count = [...dialog.querySelectorAll('.lc-card input')].filter((i) => i.value !== original[i.name]).length;
      if (count) { status.textContent = `${count} change${count === 1 ? '' : 's'} not saved yet`; status.dataset.state = 'changed'; }
      else if (status.dataset.state === 'changed' || status.dataset.state === 'ok') { status.textContent = ''; status.dataset.state = ''; }
    };
    dialog.querySelectorAll('.lc-card input').forEach((input) => input.addEventListener('input', () => syncCard(input)));
    dialog.querySelectorAll('.lc-stepper [data-step]').forEach((button) => button.addEventListener('click', () => {
      const input = button.parentElement.querySelector('input');
      input.value = Math.max(0, (Number(input.value) || 0) + Number(button.dataset.step));
      syncCard(input);
    }));
    dialog.querySelector('.lc-cancel').addEventListener('click', closeDialog);
    save.addEventListener('click', async () => {
      const body = {};
      for (const t of LEAVE_TYPES) body[t.body] = Number(dialog.querySelector(`[name="${t.key}"]`).value);
      if (Object.values(body).some((v) => !Number.isFinite(v) || v < 0)) { status.textContent = 'Enter 0 or more for every leave type.'; status.dataset.state = 'error'; return; }
      save.disabled = true; status.textContent = 'Saving…'; status.dataset.state = '';
      // Button: spinner while saving → green check on success (or a shake on failure)
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const changedCards = [...dialog.querySelectorAll('.lc-card.is-changed')];
      save.classList.remove('is-saved', 'is-failed');
      save.classList.add('is-saving');
      const started = Date.now();
      try {
        const res = await fetch('/api/employees/' + encodeURIComponent(emp.id), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        if (!res.ok) throw new Error();
        if (!reduced) await new Promise((r) => setTimeout(r, Math.max(0, 450 - (Date.now() - started)))); // let the spinner be seen
        LEAVE_TYPES.forEach((t) => { emp[t.field] = body[t.body]; original[t.key] = String(body[t.body]); });
        dialog.querySelectorAll('.lc-card').forEach((card) => card.classList.remove('is-changed'));
        status.textContent = 'Saved'; status.dataset.state = 'ok';
        save.classList.remove('is-saving'); save.classList.add('is-saved');
        changedCards.forEach((card) => { card.classList.remove('is-just-saved'); void card.offsetWidth; card.classList.add('is-just-saved'); });
        // After the check-mark animation, the window closes by itself
        setTimeout(closeDialog, reduced ? 300 : 1100);
        renderCredits();
      } catch {
        status.textContent = 'Could not save. Try again.'; status.dataset.state = 'error';
        save.classList.remove('is-saving'); save.classList.add('is-failed');
        setTimeout(() => save.classList.remove('is-failed'), 600);
      } finally { save.disabled = ![...dialog.querySelectorAll(".lc-card input")].some((i) => i.value !== original[i.name]); }
    });
    document.body.append(dialog);
    dialog.showModal();
  }

  function showCredits(show) {
    creditsPanel.hidden = !show;
    requestsSection.hidden = show;
    if (creditsCard) creditsCard.setAttribute('aria-pressed', String(show));
    if (creditsHead) creditsHead.setAttribute('aria-pressed', String(show));
    if (show) {
      renderCredits();
      document.querySelectorAll('[data-leave-kpi]').forEach((c) => c.setAttribute('aria-pressed', 'false'));
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        creditsPanel.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 280, easing: 'cubic-bezier(.2,.8,.2,1)' });
      }
    }
  }

  const openRow = (ev) => {
    const tr = ev.target.closest('tr[data-id]');
    const emp = tr && employeesById.get(tr.dataset.id);
    if (emp) openEmployeeCredits(emp, tr);
  };
  creditsBody.addEventListener('click', openRow);
  creditsBody.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); openRow(ev); } });

  // (the Leave credits row - phones: open, and pressed again, back to the requests, as the heading's button does; the
  // status switch is hidden while the credits are open, owner 2026-10-29)
  if (creditsCard) {
    const open = () => { if (creditsPanel.hidden) showCredits(true); else { showCredits(false); renderList(); } };
    creditsCard.addEventListener('click', open);
    creditsCard.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); open(); }
    });
  }
  document.getElementById('leaveCreditsBack')?.addEventListener('click', () => { showCredits(false); renderList(); });
  // (open: the leave credits; pressed again: back to the requests, as a status card does)
  creditsHead?.addEventListener('click', () => { if (creditsPanel.hidden) showCredits(true); else { showCredits(false); renderList(); } });

  function matchesFilter(leave) {
    if (activeFilter === 'all') return true;
    return String(leave.status).toLowerCase() === activeFilter;
  }

  function matchesSearch(leave) {
    if (!searchQuery) return true;
    const employee = employeeFor(leave);
    const haystack = (employee?.full_name || employee?.username || '') + ' ' + (leave.leave_type || '');
    return haystack.toLowerCase().includes(searchQuery);
  }

  // Files the employee attached to a request (request-files.js): a "2 files" word on its card, the files themselves in its window
  const attachedChip = (leave) => (window.RequestFiles ? window.RequestFiles.chip('leave', leave.id, leave.employee_id) : '');
  const attachedFiles = (leave) => (window.RequestFiles ? window.RequestFiles.html('leave', leave.id, leave.employee_id) : '');

  function requestCard(leave) {
    const employee = employeeFor(leave);
    const name = employee?.full_name || employee?.username || 'Employee';
    const pending = String(leave.status).toLowerCase() === 'pending';
    // (an approved leave the admin cancelled: its reason under the admin's note, on the card and in its window)
    const cancelNote = String(leave.status).toLowerCase() === 'cancelled' && leave.cancel_note ? leave.cancel_note : '';
    const days = dayCount(leave.start_date, leave.end_date);
    const over = overLeft(leave);
    const dates = formatDateShort(leave.start_date) === formatDateShort(leave.end_date)
      ? formatDateShort(leave.start_date)
      : formatDateShort(leave.start_date) + ' – ' + formatDateShort(leave.end_date);
    const face = employee?.profile_image ? `<img src="${esc(employee.profile_image)}" alt="" data-initials="${esc(initials(name))}" />` : esc(initials(name));
    // phones (owner, 2026-10-29: "the leave requests as well" - the admin Overtime cards' design): the first day as a tile, the leave type as the title, how long on one line, a warning when it asks for
    // more days than are left, the reason and the admin's note as quotes, the files, and under a line who filed it with
    // Review / View - the card opens the request's window, where it is decided (admin-leaves-mobile.css draws these)
    const tile = (options) => new Date(leave.start_date).toLocaleDateString('en-US', { timeZone: 'UTC', ...options });
    const short = (value) => new Date(value).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
    const span = isHalfDay(leave) ? `<b>Half a day</b>${leave.leave_time ? ' · ' + esc(formatTime(leave.leave_time)) : ''}`
      : days === 1 ? '<b>1</b> calendar day' : `<b>${esc(short(leave.start_date))} – ${esc(short(leave.end_date))}</b> · ${days} calendar days`;
    const filed = leave.created_at ? new Date(leave.created_at).toLocaleDateString('en-US', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric' }) : '';
    const phone = `<span class="lrc-date" aria-hidden="true"><small>${esc(tile({ month: 'short' }))}</small><b>${esc(tile({ day: 'numeric' }))}</b><i>${esc(tile({ weekday: 'short' }))}</i></span>`
      + `<strong class="lrc-title">${esc(leave.leave_type)}</strong><span class="lrc-line">${span}</span>`
      + (over ? `<span class="lrc-flag">${over.left ? `Only ${esc(over.left.toLocaleString())} left` : 'None left'}</span>` : '')
      + `<span class="lrc-quote"><b>Reason</b>${esc(leave.reason || 'No reason provided')}</span>` + (leave.admin_message ? `<span class="lrc-quote"><b>Your note</b>${esc(leave.admin_message)}</span>` : '')
      + (cancelNote ? `<span class="lrc-quote"><b>Why cancelled</b>${esc(cancelNote)}</span>` : '')
      + (attachedChip(leave) ? `<span class="lrc-files">${attachedChip(leave)}</span>` : '')
      + `<span class="lrc-foot"><span class="lrc-avatar" aria-hidden="true">${face}</span><span class="lrc-who"><strong>${esc(name)}</strong><small>${filed ? 'Filed ' + esc(filed) : ''}</small></span><button type="button" class="lrc-go">${pending ? 'Review' : 'View'}</button></span>`;
    return `
      <article class="leave-review-card leave-request-row" data-status="${esc(String(leave.status).toLowerCase())}" data-request-view="${esc(leave.id)}">
        <div class="leave-review-employee">
          <span class="leave-review-employee-avatar" aria-hidden="true">${face}</span>
          <span class="leave-review-employee-name">${esc(name)}</span>
        </div>
        <div class="leave-review-top">
          <strong>${esc(leave.leave_type)}</strong>
          <span class="pa-status-pill ${pending ? 'pa-status-late' : statusClass(leave.status)}">${pending ? 'Awaiting approval' : esc(leave.status)}</span>
        </div>
        <div class="leave-review-dates">${isHalfDay(leave)
          ? `${formatDateShort(leave.start_date)}${leave.leave_time ? ' · ' + esc(formatTime(leave.leave_time)) : ''}<span>Half day</span>`
          : `${dates}<span>${days} calendar day${days === 1 ? '' : 's'}</span>${over ? `<em class="leave-over-tag" title="${esc(`${dayWord(over.left)} of ${over.label} left; this asks for ${dayWord(over.days)}`)}">${over.left ? `Only ${esc(over.left.toLocaleString())} left` : 'None left'}</em>` : ''}`}</div>
        <div class="leave-review-reason">
          <span>Reason for leave</span>
          <p>${esc(leave.reason || 'No reason provided')}</p>
          ${leave.admin_message ? `<p><strong>Admin reply:</strong> ${esc(leave.admin_message)}</p>` : ''}
          ${cancelNote ? `<p><strong>Why cancelled:</strong> ${esc(cancelNote)}</p>` : ''}
          ${attachedChip(leave) ? `<div class="rqf-row">${attachedChip(leave)}</div>` : ''}
        </div>
        <div class="leave-review-footer">
          <button type="button" class="leave-view-request">View request →</button>
          ${pending ? `<div class="pa-leave-actions"><button type="button" data-leave-id="${esc(leave.id)}" data-leave-decision="Rejected" aria-label="Reject ${esc(leave.leave_type)} request">Reject request</button><button type="button" data-leave-id="${esc(leave.id)}" data-leave-decision="Approved" aria-label="Approve ${esc(leave.leave_type)} request">Approve request</button></div>` : ''}
        </div>
        ${phone}
      </article>
    `;
  }

  // Total requests view: a month picker — a button showing the chosen month, opening a panel with a year switch
  // and a Jan–Dec grid (months with leave show how many requests; empty months are dimmed)
  let pickerYear = null;
  let pickerOpen = false;
  let monthStepped = false; // true when the month came from the ← / → arrows (an empty month is kept)
  // Requests are browsed one month at a time, starting at this month — there is no "All months" (phones and web)
  const byMonthOnly = { matches: true };
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const calendarIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4.5" width="18" height="16" rx="3"/><path d="M8 2.5v4M16 2.5v4M3 10h18"/></svg>';
  function monthCounts() {
    const counts = new Map();
    leaves.filter((l) => matchesFilter(l) && matchesSearch(l)).forEach((l) => { const key = monthKey(l); if (key) counts.set(key, (counts.get(key) || 0) + 1); });
    return counts;
  }
  function renderMonthBar() {
    const bar = document.getElementById('leaveMonthBar');
    if (!bar) return;
    // (none on Pending review: it lists every waiting request, whatever its month, as Incident Reports' - owner, 2026-12-10,
    // "can you removed the calendar in the pending review so all the submitted will be there any date of it?"; chose
    // "Leave + Overtime")
    bar.hidden = !leaves.length || activeFilter === 'pending';
    if (bar.hidden) { pickerOpen = false; return; }
    const counts = monthCounts();
    const noun = (n) => 'request' + (n === 1 ? '' : 's');
    if (byMonthOnly.matches && activeMonth === 'all') {
      const now = new Date();
      activeMonth = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
      pickerYear = now.getFullYear();
    }
    if (activeMonth !== 'all' && !counts.has(activeMonth) && !monthStepped && !byMonthOnly.matches) activeMonth = 'all';
    const years = [...new Set([...counts.keys()].map((k) => Number(k.slice(0, 4))))].sort((a, b) => a - b);
    if (pickerYear === null) pickerYear = activeMonth !== 'all' ? Number(activeMonth.slice(0, 4)) : (years[years.length - 1] || new Date().getFullYear());
    const yearTotal = [...counts.entries()].filter(([k]) => k.startsWith(pickerYear + '-')).reduce((a, [, n]) => a + n, 0);
    const canPrev = byMonthOnly.matches || (years.length && pickerYear > years[0]);
    const canNext = byMonthOnly.matches || (years.length && pickerYear < years[years.length - 1]);
    const current = activeMonth === 'all' ? 'All months' : monthLabel(activeMonth);
    const currentHtml = activeMonth === 'all' ? 'All months' : current.replace(/^(\S+) (\d{4})$/, '<span class="lmp-m">$1</span> <span class="lmp-y">$2</span>');
    const now = new Date(); const thisMonth = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
    // (no count beside the month - "2 pending requests": removed 2026-10-19, owner's request)
    bar.innerHTML = `
      <div class="lmp${pickerOpen ? ' is-open' : ''}">
        <button type="button" class="lmp-trigger" aria-haspopup="dialog" aria-expanded="${pickerOpen}">
          <span class="lmp-trigger-icon">${calendarIcon}</span>
          <span class="lmp-trigger-text"><small>Month of leave</small><strong>${currentHtml}</strong></span>
          <span class="lmp-caret" aria-hidden="true"></span>
        </button>
        <span class="lmp-steps"><button type="button" class="lmp-step" data-month-step="-1" aria-label="Previous month">←</button><button type="button" class="lmp-step" data-month-step="1" aria-label="Next month">→</button></span>
        <div class="lmp-panel" role="dialog" aria-label="Choose a month"${pickerOpen ? '' : ' hidden'}>
          <div class="lmp-year">
            <button type="button" class="lmp-nav" data-year-step="-1" aria-label="Previous year"${canPrev ? '' : ' disabled'}>‹</button>
            <div><strong>${pickerYear}</strong><small>${yearTotal} ${activeFilter === 'all' ? '' : esc(activeFilter) + ' '}${noun(yearTotal)} this year</small></div>
            <button type="button" class="lmp-nav" data-year-step="1" aria-label="Next year"${canNext ? '' : ' disabled'}>›</button>
          </div>
          <div class="lmp-grid">${MONTHS.map((name, index) => {
            const key = pickerYear + '-' + String(index + 1).padStart(2, '0');
            const n = counts.get(key) || 0;
            return `<button type="button" class="lmp-month${n ? ' has-leave' : ''}${key === thisMonth ? ' is-now' : ''}" data-month="${key}" aria-pressed="${key === activeMonth}"${n || byMonthOnly.matches ? '' : ' disabled'} aria-label="${esc(monthLabel(key))}, ${n} request${n === 1 ? '' : 's'}"><span>${name}</span>${n ? `<b>${n}</b>` : '<i>—</i>'}</button>`;
          }).join('')}</div>
        </div>
      </div>`;
  }
  function setPicker(open) {
    pickerOpen = open;
    renderMonthBar();
    if (open && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      document.querySelector('#leaveMonthBar .lmp-panel')?.animate([{ opacity: 0, transform: 'translateY(-6px) scale(.98)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: 'cubic-bezier(.2,.8,.2,1)' });
    }
  }

  function renderList() {
    document.querySelectorAll('[data-leave-kpi]').forEach(card => {
      card.setAttribute('aria-pressed', String(card.dataset.leaveKpi === activeFilter));
    });
    renderMonthBar();
    renderSummary();
    const byMonth = true; // every status view is grouped by month; all but Pending review can be narrowed to one month
    const anyMonth = activeFilter === 'pending' || activeMonth === 'all';
    const visible = leaves.filter((l) => matchesFilter(l) && matchesSearch(l) && (!byMonth || anyMonth || monthKey(l) === activeMonth))
      .sort(byMonth
        ? (a, b) => String(b.start_date || '').localeCompare(String(a.start_date || '')) || new Date(b.created_at) - new Date(a.created_at)
        : (a, b) => new Date(b.created_at || b.start_date) - new Date(a.created_at || a.start_date));
    if (!visible.length) {
      list.innerHTML = activeFilter === 'pending' && !searchQuery
        ? '<div class="leave-directory-empty">No leave requests are waiting.</div>'
        : `<div class="leave-directory-empty">No ${activeFilter === 'all' ? '' : activeFilter + ' '}leave requests${byMonth && !anyMonth ? ' in ' + esc(monthLabel(activeMonth)) : ''}${searchQuery ? ' match your search' : ''}.</div>`;
      return;
    }
    if (!byMonth) { list.innerHTML = visible.map(requestCard).join(''); return; }
    // Grouped under a heading per month of leave
    const groups = [];
    visible.forEach((l) => { const key = monthKey(l); const last = groups[groups.length - 1]; if (last && last.key === key) last.items.push(l); else groups.push({ key, items: [l] }); });
    list.innerHTML = groups.map((g) => `<h4 class="leave-month-heading"><span>${esc(monthLabel(g.key))}</span><small>${g.items.length} request${g.items.length === 1 ? '' : 's'}</small></h4>` + g.items.map(requestCard).join('')).join('');
  }

  // (notice: a line shown at the window's foot when it opens - "Leave cancelled." after a cancel)
  function openRequestDialog(leave, requestRow, notice = '') {
    const employee = employeeFor(leave);
    const dialog = document.createElement('dialog');
    dialog.className = 'leave-request-dialog leave-detail-redesign';
    dialog.setAttribute('aria-labelledby', 'leaveRequestTitle');
    const days = dayCount(leave.start_date, leave.end_date);
    const over = overLeft(leave);
    const statusLower = String(leave.status).toLowerCase();
    const pending = statusLower === 'pending';
    // (an approved leave can still be cancelled by the admin - owner, 2026-11-09; a cancelled one shows when and why)
    const approved = statusLower === 'approved', cancelled = statusLower === 'cancelled';
    const pillClass = pending ? 'pa-status-late' : statusClass(leave.status);
    // Computers (2026-10-19, the window redesigned): the status in the header, who filed it and when, where the request
    // stands, the weekday under each date - marked data-web; phones keep their window (leave-request-window.css)
    const name = employee?.full_name || employee?.username || 'Employee';
    const stamp = (value) => { const d = value ? new Date(value) : null; return d && !isNaN(d) ? d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' }) : ''; };
    const weekday = (value) => `<small data-web>${new Date(value).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' })}</small>`;
    // (computers: quick replies under the note - a short word on the chip, a click fills in the whole note, still editable)
    const QUICK = [['Enjoy your leave', 'Approved. Enjoy your leave!'], ['File earlier next time', 'Please file earlier next time.'], ['Not enough credits', 'Not enough leave credits left.']];
    // (computers: the foot says what is being decided - "3 calendar days · Oct 28 – 30, 2026")
    const span = (a, b) => { const x = formatDateShort(a), y = formatDateShort(b); if (x === y) return x; if (x.slice(-4) !== y.slice(-4)) return `${x} – ${y}`; return `${x.slice(0, -6)} – ${x.slice(0, 3) === y.slice(0, 3) ? y.slice(4) : y}`; };
    const deciding = isHalfDay(leave) ? `Half day · ${formatDateShort(leave.start_date)}` : `${days} calendar day${days === 1 ? '' : 's'} · ${span(leave.start_date, leave.end_date)}`;
    const decidedWord = statusLower === 'approved' ? 'Approved' : statusLower === 'rejected' ? 'Rejected' : esc(leave.status);
    const steps = [['done', 'Filed', stamp(leave.created_at)], [leave.reviewed_at || pending ? 'done' : 'todo', 'Seen by admin', stamp(leave.reviewed_at) || (pending ? 'Now' : '—')],
      pending ? ['now', 'Your decision', 'Approve or reject it below'] : ['done', decidedWord, stamp(leave.decided_at) || '—']];
    // (a cancelled leave: Filed -> Seen -> Approved -> Cancelled, each with its time)
    if (cancelled) steps.splice(2, 1, ['done', 'Approved', stamp(leave.decided_at) || '—'], ['done', 'Cancelled', stamp(leave.cancelled_at) || '—']);
    const decidedAt = cancelled ? leave.cancelled_at : leave.decided_at;
    // phones (owner, 2026-10-29: chose "Story card like Overtime" - admin-overtime.js review()): the status as a pill, the
    // dates as two tiles, the length and the leave credits left as chips, the reason as a quote, the decision as a card
    // (admin-leaves-mobile.css shows these on phones only)
    dialog.classList.add('lrs-story');
    dialog.dataset.status = statusLower;
    const md = (value) => new Date(value).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
    const wd = (value) => new Date(value).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long' });
    const tileOf = (label, big, small) => `<div class="lrs-tile"><span class="lrs-label">${label}</span><strong>${esc(big)}</strong><small>${esc(small)}</small></div>`;
    const tiles = isHalfDay(leave) ? tileOf('Date', md(leave.start_date), wd(leave.start_date)) + tileOf('Time', formatTime(leave.leave_time) || 'Not set', 'Half a day')
      : days === 1 ? tileOf('Day', md(leave.start_date), wd(leave.start_date)) + tileOf('Length', '1 day', 'One calendar day')
      : tileOf('From', md(leave.start_date), wd(leave.start_date)) + tileOf('To', md(leave.end_date), wd(leave.end_date));
    const kind = creditTypeOf(leave.leave_type);
    const credit = kind && employee ? balance(employee, kind) : null;
    const chips = (days > 1 && !isHalfDay(leave) ? `<span class="lrs-chip">${days} calendar days</span>` : '')
      + (credit ? `<span class="lrs-chip is-key">${kind.label === String(leave.leave_type) ? 'Credits' : esc(kind.label)} <b>${esc(credit.left.toLocaleString())} of ${esc(credit.total.toLocaleString())}</b> left</span>` : '');
    // (phones, as the incident report window - owner, 2026-12-10, a picture of its navy top, "can you do the same design
    // of this on the leave module"; chose "White card below": the status a pill in the navy top, who filed it a white card
    // first in the body, their photo or initials in a teal ring)
    const filedBy = [employee?.position ? esc(employee.position) : '', leave.created_at ? 'Filed ' + esc(stamp(leave.created_at)) : ''].filter(Boolean).join(' · ');
    const story = `<div class="lrs-who"><span class="lrs-avatar" aria-hidden="true">${employee ? avatarHtml(employee) : esc(initials(name))}</span><div class="lrs-who-text"><strong>${esc(name)}</strong>${filedBy ? `<span>${filedBy}</span>` : ''}</div></div><div class="lrs-when">${tiles}</div>`
      + (chips ? `<div class="lrs-chips">${chips}</div>` : '') + `<p class="lrs-quote"><b>Reason</b>${esc(leave.reason || 'No reason provided')}</p>`
      + (pending ? '' : `<p class="lrs-verdict"><b>${decidedWord}</b>${decidedAt ? `<small>${esc(stamp(decidedAt))}</small>` : ''}</p>`);
    dialog.innerHTML = `
      <div class="leave-dialog-head">
        <div><small>LEAVE REQUEST</small><h3 id="leaveRequestTitle">${esc(leave.leave_type)}</h3><span class="lrs-pill">${pending ? 'Waiting for your decision' : decidedWord}</span><span class="ldx-status" data-state="${esc(statusLower)}" data-web>${pending ? 'Waiting for your decision' : decidedWord}</span></div>
        <button type="button" class="leave-dialog-close" aria-label="Close request">×</button>
      </div>
      <div class="leave-dialog-person">
        <span class="ldx-avatar" aria-hidden="true" data-web>${employee ? avatarHtml(employee) : esc(initials(name))}</span>
        <div class="ldx-who" data-web><b>${esc(name)}</b><small>${[employee?.position ? esc(employee.position) : '', leave.created_at ? 'Filed ' + esc(stamp(leave.created_at)) : ''].filter(Boolean).join(' · ')}</small></div>
        <p class="leave-dialog-employee">${esc(employee?.full_name || employee?.username || 'Employee')}</p>
        <span class="pa-status-pill ${pillClass}">${pending ? 'Awaiting approval' : esc(leave.status)}</span>
      </div>
      <ol class="ldx-steps" data-result="${esc(statusLower)}" aria-label="Where this request stands" data-web>${steps.map(([state, label, when]) => `<li data-state="${state}"><b>${label}</b><small>${esc(when)}</small></li>`).join('')}</ol>
      <div class="leave-dialog-content">
        ${story}
        <dl class="leave-dialog-fields" data-kind="${isHalfDay(leave) ? 'half' : 'days'}">
          ${isHalfDay(leave)
            ? `<div><dt>Date</dt><dd>${formatDate(leave.start_date)}${weekday(leave.start_date)}</dd></div>
          <div><dt>Time</dt><dd>${esc(formatTime(leave.leave_time) || 'Not specified')}</dd></div>
          <div><dt>Duration</dt><dd>Half day</dd></div>`
            : `<div><dt>Start date</dt><dd>${formatDate(leave.start_date)}${weekday(leave.start_date)}</dd></div>
          <div><dt>End date</dt><dd>${formatDate(leave.end_date)}${weekday(leave.end_date)}</dd></div>
          <div><dt>Duration</dt><dd>${days} calendar day${days === 1 ? '' : 's'}</dd></div>`}
        </dl>
        ${over ? `<p class="leave-over-note"><b>More than the days left</b><span>${esc(name)} has ${esc(dayWord(over.left))} of ${esc(over.label)} left; this asks for ${esc(dayWord(over.days))}. You can still approve or reject it.</span></p>` : ''}
        <div class="leave-dialog-reason is-reason"><h4>Reason for leave</h4><p>${esc(leave.reason || 'No reason provided')}</p></div>
        ${attachedFiles(leave) ? `<div class="leave-dialog-reason rqf-block is-files"><h4>Attachments</h4>${attachedFiles(leave)}</div>` : ''}
        ${pending
          ? `<h4 class="lrs-head">Your decision</h4><label class="leave-admin-reply"><span><i class="ldx-note-face" aria-hidden="true" data-web>${employee ? avatarHtml(employee) : esc(initials(name))}</i>Note to ${esc(name)} <small data-reply-optional>Required to reject</small></span><textarea maxlength="2000" rows="4" aria-describedby="leaveReplyHint" placeholder="Why are you approving or rejecting this request?"></textarea><span class="ldx-quick" data-web>${QUICK.map(([word, note]) => `<button type="button" data-quick="${esc(note)}" title="${esc(note)}">${esc(word)}</button>`).join('')}</span><small class="ldx-count" aria-hidden="true" data-web>0 / 2000</small></label><p class="leave-review-muted" id="leaveReplyHint">${esc(name)} sees this as the reason for your decision. It’s required when rejecting.</p>`
          : (leave.admin_message ? `<div class="leave-dialog-reason is-reply"><h4>Admin reply</h4><p>${esc(leave.admin_message)}</p></div>` : '')}
        ${cancelled && leave.cancel_note ? `<div class="leave-dialog-reason is-reply is-cancel-note"><h4>Why it was cancelled</h4><p>${esc(leave.cancel_note)}</p></div>` : ''}
        ${approved ? '<div class="lcx-compose" hidden></div>' : ''}
        <p class="leave-dialog-feedback" role="status"></p>
      </div>
      <div class="leave-dialog-footer">
        <span>${pending ? `<span class="ldx-foot-plain">Review the details before deciding</span><b class="ldx-foot-what" data-web>Your decision</b><small data-web>${esc(deciding)}</small>` : approved ? `<span class="ldx-foot-plain">Approved · It can still be cancelled</span><b class="ldx-foot-what" data-web>Approved</b><small data-web>Cancel it if it should no longer count</small>` : 'Decision recorded · No further action needed'}</span>
        ${pending ? `<div class="pa-leave-actions"><button type="button" data-dialog-decision="Rejected">Reject<span class="ldx-word"> request</span></button><button type="button" data-dialog-decision="Approved">Approve<span class="ldx-word"> request</span></button></div>` : ''}
        ${approved ? '<div class="pa-leave-actions" data-leave-cancel-actions><button type="button" data-leave-cancel="start">Cancel leave</button></div>' : ''}
      </div>
    `;
    document.body.append(dialog);
    const closeDialog = () => {
      if (dialog.classList.contains('payslip-closing')) return;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { dialog.close(); return; }
      dialog.classList.add('payslip-closing');
      const finish = () => { if (dialog.open) dialog.close(); };
      dialog.addEventListener('animationend', (e) => { if (e.target === dialog && e.animationName === 'payslipDialogExit') finish(); });
      setTimeout(finish, 260);
    };
    dialog.querySelector('.leave-dialog-close').onclick = closeDialog;
    dialog.addEventListener('cancel', (e) => { e.preventDefault(); closeDialog(); });
    dialog.addEventListener('close', () => { dialog.remove(); requestRow?.querySelector('.leave-view-request')?.focus(); });
    // a quick reply: into the note (after what is there), then the note as if typed
    dialog.querySelectorAll('[data-quick]').forEach((chip) => chip.addEventListener('click', (event) => {
      event.preventDefault();
      const note = dialog.querySelector('.leave-admin-reply textarea'); if (!note) return;
      note.value = (note.value.trim() ? note.value.replace(/\s*$/, ' ') : '') + chip.dataset.quick;
      note.dispatchEvent(new Event('input', { bubbles: true }));
      note.focus(); note.setSelectionRange(note.value.length, note.value.length);
    }));
    // the note: how much is written; once something is, the "needs a note" mark goes
    dialog.querySelector('.leave-admin-reply textarea')?.addEventListener('input', (event) => {
      const box = event.target.closest('.leave-admin-reply'), count = box.querySelector('.ldx-count');
      if (count) count.textContent = event.target.value.length + ' / 2000';
      if (event.target.value.trim()) { box.classList.remove('needs-note'); const said = dialog.querySelector('.leave-dialog-feedback'); if (said && said.dataset.ask) { said.textContent = ''; delete said.dataset.ask; } }
    });
    dialog.querySelectorAll('[data-dialog-decision]').forEach((action) => {
      action.onclick = () => {
        const note = dialog.querySelector('textarea');
        if (action.dataset.dialogDecision === 'Rejected' && note && !note.value.trim()) {
          dialog.querySelector('.leave-dialog-feedback').textContent = 'Add a short reason so the employee knows why it was rejected.';
          note.closest('.leave-admin-reply')?.classList.add('needs-note');
          dialog.querySelector('.leave-dialog-feedback').dataset.ask = '1';
          note.focus();
          return;
        }
        dialog.querySelectorAll('[data-dialog-decision]').forEach((b) => (b.disabled = true));
        dialog.querySelector('.leave-dialog-feedback').textContent = 'Saving decision…';
        submitDecision(leave, action.dataset.dialogDecision, dialog.querySelector('textarea')?.value || '', dialog);
      };
    });
    // An approved leave: Cancel leave first asks why (a note like Reject's, required), then Keep leave | Cancel leave
    const cancelActions = dialog.querySelector('[data-leave-cancel-actions]');
    const compose = dialog.querySelector('.lcx-compose');
    cancelActions?.addEventListener('click', (event) => {
      const button = event.target.closest('[data-leave-cancel]');
      if (!button || button.disabled) return;
      const said = dialog.querySelector('.leave-dialog-feedback');
      said.textContent = ''; delete said.dataset.ask;
      if (button.dataset.leaveCancel === 'start') {
        compose.innerHTML = `<h4 class="lrs-head">Cancel this leave</h4><label class="leave-admin-reply lcx-reason"><span><i class="ldx-note-face" aria-hidden="true" data-web>${employee ? avatarHtml(employee) : esc(initials(name))}</i>Reason for cancelling <small data-reply-optional>Required</small></span><textarea maxlength="2000" rows="3" aria-describedby="leaveCancelHint" placeholder="Why is this leave cancelled?"></textarea><small class="ldx-count" aria-hidden="true" data-web>0 / 2000</small></label><p class="leave-review-muted" id="leaveCancelHint">${esc(name)} sees this reason. The leave stops counting, and its days go back to ${esc(name)}’s leave credits.</p>`;
        compose.hidden = false;
        cancelActions.innerHTML = '<button type="button" data-leave-cancel="keep">Keep leave</button><button type="button" data-leave-cancel="confirm">Cancel leave</button>';
        const note = compose.querySelector('textarea');
        note.addEventListener('input', () => {
          const count = compose.querySelector('.ldx-count');
          if (count) count.textContent = note.value.length + ' / 2000';
          if (note.value.trim()) { note.closest('.leave-admin-reply').classList.remove('needs-note'); said.textContent = ''; delete said.dataset.ask; }
        });
        // (the reason box in full view: on phones it opened half behind the buttons)
        note.focus({ preventScroll: true });
        compose.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
        return;
      }
      if (button.dataset.leaveCancel === 'keep') {
        compose.innerHTML = '';
        compose.hidden = true;
        cancelActions.innerHTML = '<button type="button" data-leave-cancel="start">Cancel leave</button>';
        cancelActions.querySelector('button').focus();
        return;
      }
      const note = compose.querySelector('textarea');
      if (!note || !note.value.trim()) {
        said.textContent = 'Add a short reason so the employee knows why the leave was cancelled.';
        said.dataset.ask = '1';
        note?.closest('.leave-admin-reply')?.classList.add('needs-note');
        note?.focus();
        return;
      }
      cancelActions.querySelectorAll('button').forEach((b) => (b.disabled = true));
      said.textContent = 'Cancelling leave…';
      cancelLeave(leave, note.value, dialog, requestRow);
    });
    dialog.showModal();
    if (notice) dialog.querySelector('.leave-dialog-feedback').textContent = notice;
    // The employee sees "Under review" with this date once an admin has opened the request
    if (pending && !leave.reviewed_at) {
      fetch('/api/leave/' + encodeURIComponent(leave.id) + '/reviewed', { method: 'POST' })
        .then((response) => (response.ok ? response.json() : null))
        .then((result) => { if (result?.reviewed_at) leave.reviewed_at = result.reviewed_at; })
        .catch(() => {});
    }
  }

  async function submitDecision(leave, decision, adminMessage, dialog) {
    try {
      const response = await fetch('/api/leave/' + encodeURIComponent(leave.id), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: decision, admin_message: adminMessage })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Unable to save decision.');
      leave.status = decision;
      leave.admin_message = adminMessage;
      leave.decided_at = new Date().toISOString();
      leave.reviewed_at = leave.reviewed_at || leave.decided_at;
      dialog?.close();
      renderSummary();
      renderList();
    } catch (error) {
      if (dialog) {
        dialog.querySelector('.leave-dialog-feedback').textContent = error.message || 'Unable to save. Please try again.';
        dialog.querySelectorAll('[data-dialog-decision]').forEach((b) => (b.disabled = false));
      }
    }
  }

  // Cancel an approved leave (server.js: admin only, approved only, a reason required). The window opens again on the
  // cancelled leave, its foot saying so - with the payslip note when a payslip for those days was already made.
  async function cancelLeave(leave, reason, dialog, requestRow) {
    try {
      const response = await fetch('/api/leave/' + encodeURIComponent(leave.id) + '/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Unable to cancel this leave.');
      leave.status = 'Cancelled';
      leave.cancel_note = reason.trim();
      leave.cancelled_at = new Date().toISOString();
      dialog.close();
      renderSummary();
      renderList();
      openRequestDialog(leave, requestRow, result.message || 'Leave cancelled.');
    } catch (error) {
      dialog.querySelector('.leave-dialog-feedback').textContent = error.message || 'Unable to cancel. Please try again.';
      dialog.querySelectorAll('[data-leave-cancel]').forEach((b) => (b.disabled = false));
    }
  }

  list.addEventListener('click', (event) => {
    const row = event.target.closest('[data-request-view]');
    const decisionBtn = event.target.closest('[data-leave-decision]');
    if (row && !decisionBtn) {
      const leave = leaves.find((l) => String(l.id) === row.dataset.requestView);
      if (leave) openRequestDialog(leave, row);
      return;
    }
    if (decisionBtn) {
      const leave = leaves.find((l) => String(l.id) === decisionBtn.dataset.leaveId);
      if (leave) submitDecision(leave, decisionBtn.dataset.leaveDecision, '', null);
    }
  });

  document.getElementById('leaveMonthBar')?.addEventListener('click', (event) => {
    event.stopPropagation();
    if (event.target.closest('.lmp-trigger')) { setPicker(!pickerOpen); if (pickerOpen) document.querySelector('#leaveMonthBar .lmp-month[aria-pressed="true"], #leaveMonthBar .lmp-month.has-leave')?.focus(); return; }
    const step = event.target.closest('[data-year-step]');
    if (step) { pickerYear += Number(step.dataset.yearStep); renderMonthBar(); document.querySelector(`#leaveMonthBar [data-year-step="${step.dataset.yearStep}"]`)?.focus(); return; }
    // ← / →: one calendar month back or forward (from "All months" it starts at this month)
    const monthStep = event.target.closest('[data-month-step]');
    if (monthStep) {
      const dir = Number(monthStep.dataset.monthStep);
      const now = new Date();
      const target = activeMonth === 'all'
        ? new Date(now.getFullYear(), now.getMonth(), 1)
        : new Date(Number(activeMonth.slice(0, 4)), Number(activeMonth.slice(5, 7)) - 1 + dir, 1);
      activeMonth = target.getFullYear() + '-' + String(target.getMonth() + 1).padStart(2, '0');
      monthStepped = true;
      pickerYear = target.getFullYear();
      pickerOpen = false;
      renderList();
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        list.getAnimations().forEach((a) => a.cancel());
        list.animate([{ opacity: 0, transform: `translateX(${dir * 24}px)` }, { opacity: 1, transform: 'none' }], { duration: 280, easing: 'cubic-bezier(.2,.8,.2,1)' });
        document.querySelector('#leaveMonthBar .lmp-trigger strong')?.animate([{ opacity: 0, transform: `translateX(${dir * 16}px)` }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' });
      }
      return;
    }
    const chip = event.target.closest('[data-month]');
    if (!chip || chip.disabled) return;
    monthStepped = false;
    const changed = chip.dataset.month !== activeMonth;
    activeMonth = chip.dataset.month;
    pickerOpen = false;
    renderList();
    document.querySelector('#leaveMonthBar .lmp-trigger')?.focus({ preventScroll: true });
    if (changed && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      list.getAnimations().forEach((a) => a.cancel());
      list.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' });
      document.querySelector('#leaveMonthBar .lmp-trigger strong')?.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'ease-out' });
    }
  });
  // Close the picker on an outside click or Escape
  document.addEventListener('click', () => { if (pickerOpen) setPicker(false); });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && pickerOpen) { setPicker(false); document.querySelector('#leaveMonthBar .lmp-trigger')?.focus(); }
  });

  function selectFilter(filter) {
    // Coming back from All employees (leave credits) always animates, even to the status that was already selected
    const fromCredits = !creditsPanel.hidden;
    if (fromCredits) showCredits(false);
    const changed = activeFilter !== filter;
    activeFilter = filter;
    monthStepped = false;
    renderList();
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (fromCredits) {
      requestsSection.getAnimations().forEach(animation => animation.cancel());
      requestsSection.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 300, easing: 'cubic-bezier(.2,.8,.2,1)' });
      [...list.children].forEach((child, i) => child.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 320, delay: 60 + Math.min(i * 45, 225), easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' }));
    } else if (changed) {
      list.getAnimations().forEach(animation => animation.cancel());
      list.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 280, easing: 'cubic-bezier(.2,.8,.2,1)' });
    }
  }
  document.querySelectorAll('[data-leave-kpi]').forEach(card => {
    const activate = () => selectFilter(card.dataset.leaveKpi);
    card.addEventListener('click', activate);
    card.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        activate();
      }
    });
  });

  // the people and the requests, read again; false when they could not be read (the list keeps what it had)
  async function read() {
    try {
      const [employeesRes, leavesRes] = await Promise.all([
        fetch('/api/employees').then((r) => (r.ok ? r.json() : Promise.reject(new Error('unavailable')))),
        fetch('/api/leave-requests').then((r) => (r.ok ? r.json() : Promise.reject(new Error('unavailable'))))
      ]);
      if (!Array.isArray(employeesRes) || !Array.isArray(leavesRes)) return false;
      employeesById = new Map(employeesRes.map((e) => [String(e.id), e]));
      leaves = leavesRes;
      return true;
    } catch {
      return false;
    }
  }

  async function load() {
    await read();
    renderSummary();
    const requestedId = new URLSearchParams(window.location.search).get('request');
    if (requestedId) {
      const target = leaves.find((l) => String(l.id) === requestedId);
      if (target) {
        activeFilter = String(target.status).toLowerCase();
        // (at the month of that leave: a bell notice for a leave in another month opened over an empty list, 2026-10-30)
        if (monthKey(target)) { activeMonth = monthKey(target); pickerYear = Number(activeMonth.slice(0, 4)); }
        renderList();
        openRequestDialog(target, null);
        return;
      }
    }
    renderList();
  }

  // (Opening the page: until 2026-12-10 it moved to the earliest month with a leave waiting, when none waited this month -
  // a leave waiting in November did not show, 2026-10-30. Pending review now lists them all, whatever their month.)
  // a file attached to a request shows on its card as soon as it is known
  document.addEventListener('request-files-loaded', () => { if (leaves.length) renderList(); });
  // The list follows HR (owner asked 2026-10-16: a request filed while this page was open showed only after F5): read
  // again when something changed, when the page is looked at again and once a minute (follow-hr.js). Only the summary
  // and the cards are drawn again; an open request and the chosen tab, month and search stay as they are.
  if (window.followHrData) window.followHrData(async () => { if (await read()) { renderSummary(); renderList(); } });
  load();
})();
