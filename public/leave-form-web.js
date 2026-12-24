// Filings → Leave: the navy "Your request" panel beside the form, and the balance cards' bars (owner,
// 2026-12-21: "redesign this make it look modern and professional look"; then "Build it"). It only shows what the form
// already holds: app.js counts the days, warns when they are more than what is left, and sends the request as before.
// Styles in leave-form-web.css; on phones, at the form's end (owner, the same day, "Build it"), filing-forms-phone.css.
(() => {
  const form = document.getElementById('leaveForm'), type = document.getElementById('leaveType'), summary = document.getElementById('leaveSummary');
  const row = form?.querySelector('.lf-submit-row'), message = document.getElementById('leaveMessage');
  if (!form || !type || !summary || !row || !message) return;
  const start = document.getElementById('leaveStart'), end = document.getElementById('leaveEnd'), time = document.getElementById('leaveTime');

  const panel = document.createElement('aside');
  panel.className = 'lfw';
  panel.setAttribute('aria-label', 'Your request');
  panel.innerHTML = '<p class="lfw-eyebrow">Your request</p><div aria-live="polite"><p class="lfw-days"></p><p class="lfw-when"></p></div>'
    + '<dl class="lfw-rows"><div><dt>Type</dt><dd data-lfw="type"></dd></div><div><dt data-lfw="nowlabel"></dt><dd data-lfw="now"></dd></div><div class="lfw-after"><dt>If approved</dt><dd data-lfw="after"></dd></div></dl>';
  const at = (name) => panel.querySelector('[data-lfw="' + name + '"]');
  const daysEl = panel.querySelector('.lfw-days'), whenEl = panel.querySelector('.lfw-when'), afterRow = panel.querySelector('.lfw-after');

  // what is left of each allowance, as the balance cards say it ("13 of 15 left", app.js)
  const cards = ['leaveSickTotal', 'leaveVacationTotal', 'leaveSilTotal'].map((id) => document.getElementById(id));
  const bars = cards.map((card) => { const bar = document.createElement('i'); bar.className = 'lfw-bar'; bar.setAttribute('aria-hidden', 'true'); card?.parentElement.append(bar); return bar; });
  const number = (text) => { const found = String(text || '').replace(/,/g, '').match(/-?\d+(\.\d+)?/); return found ? Number(found[0]) : null; };
  const leftOf = (card) => number(card?.firstChild?.textContent);
  // (an Emergency Leave uses Sick Leave days: app.js, CREDIT_ALSO)
  const CREDIT = { 'Sick Leave': 0, 'Emergency Leave': 0, 'Vacation Leave': 1, 'Service Incentive Leave': 2 };

  const day = (value) => new Date(value + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const words = (n) => n.toLocaleString() + ' day' + (n === 1 ? '' : 's');
  const put = (el, text) => { if (el.textContent !== text) { el.textContent = text; return true; } return false; };
  function paint() {
    const half = type.value === 'Half Day', from = start.value, to = end.value;
    let days = 0, big, when;
    if (half) {
      big = from ? 'Half day' : 'Pick your date';
      when = !from ? 'Choose the day and the time.' : day(from) + (time.value ? ' at ' + new Date('1970-01-01T' + time.value + ':00').toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : ' · choose a time');
    } else if (!from || !to) {
      big = from || to ? 'Pick the ' + (from ? 'end' : 'start') + ' date' : 'Pick your dates';
      when = from ? 'Starts ' + day(from) + '.' : to ? 'Ends ' + day(to) + '.' : 'Your days off will show here.';
    } else {
      // (counted as app.js and the admin's Leave credits do: every day from the start to the end)
      days = Math.round((new Date(to) - new Date(from)) / 86400000) + 1;
      if (days < 1) { days = 0; big = 'Check your dates'; when = 'The end date is before the start date.'; }
      else { big = words(days); when = day(from) + (days > 1 ? ' → ' + day(to) : ''); }
    }
    daysEl.classList.toggle('is-words', !days && big !== 'Half day');
    if (put(daysEl, big)) { daysEl.classList.remove('is-new'); void daysEl.offsetWidth; daysEl.classList.add('is-new'); }
    put(whenEl, when);
    put(at('type'), type.value);
    const credit = CREDIT[type.value], left = credit === undefined ? null : leftOf(cards[credit]);
    put(at('nowlabel'), credit === undefined ? 'Leave credits' : type.value === 'Emergency Leave' ? 'Sick leave left' : 'Left now');
    put(at('now'), credit === undefined ? 'None used' : left === null ? '—' : words(left));
    afterRow.hidden = left === null || !days;
    if (!afterRow.hidden) {
      const over = days > left;
      afterRow.classList.toggle('is-over', over);
      put(at('after'), over ? words(days - left) + ' over' : words(left - days) + ' left');
    }
  }
  function paintBars() {
    cards.forEach((card, i) => {
      const left = leftOf(card), total = number(card?.querySelector('.leave-kpi-of')?.textContent);
      bars[i].style.setProperty('--left', left !== null && total ? Math.max(0, Math.min(1, left / total)) : 0);
    });
    // (the drop-down's list says what is left of a type that uses an allowance)
    document.querySelectorAll('#leaveTypeCards .lf-type').forEach((option) => {
      const credit = CREDIT[option.dataset.type], left = credit === undefined ? null : leftOf(cards[credit]);
      if (left === null) delete option.dataset.left; else option.dataset.left = words(left) + ' left';
    });
    paint();
  }
  // the button and what it answers sit in the panel
  panel.append(row, message);
  form.append(panel);
  // (an answer that something was missing goes once the form is changed, so it never contradicts the panel)
  const changed = () => { if (message.dataset.tone === 'error') { message.textContent = ''; delete message.dataset.tone; } paint(); };
  [start, end, time].forEach((input) => input.addEventListener('input', changed));
  type.addEventListener('change', changed);
  new MutationObserver(paint).observe(summary, { childList: true, attributes: true, attributeFilter: ['hidden'] }); // (app.js empties the form once sent)
  cards.forEach((card) => { if (card) new MutationObserver(paintBars).observe(card, { childList: true, subtree: true, characterData: true }); });
  paintBars();
})();
