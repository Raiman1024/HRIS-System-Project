// Phones: Attendance > Time In / Out moves (owner, 2026-12-10, the phone Attendance overhaul: "can you overhaul the
// design of this on the mobile version make it modern and professional look and every time the employee used it, it has
// a impact to it"; chose "A · Navy + glass" and "Lively + success moment", in 6 parts. Part 5, this tab; its look is in
// attendance-time-phone.css). Each time the tab comes on screen (the page's own slide brings the sections in): the navy
// card's date, clock and words rise one after another and its status pill pops; the shift bar fills from the Time In to
// the Time Out or to now as its marks pop (once today's records are in); the Time In / Time Out pill pops in; the camera's
// corner marks close in and the time on it slides in; the button rises and a shine runs across it; This week's days
// follow in a wave. Choosing Time In or Time Out: the pill slides (attendance-navigation.js), the chosen icon pops and the
// button pulses in its colour. Nothing moves with reduce motion; computers have their own (attendance-time-web.js). The
// photo sheet and the saved moment (part 6) are at the end.
(() => {
  const hero = document.querySelector('.dashboard > .at-hero');
  const modeSwitch = document.getElementById('timeModeSwitch');
  const card = document.querySelector('.capture-layout .left-column > .page-card');
  if (!hero || !modeSwitch || !card) return;
  const root = document.documentElement;
  const $ = (sel) => hero.querySelector(sel);
  const phone = window.matchMedia('(max-width: 700px)');
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  const lively = () => phone.matches && !still.matches;
  const EASE = 'cubic-bezier(.2, .8, .2, 1)';
  const play = (el, frames, opts) => { if (!el || !el.animate) return null; try { return el.animate(frames, { easing: EASE, fill: 'backwards', ...opts }); } catch { return null; } };
  const rise = (el, delay, y = 12, duration = 460) => play(el, [{ opacity: 0, translate: '0 ' + y + 'px' }, { opacity: 1, translate: '0 0' }], { duration, delay });
  const pop = (el, delay, duration = 460) => play(el, [{ scale: '0', opacity: 0 }, { scale: '1.16', opacity: 1, offset: .6 }, { scale: '1', opacity: 1 }], { duration, delay, easing: 'ease-out' });
  const shown = (el) => !!el && !el.hidden && getComputedStyle(el).display !== 'none';
  const button = () => document.getElementById('capturePhotoBtn');
  const preview = card.querySelector('.camera-shell-preview');

  // (when the tab last came on screen, and which parts that wait for today's records have played since)
  let arrivedAt = -1e9, badgePlayed = true, barPlayed = true, weekPlayed = true;
  const since = () => performance.now() - arrivedAt;
  const later = (ms) => Math.max(0, ms - since());

  function arrive() {
    if (!lively() || root.dataset.attendanceTab !== 'time' || document.hidden) return;
    arrivedAt = performance.now();
    badgePlayed = barPlayed = weekPlayed = false;
    // the navy card
    ['.ath-eyebrow', '.ath-clock', '.ath-title', '.ath-note'].forEach((sel, i) => rise($(sel), 60 + i * 60, 10, 440));
    if (shown($('.ath-shift'))) rise($('.ath-shift'), 280, 10, 440);
    popBadge();
    growBar();
    // its foot: the switch
    modeSwitch.querySelectorAll('button[data-mode]').forEach((b, i) => rise(b, 200 + i * 70, 10, 420));
    play(modeSwitch.querySelector('.time-mode-pill'), [{ opacity: 0, scale: '.9' }, { opacity: 1, scale: '1' }], { duration: 420, delay: 300, easing: 'cubic-bezier(.3, 1.3, .5, 1)' });
    // the camera: its corner marks close in, the time on it slides in
    if (!document.body.classList.contains('phone-camera-mode')) play(preview, [{ opacity: 0, scale: '1.12' }, { opacity: 1, scale: '1' }], { pseudoElement: '::after', duration: 560, delay: 260 });
    rise(card.querySelector('.at-cam-time'), 380, 8, 380);
    // the button: rises, then a shine runs across it
    const btn = button();
    rise(btn, 340, 12, 460);
    play(btn, [{ translate: '-110% 0' }, { translate: '110% 0' }], { pseudoElement: '::after', duration: 900, delay: 820, easing: 'ease-in-out', fill: 'none' });
    waveWeek();
  }
  // the status pill: today's records may come a moment after the tab
  function popBadge() {
    if (badgePlayed || since() > 1600 || !lively() || !shown($('.ath-badge'))) return;
    badgePlayed = true;
    pop($('.ath-badge'), later(220), 480);
  }
  // the shift bar: placed from today's records, so it fills once they are in (attendance-time-web.js marks the track)
  function growBar() {
    const track = $('.ath-track');
    if (barPlayed || since() > 1600 || !lively() || !track || !track.dataset.in || !shown($('.ath-shift'))) return;
    barPlayed = true;
    if (track.dataset.in === 'true') {
      play($('.ath-fill'), [{ scale: '0 1' }, { scale: '1 1' }], { duration: 900, delay: later(420), easing: 'cubic-bezier(.22, 1, .36, 1)' });
      pop($('.ath-mark[data-kind="in"]'), later(380));
    }
    if (track.dataset.out === 'true') pop($('.ath-mark[data-kind="out"]'), later(1200));
    if (track.dataset.now === 'true') play($('.ath-dot'), [{ opacity: 0, scale: '1 0' }, { opacity: 1, scale: '1 1' }], { duration: 360, delay: later(1180) });
  }
  // This week: drawn once the calendar's records are in
  function waveWeek() {
    if (weekPlayed || since() > 1800 || !lively()) return;
    const tiles = [...card.querySelectorAll('#atWeek .wk-day')];
    if (!tiles.length) return;
    weekPlayed = true;
    tiles.forEach((tile, i) => play(tile, [{ opacity: 0, translate: '0 10px', scale: '.94' }, { opacity: 1, translate: '0 0', scale: '1' }], { duration: 440, delay: Math.max(i * 55, later(520 + i * 55)) }));
  }

  if (root.dataset.attendanceTab === 'time') arrive();
  new MutationObserver(() => { if (root.dataset.attendanceTab === 'time') arrive(); })
    .observe(root, { attributes: true, attributeFilter: ['data-attendance-tab'] });
  new MutationObserver(() => { popBadge(); growBar(); }).observe(hero, { subtree: true, attributes: true, attributeFilter: ['data-in', 'hidden'] });
  const weekBox = document.getElementById('atWeek');
  if (weekBox) new MutationObserver(waveWeek).observe(weekBox, { childList: true });

  // choosing Time In or Time Out by a tap: the chosen icon pops and the button pulses in its colour (the pill slides)
  let tapped = false;
  // (a real tap only: the page also picks Time Out by itself once the Time In closes)
  modeSwitch.addEventListener('click', (event) => { if (event.isTrusted && event.target.closest('button[data-mode]')) tapped = true; }, { capture: true });
  let pressed = modeSwitch.querySelector('[aria-pressed="true"]');
  new MutationObserver(() => {
    const now = modeSwitch.querySelector('[aria-pressed="true"]');
    if (!now || now === pressed) return;
    pressed = now;
    if (!tapped || !lively()) return;
    tapped = false;
    pop(now.querySelector('.time-mode-icon'), 60, 440);
    play(button(), [{ scale: '1' }, { scale: '1.035', offset: .4 }, { scale: '1' }], { duration: 440, delay: 120, easing: 'ease-out' });
  }).observe(modeSwitch, { subtree: true, attributes: true, attributeFilter: ['aria-pressed'] });

  // ----- part 6 (owner, 2026-12-10, "Yes, do part 6"): the photo sheet and the saved moment; the look is in
  // attendance-time-phone.css. As the sheet rises: a quick flash on a new photo, its corner marks close in, the Time In /
  // Time Out pill slides in, the time, the day, the shift card and the name rise one after another, the pill in the card
  // pops, the buttons rise and a shine runs across Confirm & Submit. Once saved (app.js has shown its check on the button
  // and lets the sheet slide away): a big check in the chosen colour with a ring bursting out of it, "Time In saved" and
  // the time, a short buzz where the phone allows it; the navy card's pill pops and its bar fills again; then today's
  // tile in This week is brought into view and takes the time. Nothing moves with reduce motion (the green line under
  // the button still says it). -----
  const modal = document.getElementById('imagePreviewModal');
  const sheet = modal && modal.querySelector('.photo-confirmation-modal');
  if (!sheet) return;
  const inSheet = (sel) => sheet.querySelector(sel);
  let sheetShown = false, flashedSrc = '';
  function sheetEnter() {
    if (!lively()) return;
    const img = document.getElementById('imagePreviewModalImage'), src = img ? img.getAttribute('src') || '' : '';
    if (src && src !== flashedSrc) {
      flashedSrc = src;
      play(img, [{ filter: 'brightness(2.4) saturate(.4)' }, { filter: 'brightness(1) saturate(1)' }], { duration: 620, delay: 80, easing: 'ease-out' });
    }
    play(inSheet('.pc-frame'), [{ opacity: 0, scale: '1.1' }, { opacity: 1, scale: '1' }], { pseudoElement: '::after', duration: 560, delay: 220 });
    play(inSheet('.pc-chip'), [{ opacity: 0, translate: '-14px 0' }, { opacity: 1, translate: '0 0' }], { duration: 420, delay: 260 });
    ['.pc-time', '.pc-date', '.pc-shift', '.pc-initials', '#photoConfirmationEmployeeName', '.pc-hint', '.photo-confirmation-status', '.photo-confirmation-actions']
      .map(inSheet).filter(shown).forEach((el, i) => rise(el, 300 + i * 50, 10, 420));
    if (shown(inSheet('.pc-shift'))) pop(inSheet('.pc-shift-row > em'), 600, 460);
    play(document.getElementById('confirmPhotoSubmitBtn'), [{ translate: '-110% 0' }, { translate: '110% 0' }], { pseudoElement: '::after', duration: 900, delay: 900, easing: 'ease-in-out', fill: 'none' });
  }
  new MutationObserver(() => {
    const open = phone.matches && modal.style.display !== 'none' && modal.classList.contains('is-open');
    if (open && !sheetShown) sheetEnter();
    sheetShown = open;
  }).observe(modal, { attributes: true, attributeFilter: ['class', 'style'] });

  // the saved moment
  const done = document.createElement('div');
  done.className = 'atp-done';
  done.setAttribute('aria-hidden', 'true');
  done.innerHTML = '<div class="atp-done-card"><span class="atp-done-mark"><i class="atp-done-ring"></i><i class="atp-done-ring"></i>'
    + '<svg viewBox="0 0 24 24"><path d="m6.5 12.5 3.6 3.6 7.4-7.6" pathLength="100"/></svg></span><b></b><span class="atp-done-time"></span></div>';
  document.body.append(done);
  const clock = (when) => when.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  let saved = null, doneTimer = 0;
  window.addEventListener('attendance-entry-saved', (event) => {
    if (!phone.matches) return;
    // (a photo just saved only: the calendar sends the same signal when it fills in past absent days)
    const entry = event.detail || {};
    const type = String(entry.attendance_type || entry.attendanceType || entry.type || '').trim().toLowerCase();
    const when = new Date(entry.timestamp || 0);
    if (!/^time (in|out)$/.test(type) || !(entry.imageData || entry.image_data) || !(Math.abs(Date.now() - when) < 120000)) return;
    const kind = type === 'time out' ? 'out' : 'in';
    // a short buzz (phones that allow it; not iPhones)
    try { if (navigator.vibrate) navigator.vibrate([22, 60, 34]); } catch {}
    if (!lively()) return;
    saved = { kind, at: Date.now(), until: performance.now() + 2000, hero: false, tile: false };
    celebrate(kind, when);
    setTimeout(cheerHero, 2000);
    setTimeout(landTime, 2000);
  });
  function celebrate(kind, when) {
    clearTimeout(doneTimer);
    done.getAnimations({ subtree: true }).forEach((a) => a.cancel());
    done.dataset.kind = kind;
    done.querySelector('b').textContent = (kind === 'out' ? 'Time Out' : 'Time In') + ' saved';
    done.querySelector('.atp-done-time').textContent = Number.isNaN(when.getTime()) ? '' : clock(when);
    done.classList.add('is-on');
    play(done, [{ opacity: 0 }, { opacity: 1 }], { duration: 240, delay: 100 });
    play(done.querySelector('.atp-done-card'), [{ opacity: 0, scale: '.84' }, { opacity: 1, scale: '1.03', offset: .65 }, { opacity: 1, scale: '1' }], { duration: 520, delay: 120, easing: 'ease-out' });
    pop(done.querySelector('.atp-done-mark'), 220, 560);
    play(done.querySelector('path'), [{ strokeDashoffset: 100 }, { strokeDashoffset: 0 }], { duration: 380, delay: 460, fill: 'both' });
    done.querySelectorAll('.atp-done-ring').forEach((ring, i) => play(ring, [{ scale: '1', opacity: .8 }, { scale: '2.2', opacity: 0 }], { duration: 900, delay: 420 + i * 200, easing: 'ease-out', fill: 'both' }));
    rise(done.querySelector('b'), 480, 8, 380);
    rise(done.querySelector('.atp-done-time'), 560, 8, 380);
    doneTimer = setTimeout(() => {
      const out = play(done.querySelector('.atp-done-card'), [{ opacity: 1, scale: '1' }, { opacity: 0, scale: '.92' }], { duration: 300, easing: 'ease-in', fill: 'forwards' });
      play(done, [{ opacity: 1 }, { opacity: 0 }], { duration: 300, easing: 'ease-in', fill: 'forwards' });
      const end = () => { done.classList.remove('is-on'); done.getAnimations({ subtree: true }).forEach((a) => a.cancel()); };
      if (out) out.finished.then(end, end); else end();
    }, 1700);
  }
  // the navy card: its pill pops and its bar fills again once today's records show the time just saved
  function cheerHero() {
    if (!saved || saved.hero || Date.now() - saved.at > 20000 || performance.now() < saved.until) return;
    const track = $('.ath-track');
    if (!track || track.dataset[saved.kind] !== 'true') return;
    saved.hero = true;
    if (!lively() || root.dataset.attendanceTab !== 'time') return;
    pop($('.ath-badge'), 0, 480);
    rise($('.ath-title'), 80, 10, 420);
    rise($('.ath-note'), 140, 10, 420);
    if (!shown($('.ath-shift'))) return;
    play($('.ath-fill'), [{ scale: '0 1' }, { scale: '1 1' }], { duration: 800, delay: 120, easing: 'cubic-bezier(.22, 1, .36, 1)' });
    pop($('.ath-mark[data-kind="' + saved.kind + '"]'), saved.kind === 'out' ? 820 : 120, 520);
  }
  // This week: today's tile is brought into view and takes the time - it drops in, the tile pulses and glows in its colour
  function landTime() {
    if (!saved || saved.tile || Date.now() - saved.at > 20000 || performance.now() < saved.until) return;
    const tile = card.querySelector('#atWeek .wk-day[data-today]');
    // (the tile's In or Out time, once the calendar's records show it)
    const at = tile && tile.querySelectorAll('.wk-time')[saved.kind === 'out' ? 1 : 0];
    if (!at || !/\d/.test(at.textContent)) return;
    saved.tile = true;
    if (!lively() || root.dataset.attendanceTab !== 'time') return;
    const box = tile.getBoundingClientRect(), away = box.bottom > innerHeight - 16 || box.top < 70;
    if (away) tile.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    const wait = away ? 520 : 0, colour = getComputedStyle(tile).getPropertyValue('--t').trim() || '#14b8a6';
    play(tile, [{ scale: '1' }, { scale: '.9', offset: .3 }, { scale: '1.08', offset: .7 }, { scale: '1' }], { duration: 620, delay: wait, easing: 'ease-out' });
    play(tile, [{ boxShadow: '0 0 0 0 color-mix(in srgb, ' + colour + ' 55%, transparent)' }, { boxShadow: '0 0 0 12px color-mix(in srgb, ' + colour + ' 0%, transparent)' }], { duration: 900, delay: wait + 260, easing: 'ease-out', fill: 'none' });
    play(at, [{ opacity: 0, translate: '0 -18px', scale: '1.35' }, { opacity: 1, translate: '0 2px', scale: '1', offset: .7 }, { opacity: 1, translate: '0 0', scale: '1' }], { duration: 560, delay: wait + 120, easing: 'cubic-bezier(.3, .7, .4, 1)' });
    pop(tile.querySelector('.wk-word'), wait + 420, 420);
  }
  new MutationObserver(cheerHero).observe(hero, { subtree: true, attributes: true, attributeFilter: ['data-in', 'data-out'] });
  if (weekBox) new MutationObserver(landTime).observe(weekBox, { childList: true, subtree: true, characterData: true });
})();
