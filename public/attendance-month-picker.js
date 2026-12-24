(() => {
  const select = document.getElementById('attendanceMonthSelect');
  if (!select) return;
  const host = document.createElement('div');
  host.className = 'attendance-month-picker';
  select.closest('.month-select-wrap').after(host);
  select.closest('.month-select-wrap').hidden = true;
  select.closest('.month-select-wrap').style.display = 'none';
  host.innerHTML = `<button type="button" class="month-picker-trigger" aria-haspopup="dialog" aria-expanded="false" aria-controls="monthPickerPanel"></button>
    <div id="monthPickerPanel" class="month-picker-panel" role="dialog" aria-label="Choose attendance month" hidden>
      <div class="month-picker-heading"><button type="button" class="year-prev" aria-label="Previous year">‹</button><strong aria-live="polite"></strong><button type="button" class="year-next" aria-label="Next year">›</button></div>
      <div class="month-picker-grid"></div><button type="button" class="month-picker-current">This month</button>
    </div>`;
  const trigger = host.querySelector('.month-picker-trigger');
  const panel = host.querySelector('.month-picker-panel');
  const grid = host.querySelector('.month-picker-grid');
  const previous = host.querySelector('.year-prev');
  const next = host.querySelector('.year-next');
  let year;
  const options = () => Array.from(select.options).map(option => ({ value: option.value, label: option.textContent, year: Number(option.textContent.trim().split(' ').pop()) }));
  const selected = () => options().find(option => option.value === select.value);
  function close(restoreFocus = false) {
    panel.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    if (restoreFocus) trigger.focus();
  }
  function choose(value) {
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    sync();
    close(true);
  }
  function render() {
    const all = options();
    const years = [...new Set(all.map(option => option.year))];
    host.querySelector('.month-picker-heading strong').textContent = year;
    previous.disabled = year <= Math.min(...years);
    next.disabled = year >= Math.max(...years);
    grid.replaceChildren();
    const today = new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    all.filter(option => option.year === year).forEach(option => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = option.label.split(' ')[0].slice(0, 3);
      button.setAttribute('aria-label', option.label);
      button.setAttribute('aria-pressed', String(option.value === select.value));
      button.addEventListener('click', () => choose(option.value));
      if (option.label === today) button.dataset.now = ''; // this month: a teal dot on computers (attendance-month-nav-web.css)
      grid.append(button);
    });
    host.querySelector('.month-picker-current').disabled = !all.some(option => option.label === today);
  }
  function sync() {
    const option = selected();
    const [monthName, yearText] = (option?.label || 'Choose month').split(' ');
    trigger.replaceChildren();
    const monthPart = document.createElement('span'); monthPart.className = 'month-picker-month'; monthPart.textContent = monthName;
    trigger.append(monthPart);
    if (yearText) { const yearPart = document.createElement('span'); yearPart.className = 'month-picker-year'; yearPart.textContent = ' ' + yearText; trigger.append(yearPart); }
    const caret = document.createElement('span'); caret.className = 'month-picker-caret'; caret.setAttribute('aria-hidden', 'true'); caret.textContent = ' ▾';
    trigger.append(caret);
    trigger.setAttribute('aria-label', 'Choose month, ' + (option?.label || ''));
    year = option?.year || new Date().getFullYear();
    render();
  }
  trigger.addEventListener('click', () => {
    if (!panel.hidden) return close();
    sync();
    panel.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    (grid.querySelector('[aria-pressed="true"]') || grid.querySelector('button'))?.focus();
  });
  previous.addEventListener('click', () => { year--; render(); });
  next.addEventListener('click', () => { year++; render(); });
  host.querySelector('.month-picker-current').addEventListener('click', () => {
    const label = new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    const option = options().find(option => option.label === label);
    if (option) choose(option.value);
  });
  host.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); close(true); }
    if (event.target.parentElement === grid && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
      event.preventDefault();
      const buttons = Array.from(grid.children);
      const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 }[event.key];
      buttons[(buttons.indexOf(event.target) + offset + buttons.length) % buttons.length]?.focus();
    }
  });
  document.addEventListener('click', event => { if (!host.contains(event.target)) close(); });
  host.addEventListener('focusout', event => { if (!host.contains(event.relatedTarget)) close(); });
  select.addEventListener('month-rendered', sync);
  new MutationObserver(sync).observe(select, { childList: true });
  sync();
})();
