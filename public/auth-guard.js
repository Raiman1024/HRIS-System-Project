(function () {
  var ADMIN_HOME = '/admin-dashboard.html';
  var EMPLOYEE_HOME = '/employee-dashboard.html';
  var LOGIN_PAGE = '/login.html';

  var ADMIN_ONLY_PAGES = [
    'admin-dashboard.html',
    'admin-employees.html',
    'admin-add-employee.html',
    'admin-payroll.html',
    'admin-leaves.html',
    'admin-overtime.html',
    'admin-incidents.html',
    'admin-announcements.html',
    'employee-registration.html'
  ];

  var EMPLOYEE_ONLY_PAGES = [
    'employee-dashboard.html',
    'employee-attendance.html',
    'attendance-calendar.html',
    'attendance-time.html',
    'employee-payroll.html',
    'employee-leaves.html',
    'employee-overtime.html',
    'notifications.html',
  ];

  var SHARED_PROFILE_PAGE = 'employee-profile.html';

  var path = window.location.pathname;
  var page = path.substring(path.lastIndexOf('/') + 1) || 'index.html';
  var isProfilePage = page === SHARED_PROFILE_PAGE;
  var isAdminPage = ADMIN_ONLY_PAGES.indexOf(page) !== -1;
  var isEmployeePage = EMPLOYEE_ONLY_PAGES.indexOf(page) !== -1;

  if (!isAdminPage && !isEmployeePage && !isProfilePage) return;

  var user = null;
  try {
    user = JSON.parse(localStorage.getItem('hr-platform-current-user'));
  } catch (e) {
    user = null;
  }
  // Who the server's sign-in is (the hr_who cookie, notifications.js) is the same on the usual and the secure address,
  // while this browser keeps the note above apart for each address. A note of someone else - or one left behind after
  // signing out on the other address - is not believed but checked with the server, as when there is no note
  // (2026-11-19: moved to the secure page for the Attendance camera, a computer showed the developer account that had
  // signed in there before, while the server knew the employee). A sign-in from before the cookie gets it that way too.
  var who = (document.cookie.match(/(?:^|;\s*)hr_who=([^;]*)/) || [])[1] || '';
  var stale = !!user && String(user.id) !== who;

  if (!user || stale) {
    // On the secure address (https) this browser has no record yet of who is signed in — a browser keeps that per
    // address. The sign-in itself is usually still good (a phone is moved here from the usual address to take its
    // attendance photo inside the page), so the server is asked who this is; that is kept and the page loaded again.
    // Only when nobody is signed in does the sign-in page open, and it comes back to this page afterwards.
    if ((window.location.protocol === 'https:' || stale) && window.fetch) {
      var toSignIn = function () { try { localStorage.removeItem('hr-platform-current-user'); } catch (e) {} window.location.replace(LOGIN_PAGE + '?next=' + encodeURIComponent(path.substring(path.lastIndexOf('/')) + window.location.search)); };
      var tries = 0;
      try { tries = Number(sessionStorage.getItem('hr-secure-guard')) || 0; sessionStorage.setItem('hr-secure-guard', String(tries + 1)); } catch (e) { tries = 9; }
      if (tries >= 2) { toSignIn(); return; }
      document.documentElement.style.visibility = 'hidden';
      fetch('/api/whoami', { cache: 'no-store', credentials: 'same-origin' }).then(function (response) { return response.ok ? response.json() : null; }).then(function (answer) {
        if (!answer || !answer.user) return toSignIn();
        var keep = {};
        ['id', 'username', 'full_name', 'email', 'role', 'employee_number', 'department', 'position', 'is_developer', 'is_hidden'].forEach(function (key) { if (answer.user[key] != null) keep[key] = answer.user[key]; });
        if (typeof answer.user.profile_image === 'string' && answer.user.profile_image.length < 4096) keep.profile_image = answer.user.profile_image;
        localStorage.setItem('hr-platform-current-user', JSON.stringify(keep));
        window.location.reload();
      }).catch(toSignIn);
      return;
    }
    window.location.replace(LOGIN_PAGE);
    return;
  }
  try { sessionStorage.removeItem('hr-secure-guard'); } catch (e) {}

  var isAdmin = user.role === 'admin';

  // A developer account's "Employee mode" (owner, 2026-11-13: "dev also has employee mode its like toggled"; chose "own
  // account, no data"): switched on in its profile menu (app.js), it opens the employee pages for its own account - still
  // view only - and the admin pages wait until it is switched off. (A cookie, so the server knows it too: server.js lets
  // it stay on the employees' Announcements page.)
  var employeeMode = isAdmin && Number(user.is_developer) === 1 && /(?:^|;\s*)hr-dev-employee-mode=1(?:;|$)/.test(document.cookie);
  if (employeeMode) {
    if (isAdminPage) window.location.replace(EMPLOYEE_HOME);
    return;
  }

  if (isAdminPage && !isAdmin) {
    window.location.replace(EMPLOYEE_HOME);
  } else if (isEmployeePage && isAdmin) {
    window.location.replace(ADMIN_HOME);
  }
})();
