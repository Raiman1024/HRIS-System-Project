document.addEventListener('DOMContentLoaded', () => {
  const overlay = document.getElementById('paEditOverlay');
  if (!overlay) return;
  const form = document.getElementById('paEditForm');
  const modal = overlay.querySelector('.pa-edit-modal');
  const title = overlay.querySelector('.pa-edit-title');
  title.id = 'employeeEditTitle';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', title.id);
  const identity = document.createElement('p'); identity.id = 'paEditIdentity'; title.after(identity);
  document.getElementById('paEditMessage').setAttribute('role', 'status');
  const tabs = document.createElement('div'); tabs.className = 'employee-edit-tabs'; tabs.setAttribute('role', 'tablist'); tabs.setAttribute('aria-label', 'Employee information');
  const content = document.createElement('div'); content.className = 'employee-edit-content';
  const groups = Array.from(form.querySelectorAll('.pa-profile-group'));
  // [label, groups, shorter label for narrow phone tabs]
  const definitions = [['Personal', [0,1]], ['Employment', [2]], ['Government IDs', [3], "Gov't IDs"], ['Documents', [4]]];
  let current = 0;
  const panels = [], buttons = [];
  const select = index => {
    current = index;
    panels.forEach((panel, i) => {
      const active = i === index;
      panel.classList.remove('pa-tab-panel-in');
      panel.hidden = !active;
      if (active) {
        void panel.offsetWidth;
        panel.classList.add('pa-tab-panel-in');
      }
    });
    buttons.forEach((button, i) => { button.setAttribute('aria-selected', String(i === index)); button.tabIndex = i === index ? 0 : -1; });
    content.scrollTop = 0;
    // Phones: the tab row scrolls sideways, so keep the chosen tab in view
    if (tabs.scrollWidth > tabs.clientWidth && buttons[index]) {
      const b = buttons[index].getBoundingClientRect(), t = tabs.getBoundingClientRect();
      tabs.scrollTo({ left: tabs.scrollLeft + b.left - t.left - (t.width - b.width) / 2, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }
  };
  definitions.forEach(([label, indexes, short], index) => {
    const button = document.createElement('button'); button.type = 'button';
    if (short) button.innerHTML = `<span class="employee-edit-tab-full">${label}</span><span class="employee-edit-tab-short">${short}</span>`; else button.textContent = label; button.id = 'employeeEditTab'+index; button.setAttribute('role', 'tab');
    const panel = document.createElement('section'); panel.id = 'employeeEditPanel'+index; panel.className = 'pa-tab-panel'; panel.setAttribute('role', 'tabpanel'); panel.setAttribute('aria-labelledby', button.id);
    button.setAttribute('aria-controls', panel.id); button.onclick = () => select(index);
    indexes.forEach(i => panel.append(groups[i]));
    tabs.append(button); content.append(panel); buttons.push(button); panels.push(panel);
  });
  form.prepend(tabs, content);
  const note = document.createElement('span'); note.className = 'employee-edit-save-note'; note.textContent = 'Changes apply after saving.'; form.querySelector('.pa-edit-actions').prepend(note);
  // Reveal invalid controls before native validation focuses them.
  let revealingInvalid = false;
  form.addEventListener('invalid', event => {
    if (revealingInvalid) return;
    revealingInvalid = true;
    setTimeout(() => { revealingInvalid = false; }, 0);
    const index = panels.findIndex(panel => panel.contains(event.target));
    if (index >= 0) select(index);
  }, true);
  tabs.addEventListener('keydown', event => {
    // Left / Right for the tab row, Up / Down for the web's side list
    if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(event.key)) return;
    event.preventDefault();
    select(event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length-1 : (current + (['ArrowRight','ArrowDown'].includes(event.key) ? 1 : -1) + buttons.length) % buttons.length);
    buttons[current].focus();
  });
  let previousFocus;
  new MutationObserver(() => {
    if (!overlay.hidden) {
      previousFocus = document.activeElement;
      // Name · employee number (phones show the number as a chip)
      const esc = value => String(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
      const name = document.getElementById('paEditFullName').value, number = document.getElementById('paEditEmployeeNumber').value;
      identity.innerHTML = [name && `<span class="employee-edit-name">${esc(name)}</span>`, number && `<span class="employee-edit-number">${esc(number)}</span>`].filter(Boolean).join('<span class="employee-edit-sep"> · </span>');
      select(0); buttons[0].focus();
    } else if (previousFocus?.isConnected) previousFocus.focus();
  }).observe(overlay, {attributes:true, attributeFilter:['hidden']});
  overlay.addEventListener('keydown', event => {
    if (event.key === 'Escape') { document.getElementById('paEditClose')?.click(); return; }
    if (event.key !== 'Tab') return;
    const controls = Array.from(modal.querySelectorAll('button,input,select,a[href],[tabindex="0"]')).filter(el => !el.disabled && el.tabIndex >= 0 && el.getClientRects().length);
    const first = controls[0], last = controls[controls.length-1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  });
  select(0);
});
