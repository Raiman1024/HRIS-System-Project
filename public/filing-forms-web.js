// Filings → Overtime and Incident reports: the navy panel beside the form (owner, 2026-12-21: "redesign this
// make it look modern and professional look"; then "Build both forms"), as Leave's "Your request" (leave-form-web.js). It
// only shows what the form already holds: employee-overtime.js and app.js work out, check and send as before. Styles in
// filing-forms-web.css; on phones, at the form's end (owner, the same day, "Build it"), filing-forms-phone.css.
(() => {
  const web = matchMedia('(min-width: 701px)');
  const longDay = (date) => date.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
  const put = (el, text) => { if (el.textContent !== text) { el.textContent = text; return true; } return false; };

  // (what was wrong is no longer said once the form is changed)
  const forget = (form, message) => ['input', 'change'].forEach((type) => form.addEventListener(type, () => { if (message.dataset.tone === 'error') { message.textContent = ''; message.dataset.tone = ''; } }));

  // the panel itself: a small title, a large line, a line under it, and rows of [key, label]
  function build(title, rows) {
    const panel = document.createElement('aside');
    panel.className = 'ffw';
    panel.setAttribute('aria-label', title);
    panel.innerHTML = '<p class="ffw-eyebrow"></p><div aria-live="polite"><p class="ffw-big"></p><p class="ffw-when"></p></div><dl class="ffw-rows">'
      + rows.map(([key, label]) => '<div><dt>' + label + '</dt><dd data-ffw="' + key + '"></dd></div>').join('') + '</dl>';
    const big = panel.querySelector('.ffw-big'), under = panel.querySelector('.ffw-when'), list = panel.querySelector('.ffw-rows');
    put(panel.querySelector('.ffw-eyebrow'), title);
    return {
      panel,
      head(text, words, line) {
        big.classList.toggle('is-words', words);
        if (put(big, text)) { big.classList.remove('is-new'); void big.offsetWidth; big.classList.add('is-new'); }
        put(under, line);
      },
      row(key, text, tone) { const el = panel.querySelector('[data-ffw="' + key + '"]'); put(el, text); if (tone) el.dataset.tone = tone; else delete el.dataset.tone; },
      rows(on) { list.hidden = !on; }
    };
  }

  // ----- File overtime -----
  const otForm = document.getElementById('otForm');
  if (otForm) {
    const date = otForm.elements.date, output = otForm.querySelector('output'), hint = document.getElementById('otHint');
    const message = document.getElementById('otMessage'), button = otForm.querySelector('[type=submit]');
    const view = build('Your overtime', [['in', 'Time in'], ['out', 'Time out'], ['found', 'Found by attendance']]);
    const paint = () => {
      if (otForm.classList.contains('is-closed')) { view.head('Filing is closed', true, 'You can file again after the closed days.'); view.rows(false); return; }
      if (!date.value) { view.head('Pick the day', true, 'The day you worked overtime.'); view.rows(false); return; }
      const day = longDay(new Date(date.value + 'T12:00:00'));
      if (hint.dataset.decided === 'yes') { view.head('Already decided', true, day); view.rows(false); return; }
      view.head(output.textContent, false, day);
      // (employee-overtime.js finds the day's times and draws them under the day: In, Out, and what attendance found)
      const chips = [...hint.querySelectorAll('.ot-day-chip')];
      const said = (chip) => (chip ? chip.lastChild.textContent.trim() : '—');
      view.rows(chips.length === 3);
      view.row('in', said(chips[0]));
      view.row('out', said(chips[1]));
      const found = !!chips[2] && chips[2].classList.contains('is-found');
      view.row('found', found ? said(chips[2]).replace(/ found$/, '') : 'None', found ? 'good' : '');
    };
    const watch = new MutationObserver(paint);
    watch.observe(hint, { childList: true, attributes: true });
    watch.observe(output, { childList: true, characterData: true, subtree: true });
    watch.observe(otForm, { attributes: true, attributeFilter: ['class'] });
    date.addEventListener('input', () => setTimeout(paint, 0));
    forget(otForm, message);
    view.panel.append(button, message);
    otForm.append(view.panel);
    paint();
  }

  // ----- New report -----
  const irForm = document.getElementById('incidentForm');
  if (irForm) {
    const at = (id) => document.getElementById(id);
    const category = at('incidentCategory'), other = at('incidentOther'), otherField = at('incidentOtherField'), when = at('incidentWhen');
    const description = at('incidentDescription'), parties = at('incidentParties'), files = at('incidentFileList');
    const message = at('incidentMessage'), button = irForm.querySelector('[type=submit]');
    const menu = irForm.querySelector('.ir-catmenu'), categoryField = category.closest('.ir-field'), whenRow = irForm.querySelector('.ir-when'), names = irForm.querySelector('.ir-chips');
    const view = build('Your report', [['what', 'What happened'], ['who', 'People involved'], ['files', 'Files']]);
    const count = (n) => (n ? n + ' added' : 'None added');
    const paint = () => {
      const kind = category.value === 'Other' ? other.value.trim() || 'Other: say what kind' : category.value;
      const time = when.value ? new Date(when.value) : null;
      view.head(kind || 'Choose the kind of incident', true, time && !Number.isNaN(time.getTime())
        ? longDay(time) + ' at ' + time.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : 'Give the date and time.');
      const told = !!description.value.trim();
      view.row('what', told ? 'Written' : 'Still needed', told ? 'good' : 'need');
      const people = parties.value.split(',').filter((name) => name.trim()).length, attached = files.hidden ? 0 : files.children.length;
      view.row('who', count(people), people ? 'good' : '');
      view.row('files', count(attached), attached ? 'good' : '');
    };
    const place = () => {
      if (web.matches) irForm.prepend(categoryField, menu, otherField); // (the kind first, for the keyboard too)
      else whenRow.after(categoryField, menu, otherField);
    };
    view.panel.append(button, message);
    irForm.append(view.panel);
    irForm.addEventListener('input', paint);
    irForm.addEventListener('change', paint);
    forget(irForm, message);
    // (app.js fills in the date and time by itself: on opening, after sending, when the page is shown again)
    irForm.addEventListener('reset', () => setTimeout(paint, 50));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(paint, 50); });
    const watch = new MutationObserver(paint);
    watch.observe(files, { childList: true, attributes: true });
    watch.observe(names, { childList: true });
    web.addEventListener('change', place);
    place();
    paint();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(paint, 50));
  }
})();
