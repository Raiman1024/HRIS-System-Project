if (new URLSearchParams(location.search).get('embed') === '1' && window.parent !== window) {
  document.documentElement.classList.add('registration-embedded');
  // Document names start with a 📄; wrap it so phones can show an icon tile instead (desktop still shows it)
  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('.document-card-title p').forEach(p => {
      const match = p.textContent.match(/^\s*(\p{Extended_Pictographic}️?)\s*(.*)$/u);
      if (!match) return;
      const icon = document.createElement('span'); icon.className = 'document-emoji'; icon.setAttribute('aria-hidden', 'true'); icon.textContent = match[1] + ' ';
      p.replaceChildren(icon, match[2]);
    });
  });
  document.addEventListener('click', event => {
    const cancel = event.target.closest('.wizard-footer a');
    if (cancel) { event.preventDefault(); window.parent.postMessage({type:'employee-create-cancel'}, location.origin); }
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') window.parent.postMessage({type:'employee-create-cancel'}, location.origin);
  });
  // Phones: pull the sheet down to close it. Touches land in this frame, so the drag is reported to the parent page,
  // which moves the sheet. screenY is used because the frame itself moves with the sheet.
  const phone = window.matchMedia('(max-width: 700px)');
  const post = (type, data) => window.parent.postMessage({type, ...data}, location.origin);
  let startY = null, startX = 0, startTime = 0, distance = 0, dragging = false;
  document.addEventListener('touchstart', event => {
    startY = null;
    if (!phone.matches || event.touches.length !== 1) return;
    if ((document.scrollingElement || document.documentElement).scrollTop > 0) return;
    if (event.target.closest('textarea, .wizard-footer')) return;
    startY = event.touches[0].screenY; startX = event.touches[0].screenX; startTime = Date.now(); distance = 0; dragging = false;
  }, {passive: true});
  document.addEventListener('touchmove', event => {
    if (startY === null) return;
    distance = event.touches[0].screenY - startY;
    const sideways = Math.abs(event.touches[0].screenX - startX);
    if (!dragging) {
      if (distance < 0 || sideways > Math.abs(distance)) { startY = null; return; }
      if (distance < 10) return;
      dragging = true;
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    }
    event.preventDefault();
    post('employee-create-drag', {distance: Math.max(0, distance)});
  }, {passive: false});
  const endDrag = () => {
    if (startY === null || !dragging) { startY = null; return; }
    const velocity = distance / Math.max(1, Date.now() - startTime);
    startY = null; dragging = false;
    post('employee-create-drag-end', {distance: Math.max(0, distance), velocity});
  };
  document.addEventListener('touchend', endDrag);
  document.addEventListener('touchcancel', () => { if (dragging) { dragging = false; startY = null; post('employee-create-drag-end', {distance: 0, velocity: 0}); } });
}
