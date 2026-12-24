(() => {
  const list = document.getElementById('adminIncidentList');
  if (!list) return;
  const text = (tag, value, className) => {
    const node = document.createElement(tag);
    node.textContent = value;
    if (className) node.className = className;
    return node;
  };
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // computers (wider than 700px) draw the reports as Leave & Filings' table and open them in its window; phones keep
  // their cards and sheet
  const web = window.matchMedia('(min-width: 701px)');
  const date = value => value ? new Date(value).toLocaleString() : 'Date unavailable';
  // Phones show a shorter date on the cards ("Sep 14, 2026 · 9:15 AM"); desktop CSS hides it
  const shortDate = value => value ? new Date(value).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }).replace(/, (\d{1,2}:\d{2}\s?[AP]M)$/, ' · $1') : 'Date unavailable';
  const toneOf = status => /resolved|closed/i.test(status) ? 'resolved' : /rejected|dismissed/i.test(status) ? 'rejected' : 'submitted';
  // Phones (owner 2026-10-29, "based on the design in the employee filing incident report" - its My reports cards,
  // filings-cards-phone.css): when it happened as a date tile with the day of the week, the title, its time and who was
  // involved on one line, what happened and the admin's note as quotes, the files, and who filed it with Review / View.
  // admin-incidents-mobile.css shows them on phones only.
  // phones (owner, 2026-10-29: "the profile icon of the employee is not showing"): the employee's picture in a circle that
  // held the initials - a person icon (admin-incidents-mobile.css) when there is none, or it cannot load (app.js turns it
  // back into the initials, which are not drawn there)
  const withPicture = (circle, report) => {
    if (!report.profile_image) return circle;
    const img = document.createElement('img');
    img.src = report.profile_image; img.alt = ''; img.dataset.initials = circle.textContent;
    circle.append(img);
    return circle;
  };
  function phoneParts(card, report) {
    card.querySelectorAll(':scope > [class^="irc-"]').forEach(node => node.remove());
    const tone = toneOf(String(report.status || 'Submitted'));
    const at = (() => { const d = new Date(report.occurred_at || report.created_at || ''); return Number.isNaN(d.getTime()) ? null : d; })();
    const tile = text('span', '', 'irc-date'); tile.setAttribute('aria-hidden', 'true');
    tile.append(text('small', at ? at.toLocaleDateString('en-US', { month: 'short' }) : ''), text('b', at ? String(at.getDate()) : '—'), text('i', at ? at.toLocaleDateString('en-US', { weekday: 'short' }) : ''));
    const line = text('span', '', 'irc-line');
    const atTime = at ? at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '';
    if (atTime) line.append(report.occurred_at ? 'At ' : 'Filed ', text('b', atTime));
    if (report.parties) line.append(atTime ? ' · With ' : 'With ', text('b', report.parties));
    const quote = (label, words) => { const q = text('span', '', 'irc-quote'); q.append(text('b', label), document.createTextNode(words)); return q; };
    const files = filesOf(report);
    const name = report.full_name || 'Employee';
    const filed = report.created_at ? new Date(report.created_at) : null;
    const foot = text('span', '', 'irc-foot');
    const initials = text('span', name.split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0]).join('').toUpperCase(), 'irc-avatar'); initials.setAttribute('aria-hidden', 'true');
    const who = text('span', '', 'irc-who');
    who.append(text('strong', name), text('small', filed && !Number.isNaN(filed.getTime()) ? 'Filed ' + filed.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'Filed'));
    foot.append(withPicture(initials, report), who, text('span', tone === 'submitted' ? 'Review' : 'View', 'irc-go'));
    card.append(tile, text('strong', report.title || 'Incident report', 'irc-title'));
    if (line.childNodes.length) card.append(line);
    card.append(quote('What happened', report.description || 'No description provided.'));
    if (report.admin_note) card.append(quote('Your note', report.admin_note));
    if (files.length) card.append(text('span', files.length === 1 ? '1 file attached' : files.length + ' files attached', 'irc-files'));
    card.append(foot);
  }
  // Keep a card in step with a new decision (badge text + colour, admin note line, the phone parts)
  function paintCard(card, report) {
    const status = String(report.status || 'Submitted');
    card.dataset.tone = toneOf(status);
    phoneParts(card, report);
    const badge = card.querySelector('.incident-badge');
    if (badge) { badge.textContent = status; badge.className = 'incident-badge ' + toneOf(status); }
    card.querySelector('.incident-card-note')?.remove();
    if (report.admin_note) card.querySelector('.incident-card-footer')?.before(text('p', 'Admin note: ' + report.admin_note, 'incident-card-note'));
  }
  // Saves a decision - Resolved / Dismissed with the note, or Submitted to reopen - and keeps the report in step
  async function saveStatus(report, value, note) {
    const response = await fetch('/api/incident-reports/' + encodeURIComponent(report.id) + '/status', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: value, admin_note: note }) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw Error(result.message || 'Unable to save the decision.');
    report.status = value;
    report.admin_note = value === 'Submitted' ? null : note;
    report.decided_at = value === 'Submitted' ? null : new Date().toISOString();
    // (the list may have been read again while the window was open: its copy of the report gets the decision too)
    const listed = reports.find(r => String(r.id) === String(report.id));
    if (listed && listed !== report) Object.assign(listed, { status: report.status, admin_note: report.admin_note, decided_at: report.decided_at });
    return result.message || 'Saved.';
  }
  const showToast = words => {
    const toast = text('p', words, 'incident-toast'); toast.setAttribute('role', 'status');
    document.body.append(toast); setTimeout(() => toast.remove(), 2600);
  };
  // The admin's decision: Resolve / Dismiss with a note (a note is required to dismiss), or reopen
  function decisionSection(report, card, onSaved) {
    const box = text('section', '', 'incident-decision');
    const status = String(report.status || 'Submitted');
    const decided = /resolved|dismissed/i.test(status);
    const head = text('div', '', 'incident-decision-head');
    head.append(text('h4', 'Your decision'), text('span', decided ? status + (report.decided_at ? ' · ' + date(report.decided_at) : '') : 'Awaiting review', 'incident-decision-state ' + toneOf(status)));
    const label = text('label', '', 'incident-decision-label');
    label.append(text('span', 'Note to the employee'));
    const note = document.createElement('textarea');
    note.rows = 3; note.maxLength = 2000; note.value = report.admin_note || '';
    note.placeholder = 'What was done, or why it is being dismissed (required to dismiss)…';
    label.append(note);
    const message = text('p', '', 'incident-decision-message'); message.setAttribute('role', 'status');
    const actions = text('div', '', 'incident-decision-actions');
    const make = (label, value, cls) => { const b = text('button', label, 'incident-decision-btn ' + cls); b.type = 'button'; b.dataset.status = value; return b; };
    const dismiss = make('Dismiss', 'Dismissed', 'is-dismiss');
    const resolve = make('Mark resolved', 'Resolved', 'is-resolve');
    const reopen = make('Reopen', 'Submitted', 'is-reopen');
    if (decided) actions.append(reopen);
    actions.append(dismiss, resolve);
    const buttons = [dismiss, resolve, reopen];
    const send = async (value) => {
      if (value === 'Dismissed' && !note.value.trim()) { message.textContent = 'Add a short note so the employee knows why it was dismissed.'; message.className = 'incident-decision-message is-error'; note.focus(); return; }
      buttons.forEach(b => { b.disabled = true; });
      message.textContent = 'Saving…'; message.className = 'incident-decision-message';
      try {
        const saved = await saveStatus(report, value, note.value.trim());
        paintCard(card, report);
        onSaved(saved);
        window.dispatchEvent(new CustomEvent('incident-decided'));
      } catch (error) {
        message.textContent = error.message; message.className = 'incident-decision-message is-error';
        buttons.forEach(b => { b.disabled = false; });
      }
    };
    buttons.forEach(b => b.addEventListener('click', () => send(b.dataset.status)));
    // Phones: a decided report (resolved or dismissed) is view-only — the note the employee received is locked and the
    // decision buttons are hidden (admin-incidents-mobile.css)
    if (decided && window.matchMedia('(max-width: 700px)').matches) {
      note.readOnly = true; note.placeholder = 'No note was added.';
      label.classList.add('is-locked');
      box.classList.add('is-view-only');
    }
    box.append(head, label, message, actions);
    return box;
  }
  function openReport(report, trigger) {
    const dialog = document.createElement('dialog');
    dialog.className = 'leave-request-dialog incident-detail-dialog';
    const tone = toneOf(String(report.status || 'Submitted'));
    dialog.dataset.tone = tone;
    dialog.setAttribute('aria-labelledby', 'incidentHeading');
    const head = text('div', '', 'leave-dialog-head');
    const title = text('h3', report.title || 'Incident report');
    title.id = 'incidentHeading';
    const close = text('button', '×', 'leave-dialog-close');
    close.type = 'button'; close.setAttribute('aria-label', 'Close incident report');
    const closeDialog = () => {
      if (dialog.classList.contains('payslip-closing')) return;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { dialog.close(); return; }
      dialog.classList.add('payslip-closing');
      const finish = () => { if (dialog.open) dialog.close(); };
      dialog.addEventListener('animationend', event => { if (event.target === dialog && event.animationName === 'payslipDialogExit') finish(); });
      setTimeout(finish, 260);
    };
    close.onclick = closeDialog;
    dialog.addEventListener('cancel', event => { event.preventDefault(); closeDialog(); });
    // Header: "Incident report" + title + status pill | close (no report number, and no status icon tile - the pill says
    // it: owner, 2026-12-09, a picture of the orange clock tile, "removed this on the mobile version", "For every status")
    const headText = text('div', '', 'incident-dialog-titles');
    headText.append(text('span', 'Incident report', 'incident-dialog-eyebrow'), title, text('span', String(report.status || 'Submitted'), 'incident-badge ' + tone));
    head.append(headText, close);
    const body = text('div', '', 'leave-dialog-content incident-dialog-body');
    // Who filed it and when, and whether a file came with it
    const name = report.full_name || 'Employee';
    const filedBy = text('div', '', 'incident-dialog-person');
    const avatar = text('span', name.split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0]).join('').toUpperCase(), 'incident-card-avatar');
    avatar.setAttribute('aria-hidden', 'true');
    const who = text('div', '', 'incident-dialog-who');
    who.append(text('span', 'Reported by'), text('strong', name));
    filedBy.append(avatar, who);
    const facts = text('dl', '', 'incident-dialog-facts');
    const fact = (label, value) => { const item = text('div', '', 'incident-dialog-fact'); item.append(text('dt', label), text('dd', value)); facts.append(item); };
    // when it happened (the employee's date and time, reports since 2026-10-21), then when it was filed
    const stamp = (value) => new Date(value).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
    if (report.occurred_at) fact('Happened', stamp(report.occurred_at));
    fact('Filed', report.created_at ? stamp(report.created_at) : 'Date unavailable');
    const files = filesOf(report);
    fact('Attachment', files.length ? (files.length === 1 ? '1 file' : files.length + ' files') : 'None');
    const description = text('section', '', 'incident-dialog-description');
    description.append(text('h4', 'What happened'), text('p', report.description || 'No description provided.'));
    // phones, a "Story card" (owner, 2026-10-29): who filed it and when; when it happened and when it was filed as two date
    // tiles; the files as chips; what happened as one big quote; the people involved as name chips (the parts above are
    // the computers'; admin-incidents-mobile.css shows these on phones only)
    const day = value => { const d = value ? new Date(value) : null; return d && !Number.isNaN(d.getTime()) ? d : null; };
    const clock = d => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    const happened = day(report.occurred_at), filedAt = day(report.created_at);
    const storyWho = text('div', '', 'irs-who');
    const storyAvatar = avatar.cloneNode(true); storyAvatar.className = 'irs-avatar'; withPicture(storyAvatar, report);
    const whoText = text('div', '', 'irs-who-text');
    whoText.append(text('strong', name), text('span', filedAt ? 'Filed ' + filedAt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ' · ' + clock(filedAt) : 'Reported by'));
    storyWho.append(storyAvatar, whoText);
    const when = text('div', '', 'irs-when');
    const dayTile = (label, d) => { const t = text('div', '', 'irs-day' + (d ? '' : ' is-empty')); t.append(text('span', label, 'irs-day-label'), text('strong', d ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'Not given'), text('small', d ? d.toLocaleDateString('en-US', { weekday: 'short' }) + ' · ' + clock(d) : '—')); return t; };
    when.append(dayTile('Happened', happened), dayTile('Filed', filedAt));
    const fileRow = text('div', '', 'irs-files' + (files.length ? '' : ' is-empty'));
    if (files.length) fileRow.innerHTML = window.RequestFiles.html('incident', report.id, report.employee_id); else fileRow.textContent = 'No attachment';
    const story = text('section', '', 'irs-story');
    story.append(text('h4', 'What happened'), text('p', report.description || 'No description provided.'));
    const storyParts = [storyWho, when, fileRow, story];
    if (report.parties) {
      const people = text('section', '', 'irs-people');
      const chips = text('div', '', 'irs-chips');
      String(report.parties).split(/\s*(?:,|;|\/|&|\band\b)\s*/i).map(part => part.trim()).filter(Boolean).forEach(person => {
        const chip = text('span', '', 'irs-chip');
        const mark = text('i', person.split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0]).join('').toUpperCase()); mark.setAttribute('aria-hidden', 'true');
        chip.append(mark, text('span', person));
        chips.append(chip);
      });
      people.append(text('h4', 'People involved'), chips);
      storyParts.push(people);
    }
    body.append(...storyParts, filedBy, facts, description);
    if (report.parties) {
      const parties = text('section', '', 'incident-dialog-description incident-dialog-parties');
      parties.append(text('h4', 'Parties involved'), text('p', report.parties));
      body.append(parties);
    }
    // the attached files as links (a picture or PDF opens in a new tab; a Word or text file is downloaded)
    if (files.length) {
      const attached = text('section', '', 'incident-dialog-description incident-dialog-files');
      attached.append(text('h4', files.length === 1 ? 'Attached file' : 'Attached files'));
      const links = document.createElement('div');
      links.innerHTML = window.RequestFiles.html('incident', report.id, report.employee_id);
      attached.append(links);
      body.append(attached);
    }
    body.append(decisionSection(report, trigger, (saved) => {
      closeDialog();
      showToast(saved);
    }));
    dialog.append(head, body);
    dialog.addEventListener('close', () => { dialog.remove(); trigger.focus(); });
    document.body.append(dialog); dialog.showModal();
  }
  // ----- Computers (owner, 2026-10-30: "make the incident reports look the same as the leave & filings") -----
  // A report opens in the leave request window's design (leave-request-window.css; incident-reports-web.css has its own
  // parts): the status in the header, who filed it, where it stands - Happened > Filed > Your decision -, when it happened
  // and who was involved as three tiles, what happened and the files as cards; while it waits, the note to the employee
  // (quick replies, required to dismiss) with Dismiss / Mark resolved at the foot. A decided one shows the note that was
  // sent, and at the foot the decision with Reopen and Change decision (the note and Dismiss / Mark resolved again).
  // (the quick replies' wording is mine: a short word on the chip, a click fills in the whole note, still editable)
  const QUICK = [['Handled, thank you', 'Thank you for reporting this. It has been handled.'], ['Already handled', 'This was already handled before your report.'], ['Not enough details', 'There are not enough details to act on this report.']];
  const initialsOf = name => name.split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0]).join('').toUpperCase();
  const faceOf = report => { const name = report.full_name || 'Employee'; return report.profile_image ? `<img src="${esc(report.profile_image)}" alt="" data-initials="${esc(initialsOf(name))}">` : esc(initialsOf(name)); };
  const dayOf = value => { const d = value ? new Date(value) : null; return d && !Number.isNaN(d.getTime()) ? d : null; };
  const stampOf = d => d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const peopleOf = report => String(report.parties || '').split(/\s*(?:,|;|\/|&|\band\b)\s*/i).map(part => part.trim()).filter(Boolean);
  function openReportWeb(report, trigger, askNote) {
    const dialog = document.createElement('dialog');
    dialog.className = 'leave-request-dialog leave-detail-redesign incident-web-dialog';
    dialog.setAttribute('aria-labelledby', 'incidentHeading');
    let changing = false;
    const closeDialog = () => {
      if (dialog.classList.contains('payslip-closing')) return;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { dialog.close(); return; }
      dialog.classList.add('payslip-closing');
      const finish = () => { if (dialog.open) dialog.close(); };
      dialog.addEventListener('animationend', event => { if (event.target === dialog && event.animationName === 'payslipDialogExit') finish(); });
      setTimeout(finish, 260);
    };
    // Dismiss without a note: the note is asked for (rose), as Leave's Reject is
    const askForNote = () => {
      const box = dialog.querySelector('.leave-admin-reply'), said = dialog.querySelector('.leave-dialog-feedback');
      said.textContent = 'Add a short note so the employee knows why it was dismissed.'; said.dataset.ask = '1';
      box?.classList.add('needs-note'); box?.querySelector('textarea')?.focus();
    };
    const fill = () => {
      const status = String(report.status || 'Submitted'), tone = toneOf(status), pending = tone === 'submitted', asking = pending || changing;
      const state = pending ? 'pending' : tone === 'resolved' ? 'approved' : 'rejected';
      const name = report.full_name || 'Employee', title = report.title || 'Incident report', note = report.admin_note || '';
      const happened = dayOf(report.occurred_at), filed = dayOf(report.created_at), decided = dayOf(report.decided_at);
      const people = peopleOf(report), files = filesOf(report), written = changing ? note : '';
      dialog.dataset.state = asking ? 'pending' : state;
      const steps = [[happened ? 'done' : 'todo', 'Happened', happened ? stampOf(happened) : 'Not given'], ['done', 'Filed', filed ? stampOf(filed) : '—'],
        pending ? ['now', 'Your decision', 'Resolve or dismiss it below'] : ['done', status, decided ? stampOf(decided) : '—']];
      const tile = (label, big, small) => `<div><dt>${label}</dt><dd>${esc(big)}<small>${esc(small)}</small></dd></div>`;
      const deciding = title + (happened ? ' · ' + happened.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '');
      dialog.innerHTML = `
        <div class="leave-dialog-head">
          <div><small>INCIDENT REPORT</small><h3 id="incidentHeading">${esc(title)}</h3><span class="ldx-status" data-state="${state}">${pending ? 'Waiting for your decision' : esc(status)}</span></div>
          <button type="button" class="leave-dialog-close" aria-label="Close incident report">×</button>
        </div>
        <div class="leave-dialog-person">
          <span class="ldx-avatar" aria-hidden="true">${faceOf(report)}</span>
          <div class="ldx-who"><b>${esc(name)}</b><small>${filed ? 'Filed ' + esc(stampOf(filed)) : 'Reported by ' + esc(name)}</small></div>
        </div>
        <ol class="ldx-steps" data-result="${state}" aria-label="Where this report stands">${steps.map(([done, label, when]) => `<li data-state="${done}"><b>${esc(label)}</b><small>${esc(when)}</small></li>`).join('')}</ol>
        <div class="leave-dialog-content">
          <dl class="leave-dialog-fields" data-kind="incident">
            ${tile('Date', happened ? happened.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : 'Not given', happened ? happened.toLocaleDateString('en-US', { weekday: 'long' }) : 'When it happened')}
            ${tile('Time', happened ? happened.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : 'Not given', 'When it happened')}
            ${tile('Involved', people.length ? people.join(', ') : 'No one named', people.length === 1 ? '1 person' : people.length ? people.length + ' people' : 'Besides ' + name)}
          </dl>
          <div class="leave-dialog-reason is-reason"><h4>What happened</h4><p>${esc(report.description || 'No description provided.')}</p></div>
          ${files.length ? `<div class="leave-dialog-reason rqf-block is-files"><h4>${files.length === 1 ? 'Attached file' : 'Attached files'}</h4>${window.RequestFiles.html('incident', report.id, report.employee_id)}</div>` : ''}
          ${asking
            ? `<label class="leave-admin-reply"><span><i class="ldx-note-face" aria-hidden="true">${faceOf(report)}</i>Note to ${esc(name)} <small>Required to dismiss</small></span><textarea maxlength="2000" rows="4" aria-describedby="leaveReplyHint" placeholder="What was done, or why it is being dismissed?">${esc(written)}</textarea><span class="ldx-quick">${QUICK.map(([word, words]) => `<button type="button" data-quick="${esc(words)}" title="${esc(words)}">${esc(word)}</button>`).join('')}</span><small class="ldx-count" aria-hidden="true">${written.length} / 2000</small></label><p class="leave-review-muted" id="leaveReplyHint">${esc(name)} sees this as the reason for your decision. It’s required when dismissing.</p>`
            : (note ? `<div class="leave-dialog-reason is-reply"><h4>Admin note</h4><p>${esc(note)}</p></div>` : '')}
          <p class="leave-dialog-feedback" role="status"></p>
        </div>
        <div class="leave-dialog-footer">
          ${asking
            ? `<span><b class="ldx-foot-what">Your decision</b><small>${esc(deciding)}</small></span><div class="pa-leave-actions">${pending ? '' : '<button type="button" class="ldx-cancel">Cancel</button>'}<button type="button" data-dialog-decision="Rejected" data-status="Dismissed">Dismiss</button><button type="button" data-dialog-decision="Approved" data-status="Resolved">Mark resolved</button></div>`
            : `<span><b class="ldx-foot-what">${esc(status)}</b><small>${decided ? 'Decided ' + esc(stampOf(decided)) : 'Decision recorded'}</small></span><div class="pa-leave-actions"><button type="button" class="ldx-reopen" data-status="Submitted">Reopen</button><button type="button" class="ldx-change">Change decision</button></div>`}
        </div>`;
      dialog.querySelector('.leave-dialog-close').onclick = closeDialog;
      const noteBox = dialog.querySelector('.leave-admin-reply textarea'), said = dialog.querySelector('.leave-dialog-feedback');
      // a quick reply: into the note (after what is there), then the note as if typed
      dialog.querySelectorAll('[data-quick]').forEach(chip => chip.addEventListener('click', event => {
        event.preventDefault();
        noteBox.value = ((noteBox.value.trim() ? noteBox.value.replace(/\s*$/, ' ') : '') + chip.dataset.quick).slice(0, 2000);
        noteBox.dispatchEvent(new Event('input', { bubbles: true }));
        noteBox.focus(); noteBox.setSelectionRange(noteBox.value.length, noteBox.value.length);
      }));
      // the note: how much is written; once something is, the "needs a note" mark goes
      noteBox?.addEventListener('input', () => {
        dialog.querySelector('.ldx-count').textContent = noteBox.value.length + ' / 2000';
        if (noteBox.value.trim()) { noteBox.closest('.leave-admin-reply').classList.remove('needs-note'); if (said.dataset.ask) { said.textContent = ''; delete said.dataset.ask; } }
      });
      dialog.querySelector('.ldx-change')?.addEventListener('click', () => { changing = true; fill(); dialog.querySelector('.leave-admin-reply textarea')?.focus(); });
      dialog.querySelector('.ldx-cancel')?.addEventListener('click', () => { changing = false; fill(); });
      dialog.querySelectorAll('.leave-dialog-footer [data-status]').forEach(button => button.addEventListener('click', async () => {
        const value = button.dataset.status, words = noteBox ? noteBox.value.trim() : '';
        if (value === 'Dismissed' && !words) { askForNote(); return; }
        const buttons = dialog.querySelectorAll('.leave-dialog-footer button');
        buttons.forEach(b => { b.disabled = true; });
        said.textContent = value === 'Submitted' ? 'Reopening…' : 'Saving decision…'; delete said.dataset.ask;
        try {
          const saved = await saveStatus(report, value, words);
          closeDialog(); showToast(saved);
          window.dispatchEvent(new CustomEvent('incident-decided'));
        } catch (error) {
          said.textContent = error.message;
          buttons.forEach(b => { b.disabled = false; });
        }
      }));
    };
    fill();
    dialog.addEventListener('cancel', event => { event.preventDefault(); closeDialog(); });
    dialog.addEventListener('close', () => { dialog.remove(); trigger.focus(); });
    document.body.append(dialog); dialog.showModal();
    if (askNote) askForNote();
  }
  // The kind of report as a coloured badge with its icon, like the leave type in Leave & Filings' Leave column (the
  // employee form's categories and icons, incident-report-web.js; a short word in the narrow column, the full name on
  // hover; an older report without a category shows its title)
  const svg = path => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' + path + '</svg>';
  const CATEGORIES = {
    'Accident — vehicular or on person': ['accident', 'Accident', '<path d="M5 17h14v-5l-2.2-5H7.2L5 12z"/><path d="M5 12h14"/><circle cx="8" cy="17" r="1.6"/><circle cx="16" cy="17" r="1.6"/>'],
    'Damage to property': ['damage', 'Damage', '<path d="M3 11 12 4l9 7"/><path d="M5 9.5V20h14V9.5"/><path d="m11 20 1.5-3.5L10.5 14l2.5-2.5"/>'],
    'Loss of property': ['loss', 'Lost property', '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/><path d="M11 8v3.2M11 14h.01"/>'],
    'Theft': ['theft', 'Theft', '<path d="M6 8h12l1 12H5z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/><path d="M12 12v3M12 17.5h.01"/>'],
    'Acts of aggression / violence': ['aggression', 'Aggression', '<path d="M13 2 4.5 13.5H11l-1 8.5 8.5-11.5H12z"/>'],
    'Harassment': ['harassment', 'Harassment', '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/><path d="M12 8v4M12 15h.01"/>'],
    'Misconduct': ['misconduct', 'Misconduct', '<circle cx="12" cy="12" r="9"/><path d="m5.7 5.7 12.6 12.6"/>']
  };
  const TAG = '<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/>';
  // computers: one line per report under the column headings (incident-reports-web.css) - who filed it, the kind of
  // report, when it happened, what happened (and the admin's note), the status - or, while it waits, Dismiss / Resolve
  // (Dismiss opens the report: a note is required). A click anywhere else on the line opens the report.
  function buildRow(report) {
    const status = String(report.status || 'Submitted'), tone = toneOf(status), name = report.full_name || 'Employee', title = report.title || 'Incident report';
    const happened = dayOf(report.occurred_at), filed = dayOf(report.created_at), shown = happened || filed;
    const kind = CATEGORIES[report.category || report.title];
    // ("Other": the employee's words on the badge - "Broken aircon" - the full "Other — Broken aircon" on hover, 2026-11-03)
    const label = kind ? kind[1] : report.category === 'Other' ? title.replace(/^Other — /, '') : title;
    const chip = window.RequestFiles ? window.RequestFiles.chip('incident', report.id, report.employee_id) : '';
    const row = document.createElement('article');
    row.className = 'irt-row'; row.dataset.tone = tone; row.dataset.reportId = report.id; row.tabIndex = 0;
    row.innerHTML = `<div class="irt-emp"><span class="irt-avatar" aria-hidden="true">${faceOf(report)}</span><span class="irt-name">${esc(name)}</span></div>`
      + `<div class="irt-kind"><span class="irt-badge" data-kind="${kind ? kind[0] : 'other'}" title="${esc(title)}"><i aria-hidden="true">${svg(kind ? kind[2] : TAG)}</i><span>${esc(label)}</span></span></div>`
      + `<div class="irt-when">${shown ? esc(shown.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })) : 'Date unavailable'}<span>${happened ? esc(happened.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })) : 'Date filed'}</span></div>`
      + `<div class="irt-what"><p>${esc(report.description || 'No description provided.')}</p>${report.admin_note ? `<p><strong>Admin note:</strong> ${esc(report.admin_note)}</p>` : ''}${chip ? `<div class="rqf-row">${chip}</div>` : ''}</div>`
      + `<span class="irt-pill">${tone === 'submitted' ? 'Awaiting review' : esc(status)}</span>`
      + (tone === 'submitted' ? `<div class="irt-acts"><button type="button" data-quick-status="Dismissed" aria-label="Dismiss the ${esc(title)} report">Dismiss</button><button type="button" data-quick-status="Resolved" aria-label="Mark the ${esc(title)} report resolved">Resolve</button></div>` : '');
    row.addEventListener('click', event => {
      const quick = event.target.closest('[data-quick-status]');
      if (!quick) { openReportWeb(report, row); return; }
      if (quick.dataset.quickStatus === 'Dismissed') { openReportWeb(report, row, true); return; }
      const buttons = row.querySelectorAll('.irt-acts button');
      buttons.forEach(b => { b.disabled = true; });
      saveStatus(report, 'Resolved', '')
        .then(saved => { showToast(saved); window.dispatchEvent(new CustomEvent('incident-decided')); })
        .catch(error => { showToast(error.message); buttons.forEach(b => { b.disabled = false; }); });
    });
    row.addEventListener('keydown', event => { if ((event.key === 'Enter' || event.key === ' ') && event.target === row) { event.preventDefault(); openReportWeb(report, row); } });
    return row;
  }
  // ----- List: status tiles (Submitted / Resolved / Dismissed) that filter the cards -----
  const tiles = document.getElementById('incidentStatusTiles');
  let reports = [];
  let filter = 'submitted';
  // Month calendar (like Leave & Filings): Resolved and Dismissed reports are browsed one month at a time — the month
  // they were filed — starting at this month, and their tiles count that month. Submitted (waiting) reports are listed
  // from EVERY month and their tile counts them all, so one still waiting is never hidden in an earlier month (owner,
  // 2026-11-11, "this is bug I think": the Overview said 4 waiting, this page showed only this month's 1); the month
  // calendar is put away while Submitted is chosen
  const monthBar = document.getElementById('incidentMonthBar');
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const keyOf = value => { const d = value ? new Date(value) : null; return d && !Number.isNaN(d.getTime()) ? d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') : ''; };
  const monthKey = report => keyOf(report.created_at);
  const monthLabel = key => { const [y, m] = key.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }); };
  let activeMonth = keyOf(new Date());
  let pickerYear = Number(activeMonth.slice(0, 4));
  let pickerOpen = false;
  const calendarIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4.5" width="18" height="16" rx="3"/><path d="M8 2.5v4M16 2.5v4M3 10h18"/></svg>';
  function renderMonthBar() {
    if (!monthBar) return;
    const label = (FILTERS.find(([key]) => key === filter) || [])[2] || '';
    const counts = new Map();
    reports.filter(report => toneOf(String(report.status || 'Submitted')) === filter).forEach(report => { const key = monthKey(report); if (key) counts.set(key, (counts.get(key) || 0) + 1); });
    const current = counts.get(activeMonth) || 0;
    const yearTotal = [...counts.entries()].filter(([key]) => key.startsWith(pickerYear + '-')).reduce((sum, [, n]) => sum + n, 0);
    const thisMonth = keyOf(new Date());
    const [name, year] = monthLabel(activeMonth).split(' ');
    monthBar.innerHTML = `
      <div class="lmp${pickerOpen ? ' is-open' : ''}">
        <button type="button" class="lmp-trigger" aria-haspopup="dialog" aria-expanded="${pickerOpen}">
          <span class="lmp-trigger-icon">${calendarIcon}</span>
          <span class="lmp-trigger-text"><small>Month filed</small><strong><span class="lmp-m">${name}</span> <span class="lmp-y">${year}</span></strong></span>
          <span class="lmp-trigger-count">${current} ${label.toLowerCase()} report${current === 1 ? '' : 's'}</span>
          <span class="lmp-caret" aria-hidden="true"></span>
        </button>
        <span class="lmp-steps"><button type="button" class="lmp-step" data-month-step="-1" aria-label="Previous month">←</button><button type="button" class="lmp-step" data-month-step="1" aria-label="Next month">→</button></span>
        <div class="lmp-panel" role="dialog" aria-label="Choose a month"${pickerOpen ? '' : ' hidden'}>
          <div class="lmp-year">
            <button type="button" class="lmp-nav" data-year-step="-1" aria-label="Previous year">‹</button>
            <div><strong>${pickerYear}</strong><small>${yearTotal} ${label.toLowerCase()} report${yearTotal === 1 ? '' : 's'} this year</small></div>
            <button type="button" class="lmp-nav" data-year-step="1" aria-label="Next year">›</button>
          </div>
          <div class="lmp-grid">${MONTHS.map((short, index) => {
            const key = pickerYear + '-' + String(index + 1).padStart(2, '0');
            const n = counts.get(key) || 0;
            return `<button type="button" class="lmp-month${n ? ' has-leave' : ''}${key === thisMonth ? ' is-now' : ''}" data-month="${key}" aria-pressed="${key === activeMonth}" aria-label="${monthLabel(key)}, ${n} report${n === 1 ? '' : 's'}"><span>${short}</span>${n ? `<b>${n}</b>` : '<i>—</i>'}</button>`;
          }).join('')}</div>
        </div>
      </div>`;
  }
  function setPicker(open) {
    pickerOpen = open;
    renderMonthBar();
    if (open && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      monthBar.querySelector('.lmp-panel')?.animate([{ opacity: 0, transform: 'translateY(-6px) scale(.98)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: 'cubic-bezier(.2,.8,.2,1)' });
    }
  }
  function showMonth(key, direction) {
    activeMonth = key;
    pickerYear = Number(key.slice(0, 4));
    pickerOpen = false;
    render(direction, true);
    const title = monthBar?.querySelector('.lmp-trigger strong');
    if (direction && title && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) title.animate([{ opacity: 0, transform: `translateX(${direction * 16}px)` }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }
  monthBar?.addEventListener('click', event => {
    event.stopPropagation();
    if (event.target.closest('.lmp-trigger')) { setPicker(!pickerOpen); return; }
    const yearStep = event.target.closest('[data-year-step]');
    if (yearStep) { pickerYear += Number(yearStep.dataset.yearStep); renderMonthBar(); monthBar.querySelector(`[data-year-step="${yearStep.dataset.yearStep}"]`)?.focus(); return; }
    const monthStep = event.target.closest('[data-month-step]');
    if (monthStep) {
      const dir = Number(monthStep.dataset.monthStep);
      const target = new Date(Number(activeMonth.slice(0, 4)), Number(activeMonth.slice(5, 7)) - 1 + dir, 1);
      showMonth(keyOf(target), dir);
      return;
    }
    const month = event.target.closest('[data-month]');
    if (month && month.dataset.month !== activeMonth) showMonth(month.dataset.month, month.dataset.month > activeMonth ? 1 : -1);
    else if (month) setPicker(false);
  });
  document.addEventListener('click', () => { if (pickerOpen) setPicker(false); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && pickerOpen) { setPicker(false); monthBar.querySelector('.lmp-trigger')?.focus(); } });
  // (the first card says "Pending review", as the Leave page's - owner, 2026-12-10, "can you do on the leave in the pending
  // review is the same on the incident reports do also in the overtime"; chose "Rename the first card". The third word is
  // the one the month switch counts with: "2 submitted reports". Phones say "Pending", as the Leave page's switch does)
  const FILTERS = [['submitted', 'Pending<span data-web> review</span>', 'submitted'], ['resolved', 'Resolved', 'resolved'], ['rejected', 'Dismissed', 'dismissed']];
  const icons = {
    submitted: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    resolved: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.7 2.7L16.2 9.5"/></svg>',
    rejected: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M15 9l-6 6M9 9l6 6"/></svg>'
  };
  // the files attached to a report (request-files.js; since 2026-10-16 the evidence is kept there, not in the report)
  const filesOf = report => (window.RequestFiles ? window.RequestFiles.list('incident', report.id, report.employee_id) : []);
  function buildCard(report) {
    const card = text('button', '', 'incident-report-card');
    card.type = 'button';
    const status = String(report.status || 'Submitted');
    const tone = toneOf(status);
    card.dataset.tone = tone;
    const files = filesOf(report);
    card.classList.toggle('has-attachment', files.length > 0);
    const top = text('div', '', 'incident-card-top');
    const icon = text('span', '', 'incident-card-icon'); icon.setAttribute('aria-hidden', 'true'); icon.innerHTML = icons[tone];
    const heading = text('div', '', 'incident-card-heading');
    heading.append(text('h3', report.title || 'Incident report'));
    top.append(icon, heading, text('span', status, 'incident-badge ' + tone));
    const person = text('div', '', 'incident-card-person');
    const name = report.full_name || 'Employee';
    const avatar = text('span', name.split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0]).join('').toUpperCase(), 'incident-card-avatar');
    avatar.setAttribute('aria-hidden', 'true');
    const meta = text('div', '', 'incident-person-meta');
    meta.append(text('strong', name), text('span', date(report.created_at), 'incident-date-long'), text('span', shortDate(report.created_at), 'incident-date-short'));
    person.append(avatar, meta);
    const footer = text('div', '', 'incident-card-footer');
    footer.append(text('span', files.length ? (files.length === 1 ? '1 file attached' : files.length + ' files attached') : 'No attachment'), text('span', tone === 'submitted' ? 'Review report →' : 'View report →'));
    card.append(top, person, text('p', report.description || 'No description provided.', 'incident-card-description'), footer);
    if (report.admin_note) footer.before(text('p', 'Admin note: ' + report.admin_note, 'incident-card-note'));
    phoneParts(card, report);
    card.addEventListener('click', () => openReport(report, card));
    card.dataset.reportId = report.id;
    return card;
  }
  // direction: 1 = the chosen tile is to the right of the previous one, -1 = to the left, 0 = no slide (month: the
  // month changed)
  function render(direction, month) {
    const waiting = reports.filter(report => toneOf(String(report.status || 'Submitted')) === 'submitted'); // (any month, newest first as the server sends them)
    const inMonth = reports.filter(report => monthKey(report) === activeMonth);
    const counts = { submitted: waiting.length, resolved: 0, rejected: 0 };
    inMonth.forEach(report => { const tone = toneOf(String(report.status || 'Submitted')); if (tone !== 'submitted') counts[tone] += 1; });
    renderMonthBar();
    if (monthBar) monthBar.hidden = filter === 'submitted';
    if (tiles) {
      // Tiles are built once and then updated in place, so their highlight can animate between them
      if (!tiles.children.length) {
        tiles.innerHTML = FILTERS.map(([key, label]) => `<button type="button" role="tab" class="incident-tile" data-filter="${key}" aria-selected="false"><span class="incident-tile-icon" aria-hidden="true">${icons[key]}</span><span class="incident-tile-text"><span>${label}</span><strong>0</strong></span></button>`).join('');
      }
      // (computers, incident-reports-web.css: each card's slim bar, its share of all the reports the three count)
      const total = counts.submitted + counts.resolved + counts.rejected;
      tiles.querySelectorAll('.incident-tile').forEach(tile => {
        tile.setAttribute('aria-selected', String(tile.dataset.filter === filter));
        tile.tabIndex = tile.dataset.filter === filter ? 0 : -1;
        const count = tile.querySelector('strong');
        const next = String(counts[tile.dataset.filter]);
        tile.dataset.count = next; // (phones show it as the switch's badge, none at 0 - admin-incidents-mobile.css)
        tile.style.setProperty('--share', (total ? Math.round(counts[tile.dataset.filter] / total * 100) : 0) + '%');
        if (count.textContent !== next) {
          count.textContent = next;
          // (phones only: on computers the number just changes, as on the Overtime page - owner, 2026-12-09, "match Overtime")
          if (!web.matches && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) count.animate([{ transform: 'scale(1.35)', opacity: .5 }, { transform: 'none', opacity: 1 }], { duration: 420, easing: 'cubic-bezier(.3,1.4,.5,1)' });
        }
      });
    }
    const visible = filter === 'submitted' ? waiting : inMonth.filter(report => toneOf(String(report.status || 'Submitted')) === filter);
    list.replaceChildren();
    // computers: another month moves the table sideways, as Leave & Filings' does; another status card brings the column
    // heads and then the rows in one after another, as the Overtime page's cards do (owner 2026-11-03: "the same animation
    // on the overtime on the incident report" - admin-overtime.css ot-switch-in: up 10px, .36s / .38s, 45ms apart)
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches, rise = web.matches && direction && !month && !reduced;
    const riseIn = (el, delay) => el.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: delay == null ? 360 : 380, delay: delay || 0, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'backwards' });
    if (web.matches && direction && !reduced) {
      list.getAnimations().forEach(animation => animation.cancel());
      if (month) list.animate([{ opacity: 0, transform: `translateX(${direction * 24}px)` }, { opacity: 1, transform: 'none' }], { duration: 280, easing: 'cubic-bezier(.2,.8,.2,1)' });
      else { const heads = document.querySelector('#incidentReportsSection .irt-cols'); if (heads) riseIn(heads); }
    }
    if (!visible.length) {
      const label = (FILTERS.find(([key]) => key === filter) || [])[2] || '';
      const empty = text('div', filter === 'submitted' ? 'No reports are waiting.' : 'No ' + label.toLowerCase() + ' reports in ' + monthLabel(activeMonth) + '.', 'leave-directory-empty');
      list.append(empty);
      if (rise) riseIn(empty);
      if (!web.matches && direction && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) empty.animate([{ opacity: 0, transform: `translateX(${direction * 20}px)` }, { opacity: 1, transform: 'none' }], { duration: 300, easing: 'cubic-bezier(.2,.8,.2,1)' });
      return;
    }
    visible.forEach((report, index) => {
      const card = web.matches ? buildRow(report) : buildCard(report);
      list.append(card);
      if (rise) riseIn(card, Math.min(index, 8) * 45 + 60);
      if (!web.matches && direction && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        // Cards slide in from the side of the chosen tile, one after another
        card.animate([{ opacity: 0, transform: `translateX(${direction * 28}px) scale(.98)` }, { opacity: 1, transform: 'none' }], { duration: 360, delay: Math.min(index * 55, 275), easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' });
      }
    });
  }
  tiles?.addEventListener('click', event => {
    const tile = event.target.closest('[data-filter]');
    if (!tile || tile.dataset.filter === filter) return;
    const order = FILTERS.map(([key]) => key);
    const direction = order.indexOf(tile.dataset.filter) > order.indexOf(filter) ? 1 : -1;
    filter = tile.dataset.filter;
    render(direction);
  });
  tiles?.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    const order = FILTERS.map(([key]) => key);
    const next = order[(order.indexOf(filter) + (event.key === 'ArrowRight' ? 1 : 2)) % 3];
    const tile = tiles.querySelector(`[data-filter="${next}"]`);
    tile?.click(); tile?.focus();
  });
  // After a decision the report moves to its new tab
  window.addEventListener('incident-decided', () => render(0));
  // computers: the status cards stand above the reports' box, as Leave & Filings' do; phones keep them inside it (the
  // switch at its top). Crossing 700px draws the list again (table / cards).
  const section = document.getElementById('incidentReportsSection'), heading = section?.querySelector('.leave-review-heading');
  const placeTiles = () => { if (!tiles || !heading) return; if (web.matches) section.before(tiles); else heading.after(tiles); };
  placeTiles();
  web.addEventListener('change', () => { placeTiles(); if (reports.length) render(0); });
  // a file attached to a report shows on its card as soon as it is known
  document.addEventListener('request-files-loaded', () => { if (reports.length) render(0); });

  // The reports, read again: the cards are drawn afresh (the chosen tile and month stay). On the first read, the report
  // asked for in the address (?incident=) is opened.
  async function load(first) {
    const response = await fetch('/api/incident-reports');
    if (!response.ok) throw Error('Unable to load reports. Please sign in again.');
    const data = await response.json();
    if (!Array.isArray(data)) throw Error('Unable to load reports.');
    reports = data;
    if (!first) { render(0); return; }
    const requested = new URLSearchParams(window.location.search).get('incident');
    const wanted = requested && reports.find(report => String(report.id) === requested);
    if (wanted) {
      filter = toneOf(String(wanted.status || 'Submitted'));
      if (monthKey(wanted)) { activeMonth = monthKey(wanted); pickerYear = Number(activeMonth.slice(0, 4)); }
    }
    render(0);
    const target = requested && list.querySelector('[data-report-id="' + CSS.escape(requested) + '"]');
    if (target) { target.scrollIntoView({ block: 'center' }); target.click(); }
  }
  load(true).catch(error => { list.replaceChildren(text('p', error.message)); });
  // The list follows HR (owner asked 2026-10-16: a report filed while this page was open showed only after F5): read
  // again when something changed, when the page is looked at again and once a minute (follow-hr.js). An open report
  // (its own window) is left alone; a read that fails leaves the list as it is.
  if (window.followHrData) window.followHrData(() => load(false));
})();
