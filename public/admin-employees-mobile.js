// Phones: pull-down-to-close for the Employees page bottom sheets (they have no × button on phones).
// The sheet follows the finger when its content is scrolled to the top; past a threshold (or a quick flick) it closes
// through the sheet's own close handler, otherwise it snaps back. A sheet can limit where the pull may start (canStart).
document.addEventListener('DOMContentLoaded', () => {
  const phone = window.matchMedia('(max-width: 700px)');
  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function enableSheetSwipe(overlayId, closeButtonId, canStart) {
    const overlay = document.getElementById(overlayId);
    const modal = overlay?.querySelector('.pa-view-modal');
    const scroller = overlay?.querySelector('.pa-view-modal-body');
    if (!overlay || !modal || !scroller) return;
    let startY = null, startX = 0, startTime = 0, distance = 0, dragging = false;
    modal.addEventListener('touchstart', (event) => {
      startY = null;
      if (!phone.matches || event.touches.length !== 1 || !overlay.classList.contains('is-open')) return;
      if (canStart ? !canStart(event) : scroller.scrollTop > 0) return;
      startY = event.touches[0].clientY; startX = event.touches[0].clientX; startTime = Date.now(); distance = 0; dragging = false;
    }, { passive: true });
    modal.addEventListener('touchmove', (event) => {
      if (startY === null) return;
      distance = event.touches[0].clientY - startY;
      const sideways = Math.abs(event.touches[0].clientX - startX);
      if (!dragging) {
        if (distance < 0 || sideways > Math.abs(distance)) { startY = null; return; }
        if (distance < 10) return;
        dragging = true;
        modal.style.transition = 'none';
      }
      event.preventDefault();
      modal.style.transform = `translateY(${Math.max(0, distance)}px)`;
    }, { passive: false });
    const finish = () => {
      if (startY === null || !dragging) { startY = null; return; }
      const velocity = distance / Math.max(1, Date.now() - startTime);
      startY = null; dragging = false;
      if (distance > 110 || velocity > 0.6) {
        modal.style.transition = reduced() ? 'none' : 'transform .2s cubic-bezier(.4, 0, 1, 1)';
        modal.style.transform = 'translateY(105%)';
        setTimeout(() => {
          // keep it off-screen while the sheet's own close animation would otherwise replay from the top
          modal.style.animation = 'none';
          document.getElementById(closeButtonId)?.click();
          setTimeout(() => { modal.style.transition = ''; modal.style.transform = ''; modal.style.animation = ''; }, 260);
        }, reduced() ? 0 : 190);
      } else {
        modal.style.transition = reduced() ? 'none' : 'transform .26s cubic-bezier(.2, .8, .2, 1)';
        modal.style.transform = '';
        setTimeout(() => { modal.style.transition = ''; }, 280);
      }
    };
    modal.addEventListener('touchend', finish);
    modal.addEventListener('touchcancel', () => { if (dragging) { distance = 0; finish(); } startY = null; });
  }

  enableSheetSwipe('paStatModal', 'paStatModalClose');
  enableSheetSwipe('paDetailCard', 'paDetailClose');
  enableSheetSwipe('paAttendancePhotoModal', 'paAttendancePhotoModalClose');
  // Edit employee: pulled down by its header (title and tabs) only, so scrolling the form never closes it
  enableSheetSwipe('paEditOverlay', 'paEditCancel', (event) => !event.target.closest('.employee-edit-content, .pa-edit-actions'));

  // Tapping the dimmed area above an open sheet closes it too (the × is hidden on phones)
  [['paDetailCard', 'paDetailClose'], ['paStatModal', 'paStatModalClose'], ['paAttendancePhotoModal', 'paAttendancePhotoModalClose'], ['paEditOverlay', 'paEditCancel']].forEach(([overlayId, closeId]) => {
    const overlay = document.getElementById(overlayId);
    overlay?.addEventListener('click', (event) => {
      if (phone.matches && event.target === overlay && overlay.classList.contains('is-open')) document.getElementById(closeId)?.click();
    });
  });

  // The Set status sheet and the Adjust time window are pulled down to close too (owner, 2026-12-09, pictures of both:
  // "the slide down on the mobile version is bug fix it, removed the cancel button only slide down for cancel removed the
  // x button as well"). Until then the status sheet's handle was only drawn: a pull scrolled the page behind it, and the
  // page closes the menu at once on any scroll. Now a pull from the top of the sheet's content moves the sheet with the
  // finger; past 110px or a quick flick it slides away and closes through its own control (the dim layer's tap, Adjust
  // time's Cancel - both hidden or out of reach on phones), otherwise it springs back. A scroll inside the sheet stays in
  // it, so nothing behind it moves; a touch that pulled is never a tap; Adjust time can't be pulled while it saves.
  const statusMenu = document.getElementById('paStatusMenu');
  const statusScrim = document.getElementById('paStatusScrim');
  const pullable = (target) => {
    if (!(target instanceof Element)) return null;
    if (statusMenu && !statusMenu.hidden && (target === statusScrim || statusMenu.contains(target))) {
      return { sheet: statusMenu, dim: statusScrim, backdrop: target === statusScrim, close: () => statusScrim?.click() };
    }
    const dialog = target.closest('dialog.pa-ot-dialog[open]');
    if (!dialog) return null;
    const cancel = dialog.querySelector('[data-ot-cancel]');
    return { sheet: dialog, backdrop: target === dialog, busy: () => !cancel || cancel.disabled, close: () => cancel?.click() };
  };
  // (the part under the finger that scrolls, if any: the sheet itself, or a long note's box)
  const scrollerOf = (target, sheet) => {
    for (let node = target; node && node !== sheet.parentElement; node = node.parentElement) {
      const overflow = getComputedStyle(node).overflowY;
      if ((overflow === 'auto' || overflow === 'scroll') && node.scrollHeight > node.clientHeight + 1) return node;
    }
    return null;
  };
  let pull = null, lastPull = 0;
  const springBack = ({ sheet, dim }) => {
    sheet.style.transition = reduced() ? 'none' : 'transform .26s cubic-bezier(.2, .8, .2, 1)';
    sheet.style.transform = '';
    if (dim) { dim.style.transition = reduced() ? 'none' : 'opacity .26s ease'; dim.style.opacity = ''; }
    setTimeout(() => { sheet.style.transition = ''; if (dim) dim.style.transition = ''; }, 280);
  };
  document.addEventListener('touchstart', (event) => {
    pull = null;
    if (!phone.matches || event.touches.length !== 1) return;
    const found = pullable(event.target);
    if (!found) return;
    const scroller = found.backdrop ? null : scrollerOf(event.target, found.sheet);
    pull = { ...found, scroller, atTop: !scroller || scroller.scrollTop <= 0, y: event.touches[0].clientY, x: event.touches[0].clientX, time: Date.now(), distance: 0, dragging: false };
  }, { passive: true });
  document.addEventListener('touchmove', (event) => {
    if (!pull) return;
    const dy = event.touches[0].clientY - pull.y, dx = event.touches[0].clientX - pull.x;
    if (!pull.dragging) {
      const canPull = !pull.backdrop && pull.atTop && !(pull.busy && pull.busy()) && dy > 0 && Math.abs(dx) < dy;
      if (!canPull || dy < 10) {
        // a scroll inside the sheet stays in it: past its ends, or on the dim layer, nothing behind it moves
        const s = pull.scroller;
        const room = s && (dy < 0 ? s.scrollTop + s.clientHeight < s.scrollHeight - 1 : s.scrollTop > 0);
        if (!room && event.cancelable) event.preventDefault();
        return;
      }
      pull.dragging = true;
      // (its rise is over: the finger moves it from here)
      pull.sheet.getAnimations().forEach((animation) => animation.finish());
      pull.sheet.style.animation = 'none';
      pull.sheet.style.transition = 'none';
      if (pull.dim) { pull.dim.style.animation = 'none'; pull.dim.style.transition = 'none'; }
    }
    if (event.cancelable) event.preventDefault();
    pull.distance = Math.max(0, dy);
    pull.sheet.style.transform = `translateY(${pull.distance}px)`;
    if (pull.dim) pull.dim.style.opacity = String(Math.max(0, 1 - pull.distance / Math.max(1, pull.sheet.offsetHeight)));
  }, { passive: false });
  const release = () => {
    const done = pull;
    pull = null;
    if (!done || !done.dragging) return;
    lastPull = Date.now();
    const velocity = done.distance / Math.max(1, Date.now() - done.time);
    if (done.distance <= 110 && velocity <= 0.6) { springBack(done); return; }
    done.sheet.style.transition = reduced() ? 'none' : 'transform .2s cubic-bezier(.4, 0, 1, 1)';
    done.sheet.style.transform = 'translateY(105%)';
    if (done.dim) { done.dim.style.transition = reduced() ? 'none' : 'opacity .2s ease'; done.dim.style.opacity = '0'; }
    setTimeout(() => {
      done.close();
      // (still open - Adjust time began saving meanwhile: it comes back up)
      const open = done.sheet.isConnected && !done.sheet.hidden && (!(done.sheet instanceof HTMLDialogElement) || done.sheet.open);
      if (open) springBack(done);
    }, reduced() ? 0 : 190);
  };
  document.addEventListener('touchend', release);
  document.addEventListener('touchcancel', () => { if (pull && pull.dragging) pull.distance = 0; release(); });
  // (the tap a pull may leave behind is dropped, so a pull never picks a status; the sheet's own close is not a tap)
  window.addEventListener('click', (event) => {
    if (event.isTrusted && Date.now() - lastPull < 450) { event.preventDefault(); event.stopImmediatePropagation(); }
  }, true);
});
