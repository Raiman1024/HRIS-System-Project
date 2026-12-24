// A page's list follows what happens (owner asked 2026-10-16: since the short timers went on 2026-10-14, the admin's
// Leave & Filings, Payroll, Incident Reports, Overview and Employees pages showed an old list until F5 - only the bell
// knew). The server sends "update" on the live connection after every save; app.js passes it on as the window event
// 'hr-data-changed'. A page gives `reload` here (read the list again and redraw, leaving what the admin is doing alone),
// and it is run when something changed, when the page is looked at again, and once a minute as a safety net.
//
// It never runs while the page is out of sight (it catches up once when looked at), never twice at the same time, and
// never more often than `gapMs` - a page that reads a lot (Employees, Payroll) asks for a longer gap, so a morning of
// Time Ins makes it read again a few times a minute, not once per Time In.
(function () {
  window.followHrData = function (reload, { gapMs = 3000, everyMs = 60000 } = {}) {
    let last = Date.now(), timer = null, busy = false, again = false;
    const ask = () => {
      if (document.hidden) return;
      const wait = last + gapMs - Date.now();
      if (wait > 0) { if (!timer) timer = setTimeout(() => { timer = null; ask(); }, wait); return; }
      if (busy) { again = true; return; } // (one more pass once this one is done)
      busy = true; last = Date.now();
      Promise.resolve().then(reload).catch(() => { /* the list keeps what it had */ }).then(() => { busy = false; if (again) { again = false; ask(); } });
    };
    window.addEventListener('hr-data-changed', ask);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) ask(); });
    window.addEventListener('pageshow', (event) => { if (event.persisted) ask(); });
    setInterval(ask, everyMs);
    return ask;
  };
})();
