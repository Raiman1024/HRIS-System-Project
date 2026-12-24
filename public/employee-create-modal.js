document.addEventListener('DOMContentLoaded', () => {
  const controls = document.getElementById('employeeCreateAction') || document.querySelector('.pa-directory-controls');
  if (!controls) return;
  // (no "+ New account" for a developer account: it can't make accounts - developer.js on the server, owner 2026-11-09)
  try { if (Number(JSON.parse(localStorage.getItem('hr-platform-current-user') || '{}').is_developer) === 1) return; } catch { /* no saved sign-in: as before */ }
  const trigger = document.createElement('button');
  trigger.type = 'button'; trigger.id = 'newEmployeeButton'; trigger.className = 'new-employee-button'; trigger.textContent = '+ New account'; controls.prepend(trigger); // ("account": it makes admin accounts too - owner, 2026-10-27)
  const dialog = document.createElement('dialog'); dialog.className = 'employee-create-dialog'; dialog.setAttribute('aria-label', 'Create a new account');
  const close = document.createElement('button'); close.type = 'button'; close.className = 'employee-create-close'; close.textContent = '×'; close.setAttribute('aria-label', 'Close new account');
  const frame = document.createElement('iframe'); frame.title = 'New account';
  dialog.append(close, frame); document.body.append(dialog);

  const unlockScroll = () => { document.body.style.overflow = ''; };

  let isClosing = false;
  const closeDialog = () => {
    if (isClosing || !dialog.open) return;
    isClosing = true;
    dialog.classList.add('is-closing');
    setTimeout(() => {
      dialog.classList.remove('is-closing');
      isClosing = false;
      dialog.close();
      unlockScroll();
    }, 220);
  };

  trigger.onclick = () => {
    if (!frame.getAttribute('src')) frame.src = '/employee-registration.html?embed=1';
    dialog.classList.remove('is-opening');
    dialog.showModal();
    void dialog.offsetWidth;
    dialog.classList.add('is-opening');
    document.body.style.overflow = 'hidden';
  };
  close.onclick = closeDialog;
  dialog.addEventListener('cancel', event => { event.preventDefault(); closeDialog(); });
  dialog.addEventListener('close', unlockScroll);
  window.addEventListener('message', event => {
    if (event.origin !== location.origin || event.source !== frame.contentWindow) return;
    if (event.data?.type === 'employee-create-cancel') closeDialog();
    if (event.data?.type === 'employee-created') { dialog.close(); unlockScroll(); location.reload(); }
    // Phones: the frame reports a pull-down on the sheet; follow the finger, then close or snap back
    if (event.data?.type === 'employee-create-drag' && dialog.open) {
      dialog.classList.remove('is-opening');
      dialog.style.transition = 'none';
      dialog.style.transform = 'translateY(' + Math.max(0, Number(event.data.distance) || 0) + 'px)';
    }
    if (event.data?.type === 'employee-create-drag-end' && dialog.open) {
      const distance = Number(event.data.distance) || 0, velocity = Number(event.data.velocity) || 0;
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (distance > 110 || velocity > 0.6) {
        dialog.style.transition = reduced ? 'none' : 'transform .2s cubic-bezier(.4, 0, 1, 1)';
        dialog.style.transform = 'translateY(105%)';
        setTimeout(() => { dialog.close(); dialog.style.transition = ''; dialog.style.transform = ''; unlockScroll(); }, reduced ? 0 : 200);
      } else {
        dialog.style.transition = reduced ? 'none' : 'transform .26s cubic-bezier(.2, .8, .2, 1)';
        dialog.style.transform = '';
        setTimeout(() => { dialog.style.transition = ''; }, 280);
      }
    }
  });
});
