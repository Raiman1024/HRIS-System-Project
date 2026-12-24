// Phones: pull-down-to-close for the Leave & Filings bottom sheets (request details and the leave-credits editor) and the
// Incident Reports and Payroll sheets (admin-incidents.html and admin-payroll.html load this too).
// They have no × / Cancel on phones. The sheet follows the finger while its content is scrolled to the top; past a
// threshold (or a quick flick) it closes through the dialog's own close button, otherwise it snaps back. A tap on the
// dimmed area outside the sheet closes it as well.
document.addEventListener('DOMContentLoaded', () => {
  const phone = window.matchMedia('(max-width: 700px)');
  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let sheet = null, startY = 0, startX = 0, startTime = 0, distance = 0, dragging = false;
  // Only while everything under the finger (up to and including the sheet) is scrolled to the top
  const atTop = (target, dialog) => { for (let el = target; el && el !== dialog.parentNode; el = el.parentElement) if (el.scrollTop > 0) return false; return true; };
  const SHEET = 'dialog.leave-request-dialog';
  const closeSheet = (dialog) => (dialog.querySelector('.leave-dialog-close') || dialog.querySelector('.lc-cancel'))?.click();

  // Opening a sheet must not pop up the keyboard or highlight a control: with the × hidden, the browser would focus the
  // first field or button (e.g. the leave-credits "−"), so focus moves to the sheet itself instead
  new MutationObserver((records) => records.forEach(({ target: dialog }) => {
    if (!phone.matches || !dialog.open || !dialog.matches(SHEET)) return;
    const focused = document.activeElement;
    if (!dialog.contains(focused) || focused === dialog) return;
    dialog.tabIndex = -1; dialog.focus({ preventScroll: true });
  })).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] });

  // Tapping the dimmed area outside a sheet closes it too (a tap on the backdrop reaches the dialog itself)
  document.addEventListener('click', (event) => {
    const dialog = event.target;
    if (!phone.matches || !(dialog instanceof HTMLDialogElement) || !dialog.matches(SHEET + '[open]') || dialog.classList.contains('payslip-closing')) return;
    const box = dialog.getBoundingClientRect();
    if (event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom) return;
    closeSheet(dialog);
  });

  document.addEventListener('touchstart', (event) => {
    sheet = null;
    if (!phone.matches || event.touches.length !== 1) return;
    const dialog = event.target.closest(SHEET + '[open]');
    if (!dialog || dialog.classList.contains('payslip-closing') || !atTop(event.target, dialog)) return;
    if (event.target.closest('textarea, input, .lc-stepper')) return;
    sheet = dialog; startY = event.touches[0].clientY; startX = event.touches[0].clientX; startTime = Date.now(); distance = 0; dragging = false;
  }, { passive: true });

  document.addEventListener('touchmove', (event) => {
    if (!sheet) return;
    distance = event.touches[0].clientY - startY;
    const sideways = Math.abs(event.touches[0].clientX - startX);
    if (!dragging) {
      if (distance < 0 || sideways > Math.abs(distance)) { sheet = null; return; }
      if (distance < 10) return;
      dragging = true;
      sheet.getAnimations().forEach((animation) => animation.finish());
      sheet.style.transition = 'none';
    }
    event.preventDefault();
    sheet.style.transform = `translateY(${Math.max(0, distance)}px)`;
  }, { passive: false });

  const finish = () => {
    if (!sheet || !dragging) { sheet = null; return; }
    const dialog = sheet, velocity = distance / Math.max(1, Date.now() - startTime);
    sheet = null; dragging = false;
    if (distance > 110 || velocity > 0.6) {
      dialog.style.transition = reduced() ? 'none' : 'transform .2s cubic-bezier(.4, 0, 1, 1)';
      dialog.style.transform = 'translateY(105%)';
      setTimeout(() => {
        dialog.classList.add('lv-swiped');
        closeSheet(dialog);
      }, reduced() ? 0 : 190);
    } else {
      dialog.style.transition = reduced() ? 'none' : 'transform .26s cubic-bezier(.2, .8, .2, 1)';
      dialog.style.transform = '';
      setTimeout(() => { dialog.style.transition = ''; }, 280);
    }
  };
  document.addEventListener('touchend', finish);
  document.addEventListener('touchcancel', () => { if (dragging) distance = 0; finish(); });
});
