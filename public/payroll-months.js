// The employee's pay, month by month, on the Payroll page (owner asked 2026-10-21 for a calendar of months to see their
// payroll; after a few versions: "make another design of it to looks more modern and professional and easy to understand
// it" - chose "Pay statement by month"). Like a bank statement:
// - the year (‹ 2026 ›) and its totals: take-home pay, how many payslips, and how many still need the employee's
//   signature, with "Sign now" opening the oldest of them (or "All signed");
// - a row per month that has payslips (and this month), newest first: the month, its 15th and its 30th (the end-of-month
//   payroll in February) - each with its take-home pay and Signed / To sign / Sign again / Not final yet, or none yet -
//   and the month's total. A row opens to its payslip cards (the cards of the list as they look there; a dashed card for
//   a payroll with no payslip); one month open at a time, the newest to begin with.
// The cards were payslips.js's own, copied, until 2026-12-10 (now cards of their own, from the same amounts and payday);
// a card opens its payslip through the original ("View payslip", as before), again whenever payslips.js draws them
// again. It only reads. Styles: payroll-months.css.
(() => {
  const box = document.getElementById('payrollYear'), host = document.getElementById('employeePayslips');
  if (!box || !host) return;
  const yearEl = box.querySelector('.ep-cal-year strong'), stats = box.querySelector('.ep-st-stats'), list = box.querySelector('.ep-st-months');
  const LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const money = (value) => new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(value);
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit' }).formatToParts(new Date());
  const thisMonth = parts.find((p) => p.type === 'year').value + '-' + parts.find((p) => p.type === 'month').value;
  const STATE = { signed: 'Signed', unsigned: 'To sign', changed: 'Sign again', open: 'Not final yet' };
  const toSign = (s) => s.state === 'unsigned' || s.state === 'changed';
  const DOC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/></svg>';
  const CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
  const PEN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';
  let slips = [], year = Number(thisMonth.slice(0, 4)), open = '', ready = false;
  // (computers, owner 2026-12-10, a picture of the Pay statement: "can you overhaul the design of this make it modern and
  // professional look and every time the employee used it, it has a impact to it"; chose "A · Navy header + chart". Part 1:
  // the title, the year and its totals in one navy card, with the year's take-home month by month as bars - a bar opens
  // its month below. payroll-months.css; on phones the card is not a box of its own and they keep their hero.)
  const top = document.createElement('div'); top.className = 'ep-st-top';
  box.querySelector('.ep-cal-head').before(top); top.append(box.querySelector('.ep-cal-head'), stats);
  const whole = (value) => money(Math.round(value)).replace(/\.00$/, '');
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  // the year's take-home, a bar a month (the tallest month fills the chart); the open month's in teal
  function chartHtml(mine) {
    const months = LONG.map((name, i) => {
      const month = year + '-' + String(i + 1).padStart(2, '0'), ms = mine.filter((s) => s.month === month);
      return { month, name, has: ms.length > 0, take: ms.reduce((sum, s) => sum + s.take, 0) };
    });
    const most = Math.max(0, ...months.map((m) => m.take)) || 1;
    return `<div class="ep-st-chart" role="group" aria-label="Take-home by month, ${year}"><div class="ep-st-bars">` + months.map((m) => {
      const marks = ` data-month="${m.month}"${m.month === open ? ' data-on' : ''}${m.month === thisMonth ? ' data-now' : ''}`, tag = `<small>${m.name.slice(0, 3)}</small>`;
      return m.has ? `<button type="button" class="ep-st-bar"${marks} style="--h:${Math.max(0.04, Math.max(0, m.take) / most).toFixed(3)}" aria-label="${m.name} ${year}: ${money(m.take)}"><span class="ep-st-track"><i></i><em>${whole(m.take)}</em></span>${tag}</button>`
        : `<span class="ep-st-bar is-none"${marks} aria-hidden="true"><span class="ep-st-track"><i></i></span>${tag}</span>`;
    }).join('') + '</div></div>';
  }
  // one month open in the list (or none); its bar in the chart goes teal
  function show(month) {
    open = month;
    box.querySelectorAll('.ep-st-month').forEach((section) => {
      const button = section.querySelector('[data-st-month]'), on = button.dataset.stMonth === open;
      section.classList.toggle('is-open', on); button.setAttribute('aria-expanded', String(on)); section.querySelector('.ep-st-cards').hidden = !on;
    });
    box.querySelectorAll('.ep-st-bar').forEach((bar) => bar.toggleAttribute('data-on', bar.dataset.month === open));
  }

  // ----- phones (owner 2026-10-26, "Payday hero + payslip rows"; payroll-months.css shows these on phones only): one
  // card with the next payday (as #payrollNext says it) and the year's take-home with "All signed" or "N to sign · Sign
  // now", then a card per month whose 15th and 30th are rows: a date tile, the payroll, its state, the take-home - a
  // row opens its payslip -----
  const hero = document.createElement('div'); hero.className = 'ep-pm-hero';
  const phoneMonths = document.createElement('div'); phoneMonths.className = 'ep-pm-months';
  box.prepend(hero); list.after(phoneMonths);
  // (computers: a payday the admin moved - "Change payday", owner 2026-11-10 - says so above the months; phones say it in the card)
  const movedLine = document.createElement('p'); movedLine.className = 'ep-st-moved'; movedLine.hidden = true; list.before(movedLine);
  const SHORT = LONG.map((name) => name.slice(0, 3).toUpperCase());
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const lastDay = (month) => new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0).getDate();
  let phone = null;
  function drawHero() {
    if (!phone) return;
    const { mine, waiting } = phone, next = document.getElementById('payrollNext');
    const date = next && !next.hidden ? (next.querySelector('.ep-next-text strong')?.textContent || '').trim() : '';
    const when = date ? (next.querySelector('.ep-next-when')?.textContent || '').trim() : '';
    const moved = date ? (next.querySelector('.ep-moved')?.textContent || '').trim() : '';
    const line = moved ? `<b>Next payday ${esc(date)}</b><span>${esc(moved)}</span>` : '';
    if (movedLine.innerHTML !== line) movedLine.innerHTML = line;
    movedLine.hidden = !moved;
    const status = waiting.length ? `<button type="button" class="ep-pm-sign" data-st-sign="${waiting[0].key}">${waiting.length} to sign · Sign now</button>`
      : mine.length ? `<span class="ep-pm-done">${CHECK}All signed</span>` : '';
    const html = (date ? `<div class="ep-pm-next"><small>Next payday</small>${when ? `<em>${esc(when)}</em>` : ''}<strong>${esc(date)}</strong>${moved ? `<span class="ep-pm-moved">${esc(moved)}</span>` : ''}</div>` : '')
      + `<div class="ep-pm-take"><small>Take-home in ${year}</small><b>${money(mine.reduce((sum, s) => sum + s.take, 0))}</b>${status}</div>`;
    if (hero.innerHTML !== html) hero.innerHTML = html;
  }
  function drawPhone(mine, waiting, months) {
    phone = { mine, waiting };
    drawHero();
    phoneMonths.innerHTML = months.length ? months.map((month) => {
      const ms = mine.filter((s) => s.month === month), name = LONG[Number(month.slice(5)) - 1], short = SHORT[Number(month.slice(5)) - 1];
      const row = (period) => {
        const s = ms.find((x) => x.period === period), day = period === 1 ? 15 : Math.min(30, lastDay(month)), what = label(month, period);
        const word = s ? STATE[s.state] || 'Saved' : month < thisMonth ? 'No payslip' : 'Not yet';
        const inside = `<span class="ep-pm-tile" aria-hidden="true"><small>${short}</small><b>${day}</b></span><span class="ep-pm-what"><b>${what}</b><em class="ep-pm-state">${word}</em></span>`
          + `<span class="ep-pm-pay">${s ? money(s.take) : '—'}</span>`;
        return s ? `<button type="button" class="ep-pm-slip" data-pm-slip="${s.key}" data-state="${s.state}" aria-label="${what} payslip, ${name} ${year}: ${money(s.take)}, ${word}">${inside}<i class="ep-pm-go" aria-hidden="true"></i></button>`
          : `<div class="ep-pm-slip is-none" data-state="none">${inside}</div>`;
      };
      return `<section class="ep-pm-month"${month === thisMonth ? ' data-now' : ''} aria-label="${name} ${year}"><header><span><b>${name}</b><small>${month === thisMonth ? 'This month' : year}</small></span>`
        + `<strong>${ms.length ? money(ms.reduce((sum, s) => sum + s.take, 0)) : '—'}</strong></header>${row(1)}${row(2)}</section>`;
    }).join('') : `<p class="ep-pm-none">No payslips in ${year} yet. They appear here after each pay period.</p>`;
  }
  const nextCard = document.getElementById('payrollNext');
  if (nextCard) new MutationObserver(drawHero).observe(nextCard, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['hidden'] });

  // the payslips: payslips.js's cards (newest first) - month, 1st / 2nd period, take-home pay, signature state, the card
  const read = () => [...host.querySelectorAll('[data-slip]')].map((card) => {
    const key = card.dataset.slip, pay = card.querySelector('.ep-slip-item-pay b'), sign = card.querySelector('.ep-slip-item-sign');
    return { key, month: key.slice(0, 7), period: key.slice(8) === '2' ? 2 : 1, take: Number(String(pay ? pay.textContent : '').replace(/[^\d.-]/g, '')) || 0,
      state: (sign && sign.dataset.state) || 'unsigned', when: (card.querySelector('.ep-slip-item-main small')?.textContent || '').trim() };
  });
  const label = (month, period) => (period === 1 ? '15th' : month.slice(5) === '02' ? 'End of month' : '30th');
  // the payday on a card ("First pay period · Nov 16 payday" on the list's card - the card says which payroll already)
  const payday = (when) => { const day = /·\s*(.+?)\s+payday$/.exec(when || ''); return day ? 'Payday · ' + day[1] : ''; };

  function draw() {
    yearEl.textContent = year;
    const years = slips.map((s) => Number(s.month.slice(0, 4))).concat(Number(thisMonth.slice(0, 4)));
    box.querySelector('[data-cal-year="-1"]').disabled = year <= Math.min(...years);
    box.querySelector('[data-cal-year="1"]').disabled = year >= Math.max(...years);
    const mine = slips.filter((s) => s.month.startsWith(year + '-')), waiting = mine.filter(toSign).sort((a, b) => a.key.localeCompare(b.key));
    const months = [...new Set(mine.map((s) => s.month).concat(thisMonth.startsWith(year + '-') ? [thisMonth] : []))].sort().reverse();
    if (!months.includes(open)) open = months[0] || '';
    // (the total, the payslips and the ones to sign, and the chart: computers only - phones show their hero)
    // (about how much a payday: from the payslips that are final - one still being counted is only part of its pay)
    const total = mine.reduce((sum, s) => sum + s.take, 0), final = mine.filter((s) => s.state !== 'open');
    stats.innerHTML = `<div class="ep-st-stat is-total"><small>Take-home in ${year}</small><b>${money(total)}</b>`
      + `<span class="ep-st-sub">${final.length ? `About ${whole(final.reduce((sum, s) => sum + s.take, 0) / final.length)} a payday` : mine.length ? 'Still being counted' : 'Your payslips appear here after each pay period.'}</span></div>`
      + `<div class="ep-st-stat is-count"><i class="ep-st-ico" aria-hidden="true">${DOC}</i><small>Payslips</small><b>${mine.length}</b></div>`
      + `<div class="ep-st-stat is-sign${waiting.length ? ' is-waiting' : mine.length ? ' is-done' : ''}"><i class="ep-st-ico" aria-hidden="true">${waiting.length ? PEN : CHECK}</i><small>To sign</small><b>${waiting.length}</b>`
      + (waiting.length ? `<button type="button" class="ep-st-sign" data-st-sign="${waiting[0].key}">Sign now</button>` : mine.length ? `<span class="ep-st-done">${CHECK}All signed</span>` : '') + '</div>'
      + chartHtml(mine);
    // (computers, part 2 of the navy design, 2026-12-10: a month's row - a tile with the month in the colour of how its
    // payslips stand (a tick when all are signed, a pen when one waits; this month in navy), the month and what is left,
    // the 15th and the 30th with their amounts and state pills, the month total; an open month's payslips as cards of
    // their own - a date tile in the state's colour, the payroll and its payday, the state, the take-home pay and
    // "View payslip"; a payroll without a payslip as a dashed card)
    list.innerHTML = months.length ? months.map((month) => {
      const ms = mine.filter((s) => s.month === month), at = Number(month.slice(5)) - 1, name = LONG[at], isOpen = month === open;
      const waits = ms.filter(toSign).length, tone = waits ? 'sign' : ms.some((s) => s.state === 'open') ? 'open' : ms.length ? 'signed' : 'none';
      const note = month === thisMonth ? 'This month' : waits ? waits + ' to sign' : tone === 'open' ? 'Being counted' : tone === 'signed' ? 'All signed' : 'No payslips';
      const cell = (period) => {
        const s = ms.find((x) => x.period === period);
        return s ? `<span class="ep-st-pay" data-state="${s.state}"><small>${label(month, period)}</small><b>${money(s.take)}</b><em>${STATE[s.state] || 'Saved'}</em></span>`
          : `<span class="ep-st-pay is-none"><small>${label(month, period)}</small><b>—</b><em>${month < thisMonth ? 'No payslip' : 'Not yet'}</em></span>`;
      };
      const card = (period) => {
        const s = ms.find((x) => x.period === period), what = label(month, period) + ' payroll';
        const tile = `<span class="ep-st-slip-tile" aria-hidden="true"><small>${SHORT[at]}</small><b>${period === 1 ? 15 : Math.min(30, lastDay(month))}</b></span>`;
        if (!s) return `<div class="ep-st-slip is-none" data-state="none">${tile}<span class="ep-st-slip-main"><b>${what}</b><small>${period === 1 ? 'First' : 'Second'} pay period</small></span>`
          + `<em class="ep-st-slip-state">${month < thisMonth ? 'No payslip' : 'No payslip yet'}</em></div>`;
        const word = STATE[s.state] || 'Saved';
        return `<button type="button" class="ep-st-slip" data-slip="${s.key}" data-state="${s.state}" aria-label="${what}, ${name} ${year}: ${money(s.take)}, ${word}. View payslip">${tile}`
          + `<span class="ep-st-slip-main"><b>${what}</b><small>${esc(payday(s.when) || (period === 1 ? 'First' : 'Second') + ' pay period')}</small></span><em class="ep-st-slip-state">${word}</em>`
          + `<span class="ep-st-slip-pay"><small>Take-home pay</small><b${s.take < 0 ? ' class="is-negative"' : ''}>${money(s.take)}</b></span><span class="ep-st-slip-go">View payslip</span></button>`;
      };
      return `<section class="ep-st-month${isOpen ? ' is-open' : ''}" data-tone="${tone}"${month === thisMonth ? ' data-now' : ''}>`
        + `<button type="button" class="ep-st-row" data-st-month="${month}" aria-expanded="${isOpen}" aria-controls="epst-${month}">`
        + `<span class="ep-st-tile" aria-hidden="true"><b>${name.slice(0, 3)}</b>${tone === 'signed' ? `<i>${CHECK}</i>` : tone === 'sign' ? `<i>${PEN}</i>` : ''}</span>`
        + `<span class="ep-st-when"><b>${name}</b><small>${note}</small></span>${cell(1)}${cell(2)}`
        + `<span class="ep-st-total"><small>Month total</small><b>${ms.length ? money(ms.reduce((sum, s) => sum + s.take, 0)) : '—'}</b></span><i class="ep-st-caret" aria-hidden="true"></i></button>`
        + `<div class="ep-st-cards" id="epst-${month}" role="group" aria-label="${name} ${year} payslips"${isOpen ? '' : ' hidden'}>${card(1)}${card(2)}</div></section>`;
    }).join('') : `<p class="ep-st-none">No payslips in ${year} yet. They appear here after each pay period.</p>`;
    drawPhone(mine, waiting, months);
  }

  // whenever payslips.js draws its cards (on opening, and again when something changed)
  function follow() {
    if (!host.querySelector('.ep-slip-list, .ep-empty')) return; // still loading
    const a = document.activeElement, focus = a && box.contains(a) ? (a.dataset.slip ? '[data-slip="' + a.dataset.slip + '"]' : a.dataset.stMonth ? '[data-st-month="' + a.dataset.stMonth + '"]' : a.dataset.stSign ? '[data-st-sign]' : a.matches('button.ep-st-bar') ? 'button.ep-st-bar[data-month="' + a.dataset.month + '"]' : '') : '';
    slips = read();
    if (!ready) { ready = true; year = Number((slips.length ? slips[0].month : thisMonth).slice(0, 4)); box.hidden = false; document.body.classList.add('has-pay-calendar'); }
    draw();
    if (focus) box.querySelector(focus)?.focus({ preventScroll: true });
  }
  new MutationObserver(follow).observe(host, { childList: true });

  // open a payslip through its original card; when it closes, the focus goes back to what opened it
  const openSlip = (key, back) => {
    const card = host.querySelector(`[data-slip="${key}"]`);
    if (!card) return;
    card.click();
    const sheet = [...document.querySelectorAll('.ep-slip-dialog[open]')].pop();
    if (sheet) sheet.addEventListener('close', () => setTimeout(() => box.querySelector(back)?.focus({ preventScroll: true }), 0));
  };
  box.addEventListener('click', (event) => {
    const step = event.target.closest('[data-cal-year]'), row = event.target.closest('[data-st-month]'), copy = event.target.closest('.ep-st-cards [data-slip]'), sign = event.target.closest('[data-st-sign]'), phoneRow = event.target.closest('[data-pm-slip]'), bar = event.target.closest('button.ep-st-bar');
    if (step && !step.disabled) {
      year += Number(step.dataset.calYear); open = '';
      draw();
      (step.disabled ? box.querySelector('[data-cal-year]:not(:disabled)') : step)?.focus({ preventScroll: true });
    } else if (row) {
      const month = row.dataset.stMonth;
      show(open === month ? '' : month);
    } else if (bar) {
      // a bar opens its month in the list and brings it into view
      show(bar.dataset.month);
      box.querySelector(`[data-st-month="${bar.dataset.month}"]`)?.closest('.ep-st-month').scrollIntoView({ block: 'nearest', behavior: reduced() ? 'auto' : 'smooth' });
    } else if (copy) openSlip(copy.dataset.slip, `.ep-st-cards [data-slip="${copy.dataset.slip}"]`);
    else if (phoneRow) openSlip(phoneRow.dataset.pmSlip, `[data-pm-slip="${phoneRow.dataset.pmSlip}"]`);
    else if (sign) openSlip(sign.dataset.stSign, '[data-st-sign]');
  });
  follow();
})();
