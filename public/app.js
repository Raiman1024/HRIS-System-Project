// A profile picture that cannot load (its file is missing or cannot be reached) is replaced by the person's initials —
// the same look as an account without a picture — instead of the browser's broken-image icon and stray text. Any
// <img data-initials="AB"> opts in; pictures that failed before this script ran are caught by the sweep.
(() => {
  const useInitials = (img) => {
    if (!(img instanceof HTMLImageElement) || !img.hasAttribute('data-initials') || !img.isConnected) return;
    img.replaceWith(document.createTextNode(img.dataset.initials || '?'));
  };
  document.addEventListener('error', (event) => useInitials(event.target), true);
  const sweep = () => document.querySelectorAll('img[data-initials]').forEach((img) => {
    if (img.complete && !img.naturalWidth && img.getAttribute('src')) useInitials(img);
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', sweep);
  else sweep();
  window.addEventListener('load', sweep);
})();

// Requests for the same data made at the same moment by different parts of a page share one answer (2026-10-22: the
// employee dashboard asked for the announcements three times and its leave filings twice as it opened - with 1000
// employees opening it at once, close to half the server's work). Only a GET of this server's /api/ sent less than a
// quarter of a second before: a page that reads again after someone's save always asks anew (the server's signal comes
// after the save, and the page waits at least 0.3 s after it), so it never gets an answer from before the save.
(() => {
  const SHARE_MS = 250, nativeFetch = window.fetch.bind(window), recent = new Map();
  // (maintenance mode, maintenance.js: an employee's page that was open when the admin turned it on gets this answer to
  // anything it asks, and the maintenance page opens)
  const toMaintenance = (response) => { if (response.status === 503 && response.headers.get('X-Maintenance') === '1') location.replace('/maintenance.html'); return response; };
  window.fetch = (input, init) => {
    const method = String((init && init.method) || 'GET').toUpperCase();
    const url = typeof input === 'string' || input instanceof URL ? new URL(input, location.href) : null;
    const api = !!url && url.origin === location.origin && url.pathname.startsWith('/api/');
    if (!api || method !== 'GET' || (init && (init.body || init.signal))) return api ? nativeFetch(input, init).then(toMaintenance) : nativeFetch(input, init);
    const key = url.href, was = recent.get(key);
    if (was && performance.now() - was.at < SHARE_MS) return was.answer.then((response) => response.clone());
    const answer = nativeFetch(input, init).then(toMaintenance);
    recent.set(key, { at: performance.now(), answer });
    setTimeout(() => { if (recent.get(key)?.answer === answer) recent.delete(key); }, SHARE_MS);
    return answer.then((response) => response.clone());
  };
})();

document.addEventListener('DOMContentLoaded', () => {
  let logoutStarted = false;
  document.querySelectorAll('#profileDropdown a[href="/login.html"]').forEach((link) => {
    link.addEventListener('click', (event) => {
      event.preventDefault();
      if (logoutStarted) return;
      logoutStarted = true;
      const overlay = document.createElement('div');
      overlay.className = 'logout-transition';
      overlay.setAttribute('role', 'status');
      overlay.setAttribute('aria-live', 'polite');
      overlay.innerHTML = '<span class="logout-transition-spinner" aria-hidden="true"></span><strong>Signing out…</strong>';
      document.body.appendChild(overlay);
      document.querySelector('.app-shell')?.setAttribute('inert', '');
      // Signing out ends the sign-in on the server and forgets it in this browser (owner asked 2026-10-14: it only opened
      // the sign-in page, so the account stayed signed in on that device). The page waits for the server, at most 3 s.
      try { localStorage.removeItem('hr-platform-current-user'); } catch {}
      const delay = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 450;
      const ended = Promise.race([fetch('/api/logout', { method: 'POST', credentials: 'same-origin', keepalive: true }).catch(() => {}), new Promise((done) => window.setTimeout(done, 3000))]);
      Promise.all([ended, new Promise((done) => window.setTimeout(done, delay))]).then(() => window.location.replace(link.href));
    });
  });
  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    // (a signed-in page brought back by the Back button after signing out goes to the sign-in page, not the old page)
    let signedOut = false;
    try { signedOut = !localStorage.getItem('hr-platform-current-user'); } catch {}
    if (signedOut && document.getElementById('profileDropdown')) { window.location.replace('/login.html'); return; }
    logoutStarted = false;
    document.querySelector('.logout-transition')?.remove();
    document.querySelector('.app-shell')?.removeAttribute('inert');
  });
  const loginForm = document.getElementById('loginForm');
  // The page used signed out (the sign-in page): no bell, and nothing to send to the sign-in page. (The forgot-password,
  // forgot-username and reset-password pages were too, until they were removed on 2026-12-04: the admin gives a
  // forgotten password's employee a new one-time password.)
  const signedOutPage = Boolean(loginForm);
  const registerForm = document.getElementById('registerForm');
  const attendanceForm = document.getElementById('attendanceForm');
  const timeInForm = document.getElementById('timeInForm');
  const timeOutForm = document.getElementById('timeOutForm');
  // One Time page serves both directions; its mode switch decides which one is recorded.
  const timeModeSwitch = document.getElementById('timeModeSwitch');
  const timeCaptureForm = document.getElementById('attendanceTimeForm') || timeInForm || timeOutForm;
  const timeCaptureMode = () => {
    const active = timeModeSwitch && timeModeSwitch.querySelector('[aria-pressed="true"]');
    if (active) return active.dataset.mode === 'out' ? 'out' : 'in';
    if (timeOutForm) return 'out';
    if (timeInForm) return 'in';
    return window.location.pathname.includes('time-out') ? 'out' : 'in';
  };
  const leaveForm = document.getElementById('leaveForm');
  const incidentForm = document.getElementById('incidentForm');
  const profileForm = document.getElementById('profileForm');
  const payrollForm = document.getElementById('payrollForm');
  const startCameraBtn = document.getElementById('startCameraBtn');
  const capturePhotoBtn = document.getElementById('capturePhotoBtn');
  const retakePhotoBtn = document.getElementById('retakePhotoBtn');
  const cancelPhotoBtn = document.getElementById('cancelPhotoBtn');
  const confirmPhotoSubmitBtn = document.getElementById('confirmPhotoSubmitBtn');
  const photoConfirmationEmployeeName = document.getElementById('photoConfirmationEmployeeName');
  const photoConfirmationDate = document.getElementById('photoConfirmationDate');
  const photoConfirmationTime = document.getElementById('photoConfirmationTime');

  const loginMessage = document.getElementById('loginMessage');
  const registerMessage = document.getElementById('registerMessage');
  const attendanceMessage = document.getElementById('attendanceMessage');
  const profileMessage = document.getElementById('profileMessage');
  const leaveMessage = document.getElementById('leaveMessage');
  const incidentMessage = document.getElementById('incidentMessage');

  const employeeList = document.getElementById('employeeList');
  const adminAnnouncements = document.getElementById('adminAnnouncements');
  const announcementList = document.getElementById('announcementList');
  const announcementDetail = document.getElementById('announcementDetail');
  const announcementModal = document.getElementById('announcementModal');
  const closeAnnouncementModal = document.getElementById('closeAnnouncementModal');
  const announcementModalTitle = document.getElementById('announcementModalTitle');
  const announcementModalContent = document.getElementById('announcementModalContent');
  const announcementModalMeta = document.getElementById('announcementModalMeta');
  const totalEmployees = document.getElementById('totalEmployees');
  const pendingLeaves = document.getElementById('pendingLeaves');
  const leaveRequests = document.getElementById('leaveRequests');
  const payrollSummary = document.getElementById('payrollSummary');
  const payrollEmployee = document.getElementById('payrollEmployee');
  const salaryInput = document.getElementById('salaryInput');
  const transportInput = document.getElementById('transportInput');
  const incentiveInput = document.getElementById('incentiveInput');
  const attendanceVideo = document.getElementById('attendanceVideo');
  const attendanceCanvas = document.getElementById('attendanceCanvas');
  const attendanceImageData = document.getElementById('attendanceImageData');
  const imagePreviewModal = document.getElementById('imagePreviewModal');
  const imagePreviewModalImage = document.getElementById('imagePreviewModalImage');
  const closeImagePreviewModal = document.getElementById('closeImagePreviewModal');
  const attendanceHistory = document.getElementById('attendanceHistory');
  const attendanceReportList = document.getElementById('attendanceReportList');
  const attendanceRecordCountEl = document.getElementById('attendanceRecordCount');
  const attendancePresentCountEl = document.getElementById('presentCount');
  const attendanceLateCountEl = document.getElementById('attendanceLateCount');
  const attendanceAbsentCountEl = document.getElementById('attendanceAbsentCount');
  const attendanceStatCards = document.querySelectorAll('.stats-row [data-attendance-filter]');
  const navigableStatCards = document.querySelectorAll('.stat-card[data-href]');
  navigableStatCards.forEach((card) => {
    card.addEventListener('click', () => { window.location.href = card.dataset.href; });
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        window.location.href = card.dataset.href;
      }
    });
  });
  let attendanceReportData = [];
  let attendanceStatusFilter = 'all';
  const incidentReportList = document.getElementById('incidentReportList');
  const myIncidentReports = document.getElementById('myIncidentReports');
  const employeeSelect = document.getElementById('employeeSelect');
  const leaveBalance = document.getElementById('leaveBalance');
  const profileImageInput = document.getElementById('profileImageInput');
  const profileUploadBtn = document.getElementById('profileUploadBtn');
  const profileImagePreview = document.getElementById('profileImagePreview');
  const profileImageData = document.getElementById('profileImageData');
  const sidebarToggle = document.getElementById('sidebarToggle');
  const appShell = document.querySelector('.app-shell');
  const notificationToggle = document.getElementById('notificationToggle');
  const profileMenuToggle = document.getElementById('profileMenuToggle');
  const notificationDropdown = document.getElementById('notificationDropdown');
  const profileDropdown = document.getElementById('profileDropdown');
  const employeeEditForm = document.getElementById('employeeEditForm');
  const employeeEditMessage = document.getElementById('employeeEditMessage');
  const announcementForm = document.getElementById('announcementForm');
  const announcementTitleInput = document.getElementById('announcementTitle');
  const announcementContentInput = document.getElementById('announcementContent');
  const announcementMessage = document.getElementById('announcementMessage');

  let payrollData = [];
  let cameraStream = null;
  let hasCapturedPhoto = false;
  let photoConfirmed = false;
  // Time In / Out photos: the ones saved from this page today (kept, so they need no download) and today's from the server
  const savedCapturePhotos = { in: null, out: null };
  const savedCapturePhoto = (mode) => {
    const saved = savedCapturePhotos[mode];
    return saved && saved.day === new Date().toDateString() ? saved.src : '';
  };
  let todayPhotos = { in: '', out: '' };
  // Time Out with no Time In today (owner's rule, 2026-10-08): the employee is told, and can still time out; HR is
  // told too and decides what the day was. true / false, or null while today's record is not known yet.
  let noTimeInToday = null;
  let timedOutToday = false;
  let noTimeInNote = null;
  const NO_TIME_IN_NOTICE = 'You have no time in today. You can still time out — your admin will be told and will check this day.';
  const NO_TIME_IN_DONE = 'Your time out today is saved, but there is no time in. Your admin has been told and will check this day.';
  const getStoredUserIdentity = () => {
    try {
      const raw = localStorage.getItem('hr-platform-current-user');
      if (!raw) return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  };
  // Hire date as "Jan 27, 2022". The API sends DATE columns as a UTC timestamp (Jan 27 in Manila arrives as
  // 2022-01-26T16:00:00Z), so read the day in Manila time rather than cutting the string.
  const formatHireDate = (value) => {
    if (!value) return '';
    const text = String(value);
    let date;
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
      date = new Date(text + 'T00:00:00');
    } else {
      date = new Date(value);
      if (Number.isNaN(date.getTime())) return '';
      return date.toLocaleDateString('en-US', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric' });
    }
    return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  };
  const persistCurrentUser = (user) => {
    if (!user) return;
    const identity = {};
    ['id', 'employee_id', 'username', 'full_name', 'employee_name', 'name', 'email', 'role', 'employee_number', 'department', 'position', 'date_hired', 'mustSetPassword', 'is_developer', 'is_hidden'].forEach(key => {
      if (user[key] != null) identity[key] = user[key];
    });
    // Uploaded document/photo data does not belong in the browser's login record.
    if (typeof user.profile_image === 'string' && user.profile_image.length < 4096) identity.profile_image = user.profile_image;
    localStorage.setItem('hr-platform-current-user', JSON.stringify(identity));
    const resolvedName = user.full_name || user.employee_name || user.name || 'Employee';
    const resolvedId = user.id ?? user.employee_id ?? 1;
    window.employeeId = resolvedId;
    window.employeeDisplayName = resolvedName;
  };
  // The profile photo is kept for this browser session so the next page shows it at once
  // (instead of placeholder initials until the account has reloaded).
  const PROFILE_PHOTO_CACHE = 'hr-profile-photo:';
  const withCachedProfilePhoto = (user) => {
    const uid = user?.id ?? user?.employee_id;
    if (!user || user.profile_image || uid == null) return user;
    try {
      const photo = sessionStorage.getItem(PROFILE_PHOTO_CACHE + uid);
      return photo ? { ...user, profile_image: photo } : user;
    } catch { return user; }
  };
  const renderProfileAvatar = (user) => {
    const uid = user?.id ?? user?.employee_id;
    const sheetSubtitle = document.querySelector('#profileDropdown .profile-sheet-subtitle');
    if (sheetSubtitle && user) {
      // (a developer account is an admin account with the developer mark - developer.js; owner, 2026-11-12: "Developer"
      // here, as in the top bar, not "Administrator")
      const developer = Number(user.is_developer ?? (getStoredUserIdentity() || {}).is_developer) === 1;
      const role = developer ? 'Developer' : user.role === 'admin' ? 'Administrator' : (user.position || 'Employee');
      sheetSubtitle.textContent = [role, user.employee_number].filter(Boolean).join(' · ');
      // Second line: when the employee was hired
      const hiredLine = document.querySelector('#profileDropdown .profile-sheet-hired');
      const hired = formatHireDate(user.date_hired);
      if (hiredLine) {
        hiredLine.hidden = !hired;
        const text = hiredLine.querySelector('span');
        if (hired && text) text.textContent = 'Hired ' + hired;
      }
    }
    if (user && uid != null && 'profile_image' in user) {
      try {
        if (user.profile_image) sessionStorage.setItem(PROFILE_PHOTO_CACHE + uid, user.profile_image);
        else sessionStorage.removeItem(PROFILE_PHOTO_CACHE + uid);
      } catch {}
    }
    document.querySelectorAll('.avatar-user').forEach((avatar) => {
      const photo = user?.profile_image;
      if (photo) {
        avatar.textContent = '';
        const image = document.createElement('img');
        image.src = photo;
        image.alt = 'Profile photo';
        image.addEventListener('error', () => {
          const name = user?.full_name || user?.employee_name || user?.name || 'Employee';
          avatar.textContent = name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
        }, { once: true });
        avatar.appendChild(image);
      } else {
        const name = user?.full_name || user?.employee_name || user?.name || 'Employee';
        avatar.textContent = name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
      }
    });
  };
  const populateProfileForm = (user) => {
    if (!user || !profileForm) return;
    const values = {
      profileFullName: user.full_name || user.employee_name || user.name || '',
      profileEmployeeNumber: user.employee_number || '',
      profileContactNumber: user.contact_number || '',
      profileAddress: user.address || '',
      profileEmergencyContact: user.emergency_contact || '',
      profileEmergencyNumber: user.emergency_number || ''
    };
    Object.entries(values).forEach(([id, value]) => {
      const field = document.getElementById(id);
      if (field && !field.value) field.value = value;
    });
    if (profileImageData && user.profile_image && !profileImageData.value) {
      profileImageData.value = user.profile_image;
    }
    if (user.profile_image && profileImagePreview && !profileImagePreview.getAttribute('src')) {
      profileImagePreview.src = user.profile_image;
      profileImagePreview.style.display = 'block';
    }
  };
  // Days left of each leave allowance (owner 2026-10-28: the employee saw 15 sick days after 2 were approved): the allowance
  // the admin sets in Leave credits less the approved requests of that type, each counted as the admin's Leave credits
  // counts it (admin-leaves.js: every day from the start date to the end date), so both sides show the same number
  const LEAVE_CREDITS = [['sick_leave_total', 'Sick Leave', 15], ['vacation_leave_total', 'Vacation Leave', 15], ['sil_leave_total', 'Service Incentive Leave', 5]];
  const leaveDays = (row) => Math.max(1, Math.round((new Date(row.end_date) - new Date(row.start_date)) / 86400000) + 1);
  // the leave types that use up an allowance: its own, and an Emergency Leave uses Sick Leave days (owner 2026-11-03, "the
  // emergency leave can you connect it in the sick leave also"; chose all approved ones - admin-leaves.js counts the same)
  const CREDIT_ALSO = { 'sick leave': ['emergency leave'] };
  const usesCredit = (type, label) => { const t = String(type || '').toLowerCase(), l = String(label || '').toLowerCase(); return t === l || (CREDIT_ALSO[l] || []).includes(t); };
  const daysOf = (rows, label, status) => (rows || []).filter((row) => String(row.status).toLowerCase() === status && usesCredit(row.leave_type, label))
    .reduce((sum, row) => sum + leaveDays(row), 0);
  function leaveCreditsLeft(user, rows) {
    return LEAVE_CREDITS.map(([key, label, fallback]) => {
      const total = user?.[key] === null || user?.[key] === undefined || user?.[key] === '' ? fallback : Number(user[key]);
      const used = daysOf(rows, label, 'approved');
      // (waiting: the days of its requests still waiting for a decision - the leave form's warning counts them too)
      return { key, label, total, used, left: Math.max(0, total - used), waiting: daysOf(rows, label, 'pending') };
    });
  }
  // (the employee's own requests, read on the Dashboard below; until they are in, its Leave credits say "—")
  let dashboardLeaveRows = null;
  function renderDashboardProfile(user) {
    if (!document.getElementById('dashboardEmployeeName')) return;
    const name = user?.full_name || user?.employee_name || user?.name || 'Employee';
    const dateHired = formatHireDate(user?.date_hired) || 'Not specified';
    const [sick, vacation, sil] = dashboardLeaveRows ? leaveCreditsLeft(user, dashboardLeaveRows).map((credit) => credit.left.toLocaleString()) : ['—', '—', '—'];
    const fields = {
      dashboardGreeting: 'Welcome back' + (user ? ', ' + name.trim().split(/\s+/)[0] : '') + '!',
      dashboardEmployeeName: name,
      dashboardEmployeePosition: user?.position || 'Not assigned',
      dashboardEmployeeNumber: user?.employee_number || 'Not assigned',
      dashboardEmployeeDateHired: dateHired,
      dashboardEmployeeRole: user?.role ? user.role.charAt(0).toUpperCase() + user.role.slice(1) : 'Not specified',
      dashboardEmploymentType: user?.employment_type || 'Not specified',
      dashboardLeaveTotals: [sick, vacation, sil].join(' / '),
      // Phone layout shows each balance on its own
      dashboardLeaveSick: sick,
      dashboardLeaveVacation: vacation,
      dashboardLeaveSil: sil,
      dashboardEmployeeShift: user?.shift || (user?.shift_start && user?.shift_end ? user.shift_start + ' - ' + user.shift_end : 'Not assigned')
    };
    Object.entries(fields).forEach(([id, value]) => {
      const element = document.getElementById(id);
      if (element) element.textContent = value;
    });
  }

  const refreshCurrentUser = async () => {
    // The sign-in page must never write an account: a previous user's refresh
    // could land after a new sign-in and replace it.
    if (loginForm) return;
    const signedIn = getStoredUserIdentity();
    const currentId = signedIn?.id ?? signedIn?.employee_id;
    if (currentId === undefined || currentId === null) return;
    try {
      const response = await fetch(`/api/employees/${encodeURIComponent(currentId)}`);
      if (!response.ok) return;
      const latestUser = await response.json();
      const stillSignedIn = getStoredUserIdentity();
      const stillId = stillSignedIn?.id ?? stillSignedIn?.employee_id;
      if (String(stillId) !== String(currentId)) return;
      if (latestUser && String(latestUser.id) === String(currentId)) {
        // only when HR actually changed something (2026-10-15): announcing "updated" every time made the attendance page
        // reload its records a second time on every save anyone made
        const before = JSON.stringify(window.currentUser || stillSignedIn);
        if (JSON.stringify({ ...stillSignedIn, ...latestUser }) === before) return;
        persistCurrentUser({ ...stillSignedIn, ...latestUser });
        window.currentUser = { ...stillSignedIn, ...latestUser };
        renderProfileAvatar(window.currentUser);
        populateProfileForm(window.currentUser);
        renderDashboardProfile(window.currentUser);
        window.dispatchEvent(new CustomEvent('current-user-updated', { detail: window.currentUser }));
      }
    } catch (error) {
      return;
    }
  };
  const storedUserIdentity = getStoredUserIdentity();
  if (storedUserIdentity && storedUserIdentity.mustSetPassword && !document.getElementById('loginForm')) setTimeout(() => requireOwnPassword());
  const employeeId = storedUserIdentity?.id ?? storedUserIdentity?.employee_id ?? 1;
  const employeeDisplayName = storedUserIdentity?.full_name || storedUserIdentity?.employee_name || storedUserIdentity?.name || 'Employee';
  window.employeeId = employeeId;
  window.employeeDisplayName = employeeDisplayName;
  window.currentUser = storedUserIdentity;
  // Phone profile sheet shows the account photo beside the name (filled by renderProfileAvatar).
  const addProfileSheetAvatar = () => {
    const heading = profileDropdown?.querySelector('.profile-theme-heading');
    if (!heading) return false;
    if (heading.querySelector('.profile-sheet-avatar')) return true;
    const avatar = document.createElement('span');
    avatar.className = 'avatar avatar-user profile-sheet-avatar';
    avatar.setAttribute('aria-hidden', 'true');
    heading.prepend(avatar);
    // Phone sheet: a line under the name (position · employee number), and menu rows with an icon tile and a description
    const title = heading.querySelector('.notification-dropdown-title');
    if (title && !heading.querySelector('.profile-sheet-subtitle')) {
      const subtitle = document.createElement('span');
      subtitle.className = 'profile-sheet-subtitle';
      title.after(subtitle);
      const hiredLine = document.createElement('span');
      hiredLine.className = 'profile-sheet-hired';
      hiredLine.hidden = true;
      hiredLine.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4.5" width="18" height="16" rx="3"/><path d="M8 2.5v4M16 2.5v4M3 10h18"/></svg><span></span>';
      subtitle.after(hiredLine);
    }
    const rowDescriptions = { profile: 'Photo, contact and account details', login: 'Sign out of this device' };
    profileDropdown.querySelectorAll(':scope > a').forEach((link) => {
      if (link.querySelector('.profile-row-text')) return;
      const kind = /profile/.test(link.getAttribute('href') || '') ? 'profile' : /login/.test(link.getAttribute('href') || '') ? 'login' : '';
      const label = document.createElement('strong'); label.textContent = link.textContent.trim();
      const text = document.createElement('span'); text.className = 'profile-row-text'; text.append(label);
      const description = kind === 'profile' && /picture|photo/i.test(label.textContent) ? 'Update your profile photo' : rowDescriptions[kind];
      if (description) { const note = document.createElement('small'); note.textContent = description; text.append(note); }
      const icon = document.createElement('span'); icon.className = 'profile-row-icon'; icon.setAttribute('aria-hidden', 'true');
      link.replaceChildren(icon, text);
    });
    // Computers: an "Appearance" row with Light | Dark before Logout, in place of the sun / moon button (it works that
    // button, theme.js); phones keep the button (profile-menu-web.css shows the row on computers only)
    if (!profileDropdown.querySelector('.profile-appearance')) {
      const row = document.createElement('div');
      row.className = 'profile-appearance';
      row.innerHTML = '<span class="profile-row-icon" aria-hidden="true"></span><span class="profile-row-text"><strong>Appearance</strong></span>' +
        '<span class="profile-theme-switch" role="group" aria-label="Appearance"><button type="button" data-theme-choice="light">Light</button><button type="button" data-theme-choice="dark">Dark</button></span>';
      const logout = profileDropdown.querySelector(':scope > a[href*="login"]');
      if (logout) logout.before(row); else profileDropdown.append(row);
      const mark = () => {
        const dark = document.documentElement.dataset.theme === 'dark';
        row.querySelectorAll('[data-theme-choice]').forEach((button) => button.setAttribute('aria-pressed', String((button.dataset.themeChoice === 'dark') === dark)));
      };
      row.addEventListener('click', (event) => {
        const choice = event.target.closest('[data-theme-choice]');
        if (!choice) return;
        if ((choice.dataset.themeChoice === 'dark') !== (document.documentElement.dataset.theme === 'dark')) document.getElementById('themeToggle')?.click();
        mark();
      });
      new MutationObserver(mark).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
      mark();
    }
    renderProfileAvatar(window.currentUser || storedUserIdentity);
    return true;
  };
  // theme.js builds that heading on DOMContentLoaded; retry briefly in case we run first.
  if (!addProfileSheetAvatar()) {
    let tries = 0;
    const timer = setInterval(() => { if (addProfileSheetAvatar() || ++tries > 20) clearInterval(timer); }, 100);
    document.addEventListener('DOMContentLoaded', addProfileSheetAvatar);
  }
  renderProfileAvatar(withCachedProfilePhoto(storedUserIdentity));
  populateProfileForm(storedUserIdentity);
  renderDashboardProfile(storedUserIdentity);
  refreshCurrentUser();
  // the Dashboard's Leave credits: read the employee's requests once, and again when something changed (a decision)
  if (document.getElementById('dashboardLeaveSick')) {
    const readLeaveRows = () => fetchJson('/api/leave-requests').then((rows) => {
      if (!Array.isArray(rows)) return;
      dashboardLeaveRows = rows;
      renderDashboardProfile(window.currentUser || storedUserIdentity);
    }).catch(() => {});
    readLeaveRows();
    window.addEventListener('hr-data-changed', readLeaveRows);
  }
  // Pick up admin edits to this account (name, position, leave credits…) without a sign-out.
  let accountRefreshTimer = null;
  const scheduleAccountRefresh = () => {
    clearTimeout(accountRefreshTimer);
    accountRefreshTimer = setTimeout(refreshCurrentUser, 400);
  };
  const watchesOwnAccount = !loginForm && storedUserIdentity && storedUserIdentity.role !== 'admin';
  // A page's live connection to the server, held only while the page is on screen. A browser opens at most six
  // connections to one http address, and each open HRIS page held one - also a tab out of sight, and a page kept for the
  // Back button: with six tabs open the next page had none left and stayed loading (owner, 2026-10-30: "when clicking
  // faster it loads and stuck"). So a page out of sight for 5 s lets go of it and connects again when looked at, and
  // leaving the page closes it (opened again if a kept page comes back). Nothing is missed: out of sight the bell and the
  // lists wait anyway, and they read again when the page is looked at (the visibilitychange listeners, follow-hr.js).
  // A page made ready in the background (page-switch.js, filings-motion.js) connects once it is shown. open and close
  // may be called when already open or closed.
  function liveWhileShown(open, close) {
    let letGo = null;
    const show = () => { clearTimeout(letGo); if (!document.hidden && !document.prerendering) open(); };
    document.addEventListener('visibilitychange', () => { if (!document.hidden) show(); else { clearTimeout(letGo); letGo = setTimeout(close, 5000); } });
    document.addEventListener('prerenderingchange', show, { once: true });
    window.addEventListener('pagehide', () => { clearTimeout(letGo); close(); });
    window.addEventListener('pageshow', (event) => { if (event.persisted) show(); });
    show();
  }
  // Pages with the notification bell reuse its live connection (see below) instead of opening a second one.
  if (watchesOwnAccount && !notificationDropdown && 'EventSource' in window) {
    let accountStream = null;
    liveWhileShown(() => {
      if (accountStream) return;
      const stream = accountStream = new EventSource('/api/notifications/events');
      // (not on the "update" sent as it connects: the account was just read with the page, or is read as it is looked at)
      let greeted = false;
      stream.addEventListener('update', () => { if (!greeted) { greeted = true; return; } scheduleAccountRefresh(); });
      stream.addEventListener('expired', () => stream.close());
    }, () => { accountStream?.close(); accountStream = null; });
  }
  if (watchesOwnAccount) {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) scheduleAccountRefresh(); });
  }
  // Maintenance mode (maintenance.js; owner, 2026-10-23): the admin's switch in the profile menu. Turning it on asks
  // first, in the program's own window, with an optional message and "Back by" time for the employees; while it is on, a
  // bar at the top of the admin's pages says so. Employees then see the maintenance page and can only record Time In / Out.
  if (storedUserIdentity?.role === 'admin' && profileDropdown) {
    let maintenance = { on: false };
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'theme-menu-toggle maintenance-menu-toggle';
    // (the icon and the short line show on phones, where the profile sheet's rows are cards - employee-mobile-header.css)
    toggle.innerHTML = '<span class="profile-row-icon" aria-hidden="true"></span><span class="profile-row-text"><strong>Maintenance mode</strong><small>Employees see the maintenance screen</small></span><span class="theme-switch" aria-hidden="true"><span></span></span>';
    const bar = document.createElement('div');
    bar.className = 'maintenance-bar';
    bar.setAttribute('role', 'status');
    bar.hidden = true;
    bar.innerHTML = '<span><strong>Maintenance mode is on.</strong> Employees see the maintenance screen and can only record Time In / Time Out.</span><a href="/maintenance.html">See their screen</a><button type="button">Turn off</button>';
    // (after the theme row, which theme.js adds as the page loads)
    const place = () => { const heading = profileDropdown.querySelector('.profile-theme-heading'); if (heading) heading.after(toggle); else if (!toggle.isConnected) profileDropdown.prepend(toggle); };
    place();
    document.addEventListener('DOMContentLoaded', place);
    (document.querySelector('.main-content') || document.body).prepend(bar);
    const paint = () => {
      toggle.setAttribute('aria-pressed', String(maintenance.on));
      toggle.title = maintenance.on ? 'Turn maintenance mode off' : 'Turn maintenance mode on';
      bar.hidden = !maintenance.on;
    };
    const load = async () => { try { const response = await fetch('/api/maintenance', { cache: 'no-store' }); if (response.ok) { maintenance = await response.json(); paint(); } } catch { /* the bar keeps what it showed */ } };
    // The window: on -> message and "Back by" (a day and / or a time); off -> a plain question. It closes once the server has saved the change.
    const ask = (turnOn) => {
      const box = document.createElement('dialog');
      box.className = 'maintenance-dialog';
      box.setAttribute('aria-labelledby', 'maintenanceDialogTitle');
      box.innerHTML = '<form method="dialog" class="maintenance-dialog-card"><header class="maintenance-dialog-head"><span class="maintenance-dialog-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z"/></svg></span>'
        + '<h3 id="maintenanceDialogTitle"></h3><button type="button" class="leave-dialog-close maintenance-dialog-x" aria-label="Close">×</button></header><p class="maintenance-dialog-text"></p>'
        + (turnOn ? '<label>Message for employees <small>(optional)</small><textarea name="message" rows="3" maxlength="300" placeholder="e.g. We are updating the payroll module."></textarea></label><div class="maintenance-dialog-when" role="group" aria-labelledby="maintenanceBackByLabel"><span id="maintenanceBackByLabel">Back by <small>(optional)</small></span><input type="date" name="backByDate" aria-label="Back by date"><input type="time" name="backBy" aria-label="Back by time"></div>' : '')
        + '<p class="maintenance-dialog-status" role="alert"></p><div class="maintenance-dialog-actions"><button type="button" class="maintenance-dialog-cancel">Cancel</button><button type="submit" class="maintenance-dialog-confirm"></button></div></form>';
      box.querySelector('h3').textContent = turnOn ? 'Enable maintenance mode?' : 'Turn off maintenance mode?';
      box.querySelector('.maintenance-dialog-text').textContent = turnOn
        ? 'Employees will see the maintenance screen until you turn it off. They can still record Time In and Time Out there. Admins can use the system as usual.'
        : 'Employees can use the system again right away.';
      const confirm = box.querySelector('.maintenance-dialog-confirm'), status = box.querySelector('.maintenance-dialog-status');
      confirm.textContent = turnOn ? 'Enable' : 'Turn off';
      // (no past days: from today in Manila)
      if (turnOn) box.querySelector('input[type=date]').min = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(new Date());
      box.querySelector('.maintenance-dialog-cancel').onclick = () => box.close();
      // (the x: the same as every window's; on computers it spins, then the window closes - owner 2026-12-07, "Navy bar + teal")
      box.querySelector('.maintenance-dialog-x').onclick = (event) => spinCloseButton(event.currentTarget, () => box.close());
      box.addEventListener('click', (event) => { if (event.target === box) box.close(); }); // (the dim area around it)
      box.addEventListener('close', () => box.remove());
      // (phones: a sheet from the bottom, pulled down to close - not while it saves; owner, 2026-12-09, "make it slide down")
      attachSheetSwipe(box, () => box.close(), { head: '.maintenance-dialog-head', blocked: () => confirm.disabled });
      box.querySelector('form').addEventListener('submit', async (event) => {
        event.preventDefault();
        const fields = box.querySelector('form').elements;
        confirm.disabled = true;
        status.textContent = '';
        try {
          const response = await fetch('/api/maintenance', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(turnOn ? { on: true, message: fields.message.value, backBy: fields.backBy.value, backByDate: fields.backByDate.value } : { on: false }) });
          const result = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(result.message || 'Maintenance mode could not be changed. Please try again.');
          maintenance = result;
          paint();
          box.close();
        } catch (error) { status.textContent = error.message; confirm.disabled = false; }
      });
      document.body.append(box);
      box.showModal();
      (box.querySelector('textarea') || box.querySelector('.maintenance-dialog-cancel')).focus();
    };
    toggle.addEventListener('click', (event) => { event.stopPropagation(); ask(!maintenance.on); });
    bar.querySelector('button').addEventListener('click', () => ask(false));
    load();
    window.addEventListener('hr-data-changed', load);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
  }
  // A page's lists are read again when something changed instead of on a short timer (owner asked 2026-10-14: every open
  // page asked the server again every 5 to 20 seconds, changed or not). The server sends "update" on the live connection
  // after every save; that is passed on here as the window event 'hr-data-changed', grouped (several saves in a row make
  // one) and only for a page on screen - a page out of sight reads again when it is looked at. The "update" the server
  // sends when the page first connects is skipped: the page has just read everything. The lists that listen still read
  // again once a minute as a safety net.
  let dataChangedTimer = null, firstLiveGreeting = true;
  function announceDataChanged() {
    if (firstLiveGreeting) { firstLiveGreeting = false; return; }
    clearTimeout(dataChangedTimer);
    // (after a random 0.3-2 s, so the open pages don't all ask the server in the same moment - 2026-10-15)
    dataChangedTimer = setTimeout(() => { if (!document.hidden) window.dispatchEvent(new Event('hr-data-changed')); }, 300 + Math.random() * 1700);
  }
  async function showLoginAnnouncements() {
    if (storedUserIdentity?.role !== 'employee' || !window.location.pathname.endsWith('/employee-dashboard.html')) return;
    if (sessionStorage.getItem('employee-login-announcements') !== String(employeeId)) return;
    try {
      // (and the ones this employee has acknowledged as they read now, to leave out: one changed since stays, below)
      const [response, acked] = await Promise.all([fetch('/api/announcements'), fetch('/api/my-acknowledgements', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null)]);
      if (!response.ok) return;
      const items = await response.json();
      if (!Array.isArray(items)) return;
      sessionStorage.removeItem('employee-login-announcements');
      const acknowledged = new Set(Array.isArray(acked) ? acked.map(Number) : []);
      const manilaDate = value => {
        const date = new Date(value);
        if (!Number.isFinite(date.getTime())) return '';
        const parts = new Intl.DateTimeFormat('en-US', {timeZone:'Asia/Manila',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
        return ['year','month','day'].map(type => parts.find(part => part.type === type).value).join('-');
      };
      const today = manilaDate(new Date());
      const all = items.map(item => {
        const raw = item.event_date;
        const day = raw ? (/^\d{4}-\d{2}-\d{2}$/.test(String(raw)) ? String(raw) : manilaDate(raw)) : manilaDate(item.created_at);
        return {item, day, last: item.event_end_date && String(item.event_end_date).slice(0, 10) > day ? String(item.event_end_date).slice(0, 10) : day};
      });
      // (owner 2026-11-12: "if I acknowledge an announcement it should not pop up when login, it's redundant" - one already
      // acknowledged as it reads now is left out, and with all of them acknowledged no pop-up opens; one changed after it
      // was acknowledged asks again, so it stays)
      const dated = all.filter(entry => entry.day && entry.last >= today && !acknowledged.has(Number(entry.item.id)));
      // Only what is today or ahead (owner 2026-11-03: "only show the upcoming announcements don't show the announcements that
      // already done"; chose no pop-up at all when there is none, and to leave out the ones with no event day still to
      // acknowledge - the bell and the Announcements page still ask for those). Until then such a one stayed 30 days, and
      // with nothing new the 5 newest showed under "Latest" (2026-10-28). One over several days that is still running is
      // under Today (its first day can be past).
      if (!dated.length) return;
      const popup = document.createElement('dialog');
      popup.className = 'leave-request-dialog login-announcements-dialog';
      popup.setAttribute('aria-labelledby', 'loginAnnouncementsTitle');
      popup.innerHTML = '<div class="leave-dialog-head"><div><small>COMPANY UPDATES</small><h3 id="loginAnnouncementsTitle">Announcements</h3></div><button type="button" class="leave-dialog-close" aria-label="Close announcements">×</button></div><div class="login-announcements-list"><p>Your updates for today and the days ahead.</p></div>';
      const container = popup.querySelector('.login-announcements-list');
      const split=document.createElement('div');split.className='login-announcements-split';container.before(split);split.append(container);
      const preview=document.createElement('section');preview.className='login-announcement-preview';preview.setAttribute('aria-label','Selected announcement');split.append(preview);
      // Phones (owner 2026-10-28, chose "One at a time"): one announcement at a time - a card with the banners' gradient
      // cover, "Today · 1 of 6" with a bar for each above it, Back / Acknowledge / Next pinned at the foot (or a swipe).
      // The list below is still built, hidden on phones: it holds the order. Computers keep it beside the announcement.
      const phoneView = window.matchMedia('(max-width: 700px)');
      const phoneOrder = [];
      const phone = {};
      function selectAnnouncement(item,dateText,button){
        container.querySelectorAll('button').forEach(entry=>entry.setAttribute('aria-pressed',String(entry===button)));
        const content=document.createElement('div');
        const title=document.createElement('h3');title.textContent=item.title || 'Announcement';
        const date=document.createElement('small');date.textContent=dateText;
        const message=document.createElement('p');message.textContent=item.content || 'No message provided.';
        const read=document.createElement('a');read.className='login-announcement-read';read.href='/announcements.html?announcement='+encodeURIComponent(item.id);read.textContent='Read full announcement →';
        message.className='login-announcement-excerpt';
        const attachment=document.createElement('div');attachment.className='login-announcement-attachment';
        // (its poll and Acknowledge here too, as in its own window - owner 2026-10-28: they were only on the Announcements page)
        const pollItem = { ...item, pollOptions: item.poll_options, pollOptionA: item.poll_option_a, pollOptionB: item.poll_option_b };
        const poll = item.id && pollItem.pollOptionA && pollItem.pollOptionB ? document.createElement('div') : null;
        if (poll) { poll.className = 'announcement-poll-vote'; poll.innerHTML = '<p class="announcement-poll-prompt">Have your say</p><div class="announcement-poll-choices">' + pollButtons(pollItem) + '</div><p class="announcement-poll-status" role="status"></p>'; }
        const ack = document.createElement('div'); ack.className = 'announcement-ack'; ack.dataset.state = 'loading'; ack.innerHTML = '<p class="announcement-ack-text">Checking…</p>';
        // (the type and day with the title: the phone's cover - on computers no box at all, login-announcements.css)
        const cover=document.createElement('div');cover.className='login-announcement-cover';cover.append(date,title);
        content.append(cover,message,attachment,...(poll ? [poll] : []),...(item.id ? [ack] : []),read);preview.replaceChildren(content);
        addAnnouncementAttachment(attachment,item.id);
        if (poll) wireAnnouncementPoll(poll, pollItem);
        if (item.id) wireAnnouncementAck(ack, item);
        phone.show?.(button, item.id ? ack : null);
      }
      // (an acknowledged one is marked in the list - also when it is acknowledged here)
      const markAcked = (entry, on) => {
        entry.querySelector('.login-announcement-acked')?.remove();
        if (on) { const mark = document.createElement('span'); mark.className = 'login-announcement-acked'; mark.textContent = '✓ Acknowledged'; entry.append(mark); }
      };
      const onAcked = (event) => { container.querySelectorAll('.login-announcement-select').forEach((entry) => { if (Number(entry.dataset.id) === Number(event.detail?.id)) markAcked(entry, event.detail.acknowledged); }); phone.paintBars?.(); };
      window.addEventListener('announcement-acknowledged', onAcked);
      // (a group with nothing in it is left out: only what is there shows)
      for (const group of [{title:'Today',entries:dated.filter(entry=>entry.day<=today)}, {title:'Upcoming',entries:dated.filter(entry=>entry.day>today)}].filter((group) => group.entries.length)) {
        const section = document.createElement('section'); section.className = 'login-announcements-group';
        const title = document.createElement('h4'); title.textContent = group.title + ' · ' + group.entries.length; section.append(title);
        if (!group.entries.length) { const empty=document.createElement('p'); empty.textContent='No '+group.title.toLowerCase()+' events or announcements.'; section.append(empty); }
        group.entries.sort((a,b)=>a.day.localeCompare(b.day)).forEach(({item,day}) => {
          const entry = document.createElement('button');entry.type='button';entry.className='login-announcement-select';entry.setAttribute('aria-pressed','false');entry.dataset.id=item.id;
          const heading = document.createElement('strong'); heading.textContent = item.title || 'Announcement';
          const date = document.createElement('small'); date.textContent = (item.event_date ? 'Event · ' : 'Announcement · ') + (item.event_end_date && String(item.event_end_date).slice(0,10) > day ? announcementRange(day, item.event_end_date, true) : new Date(day+'T12:00:00').toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric',year:'numeric'}));
          const message = document.createElement('p'); message.textContent = item.content || 'No message provided.';
          // (computers: a date tile and the kind as a badge - the row's date line is kept for the cover's chip)
          const shownDay = new Date(day+'T12:00:00');
          const tile = document.createElement('span'); tile.className = 'las-tile'; tile.setAttribute('aria-hidden', 'true');
          tile.innerHTML = '<b>' + shownDay.toLocaleDateString('en-US', { month: 'short' }).toUpperCase() + '</b><i>' + shownDay.getDate() + '</i>';
          const kind = document.createElement('em'); kind.className = 'las-kind'; kind.dataset.kind = item.event_date ? 'event' : 'announcement'; kind.textContent = item.event_date ? 'Event' : 'Announcement';
          entry.append(tile,heading,date,kind);markAcked(entry,acknowledged.has(Number(item.id)));entry.onclick=()=>selectAnnouncement(item,date.textContent,entry); section.append(entry);
          phoneOrder.push({ entry, group: group.title });
        });
        container.append(section);
      }
      // (the phone's parts: the group and "1 of 6" with a bar for each above the card; Back / Acknowledge / Next under it)
      const groupWords = {};
      const progress = document.createElement('div'); progress.className = 'login-announcements-progress';
      progress.innerHTML = '<div class="lap-line"><span class="lap-group"></span><span class="lap-count"></span></div><div class="lap-bars" aria-hidden="true">' + phoneOrder.map(() => '<i></i>').join('') + '</div>';
      popup.querySelector('.leave-dialog-head').after(progress);
      // (computers: what is in it, beside the title - "4 today · 1 upcoming")
      const summary = document.createElement('span'); summary.className = 'login-announcements-summary';
      summary.textContent = [[dated.filter(entry => entry.day <= today).length, 'today'], [dated.filter(entry => entry.day > today).length, 'upcoming']].filter(([count]) => count).map(([count, word]) => count + ' ' + word).join(' · ');
      popup.querySelector('.leave-dialog-head .leave-dialog-close').before(summary);
      const nav = document.createElement('div'); nav.className = 'login-announcements-nav';
      nav.innerHTML = '<span class="lan-count"></span><button type="button" class="lan-step" data-step="-1" aria-label="Previous announcement"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg></button><a class="lan-read" href="/announcements.html">Read full announcement →</a><div class="lan-ack"></div><button type="button" class="lan-step" data-step="1" aria-label="Next announcement"></button>';
      split.after(nav);
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
      let shownAt = -1;
      phone.paintBars = () => progress.querySelectorAll('.lap-bars i').forEach((bar, i) => {
        bar.toggleAttribute('data-on', i === shownAt); bar.toggleAttribute('data-seen', i < shownAt);
        bar.toggleAttribute('data-acked', !!phoneOrder[i].entry.querySelector('.login-announcement-acked'));
      });
      phone.show = (button, ack) => {
        const at = phoneOrder.findIndex((o) => o.entry === button);
        if (at < 0) return;
        const step = shownAt < 0 ? 0 : Math.sign(at - shownAt);
        shownAt = at;
        progress.querySelector('.lap-group').textContent = groupWords[phoneOrder[at].group] || phoneOrder[at].group;
        progress.querySelector('.lap-count').textContent = nav.querySelector('.lan-count').textContent = (at + 1) + ' of ' + phoneOrder.length;
        nav.querySelector('.lan-read').href = '/announcements.html?announcement=' + encodeURIComponent(phoneOrder[at].entry.dataset.id);
        phone.paintBars();
        const [back, next] = nav.querySelectorAll('.lan-step'), last = at === phoneOrder.length - 1;
        back.disabled = at === 0;
        next.dataset.step = last ? 'done' : '1';
        next.setAttribute('aria-label', last ? 'Done' : 'Next announcement');
        next.innerHTML = last ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>' : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>';
        // (Acknowledge is in the foot - on computers too since 2026-10-28, beside "Read full announcement")
        nav.querySelector('.lan-ack').replaceChildren(...(ack ? [ack] : []));
        split.scrollTop = 0; preview.scrollTop = 0;
        if (step && !reduceMotion.matches) preview.firstElementChild?.animate([{ opacity: 0, transform: `translateX(${step * (phoneView.matches ? 28 : 18)}px)` }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.22,.61,.36,1)' });
      };
      // (computers: the arrow keys move to the previous / next one)
      popup.addEventListener('keydown', (event) => {
        if (!['ArrowLeft', 'ArrowRight'].includes(event.key) || event.target.closest('input, textarea, select')) return;
        const target = phoneOrder[shownAt + (event.key === 'ArrowRight' ? 1 : -1)];
        if (!target) return;
        event.preventDefault();
        target.entry.click();
      });
      nav.addEventListener('click', (event) => {
        const step = event.target.closest('.lan-step');
        if (!step || step.disabled) return;
        if (step.dataset.step === 'done') { close(); return; }
        phoneOrder[shownAt + Number(step.dataset.step)]?.entry.click();
      });
      // (a swipe sideways on the card: left = next, right = back)
      let swipe = null;
      split.addEventListener('touchstart', (event) => { swipe = event.touches.length === 1 ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null; }, { passive: true });
      split.addEventListener('touchend', (event) => {
        const from = swipe; swipe = null;
        if (!from || !phoneView.matches) return;
        const t = event.changedTouches[0], dx = t.clientX - from.x, dy = t.clientY - from.y;
        if (Math.abs(dx) < 56 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
        phoneOrder[shownAt + (dx < 0 ? 1 : -1)]?.entry.click();
      });
      // (turned from a phone to a computer width or back: the chosen one drawn again, Acknowledge in its place)
      const onView = () => phoneOrder[shownAt]?.entry.click();
      phoneView.addEventListener('change', onView);
      // Phones: slide the sheet down to close it, in place of the x (owner 2026-10-28: "instead of x button on the pop-up on
      // the mobile do a slide down on it") - from the handle, the title row and the "1 of 6" line, or from the card while
      // it is at its top. Past 110px (or a quick flick) it closes, sliding on from where it was let go; less springs back.
      let pull = null;
      popup.addEventListener('touchstart', (event) => {
        pull = null;
        if (!phoneView.matches || event.touches.length !== 1 || popup.dataset.closing) return;
        if (event.target.closest('.login-announcements-nav, input, textarea, select')) return;
        if (split.contains(event.target) && split.scrollTop > 0) return;
        pull = { x: event.touches[0].clientX, y: event.touches[0].clientY, at: Date.now(), by: 0, on: false };
      }, { passive: true });
      popup.addEventListener('touchmove', (event) => {
        if (!pull) return;
        const dx = event.touches[0].clientX - pull.x, dy = event.touches[0].clientY - pull.y;
        if (!pull.on) {
          if (dy < 8 || Math.abs(dx) > dy) { if (dy < -4 || Math.abs(dx) > 10) pull = null; return; } // (a scroll up or a swipe sideways)
          pull.on = true;
          popup.getAnimations().forEach((animation) => animation.cancel());
          popup.style.transition = 'none';
        }
        event.preventDefault();
        pull.by = Math.max(0, dy);
        popup.style.transform = `translateY(${pull.by}px)`;
      }, { passive: false });
      const letGo = () => {
        const done = pull; pull = null;
        if (!done || !done.on) return;
        if (done.by > 110 || done.by / Math.max(1, Date.now() - done.at) > 0.65) { close(done.by); return; }
        popup.style.transition = 'transform .26s cubic-bezier(.2,.8,.2,1)';
        popup.style.transform = '';
        setTimeout(() => { if (!pull) popup.style.transition = ''; }, 280);
      };
      popup.addEventListener('touchend', letGo);
      popup.addEventListener('touchcancel', letGo);

      // (fromY: where a slide down was let go - the sheet slides on from there)
      const close = (fromY = 0) => {
        if (popup.dataset.closing) return;
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { popup.close(); return; }
        popup.dataset.closing = 'true';
        popup.getAnimations().forEach(animation=>animation.cancel());
        // (phones: the sheet slides down)
        popup.style.transition = ''; popup.style.transform = '';
        popup.animate(phoneView.matches ? [{transform:`translateY(${fromY}px)`},{transform:'translateY(100%)'}] : [{opacity:1,transform:'translateY(0) scale(1)'},{opacity:0,transform:'translateY(10px) scale(.97)'}],{duration:phoneView.matches ? 220 : 180,easing:'ease-in',fill:'forwards'}).finished.then(()=>popup.close());
      };
      popup.querySelector('.leave-dialog-close').onclick = () => close();
      popup.addEventListener('cancel', e => { e.preventDefault(); close(); });
      popup.addEventListener('close', () => { window.removeEventListener('announcement-acknowledged', onAcked); phoneView.removeEventListener('change', onView); popup.remove(); });
      document.body.append(popup); popup.showModal();
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        // (phones: the sheet slides up from the bottom)
        popup.animate(phoneView.matches ? [{transform:'translateY(100%)'},{transform:'translateY(0)'}] : [{opacity:0,transform:'translateY(18px) scale(.96)'},{opacity:1,transform:'translateY(0) scale(1)'}],{duration:phoneView.matches ? 340 : 300,easing:'cubic-bezier(.2,.8,.2,1)'});
      }
      container.querySelector('button')?.click();
    } catch (error) { /* Keep login usable if announcements are temporarily unavailable. */ }
  }
  showLoginAnnouncements();

  let currentAnnouncementId = null;
  let activeNotificationKey = null;
  const notificationDismissedStorageKey = 'hr-platform-dismissed-notification';
  const activeNotificationStorageKey = 'hr-platform-active-notification';
  const readNotificationsStorageKey = 'hr-platform-read-notifications-' + (storedUserIdentity?.role || 'guest') + '-' + employeeId;
  // "Clear all" hides the notifications on hand for this user (in this browser); newer ones still arrive.
  // Nothing is deleted on the server — notifications are built from the records themselves.
  const clearedNotificationsStorageKey = 'hr-platform-cleared-notifications-' + (storedUserIdentity?.role || 'guest') + '-' + employeeId;
  let notificationUndoKeys = null; // what the last "Clear all" hid, so the empty panel can offer Undo

  let notificationItems = [];

  function getClearedNotificationKeys() {
    try {
      const parsed = JSON.parse(localStorage.getItem(clearedNotificationsStorageKey) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveClearedNotificationKeys(keys) {
    const before = new Set(getClearedNotificationKeys()), all = withNotificationParts(keys).slice(-1000);
    try {
      localStorage.setItem(clearedNotificationsStorageKey, JSON.stringify(all));
    } catch {
      // Ignore storage errors.
    }
    sendNoticeMarks(all.filter((key) => !before.has(key)), 'cleared');
  }

  // Read and cleared notices on every device (owner, 2026-11-20 - Part 2: a notice read on the phone showed as new again
  // on the computer). This browser's lists above stay as they were (the bell reads them at once, and they work without
  // the server); what is added to them is also sent to the account's marks on the server (notifications.js
  // /api/notifications/marks), and the feed brings the account's marks back (mergeNoticeMarks). A developer account can
  // only view: the server refuses its marks, and they stay in its browser.
  let noticeMarksRefused = false; // (a developer account, or a server without marks: not asked again on this page)
  function sendNoticeMarks(keys, kind) {
    const list = Array.from(new Set(keys || [])).filter((key) => typeof key === 'string' && key && key.length <= 190).slice(0, 500);
    if (!list.length || signedOutPage || noticeMarksRefused) return Promise.resolve();
    return fetch('/api/notifications/marks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', keepalive: true, body: JSON.stringify({ kind, keys: list }) })
      .then((response) => { if (response.status === 403 || response.status === 404) noticeMarksRefused = true; })
      .catch(() => {});
  }
  // The feed's marks (what this account read and cleared, on any device) join this browser's lists; what this browser
  // knew and the server did not (read before Part 2, or a mark that did not get through) is sent now
  function mergeNoticeMarks(items, marks) {
    if (!marks || !Array.isArray(marks.read)) return; // (a server without marks: this browser's own lists only)
    const read = new Set(getReadNotificationKeys()), cleared = new Set(getClearedNotificationKeys());
    const serverRead = new Set(marks.read), serverCleared = new Set(Array.isArray(marks.cleared) ? marks.cleared : []);
    let readMore = false, clearedMore = false;
    serverRead.forEach((key) => { if (!read.has(key)) { read.add(key); readMore = true; } });
    serverCleared.forEach((key) => { if (!cleared.has(key)) { cleared.add(key); clearedMore = true; } });
    try {
      if (readMore) localStorage.setItem(readNotificationsStorageKey, JSON.stringify(Array.from(read)));
      if (clearedMore) localStorage.setItem(clearedNotificationsStorageKey, JSON.stringify(Array.from(cleared).slice(-1000)));
    } catch {
      // Ignore storage errors.
    }
    const onHand = new Set(items.flatMap((item) => [item.key, ...(Array.isArray(item.parts) ? item.parts : [])]).filter(Boolean));
    sendNoticeMarks([...onHand].filter((key) => read.has(key) && !serverRead.has(key)), 'read');
    sendNoticeMarks([...onHand].filter((key) => cleared.has(key) && !serverCleared.has(key)), 'cleared');
  }

  // One alert per thing (owner, 2026-11-20: "fix it only 1 time the notification if it is already done by the employee
  // or the admin"). A notice whose words change by themselves - a payslip saved again as days are counted, a
  // payroll's counts - comes with its lasting parts (notifications.js `parts`).
  // A notice read or cleared counts for its parts too, and a notice whose parts were all read (or cleared) counts read
  // (or cleared) under its new key, so it does not alert again; a new part (a final payslip, someone new waiting)
  // does. Notices read before this existed hand their parts on the first time they are loaded.
  function withNotificationParts(keys) {
    const all = new Set(keys);
    notificationItems.forEach((item) => { if (all.has(item.key) && Array.isArray(item.parts)) item.parts.forEach((part) => all.add(part)); });
    return Array.from(all);
  }
  function settleNotificationParts(items) {
    const read = new Set(getReadNotificationKeys()), cleared = new Set(getClearedNotificationKeys());
    let readMore = false, clearedMore = false;
    items.forEach((item) => {
      const parts = Array.isArray(item.parts) ? item.parts.filter(Boolean) : [];
      if (!parts.length) return;
      if (read.has(item.key)) parts.forEach((part) => { if (!read.has(part)) { read.add(part); readMore = true; } });
      else if (parts.every((part) => read.has(part))) { read.add(item.key); readMore = true; }
      if (cleared.has(item.key)) parts.forEach((part) => { if (!cleared.has(part)) { cleared.add(part); clearedMore = true; } });
      else if (parts.every((part) => cleared.has(part))) { cleared.add(item.key); clearedMore = true; }
    });
    try {
      if (readMore) localStorage.setItem(readNotificationsStorageKey, JSON.stringify(Array.from(read)));
      if (clearedMore) localStorage.setItem(clearedNotificationsStorageKey, JSON.stringify(Array.from(cleared).slice(-1000)));
    } catch {
      // Ignore storage errors.
    }
  }

  // Colour and icon per leave type for the leave history cards.
  function leaveTypeStyle(type) {
    const t = String(type || '').toLowerCase();
    const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
    // Leave Without Pay (owner 2026-11-09): slate, a coin crossed out
    if (t.includes('without pay')) return { accent: '#55657d', tint: '#eef1f6', icon: svg('<circle cx="12" cy="12" r="9"/><path d="M9.5 8.5h3.2a2.3 2.3 0 0 1 0 4.6H9.5V8.5Zm0 4.6v3.4M8 10.6h7.5"/><path d="m4.5 19.5 15-15"/>') };
    if (t.includes('sick')) return { accent: '#c4546e', tint: '#fdeef2', icon: svg('<path d="M12 21s-7-4.35-9.5-8.5C.9 9.6 2.6 5.5 6.5 5.5c2 0 3.5 1.2 5.5 3.3 2-2.1 3.5-3.3 5.5-3.3 3.9 0 5.6 4.1 4 7-2.5 4.15-9.5 8.5-9.5 8.5z"/>') };
    if (t.includes('vacation')) return { accent: '#17856d', tint: '#e8f7f1', icon: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>') };
    if (t.includes('half')) return { accent: '#a76a08', tint: '#fff5df', icon: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>') };
    if (t.includes('emergency')) return { accent: '#c2410c', tint: '#ffedd5', icon: svg('<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>') };
    if (t.includes('paternity') || t.includes('maternity')) return { accent: '#3b6dc4', tint: '#edf3ff', icon: svg('<circle cx="9" cy="7" r="4"/><path d="M3 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2"/><path d="M16 3.1a4 4 0 0 1 0 7.8M21 21v-2a4 4 0 0 0-3-3.9"/>') };
    // Service Incentive Leave: the yearly paid days off (owner 2026-10-28) - violet like its balance card, the star of the
    // admin's Leave credits
    if (t.includes('incentive')) return { accent: '#6a4fc8', tint: '#efeaff', icon: svg('<path d="M12 2 15 8.5 22 9.3l-5.2 4.8L18.2 21 12 17.6 5.8 21l1.4-6.9L2 9.3l7-.8Z"/>') };
    return { accent: '#7954c0', tint: '#f2ecff', icon: svg('<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>') };
  }

  // "2026-02-09 · 1:00 PM" for a Half Day, otherwise "start to end".
  function formatLeaveWhen(item) {
    if (String(item?.leave_type || '').toLowerCase() === 'half day') {
      const time = item.leave_time ? new Date('1970-01-01T' + String(item.leave_time).slice(0, 5) + ':00').toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '';
      return (item.start_date || '') + (time ? ' · ' + time : '');
    }
    return (item?.start_date || '') + (item?.end_date ? ' to ' + item.end_date : '');
  }

  function escapeHtml(value) {
    return String(value || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function readFileAsDataUrl(file) {
    if (!file) return Promise.resolve(null);

    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Unable to read file.'));
      reader.readAsDataURL(file);
    });
  }

  function getSidebarIconMarkup(label) {
    const normalized = label.trim().toLowerCase();

    if (normalized.includes('dashboard') || normalized.includes('overview')) {
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="nav-icon"><path d="M3 12l9-9 9 9" /><path d="M4 10v10h16V10" /></svg>';
    }

    if (normalized.includes('add employee')) {
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="nav-icon"><circle cx="9" cy="8" r="3.5" /><path d="M3.5 20c0-3 2.5-5.5 5.5-5.5s5.5 2.5 5.5 5.5" /><path d="M18 8v5" /><path d="M15.5 10.5h5" /></svg>';
    }

    if (normalized.includes('employees')) {
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="nav-icon"><circle cx="8.5" cy="9" r="3" /><path d="M2.5 19.5c0-2.9 2.24-5.2 6-5.2s6 2.3 6 5.2" /><circle cx="16.5" cy="9" r="2.4" /><path d="M14.2 14.7c2.3.4 3.8 2.2 3.8 4.8" /></svg>';
    }

    if (normalized.includes('time') || normalized.includes('attendance')) {
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="nav-icon"><circle cx="12" cy="12" r="8" /><path d="M12 8v4l3 2" /></svg>';
    }

    if (normalized.includes('announcement')) {
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="nav-icon"><path d="M3 9v6h3l6 4V5L6 9H3z" /><path d="M14 9a3 3 0 0 1 0 6" /><path d="M17 6a7 7 0 0 1 0 12" /></svg>';
    }

    if (normalized.includes('leave')) {
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="nav-icon"><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4" /><path d="M8 2v4" /><path d="M3 10h18" /></svg>';
    }

    if (normalized.includes('incident') || normalized.includes('report')) {
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="nav-icon"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6" /><path d="M12 11.5v3" /><circle cx="12" cy="17" r="0.6" fill="currentColor" stroke="none" /></svg>';
    }

    if (normalized.includes('payroll')) {
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="nav-icon"><rect x="2" y="4" width="20" height="16" rx="2" /><path d="M2 10h20" /><path d="M6 14h4" /></svg>';
    }

    if (normalized.includes('recovery')) {
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="nav-icon"><path d="M3 12a9 9 0 1 0 3-6.7" /><path d="M3 4v5h5" /><path d="M12 7v5l3 2" /></svg>';
    }

    if (normalized.includes('reset')) {
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="nav-icon"><path d="M21 12a9 9 0 1 1-3-6.7" /><path d="M21 3v6h-6" /></svg>';
    }

    if (normalized.includes('employee') || normalized.includes('profile') || normalized.includes('user')) {
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="nav-icon"><path d="M20 21a8 8 0 0 0-16 0" /><circle cx="12" cy="8" r="4" /></svg>';
    }

    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="nav-icon"><circle cx="12" cy="12" r="9" /></svg>';
  }

  document.querySelectorAll('.sidebar nav a').forEach((link) => {
    const href = link.getAttribute('href');
    if (!href) return;

    if (!link.querySelector('.nav-icon')) {
      const label = link.textContent.trim();
      link.insertAdjacentHTML('afterbegin', getSidebarIconMarkup(label));
    }

    const url = new URL(href, window.location.origin);
    const isCurrentPage = window.location.pathname === url.pathname;
    const hasHash = Boolean(url.hash);
    const matchesHash = !hasHash || window.location.hash === url.hash;

    if (isCurrentPage && matchesHash) {
      link.classList.add('active');
      link.setAttribute('aria-current', 'page');
    }

    link.addEventListener('click', (event) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (href.startsWith('#')) return;

      const rect = link.getBoundingClientRect();
      const size = Math.max(rect.width, rect.height) * 1.6;
      const originX = (typeof event.clientX === 'number' && event.clientX ? event.clientX : rect.left + rect.width / 2) - rect.left;
      const originY = (typeof event.clientY === 'number' && event.clientY ? event.clientY : rect.top + rect.height / 2) - rect.top;

      const ripple = document.createElement('span');
      ripple.className = 'nav-ripple';
      ripple.style.width = `${size}px`;
      ripple.style.height = `${size}px`;
      ripple.style.left = `${originX - size / 2}px`;
      ripple.style.top = `${originY - size / 2}px`;
      link.appendChild(ripple);
      ripple.addEventListener('animationend', () => ripple.remove());
      // The next page opens right away (no wait for the ripple).
    });
  });

  document.querySelectorAll('.sidebar').forEach((sidebar) => {
    if (sidebar.querySelector('.sidebar-decoration')) return;
    sidebar.insertAdjacentHTML('beforeend', `
      <div class="sidebar-divider" aria-hidden="true"></div>
      <div class="sidebar-decoration" aria-hidden="true">
        <svg viewBox="0 0 300 160" preserveAspectRatio="none">
          <path d="M0 70 C 50 20, 100 100, 160 65 C 210 35, 250 10, 300 30 L 300 160 L 0 160 Z" fill="url(#waveA)" />
          <path d="M-5 71 C 48 20, 100 101, 160 66 C 210 36, 250 11, 305 31" fill="none" stroke="#a5d8ff" stroke-width="2" stroke-linecap="round" opacity="0.75" />
          <path d="M0 110 C 60 130, 100 90, 170 100 C 230 108, 260 70, 300 85 L 300 160 L 0 160 Z" fill="url(#waveB)" />
          <defs>
            <linearGradient id="waveA" x1="0" y1="0" x2="1" y2="0.4">
              <stop offset="0" stop-color="#1e5f8f" stop-opacity="0.65" />
              <stop offset="1" stop-color="#2f7fb8" stop-opacity="0.45" />
            </linearGradient>
            <linearGradient id="waveB" x1="0" y1="0" x2="1" y2="0.2">
              <stop offset="0" stop-color="#2563eb" stop-opacity="0.95" />
              <stop offset="1" stop-color="#4338ca" stop-opacity="0.95" />
            </linearGradient>
          </defs>
        </svg>
      </div>
    `);
  });

  // The version at the bottom of the menu (owner, 2026-10-27: "can we put current version in the bottom here"): the same
  // line the sign-in page shows under Sign in, filled by /version.js (#appVersion; nothing shows without git or a version
  // tag). The sidebar's own text colour (--sb-ink, light and dark), quieter.
  const versionSidebar = document.querySelector('.sidebar');
  if (versionSidebar && !document.getElementById('appVersion')) {
    versionSidebar.insertAdjacentHTML('beforeend', '<p class="sidebar-version" id="appVersion" hidden style="margin:auto 0 0;padding:12px 8px 0;font-size:11px;letter-spacing:.02em;color:var(--sb-ink,#9fb0c8);opacity:.7"></p>');
    const versionScript = document.createElement('script');
    versionScript.src = '/version.js';
    document.head.append(versionScript);
  }

  const topbarSearchInput = document.getElementById('topbarSearch');
  if (topbarSearchInput) {
    const resultsBox = document.getElementById('topbarSearchResults');
    const searchWrap = topbarSearchInput.closest('.topbar-search');
    const searchToggle = document.getElementById('topbarSearchToggle');
    let allEmployees = null;
    let activeIndex = -1;
    let debounceTimer = null;

    const expandSearch = () => {
      searchWrap.classList.add('is-expanded');
      requestAnimationFrame(() => topbarSearchInput.focus());
    };
    const collapseSearchIfEmpty = () => {
      if (!topbarSearchInput.value.trim()) searchWrap.classList.remove('is-expanded');
    };
    if (searchToggle) searchToggle.addEventListener('click', expandSearch);

    const escapeSearchTerm = (str) => String(str ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    const closeResults = () => { resultsBox.hidden = true; resultsBox.innerHTML = ''; activeIndex = -1; };

    const updateActive = (items) => {
      items.forEach((item, i) => item.classList.toggle('is-active', i === activeIndex));
      if (items[activeIndex]) items[activeIndex].scrollIntoView({ block: 'nearest' });
    };

    const renderResults = (matches, query) => {
      if (!matches.length) {
        resultsBox.innerHTML = `<div class="topbar-search-empty">No employees match "${escapeSearchTerm(query)}"</div>`;
        resultsBox.hidden = false;
        return;
      }
      resultsBox.innerHTML = matches.slice(0, 6).map((emp) => {
        const initials = (emp.full_name || emp.username || '?').trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
        return `
          <a href="/admin-employees.html?focus=${encodeURIComponent(emp.id)}" class="topbar-search-item">
            <span class="topbar-search-avatar">${escapeSearchTerm(initials)}</span>
            <span>
              <span class="topbar-search-name">${escapeSearchTerm(emp.full_name || emp.username)}</span><br>
              <span class="topbar-search-email">${escapeSearchTerm(emp.email || '')}</span>
            </span>
          </a>
        `;
      }).join('');
      resultsBox.hidden = false;
      activeIndex = -1;
    };

    const fetchEmployees = async () => {
      if (allEmployees) return allEmployees;
      try {
        const res = await fetch('/api/employees');
        allEmployees = res.ok ? await res.json() : [];
      } catch (error) {
        allEmployees = [];
      }
      return Array.isArray(allEmployees) ? allEmployees : [];
    };

    topbarSearchInput.addEventListener('input', (event) => {
      const query = event.target.value.trim().toLowerCase();
      clearTimeout(debounceTimer);
      if (!query) { closeResults(); return; }
      debounceTimer = setTimeout(async () => {
        const employees = await fetchEmployees();
        const matches = employees.filter((emp) =>
          (emp.full_name || '').toLowerCase().includes(query) || (emp.email || '').toLowerCase().includes(query)
        );
        renderResults(matches, query);
      }, 150);
    });

    topbarSearchInput.addEventListener('keydown', (event) => {
      const items = Array.from(resultsBox.querySelectorAll('.topbar-search-item'));
      if (!items.length) return;
      if (event.key === 'ArrowDown') { event.preventDefault(); activeIndex = Math.min(activeIndex + 1, items.length - 1); updateActive(items); }
      else if (event.key === 'ArrowUp') { event.preventDefault(); activeIndex = Math.max(activeIndex - 1, 0); updateActive(items); }
      else if (event.key === 'Enter') { const target = items[activeIndex] || items[0]; if (target) { event.preventDefault(); target.click(); } }
      else if (event.key === 'Escape') { closeResults(); topbarSearchInput.blur(); collapseSearchIfEmpty(); }
    });

    document.addEventListener('click', (event) => {
      if (!event.target.closest('.topbar-search')) {
        closeResults();
        collapseSearchIfEmpty();
      }
    });
  }

  const leaveTabs = document.querySelectorAll('.leave-tab');
  const leavePanels = document.querySelectorAll('.leave-tab-panel');
  const leavePanelTitle = document.getElementById('leavePanelTitle');
  const leaveHistoryList = document.getElementById('leaveHistoryList');
  const leaveHistoryDetail = document.getElementById('leaveHistoryDetail');

  function setActiveLeaveTab(target) {
    leaveTabs.forEach((tab) => {
      const isActive = tab.getAttribute('data-leave-tab') === target;
      tab.classList.toggle('is-active', isActive);
    });

    leavePanels.forEach((panel) => {
      const isActive = panel.getAttribute('data-leave-panel') === target;
      panel.classList.toggle('is-active', isActive);
    });

    if (leavePanelTitle) {
      const label = target === 'history'
        ? 'Leave History'
        : target === 'totals'
          ? 'Leave Totals'
          : 'Leave Requests';
      leavePanelTitle.textContent = label;
    }

    if (target === 'history' && leaveHistoryList) {
      loadEmployeeLeaveHistory();
    }
  }

  // Fallback sync: if small history cards are present, extract times and update the summary
  function syncTimeSummaryFromCards() {
    try {
      const container = document.getElementById('timeInOutHistoryList');
      if (!container) return;
      const cards = Array.from(container.querySelectorAll('.announcement-card'));
      let inTime = null;
      let outTime = null;
      cards.forEach((c) => {
        const title = (c.querySelector('strong')?.textContent || '').toLowerCase();
        const p = (c.querySelector('p')?.textContent || '');
        const m = p.match(/(\d{1,2}:\d{2}\s*[AP]M)/i);
        if (m) {
          if (title.includes('in')) inTime = m[1];
          if (title.includes('out')) outTime = m[1];
        }
      });

      const summaryItems = Array.from(document.querySelectorAll('.hero-profile-grid .hero-profile-item'));
      if (summaryItems.length >= 2) {
        const inNode = summaryItems[0].querySelector('strong');
        const outNode = summaryItems[1].querySelector('strong');
        if (inNode && inTime) inNode.textContent = inTime;
        if (outNode && outTime) outNode.textContent = outTime;
      }
    } catch (e) {
      // ignore
    }
  }

  setTimeout(syncTimeSummaryFromCards, 400);
  window.addEventListener('attendance-entry-saved', () => setTimeout(syncTimeSummaryFromCards, 200));

  // "Sep 22, 2026 · 11:45 AM" for a stored timestamp, or '' when there is none
  function formatLeaveStamp(value) {
    const d = value ? new Date(value) : null;
    if (!d || Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) + ' · ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  }

  // The admin's note on a decision ("why it was approved / rejected"), shown in both leave detail views.
  // prefix: 'ld' on the Leave Requests page, 'dsv' in the dashboard sheet.
  // The detail header follows the request's status: amber clock (pending), green check (approved), red cross (rejected)
  // A leave's status as its tone: pending, approved, rejected, or cancelled (owner, 2026-11-09: an approved leave the
  // admin took back - slate grey, its own tab; leave-cancelled.css). Anything else counts as pending.
  function leaveToneOf(status) {
    const s = String(status || 'Pending').trim().toLowerCase();
    return s === 'approved' || s === 'rejected' || s === 'cancelled' ? s : 'pending';
  }
  function leaveStatusVisual(tone) {
    const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/>${d}</svg>`;
    if (tone === 'approved') return { accent: '#17856d', tint: '#e8f7f1', icon: svg('<path d="M8 12.5l2.7 2.7L16.2 9.5"/>') };
    if (tone === 'rejected') return { accent: '#c4546e', tint: '#fdeef2', icon: svg('<path d="M15 9l-6 6M9 9l6 6"/>') };
    if (tone === 'cancelled') return { accent: '#5d6a7d', tint: '#eef1f5', icon: svg('<path d="M6.6 17.4 17.4 6.6"/>') };
    return { accent: '#a76a08', tint: '#fff5df', icon: svg('<path d="M12 7v5l3 2"/>') };
  }

  function leaveVerdictHtml(item, prefix) {
    const tone = leaveToneOf(item.status);
    // (a cancelled leave: the admin's reason for cancelling, and when)
    const cancelled = tone === 'cancelled';
    const note = String((cancelled ? item.cancel_note : item.admin_message) || '').trim();
    const when = formatLeaveStamp(cancelled ? item.cancelled_at : item.decided_at);
    const title = tone === 'approved' ? 'Why it was approved' : tone === 'rejected' ? 'Why it was rejected' : cancelled ? 'Why it was cancelled' : 'Admin’s reply';
    const meta = tone === 'pending' ? 'No reply yet' : cancelled ? 'Cancelled by your admin' + (when ? ' · ' + when : '') : (tone === 'approved' ? 'Approved' : 'Rejected') + ' by your admin' + (when ? ' · ' + when : '');
    const icon = tone === 'approved' ? '✓' : tone === 'rejected' || cancelled ? '✕' : '…';
    const text = note || (tone === 'pending'
      ? 'The admin can add a note when they approve or reject this request.'
      : 'The admin didn’t add a note for this decision.');
    return `<section class="${prefix}-verdict is-${tone}" aria-label="${escapeHtml(title)}">
        <div class="${prefix}-verdict-head"><span class="${prefix}-verdict-icon" aria-hidden="true">${icon}</span><div><h4>${escapeHtml(title)}</h4><small>${escapeHtml(meta)}</small></div></div>
        <p class="${note ? '' : 'is-muted'}">${escapeHtml(text)}</p>
      </section>`;
  }

  function renderLeaveHistoryDetail(item) {
    if (!leaveHistoryDetail) return;
    // The main content is its own layer (z-index 1), so an overlay inside it can never cover the fixed sidebar:
    // move the details overlay to <body>, like the announcement details
    if (leaveHistoryDetail.parentElement !== document.body) document.body.append(leaveHistoryDetail);

    if (!item) {
      leaveHistoryDetail.hidden = true;
      leaveHistoryDetail.innerHTML = '';
      return;
    }

    const status = item.status || 'Pending';
    const tone = leaveToneOf(status);
    const type = leaveTypeStyle(item.leave_type);
    const halfDay = String(item.leave_type || '').toLowerCase() === 'half day';
    const longDate = (value) => {
      if (!value) return '—';
      const d = new Date(String(value).slice(0, 10) + 'T12:00:00');
      return Number.isNaN(d.getTime()) ? escapeHtml(value) : d.toLocaleDateString('en-US', { weekday: 'short', month: 'long', day: 'numeric', year: 'numeric' });
    };
    const time = item.leave_time ? new Date('1970-01-01T' + String(item.leave_time).slice(0, 5) + ':00').toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : 'Not specified';
    const days = item.start_date && item.end_date ? Math.max(1, Math.round((new Date(item.end_date) - new Date(item.start_date)) / 86400000) + 1) : 1;
    const submitted = item.created_at ? new Date(item.created_at) : null;
    const submittedText = submitted && !Number.isNaN(submitted.getTime())
      ? submitted.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) + ' · ' + submitted.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
      : 'Not available';
    const tiles = halfDay
      ? [['Date', longDate(item.start_date)], ['Time', escapeHtml(time)], ['Duration', 'Half day']]
      : [['Start', longDate(item.start_date)], ['End', longDate(item.end_date)], ['Duration', days + ' day' + (days === 1 ? '' : 's')]];
    const decided = tone !== 'pending';
    const steps = [
      { label: 'Submitted', note: submittedText, state: 'done' },
      { label: 'Under review', note: formatLeaveStamp(item.reviewed_at) || (decided ? 'Reviewed by admin' : 'Waiting for admin'), state: decided || item.reviewed_at ? 'done' : 'current' },
      { label: tone === 'rejected' ? 'Rejected' : 'Approved', note: formatLeaveStamp(item.decided_at) || (decided ? (tone === 'rejected' ? 'Request declined' : 'Enjoy your time off') : 'Pending decision'), state: decided ? 'done ' + tone : item.reviewed_at ? 'current' : 'upcoming' }
    ];
    // (a cancelled leave: Submitted -> Under review -> Approved -> Cancelled)
    if (tone === 'cancelled') steps.splice(2, 1, { label: 'Approved', note: formatLeaveStamp(item.decided_at) || 'Approved by admin', state: 'done approved' }, { label: 'Cancelled', note: formatLeaveStamp(item.cancelled_at) || 'Cancelled by admin', state: 'done cancelled' });
    const nextNote = tone === 'pending'
      ? 'Your admin will review this request. You’ll get a notification when it’s decided.'
      : tone === 'cancelled' ? 'Your admin cancelled this leave after approving it. Its days are back in your leave credits.'
      : tone === 'approved' ? 'Your admin approved this leave.' : 'This request was declined. You can file a new request anytime.';

    // Files attached to this request (request-files.js). While HR has not decided, one more can still be added here.
    const files = window.RequestFiles || null, fileKind = 'leave', fileRef = item.id;
    const attached = files ? files.list(fileKind, fileRef) : [];
    const canAttach = !!files && tone === 'pending' && attached.length < files.limits().maxFiles;
    const filesBlock = attached.length || canAttach ? `
            <section class="ld-block ld-files">
              <h4>Attachments</h4>
              ${files.html(fileKind, fileRef)}${canAttach ? `<label class="ld-file-add"><input type="file" data-ld-file accept=".jpg,.jpeg,.png,.webp,.pdf,.doc,.docx,.txt,image/jpeg,image/png,image/webp,application/pdf" /><span aria-hidden="true">${files.icon.clip}</span><b>${attached.length ? 'Add another file' : 'Add a file'}</b></label><p class="ld-file-note" role="status" hidden></p>` : ''}
            </section>` : '';

    const alreadyOpen = !leaveHistoryDetail.hidden && leaveHistoryDetail.dataset.leaveId === String(item.id);
    const handoff = document.documentElement.classList.contains('leave-sheet-handoff');
    const arriving = handoff && !alreadyOpen && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    leaveHistoryDetail.hidden = false;
    leaveHistoryDetail.dataset.leaveId = String(item.id);
    const detailHtml = `
      <div class="ld-overlay${alreadyOpen || handoff ? ' is-static' : ''}" role="dialog" aria-modal="true" aria-labelledby="leaveDetailTitle">
        <div class="ld-card" data-tone="${tone}" style="--ld-accent:${leaveStatusVisual(tone).accent};--ld-tint:${leaveStatusVisual(tone).tint}">
          <header class="ld-head">
            <span class="ld-icon" aria-hidden="true">${leaveStatusVisual(tone).icon}</span>
            <div class="ld-head-text">
              <span class="ld-eyebrow">Leave request</span>
              <h3 id="leaveDetailTitle">${escapeHtml(item.leave_type || 'Leave')}</h3>
            </div>
            <span class="ld-status ld-status-${tone}">${escapeHtml(status)}</span>
            <button id="closeLeaveHistoryDetail" class="ld-close" type="button" aria-label="Close leave details">×</button>
          </header>
          <div class="ld-body">
            <ol class="ld-steps" aria-label="Request progress">
              ${steps.map((step) => `<li class="ld-step ${step.state}"><span class="ld-step-dot" aria-hidden="true"></span><strong>${step.label}</strong><small>${escapeHtml(step.note)}</small></li>`).join('')}
            </ol>
            ${leaveVerdictHtml(item, 'ld')}
            <dl class="ld-tiles">
              ${tiles.map(([label, value]) => `<div class="ld-tile"><dt>${label}</dt><dd>${value}</dd></div>`).join('')}
            </dl>
            <section class="ld-block">
              <h4>Reason</h4>
              <p>${escapeHtml(item.reason || 'No reason provided for this leave request.')}</p>
            </section>${filesBlock}
          </div>
        </div>
      </div>
    `;
    // Same request, same content (the live data arriving after the dashboard's saved copy): keep what is on screen
    if (alreadyOpen && leaveHistoryDetail._detailHtml === detailHtml) return;
    leaveHistoryDetail._detailHtml = detailHtml;
    leaveHistoryDetail.innerHTML = detailHtml;
    // Arriving from the dashboard sheet: the content slides in from the right, the admin's note glows once
    if (handoff) document.documentElement.classList.add('leave-sheet-shown'); // the real sheet replaces the placeholder
    if (arriving) {
      leaveHistoryDetail.querySelector('.ld-overlay')?.classList.add('is-arriving');
      // The sheet grows from the dashboard sheet's height to its own (it has the admin's note too)
      const card = leaveHistoryDetail.querySelector('.ld-card');
      const from = Number(item.__sheetTop);
      if (card && Number.isFinite(from)) {
        const shift = from - card.getBoundingClientRect().top;
        if (Math.abs(shift) > 2) card.animate([{ transform: `translateY(${shift}px)` }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' });
      }
    }

    const overlay = leaveHistoryDetail.querySelector('.ld-overlay');
    const closeDetail = (options = {}) => {
      const finish = () => {
        document.removeEventListener('keydown', onKey);
        leaveHistoryDetail.hidden = true;
        leaveHistoryDetail.innerHTML = '';
        leaveHistoryDetail._detailHtml = '';
        delete leaveHistoryDetail.dataset.leaveId;
        document.documentElement.classList.remove('leave-sheet-handoff');
        if (leaveHistoryList) {
          leaveHistoryList.querySelectorAll('[data-leave-id]').forEach((button) => button.classList.remove('is-selected'));
        }
        const params = new URLSearchParams(window.location.search);
        params.delete('message');
        const newUrl = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', newUrl);
      };
      if (options.swiped || !overlay || overlay.classList.contains('is-closing') || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { finish(); return; }
      overlay.classList.remove('is-static');
      overlay.classList.add('is-closing');
      setTimeout(finish, 200);
    };
    const onKey = (event) => { if (event.key === 'Escape') closeDetail(); };
    // (the sheet is drawn again when its request changed while open: the earlier Escape handler goes, one stays)
    if (leaveHistoryDetail._onKey) document.removeEventListener('keydown', leaveHistoryDetail._onKey);
    leaveHistoryDetail._onKey = onKey;
    document.addEventListener('keydown', onKey);
    const card = leaveHistoryDetail.querySelector('.ld-card');
    if (card) attachSheetSwipe(card, closeDetail);
    overlay?.addEventListener('click', (event) => { if (event.target === overlay) closeDetail(); });
    leaveHistoryDetail.querySelectorAll('#closeLeaveHistoryDetail, [data-ld-close]').forEach((button) => button.addEventListener('click', closeDetail));
    leaveHistoryDetail.querySelector('#closeLeaveHistoryDetail')?.focus({ preventScroll: true });
    // "Add a file": checked, sent, and the sheet is drawn again with it (request-files-loaded, below)
    leaveHistoryDetail.querySelector('[data-ld-file]')?.addEventListener('change', async (event) => {
      const input = event.target, file = input.files && input.files[0];
      const say = (text) => { const note = leaveHistoryDetail.querySelector('.ld-file-note'); if (note) { note.textContent = text; note.hidden = !text; } };
      if (!file || !files) return;
      const wrong = files.problem(file);
      input.value = '';
      if (wrong) { say(wrong); return; }
      const label = input.closest('.ld-file-add'), word = label?.querySelector('b'), before = word ? word.textContent : '';
      label?.classList.add('is-busy'); if (word) word.textContent = 'Attaching…'; say('');
      const out = await files.upload(fileKind, fileRef, [file]);
      if (label?.isConnected) { label.classList.remove('is-busy'); if (word) word.textContent = before; }
      if (out.failed.length) say('Not attached: ' + out.failed[0] + '.');
    });
  }

  // Leave history is split into Pending / Approved / Rejected tabs.
  let leaveHistoryItems = [];
  let leaveHistoryFilter = 'pending';
  let leaveHistoryLinkApplied = false;
  const leaveHistoryTone = (item) => leaveToneOf(item.status);

  function renderLeaveHistoryTabs(items) {
    const host = document.getElementById('leaveHistoryTabs');
    if (!host) return;
    const counts = { pending: 0, approved: 0, rejected: 0, cancelled: 0 };
    items.forEach((item) => { counts[leaveHistoryTone(item)] += 1; });
    // (a Cancelled tab only when there is a cancelled leave - an approved one the admin took back, 2026-11-09)
    const tabs = [['pending', 'Pending'], ['approved', 'Approved'], ['rejected', 'Rejected']];
    if (counts.cancelled || leaveHistoryFilter === 'cancelled') tabs.push(['cancelled', 'Cancelled']);
    host.innerHTML = '<span class="lh-glider" aria-hidden="true"></span>' + tabs.map(([key, label]) => `
      <button type="button" role="tab" class="lh-tab lh-tab-${key}" data-lh-filter="${key}" aria-selected="${key === leaveHistoryFilter}" tabindex="${key === leaveHistoryFilter ? 0 : -1}">
        <span class="lh-tab-dot" aria-hidden="true"></span>${label}<span class="lh-tab-count">${counts[key]}</span>
      </button>`).join('');
    host.dataset.active = leaveHistoryFilter;
    const heading = document.querySelector('.leave-history-heading');
    if (heading) heading.dataset.total = items.length + (items.length === 1 ? ' request' : ' requests');
    placeLeaveHistoryGlider();
  }

  // Phones: the highlight behind the selected status tab; with `from` (the old tab's box) it slides across
  function placeLeaveHistoryGlider(from) {
    const host = document.getElementById('leaveHistoryTabs');
    const glider = host?.querySelector('.lh-glider');
    const active = host?.querySelector('.lh-tab[aria-selected="true"]');
    if (!glider || !active || !active.offsetWidth) return;
    const place = (box) => { glider.style.width = box.width + 'px'; glider.style.transform = 'translateX(' + box.left + 'px)'; };
    const to = { left: active.offsetLeft, width: active.offsetWidth };
    glider.style.transition = 'none';
    place(from || to);
    glider.classList.add('is-placed');
    if (!from || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    void glider.offsetWidth;
    glider.style.transition = '';
    place(to);
  }

  function renderEmployeeLeaveHistory(selectedLeaveId) {
    const items = leaveHistoryItems;
    renderLeaveHistoryTabs(items);
      const visible = items.filter((item) => leaveHistoryTone(item) === leaveHistoryFilter);
      leaveHistoryList.innerHTML = visible.length === 0
        ? `<div class="lh-empty"><span aria-hidden="true">✓</span><strong>${items.length ? 'No ' + leaveHistoryFilter + ' requests' : 'No leave requests yet'}</strong><p>${items.length ? 'Requests with this status will appear here.' : 'Requests you file will appear here with their status.'}</p></div>`
        : visible.map((item) => {
            const isSelected = selectedLeaveId && String(item.id) === selectedLeaveId;
            const status = item.status || 'Pending';
            const tone = leaveToneOf(status);
            // (a cancelled leave: the admin's reason for cancelling instead of the approval's note)
            const replyWord = tone === 'cancelled' ? 'Why cancelled' : '';
            const reply = tone === 'cancelled' ? item.cancel_note : item.admin_message;
            // The card follows the request's status (red ✕ rejected, green ✓ approved, amber clock pending), like the detail sheet
            const type = leaveStatusVisual(tone);
            const halfDay = String(item.leave_type || '').toLowerCase() === 'half day';
            const days = item.start_date && item.end_date
              ? Math.max(1, Math.round((new Date(item.end_date) - new Date(item.start_date)) / 86400000) + 1) : 1;
            const filed = item.created_at ? new Date(item.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '';
            const niceDay = (value) => { const d = new Date(String(value || '').slice(0, 10) + 'T12:00:00'); return Number.isNaN(d.getTime()) ? null : d; };
            const startDay = niceDay(item.start_date), endDay = niceDay(item.end_date) || startDay;
            const md = (d) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
            let when = formatLeaveWhen(item);
            if (startDay && (halfDay || !endDay || endDay <= startDay)) when = startDay.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
            else if (startDay) when = md(startDay) + ' – ' + (startDay.getMonth() === endDay.getMonth() && startDay.getFullYear() === endDay.getFullYear() ? endDay.getDate() : md(endDay)) + ', ' + endDay.getFullYear();
            // phones (owner 2026-10-27, "like this design" - My overtime's cards; filings-cards-phone.css): a date tile with the day
            // of the week (no date line under the type since 2026-10-27, owner: "removed the first picture"), the type, one line
            // (the days, when it was filed, its files), the reason and the admin's note as quotes
            const filedShort = item.created_at ? new Date(item.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '';
            const fileCount = window.RequestFiles ? window.RequestFiles.list('leave', item.id).length : 0;
            const span = halfDay ? 'Half day' : days + ' day' + (days === 1 ? '' : 's');
            const phone = `<span class="fc-date" aria-hidden="true"><small>${startDay ? startDay.toLocaleDateString('en-US', { month: 'short' }) : ''}</small><b>${startDay ? startDay.getDate() : '—'}</b><i>${startDay ? startDay.toLocaleDateString('en-US', { weekday: 'short' }) : ''}</i></span>`
              + `<strong class="fc-title">${escapeHtml(item.leave_type || 'Leave')}</strong>`
              + `<span class="fc-line"><b>${escapeHtml(span)}</b>${filedShort ? ` · Filed <b>${escapeHtml(filedShort)}</b>` : ''}${fileCount ? ` · <b>${fileCount} file${fileCount === 1 ? '' : 's'}</b>` : ''}</span>`
              + `<span class="fc-quote"><b>Reason</b>${escapeHtml(item.reason || 'No reason provided')}</span>`
              + (reply ? `<span class="fc-quote"><b>${replyWord || 'Admin\'s note'}</b>${escapeHtml(reply)}</span>` : '');
            return `
              <button type="button" class="leave-history-card ${isSelected ? 'is-selected' : ''}" data-leave-id="${item.id}" data-tone="${tone}" style="--lh-accent:${type.accent};--lh-tint:${type.tint}">
                <span class="lh-icon" aria-hidden="true">${type.icon}</span>${phone}
                <span class="lh-body">
                  <span class="lh-top">
                    <strong class="lh-title">${escapeHtml(item.leave_type || 'Leave')}</strong>
                    <span class="lh-status lh-status-${tone}">${escapeHtml(status)}</span>
                  </span>
                  <span class="lh-chips">
                    <span class="lh-chip"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"></rect><path d="M16 2v4"></path><path d="M8 2v4"></path><path d="M3 10h18"></path></svg>${escapeHtml(when)}</span>
                    <span class="lh-chip lh-chip-soft">${halfDay ? 'Half day' : days + ' day' + (days === 1 ? '' : 's')}</span>
                    ${window.RequestFiles ? window.RequestFiles.chip('leave', item.id) : ''}
                  </span>
                  <span class="lh-reason"><span class="lh-label">Reason</span>${escapeHtml(item.reason || 'No reason provided')}</span>
                  ${reply ? `<span class="lh-reply"><span class="lh-label">${replyWord || 'Admin reply'}</span>${escapeHtml(reply)}</span>` : ''}
                  <span class="lh-foot"><span>${filed ? 'Filed ' + escapeHtml(filed) : ''}</span><span class="lh-more">View details <span aria-hidden="true">→</span></span></span>
                </span>
              </button>
            `;
          }).join('');

      leaveHistoryList.querySelectorAll('[data-leave-id]').forEach((button) => {
        button.addEventListener('click', () => {
          const item = items.find((entry) => String(entry.id) === String(button.getAttribute('data-leave-id')));
          if (!item) return;

          leaveHistoryList.querySelectorAll('[data-leave-id]').forEach((entry) => {
            entry.classList.toggle('is-selected', entry === button);
          });

          const paramsToUpdate = new URLSearchParams(window.location.search);
          paramsToUpdate.set('tab', 'history');
          paramsToUpdate.set('message', `leave-${item.id}`);
          const nextUrl = `${window.location.pathname}?${paramsToUpdate.toString()}${window.location.hash}`;
          window.history.replaceState({}, '', nextUrl);
          renderLeaveHistoryDetail(item);
        });
      });
  }

  document.getElementById('leaveHistoryTabs')?.addEventListener('click', (event) => {
    const tab = event.target.closest('[data-lh-filter]');
    if (!tab || tab.dataset.lhFilter === leaveHistoryFilter) return;
    const order = [...tab.parentElement.querySelectorAll('[data-lh-filter]')].map((each) => each.dataset.lhFilter);
    const direction = order.indexOf(tab.dataset.lhFilter) > order.indexOf(leaveHistoryFilter) ? 1 : -1;
    const oldTab = tab.parentElement.querySelector('.lh-tab[aria-selected="true"]');
    const from = oldTab ? { left: oldTab.offsetLeft, width: oldTab.offsetWidth } : null;
    leaveHistoryFilter = tab.dataset.lhFilter;
    const selectedKey = new URLSearchParams(window.location.search).get('message') || '';
    renderEmployeeLeaveHistory(selectedKey.startsWith('leave-') ? selectedKey.replace('leave-', '') : null);
    placeLeaveHistoryGlider(from);
    document.querySelector(`#leaveHistoryTabs [data-lh-filter="${leaveHistoryFilter}"]`)?.focus({ preventScroll: true });
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      [...leaveHistoryList.children].forEach((card, i) => card.animate(
        [{ opacity: 0, transform: `translateX(${direction * 22}px)` }, { opacity: 1, transform: 'none' }],
        { duration: 300, delay: Math.min(i * 45, 225), easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' }));
    }
  });
  // The history panel can start hidden (phone section switcher): place the glider once it has a size
  document.addEventListener('click', (event) => { if (event.target.closest('[data-mobile-leave]')) setTimeout(() => placeLeaveHistoryGlider(), 60); });
  window.addEventListener('resize', () => placeLeaveHistoryGlider());
  document.getElementById('leaveHistoryTabs')?.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    // (the tabs on show: three, or four with Cancelled)
    const order = [...event.currentTarget.querySelectorAll('[data-lh-filter]')].map((each) => each.dataset.lhFilter);
    const next = order[(order.indexOf(leaveHistoryFilter) + (event.key === 'ArrowRight' ? 1 : order.length - 1)) % order.length];
    document.querySelector(`#leaveHistoryTabs [data-lh-filter="${next}"]`)?.click();
  });

  // A file was attached to a request (request-files.js): the cards' "2 files" and the open request follow
  document.addEventListener('request-files-loaded', () => {
    if (!leaveHistoryList || !leaveHistoryItems.length) return;
    const key = new URLSearchParams(window.location.search).get('message') || '';
    renderEmployeeLeaveHistory(key.startsWith('leave-') ? key.replace('leave-', '') : null);
    const open = leaveHistoryDetail && !leaveHistoryDetail.hidden ? leaveHistoryItems.find((entry) => String(entry.id) === leaveHistoryDetail.dataset.leaveId) : null;
    if (open) renderLeaveHistoryDetail(open);
  });

  // Calls that arrive while a load is running share it (opening on ?tab=history used to load — and
  // rebuild the open request's sheet — twice)
  let leaveHistoryLoading = null;
  // The Leave page's balance cards: days left of each allowance, "13 of 15 left" (owner 2026-10-28: they showed the
  // allowance only). Drawn once both the allowances and the requests are in, and again when either changes: a decision
  // reaches the history below; the admin's edit of the leave credits comes as current-user-updated.
  let leaveCreditsUser = null, leaveCreditsRows = null;
  function drawLeaveCredits() {
    if (!leaveCreditsUser || !leaveCreditsRows) return;
    leaveCreditsLeft(leaveCreditsUser, leaveCreditsRows).forEach((credit, i) => {
      const number = document.getElementById(['leaveSickTotal', 'leaveVacationTotal', 'leaveSilTotal'][i]);
      if (number) number.innerHTML = credit.left.toLocaleString() + '<em class="leave-kpi-of">of ' + credit.total.toLocaleString() + ' left</em>';
    });
    window.dispatchEvent(new Event('leave-credits-changed'));
  }
  // (one type's days left and days waiting, for the leave form's warning - null for a type without an allowance, or
  // until both are read)
  function leaveCreditFor(type) {
    if (!leaveCreditsUser || !leaveCreditsRows) return null;
    return leaveCreditsLeft(leaveCreditsUser, leaveCreditsRows).find((credit) => usesCredit(type, credit.label)) || null;
  }
  function loadEmployeeLeaveHistory() {
    if (!leaveHistoryList) return Promise.resolve();
    if (!leaveHistoryLoading) leaveHistoryLoading = loadEmployeeLeaveHistoryNow().finally(() => { leaveHistoryLoading = null; });
    return leaveHistoryLoading;
  }
  async function loadEmployeeLeaveHistoryNow() {
    if (!leaveHistoryList) return;

    try {
      const data = await fetchJson('/api/leave-requests');
      if (!Array.isArray(data)) throw new Error('Leave history unavailable');
      leaveCreditsRows = data;
      drawLeaveCredits();
      const items = data.filter(item => String(item.employee_id) === String(employeeId));
      const params = new URLSearchParams(window.location.search);
      const selectedMessageKey = params.get('message');
      const selectedLeaveId = selectedMessageKey && selectedMessageKey.startsWith('leave-')
        ? selectedMessageKey.replace('leave-', '')
        : null;

      leaveHistoryItems = items;
      // A link to one request (dashboard, notification) opens on that request's tab — once.
      const linked = items.find((item) => String(item.id) === String(selectedLeaveId));
      if (linked && !leaveHistoryLinkApplied) leaveHistoryFilter = leaveHistoryTone(linked);
      leaveHistoryLinkApplied = true;
      renderEmployeeLeaveHistory(selectedLeaveId);


      const selectedItem = items.find((item) => String(item.id) === selectedLeaveId) || null;
      if (leaveHistoryDetail) {
        if (!selectedItem) {
          renderLeaveHistoryDetail(null);
        } else {
          renderLeaveHistoryDetail(selectedItem);
        }
      }
    } catch (error) {
      // (a read that fails once the history is on screen leaves it as it is; the next read brings it up to date)
      if (leaveHistoryItems.length) return;
      if (leaveHistoryList) {
        leaveHistoryList.innerHTML = '<p>Unable to load leave history.</p>';
      }
      if (leaveHistoryDetail) {
        renderLeaveHistoryDetail(null);
      }
    }
  }

  if (leaveTabs.length && leavePanels.length) {
    leaveTabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        setActiveLeaveTab(tab.getAttribute('data-leave-tab'));
      });
    });

    const initialLeaveTab = new URLSearchParams(window.location.search).get('tab') || 'requests';
    setActiveLeaveTab(initialLeaveTab);
  }
  if (document.querySelector('.leave-dashboard-grid')) {
    // Arriving from the dashboard's leave sheet: show the same request straight away from its saved copy,
    // then the live data replaces it in place
    if (document.documentElement.classList.contains('leave-sheet-handoff')) {
      try {
        const saved = JSON.parse(sessionStorage.getItem('leave-sheet-handoff') || 'null');
        if (saved && saved.id != null) renderLeaveHistoryDetail(saved);
      } catch {}
      try { sessionStorage.removeItem('leave-sheet-handoff'); } catch {}
    }
    loadEmployeeLeaveHistory();
    // The history follows HR (owner asked 2026-10-16: a decision made while this page was open showed only after F5):
    // read again whenever something changed (hr-data-changed), whenever the page is looked at again, and once a minute
    // while it is on screen - like today's card on the attendance page. An open request is drawn again in place.
    const followLeaves = () => { if (!document.hidden) loadEmployeeLeaveHistory(); };
    document.addEventListener('visibilitychange', followLeaves);
    window.addEventListener('pageshow', (event) => { if (event.persisted) followLeaves(); });
    window.addEventListener('hr-data-changed', followLeaves);
    setInterval(followLeaves, 60000);
    fetchJson(`/api/employees/${employeeId}`).then(user => {
      if (user.__httpStatus >= 400) throw new Error('Unavailable');
      leaveCreditsUser = user;
      drawLeaveCredits();
    }).catch(() => { document.getElementById('leaveTotalsStatus').textContent = 'Leave totals are unavailable. Please refresh or sign in again.'; });
    window.addEventListener('current-user-updated', (event) => { if (event.detail) { leaveCreditsUser = event.detail; drawLeaveCredits(); } });
  }

  const shouldOpenAnnouncementsView = new URLSearchParams(window.location.search).get('view') === 'all';
  if (shouldOpenAnnouncementsView && announcementList) {
    const firstCard = announcementList.querySelector('.announcement-card');
    if (firstCard) {
      firstCard.click();
    }
  }

  const currentDate = document.getElementById('currentDate');
  const liveClock = document.getElementById('liveClock');
  // Computers (2026-10-22): "Good afternoon, Ana" with the date under it beside the menu button, and the clock as one
  // chip without seconds ("3:36 PM"); the Today box gives way to the greeting (topbar.css). Phones as before.
  const topbarWeb = window.matchMedia('(min-width: 701px)');
  const topbarGreeting = (() => {
    const left = document.querySelector('.topbar-left-actions');
    if (!left || !liveClock) return null;
    const box = document.createElement('div');
    box.className = 'topbar-greeting';
    box.innerHTML = '<strong></strong><span></span>';
    left.append(box);
    return box;
  })();
  // A developer account (developer.js, owner 2026-11-09): "Developer · view only" in the top bar, so it is clear why pay
  // and government numbers read ********* and nothing saves (view only since 2026-11-12; it read "data hidden"; every value
  // was ********* until 2026-11-12). Phones: "Developer".
  (() => {
    const me = window.currentUser || getStoredUserIdentity() || {};
    const place = document.querySelector('.topbar-user');
    if (Number(me.is_developer) !== 1 || !place || document.querySelector('.topbar-developer')) return;
    const badge = document.createElement('span');
    badge.className = 'topbar-developer';
    badge.title = 'A developer account can only view. Names, attendance, leave, overtime and announcements show as they are; payroll, pay values and government numbers (SSS, PhilHealth, Pag-IBIG, TIN) show as *********. The change buttons are greyed out and nothing it changes is saved. Only the admin makes changes.';
    // (in Employee mode - the switch below - it says so: "Developer · employee mode")
    const employeePages = /(?:^|;\s*)hr-dev-employee-mode=1(?:;|$)/.test(document.cookie);
    badge.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg><b>Developer</b><span> · ' + (employeePages ? 'employee mode' : 'view only') + '</span>';
    place.prepend(badge);
    const style = document.createElement('style');
    style.textContent = `
      .topbar-developer { display: inline-flex; align-items: center; gap: 6px; flex: none; align-self: center; margin-right: 10px; padding: 6px 12px; border: 1px solid #cbd5e1; border-radius: 999px; background: #f1f5f9; color: #334155; font-size: 12.5px; font-weight: 600; line-height: 1; white-space: nowrap; }
      .topbar-developer b { font-weight: 800; }
      .topbar-developer svg { width: 14px; height: 14px; }
      html[data-theme=dark] .topbar-developer { border-color: #475569; background: #1e293b; color: #e2e8f0; }
      @media (max-width: 700px) { .topbar-developer { grid-row: 1; grid-column: 1; justify-self: end; width: max-content; margin-right: 6px; padding: 5px 9px; font-size: 11.5px; } .topbar-developer > span { display: none; } }`;
    // (phones: the top bar is a grid and .topbar-user lets its parts into it - the label goes in the first row, at the end
    // of the menu button's space, instead of a row of its own)
    document.head.append(style);
  })();
  // A developer account only looks (owner, 2026-11-12: "developer cannot edit info the just have the right to view";
  // grey out the change buttons): a button that would save, approve, edit, add or remove is greyed out and says why when
  // clicked, and the boxes of the form or window it is in are locked. Filters, search, tabs, arrows, View, Print and
  // Download stay as they are. Attendance is the exception (owner, 2026-12-02: "dev now can edit attendance"): what sits
  // in a part marked data-dev-can-edit - the Employees page's Set status menu and its Adjust time window - stays usable.
  // (The server refuses the change anyway - developer.js; this only shows it before the click.
  // Password buttons are left as they are.) No timer: it looks again when a page changes, once per frame, not while the
  // tab is hidden.
  (() => {
    const me = window.currentUser || getStoredUserIdentity() || {};
    if (Number(me.is_developer) !== 1 || !document.body) return;
    const WHY = 'A developer account can only view. Ask the admin to make changes.';
    // what a button that changes something says (its label: what a screen reader reads, else its words, else its tip;
    // each part of "2026-11-12 · Create announcement" on its own)
    const CHANGE = /^(save|approve|reject|do not approve|decline|deny|edit|add|create|delete|remove|publish|post|submit|confirm|send|reply|upload|replace|change|update|move|take back|resolve|mark resolved|dismiss|reopen|acknowledge|sign(?! (in|out)\b)|set up|turn (on|off)|use this|same on|fill|refresh from|apply crop|retake|take photo|time (in|out)|file overtime|new (request|report)|cancel (leave|filing|request)|clear override)\b|^(half an hour|one day) (more|less)$|^maintenance mode/i;
    // (and without a "+" or a symbol in front: "+ Add a holiday")
    const changes = (label) => label.split(' · ').some((part) => CHANGE.test(part.trim().replace(/^[^\p{L}\p{N}]+/u, '')));
    // (a poll's choices and a decision's ready-made notes: their words are the choices)
    const CHANGE_PARTS = '[data-vote-choice], [data-quick]';
    const LEAVE_ALONE = /password/i;
    // where the boxes that go with such a button are (the boxes of a form or window)
    const BOX_HOLDER = 'form, dialog, [role="dialog"], [aria-modal="true"], .modal-panel, .modal-card';
    // boxes that only choose what to look at, never locked
    const VIEW_BOX = /search|filter|view|month|year|period|scope|which payroll|^(from|to|when|employee)$/i;
    const isViewBox = (box) => ['search', 'hidden', 'range', 'password', 'button', 'submit', 'reset'].includes(box.type)
      || [box.name, box.id, box.getAttribute('aria-label')].some((text) => text && VIEW_BOX.test(text));
    const labelOf = (el) => (el.getAttribute('aria-label') || el.textContent || ('devTip' in el.dataset ? el.dataset.devTip : el.title) || el.value || '').replace(/\s+/g, ' ').trim();
    const lock = (el) => {
      if (el.classList.contains('dev-locked')) return;
      el.dataset.devTip = el.title;
      el.title = WHY;
      el.classList.add('dev-locked');
      el.setAttribute('aria-disabled', 'true');
    };
    const unlock = (el) => { // (a button whose words changed to something that only looks)
      if (!el.classList.contains('dev-locked')) return;
      el.title = el.dataset.devTip || '';
      delete el.dataset.devTip;
      el.classList.remove('dev-locked');
      el.removeAttribute('aria-disabled');
    };
    const lockBox = (box) => {
      if (isViewBox(box)) return;
      box.classList.add('dev-locked-box');
      if (box.tagName === 'SELECT' || ['checkbox', 'radio', 'file', 'color'].includes(box.type)) { if (!box.disabled) box.disabled = true; }
      else if (!box.readOnly) box.readOnly = true;
      // (a switch or a choice is drawn by its label - "Automatic payroll" - so the label is greyed out too)
      if (['checkbox', 'radio'].includes(box.type)) box.closest('label')?.classList.add('dev-locked');
      if (!box.title) box.title = WHY;
    };
    // Pay (owner, 2026-11-13, a picture of Pay setup's list: "devs should be ****"): the server already sends ********* for
    // pay values, but a page reads that as no pay - "No rate", "Not set up", ₱0.00. So for a developer the parts that tell
    // pay read ********* too: on the Payroll page the prepared counts, each payslip's state, take-home and signature; in
    // Pay setup the daily rate, what is set up and its state, the "set up" count, pay so far and the not-set-up note. And
    // any peso amount on any page. Names, photos and dates stay. In payroll, only the name (owner, 2026-11-13, a picture of
    // the Payroll page: "only name"): its email, position, date hired and amount cells; an employee's payroll window - the
    // position, and each payslip's month, period and signing; Pay setup's positions and "Last saved".
    const MASK = '*********';
    const PAY_PARTS = '.pt-tab em, .pt-tab-todo, .pt-state, .ptd-state, .payroll-prepared-badge > span, .ph-amt b, .ph-sig, .pst-rate, .pst-sum, .pst-count, .pst-live, .pst-auto-wait, .pst-wcount'
      + ', .payroll-employee-meta, .pt-dept-inline, .payroll-dept, .pt-hired, .pt-amt, .payroll-cell-net, .ptd-who small, .ptd-amt, .payroll-manage-titles p, .ph-when, .ph-tile, .ph-state, .pst-who small, .pst-last';
    const PESO = /₱\s?-?(NaN|[\d,]+(\.\d+)?)/g;
    const hidePay = () => {
      document.querySelectorAll(PAY_PARTS).forEach((part) => { if (part.textContent !== MASK) part.textContent = MASK; });
      const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, { acceptNode: (node) => (node.nodeValue.includes('₱') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP) });
      for (let node = texts.nextNode(); node; node = texts.nextNode()) { const hidden = node.nodeValue.replace(PESO, MASK); if (hidden !== node.nodeValue) node.nodeValue = hidden; }
      // (the pay boxes on the Payroll page - Pay setup's and a payslip's: owner, 2026-11-13, a picture of an employee's pay
      // setup reading "0.00" everywhere. A number box can't show *********, so it is left empty and says it instead.)
      document.querySelectorAll('body.admin-payroll-page input[type="number"]').forEach((box) => { if (box.value !== '') box.value = ''; if (box.placeholder !== MASK) box.placeholder = MASK; });
    };
    // The Account profile (Employees page; owner, 2026-11-13, pictures of two profiles: "only name others are ******",
    // every account): every value but the name reads ********* - filled in, empty ("Not added") or a date alike - and so
    // do the documents and the lines under the name. (The server already sends ********* for the details - developer.js;
    // without this the page would still say "Not added" or "Invalid Date".)
    const NAME_ROWS = /^(Full name|Middle name|Suffix)$/;
    const hideProfile = () => {
      document.querySelectorAll('#paPanelProfile .pa-profile-item').forEach((item) => {
        const label = item.querySelector('span'), value = item.querySelector('strong');
        if (label && value && !NAME_ROWS.test(label.textContent.trim()) && value.textContent !== MASK) value.textContent = MASK;
      });
      document.querySelectorAll('#paPanelProfile .account-profile-doc-count, #paPanelProfile .pa-doc-link, #paPanelProfile .pa-doc-missing, #paDetailStatus, #paDetailMeta').forEach((part) => {
        if (part.textContent !== MASK) part.textContent = MASK;
        if (part.hasAttribute('href')) part.removeAttribute('href');
      });
    };
    let queued = false;
    const look = () => {
      queued = false;
      hidePay();
      hideProfile();
      const holders = new Set();
      document.querySelectorAll('button, input[type="submit"], input[type="button"]').forEach((el) => {
        const label = labelOf(el);
        if (LEAVE_ALONE.test(label) || el.closest('[data-dev-can-edit]') || !(changes(label) || el.matches(CHANGE_PARTS))) { unlock(el); return; }
        lock(el);
        const holder = el.closest(BOX_HOLDER);
        if (holder) holders.add(holder);
      });
      holders.forEach((holder) => holder.querySelectorAll('input, select, textarea').forEach(lockBox));
    };
    const lookSoon = () => { if (!queued) { queued = true; requestAnimationFrame(look); } };
    // (before the page's own click handlers: the click goes no further)
    document.addEventListener('click', (event) => {
      if (!event.target.closest || !event.target.closest('.dev-locked')) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      showToast(WHY, 'error');
    }, true);
    document.addEventListener('submit', (event) => {
      if (event.submitter && event.submitter.classList.contains('dev-locked')) { event.preventDefault(); event.stopImmediatePropagation(); }
    }, true);
    const style = document.createElement('style');
    style.textContent = `
      .dev-locked { opacity: .45 !important; filter: grayscale(1) !important; cursor: not-allowed !important; transform: none !important; }
      .dev-locked.calendar-date-action { opacity: 1 !important; filter: none !important; }
      .dev-locked-box { cursor: not-allowed !important; }`;
    // (a calendar's day number - a button that starts a new announcement - stays readable; a click says why)
    document.head.append(style);
    new MutationObserver(lookSoon).observe(document.body, { childList: true, subtree: true });
    look();

    // Its own password (owner, 2026-11-12: "yes they can change there own password" - only its own): "Change password"
    // in the profile menu, before Logout; a window asks the current password and the new one twice (server.js
    // /api/own-password). Cancel or Esc closes it.
    const menu = document.getElementById('profileDropdown');
    if (!menu || menu.querySelector('.profile-password-link')) return;
    const KEY = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='7.5' cy='15.5' r='4.5'/%3E%3Cpath d='m10.7 12.3 9.8-9.8M16 7l3 3M18.5 4.5l2 2'/%3E%3C/svg%3E\")";
    style.textContent += `\n      #profileDropdown > a.profile-password-link { --row-icon: ${KEY}; }`;
    const link = document.createElement('a');
    link.href = '#change-password';
    link.className = 'profile-password-link';
    link.setAttribute('role', 'button');
    link.innerHTML = '<span class="profile-row-icon" aria-hidden="true"></span><span class="profile-row-text"><strong>Change password</strong><small>Your own sign-in password</small></span>';
    const logout = menu.querySelector(':scope > a[href*="login"]');
    if (logout) logout.before(link); else menu.append(link);

    // "Employee mode" (owner, 2026-11-13: "dev also has employee mode its like toggled"; chose "own account, no data"): a
    // switch under Maintenance mode. On: the employee pages for its own account (auth-guard.js sends the pages), still
    // view only; off: back to the admin's. Kept on this device until switched off - in a cookie, so the server knows it
    // too (server.js: the employees' Announcements page; developer.js: "my payslips").
    const employeeMode = /(?:^|;\s*)hr-dev-employee-mode=1(?:;|$)/.test(document.cookie);
    const PERSON = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='12' cy='8' r='4'/%3E%3Cpath d='M4 21a8 8 0 0 1 16 0'/%3E%3C/svg%3E\")";
    style.textContent += `
      #profileDropdown .maintenance-menu-toggle.developer-mode-toggle[aria-pressed=true] .theme-switch { background: #568af0; }
      #profileDropdown .developer-mode-toggle { --row-icon: ${PERSON}; }
      html:root body:is(.employee-mobile-header, .app-mobile-header) .app-shell .topbar #profileDropdown .maintenance-menu-toggle.developer-mode-toggle .profile-row-icon::after { -webkit-mask-image: ${PERSON}; mask-image: ${PERSON}; }`;
    // (it takes the Maintenance mode row's look - theme.css - with its own icon and a blue switch)
    const modeRow = document.createElement('button');
    modeRow.type = 'button';
    modeRow.className = 'theme-menu-toggle maintenance-menu-toggle developer-mode-toggle';
    modeRow.setAttribute('aria-pressed', String(employeeMode));
    modeRow.title = employeeMode ? 'Back to the admin pages' : 'See the employee pages';
    modeRow.innerHTML = '<span class="profile-row-icon" aria-hidden="true"></span><span class="profile-row-text"><strong>Employee mode</strong><small>'
      + (employeeMode ? 'On · switch off for the admin pages' : 'See the employee pages') + '</small></span><span class="theme-switch" aria-hidden="true"><span></span></span>';
    const maintenanceRow = menu.querySelector('.maintenance-menu-toggle');
    if (maintenanceRow) maintenanceRow.after(modeRow); else link.before(modeRow);
    modeRow.addEventListener('click', () => {
      document.cookie = employeeMode ? 'hr-dev-employee-mode=; path=/; max-age=0; SameSite=Lax' : 'hr-dev-employee-mode=1; path=/; max-age=31536000; SameSite=Lax';
      window.location.href = employeeMode ? '/admin-dashboard.html' : '/employee-dashboard.html';
    });
    link.addEventListener('click', (event) => {
      event.preventDefault();
      menu.setAttribute('hidden', '');
      document.getElementById('profileMenuToggle')?.setAttribute('aria-expanded', 'false');
      ownPasswordStyles();
      const box = document.createElement('dialog');
      box.className = 'own-password-dialog';
      box.setAttribute('aria-labelledby', 'changePasswordTitle');
      box.innerHTML = '<form class="own-password-card" novalidate><span class="own-password-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg></span>'
        + '<h3 id="changePasswordTitle">Change your password</h3><p>Type your current password, then the new one twice.</p>'
        + '<input type="text" name="username" autocomplete="username" hidden />'
        + '<label>Current password<input type="password" name="current" autocomplete="current-password" /></label>'
        + '<label>New password<input type="password" name="password" autocomplete="new-password" /></label>'
        + '<label>Type the new one again<input type="password" name="confirm" autocomplete="new-password" /></label>'
        + '<small>At least 8 characters, and not your username.</small><p class="own-password-status" role="status" aria-live="polite"></p>'
        + '<button type="submit" class="own-password-save">Save new password</button><button type="button" class="own-password-out">Cancel</button></form>';
      const form = box.querySelector('form'), status = box.querySelector('.own-password-status'), save = box.querySelector('.own-password-save');
      form.elements.username.value = me.username || ''; // (so the browser's saved password is updated too)
      box.addEventListener('close', () => box.remove());
      box.querySelector('.own-password-out').addEventListener('click', () => box.close());
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const current = form.elements.current.value, password = form.elements.password.value, confirm = form.elements.confirm.value;
        if (!current) { status.textContent = 'Type your current password.'; form.elements.current.focus(); return; }
        if (password.length < 8) { status.textContent = 'Use at least 8 characters.'; form.elements.password.focus(); return; }
        if (password !== confirm) { status.textContent = 'The two new passwords are not the same.'; form.elements.confirm.focus(); return; }
        save.disabled = true; status.textContent = ''; save.textContent = 'Saving…';
        try {
          const response = await fetch('/api/own-password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ current, password, confirm }) });
          const result = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(result.message || 'Your password was not changed. Try again.');
          box.close();
          showToast(result.message || 'Your password is changed.');
        } catch (error) {
          status.textContent = error.message || 'Your password was not changed. Try again.';
          save.disabled = false; save.textContent = 'Save new password';
        }
      });
      document.body.append(box);
      box.showModal();
      form.elements.current.focus();
    });
  })();
  // the first name, written the way people read it ("ANA" → "Ana"; short ones like "HR" stay)
  const greetingName = () => {
    const user = window.currentUser || getStoredUserIdentity() || {};
    const first = String(user.full_name || user.employee_name || user.name || '').trim().split(/\s+/)[0] || '';
    return first.length > 2 && first === first.toUpperCase() ? first.charAt(0) + first.slice(1).toLowerCase() : first;
  };

  function updateLiveClock() {
    if (!currentDate || !liveClock) return;

    const now = new Date();
    currentDate.textContent = now.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' });
    liveClock.textContent = topbarWeb.matches
      ? now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
      : now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    if (topbarGreeting) {
      const hour = now.getHours(), name = greetingName();
      topbarGreeting.firstChild.textContent = 'Good ' + (hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening') + (name ? ', ' + name : '');
      topbarGreeting.lastChild.textContent = now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
    }
  }

  updateLiveClock();
  setInterval(updateLiveClock, 1000);

  async function fetchJson(url, options = {}) {
    const response = await fetch(url, {
      headers: { 'Content-Type': 'application/json' },
      ...options
    });
    const text = await response.text();
    if ((url.startsWith('/api/attendance') || url.startsWith('/api/leave')) && !response.ok) throw new Error('Unable to access records. Sign in again and check the server.');
    let data;
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = {};
    }
    if (data && typeof data === 'object') data.__httpStatus = response.status;
    if (response.status === 403 && data && data.mustSetPassword) requireOwnPassword(); // (first sign-in: own password first)
    return data;
  }
  // A new account's first sign-in (owner, 2026-10-20; first-password.js on the server): the one-time password is
  // replaced with the employee's own before anything else. A window with no way around it but signing out; the server
  // refuses everything else meanwhile. onDone: what comes after (the sign-in page goes on to the dashboard).
  // (the look of the password windows: the first password, and a developer's Change password - 2026-11-12)
  function ownPasswordStyles() {
    if (!document.getElementById('ownPasswordStyles')) {
      const style = document.createElement('style');
      style.id = 'ownPasswordStyles';
      style.textContent = `
        dialog.own-password-dialog { width: min(420px, calc(100vw - 32px)); max-width: none; margin: auto; padding: 0; border: 0; border-radius: 16px; background: #fff; color: #344054; box-shadow: 0 0 0 1px #10182814, 0 24px 56px -20px #1018284d; font: inherit; }
        dialog.own-password-dialog::backdrop { background: #0f172ab3; backdrop-filter: blur(3px); -webkit-backdrop-filter: blur(3px); }
        .own-password-card { display: grid; gap: 12px; padding: 26px 24px 22px; }
        .own-password-icon { display: grid; place-items: center; width: 48px; height: 48px; border-radius: 50%; background: #eef2ff; color: #4f46e5; }
        .own-password-icon svg { width: 22px; height: 22px; }
        .own-password-card h3 { margin: 0; color: #101828; font-size: 19px; font-weight: 700; }
        .own-password-card p { margin: 0; color: #667085; font-size: 14px; line-height: 1.5; }
        .own-password-card label { display: grid; gap: 6px; color: #344054; font-size: 13px; font-weight: 600; }
        .own-password-card input { width: 100%; box-sizing: border-box; height: 44px; margin: 0; padding: 0 14px; border: 1px solid #d0d5dd; border-radius: 10px; background: #f9fafb; color: #101828; font: inherit; font-size: 15px; outline: none; }
        .own-password-card input:focus { border-color: #4f46e5; background: #fff; box-shadow: 0 0 0 3px #4f46e529; }
        .own-password-card small { color: #667085; font-size: 12.5px; }
        .own-password-card .own-password-status { min-height: 18px; color: #b42318; font-size: 13px; }
        .own-password-card button { width: 100%; height: 44px; margin: 0; border-radius: 10px; font: inherit; font-size: 15px; font-weight: 600; cursor: pointer; background-image: none; box-shadow: none; transform: none; }
        .own-password-card .own-password-save { border: 1px solid #4f46e5; background: #4f46e5; color: #fff; }
        .own-password-card .own-password-save:disabled { opacity: .6; cursor: wait; }
        .own-password-card .own-password-out { height: 36px; border: 0; background: none; color: #667085; font-size: 13.5px; }
        html[data-theme=dark] dialog.own-password-dialog { background: #1b2333; color: #c8d2df; box-shadow: 0 0 0 1px #ffffff14, 0 24px 56px -20px #000000b3; }
        html[data-theme=dark] .own-password-card h3 { color: #f2f5f9; }
        html[data-theme=dark] .own-password-card p, html[data-theme=dark] .own-password-card small, html[data-theme=dark] .own-password-card .own-password-out { color: #8d9bb0; }
        html[data-theme=dark] .own-password-card label { color: #c8d2df; }
        html[data-theme=dark] .own-password-card input { border-color: #3a475c; background: #141b28; color: #f2f5f9; }
        html[data-theme=dark] .own-password-icon { background: #2b2f5a; color: #a5b4fc; }
        html[data-theme=dark] .own-password-card .own-password-status { color: #fda29b; }`;
      document.head.append(style);
    }
  }
  let ownPasswordOpen = false;
  function requireOwnPassword(onDone) {
    if (ownPasswordOpen || !document.body) return;
    ownPasswordOpen = true;
    ownPasswordStyles();
    const box = document.createElement('dialog');
    box.className = 'own-password-dialog';
    box.setAttribute('aria-labelledby', 'ownPasswordTitle');
    box.innerHTML = '<form class="own-password-card" novalidate><span class="own-password-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg></span><h3 id="ownPasswordTitle">Set your password</h3><p>This is your first sign-in. Choose your own password to continue — you will sign in with it from now on.</p><label>New password<input type="password" name="password" autocomplete="new-password" /></label><label>Type it again<input type="password" name="confirm" autocomplete="new-password" /></label><small>At least 8 characters, and not your username.</small><p class="own-password-status" role="status" aria-live="polite"></p><button type="submit" class="own-password-save">Save password</button><button type="button" class="own-password-out">Sign out</button></form>';
    // (Esc does not close it - and where the browser closes it anyway, on a page not clicked yet, it opens again at once)
    let saved = false;
    box.addEventListener('cancel', (event) => event.preventDefault());
    box.addEventListener('keydown', (event) => { if (event.key === 'Escape') event.preventDefault(); });
    box.addEventListener('close', () => { if (!saved && box.isConnected) setTimeout(() => { if (!box.open) box.showModal(); }); });
    const form = box.querySelector('form'), status = box.querySelector('.own-password-status'), save = box.querySelector('.own-password-save');
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const password = form.elements.password.value, confirm = form.elements.confirm.value;
      if (password.length < 8) { status.textContent = 'Use at least 8 characters.'; form.elements.password.focus(); return; }
      if (password !== confirm) { status.textContent = 'The two passwords are not the same.'; form.elements.confirm.focus(); return; }
      save.disabled = true; status.textContent = '';
      save.textContent = 'Saving…';
      try {
        const response = await fetch('/api/set-password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password, confirm }) });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.message || 'Your password was not saved. Try again.');
        try { persistCurrentUser(result.user); } catch {}
        saved = true; box.close(); box.remove(); ownPasswordOpen = false;
        if (onDone) onDone(); else window.location.reload();
      } catch (error) {
        status.textContent = error.message || 'Your password was not saved. Try again.';
        save.disabled = false; save.textContent = 'Save password';
      }
    });
    box.querySelector('.own-password-out').addEventListener('click', async () => {
      try { localStorage.removeItem('hr-platform-current-user'); } catch {}
      await Promise.race([fetch('/api/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => {}), new Promise((done) => setTimeout(done, 3000))]);
      window.location.replace('/login.html');
    });
    document.body.append(box);
    box.showModal();
    form.elements.password.focus();
  }

  function getStoredAttendanceEntries() {
    try {
      const stored = localStorage.getItem('hr-platform-attendance-entries');
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  }

  renderTimeInOutHistory();

  window.addEventListener('attendance-entry-saved', () => {
    renderTimeInOutHistory();
  });

  window.addEventListener('storage', (event) => {
    if (event.key === 'hr-platform-attendance-entries') {
      renderTimeInOutHistory();
    }
  });

  // Today's card follows HR (owner asked 2026-10-12): HR can change today's time or status at any moment, so the card is
  // read again whenever something changed (hr-data-changed), whenever the page is looked at again, and once a minute
  // while it is on screen - quietly. (It was every 20 seconds until 2026-10-14.)
  if (document.getElementById('timeInOutHistoryList')) {
    const followHr = () => { if (!document.hidden) renderTimeInOutHistory(true); };
    document.addEventListener('visibilitychange', followHr);
    window.addEventListener('focus', followHr);
    window.addEventListener('pageshow', (event) => { if (event.persisted) followHr(); });
    window.addEventListener('hr-data-changed', followHr);
    setInterval(followHr, 60000);
  }

  function saveAttendanceEntryToLocalStorage(entry) {
    const list = getStoredAttendanceEntries();
    const normalizedEntry = {
      ...entry,
      employee_id: entry.employee_id || entry.employeeId || employeeId,
      employeeId: entry.employeeId || entry.employee_id || employeeId,
      full_name: entry.full_name || entry.employeeName || entry.employee_name || employeeDisplayName || 'Employee',
      timestamp: entry.timestamp || new Date().toISOString(),
      attendance_type: entry.attendance_type || entry.attendanceType || entry.type || 'Time In',
      imageData: entry.imageData || entry.image_data || '',
      image_data: entry.imageData || entry.image_data || ''
    };
    list.push(normalizedEntry);
    try {
      localStorage.setItem('hr-platform-attendance-entries', JSON.stringify(list));
      window.dispatchEvent(new CustomEvent('attendance-entry-saved', { detail: normalizedEntry }));
    } catch {
      // Ignore storage failures.
    }
  }

  function initials(name) {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    return (parts[0][0] + (parts[1] ? parts[1][0] : '')).toUpperCase();
  }

  let announcementPreviewEl = null;
  function getAnnouncementPreviewEl() {
    if (!announcementPreviewEl) {
      announcementPreviewEl = document.createElement('div');
      announcementPreviewEl.className = 'announcement-hover-preview';
      announcementPreviewEl.hidden = true;
      document.body.append(announcementPreviewEl);
    }
    return announcementPreviewEl;
  }

  function positionAnnouncementPreview(tip, el) {
    const rect = el.getBoundingClientRect();
    tip.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - tip.offsetWidth - 8)) + 'px';
    let top = rect.top - tip.offsetHeight - 10;
    if (top < 8) top = rect.bottom + 10;
    tip.style.top = top + 'px';
  }

  function renderAnnouncementPreviewEntry(data) {
    return `
      <strong class="announcement-hover-preview-title">${escapeHtml(data.title || 'Announcement')}</strong>
      ${data.date ? `<span class="announcement-hover-preview-date">${escapeHtml(data.date)}</span>` : ''}
      ${data.message ? `<p class="announcement-hover-preview-message">${escapeHtml(data.message)}</p>` : ''}
    `;
  }

  function attachAnnouncementPreview(el, getData) {
    const show = () => {
      const data = getData();
      if (!data) return;
      const tip = getAnnouncementPreviewEl();
      const items = Array.isArray(data.items) ? data.items : [data];
      tip.innerHTML = items.map((item, index) => index === 0
        ? renderAnnouncementPreviewEntry(item)
        : `<hr class="announcement-hover-preview-divider" />${renderAnnouncementPreviewEntry(item)}`
      ).join('');
      tip.hidden = false;
      positionAnnouncementPreview(tip, el);
    };
    const hide = () => {
      const tip = getAnnouncementPreviewEl();
      tip.hidden = true;
    };
    el.addEventListener('mouseenter', show);
    el.addEventListener('mouseleave', hide);
    el.addEventListener('focus', show);
    el.addEventListener('blur', hide);
  }
  window.attachAnnouncementPreview = attachAnnouncementPreview;

  function setMessage(element, message) {
    if (element) {
      if (element.dataset.saved) delete element.dataset.saved; // (the phone's green "saved" pill - attendance-time-phone.css)
      element.textContent = message;
    }
  }

  function showToast(message, type = 'success') {
    let stack = document.querySelector('.app-toast-stack');
    if (!stack) {
      stack = document.createElement('div');
      stack.className = 'app-toast-stack';
      document.body.append(stack);
    }
    const toast = document.createElement('div');
    toast.className = `app-toast app-toast-${type}`;
    toast.setAttribute('role', 'status');
    const icon = type === 'error'
      ? '<path d="M12 8v5m0 3h.01M12 2 2 20h20L12 2Z"/>'
      : '<path d="M20 6 9 17l-5-5"/>';
    toast.innerHTML = `<span class="app-toast-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icon}</svg></span><span>${escapeHtml(message)}</span>`;
    stack.append(toast);
    const remove = () => toast.remove();
    const dismiss = () => {
      if (toast.classList.contains('app-toast-leaving')) return;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { remove(); return; }
      toast.classList.add('app-toast-leaving');
      toast.addEventListener('animationend', remove, { once: true });
      setTimeout(remove, 350);
    };
    toast.addEventListener('click', dismiss);
    setTimeout(dismiss, 3200);
  }

  // Time In closes 5 minutes after the day's first one (owner, 2026-10-30: "5 mins for retake after that its greyed out
  // then it will go for time out"). Until then Time In retakes the photo (the time stays the first one's - the server
  // keeps the same rule); after it the Time In choice is greyed out and the page stays on Time Out for the rest of the
  // day, also after a Time Out. One timer greys it out when the 5 minutes end.
  const TIME_IN_RETAKE_MS = 5 * 60000;
  let timeInAt = null, timeInCloseTimer = null;
  function syncTimeInWindow(firstIn) {
    timeInAt = firstIn && !Number.isNaN(firstIn.getTime()) ? firstIn.getTime() : null;
    const inButton = timeModeSwitch && timeModeSwitch.querySelector('[data-mode="in"]');
    if (!inButton) return;
    clearTimeout(timeInCloseTimer);
    const clock = (ms) => new Date(ms).toLocaleTimeString('en-US', { timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit' });
    const left = timeInAt === null ? Infinity : timeInAt + TIME_IN_RETAKE_MS - Date.now();
    const closed = left <= 0;
    inButton.disabled = closed;
    inButton.style.opacity = closed ? '.45' : '';
    inButton.style.cursor = closed ? 'not-allowed' : '';
    inButton.title = closed ? `Time In done at ${clock(timeInAt)}. It opens again tomorrow.` : timeInAt !== null ? `You can retake your Time In photo until ${clock(timeInAt + TIME_IN_RETAKE_MS)}.` : '';
    const line = inButton.querySelector('.tm-line'); // (computers: the short line under the word - attendance-time-web.js)
    if (line) line.textContent = closed ? `Done at ${clock(timeInAt)}` : timeInAt !== null ? `Retake until ${clock(timeInAt + TIME_IN_RETAKE_MS)}` : 'Start your day';
    if (closed && timeCaptureMode() === 'in') timeModeSwitch.querySelector('[data-mode="out"]')?.click();
    if (!closed && timeInAt !== null) timeInCloseTimer = setTimeout(() => syncTimeInWindow(new Date(timeInAt)), left + 500);
  }

  // A new day starts on Time In (2026-12-02: a phone that kept this page open from one day to the next was still on
  // Time Out - where the page goes after a Time In and stays for the rest of the day - so the next morning's photo was
  // saved as a Time Out, with no Time In that day). Whenever today's record is read again (the page is looked at again,
  // and once a minute) and there is no Time In today, the page goes back to Time In - unless the employee chose Time Out
  // themselves today (a tap, or a link's ?mode=out: employee-attendance.html keeps that day in data-chosen-on), which is
  // how a forgotten Time In is still timed out. Never while a photo waits to be sent.
  function backToTimeInOnNewDay() {
    if (!timeModeSwitch || timeCaptureMode() !== 'out' || hasCapturedPhoto) return;
    if (timeModeSwitch.dataset.chosenOn === new Date().toDateString()) return;
    timeModeSwitch.querySelector('[data-mode="in"]:not(:disabled)')?.click();
  }

  // quiet: a look to see whether HR changed anything - no "Loading…" over what is shown, and nothing is drawn again when
  // nothing changed (container.dataset.today remembers what is on screen)
  function renderTimeInOutHistory(quiet) {
    const container = document.getElementById('timeInOutHistoryList');
    if (!container) return;

    if (!(quiet === true && container.dataset.today)) { container.innerHTML = '<p class="text-small">Loading recent activity…</p>'; delete container.dataset.today; }

    // Photos come as URLs (?photos=0): only today's two photos are downloaded, not every photo in the history
    fetchJson(`/api/attendance-history/${employeeId}?photos=0`)
      .then((data) => {
        const entries = Array.isArray(data) ? data : [];
        const now = new Date();
        const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const todayEntries = entries.filter((entry) => {
          const timestamp = entry.timestamp || entry.createdAt || entry.created_at;
          if (!timestamp) return false;
          const date = new Date(timestamp);
          return !Number.isNaN(date.getTime()) && date >= todayStart;
        });
        if (todayEntries.length === 0) {
          if (container.dataset.today !== 'none') container.innerHTML = '<div class="attendance-history-empty"><span class="history-empty-icon" aria-hidden="true">◷</span><div><strong>Your day starts here</strong><p>No attendance recorded today. Your confirmed time in and time out will appear here.</p></div></div>';
          container.dataset.today = 'none';
          todayPhotos = { in: '', out: '' };
          syncPhonePhotoBox();
          noTimeInToday = true;
          timedOutToday = false;
          syncNoTimeInNote();
          syncTimeInWindow(null);
          backToTimeInOnNewDay();
          return;
        }

        // Today's Time In is the day's FIRST one and its Time Out the LAST: the ones HR's Employees module and payroll
        // count (owner, 2026-10-12: the employee's side must show the time HR's side shows). A second Time In later in
        // the day does not replace the first.
        const normalizeType = (entry) => String(entry.attendance_type || entry.attendanceType || entry.type || '').toLowerCase().replace(/[^a-z\s-]/g, '').trim();
        const todayTimeInEntries = todayEntries.filter((e) => normalizeType(e).includes('time in'));
        const todayTimeOutEntries = todayEntries.filter((e) => normalizeType(e).includes('time out'));

        const extremeTimestamp = (list, mode) => {
          if (!list || list.length === 0) return null;
          let picked = null;
          let pickedEntry = null;
          for (const it of list) {
            const t = it.timestamp || it.createdAt || it.created_at;
            const d = t ? new Date(t) : null;
            if (d && !Number.isNaN(d.getTime())) {
              const isBetter = !picked || (mode === 'earliest' ? d.getTime() < picked.getTime() : d.getTime() > picked.getTime());
              if (isBetter) {
                picked = d;
                pickedEntry = it;
              }
            }
          }
          return pickedEntry;
        };

        const latestTimeInEntry = extremeTimestamp(todayTimeInEntries, 'earliest');
        const latestTimeOutEntry = extremeTimestamp(todayTimeOutEntries, 'latest');
        const lastIn = latestTimeInEntry ? new Date(latestTimeInEntry.timestamp || latestTimeInEntry.createdAt || latestTimeInEntry.created_at) : null;
        const lastOut = latestTimeOutEntry ? new Date(latestTimeOutEntry.timestamp || latestTimeOutEntry.createdAt || latestTimeOutEntry.created_at) : null;
        syncTimeInWindow(lastIn);
        if (!lastIn) backToTimeInOnNewDay();

        const getImageSource = (entry) => {
          if (!entry) return '';
          const directImagePath = entry.image_path || entry.imagePath || entry.image_url || entry.imageUrl || '';
          if (directImagePath) {
            const imagePath = String(directImagePath);
            if (imagePath.startsWith('http://') || imagePath.startsWith('https://') || imagePath.startsWith('/')) {
              return imagePath;
            }
            return `/${imagePath}`;
          }

          const directImageData = entry.image_data || entry.imageData || entry.photo || entry.photoData || '';
          if (typeof directImageData === 'string' && directImageData.startsWith('data:')) {
            return directImageData;
          }

          return '';
        };

        const formatTime = (d) => (d ? d.toLocaleTimeString('en-US', { timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit' }) : null);
        const formatCaptureDate = (d) => d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString('en-US', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric' }) : '';
        const lastInText = formatTime(lastIn) || 'Pending';
        const lastOutText = formatTime(lastOut) || 'Pending';
        // A photo saved from this page a moment ago is shown from here, not downloaded again (for Time In only while it
        // is the day's one Time In: after a second one, the photo shown is the first one's, like its time)
        const latestTimeInPhoto = (todayTimeInEntries.length <= 1 && savedCapturePhoto('in')) || getImageSource(latestTimeInEntry) || savedCapturePhoto('in');
        const latestTimeOutPhoto = savedCapturePhoto('out') || getImageSource(latestTimeOutEntry);

        // Each capture page shows only its own photo (Time In page → time in, Time Out page → time out).
        const capturePage = timeCaptureForm ? timeCaptureMode() : 'both';
        const timeInCard = `
            <div class="time-history-photo-card" data-capture="in">
              <div class="time-history-photo-title">Time In</div>
              ${latestTimeInPhoto
                ? `<img src="${escapeHtml(latestTimeInPhoto)}" alt="Time in photo" loading="lazy" />`
                : '<div class="time-history-photo-empty">No time in photo yet</div>'}
              <div class="time-history-photo-time"><span>${escapeHtml(lastInText)}</span>${formatCaptureDate(lastIn) ? `<span class="time-history-photo-date">${escapeHtml(formatCaptureDate(lastIn))}</span>` : ''}</div>
            </div>`;
        const timeOutCard = `
            <div class="time-history-photo-card" data-capture="out">
              <div class="time-history-photo-title">Time Out</div>
              ${latestTimeOutPhoto
                ? `<img src="${escapeHtml(latestTimeOutPhoto)}" alt="Time out photo" loading="lazy" />`
                : '<div class="time-history-photo-empty">No time out photo yet</div>'}
              <div class="time-history-photo-time"><span>${escapeHtml(lastOutText)}</span>${formatCaptureDate(lastOut) ? `<span class="time-history-photo-date">${escapeHtml(formatCaptureDate(lastOut))}</span>` : ''}</div>
            </div>`;
        todayPhotos = { in: latestTimeInPhoto, out: latestTimeOutPhoto };
        syncPhonePhotoBox();
        // (a day HR already gave a status is settled: no notice)
        const settledByHr = todayEntries.some((e) => ['present', 'late', 'half day', 'undertime', 'absent'].includes(normalizeType(e)));
        noTimeInToday = !todayTimeInEntries.length && !settledByHr;
        timedOutToday = todayTimeOutEntries.length > 0;
        syncNoTimeInNote();
        const cards = capturePage === 'in' ? timeInCard : capturePage === 'out' ? timeOutCard : timeInCard + timeOutCard;
        // (drawn only when it reads differently from what is on screen, so a quiet look never makes the photos blink)
        const shown = [capturePage, lastInText, lastOutText].concat([latestTimeInPhoto, latestTimeOutPhoto].map((photo) => String(photo || '').length + ':' + String(photo || '').slice(-40))).join('|');
        if (container.dataset.today === shown) return;
        container.innerHTML = `
          <div class="time-history-photo-grid" data-capture-view="${capturePage}">${cards}
          </div>
        `;
        container.dataset.today = shown;
      })
      .catch(() => {
        if (quiet === true && container.dataset.today) return; // (what is shown stays)
        container.innerHTML = '<p class="text-small">Unable to load recent activity.</p>';
        delete container.dataset.today;
      });
  }

  // The Time page re-renders today's card when the mode switch changes.
  window.refreshTimeCaptureView = () => {
    syncPhonePhotoBox();
    syncNoTimeInNote();
    renderTimeInOutHistory();
  };

  function getDismissedNotificationKey() {
    try {
      return sessionStorage.getItem(notificationDismissedStorageKey);
    } catch {
      return null;
    }
  }

  function rememberDismissedNotification(messageKey) {
    if (!messageKey) return;
    try {
      sessionStorage.setItem(notificationDismissedStorageKey, messageKey);
    } catch {
      // Ignore storage errors.
    }
  }

  function rememberActiveNotification(messageKey) {
    if (!messageKey) return;
    try {
      sessionStorage.setItem(activeNotificationStorageKey, messageKey);
    } catch {
      // Ignore storage errors.
    }
  }

  function getActiveNotificationKey() {
    try {
      return sessionStorage.getItem(activeNotificationStorageKey);
    } catch {
      return null;
    }
  }

  function shouldShowNotification(messageKey) {
    const dismissedKey = getDismissedNotificationKey();
    return Boolean(messageKey) && dismissedKey !== messageKey;
  }

  function getNotificationItemByKey(messageKey) {
    return notificationItems.find((item) => item.key === messageKey) || null;
  }

  function getExampleAnnouncements() {
    return [
      {
        id: 'example-1',
        title: 'Company Policy Update',
        content: 'Please review the updated company policy for remote work and attendance standards.',
        created_at: '2024-05-08T09:00:00.000Z'
      },
      {
        id: 'example-2',
        title: 'May Holidays Reminder',
        content: 'A reminder about the upcoming holiday calendar and office schedule changes.',
        created_at: '2024-05-06T09:00:00.000Z'
      },
      {
        id: 'example-3',
        title: 'Quarterly Townhall',
        content: 'The quarterly townhall will be held next week with updates from leadership.',
        created_at: '2024-05-02T09:00:00.000Z'
      }
    ];
  }

  function getExampleLeaveRequests() {
    return [
      {
        id: 'example',
        leave_type: 'Vacation Leave',
        start_date: '2024-05-20',
        end_date: '2024-05-22',
        reason: 'Planned family vacation and rest days.',
        status: 'Approved'
      },
      {
        id: 'example-leave-2',
        leave_type: 'Sick Leave',
        start_date: '2024-05-06',
        end_date: '2024-05-06',
        reason: 'Medical check-up and recovery time.',
        status: 'Pending'
      },
      {
        id: 'example-leave-3',
        leave_type: 'Emergency Leave',
        start_date: '2024-04-25',
        end_date: '2024-04-25',
        reason: 'Family emergency and urgent personal matters.',
        status: 'Rejected'
      }
    ];
  }

  function renderDashboardContent(announcements, leaveRequests) {
    const dashboardAnnouncementsList = document.getElementById('dashboardAnnouncementsList');
    const dashboardLeaveList = document.getElementById('dashboardLeaveList');

    if (dashboardAnnouncementsList) {
      const announcementItems = Array.isArray(announcements) && announcements.length > 0
        ? announcements.slice(0, 3)
        : getExampleAnnouncements();
      dashboardAnnouncementsList.innerHTML = announcementItems.slice(0, 3).map((item) => {
        const createdAt = item.created_at || item.createdAt;
        const formattedDate = createdAt ? new Date(createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'Recently added';
        const isReal = item.id && !String(item.id).startsWith('example');
        const Tag = isReal ? 'button' : 'div';
        const attrs = isReal ? `type="button" data-id="${escapeHtml(String(item.id))}" data-title="${encodeURIComponent(item.title || '')}" data-content="${encodeURIComponent(item.content || '')}" data-created="${escapeHtml(createdAt || '')}" data-poll-options="${encodeURIComponent(JSON.stringify(item.poll_options || [item.poll_option_a,item.poll_option_b].filter(Boolean)))}" data-poll-a="${encodeURIComponent(item.poll_option_a || '')}" data-poll-b="${encodeURIComponent(item.poll_option_b || '')}"` : '';
        return `
          <${Tag} class="card-item announcement-card dashboard-announcement-card" ${attrs}>
            <div class="announcement-record-content">
              <div class="announcement-record-header">
                <strong class="announcement-record-title">${escapeHtml(item.title || 'Announcement')}</strong>
              </div>
              <div class="announcement-record-meta">
                <span class="announcement-record-date">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <rect x="3" y="4" width="18" height="18" rx="2"></rect>
                    <path d="M16 2v4"></path>
                    <path d="M8 2v4"></path>
                    <path d="M3 10h18"></path>
                  </svg>
                  ${escapeHtml(formattedDate)}
                </span>
              </div>
              <div class="announcement-record-message">
                <span class="announcement-record-label">Message</span>
                <span class="announcement-record-message-text">${escapeHtml(item.content || 'No message provided')}</span>
              </div>
            </div>
          </${Tag}>
        `;
      }).join('');

      dashboardAnnouncementsList.querySelectorAll('button[data-id]').forEach((button) => {
        button.addEventListener('click', () => {
          openNotificationPopup({
            key: 'announcement-' + button.getAttribute('data-id'),
            meta: 'Announcements',
            title: decodeURIComponent(button.getAttribute('data-title') || ''),
            content: decodeURIComponent(button.getAttribute('data-content') || ''),
            timestamp: button.getAttribute('data-created') || null,
            pollOptions: JSON.parse(decodeURIComponent(button.getAttribute('data-poll-options') || '%5B%5D')),
            pollOptionA: decodeURIComponent(button.getAttribute('data-poll-a') || ''),
            pollOptionB: decodeURIComponent(button.getAttribute('data-poll-b') || '')
          });
        });
      });
    }

    if (dashboardLeaveList) {
      const leaveItems = Array.isArray(leaveRequests) ? leaveRequests.slice(0, 3) : [];
      if (!leaveItems.length) {
        dashboardLeaveList.innerHTML = '<p class="dashboard-leave-empty">No leave requests yet. <a href="/leave-requests.html">Request leave</a></p>';
        return;
      }
      // phones (dashboard-leaves-mobile.css): a button to file one, then Pending | Approved | Rejected with their counts
      // (owner 2026-10-26, "Status tabs"): every request is drawn, tagged with its status, and a phone shows those of the
      // chosen status - the newest five, then "See all"; computers keep the newest three (.dlc-extra is hidden there)
      const allLeaves = Array.isArray(leaveRequests) ? leaveRequests : [];
      const toneOf = (item) => leaveToneOf(item.status);
      const STATUSES = [['pending', 'Pending'], ['approved', 'Approved'], ['rejected', 'Rejected']];
      // (Cancelled only when there is a cancelled leave, as in the Leave history; leave-cancelled.css)
      if (allLeaves.some((item) => toneOf(item) === 'cancelled')) STATUSES.push(['cancelled', 'Cancelled']);
      const counts = Object.fromEntries(STATUSES.map(([key]) => [key, allLeaves.filter((item) => toneOf(item) === key).length]));
      const waiting = counts.pending;
      const leaveSummary = `<div class="dlc-summary"><span>${allLeaves.length} request${allLeaves.length === 1 ? '' : 's'} · ${waiting ? waiting + ' waiting' : 'none waiting'}</span><a class="dlc-new" href="/leave-requests.html"><span aria-hidden="true">+</span>Request leave</a></div>`;
      // (it opens on Pending, or on the first status that has requests; a status chosen by a tap stays when the list is drawn again)
      const chosen = dashboardLeaveList.dataset.chosen;
      const show = STATUSES.some(([key]) => key === chosen) ? chosen : (STATUSES.find(([key]) => counts[key]) || STATUSES[0])[0];
      dashboardLeaveList.dataset.show = show;
      const leaveTabs = `<div class="dlc-tabs" role="tablist" aria-label="Requests by status">${STATUSES.map(([key, word]) => `<button type="button" role="tab" data-status="${key}" aria-selected="${key === show}"><i aria-hidden="true"></i>${word}<b>${counts[key]}</b></button>`).join('')}</div>`;
      const leaveNone = STATUSES.map(([key, word]) => (counts[key] ? '' : `<p class="dlc-none" data-status="${key}">No ${word.toLowerCase()} requests.</p>`)).join('');
      const leaveMore = STATUSES.map(([key, word]) => (counts[key] > 5 ? `<a class="dlc-all" data-status="${key}" href="/leave-requests.html?tab=history">See all ${counts[key]} ${word.toLowerCase()} <span aria-hidden="true">›</span></a>` : '')).join('');
      const placeIn = { pending: 0, approved: 0, rejected: 0, cancelled: 0 };
      dashboardLeaveList.innerHTML = leaveSummary + leaveTabs + allLeaves.map((item, index) => {
        const detailHref = '/leave-requests.html?tab=history' + (item.id != null ? '&message=leave-' + encodeURIComponent(item.id) : '');
        const status = item.status || 'Pending';
        const statusClass = 'status-' + toneOf(item);
        const tone = toneOf(item), place = placeIn[tone]++;
        return `
          <a class="card-item leave-request-item dashboard-leave-card${index >= leaveItems.length ? ' dlc-extra' : ''}${place >= 5 ? ' dlc-more' : ''}" href="${detailHref}" title="Open in Filings" data-leave-index="${index}" data-status="${tone}">
            <div class="leave-record-content">
              <div class="leave-record-header">
                <div class="leave-record-title-group">
                  <strong class="leave-record-title">${escapeHtml(item.leave_type || 'Leave')}</strong>
                  <span class="leave-record-dates leave-record-date-link">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <rect x="3" y="4" width="18" height="18" rx="2"></rect>
                      <path d="M16 2v4"></path>
                      <path d="M8 2v4"></path>
                      <path d="M3 10h18"></path>
                    </svg>
                    ${escapeHtml([leaveWhenParts(item).when, leaveWhenParts(item).length].filter(Boolean).join(' · '))}
                    <span class="leave-record-date-arrow" aria-hidden="true">↗</span>
                  </span>
                </div>
                <span class="status-pill ${statusClass}">${escapeHtml(status)}</span>
              </div>
              <div class="leave-record-reason">
                <span class="leave-record-label">Reason</span>
                <span class="leave-record-reason-text">${escapeHtml(item.reason || 'No reason provided')}</span>
              </div>
            </div>
            ${dashboardLeaveCardMobile(item)}
          </a>
        `;
      }).join('') + leaveNone + leaveMore;
      // Phones: tapping a request opens its details right here in a bottom sheet (desktop still opens Leave Requests);
      // tapping a status shows its requests, which slide in
      dashboardLeaveList.onclick = (event) => {
        const tab = event.target.closest('.dlc-tabs [data-status]');
        if (tab) {
          const key = tab.dataset.status;
          dashboardLeaveList.dataset.show = key;
          dashboardLeaveList.dataset.chosen = key;
          dashboardLeaveList.querySelectorAll('.dlc-tabs [data-status]').forEach((button) => button.setAttribute('aria-selected', String(button === tab)));
          if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            dashboardLeaveList.querySelectorAll(`a.dashboard-leave-card[data-status="${key}"]:not(.dlc-more), :is(.dlc-none, .dlc-all)[data-status="${key}"]`).forEach((el, i) => {
              el.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 260, delay: Math.min(i, 5) * 40, easing: 'cubic-bezier(.2, .8, .2, 1)', fill: 'backwards' });
            });
          }
          return;
        }
        const card = event.target.closest('a.dashboard-leave-card[data-leave-index]');
        if (!card || !window.matchMedia('(max-width: 700px)').matches) return;
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const item = allLeaves[Number(card.dataset.leaveIndex)];
        if (!item) return;
        event.preventDefault();
        openDashboardLeaveSheet(item, card);
      };
    }
  }

  // Phones: a leave request's details in a bottom sheet — the same design as the Leave Requests page
  // "Sep 23 – 30, 2026" + "8 days" (or "Mon, Feb 9, 2026" + "Half day" / "1 day")
  function leaveWhenParts(item) {
    const day = (value) => { const d = new Date(String(value || '').slice(0, 10) + 'T12:00:00'); return Number.isNaN(d.getTime()) ? null : d; };
    const start = day(item.start_date), end = day(item.end_date) || start;
    const halfDay = String(item.leave_type || '').toLowerCase() === 'half day';
    const md = (d) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    let when = formatLeaveWhen(item), length = '';
    if (start) {
      if (halfDay || !end || end <= start) {
        when = start.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
        length = halfDay ? 'Half day' : '1 day';
      } else {
        when = md(start) + ' – ' + (start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear() ? end.getDate() : md(end)) + ', ' + end.getFullYear();
        length = (Math.round((end - start) / 86400000) + 1) + ' days';
      }
    }
    return { when, length };
  }

  // Phones: a request as a card (the desktop layout above it is hidden there by CSS; owner 2026-10-26, "Date tile
  // cards"): a calendar-page date tile in the leave type's colour, the type with its icon, the status as a pill, the
  // dates in words with the days ("Fri, Oct 23 · 1 day", "Oct 29 – 30 · 2 days"), the reason in one line
  function dashboardLeaveCardMobile(item) {
    const status = item.status || 'Pending';
    const tone = leaveToneOf(status);
    const type = leaveTypeStyle(item.leave_type);
    const dayOf = (value) => { const d = new Date(String(value || '').slice(0, 10) + 'T12:00:00'); return Number.isNaN(d.getTime()) ? null : d; };
    const start = dayOf(item.start_date), end = dayOf(item.end_date) || start;
    const halfDay = String(item.leave_type || '').toLowerCase() === 'half day';
    const mon = (d) => d.toLocaleDateString('en-US', { month: 'short' });
    const year = (d) => (d.getFullYear() !== new Date().getFullYear() ? ', ' + d.getFullYear() : '');
    let when = '';
    if (start) {
      if (halfDay || !end || end <= start) when = start.toLocaleDateString('en-US', { weekday: 'short' }) + ', ' + mon(start) + ' ' + start.getDate() + year(start) + ' · ' + (halfDay ? 'Half day' : '1 day');
      else when = mon(start) + ' ' + start.getDate() + ' – ' + (mon(end) === mon(start) && end.getFullYear() === start.getFullYear() ? '' : mon(end) + ' ') + end.getDate() + year(end) + ' · ' + (Math.round((end - start) / 86400000) + 1) + ' days';
    }
    return `<div class="dlc" data-tone="${tone}" style="--type: ${type.accent}; --type-tint: ${type.tint}">
              <span class="dlc-tile" aria-hidden="true"><b>${start ? escapeHtml(mon(start).toUpperCase()) : '—'}</b><strong>${start ? start.getDate() : ''}</strong></span>
              <span class="dlc-main">
                <span class="dlc-row"><strong class="dlc-title"><i class="dlc-type" aria-hidden="true">${type.icon}</i><span>${escapeHtml(item.leave_type || 'Leave')}</span></strong><span class="dlc-status"><i aria-hidden="true"></i>${escapeHtml(status)}</span></span>
                <span class="dlc-when">${escapeHtml(when)}</span>
                ${item.reason ? `<span class="dlc-reason">${escapeHtml(item.reason)}</span>` : ''}
              </span>
            </div>`;
  }

  function openDashboardLeaveSheet(item, trigger) {
    document.querySelector('dialog.dashboard-leave-sheet')?.remove();
    const status = item.status || 'Pending';
    const tone = leaveToneOf(status);
    const type = leaveTypeStyle(item.leave_type);
    const halfDay = String(item.leave_type || '').toLowerCase() === 'half day';
    const longDate = (value) => {
      if (!value) return '—';
      const d = new Date(String(value).slice(0, 10) + 'T12:00:00');
      return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleDateString('en-US', { weekday: 'short', month: 'long', day: 'numeric', year: 'numeric' });
    };
    const time = item.leave_time ? new Date('1970-01-01T' + String(item.leave_time).slice(0, 5) + ':00').toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : 'Not specified';
    const days = item.start_date && item.end_date ? Math.max(1, Math.round((new Date(item.end_date) - new Date(item.start_date)) / 86400000) + 1) : 1;
    const tiles = halfDay
      ? [['Date', longDate(item.start_date)], ['Time', time], ['Duration', 'Half day']]
      : [['Start', longDate(item.start_date)], ['End', longDate(item.end_date)], ['Duration', days + ' day' + (days === 1 ? '' : 's')]];
    const decided = tone !== 'pending';
    const steps = [
      { label: 'Submitted', note: formatLeaveStamp(item.created_at) || 'Not available', state: 'done' },
      { label: 'Under review', note: formatLeaveStamp(item.reviewed_at) || (decided ? 'Reviewed by admin' : 'Waiting for admin'), state: decided || item.reviewed_at ? 'done' : 'current' },
      { label: tone === 'rejected' ? 'Rejected' : 'Approved', note: formatLeaveStamp(item.decided_at) || (decided ? (tone === 'rejected' ? 'Request declined' : 'Enjoy your time off') : 'Pending decision'), state: decided ? 'done ' + tone : item.reviewed_at ? 'current' : 'upcoming' }
    ];
    // (a cancelled leave: Submitted -> Under review -> Approved -> Cancelled)
    if (tone === 'cancelled') steps.splice(2, 1, { label: 'Approved', note: formatLeaveStamp(item.decided_at) || 'Approved by admin', state: 'done approved' }, { label: 'Cancelled', note: formatLeaveStamp(item.cancelled_at) || 'Cancelled by admin', state: 'done cancelled' });
    const nextNote = tone === 'pending'
      ? 'Your admin will review this request. You’ll get a notification when it’s decided.'
      : tone === 'cancelled' ? 'Your admin cancelled this leave after approving it. Its days are back in your leave credits.'
      : tone === 'approved' ? 'Your admin approved this leave.' : 'This request was declined. You can file a new request anytime.';
    const detailHref = '/leave-requests.html?tab=history' + (item.id != null ? '&message=leave-' + encodeURIComponent(item.id) : '');

    const dialog = document.createElement('dialog');
    dialog.className = 'leave-request-dialog dashboard-leave-sheet';
    dialog.dataset.tone = tone;
    dialog.setAttribute('aria-labelledby', 'dashboardLeaveSheetTitle');
    dialog.tabIndex = -1;
    const visual = leaveStatusVisual(tone);
    dialog.style.setProperty('--ld-accent', visual.accent);
    dialog.style.setProperty('--ld-tint', visual.tint);
    dialog.innerHTML = `
      <header class="leave-dialog-head dsv-head">
        <span class="dsv-icon" aria-hidden="true">${visual.icon}</span>
        <div class="dsv-head-text">
          <span class="dsv-eyebrow">Leave request</span>
          <h3 id="dashboardLeaveSheetTitle">${escapeHtml(item.leave_type || 'Leave')}</h3>
          <span class="dsv-status dsv-status-${tone}">${escapeHtml(status)}</span>
        </div>
      </header>
      <div class="dsv-body">
        <ol class="dsv-steps" aria-label="Request progress">
          ${steps.map((step) => `<li class="dsv-step ${step.state}"><span class="dsv-step-dot" aria-hidden="true"></span><strong>${escapeHtml(step.label)}</strong><small>${escapeHtml(step.note)}</small></li>`).join('')}
        </ol>
        <dl class="dsv-tiles">
          ${tiles.map(([label, value]) => `<div class="dsv-tile"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}
        </dl>
        <section class="dsv-block">
          <h4>Reason</h4>
          <p>${escapeHtml(item.reason || 'No reason provided for this leave request.')}</p>
        </section>
      </div>
      <footer class="dsv-foot">
        ${decided
          ? `<p class="dsv-hint"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M8 9h8M8 13h5"/></svg><span>${tone === 'approved'
              ? (String(item.admin_message || '').trim() ? 'Your admin left a note on this approval. Tap <b>Open in Filings</b> to read it.' : 'Tap <b>Open in Filings</b> to see why it was approved.')
              : tone === 'cancelled' ? 'Want to know why it was cancelled? Tap <b>Open in Filings</b> to read your admin’s reason.'
              : 'Want to know why it was rejected? Tap <b>Open in Filings</b> to read your admin’s note.'}</span></p>`
          : `<p>${escapeHtml(nextNote)}</p>`}
        <a class="dsv-link" href="${detailHref}">Open in Filings <span aria-hidden="true">→</span></a>
      </footer>`;
    const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // No close button: swipe the sheet down, tap outside it, or use Back / Esc
    const close = (options = {}) => {
      if (!dialog.open || dialog.dataset.closing) return;
      // Already swiped off-screen: close right away instead of sliding it back in and down again
      if (options.swiped || reduced()) { dialog.close(); return; }
      dialog.dataset.closing = 'true';
      const slide = dialog.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(100%)' }], { duration: 200, easing: 'ease-in', fill: 'forwards' });
      slide.finished.catch(() => {}).then(() => { if (dialog.open) dialog.close(); });
    };
    dialog.addEventListener('cancel', (event) => { event.preventDefault(); close(); });
    dialog.addEventListener('click', (event) => { if (event.target === dialog) close(); }); // tap outside the sheet
    dialog.querySelector('.dsv-link')?.addEventListener('click', (event) => {
      // Remember where the sheet's top edge is, so the Leave Requests sheet can glide up from the same spot
      try { sessionStorage.setItem('leave-sheet-handoff', JSON.stringify({ ...item, __sheetTop: Math.round(dialog.getBoundingClientRect().top) })); } catch {}
      if (reduced() || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || dialog.classList.contains('is-leaving')) return;
      event.preventDefault();
      dialog.classList.add('is-leaving');
      const href = event.currentTarget.href;
      setTimeout(() => { window.location.href = href; }, 260);
    });
    dialog.addEventListener('close', () => { dialog.remove(); if (trigger?.isConnected) trigger.focus({ preventScroll: true }); });
    document.body.append(dialog);
    attachSheetSwipe(dialog, close);
    dialog.showModal();
    dialog.focus({ preventScroll: true });
  }

  let notificationRefreshing = false;
  let notificationPending = false;
  let notificationLive = false;
  let notificationError = '';
  // Phone side panel: the chosen filter chip, and which items were unread when the panel was opened
  let notificationPanelFilter = 'all';
  let notificationPanelUnread = null;
  let notificationPanelNewCount = 0;
  let closeNotificationPanelAnimated = null; // set by the phone side-panel setup below
  async function refreshNotificationMessages() {
    if (notificationRefreshing) { notificationPending = true; return; }
    notificationRefreshing = true;
    const previous = JSON.stringify(notificationItems);
    try {
      const response = await fetch('/api/notifications');
      if (response.status === 401 && !signedOutPage) {
        // The server no longer recognises this sign-in: go to the login page
        // rather than showing pages with their records silently missing.
        try { localStorage.removeItem('hr-platform-current-user'); } catch {}
        window.location.replace('/login.html?expired=1');
        return;
      }
      const feed = await response.json();
      if (!response.ok) throw new Error(feed.message || 'Unable to load notifications.');
      if (!Array.isArray(feed.items)) throw new Error('Notification service unavailable.');
      mergeNoticeMarks(feed.items, feed.marks);
      settleNotificationParts(feed.items);
      const clearedKeys = new Set(getClearedNotificationKeys());
      notificationItems = feed.items.filter((item) => !clearedKeys.has(item.key));
      if (notificationItems.length) notificationUndoKeys = null;
      notificationError = '';
      if (document.getElementById('dashboardAnnouncementsList') || document.getElementById('dashboardLeaveList')) {
        const [announcements, leaves] = await Promise.all([fetchJson('/api/announcements'), fetchJson('/api/leave-requests')]);
        renderDashboardContent(Array.isArray(announcements) ? announcements : [], Array.isArray(leaves) ? leaves.filter(l => String(l.employee_id) === String(employeeId)) : []);
      }
    } catch (error) {
      notificationError = error.message || 'Unable to load notifications.';
    }
    renderNotificationDropdown(); syncNotificationBadge(); renderNotificationsPage();
    if (previous !== JSON.stringify(notificationItems) && window.location.search.includes('message=')) showNotificationAnnouncement();
    notificationRefreshing = false;
    if (notificationPending) { notificationPending = false; refreshNotificationMessages(); }
  }

  // Where a notice is acted on, from its link, in plain words (noticePage below; it was the notice window's button).
  function noticeAction(item) {
    if (!item || !item.href) return null;
    let url;
    try { url = new URL(item.href, window.location.origin); } catch { return null; }
    if (url.origin !== window.location.origin) return null;
    const page = url.pathname.replace(/^\//, '');
    const label = page === 'leave-requests.html' ? (url.searchParams.get('tab') === 'history' ? 'Open Leave history' : 'Open Leave')
      : { 'employee-overtime.html': 'Open Overtime', 'employee-leaves.html': 'Open Incident reports', 'employee-payroll.html': 'Open Payroll', 'attendance-calendar.html': 'Open Attendance', 'employee-attendance.html': 'Open Attendance' }[page];
    return label ? { href: url.pathname + url.search + url.hash, label } : null;
  }

  // Computers: an employee's notice (the bell, the Notifications page) goes straight to the page it is about instead of
  // the notice window first (owner 2026-10-28: "when the user click it on the web version it will go to the module that
  // notification"); an announcement opens itself on the Announcements page. Phones keep the window, and so does a notice
  // with no page of its own. '' = open the window.
  function noticePage(item) {
    if (!item || window.matchMedia('(max-width: 700px)').matches) return '';
    const announcementId = item.meta === 'Announcements' ? String(item.key).replace(/^announcement-/, '') : '';
    if (/^\d+$/.test(announcementId)) return '/announcements.html?announcement=' + encodeURIComponent(announcementId);
    return noticeAction(item)?.href || '';
  }
  function goToNoticePage(href) {
    const url = new URL(href, window.location.origin);
    // (the page already open: a # alone would not load it again)
    if (url.pathname + url.search === window.location.pathname + window.location.search) { if (url.hash) window.location.hash = url.hash; window.location.reload(); }
    else window.location.href = url.pathname + url.search + url.hash;
  }

  // A leave notice's parts in the notice window (computers; owner 2026-10-26, "Date tile + summary"): a calendar-page
  // date tile, the type as its coloured badge (the icons of leave-type-badges.js), the status as a pill, the dates in
  // words with the days (counted as the Leave history counts them), and the admin's reply. notifications.js sends them.
  const NOTICE_LEAVE_ICONS = Object.fromEntries(Object.entries({
    sick: '<rect x="3" y="6" width="18" height="14" rx="3"/><path d="M9 6V4h6v2M12 10v6M9 13h6"/>',
    vacation: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    emergency: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4M12 17h.01"/>',
    family: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8Z"/>',
    halfday: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18Z" fill="currentColor"/>',
    other: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Z"/><path d="M14 3v6h6"/>'
  }).map(([kind, paths]) => [kind, '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths + '</svg>']));
  function noticeLeave(leave) {
    const dayOf = (ymd) => { const d = new Date(String(ymd || '').slice(0, 10) + 'T12:00:00'); return Number.isNaN(d.getTime()) ? null : d; };
    const start = dayOf(leave && leave.start), end = dayOf(leave && leave.end) || start;
    if (!start) return '';
    const name = String(leave.type || 'Leave'), lower = name.toLowerCase();
    const kind = /sick/.test(lower) ? 'sick' : /vacation/.test(lower) ? 'vacation' : /emergency/.test(lower) ? 'emergency' : /paternity|maternity/.test(lower) ? 'family'
      : /half/.test(lower) ? 'halfday' : 'other';
    const word = String(leave.status || '');
    // (a cancelled leave - 2026-11-09 - in the rejected colour, the bell's "not going ahead", with its own word)
    const cancelled = /^cancel/i.test(word.trim());
    const status = cancelled || /reject|declin|denied|not approved/i.test(word) ? 'rejected' : /approved/i.test(word) ? 'approved' : 'pending';
    const on = (d, options) => d.toLocaleDateString('en-US', options);
    const wmd = { weekday: 'short', month: 'short', day: 'numeric' }, wmdy = { ...wmd, year: 'numeric' };
    let when;
    if (kind === 'halfday') when = on(start, wmdy) + ' · Half day' + (leave.time ? ', ' + new Date('1970-01-01T' + leave.time + ':00').toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '');
    else {
      const days = Math.max(1, Math.round((end - start) / 86400000) + 1);
      when = (days === 1 ? on(start, wmdy) : on(start, start.getFullYear() === end.getFullYear() ? wmd : wmdy) + ' – ' + on(end, wmdy)) + ' · ' + days + ' day' + (days === 1 ? '' : 's');
    }
    return '<div class="nw-leave" data-status="' + status + '">' +
      '<span class="nw-tile" aria-hidden="true"><b>' + on(start, { month: 'short' }).toUpperCase() + '</b><strong>' + start.getDate() + '</strong></span>' +
      '<div class="nw-leave-main"><div class="nw-leave-top"><span class="nw-type" data-leave-type="' + kind + '">' + NOTICE_LEAVE_ICONS[kind] + '<span>' + escapeHtml(name) + '</span></span>' +
      '<span class="nw-status">' + (cancelled ? 'Cancelled' : { approved: 'Approved', rejected: 'Rejected', pending: 'Pending' }[status]) + '</span></div>' +
      '<span class="nw-leave-when">' + escapeHtml(when) + '</span></div>' +
      (leave.reply ? '<div class="nw-reply"><span>Admin reply</span><p>' + escapeHtml(leave.reply) + '</p></div>' : '') + '</div>';
  }

  // A notice's icon = the side-menu icon of the page it opens, on computers and phones, for the employee and the admin
  // (owner 2026-11-10, a picture of the notices' clock / calendar / banknote icons: "can you make the icon represents their icons both web and mobile" - chose "Its page's menu icon"). Taken from this page's own menu, so it is always the same picture as there. A page that is not in the
  // menu counts as the menu page it belongs to; a notice that opens no menu page keeps its group's icon below.
  function noticeMenuIcon(href) {
    const ALIAS = { '/attendance-calendar.html': '/employee-attendance.html', '/attendance-time.html': '/employee-attendance.html', '/employee-leaves.html': '/leave-requests.html',
      '/employee-overtime.html': '/leave-requests.html', '/employee-incidents.html': '/leave-requests.html', '/admin-pay-setup.html': '/admin-payroll.html' };
    const cache = noticeMenuIcon.cache || (noticeMenuIcon.cache = new Map());
    let path = '';
    try { path = new URL(String(href || ''), window.location.origin).pathname; } catch { return ''; }
    path = ALIAS[path] || path;
    if (!path || path === '/') return '';
    if (cache.has(path)) return cache.get(path);
    const link = [...document.querySelectorAll('.sidebar nav a[href]')].find((a) => { try { return new URL(a.getAttribute('href'), window.location.origin).pathname === path; } catch { return false; } });
    const paths = link?.querySelector('svg.nav-icon')?.innerHTML.trim() || '';
    if (paths) cache.set(path, paths);
    return paths;
  }
  function noticeIcon(item, icons) {
    const paths = noticeMenuIcon(item && item.href);
    return paths ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + paths + '</svg>' : (icons[item && item.meta] || '◈');
  }

  // Category icons shared by the bell dropdown and the Notifications page.
  function notificationIconMap() {
    const iconPaths = {
      Messages:'<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m3 6 9 7 9-7"/>',
      Leave:'<rect x="4" y="5" width="16" height="16" rx="3"/><path d="M8 3v4m8-4v4M4 11h16m-11 5 2 2 4-4"/>',
      Incidents:'<path d="m10.3 4-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3l-8-14a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4m0 4h.01"/>',
      Attendance:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
      Late:'<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M5 3 2 6m17-3 3 3"/>',
      Absent:'<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>',
      Announcements:'<path d="m3 10 17-6v16L3 14v-4Zm4 5 2 6h3l-2-5"/>',
      Payroll:'<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><circle cx="12" cy="12" r="2.5"/><path d="M6 9.5v5M18 9.5v5"/>'
    };
    return Object.fromEntries(Object.entries(iconPaths).map(([category, paths]) => [category, '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">'+paths+'</svg>']));
  }

  function renderNotificationDropdown() {
    if (!notificationDropdown) return;

    const scrollTop = notificationDropdown.querySelector('.notification-feed-list')?.scrollTop || 0;
    const panelScrollTop = notificationDropdown.querySelector('.npanel-list')?.scrollTop || 0;
    const admin = storedUserIdentity?.role === 'admin';
    const icons = notificationIconMap();
    const panelHtml = notificationPanelHtml(icons);
    notificationDropdown.innerHTML = '<div class="notification-feed-head"><div><strong>' + (admin ? 'Admin notifications' : 'Your notifications') + '</strong>' +
      '<span class="npanel-title">Notifications' + (notificationLive ? '<i class="npanel-live" title="New notifications appear by themselves" aria-hidden="true"></i>' : '') + (notificationPanelNewCount ? '<em>' + notificationPanelNewCount + ' new</em>' : '') + '</span><small>' + (admin ? 'Employee activity & requests' : 'Announcements & your leave updates') + '</small></div><span class="notification-head-actions"><span class="notification-live" role="status">'+(notificationLive ? '● Live' : 'Auto updates')+'</span>' +
      (notificationItems.length ? '<button type="button" class="notification-clear" data-notification-clear aria-label="Clear all notifications" title="Clear all notifications"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 12H3M16 6H3M16 18H3M19 10l-4 4M15 10l4 4"/></svg><span>Clear all</span></button>' : '') +
      '</span></div>' +
      (admin ? '<p class="notification-feed-note is-info">Attendance: today · Manila time · Recorded absences only</p>' : '') +
      (notificationError ? '<p class="notification-feed-note" role="status">'+escapeHtml(notificationError)+'</p>' : '') +
      '<div class="notification-feed-list">' + (notificationItems.length ? notificationItems.map(item =>
        '<a class="notification-item" href="'+escapeHtml(item.href)+'" data-message-key="'+escapeHtml(item.key)+'" data-category="'+escapeHtml(item.meta)+'" title="'+escapeHtml(item.content)+'"><span class="notification-row-icon" aria-hidden="true">'+noticeIcon(item, icons)+'</span><span class="notification-row-copy"><strong>'+escapeHtml(item.title)+'</strong><span>'+escapeHtml(item.content)+'</span><small>'+(item.timestamp ? escapeHtml(new Date(item.timestamp).toLocaleString('en-US',{timeZone:'Asia/Manila',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})) : 'Update')+'</small></span><span class="notification-category">'+escapeHtml(item.meta)+'</span><span class="notification-chevron" aria-hidden="true">›</span></a>'
      ).join('') : notificationUndoKeys && !notificationError
        ? '<div class="notification-feed-empty is-cleared"><b>Notifications cleared</b><span>New updates will still show up here.</span><button type="button" class="notification-undo" data-notification-undo>Undo</button></div>'
        : '<p class="notification-feed-empty">'+(notificationError ? 'Waiting for connection…' : 'You’re all caught up. No notifications yet.')+'</p>') + '</div>' +
      panelHtml;
    notificationDropdown.querySelector('.notification-feed-list').scrollTop = scrollTop;
    const panelList = notificationDropdown.querySelector('.npanel-list');
    if (panelList) panelList.scrollTop = panelScrollTop;
    placeNotificationGlider();

    notificationDropdown.querySelectorAll('.notification-item').forEach((item) => {
      item.addEventListener('click', (event) => {
        const messageKey = item.getAttribute('data-message-key');
        rememberActiveNotification(messageKey);
        markNotificationsRead();
        highlightActiveNotification();
        try {
          sessionStorage.removeItem(notificationDismissedStorageKey);
        } catch {
          // Ignore storage errors.
        }

        // (a notice marked page - "Admin replied to your comment" - opens its page like an admin's, not the small popup)
        const found = notificationItems.find((entry) => entry.key === messageKey);
        if (!admin && !(found && found.page)) {
          event.preventDefault();
          const page = noticePage(found);
          if (page) { goToNoticePage(page); return; }
          if (closeNotificationPanelAnimated && window.matchMedia('(max-width: 700px)').matches) closeNotificationPanelAnimated();
          else {
            notificationDropdown.setAttribute('hidden', '');
            notificationToggle?.setAttribute('aria-expanded', 'false');
          }
          if (found) openNotificationPopup(found);
        }
      });
    });

    highlightActiveNotification();
  }


  // Moves the highlight behind the selected filter chip; with `from` (the old chip's box) it slides across
  function placeNotificationGlider(from) {
    const chips = notificationDropdown?.querySelector('.npanel-chips');
    const glider = chips?.querySelector('.npanel-glider');
    const active = chips?.querySelector('.npanel-chip[aria-pressed="true"]');
    if (!glider || !active || !active.offsetWidth) return;
    // top: how far the chip's line sits below the first line (0 when the chips fit on one line, as on phones)
    const lineOf = (chip) => chip.offsetTop - (chips.querySelector('.npanel-chip')?.offsetTop || 0);
    const to = { left: active.offsetLeft, top: lineOf(active), width: active.offsetWidth };
    const place = (box) => { glider.style.width = box.width + 'px'; glider.style.transform = 'translate(' + box.left + 'px, ' + (box.top || 0) + 'px)'; };
    glider.style.transition = 'none';
    place(from || to);
    glider.classList.add('is-placed');
    if (!from || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { place(to); return; }
    void glider.offsetWidth;
    glider.style.transition = '';
    place(to);
  }

  // Phones: the side panel's own list — filter chips, Today / Yesterday / Earlier, tinted icons, relative time,
  // unread dots. (The classic list above stays in the page for desktop and for read tracking; CSS shows one or the other.)
  function notificationPanelHtml(icons) {
    const readKeys = new Set(getReadNotificationKeys());
    const unread = (item) => (notificationPanelUnread ? notificationPanelUnread.has(item.key) : !readKeys.has(item.key));
    // computers: the same tiles as phones (since 2026-11-10; tabs All · Unread · each category before), and "Mark all read" at the foot
    const web = window.matchMedia('(min-width: 701px)').matches;
    const categories = [...new Set(notificationItems.map((item) => item.meta).filter(Boolean))];
    // phones: the tiles are the groups this person always has, in a fixed order, then any other group that has notices - so
    // they stay, at 0, after "Clear all" (owner 2026-11-10, pictures of the "All notifications" card and of the tiles: "removed this, also when the user click the clear all the 2nd picture only clear the numbers and the notification not the cards")
    const panelAdmin = storedUserIdentity?.role === 'admin';
    const BASE_GROUPS = panelAdmin ? ['Attendance', 'Leave', 'Payroll', 'Incidents', 'Announcements', 'Security'] : ['Attendance', 'Leave', 'Payroll', 'Announcements'];
    const tileGroups = [...BASE_GROUPS, ...categories.filter((name) => !BASE_GROUPS.includes(name))];
    // (computers too since owner 2026-11-10: "what i mean on the web version of it, both employee and admin panel" - their All · Unread · group tabs gave way to the same tiles)
    if (notificationPanelFilter !== 'all' && !tileGroups.includes(notificationPanelFilter)) notificationPanelFilter = 'all';
    const visible = notificationItems.filter((item) => notificationPanelFilter === 'all' || (notificationPanelFilter === 'unread' ? unread(item) : item.meta === notificationPanelFilter));
    const unreadCount = notificationItems.filter(unread).length;
    notificationPanelNewCount = unreadCount;
    // Shorter body text: readable dates, no status repeated from the title, nothing that just repeats the title
    const niceDate = (y, m, d) => new Date(+y, +m - 1, +d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    const tidyText = (item) => {
      let text = String(item.content || '').trim();
      text = text.replace(/(\d{4})-(\d{2})-(\d{2}) to (\d{4})-(\d{2})-(\d{2})/g, (all, y1, m1, d1, y2, m2, d2) => {
        if (all.slice(0, 10) === all.slice(-10)) return niceDate(y1, m1, d1);
        const a = new Date(+y1, +m1 - 1, +d1), b = new Date(+y2, +m2 - 1, +d2);
        const md = (d) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        return y1 === y2 ? md(a) + ' – ' + (m1 === m2 ? b.getDate() : md(b)) + ', ' + y2 : niceDate(y1, m1, d1) + ' – ' + niceDate(y2, m2, d2);
      }).replace(/(\d{4})-(\d{2})-(\d{2})/g, (all, y, m, d) => niceDate(y, m, d));
      const status = text.match(/\s*·\s*(Approved|Rejected|Pending)\s*$/i);
      if (status && new RegExp(status[1], 'i').test(item.title || '')) text = text.slice(0, status.index);
      return text.toLowerCase() === String(item.title || '').trim().toLowerCase() ? '' : text;
    };

    const dayKey = (value) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value));
    const today = dayKey(Date.now());
    const yesterday = dayKey(Date.now() - 86400000);
    const groupOf = (item) => {
      if (!item.timestamp) return 'Earlier';
      const key = dayKey(item.timestamp);
      return key === today ? 'Today' : key === yesterday ? 'Yesterday' : 'Earlier';
    };
    const ago = (ts) => {
      if (!ts) return '';
      const minutes = Math.round((Date.now() - ts) / 60000);
      if (minutes < 1) return 'Just now';
      if (minutes < 60) return minutes + 'm ago';
      if (minutes < 1440) return Math.round(minutes / 60) + 'h ago';
      if (minutes < 10080) return Math.round(minutes / 1440) + 'd ago';
      return new Date(ts).toLocaleDateString('en-US', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric' });
    };
    // Leave rows take their colour from the decision; everything else from its category
    const tone = (item) => {
      if (item.meta === 'Leave') {
        const text = (item.title || '') + ' ' + (item.content || '');
        // (a cancelled leave, 2026-11-09: "Leave Cancelled", or "· Cancelled" in an admin's notice - the rejected colour)
        if (/^Leave Cancelled$/i.test(item.title || '') || /· Cancelled( ·|$)/.test(item.content || '')) return 'rejected';
        return /approved/i.test(text) ? 'approved' : /rejected/i.test(text) ? 'rejected' : 'pending';
      }
      return { Announcements: 'announcement', Messages: 'message', Incidents: 'incident', Attendance: 'attendance', Late: 'late', Absent: 'absent' }[item.meta] || 'other';
    };

    // Phones: ICON TILES - each group a tile with its side-menu icon, a big count and its name, in its own colour
    // (employee-mobile-header.css; owner 2026-11-10, "i don't like the current one replace it with a modern look and a impact
    // design on it" - chose "Icon tiles"). No "All notifications" card: nothing chosen = everything shows, and a tap on the
    // chosen tile shows everything again (owner 2026-11-10, pictures of the "All notifications" card and of the tiles: "removed this, also when the user click the clear all the 2nd picture only clear the numbers and the notification not the cards").
    // A tile's icon is its group's page in the menu (the same picture whether it has notices or not).
    const GROUP_PAGE = panelAdmin
      ? { Attendance: '/admin-overtime.html', Leave: '/admin-leaves.html', Payroll: '/admin-payroll.html', Incidents: '/admin-incidents.html', Announcements: '/admin-announcements.html', Security: '/admin-employees.html', Late: '/admin-employees.html', Absent: '/admin-employees.html' }
      : { Attendance: '/employee-attendance.html', Leave: '/leave-requests.html', Payroll: '/employee-payroll.html', Incidents: '/leave-requests.html', Announcements: '/announcements.html' };
    // (on computers as well - notification-panel-web.css - owner 2026-11-10: "what i mean on the web version of it, both employee and admin panel")
    const tiles = '<div class="npanel-chips is-tiles" role="group" aria-label="Filter notifications" data-tiles="' + tileGroups.length + '"><span class="npanel-glider" aria-hidden="true"></span>' +
        tileGroups.map((name) => {
          const mine = notificationItems.filter((item) => item.meta === name);
          return '<button type="button" class="npanel-chip' + (mine.length ? '' : ' is-zero') + '" data-filter="' + escapeHtml(name) + '" data-cat="' + escapeHtml(name.toLowerCase()) + '" aria-pressed="' + (name === notificationPanelFilter) + '">' +
            '<i class="npanel-chip-ico" aria-hidden="true">' + noticeIcon({ href: GROUP_PAGE[name] || (mine[0] && mine[0].href) || '', meta: name }, icons) + '</i><span>' + mine.length + '</span><b class="npanel-chip-name">' + escapeHtml(name).replace(/^(Announce)(ments)$/, '$1&shy;$2') + '</b></button>';
          // (a soft hyphen: "Announcements" is wider than a tile of three, so it may go onto two lines as "Announce-" / "ments")
        }).join('') + '</div>';
    const chips = tiles; // (the old tabs - All · Unread · each group - gave way to the tiles on computers too, 2026-11-10)

    // the name of the employee a notice is about stands out in its text (admins)
    const nameMarked = (item, html) => {
      const name = item.person && item.person.name ? escapeHtml(item.person.name) : '', at = name ? html.indexOf(name) : -1;
      return at < 0 ? html : html.slice(0, at) + '<b class="npanel-name">' + name + '</b>' + html.slice(at + name.length);
    };

    let body;
    if (!visible.length && notificationUndoKeys && !notificationError) {
      // Just cleared: say so, and offer Undo
      body = '<div class="npanel-empty is-cleared"><span aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg></span><strong>Notifications cleared</strong>' +
        '<p>New updates will still show up here.</p><button type="button" class="notification-undo" data-notification-undo>Undo</button></div>';
    } else if (!visible.length) {
      body = '<div class="npanel-empty"><span aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg></span><strong>' +
        (notificationError && !notificationItems.length ? 'Can’t load notifications' : 'You’re all caught up') + '</strong><p>' +
        (notificationError && !notificationItems.length ? 'This panel updates automatically once you’re back online.' : 'New announcements and updates will show up here.') + '</p></div>';
    } else {
      let order = 0;
      const step = () => Math.min(order++, 10);
      body = ['Today', 'Yesterday', 'Earlier'].map((name) => [name, visible.filter((item) => groupOf(item) === name)]).filter(([, items]) => items.length)
        .map(([name, items]) => '<h3 class="npanel-group" style="--i:' + step() + '">' + name + '</h3><ul class="npanel-items">' + items.map((item) => {
          const isUnread = unread(item);
          return '<li><a class="npanel-item' + (isUnread ? ' is-unread' : '') + '" style="--i:' + step() + '" href="' + escapeHtml(item.href || '#') + '" data-message-key="' + escapeHtml(item.key) + '" data-tone="' + tone(item) + '">' +
            // a notice about one employee (admins): their photo, or their initials, with the notice's icon as a small badge
            (item.person
              ? '<span class="npanel-icon npanel-person" aria-hidden="true"><b>' + escapeHtml(initials(item.person.name)) + '</b>' +
                (item.person.photo ? '<img src="' + escapeHtml(item.person.photo) + '" alt="" decoding="async">' : '') +
                '<i class="npanel-badge">' + noticeIcon(item, icons) + '</i></span>'
              : '<span class="npanel-icon" aria-hidden="true">' + noticeIcon(item, icons) + '</span>') +
            '<span class="npanel-copy"><span class="npanel-top"><strong>' + escapeHtml(item.title) + '</strong></span>' +
            (tidyText(item) || item.acknowledge ? '<span class="npanel-text">' + noticeAckTag(item) + nameMarked(item, escapeHtml(tidyText(item))) + '</span>' : '') + '</span>' +
            // Time (and the unread dot under it) sit in their own right-hand column, lined up on every row;
            // the category chip above them shows on the web only (topbar.css)
            '<span class="npanel-meta">' + (item.meta ? '<span class="npanel-cat" data-category="' + escapeHtml(item.meta) + '">' + escapeHtml(item.meta) + '</span>' : '') + '<time' + (item.timestamp ? ' datetime="' + new Date(item.timestamp).toISOString() + '"' : '') + '>' + ago(item.timestamp) + '</time>' +
            (isUnread ? '<span class="npanel-dot" aria-label="New"></span>' : '') + '</span>' +
            '</a></li>';
        }).join('') + '</ul>').join('');
    }
    const foot = web && unreadCount
      ? '<div class="npanel-foot"><button type="button" class="npanel-mark-read" data-notification-mark-read><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12.5 6.5 17 15 8.5M13 15.5l1.5 1.5L23 8.5"/></svg>Mark all read</button></div>'
      : '';
    return '<div class="npanel">' + chips + '<div class="npanel-list">' + body + '</div>' + foot + '</div>';
  }

  // Notifications page (notifications.html): full-screen feed with filters, day groups and read state.
  let notificationsPageFilter = 'all';
  let notificationsPageBound = false;
  let notificationsPageUnreadAtOpen = null;
  function renderNotificationsPage() {
    const page = document.getElementById('notificationsPage');
    if (!page) return;
    const list = document.getElementById('notificationsPageList');
    const readKeys = new Set(getReadNotificationKeys());
    // Items unread when the page opened keep their highlight until tapped or "Mark all as read".
    if (notificationsPageUnreadAtOpen === null && (notificationItems.length || notificationError)) {
      notificationsPageUnreadAtOpen = new Set(notificationItems.filter((item) => !readKeys.has(item.key)).map((item) => item.key));
    }
    const unreadSet = notificationsPageUnreadAtOpen || new Set();
    notificationItems.forEach((item) => { if (!readKeys.has(item.key) && !unreadSet.has(item.key) && notificationsPageUnreadAtOpen) unreadSet.add(item.key); });
    const unreadCount = notificationItems.filter((item) => unreadSet.has(item.key) && !readKeys.has(item.key)).length;
    document.getElementById('notificationsUnreadCount').textContent = unreadCount;
    document.getElementById('notificationsPageSummary').textContent = notificationError
      ? notificationError
      : notificationItems.length ? (unreadCount ? unreadCount + ' unread · ' : 'All caught up · ') + notificationItems.length + ' update' + (notificationItems.length === 1 ? '' : 's') : 'You’re all caught up.';
    document.getElementById('notificationsMarkAll').disabled = !unreadCount;
    page.querySelectorAll('[data-np-filter]').forEach((button) => button.setAttribute('aria-selected', String(button.dataset.npFilter === notificationsPageFilter)));

    const visible = notificationItems.filter((item) => {
      if (notificationsPageFilter === 'unread') return unreadSet.has(item.key) && !readKeys.has(item.key);
      if (notificationsPageFilter === 'all') return true;
      return item.meta === notificationsPageFilter;
    });
    const icons = notificationIconMap();
    const dayKey = (value) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value));
    const today = dayKey(Date.now());
    const yesterday = dayKey(Date.now() - 86400000);
    const groupOf = (item) => {
      if (!item.timestamp) return 'Earlier';
      const key = dayKey(item.timestamp);
      return key === today ? 'Today' : key === yesterday ? 'Yesterday' : 'Earlier';
    };
    const ago = (ts) => {
      if (!ts) return '';
      const minutes = Math.round((Date.now() - ts) / 60000);
      if (minutes < 1) return 'Just now';
      if (minutes < 60) return minutes + 'm ago';
      if (minutes < 1440) return Math.round(minutes / 60) + 'h ago';
      if (minutes < 10080) return Math.round(minutes / 1440) + 'd ago';
      return new Date(ts).toLocaleDateString('en-US', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric' });
    };
    const tone = (meta) => ({ Leave: 'leave', Announcements: 'announcement', Messages: 'message', Incidents: 'incident', Attendance: 'attendance', Late: 'late', Absent: 'absent' }[meta] || 'other');
    if (!visible.length) {
      const empty = notificationError && !notificationItems.length
        ? ['Can’t load notifications', 'Check your connection. This page updates automatically.']
        : notificationsPageFilter === 'unread' ? ['You’re all caught up', 'No unread notifications right now.']
        : notificationsPageFilter === 'all' ? ['No notifications yet', 'Announcements and leave updates will appear here.']
        : ['Nothing here yet', 'No ' + notificationsPageFilter.toLowerCase() + ' notifications.'];
      list.innerHTML = `<div class="np-empty"><span aria-hidden="true">✓</span><strong>${empty[0]}</strong><p>${empty[1]}</p></div>`;
    } else {
      const groups = ['Today', 'Yesterday', 'Earlier'].map((name) => [name, visible.filter((item) => groupOf(item) === name)]).filter(([, items]) => items.length);
      list.innerHTML = groups.map(([name, items]) => `
        <h2 class="np-group">${name}</h2>
        <ul class="np-items">${items.map((item) => {
          const unread = unreadSet.has(item.key) && !readKeys.has(item.key);
          return `<li><a class="np-item${unread ? ' is-unread' : ''}" href="${escapeHtml(item.href || '#')}" data-np-key="${escapeHtml(item.key)}" data-tone="${tone(item.meta)}">
            <span class="np-icon" aria-hidden="true">${noticeIcon(item, icons)}</span>
            <span class="np-copy">
              <strong>${escapeHtml(item.title)}</strong>
              <span class="np-text">${noticeAckTag(item)}${escapeHtml(item.content)}</span>
              <span class="np-meta"><span class="np-tag">${escapeHtml(item.meta || 'Update')}</span><time datetime="${item.timestamp ? new Date(item.timestamp).toISOString() : ''}">${ago(item.timestamp)}</time></span>
            </span>
            ${unread ? '<span class="np-dot" aria-label="Unread"></span>' : ''}
          </a></li>`;
        }).join('')}</ul>`).join('');
    }

    if (notificationsPageBound) return;
    notificationsPageBound = true;
    page.querySelector('.np-filters').addEventListener('click', (event) => {
      const button = event.target.closest('[data-np-filter]');
      if (!button) return;
      notificationsPageFilter = button.dataset.npFilter;
      renderNotificationsPage();
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) list.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'ease-out' });
    });
    document.getElementById('notificationsMarkAll').addEventListener('click', () => {
      saveReadNotificationKeys([...getReadNotificationKeys(), ...notificationItems.map((item) => item.key)]);
      syncNotificationBadge();
      renderNotificationsPage();
    });
    document.getElementById('notificationsBack').addEventListener('click', () => {
      const cameFromApp = document.referrer && new URL(document.referrer).origin === window.location.origin && !/\/notifications\.html/.test(document.referrer);
      if (cameFromApp && window.history.length > 1) window.history.back();
      else window.location.href = '/employee-dashboard.html';
    });
    list.addEventListener('click', (event) => {
      const link = event.target.closest('[data-np-key]');
      if (!link) return;
      const key = link.dataset.npKey;
      saveReadNotificationKeys([...getReadNotificationKeys(), key]);
      rememberActiveNotification(key);
      syncNotificationBadge();
      const found = notificationItems.find((entry) => entry.key === key);
      if (found && storedUserIdentity?.role !== 'admin' && !found.page) {
        event.preventDefault();
        const page = noticePage(found);
        if (page) { goToNoticePage(page); return; }
        renderNotificationsPage();
        openNotificationPopup(found);
      }
    });
  }

  // Web: a window's × presses in, turns rose and spins a quarter turn, and the window closes a beat later so the
  // spin is seen (phones, reduced motion and Esc close straight away)
  function spinCloseButton(button, close) {
    const animate = window.matchMedia('(min-width: 701px)').matches && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!animate || !button) { close(); return; }
    if (button.classList.contains('is-spinning')) return;
    button.classList.add('is-spinning');
    setTimeout(close, 170);
  }

  // The bell's preview of a notice (redesigned 2026-10-20, owner: "can we edit it with professional ui"): its kind - the
  // mark, colour and the button to where it belongs (every kind gets one; only announcements had a button) - from where
  // the notice points (notifications.js href), or its group (meta)
  const NOTICE_ICONS = {
    megaphone: '<path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/>',
    calendar: '<rect x="3" y="4.5" width="18" height="16" rx="3"/><path d="M8 2.5v4M16 2.5v4M3 10h18"/>',
    wallet: '<rect x="2.5" y="6" width="19" height="13" rx="3"/><path d="M2.5 10h19"/><path d="M16 14.5h2"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    clockPlus: '<path d="M20.9 13.2A9 9 0 1 1 12 3"/><path d="M12 7v5l3 2"/><path d="M19 3v6M16 6h6"/>',
    alert: '<path d="m10.3 4-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3l-8-14a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4m0 4h.01"/>',
    shield: '<path d="M12 3 4 6v6c0 5 3.4 8.2 8 9 4.6-.8 8-4 8-9V6Z"/><path d="m9 12 2 2 4-4"/>',
    chat: '<path d="M21 12a8 8 0 0 1-11.7 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z"/>',
    bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>'
  };
  function noticeKind(item) {
    const href = String(item.href || ''), meta = String(item.meta || '');
    if (meta === 'Announcements' || /\/announcements\.html/.test(href)) return { key: 'announcement', label: 'Announcement', tone: 'indigo', open: 'Open announcement', icon: NOTICE_ICONS.megaphone };
    if (/overtime/.test(href)) return { key: 'overtime', label: 'Overtime', tone: 'orange', open: 'Open overtime', icon: NOTICE_ICONS.clockPlus };
    if (meta === 'Incidents' || /tab=reports|incidents/.test(href)) return { key: 'incident', label: 'Incident report', tone: 'red', open: 'Open incident reports', icon: NOTICE_ICONS.alert };
    if (/leave/.test(href)) return { key: 'leave', label: 'Leave', tone: 'teal', open: 'Open leave requests', icon: NOTICE_ICONS.calendar };
    if (meta === 'Payroll' || /payroll|payslip/.test(href)) return { key: 'payroll', label: 'Payroll', tone: 'green', open: 'Open payroll', icon: NOTICE_ICONS.wallet };
    if (meta === 'Security') return { key: 'security', label: 'Security', tone: 'red', open: 'Open employees', icon: NOTICE_ICONS.shield };
    if (['Attendance', 'Late', 'Absent'].includes(meta) || /attendance/.test(href)) return { key: 'attendance', label: 'Attendance', tone: 'amber', open: 'Open attendance', icon: NOTICE_ICONS.clock };
    if (meta === 'Messages') return { key: 'message', label: 'Message', tone: 'indigo', open: 'Open', icon: NOTICE_ICONS.chat };
    return { key: 'notice', label: meta || 'Notice', tone: 'slate', open: 'Open', icon: NOTICE_ICONS.bell };
  }
  // "Today · 10:31 AM", "Yesterday · 4:05 PM", "Oct 20, 2026 · 10:31 AM"
  function noticeWhen(value) {
    const date = value ? new Date(value) : null;
    if (!date || Number.isNaN(date.getTime())) return '';
    const time = date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    const now = new Date(), yesterday = new Date(now.getTime() - 86400000);
    if (date.toDateString() === now.toDateString()) return 'Today · ' + time;
    if (date.toDateString() === yesterday.toDateString()) return 'Yesterday · ' + time;
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) + ' · ' + time;
  }
  // (its look, on any page with the bell: written once, here, so no page needs another stylesheet)
  // "Acknowledgement required" beside an announcement's notice until the employee does (acknowledgements.js, 2026-10-21;
  // firmer words, owner 2026-10-27: no "please")
  function noticeAckTag(item) {
    if (!item.acknowledge) return '';
    ensureNoticePreviewStyles();
    return '<span class="notice-ack-tag">Acknowledgement required</span>';
  }
  function ensureNoticePreviewStyles() {
    if (document.getElementById('noticePreviewStyles')) return;
    const style = document.createElement('style');
    style.id = 'noticePreviewStyles';
    style.textContent = `
      .notice-ack-tag { display: inline-block; margin-right: 6px; padding: 1px 7px; border-radius: 999px; background: #fff4e5; color: #b45309; font-size: 10.5px; font-weight: 700; line-height: 1.5; vertical-align: 1px; white-space: nowrap; }
      html[data-theme=dark] .notice-ack-tag { background: #3a2a12; color: #fbbf24; }
      dialog.notice-preview { --np-accent: #4f46e5; --np-soft: #eef2ff; --np-line: #eaecf0; --np-ink: #101828; --np-text: #344054; --np-muted: #667085; --np-surface: #fff; --np-foot: #fcfcfd; --np-field: #fff;
        width: min(520px, calc(100vw - 32px)); max-width: none; max-height: min(86dvh, 720px); margin: auto; padding: 0; border: 0; border-radius: 18px; background: var(--np-surface); color: var(--np-text);
        box-shadow: 0 0 0 1px #10182814, 0 28px 64px -24px #10182866; overflow: hidden; font: inherit; }
      dialog.notice-preview[open] { display: flex; flex-direction: column; animation: noticePreviewIn .18s ease-out; }
      dialog.notice-preview.is-closing { animation: noticePreviewOut .16s ease-in forwards; }
      dialog.notice-preview::backdrop { background: #0f172a8c; backdrop-filter: blur(2px); -webkit-backdrop-filter: blur(2px); }
      @keyframes noticePreviewIn { from { opacity: 0; transform: translateY(8px) scale(.985); } to { opacity: 1; transform: none; } }
      @keyframes noticePreviewOut { to { opacity: 0; transform: translateY(6px) scale(.985); } }
      dialog.notice-preview[data-tone=teal] { --np-accent: #0f766e; --np-soft: #f0fdfa; }
      dialog.notice-preview[data-tone=green] { --np-accent: #15803d; --np-soft: #f0fdf4; }
      dialog.notice-preview[data-tone=amber] { --np-accent: #b45309; --np-soft: #fffbeb; }
      dialog.notice-preview[data-tone=orange] { --np-accent: #c2410c; --np-soft: #fff7ed; }
      dialog.notice-preview[data-tone=red] { --np-accent: #b91c1c; --np-soft: #fef2f2; }
      dialog.notice-preview[data-tone=slate] { --np-accent: #475569; --np-soft: #f1f5f9; }
      html[data-theme=dark] dialog.notice-preview { --np-line: #2c3648; --np-ink: #f2f5f9; --np-text: #c8d2df; --np-muted: #8d9bb0; --np-surface: #1b2333; --np-foot: #182030; --np-field: #141b28; --np-accent: #a5b4fc; --np-soft: #2b2f5a; box-shadow: 0 0 0 1px #ffffff14, 0 28px 64px -24px #000000b3; }
      html[data-theme=dark] dialog.notice-preview[data-tone=teal] { --np-accent: #5eead4; --np-soft: #12302e; }
      html[data-theme=dark] dialog.notice-preview[data-tone=green] { --np-accent: #86efac; --np-soft: #12301e; }
      html[data-theme=dark] dialog.notice-preview[data-tone=amber] { --np-accent: #fcd34d; --np-soft: #352a10; }
      html[data-theme=dark] dialog.notice-preview[data-tone=orange] { --np-accent: #fdba74; --np-soft: #3a2210; }
      html[data-theme=dark] dialog.notice-preview[data-tone=red] { --np-accent: #fca5a5; --np-soft: #3a1a1d; }
      html[data-theme=dark] dialog.notice-preview[data-tone=slate] { --np-accent: #cbd5e1; --np-soft: #263142; }
      dialog.notice-preview .notice-preview-head { position: relative; display: grid; grid-template-columns: 44px minmax(0, 1fr); gap: 14px; padding: 22px 68px 18px 22px; border-bottom: 1px solid var(--np-line); }
      dialog.notice-preview .notice-preview-icon { display: grid; place-items: center; width: 44px; height: 44px; border-radius: 12px; background: var(--np-soft); color: var(--np-accent); }
      dialog.notice-preview .notice-preview-icon svg { width: 22px; height: 22px; }
      /* (2026-10-21: a band in its colour across the top; kind and time on one line over the title) */
      dialog.notice-preview::before { content: ""; flex: none; height: 4px; background: linear-gradient(90deg, var(--np-accent), color-mix(in srgb, var(--np-accent) 45%, #a855f7)); }
      dialog.notice-preview .notice-preview-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; margin: 0 0 8px; }
      dialog.notice-preview .notice-preview-kind { display: inline-block; margin: 0; padding: 2px 8px; border-radius: 6px; background: var(--np-soft); color: var(--np-accent); font-size: 11px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; }
      dialog.notice-preview .notice-preview-heading h3 { margin: 0; color: var(--np-ink); font-size: 19px; font-weight: 700; line-height: 1.3; letter-spacing: -.01em; overflow-wrap: anywhere; }
      dialog.notice-preview .notice-preview-when { margin: 0; color: var(--np-muted); font-size: 12.5px; font-weight: 500; }
      /* an announcement's acknowledgement: amber while it is needed, green once given */
      dialog.notice-preview .notice-preview-ack { display: flex; align-items: flex-start; gap: 12px; margin-top: 18px; padding: 14px 16px; border: 1px solid #f1d29d; border-radius: 12px; background: #fff8eb; }
      dialog.notice-preview .notice-preview-ack[hidden] { display: none; }
      dialog.notice-preview[data-ack=done] .notice-preview-ack { border-color: #b7e4d2; background: #edf9f3; }
      dialog.notice-preview .notice-preview-ack-icon { display: grid; place-items: center; flex: none; width: 26px; height: 26px; border-radius: 50%; background: #d97706; color: #fff; font-size: 13px; font-weight: 800; }
      dialog.notice-preview[data-ack=done] .notice-preview-ack-icon { background: #1f9d7c; }
      dialog.notice-preview .notice-preview-ack strong { display: block; color: var(--np-ink); font-size: 14px; font-weight: 700; }
      dialog.notice-preview .notice-preview-ack p { margin: 2px 0 0; color: var(--np-text); font-size: 13.5px; line-height: 1.5; }
      dialog.notice-preview .notice-preview-ack .notice-preview-ack-error { color: #b42318; }
      html[data-theme=dark] dialog.notice-preview .notice-preview-ack { border-color: #6b4a1a; background: #2e2410; }
      html[data-theme=dark] dialog.notice-preview[data-ack=done] .notice-preview-ack { border-color: #1f6b54; background: #11302a; }
      html[data-theme=dark] dialog.notice-preview .notice-preview-ack .notice-preview-ack-error { color: #fda29b; }
      dialog.notice-preview .notice-preview-body { flex: 1; min-height: 0; overflow-y: auto; padding: 18px 22px 20px; }
      dialog.notice-preview .notice-preview-text { margin: 0; color: var(--np-text); font-size: 15px; line-height: 1.65; white-space: pre-wrap; overflow-wrap: anywhere; }
      dialog.notice-preview .notice-preview-file:empty { display: none; }
      dialog.notice-preview .notice-preview-file { margin-top: 16px; }
      dialog.notice-preview .notice-preview-picture, dialog.notice-preview .notice-preview-picture:is(:hover, :focus, :active) { display: block; width: 100%; height: auto; margin: 0; padding: 0; border: 0; border-radius: 12px; overflow: hidden; background: var(--np-soft); background-image: none; box-shadow: none; transform: none; cursor: zoom-in; }
      dialog.notice-preview .notice-preview-picture img { display: block; width: 100%; max-height: 240px; object-fit: cover; }
      dialog.notice-preview .notice-preview-doc { display: flex; align-items: center; gap: 10px; padding: 11px 14px; border: 1px solid var(--np-line); border-radius: 10px; color: var(--np-ink); font-size: 14px; font-weight: 600; text-decoration: none; }
      dialog.notice-preview .notice-preview-doc span { color: var(--np-accent); margin-left: auto; font-size: 13px; }
      dialog.notice-preview .notice-preview-poll { margin-top: 16px; padding: 14px; border: 1px solid var(--np-line); border-radius: 12px; }
      dialog.notice-preview .notice-preview-poll-title { margin: 0 0 10px; color: var(--np-ink); font-size: 14px; font-weight: 700; }
      dialog.notice-preview .notice-preview-choices { display: grid; gap: 8px; }
      dialog.notice-preview .notice-preview-choice, dialog.notice-preview .notice-preview-choice:is(:hover, :focus, :active) { display: flex; justify-content: space-between; align-items: center; gap: 10px; width: 100%; min-height: 42px; height: auto; margin: 0; padding: 0 14px;
        border: 1px solid var(--np-line); border-radius: 10px; background: linear-gradient(90deg, var(--np-soft) var(--pct, 0%), var(--np-field) var(--pct, 0%)); box-shadow: none; transform: none; color: var(--np-ink); font: inherit; font-size: 14px; font-weight: 600; text-align: left; cursor: pointer; }
      dialog.notice-preview .notice-preview-choice:hover { border-color: var(--np-accent); }
      dialog.notice-preview .notice-preview-choice.is-selected { border-color: var(--np-accent); box-shadow: inset 0 0 0 1px var(--np-accent); }
      dialog.notice-preview .notice-preview-choice:disabled { opacity: .7; cursor: wait; }
      dialog.notice-preview .np-choice-tally { color: var(--np-muted); font-size: 12.5px; font-weight: 600; }
      dialog.notice-preview .notice-preview-poll-status { margin: 8px 0 0; color: var(--np-muted); font-size: 12.5px; }
      dialog.notice-preview .notice-preview-poll-status:empty { display: none; }
      dialog.notice-preview .notice-preview-foot { display: flex; justify-content: flex-end; gap: 10px; padding: 14px 22px; border-top: 1px solid var(--np-line); background: var(--np-foot); }
      dialog.notice-preview :is(.notice-preview-dismiss, .notice-preview-open, .notice-preview-acknowledge), dialog.notice-preview :is(.notice-preview-dismiss, .notice-preview-open, .notice-preview-acknowledge):is(:hover, :focus, :active) {
        display: inline-flex; align-items: center; justify-content: center; gap: 8px; width: auto; height: 40px; min-height: 0; margin: 0; padding: 0 16px; border-radius: 10px; background-image: none; box-shadow: none; transform: none;
        font: inherit; font-size: 14px; font-weight: 600; text-decoration: none; cursor: pointer; }
      dialog.notice-preview .notice-preview-dismiss, dialog.notice-preview .notice-preview-dismiss:is(:hover, :focus, :active) { border: 1px solid var(--np-line); background: var(--np-surface); color: var(--np-text); }
      dialog.notice-preview .notice-preview-dismiss:hover { background: var(--np-soft); }
      dialog.notice-preview .notice-preview-open, dialog.notice-preview .notice-preview-open:is(:hover, :focus, :active) { border: 1px solid var(--np-accent); background: var(--np-accent); color: var(--np-surface); }
      dialog.notice-preview .notice-preview-open:hover { filter: brightness(1.08); }
      dialog.notice-preview .notice-preview-open svg { width: 16px; height: 16px; }
      /* Acknowledge leads while it is needed; "Open announcement" steps back beside it */
      dialog.notice-preview .notice-preview-acknowledge, dialog.notice-preview .notice-preview-acknowledge:is(:hover, :focus, :active) { border: 1px solid var(--np-accent); background: var(--np-accent); color: var(--np-surface); }
      dialog.notice-preview .notice-preview-acknowledge:hover { filter: brightness(1.08); }
      dialog.notice-preview .notice-preview-acknowledge[hidden] { display: none; }
      dialog.notice-preview .notice-preview-acknowledge:disabled { opacity: .65; cursor: progress; }
      dialog.notice-preview .notice-preview-acknowledge svg { width: 16px; height: 16px; }
      dialog.notice-preview:is([data-ack=open], [data-ack=changed]) .notice-preview-open, dialog.notice-preview:is([data-ack=open], [data-ack=changed]) .notice-preview-open:is(:hover, :focus, :active) { background: var(--np-surface); color: var(--np-accent); }
      dialog.notice-preview :is(button, a):focus-visible { outline: 2px solid var(--np-accent); outline-offset: 2px; }
      html body dialog.notice-preview .notice-preview-close:not(#_):not(#_):not(#_) { position: absolute; top: 18px; right: 18px; margin: 0; }
      @media (max-width: 700px) {
        dialog.notice-preview { width: 100%; max-height: 88dvh; margin: auto 0 0; border-radius: 20px 20px 0 0; }
        dialog.notice-preview .notice-preview-foot { padding-bottom: calc(14px + env(safe-area-inset-bottom)); }
        dialog.notice-preview .notice-preview-foot { flex-direction: column-reverse; }
        dialog.notice-preview .notice-preview-foot > * { width: 100%; }
        html body dialog.notice-preview .notice-preview-close:not(#_):not(#_):not(#_) { top: 16px; right: 16px; }
      }
      @media (prefers-reduced-motion: reduce) { dialog.notice-preview[open], dialog.notice-preview.is-closing { animation: none; } }`;
    document.head.append(style);
  }
  function openNotificationPopup(item) {
    // Phones: an announcement (from the bell, the notifications page or the dashboard) opens the announcement itself,
    // not this small window with an "Open announcement" button first (owner asked 2026-10-20)
    const announcementPage = item && item.meta === 'Announcements' ? String(item.key).replace(/^announcement-/, '') : '';
    if (/^\d+$/.test(announcementPage) && window.matchMedia('(max-width: 700px)').matches) {
      window.location.href = '/announcements.html?announcement=' + encodeURIComponent(announcementPage);
      return;
    }
    // The preview (redesigned 2026-10-20): its kind, when, the message in full, an announcement's picture and poll, and
    // a button to where it belongs
    const kind = noticeKind(item), menuIcon = noticeMenuIcon(item.href);
    const isAnnouncement = kind.key === 'announcement';
    const announcementId = isAnnouncement ? String(item.key).replace(/^announcement-/, '') : '';
    const target = isAnnouncement && /^\d+$/.test(announcementId) ? '/announcements.html?announcement=' + encodeURIComponent(announcementId) : (item.href && item.href !== '#' ? item.href : '');
    let choices = [];
    try { if (isAnnouncement) choices = pollChoices(item); } catch { choices = []; }
    // (an employee acknowledges an announcement right here - acknowledgements.js, 2026-10-21)
    const ackable = isAnnouncement && /^\d+$/.test(announcementId) && storedUserIdentity?.role !== 'admin';
    ensureNoticePreviewStyles();
    const dialog = document.createElement('dialog');
    dialog.className = 'notice-preview';
    dialog.dataset.tone = kind.tone;
    dialog.dataset.kind = kind.key;
    dialog.setAttribute('aria-labelledby', 'noticePreviewTitle');
    dialog.setAttribute('aria-describedby', 'noticePreviewText');
    dialog.innerHTML = `
      <header class="notice-preview-head">
        <span class="notice-preview-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${menuIcon || kind.icon}</svg></span>
        <div class="notice-preview-heading">
          <p class="notice-preview-meta"><span class="notice-preview-kind">${escapeHtml(kind.label)}</span>${noticeWhen(item.timestamp) ? `<span class="notice-preview-when">${escapeHtml(noticeWhen(item.timestamp))}</span>` : ''}</p>
          <h3 id="noticePreviewTitle">${escapeHtml(item.title || 'Notice')}</h3>
        </div>
        <button type="button" class="modal-close notice-preview-close" aria-label="Close">×</button>
      </header>
      <div class="notice-preview-body">
        <p id="noticePreviewText" class="notice-preview-text">${escapeHtml(item.content || '')}</p>
        <div class="notice-preview-file"></div>
        ${choices.length >= 2 ? `
          <div class="notice-preview-poll">
            <p class="notice-preview-poll-title">Have your say</p>
            <div class="notice-preview-choices">${choices.map((label, i) => `<button type="button" class="notice-preview-choice" data-vote-choice="${i === 0 ? 'a' : i === 1 ? 'b' : 'option_' + i}"><span>${escapeHtml(label)}</span><span class="np-choice-tally"></span></button>`).join('')}</div>
            <p class="notice-preview-poll-status" role="status"></p>
          </div>` : ''}
        ${ackable ? '<div class="notice-preview-ack" role="status" hidden></div>' : ''}
      </div>
      <footer class="notice-preview-foot">
        <button type="button" class="notice-preview-dismiss">Close</button>
        ${target ? `<a class="notice-preview-open" href="${escapeHtml(target)}">${escapeHtml(kind.open)}<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></a>` : ''}
        ${ackable ? '<button type="button" class="notice-preview-acknowledge" hidden><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.2 4.2L19 7"/></svg><span>Acknowledge</span></button>' : ''}
      </footer>`;
    document.body.append(dialog);

    const closeDialog = (options) => {
      if (dialog.classList.contains('is-closing')) return;
      if (options?.swiped) { dialog.close(); return; } // (it already slid off the screen)
      dialog.classList.add('is-closing');
      setTimeout(() => { if (dialog.open) dialog.close(); }, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 160);
    };
    const popupClose = dialog.querySelector('.notice-preview-close');
    popupClose.onclick = () => spinCloseButton(popupClose, closeDialog);
    dialog.querySelector('.notice-preview-dismiss').onclick = closeDialog;
    dialog.addEventListener('cancel', (e) => { e.preventDefault(); closeDialog(); });
    dialog.addEventListener('click', (e) => { if (e.target === dialog) closeDialog(); }); // (the dim area around it)
    dialog.addEventListener('close', () => dialog.remove());
    // (phones: slid down to close, no x - owner, 2026-12-21)
    attachSheetSwipe(dialog, closeDialog, { head: '.notice-preview-head' });
    dialog.showModal();
    (dialog.querySelector('.notice-preview-open') || dialog.querySelector('.notice-preview-dismiss')).focus({ preventScroll: true });

    // an announcement's picture (it opens full screen to zoom) or file
    if (isAnnouncement && /^\d+$/.test(announcementId)) {
      const url = '/api/announcements/' + encodeURIComponent(announcementId) + '/attachment';
      fetch(url + '?metadata=1').then((r) => (r.ok ? r.json() : null)).then((file) => {
        const host = dialog.querySelector('.notice-preview-file');
        if (!file || !host || !dialog.isConnected) return;
        if (String(file.mime).startsWith('image/')) {
          const button = document.createElement('button');
          button.type = 'button'; button.className = 'notice-preview-picture'; button.setAttribute('aria-label', 'Open the picture to zoom');
          const image = document.createElement('img'); image.src = url; image.alt = '';
          button.append(image);
          button.addEventListener('click', () => openPhotoViewer(url, file.name, image));
          host.append(button);
        } else {
          // (a PDF opens in a new tab; a Word, Excel or other file is downloaded)
          const opens = file.mime === 'application/pdf';
          const link = document.createElement('a');
          link.className = 'notice-preview-doc'; link.href = opens ? url : url + '?download=1';
          if (opens) { link.target = '_blank'; link.rel = 'noopener'; } else link.download = file.name;
          link.textContent = file.name;
          const open = document.createElement('span'); open.textContent = opens ? 'Open file' : 'Download';
          link.append(open);
          host.append(link);
        }
      }).catch(() => {});
    }

    // an announcement's poll: vote here; after a vote, each choice shows its share
    const pollEl = dialog.querySelector('.notice-preview-poll');
    if (pollEl && announcementId) {
      const statusEl = pollEl.querySelector('.notice-preview-poll-status');
      const choiceButtons = pollEl.querySelectorAll('[data-vote-choice]');
      const renderPollState = (votes) => {
        const total = votes.total || 0;
        choiceButtons.forEach((btn) => {
          const choice = btn.getAttribute('data-vote-choice');
          const count = votes.counts?.[choice] || 0;
          const pct = total ? Math.round((count / total) * 100) : 0;
          btn.classList.toggle('is-selected', votes.myChoice === choice);
          btn.style.setProperty('--pct', (votes.myChoice ? pct : 0) + '%');
          btn.querySelector('.np-choice-tally').textContent = votes.myChoice ? `${count} · ${pct}%` : '';
        });
        statusEl.textContent = votes.myChoice ? 'Thanks — your response has been recorded.' : '';
      };
      const castVote = async (choice) => {
        choiceButtons.forEach((btn) => { btn.disabled = true; });
        statusEl.textContent = '';
        try {
          const voteResult = await fetchJson(`/api/announcements/${announcementId}/vote`, { method: 'POST', body: JSON.stringify({ choice }) });
          if (voteResult.__httpStatus === 403 && /developer account/i.test(voteResult.message || '')) throw new Error(voteResult.message); // (a developer account only views - developer.js)
          if (voteResult.__httpStatus === 401 || voteResult.__httpStatus === 403) throw new Error('Your session has expired (this can happen after the server restarts). Please refresh the page and sign in again.');
          if (voteResult.__httpStatus >= 400) throw new Error(voteResult.message || 'Unable to record your response right now.');
          const votes = await fetchJson(`/api/announcements/${announcementId}/votes`);
          if (votes.__httpStatus >= 400) throw new Error(votes.message || 'Unable to load poll results.');
          renderPollState(votes);
        } catch (error) {
          statusEl.textContent = error.message || 'Unable to record your response right now.';
        } finally {
          choiceButtons.forEach((btn) => { btn.disabled = false; });
        }
      };
      choiceButtons.forEach((btn) => btn.addEventListener('click', () => castVote(btn.getAttribute('data-vote-choice'))));
      fetchJson(`/api/announcements/${announcementId}/votes`).then((votes) => { if (votes.__httpStatus < 400) renderPollState(votes); }).catch(() => {});
    }

    // Acknowledge (acknowledgements.js, 2026-10-21): whether it still needs it - required, acknowledged (when), or changed
    // since - with the Acknowledge button beside "Open announcement", which then steps back to the second button
    const ackEl = dialog.querySelector('.notice-preview-ack'), ackButton = dialog.querySelector('.notice-preview-acknowledge');
    if (ackEl && ackButton) {
      const when = (value) => new Date(value).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
      let shown = {};
      const drawAck = ({ mine = null, state = null, changed_at: changedAt = null } = {}, note = '') => {
        const done = state === 'current';
        dialog.dataset.ack = done ? 'done' : state === 'earlier' ? 'changed' : 'open';
        const heading = done ? 'Acknowledged' : state === 'earlier' ? 'Changed since you acknowledged it' : 'Acknowledgement required';
        const line = done ? `You acknowledged this on ${when(mine)}.`
          : state === 'earlier' ? `It was changed${changedAt ? ' on ' + when(changedAt) : ''} after you acknowledged it on ${when(mine)}. Read it again, then acknowledge.`
          : 'Let the admin know you have read this announcement.';
        ackEl.innerHTML = `<span class="notice-preview-ack-icon" aria-hidden="true">${done ? '✓' : '!'}</span><div><strong>${heading}</strong><p>${escapeHtml(line)}</p>${note ? `<p class="notice-preview-ack-error">${escapeHtml(note)}</p>` : ''}</div>`;
        ackEl.hidden = false;
        ackButton.hidden = done;
        ackButton.querySelector('span').textContent = state === 'earlier' ? 'Acknowledge again' : 'Acknowledge';
      };
      ackButton.addEventListener('click', async () => {
        ackButton.disabled = true;
        const result = await fetchJson(`/api/announcements/${encodeURIComponent(announcementId)}/acknowledgement`, { method: 'POST' }).catch(() => null);
        ackButton.disabled = false;
        if (!result || result.__httpStatus >= 400) { drawAck(shown, (result && result.message) || 'It was not saved. Check your connection and try again.'); return; }
        shown = result;
        drawAck(result);
        (dialog.querySelector('.notice-preview-open') || dialog.querySelector('.notice-preview-dismiss')).focus({ preventScroll: true });
        window.dispatchEvent(new CustomEvent('announcement-acknowledged', { detail: { id: Number(announcementId), acknowledged: true } }));
      });
      fetchJson(`/api/announcements/${encodeURIComponent(announcementId)}/acknowledgements`).then((result) => {
        if (!result || result.__httpStatus >= 400 || !dialog.isConnected) return;
        shown = result;
        drawAck(result);
      }).catch(() => {});
    }
    // (an announcement's "Reply to Admin" form was here: since 2026-10-19 comments are seen by every employee, so they are
    // written in the announcement itself, under the others - "Open announcement" above)
  }


  function getReadNotificationKeys() {
    try {
      const raw = localStorage.getItem(readNotificationsStorageKey);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveReadNotificationKeys(keys) {
    const before = new Set(getReadNotificationKeys()), all = withNotificationParts(keys);
    try {
      localStorage.setItem(readNotificationsStorageKey, JSON.stringify(all));
    } catch {
      // Ignore storage errors.
    }
    sendNoticeMarks(all.filter((key) => !before.has(key)), 'read'); // (on every device - sendNoticeMarks)
  }

  function getVisibleNotificationKeys() {
    return getNotificationItems()
      .map((item) => item.getAttribute('data-message-key'))
      .filter(Boolean);
  }

  function getUnreadNotificationCount() {
    const readKeys = new Set(getReadNotificationKeys());
    const visibleKeys = getVisibleNotificationKeys();
    if (visibleKeys.length > 0) {
      return visibleKeys.filter((key) => !readKeys.has(key)).length;
    }
    return notificationItems.filter((item) => !readKeys.has(item.key)).length;
  }

  function syncNotificationBadge() {
    const badge = notificationToggle?.querySelector('.notification-dot');
    if (!badge) return;

    // How many are new since the panel was last opened (opening it marks them read, so the badge goes away
    // until something new arrives)
    const unreadCount = getUnreadNotificationCount();
    if (unreadCount > 0) {
      badge.textContent = unreadCount > 99 ? '99+' : String(unreadCount);
      badge.classList.remove('is-hidden');
      badge.classList.add('has-count');
      notificationToggle.setAttribute('aria-label', 'Open notifications, ' + unreadCount + ' new');
    } else {
      badge.textContent = '';
      badge.classList.add('is-hidden');
      badge.classList.remove('has-count');
      notificationToggle.setAttribute('aria-label', 'Open notifications');
    }
  }

  function handleNotificationStorageChange(event) {
    if (!event) return;

    if (event.key === readNotificationsStorageKey) {
      syncNotificationBadge();
      if (notificationDropdown && !notificationDropdown.hasAttribute('hidden')) {
        renderNotificationDropdown();
      }
    }

    if (event.key === activeNotificationStorageKey) {
      highlightActiveNotification();
    }

    // Cleared (or restored) in another tab: follow along
    if (event.key === clearedNotificationsStorageKey) {
      notificationUndoKeys = null;
      refreshNotificationMessages();
    }
  }

  function markNotificationsRead() {
    const visibleKeys = getVisibleNotificationKeys();
    const savedKeys = new Set(getReadNotificationKeys());
    visibleKeys.forEach((key) => savedKeys.add(key));
    saveReadNotificationKeys(Array.from(savedKeys));
    syncNotificationBadge();
  }

  function getNotificationItems() {
    return notificationDropdown ? Array.from(notificationDropdown.querySelectorAll('.notification-item')) : [];
  }

  function getVisibleNotificationKeys() {
    return getNotificationItems()
      .map((item) => item.getAttribute('data-message-key'))
      .filter(Boolean);
  }

  function highlightActiveNotification() {
    const activeKey = getActiveNotificationKey();
    getNotificationItems().forEach((item) => {
      const isActive = item.getAttribute('data-message-key') === activeKey;
      item.classList.toggle('is-active', isActive);
    });
  }

  renderNotificationDropdown();
  if (!signedOutPage) refreshNotificationMessages(); // (signed out: no one's notifications to read)
  if (notificationDropdown) {
    let stream = null, connections = 0;
    const openStream = () => {
      if (stream || !('EventSource' in window)) return;
      const live = stream = new EventSource('/api/notifications/events');
      // (connecting again after the page was out of sight or kept for Back: its "update" is skipped too - the bell and
      // the lists read again as the page is looked at)
      let greeting = connections++ > 0;
      live.onopen = () => { notificationLive = true; renderNotificationDropdown(); };
      live.addEventListener('update', () => {
        if (greeting) { greeting = false; return; }
        // (not on the "update" the server sends as the page first connects: the bell and the account were just read
        // with the page - 2026-10-22, every page read them twice as it opened; announceDataChanged skips it for the lists)
        if (firstLiveGreeting) { announceDataChanged(); return; }
        if (watchesOwnAccount) scheduleAccountRefresh();
        if (!document.hidden) refreshNotificationMessages();
        announceDataChanged();
      });
      live.onerror = () => { notificationLive = false; renderNotificationDropdown(); };
      live.addEventListener('expired', () => { live.close(); notificationLive = false; refreshNotificationMessages(); });
    };
    // (only while the page is on screen: liveWhileShown above)
    liveWhileShown(openStream, () => { stream?.close(); stream = null; notificationLive = false; });
    // (every 15 s only while the live connection is down; while it works, it brings each change, and this is a
    // once-a-minute safety net)
    let notificationTicks = 0;
    const refreshTimer = setInterval(() => { notificationTicks += 1; if (!document.hidden && (!notificationLive || notificationTicks % 4 === 0)) refreshNotificationMessages(); }, 15000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshNotificationMessages(); });
    window.addEventListener('online', refreshNotificationMessages);
    // (leaving the page closes the live connection - liveWhileShown; coming back to a kept page reads the bell again)
    window.addEventListener('pagehide', event => { if (!event.persisted) clearInterval(refreshTimer); });
    window.addEventListener('pageshow', event => { if (event.persisted) refreshNotificationMessages(); });
  }

  if (loginForm && loginMessage && new URLSearchParams(window.location.search).has('expired')) {
    loginMessage.textContent = 'Your session ended. Sign in again to continue.';
    loginMessage.classList.add('login-notice');
  }
  if (loginForm) {
    const signInButton = loginForm.querySelector('button[type="submit"]');
    const signInLabel = signInButton.innerHTML;
    let signingIn = false;
    // "Remember me" (2026-10-26: the box did nothing): the username is kept on this device for the next sign-in - never
    // the password - and unticking forgets it at once. The browser's own saved passwords are its business (see below).
    const REMEMBERED_USERNAME = 'hr-platform-remembered-username';
    const rememberBox = document.getElementById('rememberMe');
    const usernameField = document.getElementById('username');
    try {
      const remembered = localStorage.getItem(REMEMBERED_USERNAME);
      if (remembered && rememberBox && usernameField) {
        rememberBox.checked = true;
        if (!usernameField.value) usernameField.value = remembered;
        document.getElementById('password')?.focus({ preventScroll: true });
      }
    } catch {}
    rememberBox?.addEventListener('change', () => { if (!rememberBox.checked) { try { localStorage.removeItem(REMEMBERED_USERNAME); } catch {} } });
    // The sign-in page's brand side (redesign, owner 2026-12-03): "Good morning" with today's date and time - drawn on
    // the minute, not while the tab is hidden, and again when it is shown
    const loginGreeting = document.getElementById('loginGreeting');
    if (loginGreeting) {
      let greetingTimer = null;
      const drawGreeting = () => {
        clearTimeout(greetingTimer);
        if (document.hidden) return;
        const now = new Date(), hour = now.getHours();
        loginGreeting.querySelector('.login-greeting-text strong').textContent = 'Good ' + (hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening');
        loginGreeting.querySelector('.login-greeting-date').textContent = now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
        loginGreeting.querySelector('.login-greeting-time').textContent = now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
        loginGreeting.classList.toggle('is-evening', hour >= 18 || hour < 5);
        loginGreeting.classList.add('is-ready');
        greetingTimer = setTimeout(drawGreeting, 60000 - (now.getSeconds() * 1000 + now.getMilliseconds()) + 50);
      };
      drawGreeting();
      document.addEventListener('visibilitychange', drawGreeting);
      window.addEventListener('pageshow', drawGreeting);
    }
    // The password's eye shows or hides what was typed; a badge in the box says when Caps Lock is on
    const passwordBox = document.getElementById('password');
    const passwordEye = document.getElementById('passwordToggle');
    const showPassword = (show) => {
      if (!passwordBox || !passwordEye) return;
      passwordBox.type = show ? 'text' : 'password';
      passwordEye.setAttribute('aria-pressed', String(show));
      passwordEye.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      passwordEye.title = show ? 'Hide password' : 'Show password';
    };
    passwordEye?.addEventListener('click', () => { showPassword(passwordBox.type === 'password'); passwordBox.focus({ preventScroll: true }); });
    const capsWarning = document.getElementById('capsWarning');
    const showCaps = (on) => {
      if (!capsWarning || on === !!capsWarning.textContent) return;
      capsWarning.textContent = on ? 'Caps Lock on' : '';
      capsWarning.parentElement.classList.toggle('caps-on', on);
    };
    ['keydown', 'keyup', 'mousedown'].forEach((type) => passwordBox?.addEventListener(type, (event) => {
      if (typeof event.getModifierState === 'function') showCaps(event.getModifierState('CapsLock'));
    }));
    passwordBox?.addEventListener('blur', () => showCaps(false));
    const showLoginError = (title, message, fieldIds = ['username', 'password']) => {
      if (!loginMessage) return;
      loginMessage.classList.add('login-error');
      loginMessage.replaceChildren();
      const icon = document.createElement('span');
      icon.className = 'login-error-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = '!';
      const copy = document.createElement('div');
      const heading = document.createElement('strong');
      heading.textContent = title;
      const description = document.createElement('p');
      description.textContent = message;
      copy.append(heading, description);
      loginMessage.append(icon, copy);
      // Point at the fields: outline them, and select the last one (the password) so it can be retyped straight away
      const fields = fieldIds.map((id) => document.getElementById(id)).filter(Boolean);
      fields.forEach((field) => field.setAttribute('aria-invalid', 'true'));
      const retype = fields[fields.length - 1];
      if (retype) { retype.focus({ preventScroll: true }); retype.select(); }
    };
    // After 3 wrong passwords the server makes that username wait 1 minute (server.js): the time left counts down in the
    // message and Sign in waits with it (no request while it runs). Typing another username ends it here - the wait is
    // that username's.
    let cooldown = null;
    const stopCooldown = () => { clearInterval(cooldown); cooldown = null; signInButton.disabled = false; };
    const startCooldown = (seconds) => {
      clearInterval(cooldown);
      const end = Date.now() + seconds * 1000;
      const tick = () => {
        const left = Math.ceil((end - Date.now()) / 1000);
        if (left <= 0) { stopCooldown(); loginMessage?.classList.remove('login-error'); loginMessage?.replaceChildren(); return; }
        signInButton.disabled = true;
        const title = loginMessage?.querySelector('strong');
        if (title) title.textContent = `Too many wrong tries. Try again in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}.`;
      };
      tick();
      cooldown = setInterval(tick, 1000);
    };
    // The error clears as soon as the user starts correcting their details (not the countdown, except for another username)
    const signInFields = ['username', 'password'];
    signInFields.forEach((id) => document.getElementById(id)?.addEventListener('input', () => {
      if (cooldown && id === 'username') stopCooldown();
      if (cooldown || !loginMessage?.classList.contains('login-error')) return;
      loginMessage.classList.remove('login-error');
      loginMessage.replaceChildren();
      signInFields.forEach((fieldId) => document.getElementById(fieldId)?.removeAttribute('aria-invalid'));
    }));
    const resetSignIn = () => {
      signingIn = false;
      signInButton.disabled = false;
      signInButton.innerHTML = signInLabel;
      loginForm.removeAttribute('aria-busy');
      document.body.classList.remove('login-complete');
    };
    window.addEventListener('pageshow', (event) => {
      if (event.persisted) resetSignIn();
    });
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (signingIn || cooldown) return;
      loginMessage?.classList.remove('login-error', 'login-notice');
      signInFields.forEach((fieldId) => document.getElementById(fieldId)?.removeAttribute('aria-invalid'));
      signingIn = true;
      signInButton.disabled = true;
      signInButton.innerHTML = '<span class="login-submit-spinner" aria-hidden="true"></span> Signing in…';
      loginForm.setAttribute('aria-busy', 'true');
      setMessage(loginMessage, 'Signing in…');
      // (the password is hidden again before it is sent, so the browser still sees a password box and offers to save it)
      showPassword(false);
      showCaps(false);
      const username = document.getElementById('username').value;
      const password = document.getElementById('password').value;

      try {
        // (no puzzle since 2026-10-28 - owner: "we remove captcha": the username and password go straight to the server.
        // A plain form sign-in is also what browsers and phones need to offer "Save password?" - owner, the same day)
        const result = await fetchJson('/api/login', {
          method: 'POST',
          body: JSON.stringify({ username, password })
        });

        if (result.success) {
          try {
            persistCurrentUser(result.user);
            sessionStorage.removeItem('employee-login-announcements');
            if (result.user.role === 'employee') sessionStorage.setItem('employee-login-announcements', String(result.user.id));
          } catch (storageError) {
            resetSignIn();
            showLoginError('Unable to save your sign-in', 'Browser storage is full or unavailable. Free some site storage or allow it, then try again.');
            return;
          }
          // A hidden account (viewer.js) leaves no trace on the device (owner, 2026-11-12: "php account pops up on remember me
          // account or password save login"): its username is never remembered, the browser is not asked to save its
          // password, and the boxes are emptied before the page moves on, so the browser has nothing to offer saving
          const leaveNoTrace = Number(result.user.is_hidden) === 1;
          try { if (rememberBox?.checked && !leaveNoTrace) localStorage.setItem(REMEMBERED_USERNAME, username); else localStorage.removeItem(REMEMBERED_USERNAME); } catch {}
          if (leaveNoTrace) { if (usernameField) usernameField.value = ''; const box = document.getElementById('password'); if (box) box.value = ''; if (rememberBox) rememberBox.checked = false; }
          // (a new account's one-time password: its own password is chosen first - the window, then the dashboard)
          if (result.user.mustSetPassword) {
            const home = result.user.role === 'admin' ? '/admin-dashboard.html' : '/employee-dashboard.html';
            requireOwnPassword(() => window.location.assign(home));
            resetSignIn();
            return;
          }
          // The browser's password manager is told the sign-in worked, so it offers "Save password?" and fills it next time.
          // Browsers allow this only on a page they trust (https with a proper certificate); on the office's http address
          // they keep saved passwords to a pick from the list under the box, whatever the page does.
          if (!leaveNoTrace && window.PasswordCredential && window.isSecureContext) {
            try { navigator.credentials.store(new PasswordCredential({ id: username, password, name: result.user.full_name || username })).catch(() => {}); } catch {}
          }
          signInButton.innerHTML = '<span class="login-success-icon" aria-hidden="true">✓</span> You’re signed in';
          setMessage(loginMessage, 'Welcome back! Opening your dashboard…');
          // (a page that sent the employee here to sign in — the secure Time In / Out page — gets them back)
          const next = new URLSearchParams(location.search).get('next') || '';
          try { sessionStorage.removeItem('hr-secure-guard'); } catch {}
          const destination = /^\/[a-z0-9-]+\.html(\?[^#]*)?$/i.test(next) && result.user.role !== 'admin' ? next : result.user.role === 'admin' ? '/admin-dashboard.html' : '/employee-dashboard.html';
          // The signed-in moment (login.css): "Welcome, Ana" on a sweep in the logo colours, the first name as the
          // dashboard's greeting shows it (a name in capitals reads Ana, not ANA)
          const firstName = String(result.user.full_name || result.user.employee_name || result.user.name || '').trim().split(/\s+/)[0] || '';
          const welcomeName = firstName.length > 2 && firstName === firstName.toUpperCase() ? firstName.charAt(0) + firstName.slice(1).toLowerCase() : firstName;
          const welcomeTitle = document.getElementById('loginWelcomeName');
          if (welcomeTitle) welcomeTitle.textContent = welcomeName ? 'Welcome, ' + welcomeName : 'Welcome back';
          const welcomeNext = document.getElementById('loginWelcomeNext');
          if (welcomeNext) welcomeNext.textContent = /dashboard/.test(destination) ? 'Opening your dashboard…' : 'Opening your page…';
          document.body.classList.add('login-complete');
          const delay = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 450;
          window.setTimeout(() => window.location.assign(destination), delay);
        } else {
          resetSignIn();
          showLoginError(result.message || 'Incorrect username or password.', 'Check your details and try again.');
          if (result.retryAfter) startCooldown(Number(result.retryAfter));
        }
      } catch (error) {
        resetSignIn();
        showLoginError('Unable to connect', 'Please check your connection and try again in a moment.');
      }
    });
  }

  if (sidebarToggle && appShell) {
    const desktopSidebar = window.matchMedia('(min-width: 1081px)');
    const sidebarIsOpen = () => desktopSidebar.matches
      ? !appShell.classList.contains('sidebar-collapsed')
      : appShell.classList.contains('sidebar-open');
    const updateSidebarAria = () => {
      sidebarToggle.setAttribute('aria-expanded', String(sidebarIsOpen()));
    };
    const toggleSidebar = () => {
      appShell.classList.toggle(desktopSidebar.matches ? 'sidebar-collapsed' : 'sidebar-open');
      updateSidebarAria();
    };
    const closeSidebar = () => {
      if (desktopSidebar.matches) return;
      if (!sidebarIsOpen()) return;
      appShell.classList.remove('sidebar-open');
      updateSidebarAria();
    };

    updateSidebarAria();
    desktopSidebar.addEventListener('change', () => {
      appShell.classList.remove('sidebar-open');
      updateSidebarAria();
    });

    sidebarToggle.addEventListener('click', (event) => {
      event.stopPropagation();
      toggleSidebar();
    });

    appShell.addEventListener('click', (event) => {
      if (!sidebarIsOpen()) return;
      if (event.target.closest('.sidebar')) return;
      if (event.target.closest('#sidebarToggle')) return;
      closeSidebar();
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        closeSidebar();
      }
    });

    const sidebarLinks = document.querySelectorAll('.sidebar a');
    sidebarLinks.forEach((link) => {
      link.addEventListener('click', () => {
        closeSidebar();
      });
    });
  }

  if (notificationDropdown || profileDropdown) {
    const closeDropdowns = () => {
      if (notificationDropdown) {
        notificationDropdown.setAttribute('hidden', '');
        notificationToggle?.setAttribute('aria-expanded', 'false');
      }
      if (profileDropdown) {
        profileDropdown.setAttribute('hidden', '');
        profileMenuToggle?.setAttribute('aria-expanded', 'false');
      }
    };

    if (notificationToggle && notificationDropdown) {
      syncNotificationBadge();

      notificationDropdown.querySelectorAll('.notification-item').forEach((item) => {
        item.addEventListener('click', () => {
          markNotificationsRead();
        });
      });

      notificationToggle.addEventListener('click', (event) => {
        event.stopPropagation();
        // Phones: on the Notifications page itself the bell just scrolls back to the top;
        // everywhere else it opens the notifications side panel (desktop keeps the dropdown).
        if (document.getElementById('notificationsPage') && window.matchMedia('(max-width: 700px)').matches) {
          closeDropdowns();
          window.scrollTo({ top: 0, behavior: 'smooth' });
          return;
        }
        const isOpen = notificationDropdown.hasAttribute('hidden');
        closeDropdowns();
        if (isOpen) {
          const readKeys = new Set(getReadNotificationKeys());
          notificationPanelUnread = new Set(notificationItems.filter((item) => !readKeys.has(item.key)).map((item) => item.key));
          notificationPanelFilter = 'all';
          notificationUndoKeys = null;
          renderNotificationDropdown();
          notificationDropdown.removeAttribute('hidden');
          notificationToggle.setAttribute('aria-expanded', 'true');
          placeNotificationGlider();
          markNotificationsRead();
        }
      });

      // A notice's profile picture that does not load gives way to the initials under it
      notificationDropdown.addEventListener('error', (event) => {
        if (event.target instanceof HTMLImageElement && event.target.closest('.npanel-person')) event.target.remove();
      }, true);

      // "Clear all" hides everything on hand; the empty panel then offers Undo. (Both buttons are replaced by the
      // re-render, so the click stops here — otherwise the outside-click handler would read it as a click away.)
      notificationDropdown.addEventListener('click', async (event) => {
        if (event.target.closest('[data-notification-mark-read]')) {
          // "Mark all read" (computers): every notice counts as seen and loses its dot; the Unread tab gives way to All
          event.preventDefault();
          event.stopPropagation();
          saveReadNotificationKeys([...getReadNotificationKeys(), ...notificationItems.map((item) => item.key).filter(Boolean)]);
          notificationPanelUnread = new Set();
          if (notificationPanelFilter === 'unread') notificationPanelFilter = 'all';
          renderNotificationDropdown(); syncNotificationBadge();
          notificationDropdown.querySelector('.npanel-chip[aria-pressed="true"]')?.focus({ preventScroll: true });
          return;
        }
        const clear = event.target.closest('[data-notification-clear]');
        const undo = event.target.closest('[data-notification-undo]');
        if (!clear && !undo) return;
        event.preventDefault();
        event.stopPropagation();
        if (clear) {
          const keys = notificationItems.map((item) => item.key).filter(Boolean);
          if (!keys.length) return;
          saveClearedNotificationKeys([...getClearedNotificationKeys(), ...keys]);
          saveReadNotificationKeys([...getReadNotificationKeys(), ...keys]);
          notificationUndoKeys = withNotificationParts(keys); // (their lasting parts too, or Undo would not bring them back)
          notificationItems = [];
          notificationPanelFilter = 'all';
        } else {
          const restore = new Set(notificationUndoKeys || []);
          saveClearedNotificationKeys(getClearedNotificationKeys().filter((key) => !restore.has(key)));
          notificationUndoKeys = null;
          await sendNoticeMarks([...restore], 'uncleared'); // (the server first, or the feed would clear them again)
          await refreshNotificationMessages(); // brings the restored ones back (and re-renders)
        }
        renderNotificationDropdown(); syncNotificationBadge(); renderNotificationsPage();
        notificationDropdown.querySelector(clear ? '[data-notification-undo]' : '[data-notification-clear]')?.focus({ preventScroll: true });
      });
    }

    // Phones: the notification and profile menus open as bottom sheets with a backdrop and swipe-down to close.
    if (document.body.matches('.employee-mobile-header, .app-mobile-header')) {
      const sheetQuery = window.matchMedia('(max-width: 700px)');
      const panels = [notificationDropdown, profileDropdown].filter(Boolean);
      const backdrop = document.createElement('div');
      backdrop.className = 'notification-sheet-backdrop';
      backdrop.hidden = true;
      (panels[0] || document.body).before(backdrop);
      const openPanel = () => panels.find((panel) => !panel.hasAttribute('hidden'));
      const hideSheets = () => {
        if (notificationDropdown) { notificationDropdown.setAttribute('hidden', ''); notificationToggle?.setAttribute('aria-expanded', 'false'); }
        if (profileDropdown) { profileDropdown.setAttribute('hidden', ''); profileMenuToggle?.setAttribute('aria-expanded', 'false'); }
      };
      const syncSheets = () => {
        const open = sheetQuery.matches && openPanel();
        backdrop.hidden = !open;
        document.body.classList.toggle('notification-sheet-open', !!open);
        panels.forEach((panel) => { if (panel.hasAttribute('hidden')) { panel.style.transform = ''; panel.style.transition = ''; panel.style.animation = ''; } });
      };
      panels.forEach((panel) => new MutationObserver(syncSheets).observe(panel, { attributes: true, attributeFilter: ['hidden'] }));
      sheetQuery.addEventListener('change', syncSheets);

      // Notifications: a side panel from the right edge (like the menu drawer on the left)
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
      // Closing slides the panel back out to the right while the dimmed page fades back in
      const closeNotificationPanel = () => {
        const panel = notificationDropdown;
        if (!panel || panel.hasAttribute('hidden') || panel.classList.contains('is-closing')) return;
        if (!sheetQuery.matches || reducedMotion.matches) { hideSheets(); return; }
        panel.classList.add('is-closing');
        panel.style.animation = 'none';
        void panel.offsetWidth; // settle the dropped entrance animation first, or the slide-out jumps straight to the end
        panel.style.transition = 'transform .28s cubic-bezier(.4, 0, .7, .2)';
        panel.style.transform = 'translateX(104%)';
        backdrop.classList.add('is-leaving');
        setTimeout(() => {
          backdrop.classList.remove('is-leaving');
          panel.classList.remove('is-closing');
          hideSheets();
        }, 270);
      };
      closeNotificationPanelAnimated = closeNotificationPanel;

      if (sheetQuery.matches && location.hash === '#notifications' && notificationToggle && notificationDropdown) {
        history.replaceState(null, '', location.pathname + location.search);
        setTimeout(() => { if (notificationDropdown.hasAttribute('hidden')) notificationToggle.click(); }, 150);
      }

      // Profile: the bottom sheet slides back down while the dimmed page fades back in
      const closeProfileSheet = () => {
        const panel = profileDropdown;
        if (!panel || panel.hasAttribute('hidden') || panel.classList.contains('is-closing')) return;
        if (!sheetQuery.matches || reducedMotion.matches) { hideSheets(); return; }
        panel.classList.add('is-closing');
        panel.style.animation = 'none';
        void panel.offsetWidth; // settle the dropped entrance animation first, or the slide-down jumps straight to the end
        panel.style.transition = 'transform .28s cubic-bezier(.4, 0, .7, .2)';
        panel.style.transform = 'translateY(105%)';
        backdrop.classList.add('is-leaving');
        setTimeout(() => {
          backdrop.classList.remove('is-leaving');
          panel.classList.remove('is-closing');
          hideSheets();
        }, 270);
      };
      backdrop.addEventListener('click', (event) => {
        event.stopPropagation();
        const open = openPanel();
        if (open === notificationDropdown) closeNotificationPanel();
        else if (open === profileDropdown) closeProfileSheet();
        else hideSheets();
      });
      notificationDropdown?.addEventListener('click', (event) => {
        const chip = event.target.closest('.npanel-chip[data-filter]');
        if (chip) {
          event.stopPropagation(); // the chip is replaced by the re-render; don't let the outside-click handler close the panel
          let next = chip.dataset.filter;
          if (next === notificationPanelFilter) {
            if (!chip.closest('.npanel-chips.is-tiles')) return;
            next = 'all'; // (phones' tiles: the chosen one again = everything, there is no "All" tile)
          }
          const oldChips = chip.parentElement;
          const oldActive = oldChips.querySelector('.npanel-chip[aria-pressed="true"]');
          const firstChip = oldChips.querySelector('.npanel-chip');
          const from = oldActive ? { left: oldActive.offsetLeft, top: oldActive.offsetTop - (firstChip?.offsetTop || 0), width: oldActive.offsetWidth } : null;
          const filters = [...oldChips.querySelectorAll('.npanel-chip')].map((c) => c.dataset.filter);
          const direction = filters.indexOf(next) > filters.indexOf(notificationPanelFilter) ? 1 : -1;
          const chipsScroll = oldChips.scrollLeft;
          notificationPanelFilter = next;
          renderNotificationDropdown();
          const chips = notificationDropdown.querySelector('.npanel-chips');
          if (chips) chips.scrollLeft = chipsScroll;
          placeNotificationGlider(from);
          notificationDropdown.querySelector('.npanel-chips.is-tiles .npanel-chip[aria-pressed="true"]')?.classList.add('is-picked');
          const list = notificationDropdown.querySelector('.npanel-list');
          if (list) {
            list.scrollTo({ top: 0 });
            list.style.setProperty('--dir', direction);
            list.classList.add('is-filtering');
            clearTimeout(list._filterTimer);
            list._filterTimer = setTimeout(() => list.classList.remove('is-filtering'), 900);
          }
          notificationDropdown.querySelector(`.npanel-chip[data-filter="${CSS.escape(next)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
          return;
        }
        // A row does exactly what the matching classic row does (popup for employees, open the page for admins)
        const row = event.target.closest('.npanel-item[data-message-key]');
        if (row) {
          event.preventDefault();
          const key = row.dataset.messageKey;
          notificationPanelUnread?.delete(key);
          [...notificationDropdown.querySelectorAll('.notification-item')].find((item) => item.dataset.messageKey === key)?.click();
        }
      });
      document.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape' || !sheetQuery.matches) return;
        if (openPanel() === notificationDropdown) closeNotificationPanel();
        else if (openPanel() === profileDropdown) closeProfileSheet();
      });
      if (notificationDropdown) {
        const panel = notificationDropdown;
        let startX = null, startY = 0, startTime = 0, dx = 0, dragging = false;
        panel.addEventListener('touchstart', (event) => {
          startX = null;
          if (!sheetQuery.matches || event.touches.length !== 1) return;
          if (event.target.closest('.npanel-chips')) return; // swiping the filter chips scrolls them, it doesn't move the panel
          startX = event.touches[0].clientX; startY = event.touches[0].clientY; startTime = Date.now(); dx = 0; dragging = false;
        }, { passive: true });
        panel.addEventListener('touchmove', (event) => {
          if (startX === null) return;
          dx = event.touches[0].clientX - startX;
          const dy = event.touches[0].clientY - startY;
          if (!dragging) {
            if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { startX = null; return; } // scrolling the list
            if (dx < 10 || dx < Math.abs(dy)) return;
            dragging = true;
            panel.style.animation = 'none';
            panel.style.transition = 'none';
          }
          event.preventDefault();
          panel.style.transform = `translateX(${Math.max(0, dx)}px)`;
        }, { passive: false });
        panel.addEventListener('touchend', () => {
          if (startX === null || !dragging) { startX = null; return; }
          const velocity = dx / Math.max(1, Date.now() - startTime);
          startX = null; dragging = false;
          if (dx > 90 || velocity > 0.5) {
            panel.style.transition = 'transform .2s cubic-bezier(.4,0,1,1)';
            panel.style.transform = 'translateX(105%)';
            backdrop.classList.add('is-leaving');
            setTimeout(() => { backdrop.classList.remove('is-leaving'); hideSheets(); }, 190);
          } else {
            panel.style.transition = 'transform .26s cubic-bezier(.2,.8,.2,1)';
            panel.style.transform = '';
          }
        });
        panel.addEventListener('touchcancel', () => { if (dragging) { dragging = false; startX = null; panel.style.transform = ''; } });
      }

      // Profile: bottom sheet, swipe down to close
      panels.filter((panel) => panel !== notificationDropdown).forEach((panel) => {
        let startY = null, startTime = 0, distance = 0, dragging = false;
        panel.addEventListener('touchstart', (event) => {
          startY = null;
          if (!sheetQuery.matches || event.touches.length !== 1) return;
          const list = panel.querySelector('.notification-feed-list');
          const onHead = !!event.target.closest('.notification-feed-head, .profile-theme-heading');
          if (!onHead && list && list.scrollTop > 0) return;
          startY = event.touches[0].clientY; startTime = Date.now(); distance = 0; dragging = false;
        }, { passive: true });
        panel.addEventListener('touchmove', (event) => {
          if (startY === null) return;
          distance = event.touches[0].clientY - startY;
          if (!dragging) {
            if (distance < 8) { if (distance < 0) startY = null; return; }
            dragging = true;
            panel.style.animation = 'none';
            panel.style.transition = 'none';
          }
          event.preventDefault();
          panel.style.transform = `translateY(${Math.max(0, distance)}px)`;
        }, { passive: false });
        const endDrag = () => {
          if (startY === null || !dragging) { startY = null; return; }
          const velocity = distance / Math.max(1, Date.now() - startTime);
          startY = null; dragging = false;
          if (distance > 100 || velocity > 0.65) {
            panel.style.transition = 'transform .2s ease-in';
            panel.style.transform = 'translateY(105%)';
            backdrop.classList.add('is-leaving');
            setTimeout(() => { backdrop.classList.remove('is-leaving'); hideSheets(); panel.style.animation = ''; }, 190);
          } else {
            // (springs back; its opening animation comes back only once it is hidden (syncSheets): put back while it
            // was still open, it played again - the menu dropped to the foot of the screen and rose again; 2026-12-09)
            panel.style.transition = 'transform .26s cubic-bezier(.2,.8,.2,1)';
            panel.style.transform = '';
            setTimeout(() => { if (!dragging) panel.style.transition = ''; }, 280);
          }
        };
        panel.addEventListener('touchend', endDrag);
        panel.addEventListener('touchcancel', () => { if (dragging) { dragging = false; startY = null; panel.style.transform = ''; } });
      });
    }

    window.addEventListener('storage', handleNotificationStorageChange);

    if (profileMenuToggle && profileDropdown) {
      const profileDropdownTitle = profileDropdown.querySelector('.notification-dropdown-title');
      if (profileDropdownTitle) {
        profileDropdownTitle.textContent = employeeDisplayName;
      }

      profileMenuToggle.addEventListener('click', (event) => {
        event.stopPropagation();
        const isOpen = profileDropdown.hasAttribute('hidden');
        closeDropdowns();
        if (isOpen) {
          profileDropdown.removeAttribute('hidden');
          profileMenuToggle.setAttribute('aria-expanded', 'true');
        }
      });
    }

    document.addEventListener('click', (event) => {
      const clickedInsideNotification = notificationDropdown?.contains(event.target);
      const clickedInsideProfile = profileDropdown?.contains(event.target);
      const clickedTrigger = notificationToggle?.contains(event.target) || profileMenuToggle?.contains(event.target);
      if (!clickedInsideNotification && !clickedInsideProfile && !clickedTrigger) {
        closeDropdowns();
      }
    });
  }

  if (registerForm) {
    registerForm.addEventListener('submit', async (e) => {
      e.preventDefault();

      const nbiFileInput = document.getElementById('nbiFile');
      const resumeFileInput = document.getElementById('resumeFile');
      let nbiFileName = '';
      let nbiFileData = '';
      let resumeFileName = '';
      let resumeFileData = '';

      if (nbiFileInput?.files?.[0]) {
        const file = nbiFileInput.files[0];
        nbiFileName = file.name;
        nbiFileData = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result || '');
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(file);
        });
      }

      if (resumeFileInput?.files?.[0]) {
        const file = resumeFileInput.files[0];
        resumeFileName = file.name;
        resumeFileData = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result || '');
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(file);
        });
      }

      const payload = {
        fullName: document.getElementById('fullName').value,
        username: document.getElementById('regUsername').value,
        password: document.getElementById('regPassword').value,
        email: document.getElementById('email').value,
        employeeNumber: document.getElementById('employeeNumber').value,
        contactNumber: document.getElementById('contactNumber').value,
        address: document.getElementById('address').value,
        emergencyContact: document.getElementById('emergencyContact').value,
        emergencyNumber: document.getElementById('emergencyNumber').value,
        tin: document.getElementById('tin').value,
        philhealth: document.getElementById('philhealth').value,
        nbiFileName,
        nbiFileData,
        resumeFileName,
        resumeFileData,
        pagibig: document.getElementById('pagibig').value,
        sss: document.getElementById('sss').value,
        role: 'employee'
      };

      try {
        const result = await fetchJson('/api/register', {
          method: 'POST',
          body: JSON.stringify(payload)
        });

        setMessage(registerMessage, result.message || 'Registration complete');
        registerForm.reset();
        refreshAllData();
      } catch (error) {
        setMessage(registerMessage, 'Unable to create employee.');
      }
    });
  }

  function updateCameraPreviewSizing() {
    if (!attendanceVideo) return;
    const previewShell = attendanceVideo.closest('.camera-shell-preview');
    if (!previewShell) return;

    const videoWidth = attendanceVideo.videoWidth;
    const videoHeight = attendanceVideo.videoHeight;
    if (videoWidth && videoHeight) {
      const ratio = videoWidth / videoHeight;
      previewShell.style.setProperty('--camera-aspect', `${ratio.toFixed(4)} / 1`);
    }
  }

  // Photos are taken with the phone's own camera app wherever the page cannot run a live preview: on phones, and on
  // any touch device whose browser gives this address no camera (a plain http address on the office network). A phone
  // held sideways or set to "Desktop site" used to land on the live preview there and never got a camera.
  const liveCameraSupported = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  // On a secure address (https) the page has the camera itself, on a phone too: the photo is taken inside the page, which
  // never leaves it — so the phone cannot close the page and lose the photo (2026-10-09).
  const usePhoneCamera = !!attendanceVideo && matchMedia('(pointer: coarse)').matches && !liveCameraSupported;
  // (the secure address has opened on this device: its usual address may send it here without checking again. A cookie,
  // because both addresses of this computer can read it.)
  if (location.protocol === 'https:') { try { document.cookie = 'hr_secure_ok=1; max-age=31536000; path=/; SameSite=Lax'; } catch {} }
  const CAMERA_OPEN_KEY = 'hr-attendance-camera-open';
  let phoneCameraInput = null;
  // The secure address of this page, where the browser gives the page a camera. A phone that lost its photo is taken
  // there (below), and so is a computer on the plain address, whose browser gives it no camera at all (2026-10-29: it
  // could only say "use your phone"; startCamera). A page on the usual web port (the office address, Apache's
  // front door) goes to the same name on the usual https port, where the front door answers too; a page on :3000 goes
  // to the HRIS's own secure port (:3443). "?stay" in the address keeps the device on this page.
  // The link is offered when the device was sent there a moment ago and is back here: the page did not open there (the
  // browser's warning was refused, or the address could not be reached). It is not sent again by itself — that would
  // trap it — and this page stays usable.
  const secureLink = document.createElement('a');
  secureLink.className = 'secure-page-link';
  secureLink.textContent = 'Open the secure page';
  secureLink.hidden = true;
  if (attendanceVideo) attendanceMessage?.after(secureLink);
  const SECURE_TRIED_KEY = 'hr-secure-page-tried';
  const toSecurePage = async (lostNow) => {
    if (location.protocol === 'https:' || new URLSearchParams(location.search).has('stay')) return false;
    try {
      const door = await fetch('/api/secure-door', { cache: 'no-store' }).then((response) => (response.ok ? response.json() : null));
      if (!door || !door.port) return false;
      const target = `https://${location.hostname}${location.port ? ':' + door.port : ''}${location.pathname}${location.search}`;
      const openedBefore = /(?:^|;\s*)hr_secure_ok=1/.test(document.cookie);
      const tried = Number(sessionStorage.getItem(SECURE_TRIED_KEY)) || 0;
      const device = usePhoneCamera ? 'phone' : 'computer', Press = usePhoneCamera ? 'Tap' : 'Click', press = Press.toLowerCase();
      const lost = lostNow ? 'Your phone closed this page while its camera was open, so that photo was lost. ' : '';
      if (!openedBefore && tried && Date.now() - tried < 600000) {
        setMessage(attendanceMessage, lost + `The secure page, where the camera works inside the page, did not open on this ${device}. ${Press} the link to try again — if your browser shows a warning, ${press} Advanced, then Proceed. If it still does not open, tell the admin.`);
        secureLink.href = target; secureLink.hidden = false;
        return true;
      }
      try { sessionStorage.setItem(SECURE_TRIED_KEY, String(Date.now())); } catch {}
      setMessage(attendanceMessage, lost + 'Opening the secure page, where the camera works inside the page…' + (openedBefore ? '' : ` If your browser shows a warning, ${press} Advanced, then Proceed.`));
      if (capturePhotoBtn) capturePhotoBtn.disabled = true;
      setTimeout(() => { if (capturePhotoBtn) capturePhotoBtn.disabled = false; location.assign(target); }, openedBefore ? 700 : lostNow ? 4500 : 2500);
      return true;
    } catch { return false; }
  };
  if (usePhoneCamera) {
    document.body.classList.add('phone-camera-mode');
    phoneCameraInput = document.createElement('input');
    phoneCameraInput.type = 'file';
    phoneCameraInput.accept = 'image/*';
    phoneCameraInput.setAttribute('capture', 'user');
    phoneCameraInput.hidden = true;
    document.body.append(phoneCameraInput);
    const hint = document.createElement('div');
    hint.className = 'phone-camera-hint';
    const icon = document.createElement('span'); icon.textContent = '◎'; icon.setAttribute('aria-hidden','true');
    const title = document.createElement('strong'); title.textContent = 'Take your attendance photo';
    const description = document.createElement('p'); description.textContent = 'Open your phone camera, take a photo, then review it before confirming.';
    hint.append(icon,title,description);
    const shell = attendanceVideo.closest('.camera-shell-preview');
    shell?.append(hint);
    const inlinePhoto = document.createElement('img');
    inlinePhoto.className = 'phone-attendance-photo';
    inlinePhoto.alt = 'Your attendance photo';
    inlinePhoto.hidden = true;
    shell?.append(inlinePhoto);
    // A photo that is taken but not submitted yet says so, and a tap on it opens the confirmation again
    const pendingNote = document.createElement('button');
    pendingNote.type = 'button';
    pendingNote.className = 'phone-photo-note';
    pendingNote.textContent = 'Not submitted yet · Tap to review';
    pendingNote.hidden = true;
    shell?.append(pendingNote);
    pendingNote.addEventListener('click', () => openImagePreviewModal());
    inlinePhoto.addEventListener('click', () => { if (!pendingNote.hidden) openImagePreviewModal(); });
    // The box shows the photo waiting to be submitted, or today's saved photo. A saved photo comes from the server and
    // on weak Wi-Fi it can fail to arrive: it is tried again a few times before the box goes back to the hint, and a
    // photo the box already shows is never loaded again.
    let shownSource = '', photoTries = 0, photoRetry = 0;
    const showHint = () => {
      clearTimeout(photoRetry); shownSource = '';
      inlinePhoto.hidden = true; inlinePhoto.removeAttribute('src');
      hint.hidden = false; pendingNote.hidden = true;
      shell.classList.remove('has-attendance-photo', 'is-loading-photo');
    };
    window.showPhoneAttendancePhoto = (source, pending = false) => {
      if (!source) { showHint(); return; }
      pendingNote.hidden = !pending;
      if (shownSource === source && !inlinePhoto.hidden) return;
      clearTimeout(photoRetry); photoTries = 0; shownSource = source;
      shell.classList.toggle('is-loading-photo', !source.startsWith('data:'));
      inlinePhoto.src = source;
      inlinePhoto.hidden = false;
      hint.hidden = true;
      shell.classList.add('has-attendance-photo');
    };
    inlinePhoto.addEventListener('load', () => shell.classList.remove('is-loading-photo'));
    inlinePhoto.addEventListener('error', () => {
      const source = shownSource;
      if (!source) return;
      if (!source.startsWith('data:') && photoTries < 3) {
        photoTries += 1;
        const attempt = photoTries;
        photoRetry = setTimeout(() => { if (shownSource === source) inlinePhoto.src = source + (source.includes('?') ? '&' : '?') + 'retry=' + attempt; }, 1500 * attempt);
        return;
      }
      showHint();
    });
    const savedPhoto = document.querySelector('.time-history-photo-card img');
    if (savedPhoto) window.showPhoneAttendancePhoto(savedPhoto.src);
    if (capturePhotoBtn) capturePhotoBtn.textContent = 'Open phone camera';
    // The photo as it is kept: at most 1600 px on its long side, JPEG
    const readPhoto = async (file) => {
      const url = URL.createObjectURL(file);
      try {
        let source, width, height;
        try {
          source = new Image(); source.src = url; await source.decode();
          width = source.naturalWidth; height = source.naturalHeight;
        } catch (error) {
          // some phones refuse a large photo this way: decode it the other way before giving up
          if (!window.createImageBitmap) throw error;
          source = await createImageBitmap(file);
          width = source.width; height = source.height;
        }
        if (!width || !height) throw new Error('Empty photo');
        const scale = Math.min(1, 1600 / Math.max(width, height));
        attendanceCanvas.width = Math.max(1, Math.round(width * scale));
        attendanceCanvas.height = Math.max(1, Math.round(height * scale));
        const context = attendanceCanvas.getContext('2d');
        if (!context) throw new Error('Canvas unavailable');
        context.drawImage(source,0,0,attendanceCanvas.width,attendanceCanvas.height);
        if (source.close) source.close();
        const dataUrl = attendanceCanvas.toDataURL('image/jpeg', .88);
        if (!dataUrl.startsWith('data:image/jpeg')) throw new Error('Photo could not be prepared');
        return dataUrl;
      } finally { URL.revokeObjectURL(url); }
    };
    const forgetCameraOpen = () => { try { sessionStorage.removeItem(CAMERA_OPEN_KEY); } catch {} };
    phoneCameraInput.addEventListener('change', async () => {
      forgetCameraOpen();
      const file = phoneCameraInput.files?.[0];
      if (!file) return;
      // (some camera apps hand the photo back without saying its type, so only a file that names another type is refused)
      if (file.type && !file.type.startsWith('image/')) { setMessage(attendanceMessage,'Please take or choose a photo.'); return; }
      if (capturePhotoBtn) { capturePhotoBtn.disabled = true; capturePhotoBtn.textContent = 'Preparing your photo…'; }
      try {
        attendanceImageData.value = await readPhoto(file);
        hasCapturedPhoto = true; photoConfirmed = false;
        setMessage(attendanceMessage,'');
        resetConfirmation();
        syncPhonePhotoBox();
        openImagePreviewModal();
      } catch { setMessage(attendanceMessage,'This photo could not be opened. Please take it again.'); }
      finally { phoneCameraInput.value = ''; if (capturePhotoBtn) { capturePhotoBtn.disabled = false; capturePhotoBtn.textContent = 'Open phone camera'; } }
    });
    // Some phones close this page to free memory while their camera is open, and load it again afterwards: that photo
    // never reaches the page. The moment the camera was opened is noted so the reloaded page can say what happened
    // (the note is dropped as soon as the camera comes back to a page that is still here).
    phoneCameraInput.addEventListener('cancel', forgetCameraOpen);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(forgetCameraOpen, 4000); });
    window.addEventListener('focus', () => setTimeout(forgetCameraOpen, 4000));
    // The photo is back (or the camera was closed without one): the page no longer has to be held
    phoneCameraInput.addEventListener('change', releasePage);
    phoneCameraInput.addEventListener('cancel', releasePage);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(releasePage, 2500); });
    // A phone that closed this page with the photo anyway (reported: Honor 600 5G) cannot use its own camera app here.
    // It is taken to the secure address (toSecurePage, above), where the camera is inside the page — now, and each time
    // it opens Time In / Out from then on (the phone remembers). "?stay" in the address keeps a phone on this page.
    const CAMERA_LOST_KEY = 'hr-attendance-camera-lost';
    try {
      const opened = Number(sessionStorage.getItem(CAMERA_OPEN_KEY));
      forgetCameraOpen();
      if (opened && Date.now() - opened < 600000) {
        try { localStorage.setItem(CAMERA_LOST_KEY, String(Date.now())); } catch {}
        toSecurePage(true).then((moved) => { if (!moved) setMessage(attendanceMessage,'Your phone reloaded this page while the camera was open, so that photo was lost. Tap “Open phone camera” to take it again.'); });
      } else if (localStorage.getItem(CAMERA_LOST_KEY)) toSecurePage(false);
    } catch {}
  }
  // While the phone's own camera app is open, the page plays ten seconds of silence over and over. A phone keeps a
  // browser that is playing sound running, where it may close an idle one behind the camera to free memory — which is
  // how the photo got lost. Nothing is heard, and it stops as soon as the camera comes back.
  let pageHold = null;
  function holdPage() {
    try {
      if (!pageHold) {
        const rate = 8000, seconds = 10, wav = new Uint8Array(44 + rate * seconds), view = new DataView(wav.buffer);
        const text = (at, value) => { for (let i = 0; i < value.length; i++) wav[at + i] = value.charCodeAt(i); };
        text(0, 'RIFF'); view.setUint32(4, wav.length - 8, true); text(8, 'WAVEfmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
        view.setUint32(24, rate, true); view.setUint32(28, rate, true); view.setUint16(32, 1, true); view.setUint16(34, 8, true); text(36, 'data'); view.setUint32(40, rate * seconds, true);
        wav.fill(128, 44);
        pageHold = new Audio(URL.createObjectURL(new Blob([wav], { type: 'audio/wav' })));
        pageHold.loop = true;
      }
      const playing = pageHold.play();
      if (playing && playing.catch) playing.catch(() => {});
    } catch {}
  }
  function releasePage() { try { if (pageHold && !pageHold.paused) pageHold.pause(); } catch {} }
  function openPhoneCamera() {
    try { sessionStorage.setItem(CAMERA_OPEN_KEY, String(Date.now())); } catch {}
    holdPage();
    phoneCameraInput.value = ''; phoneCameraInput.click();
  }
  // What the phone's photo box shows: the photo waiting to be submitted, else today's photo for the chosen direction
  // (one saved a moment ago is already on this phone, so it is not downloaded again), else the hint.
  function syncPhonePhotoBox() {
    if (!window.showPhoneAttendancePhoto) return;
    const pending = hasCapturedPhoto && !!attendanceImageData?.value;
    const mode = timeCaptureForm && timeCaptureMode() === 'out' ? 'out' : 'in';
    window.showPhoneAttendancePhoto(pending ? attendanceImageData.value : (savedCapturePhoto(mode) || todayPhotos[mode] || ''), pending);
  }

  // The notice above the camera when Time Out is chosen and today has no time in
  const timingOutWithoutTimeIn = () => !!timeCaptureForm && noTimeInToday === true && timeCaptureMode() === 'out';
  function syncNoTimeInNote() {
    if (!timeCaptureForm) return;
    if (!noTimeInNote) {
      noTimeInNote = document.createElement('p');
      noTimeInNote.className = 'capture-no-time-in';
      noTimeInNote.setAttribute('role', 'status');
      noTimeInNote.hidden = true;
      timeCaptureForm.before(noTimeInNote);
    }
    const show = timingOutWithoutTimeIn();
    noTimeInNote.textContent = show ? (timedOutToday ? NO_TIME_IN_DONE : NO_TIME_IN_NOTICE) : '';
    noTimeInNote.hidden = !show;
  }

  // The live camera (computers). One start at a time: a second call waits for the same camera instead of opening
  // another one. cameraWanted is false once Time In / Out is left, so a camera that arrives late is closed again.
  let cameraStarting = null;
  let cameraWanted = false;
  let cameraRestarts = [];
  const cameraLive = () => !!cameraStream && cameraStream.getVideoTracks().some((track) => track.readyState === 'live');
  function releaseCamera() {
    if (cameraStream) cameraStream.getTracks().forEach((track) => track.stop());
    cameraStream = null;
    if (attendanceVideo) attendanceVideo.srcObject = null;
  }
  function setCameraMessage(message) {
    if (!attendanceMessage) return;
    if (message) { setMessage(attendanceMessage, message); attendanceMessage.dataset.camera = '1'; }
    else if (attendanceMessage.dataset.camera) { setMessage(attendanceMessage, ''); delete attendanceMessage.dataset.camera; }
  }

  async function startCamera() {
    if (usePhoneCamera || !attendanceVideo) return false;
    cameraWanted = true;
    if (cameraLive()) {
      if (attendanceVideo.srcObject !== cameraStream) attendanceVideo.srcObject = cameraStream;
      if (attendanceVideo.paused) attendanceVideo.play().catch(() => {});
      requestAnimationFrame(updateCameraPreviewSizing);
      return true;
    }
    if (cameraStarting) return cameraStarting;
    releaseCamera(); // a camera that stopped by itself (sleep, unplugged, taken by another app) is opened again
    cameraStarting = (async () => {
      try {
        if (!liveCameraSupported) throw new Error('No camera for this address');
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
        if (!cameraWanted) { stream.getTracks().forEach((track) => track.stop()); return false; }
        cameraStream = stream;
        stream.getVideoTracks().forEach((track) => track.addEventListener('ended', () => {
          if (cameraStream !== stream || !cameraWanted || document.hidden) return;
          // (not more than three times a minute, in case the camera keeps dropping)
          const now = Date.now();
          cameraRestarts = cameraRestarts.filter((time) => now - time < 60000);
          if (cameraRestarts.length >= 3) { releaseCamera(); setCameraMessage('The camera stopped. Check that it is connected, then press Capture photo.'); return; }
          cameraRestarts.push(now);
          startCamera();
        }));
        attendanceVideo.srcObject = stream;
        attendanceVideo.onloadedmetadata = () => {
          updateCameraPreviewSizing();
          attendanceVideo.play().catch(() => {});
        };
        requestAnimationFrame(updateCameraPreviewSizing);
        setTimeout(updateCameraPreviewSizing, 250);
        setCameraMessage('');
        return true;
      } catch (error) {
        // a computer on the plain address: its camera is on the secure page (taken there, or offered the link)
        if (!liveCameraSupported && await toSecurePage(false)) return false;
        setCameraMessage(liveCameraSupported
          ? 'Camera access was blocked or unavailable. Allow the camera for this site, then try again.'
          : 'The camera can’t be used in this browser at this address. Please use your phone to time in or out.');
        return false;
      } finally { cameraStarting = null; }
    })();
    return cameraStarting;
  }
  // Back on the page (after sleep, or another tab): a camera that stopped meanwhile is opened again
  document.addEventListener('visibilitychange', () => { if (!document.hidden && cameraWanted && !cameraLive() && !cameraStarting) startCamera(); });

  // A picture can be taken once the preview shows a frame of a live camera — its size alone arrives earlier
  const cameraHasFrame = () => cameraLive() && attendanceVideo.srcObject === cameraStream && attendanceVideo.videoWidth > 0 && attendanceVideo.readyState >= 2;
  async function waitForCameraFrame(ms = 8000) {
    let until = Date.now() + ms;
    let starts = 0;
    while (Date.now() < until) {
      if (cameraHasFrame()) return true;
      const starting = !!cameraStarting || !cameraLive();
      if (!(await startCamera())) return false; // (when the camera is on, this only puts it back in the preview)
      // allowing the camera takes as long as the employee needs, so the wait starts over once it is on
      if (starting && (starts += 1) <= 3) until = Date.now() + ms;
      await new Promise((resolve) => setTimeout(resolve, 120));
    }
    return cameraHasFrame();
  }
  // One flat colour (a camera that stopped, or a covered lens) is not a photo
  function frameIsBlank() {
    try {
      const probe = document.createElement('canvas');
      probe.width = 32; probe.height = 24;
      const context = probe.getContext('2d');
      context.drawImage(attendanceCanvas, 0, 0, 32, 24);
      const pixels = context.getImageData(0, 0, 32, 24).data;
      let darkest = 255, lightest = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        const light = (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3;
        if (light < darkest) darkest = light;
        if (light > lightest) lightest = light;
      }
      return lightest - darkest < 6;
    } catch { return false; }
  }
  function grabFrame() {
    const context = attendanceCanvas.getContext('2d');
    const width = attendanceVideo.videoWidth, height = attendanceVideo.videoHeight;
    if (!context || !width || !height) return '';
    const scale = Math.min(1, 1600 / Math.max(width, height));
    attendanceCanvas.width = Math.max(1, Math.round(width * scale));
    attendanceCanvas.height = Math.max(1, Math.round(height * scale));
    context.drawImage(attendanceVideo, 0, 0, attendanceCanvas.width, attendanceCanvas.height);
    if (frameIsBlank()) return '';
    const dataUrl = attendanceCanvas.toDataURL('image/jpeg', .9);
    return dataUrl.startsWith('data:image/jpeg') ? dataUrl : '';
  }

  function updatePhotoConfirmationMeta() {
    const now = new Date();
    if (photoConfirmationEmployeeName) {
      photoConfirmationEmployeeName.textContent = employeeDisplayName;
    }
    if (photoConfirmationDate) {
      photoConfirmationDate.textContent = now.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
    }
    if (photoConfirmationTime) {
      photoConfirmationTime.textContent = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    }
  }

  // The line above the confirmation's buttons: "Saving…" while the photo is sent, or why it was not saved
  const photoConfirmationStatus = document.getElementById('photoConfirmationStatus');
  const confirmSubmitLabel = confirmPhotoSubmitBtn ? confirmPhotoSubmitBtn.textContent : 'Confirm & Submit';
  let savingAttendance = false;
  function setConfirmStatus(text, tone = '') {
    if (!photoConfirmationStatus) return;
    photoConfirmationStatus.textContent = text;
    photoConfirmationStatus.dataset.tone = tone;
    photoConfirmationStatus.hidden = !text;
  }
  function resetConfirmation() {
    setConfirmStatus('');
    if (confirmPhotoSubmitBtn) { delete confirmPhotoSubmitBtn.dataset.shot; confirmPhotoSubmitBtn.textContent = confirmSubmitLabel; }
  }
  // While the photo is being sent the confirmation stays open and locked, so nothing can be pressed twice
  function setSavingState(saving, text = '') {
    savingAttendance = saving;
    [retakePhotoBtn, cancelPhotoBtn, closeImagePreviewModal, capturePhotoBtn].forEach((button) => { if (button) button.disabled = saving; });
    if (confirmPhotoSubmitBtn && saving) confirmPhotoSubmitBtn.textContent = 'Saving…';
    setPhotoConfirmationButtonsState();
    if (saving) setConfirmStatus(text, 'saving');
  }

  function setPhotoConfirmationButtonsState() {
    if (confirmPhotoSubmitBtn) {
      confirmPhotoSubmitBtn.disabled = savingAttendance || !hasCapturedPhoto || !attendanceImageData || !attendanceImageData.value;
    }
  }

  // Phones (owner 2026-10-27, "Slide down + saved pill"): the confirmation slides down and the background fades before
  // it is hidden (attendance-time-phone.css, class is-closing)
  const sheetPhone = window.matchMedia('(max-width: 700px)');
  let sheetTimer = 0;

  function openImagePreviewModal() {
    if (!hasCapturedPhoto || !attendanceImageData || !attendanceImageData.value || !imagePreviewModal || !imagePreviewModalImage) return;
    if (imagePreviewModalImage.getAttribute('src') !== attendanceImageData.value) imagePreviewModalImage.src = attendanceImageData.value;
    if (document.body.classList.contains('attendance-capture-page') && imagePreviewModal.parentElement !== document.body) document.body.append(imagePreviewModal);
    updatePhotoConfirmationMeta();
    setPhotoConfirmationButtonsState();
    // the same notice at the confirmation (the line is left alone while it says why a save failed)
    if (photoConfirmationStatus && !savingAttendance && photoConfirmationStatus.dataset.tone !== 'error') {
      const warn = timingOutWithoutTimeIn();
      setConfirmStatus(warn ? NO_TIME_IN_NOTICE : '', warn ? 'warn' : '');
    }
    photoConfirmed = false;
    clearTimeout(sheetTimer); // (a window still sliding away is shown again at once)
    imagePreviewModal.classList.remove('is-closing');
    imagePreviewModal.style.display = 'grid';
    requestAnimationFrame(() => {
      imagePreviewModal.classList.add('is-open');
    });
  }

  // then: what to do once the window is hidden
  function closeImagePreviewModalHandler(then) {
    if (!imagePreviewModal || savingAttendance) return;
    const done = typeof then === 'function' ? then : null;
    imagePreviewModal.classList.remove('is-open');
    clearTimeout(sheetTimer);
    if (sheetPhone.matches && imagePreviewModal.style.display !== 'none' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      imagePreviewModal.classList.add('is-closing');
      sheetTimer = setTimeout(() => {
        imagePreviewModal.classList.remove('is-closing');
        imagePreviewModal.style.display = 'none';
        if (done) done();
      }, 300);
      return;
    }
    imagePreviewModal.classList.remove('is-closing');
    imagePreviewModal.style.display = 'none';
    if (done) done();
  }

  // Phones (owner 2026-10-27): "Confirm & Submit" shows a loading ring while the photo is saved - a white ring fills
  // round beside "Saving Time In…", then closes with a check, "Time In saved", before the window closes
  // (attendance-time-phone.css). The ring first ran on "Take Time In photo"; the owner asked for it here: "revise can
  // you do the loading animation in the confirm & submit".
  const confirmRingPhone = window.matchMedia('(max-width: 700px)');
  const SHOT_RING = '<span class="at-shot" aria-hidden="true"><svg viewBox="0 0 24 24"><circle class="at-shot-track" cx="12" cy="12" r="9"/>'
    + '<circle class="at-shot-fill" cx="12" cy="12" r="9" pathLength="100"/><path class="at-shot-check" d="m8.2 12.4 2.6 2.6 5-5.2" pathLength="100"/></svg></span>';
  function showConfirmRing(state, word) {
    if (!confirmPhotoSubmitBtn) return;
    confirmPhotoSubmitBtn.dataset.shot = state;
    confirmPhotoSubmitBtn.innerHTML = SHOT_RING + (state === 'saving' ? `Saving ${word}…` : `${word} saved`);
  }

  // Capture photo. If the camera is still starting (page or tab just opened, Retake just pressed, camera stopped by
  // itself) the button waits for it and then takes the photo — the press used to be dropped without a word.
  let capturing = false;
  async function capturePhoto() {
    if (savingAttendance) return;
    if (usePhoneCamera) { openPhoneCamera(); return; }
    if (!attendanceVideo || !attendanceCanvas || capturing) return;
    capturing = true;
    const label = capturePhotoBtn ? capturePhotoBtn.innerHTML : '';
    const waiting = () => { if (capturePhotoBtn) { capturePhotoBtn.disabled = true; capturePhotoBtn.textContent = 'Starting camera…'; } };
    try {
      if (!cameraHasFrame()) {
        waiting();
        if (!(await waitForCameraFrame())) {
          if (!attendanceMessage?.dataset.camera) setCameraMessage('The camera is not ready. Check that it is connected and allowed for this site, then try again.');
          return;
        }
        // a camera that has just come on is dark for a moment while it adjusts to the light
        await new Promise((resolve) => setTimeout(resolve, 700));
      }
      let dataUrl = grabFrame();
      if (!dataUrl) {
        // a blank picture: open the camera again and try once more
        waiting();
        releaseCamera();
        if (await waitForCameraFrame()) {
          await new Promise((resolve) => setTimeout(resolve, 500));
          dataUrl = grabFrame();
        }
      }
      if (!dataUrl) {
        setCameraMessage('The camera is showing a blank picture. Check that nothing covers the camera, then try again.');
        return;
      }
      setCameraMessage('');
      setMessage(attendanceMessage, '');
      if (attendanceImageData) attendanceImageData.value = dataUrl;
      hasCapturedPhoto = true;
      photoConfirmed = false;
      resetConfirmation();
      openImagePreviewModal();
    } finally {
      capturing = false;
      if (capturePhotoBtn) { capturePhotoBtn.disabled = savingAttendance; capturePhotoBtn.innerHTML = label; }
    }
  }

  function retakePhoto() {
    if (savingAttendance) return;
    if (attendanceImageData) {
      attendanceImageData.value = '';
    }
    hasCapturedPhoto = false;
    photoConfirmed = false;
    resetConfirmation();
    setPhotoConfirmationButtonsState();
    closeImagePreviewModalHandler();
    syncPhonePhotoBox();
    if (usePhoneCamera) openPhoneCamera();
    else startCamera();
  }

  function cancelPhotoConfirmation() {
    if (savingAttendance) return;
    photoConfirmed = false;
    setPhotoConfirmationButtonsState();
    closeImagePreviewModalHandler();
  }

  // A Time Out before noon with no Time In today is asked about first (owner, 2026-12-02, with noon as the line): it is
  // most likely the day's Time In on a page still set to Time Out. "Time In instead" saves the same photo as the Time In;
  // "Yes, Time Out" saves it as a Time Out (a forgotten Time In can still be timed out); Esc or a click beside the window
  // saves nothing and keeps the photo. Gives 'in', 'out' or '' (nothing).
  const TIME_OUT_ASK_BEFORE_HOUR = 12;
  const manilaHour = () => (new Date().getUTCHours() + 8) % 24; // (Manila is UTC+8 all year; whatever zone the phone is set to)
  const morningTimeOutWithoutTimeIn = () => timingOutWithoutTimeIn() && manilaHour() < TIME_OUT_ASK_BEFORE_HOUR;
  let askingTimeOut = false;
  function askMorningTimeOut() {
    return new Promise((resolve) => {
      const box = document.createElement('dialog');
      box.className = 'time-check-dialog';
      box.setAttribute('aria-labelledby', 'timeCheckTitle');
      box.setAttribute('aria-describedby', 'timeCheckText');
      box.innerHTML = '<div class="time-check-card"><span class="time-check-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg></span>'
        + '<h3 id="timeCheckTitle">You haven’t timed in today</h3><p id="timeCheckText"></p>'
        + '<div class="time-check-actions"><button type="button" class="time-check-in">Time In instead</button><button type="button" class="time-check-out">Yes, Time Out</button></div></div>';
      box.querySelector('p').textContent = `It’s ${new Date().toLocaleTimeString('en-US', { timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit' })}. Do you want to record a Time Out now?`;
      let answer = '';
      const finish = (choice) => { answer = choice; box.close(); };
      box.querySelector('.time-check-in').onclick = () => finish('in');
      box.querySelector('.time-check-out').onclick = () => finish('out');
      box.addEventListener('click', (event) => { if (event.target === box) finish(''); }); // (the dim area around it)
      box.addEventListener('close', () => { box.remove(); resolve(answer); });
      document.body.append(box);
      box.showModal();
      box.querySelector('.time-check-in').focus();
    });
  }

  async function confirmPhotoAndSubmit(form) {
    if (savingAttendance || askingTimeOut) return;
    if (!hasCapturedPhoto || !attendanceImageData || !attendanceImageData.value) {
      setMessage(attendanceMessage, 'Please capture a photo before submitting.');
      return;
    }
    if (morningTimeOutWithoutTimeIn()) {
      askingTimeOut = true;
      const answer = await askMorningTimeOut();
      askingTimeOut = false;
      if (!answer || savingAttendance || !hasCapturedPhoto) return;
      if (answer === 'in') {
        timeModeSwitch?.querySelector('[data-mode="in"]')?.click();
        // (the confirmation's "Time Out" chip and colour follow the switch: attendance-time-web.js reads them again when
        // the window's class changes)
        imagePreviewModal?.classList.toggle('time-check-switched');
        imagePreviewModal?.classList.toggle('time-check-switched');
      }
    }

    photoConfirmed = true;
    form.requestSubmit(); // the confirmation stays open until the photo is saved
  }

  if (imagePreviewModalImage) {
    imagePreviewModalImage.addEventListener('click', openImagePreviewModal);
  }

  if (closeImagePreviewModal) {
    closeImagePreviewModal.addEventListener('click', closeImagePreviewModalHandler);
  }

  if (imagePreviewModal) {
    imagePreviewModal.addEventListener('click', (event) => {
      if (event.target === imagePreviewModal) {
        closeImagePreviewModalHandler();
      }
    });
  }

  if (startCameraBtn) {
    startCameraBtn.addEventListener('click', startCamera);
  }

  if (capturePhotoBtn) {
    capturePhotoBtn.addEventListener('click', capturePhoto);
  }

  if (retakePhotoBtn) {
    retakePhotoBtn.addEventListener('click', retakePhoto);
  }

  if (cancelPhotoBtn) {
    cancelPhotoBtn.addEventListener('click', cancelPhotoConfirmation);
  }

  if (confirmPhotoSubmitBtn) {
    confirmPhotoSubmitBtn.addEventListener('click', () => {
      if (timeCaptureForm) confirmPhotoAndSubmit(timeCaptureForm);
    });
  }

  // On the single attendance page the camera runs only while Time In / Out is open (attendance-navigation.js)
  window.startAttendanceCamera = startCamera;
  window.stopAttendanceCamera = () => {
    cameraWanted = false;
    releaseCamera();
  };
  const openAttendanceTab = document.documentElement.dataset.attendanceTab;
  if (attendanceVideo && !cameraStream && (!openAttendanceTab || openAttendanceTab === 'time')) {
    startCamera();
  }

  if (attendanceForm) {
    attendanceForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const type = document.getElementById('attendanceType').value;
      const notes = document.getElementById('attendanceNotes').value;

      try {
        const result = await fetchJson('/api/attendance', {
          method: 'POST',
          body: JSON.stringify({ employeeId, type, notes, imageData: attendanceImageData.value })
        });
        setMessage(attendanceMessage, result.message || 'Saved');
        refreshAllData();
      } catch (error) {
        setMessage(attendanceMessage, 'Unable to store attendance.');
      }
    });
  }

  if (timeCaptureForm) {
    timeCaptureForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (savingAttendance) return;
      if (!photoConfirmed) {
        setMessage(attendanceMessage, 'Please confirm the photo before submitting.');
        return;
      }
      const out = timeCaptureMode() === 'out';
      const word = out ? 'time out' : 'time in';
      const photo = attendanceImageData.value;
      const payload = {
        employeeId,
        employeeName: employeeDisplayName,
        type: out ? 'Time Out' : 'Time In',
        imageData: photo,
        timestamp: new Date().toISOString(),
        retake: !out && timeInAt !== null // (a Time In within its 5 minutes replaces the first one's photo)
      };

      // The confirmation stays open while the photo is sent: a slow connection shows as "Saving…", and a photo that
      // could not be sent is kept so it can be sent again without taking it again.
      setSavingState(true, `Saving your ${word}…`);
      // phones: the loading ring on Confirm & Submit while the photo is sent
      const ring = confirmRingPhone.matches, ringStart = Date.now(), ringWord = out ? 'Time Out' : 'Time In';
      if (ring) showConfirmRing('saving', ringWord);
      let result = {};
      let failure = '';
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 60000);
        let response;
        try {
          response = await fetch('/api/attendance', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), signal: controller.signal });
        } finally { clearTimeout(timer); }
        result = await response.json().catch(() => ({}));
        if (response.status === 401) failure = `Your sign-in has ended. Sign in again, then record your ${word}.`;
        else if (!response.ok) failure = result.message || `Your ${word} could not be saved. Please try again.`;
      } catch (error) {
        failure = `Your ${word} was not saved — the connection is slow or was lost. Your photo is kept: check your Wi-Fi or connection, then press Try again.`;
      }
      // (phones: the ring fills for at least 1.2 s; once saved it closes with a check for a moment, then the window closes)
      if (ring) {
        await new Promise((resolve) => setTimeout(resolve, Math.max(0, 1200 - (Date.now() - ringStart))));
        if (!failure) { showConfirmRing('saved', ringWord); await new Promise((resolve) => setTimeout(resolve, 1000)); }
      }
      setSavingState(false);
      photoConfirmed = false;

      // Time In closed for today (over 5 minutes after the first one): nothing to try again - the window closes and the
      // page goes to Time Out, Time In greyed out
      if (failure && result.timeInClosed) {
        hasCapturedPhoto = false;
        if (attendanceImageData) attendanceImageData.value = '';
        closeImagePreviewModalHandler(resetConfirmation);
        syncTimeInWindow(new Date(result.timeInAt));
        renderTimeInOutHistory();
        setMessage(attendanceMessage, failure);
        return;
      }
      if (failure) {
        if (confirmPhotoSubmitBtn) delete confirmPhotoSubmitBtn.dataset.shot;
        setConfirmStatus(failure, 'error');
        if (confirmPhotoSubmitBtn) confirmPhotoSubmitBtn.textContent = 'Try again';
        setMessage(attendanceMessage, out ? 'Unable to record time out.' : 'Unable to record time in.');
        openImagePreviewModal();
        return;
      }

      // The photo that was just saved is already here: it is shown as it is, not downloaded again
      // (one the server already had - the same kind a moment ago - keeps the photo it saved then: alreadySaved)
      if (!result.alreadySaved) savedCapturePhotos[out ? 'out' : 'in'] = { src: photo, day: new Date().toDateString() };
      if (out) timedOutToday = true;
      else noTimeInToday = false;
      syncNoTimeInNote();
      hasCapturedPhoto = false;
      if (attendanceImageData) attendanceImageData.value = '';
      // (phones: "Time In saved" stays on the button while the window slides away; it is reset once the window is hidden)
      closeImagePreviewModalHandler(resetConfirmation);
      syncPhonePhotoBox();
      saveAttendanceEntryToLocalStorage(payload);
      renderTimeInOutHistory();
      let saved = result.message || (out ? 'Time out recorded' : 'Time in recorded');
      // (a late Time Out says nothing about overtime: the employee files it in Filings > Overtime - owner 2026-11-09: "can you removed the automatic overtime when the employee is not timed out on 6:00PM because the
      // overtime will be filled by the employee on the filling module in their account")
      setMessage(attendanceMessage, saved);
      // phones (owner 2026-10-27, "Slide down + saved pill"): the line becomes a green pill - "✓ Time In saved · 8:31 AM" -
      // that pops in as the window slides away (attendance-time-phone.css); an overtime note stays under it
      if (ring && attendanceMessage) {
        const at = saved.indexOf(' Overtime found:'), note = at >= 0 ? saved.slice(at + 1) : '';
        attendanceMessage.dataset.saved = out ? 'out' : 'in';
        attendanceMessage.innerHTML = '<span class="at-saved-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m6.5 12.5 3.6 3.6 7.4-7.6" pathLength="100"/></svg></span>'
          + `<span class="at-saved-text"><b>${result.retaken ? 'Time In photo retaken' : ringWord + ' saved'}</b> · ${escapeHtml(new Date(result.retaken ? result.timeInAt : payload.timestamp).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }))}${note ? `<small>${escapeHtml(note)}</small>` : ''}</span>`;
      }
      // after a Time In the page moves on to Time Out, the step still owed (owner, 2026-10-20: a photo taken straight
      // after was saved as another Time In)
      if (!out) timeModeSwitch?.querySelector('[data-mode="out"]')?.click();
    });
  }

  if (leaveForm) {
    // Leave form: type cards mirror the (hidden) select; live summary, counter and date limits.
    const typeCards = document.getElementById('leaveTypeCards');
    const typeSelect = document.getElementById('leaveType');
    const typeHints = { 'Sick Leave': 'Illness or medical care', 'Vacation Leave': 'Planned time off', 'Service Incentive Leave': 'Yearly paid days off', 'Paternity Leave': 'For new fathers', 'Emergency Leave': 'Urgent family matters · uses Sick Leave days', 'Leave Without Pay': 'Days off without pay · no leave credits', 'Half Day': 'Part of one workday' };
    if (typeCards && typeSelect) {
      typeCards.innerHTML = [...typeSelect.options].map((option) => {
        const style = leaveTypeStyle(option.value);
        return `<button type="button" role="radio" class="lf-type" data-type="${escapeHtml(option.value)}" aria-checked="false" style="--lf-accent:${style.accent};--lf-tint:${style.tint}"><span class="lf-type-icon" aria-hidden="true">${style.icon}</span><span class="lf-type-text"><strong>${escapeHtml(option.value)}</strong><small>${escapeHtml(typeHints[option.value] || '')}</small></span><span class="lf-type-check" aria-hidden="true"></span></button>`;
      }).join('');
      const syncCards = () => typeCards.querySelectorAll('.lf-type').forEach((card) => {
        const on = card.dataset.type === typeSelect.value;
        card.setAttribute('aria-checked', String(on));
        card.tabIndex = on ? 0 : -1;
      });
      typeCards.addEventListener('click', (event) => {
        const card = event.target.closest('.lf-type');
        if (!card) return;
        typeSelect.value = card.dataset.type;
        typeSelect.dispatchEvent(new Event('change', { bubbles: true }));
      });
      typeCards.addEventListener('keydown', (event) => {
        const keys = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
        if (!(event.key in keys)) return;
        event.preventDefault();
        const cards = [...typeCards.querySelectorAll('.lf-type')];
        const index = cards.findIndex((card) => card.dataset.type === typeSelect.value);
        const next = cards[(index + keys[event.key] + cards.length) % cards.length];
        next.click(); next.focus();
      });
      typeSelect.addEventListener('change', syncCards);
      syncCards();

      // The same cards, collapsed into a dropdown showing the selected type (phones and computers).
      const picker = document.createElement('div');
      picker.className = 'lf-typepick';
      const trigger = document.createElement('button');
      trigger.type = 'button';
      trigger.className = 'lf-typepick-trigger';
      trigger.setAttribute('aria-haspopup', 'listbox');
      trigger.setAttribute('aria-expanded', 'false');
      trigger.setAttribute('aria-controls', 'leaveTypeCards');
      typeCards.before(picker);
      picker.append(trigger, typeCards);
      const closePicker = () => { picker.classList.remove('is-open'); trigger.setAttribute('aria-expanded', 'false'); };
      const openPicker = () => {
        picker.classList.add('is-open');
        trigger.setAttribute('aria-expanded', 'true');
        typeCards.querySelector('[aria-checked="true"]')?.focus();
      };
      const paintTrigger = () => {
        const style = leaveTypeStyle(typeSelect.value);
        trigger.style.setProperty('--lf-accent', style.accent);
        trigger.style.setProperty('--lf-tint', style.tint);
        trigger.innerHTML = `<span class="lf-type-icon" aria-hidden="true">${style.icon}</span><span class="lf-type-text"><strong>${escapeHtml(typeSelect.value)}</strong><small>${escapeHtml(typeHints[typeSelect.value] || '')}</small></span>`;
      };
      trigger.addEventListener('click', () => (picker.classList.contains('is-open') ? closePicker() : openPicker()));
      typeCards.addEventListener('click', (event) => { if (event.target.closest('.lf-type')) { closePicker(); trigger.focus(); } });
      document.addEventListener('click', (event) => { if (!picker.contains(event.target)) closePicker(); });
      picker.addEventListener('keydown', (event) => { if (event.key === 'Escape') { closePicker(); trigger.focus(); } });
      typeSelect.addEventListener('change', paintTrigger);
      paintTrigger();
    }

    const startInput = document.getElementById('leaveStart');
    const endInput = document.getElementById('leaveEnd');
    const timeInputEl = document.getElementById('leaveTime');
    const reasonInput = document.getElementById('leaveReason');
    const summaryEl = document.getElementById('leaveSummary');
    const countEl = document.getElementById('leaveReasonCount');
    const niceDate = (value) => new Date(value + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    // More days than are left (owner 2026-10-28, "add it the warning"): a note under the day count for Sick, Vacation
    // and Service Incentive Leave - the days left less those already waiting for a decision. It only warns: the request
    // can still be sent, and the admin decides (their list and window say so too, admin-leaves.js).
    const overNote = document.createElement('p');
    overNote.className = 'lf-over';
    overNote.hidden = true;
    overNote.setAttribute('aria-live', 'polite');
    summaryEl?.after(overNote);
    const showOver = (days) => {
      const credit = days > 0 ? leaveCreditFor(typeSelect?.value) : null;
      overNote.hidden = !(credit && days > credit.left - credit.waiting);
      if (overNote.hidden) return;
      const dayWord = (n) => n.toLocaleString() + ' day' + (n === 1 ? '' : 's');
      overNote.innerHTML = `<b>${credit.left ? `Only ${dayWord(credit.left)} of ${escapeHtml(credit.label)} left` : `No ${escapeHtml(credit.label)} days left`}</b>`
        + `<span>This asks for ${dayWord(days)}${credit.waiting ? `, and ${dayWord(credit.waiting)} ${credit.waiting === 1 ? 'is' : 'are'} already waiting for a decision` : ''}. You can still send it; your admin decides.</span>`;
    };
    const updateLeaveSummary = () => {
      if (!summaryEl) return;
      const halfDay = typeSelect?.value === 'Half Day';
      const style = leaveTypeStyle(typeSelect?.value);
      summaryEl.style.setProperty('--lf-accent', style.accent);
      summaryEl.style.setProperty('--lf-tint', style.tint);
      if (endInput && startInput) endInput.min = startInput.value || '';
      let text = '', askedDays = 0;
      if (halfDay && startInput?.value) {
        const time = timeInputEl?.value ? new Date('1970-01-01T' + timeInputEl.value + ':00').toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '';
        text = `<strong>Half day</strong><span>${niceDate(startInput.value)}${time ? ' at ' + time : ' · choose a time'}</span>`;
      } else if (!halfDay && startInput?.value && endInput?.value) {
        const days = Math.round((new Date(endInput.value) - new Date(startInput.value)) / 86400000) + 1;
        askedDays = Math.max(0, days);
        text = days < 1
          ? '<strong class="lf-summary-warn">Check your dates</strong><span>The end date is before the start date.</span>'
          : `<strong>${days} day${days === 1 ? '' : 's'}</strong><span>${niceDate(startInput.value)}${days > 1 ? ' → ' + niceDate(endInput.value) : ''}</span>`;
      }
      summaryEl.innerHTML = text;
      summaryEl.hidden = !text;
      showOver(askedDays);
    };
    [startInput, endInput, timeInputEl].forEach((input) => input?.addEventListener('input', updateLeaveSummary));
    typeSelect?.addEventListener('change', updateLeaveSummary);
    window.addEventListener('leave-credits-changed', updateLeaveSummary);
    reasonInput?.addEventListener('input', () => { if (countEl) countEl.textContent = `${reasonInput.value.length} / 500`; });
    updateLeaveSummary();

    // Half Day: one date plus a time, no end date.
    const leaveTypeSelect = document.getElementById('leaveType');
    const leaveEndField = document.getElementById('leaveEndField');
    const leaveTimeField = document.getElementById('leaveTimeField');
    const syncHalfDayFields = () => {
      const halfDay = leaveTypeSelect?.value === 'Half Day';
      const endInput = document.getElementById('leaveEnd');
      const timeInput = document.getElementById('leaveTime');
      if (leaveEndField) leaveEndField.hidden = halfDay;
      if (leaveTimeField) leaveTimeField.hidden = !halfDay;
      if (endInput) endInput.required = !halfDay;
      if (timeInput) timeInput.required = halfDay;
      const startLabel = document.querySelector('#leaveStart')?.closest('label')?.querySelector('span');
      if (startLabel) startLabel.textContent = halfDay ? 'Date' : 'Start Date';
    };
    leaveTypeSelect?.addEventListener('change', syncHalfDayFields);
    syncHalfDayFields();

    // Attachments (owner asked 2026-10-12: "add a file attachments on the requests on the leave requests"): up to three
    // files - a medical certificate, a photo, a letter - are chosen here and sent once the request itself is filed
    // (request-files.js checks and sends them; the server keeps them for the employee and HR only).
    const requestFiles = window.RequestFiles || null;
    const filesInput = document.getElementById('leaveFiles');
    const filesAdd = document.getElementById('leaveFilesAdd');
    const filesList = document.getElementById('leaveFilesList');
    const filesNote = document.getElementById('leaveFilesNote');
    let chosenFiles = [];
    const filesRoom = () => (requestFiles ? requestFiles.limits().maxFiles : 5);
    const paintFiles = (note = '') => {
      if (!filesList || !requestFiles) return;
      const room = filesRoom(), limits = requestFiles.limits();
      if (chosenFiles.length > room) chosenFiles = chosenFiles.slice(0, room);
      filesList.innerHTML = chosenFiles.map((file, index) => `<li><i aria-hidden="true">${requestFiles.isPhoto(file) ? requestFiles.icon.image : requestFiles.icon.doc}</i><b>${escapeHtml(file.name)}</b><small>${escapeHtml(requestFiles.sizeOf(file.size))}</small><button type="button" class="lf-file-x" data-file-remove="${index}" aria-label="Remove ${escapeHtml(file.name)}">×</button></li>`).join('');
      filesList.hidden = !chosenFiles.length;
      if (filesAdd) {
        const full = chosenFiles.length >= room, title = filesAdd.querySelector('b'), hint = filesAdd.querySelector('small');
        filesAdd.disabled = full;
        if (title) title.textContent = !room ? 'No more files can be added' : full ? `${room} of ${room} files chosen` : chosenFiles.length ? 'Attach another file' : 'Attach a file';
        if (hint) hint.textContent = `Optional · medical certificate, photo or letter · up to ${limits.maxFiles} files, ${requestFiles.sizeOf(limits.maxBytes)} each`; // (the form shows no step headings, so the bar itself says it is optional)
      }
      if (filesNote) { filesNote.textContent = note; filesNote.hidden = !note; }
    };
    if (filesInput && filesAdd && requestFiles) {
      filesAdd.addEventListener('click', () => filesInput.click());
      filesInput.addEventListener('change', () => {
        const picked = [...(filesInput.files || [])];
        filesInput.value = '';
        let note = '';
        picked.forEach((file) => {
          const wrong = requestFiles.problem(file);
          if (wrong) { note = note || wrong; return; }
          if (chosenFiles.some((have) => have.name === file.name && have.size === file.size)) return;
          if (chosenFiles.length >= filesRoom()) { note = note || `A request can have ${requestFiles.limits().maxFiles} files at most.`; return; }
          chosenFiles.push(file);
        });
        paintFiles(note);
      });
      filesList?.addEventListener('click', (event) => {
        const remove = event.target.closest('[data-file-remove]');
        if (!remove) return;
        chosenFiles.splice(Number(remove.dataset.fileRemove), 1);
        paintFiles();
      });
      leaveTypeSelect?.addEventListener('change', () => paintFiles());
      document.addEventListener('request-files-loaded', () => paintFiles(filesNote && !filesNote.hidden ? filesNote.textContent : ''));
      paintFiles();
    }
    // The chosen files go once the request exists (ref: the leave's number): { sent, trouble }.
    // trouble is '' when every file was attached, else what to tell the employee.
    const sendChosenFiles = async (kind, ref, submitText) => {
      if (!requestFiles || !chosenFiles.length) return { sent: 0, trouble: '' };
      const files = chosenFiles.slice();
      chosenFiles = [];
      const out = ref == null || ref === '' ? { sent: 0, failed: files.map((file) => `“${file.name}”`) }
        : await requestFiles.upload(kind, ref, files, (at, of) => { if (submitText) submitText.textContent = of > 1 ? `Attaching file ${at} of ${of}…` : 'Attaching the file…'; });
      paintFiles();
      return { sent: out.sent, trouble: out.failed.length ? `${out.failed.length === 1 ? 'this file was' : 'these files were'} not attached: ${out.failed.join(', ')}. Open the request in Leave history to add ${out.failed.length === 1 ? 'it' : 'them'} again.` : '' };
    };
    const withFiles = (count) => (count ? ` with ${count} file${count === 1 ? '' : 's'}` : '');

    leaveForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const leaveType = document.getElementById('leaveType').value;
      const halfDay = leaveType === 'Half Day';
      const startDate = document.getElementById('leaveStart').value;
      const endDate = halfDay ? startDate : document.getElementById('leaveEnd').value;
      const leaveTime = halfDay ? document.getElementById('leaveTime').value : '';
      const reason = document.getElementById('leaveReason').value;

      const submitButton = document.getElementById('leaveSubmit');
      const submitText = submitButton?.querySelector('.lf-submit-text');
      const showLeaveMessage = (text, tone) => {
        setMessage(leaveMessage, text);
        if (leaveMessage) leaveMessage.dataset.tone = tone;
      };
      if (!startDate || (!halfDay && !endDate) || (halfDay && !leaveTime)) {
        showLeaveMessage(halfDay ? 'Choose the date and time for your half day.' : 'Choose a start and end date.', 'error');
        return;
      }
      if (!halfDay && endDate < startDate) {
        showLeaveMessage('The end date can’t be before the start date.', 'error');
        return;
      }
      if (submitButton) { submitButton.disabled = true; if (submitText) submitText.textContent = 'Sending…'; }
      try {
        const result = await fetchJson('/api/leave', {
          method: 'POST',
          body: JSON.stringify({ employeeId, leaveType, startDate, endDate, leaveTime, reason })
        });
        const ok = result && result.success;
        const sentFiles = ok ? await sendChosenFiles('leave', result.id, submitText) : { sent: 0, trouble: '' };
        showLeaveMessage(!ok ? (result.message || 'Unable to file leave. Try again.') : sentFiles.trouble ? 'Request sent, but ' + sentFiles.trouble : `Request sent${withFiles(sentFiles.sent)}. Your admin will review it soon.`, ok && !sentFiles.trouble ? 'success' : 'error');
        if (ok) {
          leaveForm.querySelectorAll('#leaveStart, #leaveEnd, #leaveTime, #leaveReason').forEach((input) => { input.value = ''; });
          const counter = document.getElementById('leaveReasonCount');
          if (counter) counter.textContent = '0 / 500';
          updateLeaveSummary();
          if (typeof leaveHistoryFilter !== 'undefined') leaveHistoryFilter = 'pending';
        }
        if (document.querySelector('.leave-dashboard-grid')) loadEmployeeLeaveHistory();
        refreshAllData();
      } catch (error) {
        showLeaveMessage('Unable to file leave. Check your connection and try again.', 'error');
      } finally {
        if (submitButton) { submitButton.disabled = false; if (submitText) submitText.textContent = 'Submit request'; }
      }
    });
  }

  if (incidentForm) {
    // The report, then its file (owner asked 2026-10-16: the form said "Saved" whatever the server answered, wiped
    // itself, and the chosen photo went nowhere - the server never kept it). The file goes the way a leave's files go:
    // request-files.js checks it and sends it once the report exists, and the server keeps it for the employee and HR.
    const requestFiles = window.RequestFiles || null;
    // Date and time (owner's report fields, 2026-10-21): the form fills in now by itself and keeps it current until the
    // employee changes it; an untouched one is sent empty and the server stamps the moment it arrives (its own clock)
    const whenInput = document.getElementById('incidentWhen');
    const nowLocal = () => { const d = new Date(); d.setSeconds(0, 0); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
    let whenTouched = false;
    const stampWhen = () => { if (!whenInput) return; whenInput.max = nowLocal(); if (!whenTouched) whenInput.value = nowLocal(); };
    if (whenInput) {
      stampWhen();
      whenInput.addEventListener('input', () => { whenTouched = true; });
      whenInput.addEventListener('focus', () => { whenInput.max = nowLocal(); });
      document.addEventListener('visibilitychange', () => { if (!document.hidden) stampWhen(); });
    }
    // "Other (please specify)" (owner, 2026-11-03): the Specify box shows only for it, and is then needed. (The category
    // picker, incident-report-web.js, sets the drop-down and then takes the focus back - so the box gets it a moment later.)
    const categorySelect = document.getElementById('incidentCategory');
    const otherField = document.getElementById('incidentOtherField'), otherInput = document.getElementById('incidentOther');
    const showOther = () => { if (!otherField || !otherInput) return; const on = categorySelect?.value === 'Other'; otherField.hidden = !on; otherInput.required = on; };
    categorySelect?.addEventListener('change', () => { showOther(); if (categorySelect.value === 'Other') setTimeout(() => otherInput?.focus(), 0); });
    incidentForm.addEventListener('reset', () => setTimeout(showOther, 0));
    showOther();
    // Evidence: up to 5 files, as the leave form (owner, 2026-11-03 - request-files.js / the server say how many): chosen at once or one
    // after another, each its own chip (name, size, remove); the box hides once the most a report can have are chosen.
    // request-files.js checks each one as it is chosen and sends them once the report exists.
    const evidenceInput = document.getElementById('incidentEvidence'), evidenceDrop = incidentForm.querySelector('.ir-drop');
    const evidenceList = document.getElementById('incidentFileList'), evidenceNote = document.getElementById('incidentFileNote');
    const evidenceMax = () => (requestFiles ? requestFiles.limits().maxFiles : 5);
    const clipIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21 11-8.6 8.6a5 5 0 0 1-7-7L14 4a3.3 3.3 0 0 1 4.7 4.7l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4L15.5 7"/></svg>';
    let evidenceFiles = [];
    const paintEvidence = (note = '') => {
      if (!evidenceList) return;
      evidenceList.innerHTML = evidenceFiles.map((file, index) => `<li class="ir-file"><span class="ir-file-icon" aria-hidden="true">${clipIcon}</span><span class="ir-file-text"><strong>${escapeHtml(file.name)}</strong><small>${requestFiles ? requestFiles.sizeOf(file.size) : ''}</small></span><button type="button" class="ir-file-remove" data-file-remove="${index}" aria-label="Remove ${escapeHtml(file.name)}">×</button></li>`).join('');
      evidenceList.hidden = !evidenceFiles.length;
      if (evidenceDrop) evidenceDrop.hidden = evidenceFiles.length >= evidenceMax();
      if (evidenceNote) { evidenceNote.textContent = note; evidenceNote.hidden = !note; }
    };
    evidenceInput?.addEventListener('change', () => {
      const picked = [...(evidenceInput.files || [])];
      evidenceInput.value = '';
      let note = '';
      picked.forEach((file) => {
        const wrong = requestFiles ? requestFiles.problem(file) : '';
        if (wrong) { note = note || wrong; return; }
        if (evidenceFiles.some((have) => have.name === file.name && have.size === file.size)) return;
        if (evidenceFiles.length >= evidenceMax()) { note = note || `A report can have ${evidenceMax()} files at most.`; return; }
        evidenceFiles.push(file);
      });
      paintEvidence(note);
    });
    evidenceList?.addEventListener('click', (event) => {
      const remove = event.target.closest('[data-file-remove]');
      if (!remove) return;
      evidenceFiles.splice(Number(remove.dataset.fileRemove), 1);
      paintEvidence();
      evidenceInput?.focus(); // (a keyboard user stays here; the box itself is a label and cannot hold the focus)
    });
    incidentForm.addEventListener('reset', () => { evidenceFiles = []; setTimeout(() => paintEvidence(), 0); });
    incidentForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      stampWhen();
      const category = categorySelect?.value || '';
      const other = (otherInput?.value || '').trim();
      const occurredAt = whenInput?.value || '';
      const parties = (document.getElementById('incidentParties')?.value || '').trim();
      const description = document.getElementById('incidentDescription').value.trim();
      const files = evidenceFiles.slice();
      const submitButton = incidentForm.querySelector('[type="submit"]');
      const tell = (text, tone) => { setMessage(incidentMessage, text); if (incidentMessage) incidentMessage.dataset.tone = tone; };
      if (!occurredAt) { tell('Give the date and time it happened.', 'error'); whenInput?.focus(); return; }
      if (occurredAt > nowLocal()) { tell('The date and time can’t be later than now.', 'error'); whenInput?.focus(); return; }
      if (!category) { tell('Choose the incident category.', 'error'); document.getElementById('incidentCategory')?.focus(); return; }
      if (category === 'Other' && other.length < 3) { tell('Specify what kind of incident it was.', 'error'); otherInput?.focus(); return; }
      if (!description) { tell('Describe what happened.', 'error'); document.getElementById('incidentDescription').focus(); return; }
      if (files.length && !requestFiles) { tell('Files can’t be attached right now. Remove the files, or try again later.', 'error'); return; }
      if (submitButton) submitButton.disabled = true; // (no second report from a double tap)
      try {
        const result = await fetchJson('/api/incident', { method: 'POST', body: JSON.stringify({ category, other: category === 'Other' ? other : '', occurredAt: whenTouched ? occurredAt : '', parties, description }) });
        if (!result || !result.success) throw new Error((result && result.message) || 'Unable to submit the report. Try again.');
        let trouble = '', sent = 0;
        if (files.length) {
          tell(files.length > 1 ? `Attaching file 1 of ${files.length}…` : 'Attaching the file…', '');
          const out = await requestFiles.upload('incident', result.id, files, (at, of) => tell(of > 1 ? `Attaching file ${at} of ${of}…` : 'Attaching the file…', ''));
          sent = out.sent;
          if (out.failed.length) trouble = `${out.failed.length === 1 ? 'this file was' : 'these files were'} not attached: ${out.failed.join(', ')}`;
        }
        tell(trouble ? `Report submitted, but ${trouble}.` : sent ? `Report submitted with ${sent === 1 ? 'its file' : sent + ' files'}. Your admin will review it.` : 'Report submitted. Your admin will review it.', trouble ? 'error' : 'success');
        incidentForm.reset(); // (only now: a report that was not sent keeps what was typed)
        whenTouched = false; stampWhen();
        refreshAllData();
      } catch (error) {
        tell(error.message || 'Unable to submit the report. Check your connection and try again.', 'error');
      } finally {
        if (submitButton) submitButton.disabled = false;
      }
    });
  }

  async function loadAttendanceHistory(currentEmployeeId = employeeId) {
    if (!attendanceHistory) return;
    try {
      const data = await fetchJson(`/api/attendance-history/${currentEmployeeId}`);
      attendanceHistory.innerHTML = data.length === 0
        ? '<p>No attendance history yet.</p>'
        : data.map(item => `
          <div>
            <strong>${item.attendance_type}</strong>
            <p>${new Date(item.timestamp).toLocaleString()}</p>
            <small>${item.notes || 'No notes'}</small>
            <span class="badge">${item.full_name || 'Employee'}</span>
          </div>
        `).join('');
    } catch (error) {
      attendanceHistory.innerHTML = '<p>Unable to load attendance history.</p>';
    }
  }

  function isAttendanceLate(timestamp) {
    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) return false;
    const h = date.getHours();
    const m = date.getMinutes();
    // after the grace period (work-schedule.js, on the pages that load it; otherwise the current rule: from 08:11)
    const ws = window.WorkSchedule;
    return ws ? ws.isLate(ws.localYmd(date), h, m) : h > 8 || (h === 8 && m > 10);
  }

  function isSameCalendarDay(a, b) {
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  }

  function classifyAttendanceRecord(item) {
    const type = String(item.attendance_type || '').toLowerCase();
    if (type.includes('absent')) return 'absent';
    if (type === 'time in') return isAttendanceLate(item.timestamp) ? 'late' : 'present';
    return 'other';
  }

  function renderAttendanceStats(data) {
    if (!attendanceRecordCountEl) return;
    const today = new Date();
    const todaysByEmployee = new Map();
    data
      .filter((item) => isSameCalendarDay(new Date(item.timestamp), today))
      .forEach((item) => {
        const key = String(item.employee_id);
        if (!todaysByEmployee.has(key)) todaysByEmployee.set(key, []);
        todaysByEmployee.get(key).push(item);
      });

    let present = 0;
    let late = 0;
    let absent = 0;
    todaysByEmployee.forEach((records) => {
      const absentRecord = records.find((r) => classifyAttendanceRecord(r) === 'absent');
      if (absentRecord) {
        absent += 1;
        return;
      }
      const timeIns = records
        .filter((r) => classifyAttendanceRecord(r) === 'present' || classifyAttendanceRecord(r) === 'late')
        .sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
      if (timeIns.length) {
        if (classifyAttendanceRecord(timeIns[0]) === 'late') late += 1;
        else present += 1;
      }
    });

    attendanceRecordCountEl.textContent = data.length;
    if (attendancePresentCountEl) attendancePresentCountEl.textContent = present;
    if (attendanceLateCountEl) attendanceLateCountEl.textContent = late;
    if (attendanceAbsentCountEl) attendanceAbsentCountEl.textContent = absent;
  }

  function renderAttendanceReportList() {
    if (!attendanceReportList) return;
    const today = new Date();
    const filtered = attendanceStatusFilter === 'all'
      ? attendanceReportData
      : attendanceReportData.filter((item) => {
          if (!isSameCalendarDay(new Date(item.timestamp), today)) return false;
          return classifyAttendanceRecord(item) === attendanceStatusFilter;
        });

    attendanceReportList.innerHTML = filtered.length === 0
      ? '<p>No attendance reports match this filter.</p>'
      : filtered.map(item => `
          <div>
            <strong>${item.full_name || 'Employee'}</strong>
            <p>${item.attendance_type} • ${new Date(item.timestamp).toLocaleString()}</p>
            <small>${item.notes || 'No notes'}</small>
          </div>
        `).join('');
  }

  function setAttendanceStatusFilter(filter) {
    attendanceStatusFilter = filter;
    attendanceStatCards.forEach((card) => {
      const isActive = card.dataset.attendanceFilter === filter;
      card.classList.toggle('is-active-filter', isActive);
      card.setAttribute('aria-pressed', String(isActive));
    });
    renderAttendanceReportList();
  }

  if (attendanceStatCards.length) {
    attendanceStatCards.forEach((card) => {
      card.setAttribute('role', 'button');
      card.setAttribute('tabindex', '0');
      card.addEventListener('click', () => setAttendanceStatusFilter(card.dataset.attendanceFilter));
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          setAttendanceStatusFilter(card.dataset.attendanceFilter);
        }
      });
    });
  }

  async function loadAttendanceReports() {
    if (!attendanceReportList) return;
    try {
      const data = await fetchJson('/api/attendance-history');
      attendanceReportData = data;
      renderAttendanceStats(data);
      renderAttendanceReportList();
    } catch (error) {
      attendanceReportList.innerHTML = '<p>Unable to load attendance report.</p>';
    }
  }

  // Asking before something is deleted, in a window of the program's own (owner, 2026-10-20: "delete should have pop up
  // window"; it was the browser's own OK / Cancel box). Gives true for Delete; false for Cancel, Esc or a click outside.
  function confirmDelete({ title, message, confirmLabel = 'Delete' }) {
    return new Promise((resolve) => {
      const box = document.createElement('dialog');
      box.className = 'confirm-dialog';
      box.setAttribute('aria-labelledby', 'confirmDialogTitle');
      box.setAttribute('aria-describedby', 'confirmDialogText');
      box.innerHTML = '<div class="confirm-dialog-card"><span class="confirm-dialog-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/></svg></span><h3 id="confirmDialogTitle"></h3><p id="confirmDialogText"></p><div class="confirm-dialog-actions"><button type="button" class="confirm-dialog-cancel">Cancel</button><button type="button" class="confirm-dialog-confirm"></button></div></div>';
      box.querySelector('h3').textContent = title;
      box.querySelector('p').textContent = message;
      box.querySelector('.confirm-dialog-confirm').textContent = confirmLabel;
      let answer = false;
      const finish = (yes) => { answer = yes; box.close(); };
      box.querySelector('.confirm-dialog-cancel').onclick = () => finish(false);
      box.querySelector('.confirm-dialog-confirm').onclick = () => finish(true);
      box.addEventListener('click', (event) => { if (event.target === box) finish(false); }); // (the dim area around it)
      box.addEventListener('close', () => { box.remove(); resolve(answer); });
      document.body.append(box);
      box.showModal();
      box.querySelector('.confirm-dialog-cancel').focus();
    });
  }

  if (announcementForm) {
    const layout=document.createElement('div'); layout.className='announcement-compose-layout';
    announcementForm.before(layout); layout.append(announcementForm);
    const preview=document.createElement('aside'); preview.className='announcement-live-preview';
    preview.setAttribute('aria-label','Announcement preview');
    preview.innerHTML='<div class="live-preview-label">LIVE PREVIEW <span>Before you publish</span></div><article><header><small>ANNOUNCEMENT</small><h3></h3><p>Company updates · All employees & administrators</p></header><div class="live-preview-body"><small class="live-preview-date"></small><p class="live-preview-message"></p><div class="live-preview-file"></div><div class="live-preview-poll"></div></div></article>';
    layout.append(preview);
    const publishFooter=announcementForm.querySelector('.announcement-publish-footer');
    if(publishFooter){
      publishFooter.querySelector('button[type="submit"]').setAttribute('form','announcementForm');
      layout.after(publishFooter);
    }
    let fileUrl=null, lastFile=null;
    function updatePreview(){
      preview.querySelector('h3').textContent=announcementTitleInput.value || 'Your announcement title';
      preview.querySelector('.live-preview-message').textContent=announcementContentInput.value || 'Your message will appear here as you write.';
      const date=document.getElementById('announcementDate').value;
      const lastDay=document.getElementById('announcementMultiDay')?.checked?document.getElementById('announcementEndDate')?.value:'';
      preview.querySelector('.live-preview-date').textContent=date ? 'Event · '+(lastDay&&lastDay>date?announcementRange(date,lastDay):new Date(date+'T12:00:00').toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric'})) : 'Choose an announcement date';
      const file=document.getElementById('announcementAttachment')?.files[0];
      if(file!==lastFile){
        if(fileUrl)URL.revokeObjectURL(fileUrl); fileUrl=null;lastFile=file;
        const host=preview.querySelector('.live-preview-file');host.replaceChildren();
        if(file && !announcementFileProblem(file)){
          fileUrl=URL.createObjectURL(file);
          const kind=announcementFileKind(file.name);
          if(kind==='picture'){const img=document.createElement('img');img.src=fileUrl;img.alt='Announcement attachment';host.append(img);}
          // (a Word, Excel or other file can't be shown here: its name, as employees will see it to download)
          const link=document.createElement('a');link.href=fileUrl;
          if(kind==='download'){link.download=file.name;link.textContent=file.name+' · Download';}else{link.target='_blank';link.rel='noopener';link.textContent='Preview attachment';}
          host.append(link);
        }
      }
      const poll=preview.querySelector('.live-preview-poll');poll.replaceChildren();
      if(document.getElementById('announcementPollEnable')?.checked){
        const label=document.createElement('h4');label.textContent='What’s your response?';poll.append(label);
        document.querySelectorAll('#announcementPollFields input').forEach((input,index)=>{const option=document.createElement('span');option.textContent=input.value || 'Option '+(index+1);poll.append(option);});
      }
    }
    announcementForm.addEventListener('input',updatePreview);
    announcementForm.addEventListener('change',()=>setTimeout(updatePreview,0));
    announcementForm.addEventListener('reset',()=>setTimeout(updatePreview,0));
    new MutationObserver(updatePreview).observe(document.getElementById('announcementPollFields'),{childList:true,subtree:true});
    new MutationObserver(updatePreview).observe(document.querySelector('.announcement-composer'),{attributes:true,attributeFilter:['hidden']});
    document.addEventListener('click',()=>{if(document.querySelector('.announcement-compose-dialog')?.open)updatePreview();});
    window.addEventListener('pagehide',()=>{if(fileUrl)URL.revokeObjectURL(fileUrl);});
    updatePreview();
  }

  const composeAttachment = document.getElementById('announcementAttachment');
  const composePreview = document.getElementById('announcementAttachmentPreview');
  if (composeAttachment && composePreview) {
    let previewUrl = null;
    const clearPreview = () => {
      composePreview.replaceChildren(); composePreview.hidden = true;
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      previewUrl = null;
    };
    composeAttachment.addEventListener('change', () => {
      clearPreview();
      const file = composeAttachment.files[0]; if (!file) return;
      composePreview.hidden = false;
      const problem = announcementFileProblem(file);
      if (problem) { composePreview.textContent = problem; composeAttachment.value = ''; return; }
      const title = document.createElement('strong'); title.textContent = file.name;
      const size = document.createElement('small'); size.textContent = (file.size/1024/1024).toFixed(2)+' MB';
      const remove = document.createElement('button'); remove.type = 'button'; remove.textContent = 'Remove attachment';
      remove.onclick = () => { composeAttachment.value = ''; clearPreview(); composeAttachment.dispatchEvent(new Event('change', {bubbles:true})); composeAttachment.focus(); };
      composePreview.append(title,size,remove);
    });
    composeAttachment.form.addEventListener('reset', clearPreview);
    window.addEventListener('pagehide', clearPreview);
  }

  // The files an announcement can carry, by their ending (owner, 2026-10-29: "all type of attachment should be
  // compatible" - every usual office file, but no programs or web pages; the server checks the same list in
  // announcement-files.js): a picture shows in the post, a PDF opens in the browser, anything else is downloaded.
  function announcementFileKind(name) {
    const ending = (String(name || '').toLowerCase().match(/\.([a-z0-9]+)$/) || [])[1];
    return { jpg: 'picture', jpeg: 'picture', png: 'picture', webp: 'picture', gif: 'picture', pdf: 'open', doc: 'download', docx: 'download', xls: 'download', xlsx: 'download', csv: 'download', ppt: 'download', pptx: 'download', txt: 'download', zip: 'download' }[ending] || null;
  }
  // why a chosen file can't be attached ('' when it can)
  function announcementFileProblem(file) {
    if (!announcementFileKind(file.name)) return 'Attach a picture (JPG, PNG, WebP, GIF), PDF, Word, Excel, PowerPoint, text or ZIP file under 5 MB.';
    if (!file.size) return 'This file is empty. Choose another one.';
    return file.size > 5 * 1024 * 1024 ? 'Attachment must be under 5 MB.' : '';
  }

  // An announcement's file that is not a picture (a PDF), as a bar: a PDF tile, its name, "PDF document", Open - it opens
  // in a new tab (the server sends it inline). Owner 2026-10-28: "the file attachment is cannot be see" - only pictures were
  // ever shown. Its look is written once, here, as the notice preview's is, so no page needs another stylesheet.
  function announcementFileLink(url, file) {
    ensureAnnouncementFileStyles();
    const pdf = file.mime === 'application/pdf';
    const link = document.createElement('a');
    link.className = 'announcement-file'; link.href = url; link.target = '_blank'; link.rel = 'noopener';
    link.dataset.kind = pdf ? 'pdf' : 'file'; link.title = file.name; link.setAttribute('aria-label', 'Open ' + file.name);
    link.innerHTML = '<span class="af-icon" aria-hidden="true">' + (pdf ? 'PDF' : 'FILE') + '</span><span class="af-text"><strong></strong><small>' + (pdf ? 'PDF document' : 'File') + '</small></span><span class="af-open" aria-hidden="true">Open ↗</span>';
    link.querySelector('strong').textContent = file.name;
    return link;
  }
  // A PDF's first page drawn above its bar, with "Page 1 of 3" - a click opens the whole PDF, as Open does (owner
  // 2026-10-28: "is it possible to preview the content of the pdf and show it?"; chose "PDF.js, first page"). PDF.js
  // (Mozilla, pdfjs-dist 4.10.38, its legacy build for older phones too - vendor/pdfjs) is loaded only when a PDF is shown;
  // each PDF's page is drawn once into a picture. If PDF.js cannot draw it, the bar alone stays.
  const PDFJS_VERSION = '4.10.38';
  let pdfjsLoading = null;
  const pdfFirstPages = new Map(); // url -> Promise<{ src, pages }>
  function firstPdfPage(url) {
    if (!pdfFirstPages.has(url)) {
      pdfjsLoading = pdfjsLoading || import('/vendor/pdfjs/pdf.min.mjs?v=' + PDFJS_VERSION).then((pdfjs) => {
        pdfjs.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.mjs?v=' + PDFJS_VERSION;
        return pdfjs;
      });
      const drawn = pdfjsLoading.then(async (pdfjs) => {
        const pdf = await pdfjs.getDocument({ url, isEvalSupported: false }).promise;
        try {
          const page = await pdf.getPage(1);
          // (about 1200px wide: sharp on a phone's screen and in the computers' window)
          const viewport = page.getViewport({ scale: Math.min(3, 1200 / page.getViewport({ scale: 1 }).width) });
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(viewport.width); canvas.height = Math.round(viewport.height);
          await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
          const blob = await new Promise((done) => canvas.toBlob(done, 'image/png'));
          if (!blob) throw new Error('No picture');
          return { src: URL.createObjectURL(blob), pages: pdf.numPages };
        } finally { pdf.destroy(); }
      });
      drawn.catch(() => pdfFirstPages.delete(url));
      pdfFirstPages.set(url, drawn);
    }
    return pdfFirstPages.get(url);
  }
  function addPdfPreview(box, url) {
    ensureAnnouncementFileStyles();
    const preview = document.createElement('a');
    preview.className = 'announcement-pdf-preview'; preview.href = url; preview.target = '_blank'; preview.rel = 'noopener';
    preview.setAttribute('aria-label', 'Open the PDF'); preview.dataset.state = 'loading';
    preview.innerHTML = '<span class="app-label">Loading preview…</span>';
    box.prepend(preview);
    firstPdfPage(url).then(async ({ src, pages }) => {
      if (!preview.isConnected) return;
      const image = new Image(); image.alt = ''; image.src = src;
      await image.decode().catch(() => {});
      const label = document.createElement('span'); label.className = 'app-label';
      label.textContent = 'Page 1 of ' + pages + ' · Open to read it all';
      preview.replaceChildren(image, label);
      preview.dataset.state = 'ready';
      // (a page taller than the box fades out at its foot)
      requestAnimationFrame(() => { if (preview.scrollHeight > preview.clientHeight + 2) preview.dataset.cropped = ''; });
    }).catch(() => preview.remove());
  }
  function ensureAnnouncementFileStyles() {
    if (document.getElementById('announcementFileStyles')) return;
    const style = document.createElement('style');
    style.id = 'announcementFileStyles';
    style.textContent = `
      html:root body section.announcement-attachment.has-file:not(#_):not(#_) { display: flex; flex-direction: column; align-items: stretch; gap: 10px; }
      html:root body a.announcement-pdf-preview:not(#_):not(#_) {
        position: relative; display: block; box-sizing: border-box; width: 100%; overflow: hidden; max-height: 420px; margin: 0; border: 1px solid #e3ddf2; border-radius: 14px;
        background: #fff; text-decoration: none; transition: border-color .15s, box-shadow .15s;
      }
      html:root body a.announcement-pdf-preview:not(#_):not(#_):hover { border-color: #cdbdf0; box-shadow: 0 10px 24px -18px #5b47d6; }
      html:root body a.announcement-pdf-preview:not(#_):not(#_):focus-visible { outline: 2px solid #8d61b3; outline-offset: 2px; }
      html:root body a.announcement-pdf-preview:not(#_):not(#_) img { display: block; width: 100%; height: auto; max-width: none; max-height: none; margin: 0; border: 0; border-radius: 0; }
      html:root body a.announcement-pdf-preview[data-state=loading]:not(#_):not(#_) {
        height: 180px; background: linear-gradient(100deg, #f3f0fa 30%, #faf8fe 50%, #f3f0fa 70%) 0 0 / 300% 100%; animation: pdfPreviewWait 1.4s ease-in-out infinite;
      }
      html:root body a.announcement-pdf-preview[data-cropped]:not(#_):not(#_)::after {
        content: ""; position: absolute; left: 0; right: 0; bottom: 0; height: 110px; background: linear-gradient(180deg, #ffffff00, #ffffffee 75%); pointer-events: none;
      }
      html:root body a.announcement-pdf-preview:not(#_):not(#_) .app-label {
        position: absolute; z-index: 1; left: 12px; bottom: 12px; padding: 6px 12px; border-radius: 999px; background: #1f2a44e6; color: #fff; font-size: 12px; font-weight: 700; line-height: 1.3;
      }
      html:root body a.announcement-pdf-preview[data-state=loading]:not(#_):not(#_) .app-label { background: #fff; color: #5b45a6; }
      html[data-theme=dark]:root body a.announcement-pdf-preview:not(#_):not(#_) { border-color: #3a4660; }
      html[data-theme=dark]:root body a.announcement-pdf-preview[data-state=loading]:not(#_):not(#_) { background-image: linear-gradient(100deg, #222f43 30%, #2a3850 50%, #222f43 70%); }
      html[data-theme=dark]:root body a.announcement-pdf-preview[data-state=loading]:not(#_):not(#_) .app-label { background: #352d4d; color: #d6c4f5; }
      @keyframes pdfPreviewWait { from { background-position: 100% 0; } to { background-position: 0 0; } }
      @media (max-width: 700px) { html:root body a.announcement-pdf-preview:not(#_):not(#_) { max-height: 340px; } }
      @media (prefers-reduced-motion: reduce) { html:root body a.announcement-pdf-preview:not(#_):not(#_) { transition: none; animation: none; } }
    
      html:root body section.announcement-attachment.has-file:not(#_):not(#_) { padding: 0; border: 0; background: none; box-shadow: none; }
      html:root body a.announcement-file:not(#_):not(#_) {
        display: flex; align-items: center; gap: 12px; min-width: 0; padding: 12px 14px; border: 1px solid #e3ddf2; border-radius: 14px;
        background: #faf8fe; color: #1f2a44; text-decoration: none; transition: background .15s, border-color .15s;
      }
      html:root body a.announcement-file:not(#_):not(#_):hover { background: #f3eefc; border-color: #cdbdf0; }
      html:root body a.announcement-file:not(#_):not(#_):focus-visible { outline: 2px solid #8d61b3; outline-offset: 2px; }
      html:root body a.announcement-file:not(#_):not(#_) .af-icon {
        display: grid; place-items: center; flex: none; width: 42px; height: 48px; border-radius: 9px; background: linear-gradient(160deg, #ef4444, #b91c1c);
        color: #fff; font-size: 11px; font-weight: 800; letter-spacing: .04em;
      }
      html:root body a.announcement-file[data-kind=file]:not(#_):not(#_) .af-icon { background: linear-gradient(160deg, #6371c8, #8d61b3); }
      html:root body a.announcement-file:not(#_):not(#_) .af-text { display: grid; gap: 2px; min-width: 0; }
      html:root body a.announcement-file:not(#_):not(#_) .af-text strong { overflow: hidden; color: inherit; font-size: 14px; font-weight: 700; line-height: 1.35; text-overflow: ellipsis; white-space: nowrap; }
      html:root body a.announcement-file:not(#_):not(#_) .af-text small { display: block; margin: 0; padding: 0; border: 0; background: none; color: #6b7b93; font-size: 12px; font-weight: 600; }
      html:root body a.announcement-file:not(#_):not(#_) .af-open { flex: none; margin-left: auto; padding: 7px 12px; border-radius: 999px; background: #efe9fb; color: #5b45a6; font-size: 12.5px; font-weight: 750; white-space: nowrap; }
      html[data-theme=dark]:root body a.announcement-file:not(#_):not(#_) { border-color: #3a4660; background: #222f43; color: #e6edf7; }
      html[data-theme=dark]:root body a.announcement-file:not(#_):not(#_):hover { border-color: #5a4d82; background: #2a3850; }
      html[data-theme=dark]:root body a.announcement-file:not(#_):not(#_) .af-text small { color: #9fb0c8; }
      html[data-theme=dark]:root body a.announcement-file:not(#_):not(#_) .af-open { background: #352d4d; color: #d6c4f5; }
      @media (prefers-reduced-motion: reduce) { html:root body a.announcement-file:not(#_):not(#_) { transition: none; } }
    `;
    document.head.append(style);
  }
  async function addAnnouncementAttachment(host,id){
    try {
      const url='/api/announcements/'+encodeURIComponent(id)+'/attachment';
      const response=await fetch(url+'?metadata=1'); if(!response.ok)return;
      const file=await response.json(); if(!host.isConnected)return;
      const box=document.createElement('section');box.className='announcement-attachment';
      const name=document.createElement('strong');name.textContent=file.name;

      if(file.mime.startsWith('image/')){const image=document.createElement('img');image.src=url;image.alt='Announcement attachment';
        // (it opens full screen to zoom - owner asked 2026-10-20)
        image.tabIndex=0;image.setAttribute('role','button');image.setAttribute('aria-label','Open the picture to zoom');image.title='Click to zoom';
        image.addEventListener('click',()=>openPhotoViewer(url,file.name,image));
        image.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();openPhotoViewer(url,file.name,image);}});
        box.prepend(image);}
      // (a PDF: TEST's bar with its name and its first page drawn above it - owner, 2026-10-28; any other file - Word,
      // Excel... - main's name and Download button, #72)
      else if(file.mime==='application/pdf'){box.classList.add('has-file');box.append(announcementFileLink(url,file));addPdfPreview(box,url);}
      else{
        // A PDF or other file: its name, then a button that opens it (a PDF, in a new tab) or downloads it. The box had
        // this look already (theme.css: the name on its own line, a purple button), but the name and button were never
        // added: until 2026-10-29 a PDF showed nothing here (owner: an admin's PDF on a holiday move was not visible to
        // employees). (The post pages fit a picture edge to edge; a file gets room around it.)
        const opens=file.mime==='application/pdf';
        const link=document.createElement('a');link.className='announcement-attachment-doc';link.href=opens?url:url+'?download=1';
        if(opens){link.target='_blank';link.rel='noopener';}else link.download=file.name;
        link.textContent=opens?'Open file':'Download';
        box.classList.add('is-file');box.style.cssText='display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px;padding:14px 16px';
        box.append(name,link);}
      // (in the post, under its message: the comments come after the post, as on Facebook - owner asked 2026-10-20)
      const message=host.querySelector('.employee-message-body, .admin-announcement-section');
      if(box.childNodes.length){if(message)message.after(box);else host.append(box);}
    }catch{}
  }
  // A picture opened full screen to look at closely (owner asked 2026-10-20 for the announcement picture). Zoom with the
  // mouse wheel, two fingers, a double click or double tap, or the − + buttons; drag a zoomed picture to move it; Esc, ×
  // or a click beside the picture closes it. A <dialog>, so it opens above the admin's announcement window (one too).
  // With motion (owner 2026-11-09: "can you add a animation when clicking the photo and x button on it?"): the picture
  // grows out of the one clicked (`from`) as the screen darkens; closing - the x (pressed until it has closed, as every
  // window's x), Esc or a click beside it - it shrinks back into it and the screen clears (a zoomed one, or one whose
  // small picture is gone, shrinks and fades where it is). Nothing moves for "reduce motion".
  function openPhotoViewer(src, label, from) {
    const viewer = document.createElement('dialog');
    viewer.className = 'photo-viewer slides-down';
    viewer.setAttribute('aria-label', label || 'Picture');
    // (the x: modal-close gives it the look every window's x shares - close-buttons.css)
    viewer.innerHTML = '<img alt=""><button type="button" class="photo-viewer-close modal-close" aria-label="Close picture">×</button>'
      + '<div class="photo-viewer-tools"><button type="button" data-zoom="out" aria-label="Zoom out">−</button><button type="button" data-zoom="fit" aria-label="Fit to screen">100%</button><button type="button" data-zoom="in" aria-label="Zoom in">+</button></div>';
    const image = viewer.querySelector('img'), fitButton = viewer.querySelector('[data-zoom="fit"]');
    image.src = src; image.alt = label || '';
    const MAX = 6, pointers = new Map();
    let scale = 1, x = 0, y = 0, pinch = null, lastTap = 0, closing = false;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches, REST = 'translate(0px, 0px) scale(1)';
    // where the small picture is now (null when it is gone or off screen), and the move that puts the big one over it
    const fromRect = () => { if (!from || !from.isConnected) return null; const r = from.getBoundingClientRect(); return r.width && r.height && r.bottom > 0 && r.top < innerHeight ? r : null; };
    const over = (r) => { const b = image.getBoundingClientRect(); if (!b.width) return null; return `translate(${Math.round(r.left + r.width / 2 - (b.left + b.width / 2))}px, ${Math.round(r.top + r.height / 2 - (b.top + b.height / 2))}px) scale(${(r.width / b.width).toFixed(3)})`; };
    const grow = () => {
      if (still || closing) return;
      const r = fromRect(), start = r && over(r);
      image.animate([start ? { transform: start, opacity: .55, borderRadius: '12px' } : { transform: 'translate(0px, 0px) scale(.9)', opacity: 0 }, { transform: REST, opacity: 1, borderRadius: '0px' }], { duration: 340, easing: 'cubic-bezier(.2, .9, .25, 1)' });
    };
    // (slid: pulled down on a phone - it goes on down from where the finger left it)
    const shut = (slid = false) => {
      if (closing || !viewer.open) return;
      closing = true;
      if (still) { viewer.close(); return; }
      viewer.style.pointerEvents = 'none';
      const now = image.style.transform || REST, r = scale === 1 && !slid ? fromRect() : null, end = r && over(r);
      const away = image.animate([{ transform: now, opacity: 1 }, slid ? { transform: `translate(0px, ${viewer.clientHeight}px) scale(1)`, opacity: .4 } : end ? { transform: end, opacity: .35, borderRadius: '12px' } : { transform: now + ' scale(.88)', opacity: 0 }], { duration: 240, easing: 'cubic-bezier(.4, 0, .2, 1)', fill: 'forwards' });
      viewer.animate([{ backgroundColor: viewer.style.backgroundColor || '#050a14f0' }, { backgroundColor: '#050a1400' }], { duration: 240, easing: 'ease', fill: 'forwards' });
      viewer.querySelectorAll('.photo-viewer-tools, .photo-viewer-close').forEach((part) => part.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, delay: 60, fill: 'forwards' }));
      away.finished.then(() => viewer.close(), () => viewer.close());
    };
    const draw = () => {
      // (a zoomed picture moves only as far as its edges, so it can't be lost off screen)
      const roomX = Math.max(0, (image.offsetWidth * scale - viewer.clientWidth) / 2), roomY = Math.max(0, (image.offsetHeight * scale - viewer.clientHeight) / 2);
      x = Math.min(roomX, Math.max(-roomX, x)); y = Math.min(roomY, Math.max(-roomY, y));
      image.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
      fitButton.textContent = Math.round(scale * 100) + '%';
      viewer.classList.toggle('is-zoomed', scale > 1);
    };
    // zoom to `next`, keeping the point at (cx, cy) under the mouse or fingers
    const zoomAt = (next, cx = viewer.clientWidth / 2, cy = viewer.clientHeight / 2) => {
      next = Math.min(MAX, Math.max(1, next));
      const k = next / scale;
      x -= (cx - viewer.clientWidth / 2 - x) * (k - 1);
      y -= (cy - viewer.clientHeight / 2 - y) * (k - 1);
      scale = next; if (scale === 1) x = y = 0;
      draw();
    };
    // the picture fills the screen, enlarged too on a big screen (on its own an <img> stops at the picture's size)
    const fit = () => {
      if (!image.naturalWidth) return;
      const k = Math.min((viewer.clientWidth - 32) / image.naturalWidth, (viewer.clientHeight - 128) / image.naturalHeight);
      image.style.width = Math.round(image.naturalWidth * k) + 'px'; image.style.height = Math.round(image.naturalHeight * k) + 'px';
      draw();
    };
    image.addEventListener('load', fit);
    image.addEventListener('dragstart', (event) => event.preventDefault());
    // phones: slid down to close, no x (owner, 2026-12-21: "to close it only slide down") - only at its normal size: a
    // zoomed picture is moved by the finger instead. A short or slow pull springs back.
    const phone = matchMedia('(max-width: 700px)');
    let slide = 0;
    const slideTo = (distance) => {
      slide = distance;
      image.style.transition = '';
      image.style.transform = `translate(0px, ${distance}px) scale(1)`;
      viewer.style.backgroundColor = distance ? `rgba(5, 10, 20, ${(0.94 * (1 - Math.min(0.7, distance / viewer.clientHeight))).toFixed(3)})` : '';
    };
    const springBack = () => {
      const at = slide; slideTo(0); draw();
      if (!still) image.animate([{ transform: `translate(0px, ${at}px) scale(1)` }, { transform: REST }], { duration: 240, easing: 'cubic-bezier(.2, .8, .2, 1)' });
    };
    viewer.addEventListener('pointerdown', (event) => {
      if (event.target.closest('button')) return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY, onImage: event.target === image, still: true, time: Date.now() });
      viewer.setPointerCapture(event.pointerId);
      if (pointers.size === 2) {
        if (slide) springBack(); // (a second finger: it is a pinch, not a slide)
        const [a, b] = [...pointers.values()]; a.still = b.still = false;
        pinch = { distance: Math.hypot(a.x - b.x, a.y - b.y) || 1, scale };
      }
    });
    viewer.addEventListener('pointermove', (event) => {
      const p = pointers.get(event.pointerId); if (!p) return;
      const dx = event.clientX - p.x, dy = event.clientY - p.y;
      p.x = event.clientX; p.y = event.clientY;
      if (Math.abs(p.x - p.startX) + Math.abs(p.y - p.startY) > 6) p.still = false;
      if (pinch && pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        zoomAt(pinch.scale * Math.hypot(a.x - b.x, a.y - b.y) / pinch.distance, (a.x + b.x) / 2, (a.y + b.y) / 2);
      } else if (pointers.size === 1 && scale > 1) { x += dx; y += dy; viewer.classList.add('is-dragging'); draw(); }
      else if (pointers.size === 1 && phone.matches && !p.still && !closing && !p.pinched) slideTo(Math.max(0, p.y - p.startY));
    });
    const release = (event) => {
      const p = pointers.get(event.pointerId); if (!p) return;
      pointers.delete(event.pointerId);
      if (pointers.size < 2) pinch = null;
      viewer.classList.remove('is-dragging');
      for (const left of pointers.values()) left.pinched = true; // (the finger left over from a pinch does not slide)
      if (slide) {
        if (event.type === 'pointerup' && (slide > 100 || (slide > 30 && slide / Math.max(1, Date.now() - p.time) > .65))) shut(true); else springBack();
        return;
      }
      if (event.type !== 'pointerup' || !p.still || pointers.size) return;
      // a tap or click: twice quickly on the picture zooms in (or back); once beside the picture closes
      if (!p.onImage) { shut(); return; }
      const now = Date.now();
      if (now - lastTap < 320) { lastTap = 0; zoomAt(scale > 1 ? 1 : 2.5, event.clientX, event.clientY); } else lastTap = now;
    };
    viewer.addEventListener('pointerup', release);
    viewer.addEventListener('pointercancel', release);
    viewer.addEventListener('wheel', (event) => { event.preventDefault(); zoomAt(scale * Math.exp(-event.deltaY * (event.deltaMode === 1 ? 0.05 : 0.0015)), event.clientX, event.clientY); }, { passive: false });
    viewer.querySelector('.photo-viewer-close').addEventListener('click', (event) => { event.currentTarget.classList.add('is-clicked'); shut(); });
    viewer.addEventListener('cancel', (event) => { event.preventDefault(); shut(); }); // (Esc)
    viewer.querySelector('.photo-viewer-tools').addEventListener('click', (event) => {
      const what = event.target.closest('[data-zoom]')?.dataset.zoom;
      if (what === 'in') zoomAt(scale * 1.5); else if (what === 'out') zoomAt(scale / 1.5); else if (what === 'fit') zoomAt(1);
    });
    viewer.addEventListener('keydown', (event) => {
      // (Esc is taken here, before the browser's own close - which may not wait for the motion - and goes no further, so
      // only the picture closes, not the window under it)
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); shut(); return; }
      if (event.key === '+' || event.key === '=') zoomAt(scale * 1.5);
      else if (event.key === '-') zoomAt(scale / 1.5);
      else if (event.key === '0') zoomAt(1);
    });
    window.addEventListener('resize', fit);
    viewer.addEventListener('close', () => { window.removeEventListener('resize', fit); viewer.remove(); });
    document.body.append(viewer); viewer.showModal(); fit();
    if (image.complete && image.naturalWidth) grow(); else image.addEventListener('load', grow, { once: true });
  }
  // (the admin's Employees page opens the day's Time In / Time Out photos in it too - owner 2026-11-09: "can you make in the employees module in the calendar can you do clickable the photo of the time in and out just like on the announcement photo?")
  window.openPhotoViewer = openPhotoViewer;
  function renderAnnouncementDetail(item) {
    if (!announcementDetail) return;
    // Escape the main content's stacking context so the backdrop covers navigation too.
    if (announcementDetail.parentElement !== document.body) document.body.append(announcementDetail);

    currentAnnouncementId = item.id || null;
    announcementDetail.hidden = false;
    announcementDetail.dataset.opened = 'true';
    announcementDetail.innerHTML = `
      <div class="announcement-detail-overlay" role="dialog" aria-modal="true" aria-label="Announcement details">
        <div class="announcement-detail-content">
          <button id="closeAnnouncementDetail" class="modal-close" type="button" aria-label="Close announcement">×</button>
          <header class="employee-message-heading">
            <span class="employee-message-badge">${escapeHtml(item.meta || 'Announcement')}</span>
            <h3>${escapeHtml(item.title || 'Announcement')}</h3>
            ${announcementEventChip(item.event_date || item.eventDate, item.event_end_date || item.eventEndDate)}
            <span class="employee-message-audience">Company updates · All employees</span>
            ${item.createdAt ? `<span class="employee-message-date"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4.5" width="18" height="16" rx="3"/><path d="M8 2.5v4M16 2.5v4M3 10h18"/></svg>${new Date(item.createdAt).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })}</span>` : ''}
          </header>
          <div class="announcement-detail-meta">
            ${item.createdAt ? `<span>Published ${new Date(item.createdAt).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })}</span>` : ''}
          </div>
          <section class="employee-message-body"><h4>Message</h4><p>${escapeHtml(item.content || 'No content available for this message.')}</p></section>
          ${item.id && item.pollOptionA && item.pollOptionB ? `
            <div class="announcement-poll-vote" id="announcementPollVote">
              <p class="announcement-poll-prompt">Have your say</p><p class="employee-poll-hint">Choose the option that works for you.</p>
              <div class="announcement-poll-choices">
                ${pollButtons(item)}
              </div>
              <p class="announcement-poll-status" role="status"></p>
            </div>
          ` : ''}
          ${item.id ? `
            <h4 class="employee-replies-heading">Acknowledgement</h4>
            <div class="announcement-ack" id="announcementAck" data-state="loading"><p class="announcement-ack-text">Checking…</p></div>
          ` : ''}
        </div>
      </div>
    `;

    if (document.body.classList.contains('employee-announcements-page')) {
      const content = announcementDetail.querySelector('.announcement-detail-content');
      const layout = document.createElement('div');
      layout.className = 'announcement-split-layout';
      const main = document.createElement('div');
      main.className = 'announcement-main-column';
      // (the column under the message held the comments until 2026-10-21; now the acknowledgement)
      const replies = document.createElement('aside');
      replies.className = 'announcement-replies-column';
      replies.setAttribute('aria-label', 'Acknowledgement');
      ['.announcement-detail-meta','.employee-message-body','.announcement-poll-vote'].forEach(selector => {
        const element = content.querySelector(selector); if (element) main.append(element);
      });
      ['.employee-replies-heading','#announcementAck'].forEach(selector => {
        const element = content.querySelector(selector); if (element) replies.append(element);
      });
      layout.append(main, replies); content.append(layout);
    }
    addAnnouncementAttachment(announcementDetail.querySelector('.announcement-detail-content'),item.id);
    announcementDetail.querySelector('#closeAnnouncementDetail')?.addEventListener('click', (event) => spinCloseButton(event.currentTarget, () => {
      if (announcementDetail.classList.contains('is-closing')) return;
      const finish = () => {
        announcementDetail.classList.remove('is-closing', 'is-swiped');
        announcementDetail.hidden = true;
        announcementDetail.innerHTML = '';
        delete announcementDetail.dataset.opened;
        if (activeNotificationKey) {
          rememberDismissedNotification(activeNotificationKey);
        }
      };
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { finish(); return; }
      announcementDetail.classList.add('is-closing');
      setTimeout(finish, 220);
    }));

    // Phones: the detail is a bottom sheet — swipe it down (or tap the dimmed area) to close.
    const detailSheet = announcementDetail.querySelector('.announcement-detail-content');
    const detailOverlay = announcementDetail.querySelector('.announcement-detail-overlay');
    const detailClose = announcementDetail.querySelector('#closeAnnouncementDetail');
    const phoneSheet = window.matchMedia('(max-width: 600px)');
    if (detailSheet && detailOverlay && detailClose) {
      let startY = null;
      let startTime = 0;
      let dragDistance = 0;
      let dragging = false;
      const resetDrag = () => {
        detailSheet.style.transition = 'transform .26s cubic-bezier(.2,.8,.2,1)';
        detailSheet.style.transform = '';
        detailOverlay.style.backgroundColor = '';
        setTimeout(() => { if (!dragging) detailSheet.style.transition = ''; }, 280);
      };
      detailSheet.addEventListener('touchstart', (event) => {
        startY = null;
        if (!phoneSheet.matches || event.touches.length !== 1) return;
        if (detailSheet.scrollTop > 0 || event.target.closest('textarea, input, select')) return;
        startY = event.touches[0].clientY;
        startTime = Date.now();
        dragDistance = 0;
        dragging = false;
      }, { passive: true });
      detailSheet.addEventListener('touchmove', (event) => {
        if (startY === null) return;
        dragDistance = event.touches[0].clientY - startY;
        if (!dragging) {
          if (dragDistance < 8) { if (dragDistance < 0) startY = null; return; }
          dragging = true;
          detailSheet.style.animation = 'none';
          detailSheet.style.transition = 'none';
        }
        event.preventDefault();
        const distance = Math.max(0, dragDistance);
        detailSheet.style.transform = `translateY(${distance}px)`;
        const fade = Math.max(0, 1 - distance / (detailSheet.offsetHeight || 600));
        detailOverlay.style.backgroundColor = `rgba(11, 20, 43, ${(0.5 * fade).toFixed(3)})`;
      }, { passive: false });
      const endDrag = () => {
        if (startY === null || !dragging) { startY = null; return; }
        const velocity = dragDistance / Math.max(1, Date.now() - startTime);
        startY = null;
        dragging = false;
        if (dragDistance > 110 || velocity > 0.65) {
          detailSheet.style.transition = 'transform .2s ease-in';
          detailSheet.style.transform = 'translateY(105%)';
          announcementDetail.classList.add('is-swiped');
          setTimeout(() => detailClose.click(), 170);
        } else {
          resetDrag();
        }
      };
      detailSheet.addEventListener('touchend', endDrag);
      detailSheet.addEventListener('touchcancel', () => { if (dragging) { dragging = false; startY = null; resetDrag(); } });
      detailOverlay.addEventListener('click', (event) => {
        if (phoneSheet.matches && event.target === detailOverlay) detailClose.click();
      });
    }

    if (!item.id) return;

    const pollVoteEl = announcementDetail.querySelector('#announcementPollVote');
    if (pollVoteEl) wireAnnouncementPoll(pollVoteEl, item);
    const ackHost = announcementDetail.querySelector('#announcementAck');
    if (ackHost) wireAnnouncementAck(ackHost, item);
  }

  // A poll's choices and, once voted, the results - in the announcement's window and, since 2026-10-28, in the sign-in
  // announcements window (showLoginAnnouncements)
  function wireAnnouncementPoll(pollVoteEl, item) {
    const statusEl = pollVoteEl.querySelector('.announcement-poll-status');
    const choiceButtons = pollVoteEl.querySelectorAll('[data-vote-choice]');
    const renderPollState = (votes) => {
      const total = votes.total || 0;
      choiceButtons.forEach((btn) => {
        const choice = btn.getAttribute('data-vote-choice');
        const count = votes.counts?.[choice] || 0;
        const pct = total ? Math.round((count / total) * 100) : 0;
        btn.classList.toggle('is-selected', votes.myChoice === choice);
        btn.style.setProperty('--pct', (votes.myChoice ? pct : 0) + '%');
        btn.querySelector('.announcement-poll-choice-tally')?.remove();
        if (votes.myChoice) {
          const tally = document.createElement('span');
          tally.className = 'announcement-poll-choice-tally';
          tally.textContent = `${count} · ${pct}%`;
          btn.append(tally);
        }
      });
      statusEl.textContent = votes.myChoice ? 'Thanks — your response has been recorded.' : '';
      pollVoteEl.classList.toggle('has-results', Boolean(votes.myChoice));
    };
    const castVote = async (choice) => {
      choiceButtons.forEach((btn) => { btn.disabled = true; });
      statusEl.textContent = '';
      try {
        const voteResult = await fetchJson(`/api/announcements/${item.id}/vote`, { method: 'POST', body: JSON.stringify({ choice }) });
        if (voteResult.__httpStatus === 403 && /developer account/i.test(voteResult.message || '')) throw new Error(voteResult.message); // (a developer account only views - developer.js)
        if (voteResult.__httpStatus === 401 || voteResult.__httpStatus === 403) throw new Error('Your session has expired (this can happen after the server restarts). Please refresh the page and sign in again.');
        if (voteResult.__httpStatus >= 400) throw new Error(voteResult.message || 'Unable to record your response right now.');
        const votes = await fetchJson(`/api/announcements/${item.id}/votes`);
        if (votes.__httpStatus >= 400) throw new Error(votes.message || 'Unable to load poll results.');
        renderPollState(votes);
      } catch (error) {
        statusEl.textContent = error.message || 'Unable to record your response right now.';
      } finally {
        choiceButtons.forEach((btn) => { btn.disabled = false; });
      }
    };
    choiceButtons.forEach((btn) => {
      btn.addEventListener('click', () => castVote(btn.getAttribute('data-vote-choice')));
    });
    fetchJson(`/api/announcements/${item.id}/votes`).then((votes) => { if (votes.__httpStatus < 400) renderPollState(votes); }).catch(() => {});
  }

  // Acknowledge (owner, 2026-10-21; it replaced the comments): the employee lets the admin know they have read it. Once
  // given it stays - no Undo (owner, 2026-11-09: "remove the undo in acknowledge"). Changed by the admin after they
  // acknowledged it, it asks them to acknowledge again. Only the admin sees who did (acknowledgements.js on the server).
  // Also in the sign-in window.
  function wireAnnouncementAck(ackHost, item) {
    const when = (value) => new Date(value).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
    // state: 'current' (acknowledged as it reads now), 'earlier' (acknowledged before it was changed) or none
    const draw = ({ mine = null, state = null, changed_at: changedAt = null } = {}) => {
      ackHost.dataset.state = state === 'current' ? 'done' : state === 'earlier' ? 'changed' : 'open';
      ackHost.innerHTML = (state === 'current'
        ? `<p class="announcement-ack-done" tabindex="-1"><span class="announcement-ack-check" aria-hidden="true">✓</span>You acknowledged this on ${escapeHtml(when(mine))}</p>`
        : state === 'earlier'
          ? `<p class="announcement-ack-text">This announcement was changed${changedAt ? ' on ' + escapeHtml(when(changedAt)) : ''} after you acknowledged it on ${escapeHtml(when(mine))}. Read it again, then acknowledge.</p><button type="button" class="announcement-ack-button" data-ack="give">Acknowledge again</button>`
          : '<p class="announcement-ack-text">Let the admin know you have read this announcement.</p><button type="button" class="announcement-ack-button" data-ack="give">Acknowledge</button>')
        + '<p class="announcement-ack-status" role="status"></p>';
    };
    ackHost.addEventListener('click', async (event) => {
      const button = event.target.closest('[data-ack]');
      if (!button) return;
      button.disabled = true;
      const result = await fetchJson(`/api/announcements/${encodeURIComponent(item.id)}/acknowledgement`, { method: 'POST' }).catch(() => null);
      if (!result || result.__httpStatus >= 400) {
        button.disabled = false;
        ackHost.querySelector('.announcement-ack-status').textContent = (result && result.message) || 'It was not saved. Check your connection and try again.';
        return;
      }
      draw(result);
      // (the button is gone once acknowledged: keyboard and screen readers land on "You acknowledged this on ...")
      ackHost.querySelector('[data-ack], .announcement-ack-done')?.focus({ preventScroll: true });
      window.dispatchEvent(new CustomEvent('announcement-acknowledged', { detail: { id: Number(item.id), acknowledged: result.state === 'current' } }));
    });
    fetchJson(`/api/announcements/${encodeURIComponent(item.id)}/acknowledgements`).then((result) => draw(result && result.__httpStatus < 400 ? result : {})).catch(() => draw());
  }

  function showNotificationAnnouncement() {
    const params = new URLSearchParams(window.location.search);
    const messageKey = params.get('message');
    const selectedMessage = getNotificationItemByKey(messageKey);

    if (selectedMessage && announcementDetail && shouldShowNotification(messageKey)) {
      activeNotificationKey = messageKey;
      rememberActiveNotification(messageKey);
      // The notification carries the announcement's own publish time (it used to show "now")
      renderAnnouncementDetail({ ...selectedMessage, createdAt: new Date(selectedMessage.timestamp || Date.now()).toISOString() });
      return true;
    }

    return false;
  }

function pollChoices(item) { let value=item.pollOptions||item.poll_options; try { if(typeof value==='string')value=JSON.parse(value); } catch { value=null; } return Array.isArray(value)?value:[item.pollOptionA,item.pollOptionB].filter(Boolean); }
// "Event · Oct 30, 2026 · Posted Oct 26, 2026": an event also shows the day it was posted (owner, 2026-10-26), so no one
// can take it for a notice that went out earlier
// (several days, 2026-11-12: "Event · Nov 16 – 18, 2026" - announcementRange)
function announcementRange(first, last, long) {
  const a = new Date(first + 'T12:00:00'), b = new Date(String(last).slice(0, 10) + 'T12:00:00'), wd = long ? { weekday: 'short' } : {};
  if (first.slice(0, 4) !== String(last).slice(0, 4)) return a.toLocaleDateString('en-US', { ...wd, month: 'short', day: 'numeric', year: 'numeric' }) + ' – ' + b.toLocaleDateString('en-US', { ...wd, month: 'short', day: 'numeric', year: 'numeric' });
  if (first.slice(0, 7) === String(last).slice(0, 7) && !long) return a.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ' – ' + b.getDate() + ', ' + b.getFullYear();
  return a.toLocaleDateString('en-US', { ...wd, month: 'short', day: 'numeric' }) + ' – ' + b.toLocaleDateString('en-US', { ...wd, month: 'short', day: 'numeric', year: 'numeric' });
}
window.announcementRange = announcementRange;
function announcementWhen(eventDate, createdAt, endDate) {
  const show = (d) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const posted = createdAt ? show(new Date(createdAt)) : '';
  if (!eventDate) return posted ? `Published · ${posted}` : '';
  const day = endDate && String(endDate).slice(0, 10) > eventDate ? announcementRange(eventDate, endDate) : show(new Date(eventDate + 'T12:00:00'));
  return `Event · ${day}${posted && posted !== day ? ` · Posted ${posted}` : ''}`;
}
window.announcementWhen = announcementWhen; // (the calendar's hover preview, announcement-calendar.js)
// An event's day as a chip in the announcement's window - "Event · Fri, Oct 30, 2026" (phones show it on the cover,
// announcement-cover-phone.css; owner 2026-10-28). The day comes as yyyy-mm-dd or as a timestamp (Manila's day).
function announcementEventChip(raw, end) {
  if (!raw) return '';
  const ymd = /^\d{4}-\d{2}-\d{2}$/.test(String(raw)) ? String(raw) : new Date(raw).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
  const day = new Date(ymd + 'T12:00:00');
  if (Number.isNaN(day.getTime())) return '';
  return '<span class="employee-message-event"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4.5" width="18" height="16" rx="3"/><path d="M8 2.5v4M16 2.5v4M3 10h18"/></svg>Event · '
    + (end && String(end).slice(0, 10) > ymd ? announcementRange(ymd, end, true) : day.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })) + '</span>';
}
function pollButtons(item) { return pollChoices(item).map((label,i)=>'<button type="button" class="announcement-poll-choice" data-vote-choice="'+(i===0?'a':i===1?'b':'option_'+i)+'">'+escapeHtml(label)+'</button>').join(''); }
  async function loadAnnouncements() {
    if (!announcementList && !adminAnnouncements) return;

    try {
      const data = await fetchJson('/api/announcements');
      const announcements = Array.isArray(data) ? data : [];
      const list = announcementList || adminAnnouncements;
      if (list) {
        list.innerHTML = announcements.map(item => `
          <button type="button" class="card-item announcement-card" data-id="${item.id}" data-title="${encodeURIComponent(item.title)}" data-content="${encodeURIComponent(item.content)}" data-created="${item.created_at}" data-event-date="${item.event_date || ''}" data-event-end="${item.event_end_date || ''}" data-poll-options="${encodeURIComponent(JSON.stringify(item.poll_options || [item.poll_option_a,item.poll_option_b].filter(Boolean)))}" data-poll-a="${encodeURIComponent(item.poll_option_a || '')}" data-poll-b="${encodeURIComponent(item.poll_option_b || '')}">
            <div class="announcement-record-content">
              ${adminAnnouncements ? `<div class="announcement-card-kicker"><span>${item.event_date ? 'Scheduled event' : 'Company update'}</span><span>All employees</span></div>` : ''}
              <div class="announcement-record-header">
                <strong class="announcement-record-title">${escapeHtml(item.title)}</strong>
              </div>
              <div class="announcement-record-meta">
                <span class="announcement-record-date">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <rect x="3" y="4" width="18" height="18" rx="2"></rect>
                    <path d="M16 2v4"></path>
                    <path d="M8 2v4"></path>
                    <path d="M3 10h18"></path>
                  </svg>
                  ${announcementWhen(item.event_date, item.created_at || item.createdAt, item.event_end_date)}
                </span>
              </div>
              <div class="announcement-record-message">
                <span class="announcement-record-label">Message</span>
                <span class="announcement-record-message-text">${escapeHtml(item.content)}</span>
              </div>
            </div>
          </button>
        `).join('');

        if (adminAnnouncements) {
          list.querySelectorAll('.announcement-card').forEach((card) => {
            attachAnnouncementPreview(card, () => {
              const eventDate = card.getAttribute('data-event-date');
              const createdAt = card.getAttribute('data-created');
              const date = announcementWhen(eventDate, createdAt, card.getAttribute('data-event-end'));
              return {
                title: decodeURIComponent(card.getAttribute('data-title') || ''),
                date,
                message: decodeURIComponent(card.getAttribute('data-content') || '')
              };
            });
          });
        }
      }
      renderDashboardContent(announcements, []);
      if (announcementDetail && window.location.pathname.endsWith('/announcements.html')) {
        const params=new URLSearchParams(window.location.search);
        const requested=params.get('announcement');
        const item=announcements.find(entry=>String(entry.id)===requested);
        if(item){
          renderAnnouncementDetail({...item,createdAt:item.created_at,pollOptions:item.poll_options,pollOptionA:item.poll_option_a,pollOptionB:item.poll_option_b});
          params.delete('announcement');
          window.history.replaceState({},'',window.location.pathname+(params.toString()?'?'+params.toString():''));
          return;
        }
      }


      if (announcementDetail && announcementDetail.dataset.opened === 'true') {
        return;
      }

      if (!showNotificationAnnouncement() && announcementDetail) {
        announcementDetail.hidden = true;
        announcementDetail.innerHTML = '';
        delete announcementDetail.dataset.opened;
      }
    } catch (error) {
      console.error(error);
    }
  }

  function refreshAllData() {
    loadAnnouncements();
    loadEmployeeSummary();
    if (employeeList || totalEmployees || employeeSelect) {
      loadEmployees();
    }
    if (leaveRequests || pendingLeaves) {
      loadLeaveRequests();
    }
    if (payrollEmployee || payrollSummary) {
      loadPayroll();
    }
    if (attendanceHistory) {
      loadAttendanceHistory(employeeId);
    }
    if (attendanceReportList) {
      loadAttendanceReports();
    }
    if (incidentReportList) {
      loadIncidentReports();
    }
    if (myIncidentReports) {
      loadMyIncidentReports();
    }
  }

  async function loadEmployees() {
    if (!employeeList && !employeeSelect && !totalEmployees) return;

    try {
      const data = await fetchJson('/api/employees');
      if (totalEmployees) {
        totalEmployees.textContent = data.length;
      }
      if (employeeSelect) {
        employeeSelect.innerHTML = '<option value="">Select employee</option>' + data.map(user => `<option value="${user.id}">${user.full_name} (${user.username})</option>`).join('');
      }
      if (employeeList) {
        const maleAvatar = `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" style="width:72px;height:72px;"><circle cx="50" cy="50" r="50" fill="#dbeafe"/><circle cx="50" cy="38" r="16" fill="#93c5fd"/><ellipse cx="50" cy="78" rx="24" ry="16" fill="#2563eb"/><rect x="38" y="52" width="24" height="18" rx="4" fill="#bfdbfe"/><rect x="38" y="52" width="24" height="6" rx="2" fill="#93c5fd"/></svg>`;
        const femaleAvatar = `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" style="width:72px;height:72px;"><circle cx="50" cy="50" r="50" fill="#dbeafe"/><circle cx="50" cy="38" r="16" fill="#93c5fd"/><ellipse cx="50" cy="78" rx="24" ry="16" fill="#7c3aed"/><path d="M30 52 Q50 70 70 52" fill="#bfdbfe"/><rect x="38" y="52" width="24" height="18" rx="4" fill="#bfdbfe"/></svg>`;
        const roleLabel = (role) => role ? (role.charAt(0).toUpperCase() + role.slice(1)) : 'Employee';
        const formatDate = (d) => d ? new Date(d).toLocaleDateString('en-US', { month:'short', day:'2-digit', year:'numeric' }) : '—';
        employeeList.innerHTML = data.filter(user => user.role !== 'admin').map(user => `
          <div style="background:#fff;border:1px solid #e5e9f2;border-radius:0;padding:1.5rem 1.75rem;margin-bottom:1rem;display:flex;align-items:center;gap:1.5rem;box-shadow:0 2px 12px rgba(15,23,42,0.05);">
            <div style="flex-shrink:0;width:80px;height:80px;border-radius:50%;background:#dbeafe;display:flex;align-items:center;justify-content:center;overflow:hidden;border:3px solid #e0eaff;">
              ${user.role === 'admin' ? maleAvatar : femaleAvatar}
            </div>
            <div style="flex:1;min-width:0;border-right:1px solid #e5e9f2;padding-right:1.5rem;">
              <div style="font-size:1.15rem;font-weight:700;color:#0f172a;margin-bottom:0.3rem;">${escapeHtml(user.full_name || '—')}</div>
              <span style="display:inline-block;padding:0.22rem 0.75rem;border-radius:0;background:#eff6ff;color:#2563eb;font-size:0.78rem;font-weight:600;border:1px solid #bfdbfe;margin-bottom:0.55rem;">${roleLabel(user.role)}</span>
              <div style="display:flex;align-items:center;gap:0.4rem;color:#475569;font-size:0.88rem;margin-bottom:0.25rem;">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:14px;height:14px;flex-shrink:0;"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="M2 10h20"/></svg>
                ${escapeHtml(user.email || '—')}
              </div>
              <div style="display:flex;align-items:center;gap:0.4rem;color:#22c55e;font-size:0.88rem;">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:14px;height:14px;flex-shrink:0;"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/></svg>
                <span style="color:#16a34a;font-weight:600;">&#x25CF;</span> Active
              </div>
            </div>
            <div style="flex:1.4;display:flex;align-items:center;gap:0;border-right:1px solid #e5e9f2;padding:0 1.5rem;">
              <div style="flex:1;text-align:center;">
                <div style="width:42px;height:42px;border-radius:0;background:#eff6ff;display:flex;align-items:center;justify-content:center;margin:0 auto 0.4rem;">
                  <svg viewBox="0 0 24 24" fill="none" stroke="#2563eb" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:20px;height:20px;"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
                </div>
                <div style="font-size:0.75rem;color:#94a3b8;margin-bottom:0.18rem;">Role</div>
                <div style="font-size:0.92rem;font-weight:700;color:#0f172a;">${roleLabel(user.role)}</div>
              </div>
              <div style="width:1px;height:48px;background:#e5e9f2;margin:0 0.25rem;"></div>
              <div style="flex:1;text-align:center;">
                <div style="width:42px;height:42px;border-radius:0;background:#f0fdf4;display:flex;align-items:center;justify-content:center;margin:0 auto 0.4rem;">
                  <svg viewBox="0 0 24 24" fill="none" stroke="#16a34a" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:20px;height:20px;"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/></svg>
                </div>
                <div style="font-size:0.75rem;color:#94a3b8;margin-bottom:0.18rem;">Joined Date</div>
                <div style="font-size:0.92rem;font-weight:700;color:#0f172a;">${formatDate(user.date_hired || user.created_at)}</div>
              </div>
              <div style="width:1px;height:48px;background:#e5e9f2;margin:0 0.25rem;"></div>
              <div style="flex:1;text-align:center;">
                <div style="width:42px;height:42px;border-radius:0;background:#faf5ff;display:flex;align-items:center;justify-content:center;margin:0 auto 0.4rem;">
                  <svg viewBox="0 0 24 24" fill="none" stroke="#7c3aed" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:20px;height:20px;"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
                </div>
                <div style="font-size:0.75rem;color:#94a3b8;margin-bottom:0.18rem;">Status</div>
                <div style="font-size:0.92rem;font-weight:700;color:#0f172a;display:flex;align-items:center;justify-content:center;gap:0.3rem;"><span style="color:#16a34a;">&#x25CF;</span> Active</div>
              </div>
            </div>
            <div style="flex-shrink:0;padding-left:1.5rem;">
              <button data-action="edit-employee" data-id="${user.id}" style="display:inline-flex;align-items:center;gap:0.5rem;padding:0.75rem 1.75rem;background:#2563eb;color:#fff;border:none;border-radius:0;font-size:0.95rem;font-weight:700;cursor:pointer;transition:background 0.18s;">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="width:16px;height:16px;pointer-events:none;"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                Edit
              </button>
            </div>
          </div>
        `).join('');
      }
    } catch (error) {
      if (employeeList) employeeList.innerHTML = '<p>Unable to load employees.</p>';
    }
  }

  async function loadEmployeeForEdit(id) {
    if (!employeeEditForm || !employeeSelect) return;
    try {
      const employee = await fetchJson(`/api/employees/${id}`);
      employeeSelect.value = employee.id;
      document.getElementById('editFullName').value = employee.full_name || '';
      document.getElementById('editUsername').value = employee.username || '';
      document.getElementById('editEmail').value = employee.email || '';
      document.getElementById('editPassword').value = '';
      document.getElementById('editRole').value = employee.role || 'employee';
      document.getElementById('editEmployeeNumber').value = employee.employee_number || '';
      document.getElementById('editContactNumber').value = employee.contact_number || '';
      document.getElementById('editAddress').value = employee.address || '';
      document.getElementById('editEmergencyContact').value = employee.emergency_contact || '';
      document.getElementById('editEmergencyNumber').value = employee.emergency_number || '';
      document.getElementById('editTin').value = employee.tin || '';
      document.getElementById('editPhilhealth').value = employee.philhealth || '';
      document.getElementById('editNbi').value = employee.nbi_clearance || '';
      document.getElementById('editPagibig').value = employee.pagibig || '';
      document.getElementById('editSss').value = employee.sss || '';
      document.getElementById('editSalary').value = employee.salary_per_day || 0;
      document.getElementById('editTransport').value = employee.transport_allowance_per_day || 0;
      document.getElementById('editIncentive').value = employee.incentive_amount || 0;
    } catch (error) {
      setMessage(employeeEditMessage, 'Unable to load employee details.');
    }
  }

  async function loadIncidentReports() {
    if (!incidentReportList) return;
    try {
      const data = await fetchJson('/api/incident-reports');
      incidentReportList.innerHTML = data.length === 0
        ? '<p>No incident reports yet.</p>'
        : data.map(item => `
          <div class="card" style="margin-bottom: 0.8rem;">
            <strong>${escapeHtml(item.title)}</strong>
            <p>${escapeHtml(item.full_name || 'Employee')} • ${escapeHtml(item.status)}</p>
            <small>${escapeHtml(item.description || 'No description')}</small>
            ${item.evidence_name ? `<div style="margin-top: 0.5rem;"><small><strong>Evidence:</strong> ${escapeHtml(item.evidence_name)}</small></div>` : ''}
          </div>
        `).join('');
    } catch (error) {
      incidentReportList.innerHTML = '<p>Unable to load incident reports.</p>';
    }
  }

  function incidentStatusPillClass(status) {
    const s = String(status || '').toLowerCase();
    if (s === 'resolved' || s === 'closed') return 'status-approved';
    if (s === 'rejected' || s === 'dismissed') return 'status-rejected';
    return 'status-pending';
  }

  // Incident Report page: Submitted / Resolved / Dismissed tabs over the report cards (like Leave history)
  let incidentReportItems = [];
  let incidentReportsSnapshot = '';
  let incidentFilter = 'pending';
  const INCIDENT_TABS = [['pending', 'Submitted'], ['approved', 'Resolved'], ['rejected', 'Dismissed']];
  const incidentIcons = {
    pending: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    approved: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.7 2.7L16.2 9.5"/></svg>',
    rejected: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M15 9l-6 6M9 9l6 6"/></svg>'
  };
  // A report's details (owner 2026-10-27: "in the incidents in my report the row is not clickable what i want is the same
  // on the leave history as well"; chose "Phones and computers"): a row (computers) or card (phones) opens a window like
  // Leave history's - the category and its status on top, the steps (submitted, under review, resolved / dismissed), the
  // admin's note once decided, when it happened and who was involved, what happened, the evidence. Phones: a sheet from
  // the bottom, swiped down to close (incident-detail.css).
  const incidentDetail = myIncidentReports && document.body.classList.contains('incident-page') ? document.createElement('div') : null;
  let incidentDetailId = '', incidentDetailShown = '';
  if (incidentDetail) { incidentDetail.id = 'irDetail'; incidentDetail.hidden = true; document.body.append(incidentDetail); }
  function incidentDetailHtml(item) {
    const tone = incidentStatusPillClass(item.status).replace('status-', '');
    const visual = leaveStatusVisual(tone);
    const decided = tone !== 'pending', word = tone === 'approved' ? 'Resolved' : 'Dismissed';
    const steps = [
      ['Submitted', formatLeaveStamp(item.created_at) || 'You filed this', 'done'],
      ['Under review', decided ? 'Reviewed by the admin' : 'Waiting for the admin', decided ? 'done' : 'current'],
      [decided ? word : 'Decision', formatLeaveStamp(item.decided_at) || (decided ? word + ' by the admin' : 'Not decided yet'), decided ? 'done' : 'upcoming']
    ];
    const at = item.occurred_at ? new Date(item.occurred_at) : null;
    const happened = at && !Number.isNaN(at.getTime()) ? at.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) + ' · ' + at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : 'Not given';
    const tiles = [['Happened', happened], ['Parties involved', item.parties || 'No one named']];
    const verdict = decided ? `<section class="ird-verdict"><div class="ird-verdict-head"><span class="ird-verdict-icon" aria-hidden="true">${tone === 'approved' ? '✓' : '✕'}</span><div><h4>${word}</h4><small>${escapeHtml(formatLeaveStamp(item.decided_at) || word + ' by the admin')}</small></div></div>`
      + `<p${item.admin_note ? '' : ' class="is-muted"'}>${escapeHtml(item.admin_note || 'The admin didn’t add a note for this decision.')}</p></section>` : '';
    const files = window.RequestFiles ? window.RequestFiles.html('incident', item.id, employeeId) : '';
    const evidence = files || (item.evidence_name ? `<p>📎 ${escapeHtml(item.evidence_name)}</p>` : '');
    return `<div class="ird-overlay" role="dialog" aria-modal="true" aria-labelledby="irDetailTitle">
      <div class="ird-card" data-tone="${tone}" style="--ird-accent:${visual.accent};--ird-tint:${visual.tint}">
        <header class="ird-head">
          <span class="ird-icon" aria-hidden="true">${incidentIcons[tone]}</span>
          <div class="ird-head-text"><span class="ird-eyebrow">Incident report</span><h3 id="irDetailTitle">${escapeHtml(item.title || 'Incident')}</h3></div>
          <span class="ird-status">${escapeHtml(item.status || 'Submitted')}</span>
          <button type="button" class="ird-close" aria-label="Close the report details">×</button>
        </header>
        <div class="ird-body">
          <ol class="ird-steps" aria-label="Report progress">${steps.map(([label, note, state]) => `<li class="ird-step ${state}"><span class="ird-step-dot" aria-hidden="true"></span><strong>${label}</strong><small>${escapeHtml(note)}</small></li>`).join('')}</ol>
          ${verdict}
          <dl class="ird-tiles">${tiles.map(([label, value]) => `<div class="ird-tile"><dt>${label}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}</dl>
          <section class="ird-block"><h4>What happened</h4><p>${escapeHtml(item.description || 'No details provided')}</p></section>
          ${evidence ? `<section class="ird-block ird-files"><h4>Evidence</h4>${evidence}</section>` : ''}
        </div>
      </div>
    </div>`;
  }
  const onIncidentDetailKey = (event) => { if (event.key === 'Escape') closeIncidentDetail(); };
  function showIncidentDetail(item, still) {
    const html = incidentDetailHtml(item);
    if (html === incidentDetailShown) return;
    incidentDetailShown = html;
    incidentDetail.innerHTML = html;
    const overlay = incidentDetail.querySelector('.ird-overlay');
    if (still) overlay.classList.add('is-static'); // (drawn again while open: no entrance)
    overlay.addEventListener('click', (event) => { if (event.target === overlay) closeIncidentDetail(); });
    incidentDetail.querySelector('.ird-close').addEventListener('click', () => closeIncidentDetail());
    attachSheetSwipe(incidentDetail.querySelector('.ird-card'), closeIncidentDetail);
  }
  function openIncidentDetail(id) {
    const item = incidentReportItems.find((report) => String(report.id) === String(id));
    if (!incidentDetail || !item) return;
    incidentDetailId = String(id);
    incidentDetailShown = '';
    incidentDetail.hidden = false;
    showIncidentDetail(item, false);
    document.removeEventListener('keydown', onIncidentDetailKey);
    document.addEventListener('keydown', onIncidentDetailKey);
    incidentDetail.querySelector('.ird-close').focus({ preventScroll: true });
  }
  function closeIncidentDetail(options = {}) {
    if (!incidentDetail || incidentDetail.hidden) return;
    const overlay = incidentDetail.querySelector('.ird-overlay'), id = incidentDetailId;
    const finish = () => {
      document.removeEventListener('keydown', onIncidentDetailKey);
      incidentDetail.hidden = true;
      incidentDetail.innerHTML = '';
      incidentDetailShown = '';
      incidentDetailId = '';
      if (!options.quiet) myIncidentReports.querySelector(`[data-ir-id="${id}"] .ir-open`)?.focus({ preventScroll: true });
    };
    if (options.swiped || !overlay || overlay.classList.contains('is-closing') || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { finish(); return; }
    overlay.classList.remove('is-static');
    overlay.classList.add('is-closing');
    setTimeout(finish, 200);
  }
  // the list drawn again (read again, a file known): the open window follows its report; a report gone closes it
  function refreshIncidentDetail() {
    if (!incidentDetail || incidentDetail.hidden || !incidentDetailId) return;
    const item = incidentReportItems.find((report) => String(report.id) === incidentDetailId);
    if (item) showIncidentDetail(item, true); else closeIncidentDetail({ quiet: true });
  }
  // a click on a row / card opens its details (a file's link still opens the file)
  if (incidentDetail) myIncidentReports.addEventListener('click', (event) => {
    const card = event.target.closest('.ir-report[data-ir-id]');
    if (!card || (event.target.closest('a, button, input, select, textarea, label') && !event.target.closest('.ir-open'))) return;
    openIncidentDetail(card.dataset.irId);
  });
  function placeIncidentGlider(from) {
    const host = document.getElementById('incidentTabs');
    const glider = host?.querySelector('.ir-tab-glider');
    const active = host?.querySelector('.ir-tab[aria-selected="true"]');
    if (!glider || !active || !active.offsetWidth) return;
    const place = (box) => { glider.style.width = box.width + 'px'; glider.style.transform = 'translateX(' + box.left + 'px)'; };
    glider.style.transition = 'none';
    place(from || { left: active.offsetLeft, width: active.offsetWidth });
    glider.classList.add('is-placed');
    if (!from || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    void glider.offsetWidth;
    glider.style.transition = '';
    place({ left: active.offsetLeft, width: active.offsetWidth });
  }
  function renderIncidentReports(from, direction) {
    const items = incidentReportItems;
    const toneOf = (item) => incidentStatusPillClass(item.status).replace('status-', '');
    const counts = { pending: 0, approved: 0, rejected: 0 };
    items.forEach((item) => { counts[toneOf(item)] += 1; });
    const countEl = document.getElementById('incidentCount');
    if (countEl) { countEl.hidden = !items.length; countEl.textContent = items.length + (items.length === 1 ? ' report' : ' reports'); }
    const tabs = document.getElementById('incidentTabs');
    if (tabs) {
      tabs.dataset.active = incidentFilter;
      tabs.hidden = !items.length;
      tabs.innerHTML = '<span class="ir-tab-glider" aria-hidden="true"></span>' + INCIDENT_TABS.map(([key, label]) =>
        '<button type="button" role="tab" class="ir-tab ir-tab-' + key + '" data-ir-filter="' + key + '" aria-selected="' + (key === incidentFilter) + '" tabindex="' + (key === incidentFilter ? 0 : -1) + '">'
        + '<span class="ir-tab-dot" aria-hidden="true"></span>' + label + '<span class="ir-tab-count">' + counts[key] + '</span></button>').join('');
    }
    const visible = items.filter((item) => toneOf(item) === incidentFilter);
    const label = (INCIDENT_TABS.find(([key]) => key === incidentFilter) || [])[1] || '';
    myIncidentReports.innerHTML = !items.length
      ? '<div class="ir-empty"><span aria-hidden="true">✓</span><strong>No reports yet</strong><p>Reports you file will show up here with their status.</p></div>'
      : !visible.length
        ? '<div class="ir-empty"><span aria-hidden="true">✓</span><strong>No ' + label.toLowerCase() + ' reports</strong><p>Reports with this status will appear here.</p></div>'
        : visible.map((item) => {
          const tone = toneOf(item);
          const when = item.created_at ? new Date(item.created_at).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) : '';
          // when it happened (reports since 2026-10-21 carry it), as "Oct 20, 2026 · 9:10 AM"
          const happened = item.occurred_at ? new Date(item.occurred_at).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }).replace(/, (\d{1,2}:\d{2}\s?[AP]M)$/, ' · $1') : '';
          // the file attached to the report, as a link (request-files.js); older reports may still carry a name only
          const files = window.RequestFiles ? window.RequestFiles.html('incident', item.id, employeeId) : '';
          // phones (owner 2026-10-27, "like this design" - My overtime's cards; filings-cards-phone.css): when it happened as a date
          // tile with the day of the week (no date line under the category since 2026-10-27), its time and who was involved on one
          // line, what happened and the admin's note as quotes, the files
          const at = (() => { const d = new Date(item.occurred_at || item.created_at || ''); return Number.isNaN(d.getTime()) ? null : d; })();
          const atTime = at ? at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '';
          const line = [atTime ? (item.occurred_at ? 'At' : 'Filed') + ' <b>' + escapeHtml(atTime) + '</b>' : '', item.parties ? 'With <b>' + escapeHtml(item.parties) + '</b>' : ''].filter(Boolean).join(' · ');
          const phone = `<span class="fc-date" aria-hidden="true"><small>${at ? at.toLocaleDateString('en-US', { month: 'short' }) : ''}</small><b>${at ? at.getDate() : '—'}</b><i>${at ? at.toLocaleDateString('en-US', { weekday: 'short' }) : ''}</i></span>`
            + `<strong class="fc-title">${escapeHtml(item.title)}</strong>`
            + (line ? `<span class="fc-line">${line}</span>` : '')
            + `<p class="fc-quote"><b>What happened</b>${escapeHtml(item.description || 'No details provided')}</p>`
            + (item.admin_note ? `<p class="fc-quote"><b>Admin's note</b>${escapeHtml(item.admin_note)}</p>` : '')
            + (files ? `<div class="fc-files">${files}</div>` : item.evidence_name ? `<span class="fc-files">📎 ${escapeHtml(item.evidence_name)}</span>` : '');
          return `
            <article class="ir-report" data-tone="${tone}" data-ir-id="${item.id}">
              <button type="button" class="ir-open" aria-haspopup="dialog">See details for ${escapeHtml(item.title)}</button>
              <span class="ir-report-icon" aria-hidden="true">${incidentIcons[tone]}</span>${phone}
              <div class="ir-report-body">
                <div class="ir-report-top">
                  <strong>${escapeHtml(item.title)}</strong>
                  <span class="ir-status">${escapeHtml(item.status || 'Submitted')}</span>
                </div>
                ${when || happened ? `<span class="ir-report-date"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4.5" width="18" height="16" rx="3"/><path d="M8 2.5v4M16 2.5v4M3 10h18"/></svg>${escapeHtml(happened || 'Filed ' + when)}</span>` : ''}
                <p class="ir-report-desc"><span>${escapeHtml(item.description || 'No details provided')}</span></p>
                ${item.parties ? `<p class="ir-report-parties"><b>Parties involved:</b> ${escapeHtml(item.parties)}</p>` : ''}
                ${item.admin_note ? `<div class="ir-report-note"><span>Admin note${item.decided_at ? ' · ' + escapeHtml(new Date(item.decided_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })) : ''}</span><p>${escapeHtml(item.admin_note)}</p></div>` : ''}
                ${files ? `<div class="ir-report-files">${files}</div>` : item.evidence_name ? `<span class="ir-report-file">📎 ${escapeHtml(item.evidence_name)}</span>` : ''}
              </div>
            </article>`;
        }).join('');
    placeIncidentGlider(from);
    if (direction && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      [...myIncidentReports.children].forEach((card, i) => card.animate(
        [{ opacity: 0, transform: `translateX(${direction * 22}px)` }, { opacity: 1, transform: 'none' }],
        { duration: 300, delay: Math.min(i * 45, 225), easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' }));
    }
    refreshIncidentDetail();
  }
  // a file attached to a report shows on its card as soon as it is known
  document.addEventListener('request-files-loaded', () => { if (myIncidentReports && document.body.classList.contains('incident-page') && incidentReportItems.length) renderIncidentReports(); });
  document.getElementById('incidentTabs')?.addEventListener('click', (event) => {
    const tab = event.target.closest('[data-ir-filter]');
    if (!tab || tab.dataset.irFilter === incidentFilter) return;
    const order = INCIDENT_TABS.map(([key]) => key);
    const direction = order.indexOf(tab.dataset.irFilter) > order.indexOf(incidentFilter) ? 1 : -1;
    const old = tab.parentElement.querySelector('.ir-tab[aria-selected="true"]');
    const from = old ? { left: old.offsetLeft, width: old.offsetWidth } : null;
    incidentFilter = tab.dataset.irFilter;
    renderIncidentReports(from, direction);
    document.querySelector(`#incidentTabs [data-ir-filter="${incidentFilter}"]`)?.focus({ preventScroll: true });
  });
  document.getElementById('incidentTabs')?.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    const order = INCIDENT_TABS.map(([key]) => key);
    const next = order[(order.indexOf(incidentFilter) + (event.key === 'ArrowRight' ? 1 : 2)) % 3];
    document.querySelector(`#incidentTabs [data-ir-filter="${next}"]`)?.click();
  });
  // The list can start hidden (phone section switch): place the highlight once it has a size
  document.addEventListener('click', (event) => { if (event.target.closest('[data-ir-tab]')) setTimeout(() => placeIncidentGlider(), 60); });
  window.addEventListener('resize', () => placeIncidentGlider());

  async function loadMyIncidentReports() {
    if (!myIncidentReports) return;
    try {
      const data = await fetchJson('/api/incident-reports');
      const items = Array.isArray(data) ? data.filter((item) => String(item.employee_id) === String(employeeId)) : [];
      // Incident Report page: status tabs + status-coloured cards (renderIncidentReports)
      if (document.body.classList.contains('incident-page')) {
        const snapshot = JSON.stringify(items.map((item) => [item.id, item.status, item.title, item.description, item.evidence_name, item.admin_note]));
        if (snapshot !== incidentReportsSnapshot) { incidentReportsSnapshot = snapshot; incidentReportItems = items; renderIncidentReports(); }
        return;
      }
      myIncidentReports.innerHTML = items.length === 0
        ? '<p>No incident reports yet.</p>'
        : items.map((item) => `
          <div class="card-item leave-request-item">
            <div class="leave-record-content">
              <div class="leave-record-header">
                <div class="leave-record-title-group">
                  <strong class="leave-record-title">${escapeHtml(item.title)}</strong>
                  <span class="leave-record-dates">${item.created_at ? new Date(item.created_at).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : ''}</span>
                </div>
                <span class="status-pill ${incidentStatusPillClass(item.status)}">${escapeHtml(item.status || 'Submitted')}</span>
              </div>
              <div class="leave-record-reason">
                <span class="leave-record-label">Description</span>
                <span class="leave-record-reason-text">${escapeHtml(item.description || 'No description provided')}</span>
              </div>
            </div>
          </div>
        `).join('');
    } catch (error) {
      myIncidentReports.innerHTML = '<p>Unable to load your incident reports.</p>';
    }
  }

  async function loadEmployeeSummary() {
    if (!leaveBalance && !pendingLeaves) return;
    try {
      const data = await fetchJson('/api/leave-requests');
      const pendingCount = data.filter(item => item.status === 'Pending').length;
      if (leaveBalance) {
        leaveBalance.textContent = '12 days available';
      }
      if (pendingLeaves) {
        pendingLeaves.textContent = pendingCount;
      }
    } catch (error) {
      if (leaveBalance) leaveBalance.textContent = 'Unavailable';
      if (pendingLeaves) pendingLeaves.textContent = '0';
    }
  }

  async function loadLeaveRequests() {
    if (!leaveRequests) return;

    let leaveItems = getExampleLeaveRequests();
    try {
      const data = await fetchJson('/api/leave-requests');
      leaveItems = Array.isArray(data) && data.length > 0 ? data : getExampleLeaveRequests();
      pendingLeaves.textContent = leaveItems.filter(item => item.status === 'Pending').length;
      leaveRequests.innerHTML = leaveItems.map(item => `
        <div class="card" style="margin-bottom: 0.8rem;">
          <strong>${item.full_name || 'Employee'}</strong>
          <p>${item.leave_type} • ${item.start_date} to ${item.end_date}</p>
          <p><small>${item.reason || 'No reason provided'}</small></p>
          <p>Status: ${item.status}</p>
          <div class="hero-actions">
            <button data-action="approve" data-id="${item.id}">Approve</button>
            <button data-action="reject" data-id="${item.id}">Reject</button>
          </div>
        </div>
      `).join('');
      refreshNotificationMessages();
    } catch (error) {
      leaveRequests.innerHTML = '<p>Unable to load leave requests.</p>';
    }
    renderDashboardContent([], leaveItems);
  }

  if (leaveRequests) {
    leaveRequests.addEventListener('click', async (event) => {
      const button = event.target.closest('button');
      if (!button) return;
      const id = button.getAttribute('data-id');
      const action = button.getAttribute('data-action');
      const status = action === 'approve' ? 'Approved' : 'Rejected';
      try {
        const result = await fetchJson(`/api/leave/${id}`, {
          method: 'PATCH',
          body: JSON.stringify({ status })
        });
        setMessage(registerMessage, result.message || 'Leave updated');
        refreshAllData();
      } catch (error) {
        setMessage(registerMessage, 'Unable to update leave request.');
      }
    });
  }

  if (employeeList) {
    employeeList.addEventListener('click', async (event) => {
      const button = event.target.closest('button[data-action="edit-employee"]');
      if (!button) return;
      await loadEmployeeForEdit(button.getAttribute('data-id'));
    });
  }

  if (employeeSelect) {
    employeeSelect.addEventListener('change', () => {
      if (employeeSelect.value) {
        loadEmployeeForEdit(employeeSelect.value);
      }
    });
  }

  if (employeeEditForm) {
    employeeEditForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = employeeSelect.value;
      if (!id) {
        setMessage(employeeEditMessage, 'Please select an employee first.');
        return;
      }

      const payload = {
        fullName: document.getElementById('editFullName').value,
        username: document.getElementById('editUsername').value,
        email: document.getElementById('editEmail').value,
        role: document.getElementById('editRole').value,
        employeeNumber: document.getElementById('editEmployeeNumber').value,
        contactNumber: document.getElementById('editContactNumber').value,
        address: document.getElementById('editAddress').value,
        emergencyContact: document.getElementById('editEmergencyContact').value,
        emergencyNumber: document.getElementById('editEmergencyNumber').value,
        tin: document.getElementById('editTin').value,
        philhealth: document.getElementById('editPhilhealth').value,
        nbi: document.getElementById('editNbi').value,
        pagibig: document.getElementById('editPagibig').value,
        sss: document.getElementById('editSss').value,
        salaryPerDay: document.getElementById('editSalary').value,
        transportAllowancePerDay: document.getElementById('editTransport').value,
        incentiveAmount: document.getElementById('editIncentive').value
      };
      if (document.getElementById('editPassword').value) {
        payload.password = document.getElementById('editPassword').value;
      }

      try {
        const result = await fetchJson(`/api/employees/${id}`, {
          method: 'PUT',
          body: JSON.stringify(payload)
        });
        setMessage(employeeEditMessage, result.message || 'Employee updated');
        refreshAllData();
      } catch (error) {
        setMessage(employeeEditMessage, 'Unable to update employee account.');
      }
    });
  }

  // Phones: put today's attendance right under the capture card, above the profile details.
  if (document.querySelector('.capture-layout')) {
    const captureLayout = document.querySelector('.capture-layout');
    const todayCard = document.querySelector('.time-history-card');
    const profileCard = document.querySelector('.hero-profile');
    if (captureLayout && todayCard && profileCard) {
      const phoneLayout = window.matchMedia('(max-width: 700px)');
      const placeTodayCard = () => {
        if (phoneLayout.matches) {
          if (todayCard.parentElement !== captureLayout) captureLayout.insertBefore(todayCard, profileCard);
        } else if (todayCard.parentElement === captureLayout) {
          profileCard.append(todayCard);
        }
      };
      phoneLayout.addEventListener('change', placeTodayCard);
      placeTodayCard();
    }
  }

  // Phones: let a bottom-sheet <dialog> be swiped down to close. (options.head: its top, when it is not a
  // .leave-dialog-head - the Maintenance mode window's, 2026-12-09)
  function attachSheetSwipe(sheet, requestClose, options = {}) {
    sheet.classList.add('slides-down'); // (the last windows that had an x on phones lose it by this class: close-buttons.css, 2026-12-21)
    const phone = window.matchMedia('(max-width: 700px)');
    const headSelector = options.head || '.leave-dialog-head';
    const handle = sheet.querySelector(headSelector);
    // (its opening animation, taken off while it is pulled, comes back only once it has closed: put back while it was
    // still open, it played again - after a short pull or a tap on its top the sheet dropped to the foot of the screen
    // and rose again; 2026-12-09)
    const host = sheet.closest('dialog');
    host?.addEventListener('close', () => { sheet.style.animation = ''; });
    const openingBackIfClosed = () => { if (!host || !host.open) sheet.style.animation = ''; };
    let pointerDrag = null;
    handle?.addEventListener('pointerdown', event => {
      if (!phone.matches || options.blocked?.() || event.target.closest('button,input')) return;
      pointerDrag = {id:event.pointerId,y:event.clientY,time:Date.now(),distance:0};
      handle.setPointerCapture(event.pointerId);
      sheet.getAnimations().forEach(animation => animation.cancel());
      sheet.style.animation = 'none'; sheet.style.transition = 'none';
    });
    handle?.addEventListener('pointermove', event => {
      if (!pointerDrag || pointerDrag.id !== event.pointerId) return;
      pointerDrag.distance = Math.max(0,event.clientY-pointerDrag.y);
      sheet.style.transform = 'translateY('+pointerDrag.distance+'px)';
    });
    const finishPointer = event => {
      if (!pointerDrag) return;
      const drag = pointerDrag; pointerDrag = null;
      if (handle.hasPointerCapture(drag.id)) handle.releasePointerCapture(drag.id);
      const dismiss = event.type !== 'pointercancel' && (drag.distance > 70 || (drag.distance > 20 && drag.distance / Math.max(1,Date.now()-drag.time) > .5));
      const reduced = matchMedia('(prefers-reduced-motion:reduce)').matches;
      sheet.style.transition = reduced ? 'none' : 'transform .2s ease';
      sheet.style.transform = dismiss ? 'translateY(105%)' : '';
      setTimeout(() => { if (dismiss && !options.blocked?.()) { requestClose({ swiped: true }); openingBackIfClosed(); } sheet.style.transform='';sheet.style.transition=''; },reduced?0:210);
    };
    handle?.addEventListener('pointerup',finishPointer);
    handle?.addEventListener('pointercancel',finishPointer);
    let startY = null, startTime = 0, distance = 0, dragging = false;
    const reset = () => {
      sheet.style.transition = 'transform .26s cubic-bezier(.2,.8,.2,1)';
      sheet.style.transform = '';
      setTimeout(() => { if (!dragging) sheet.style.transition = ''; }, 280);
    };
    sheet.addEventListener('touchstart', (event) => {
      startY = null;
      if (!phone.matches || event.touches.length !== 1 || options.blocked?.()) return;
      if (event.target.closest(headSelector + ', input, textarea, select, canvas')) return;
      const scroller = sheet.querySelector('.photo-settings-body, .crop-editor-host, .ld-body, .ird-body, .notice-preview-body, .overview-day-list');
      if (scroller && scroller.contains(event.target) && scroller.scrollTop > 0) return;
      if (sheet.scrollTop > 0) return; // (a sheet that scrolls as a whole, scrolled down: the finger scrolls it back up first)
      startY = event.touches[0].clientY; startTime = Date.now(); distance = 0; dragging = false;
    }, { passive: true });
    sheet.addEventListener('touchmove', (event) => {
      if (startY === null) return;
      distance = event.touches[0].clientY - startY;
      if (!dragging) {
        if (distance < 8) { if (distance < 0) startY = null; return; }
        dragging = true;
        sheet.style.animation = 'none';
        sheet.style.transition = 'none';
      }
      event.preventDefault();
      sheet.style.transform = `translateY(${Math.max(0, distance)}px)`;
    }, { passive: false });
    const end = () => {
      if (startY === null || !dragging) { startY = null; return; }
      const velocity = distance / Math.max(1, Date.now() - startTime);
      startY = null; dragging = false;
      if (distance > 100 || velocity > 0.65) {
        sheet.style.transition = 'transform .2s ease-in';
        sheet.style.transform = 'translateY(105%)';
        setTimeout(() => { requestClose({ swiped: true }); openingBackIfClosed(); sheet.style.transform = ''; sheet.style.transition = ''; }, 190);
      } else { reset(); }
    };
    sheet.addEventListener('touchend', end);
    sheet.addEventListener('touchcancel', () => { if (dragging) { dragging = false; startY = null; reset(); } });
  }
  window.attachSheetSwipe = attachSheetSwipe; // (the Overview calendar's day window, the Employees page's incident report)

  document.querySelectorAll('#profileDropdown a[href="/employee-profile.html"]').forEach(link => {
    link.addEventListener('click', event => {
      event.preventDefault();
      profileDropdown?.setAttribute('hidden', '');
      profileMenuToggle?.setAttribute('aria-expanded', 'false');
      const dialog = document.createElement('dialog');
      dialog.className = 'leave-request-dialog photo-settings-dialog';
      dialog.setAttribute('aria-labelledby', 'photoSettingsTitle');
      dialog.innerHTML = '<div class="leave-dialog-head"><div><small>YOUR ACCOUNT</small><h3 id="photoSettingsTitle">Change profile picture</h3></div><button type="button" class="leave-dialog-close" aria-label="Close">×</button></div><div class="photo-settings-body"><div class="photo-settings-preview"><span>Your photo</span><img alt="Profile picture preview" hidden></div><p>Choose a photo that helps your team recognize you.</p><label class="photo-settings-picker">Choose photo<input type="file" accept="image/jpeg,image/png,image/webp"></label><small>JPG, PNG, or WebP · Up to 5 MB</small><p class="photo-settings-status" role="status" aria-live="polite"></p></div><div class="leave-dialog-footer"><button type="button" class="photo-settings-save" disabled>Save picture</button></div>';
      const preview = dialog.querySelector('img');
      const placeholder = dialog.querySelector('.photo-settings-preview span');
      const status = dialog.querySelector('.photo-settings-status');
      const save = dialog.querySelector('.photo-settings-save');
      const input = dialog.querySelector('input');
      let photo = '', saving = false, selection = 0;
      const editor = document.createElement('div');
      editor.className = 'photo-crop-editor'; editor.hidden = true;
      editor.innerHTML = '<canvas width="512" height="512" tabindex="0" aria-label="Position your photo. Drag or use arrow keys to move."></canvas><p>Drag to position · Use arrow keys for fine adjustments</p><label>Zoom<input type="range" min="1" max="3" step="0.01" value="1" aria-label="Photo zoom"></label><button type="button">Reset crop</button>';
      const cropDialog = document.createElement('dialog');
      cropDialog.className = 'leave-request-dialog photo-crop-dialog';
      cropDialog.setAttribute('aria-labelledby', 'photoCropTitle');
      cropDialog.innerHTML = '<div class="leave-dialog-head"><div><small>PROFILE PHOTO</small><h3 id="photoCropTitle">Crop and position</h3></div><button type="button" class="leave-dialog-close" aria-label="Cancel crop">×</button></div><div class="crop-editor-host"></div><div class="leave-dialog-footer"><button type="button" class="crop-cancel">Cancel</button><button type="button" class="crop-apply">Apply crop</button></div>';
      cropDialog.querySelector('.crop-editor-host').append(editor);
      function animatePhotoClose(target) {
        if (!target.open || target.dataset.closing) return;
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { target.close(); return; }
        target.dataset.closing = 'true';
        const animation = target.animate([
          { opacity: 1, transform: 'translateY(0) scale(1)' },
          { opacity: 0, transform: 'translateY(10px) scale(.97)' }
        ], { duration: 180, easing: 'ease-in', fill: 'forwards' });
        const finish = () => {
          if (target.open) target.close();
          animation.cancel(); delete target.dataset.closing;
        };
        animation.finished.catch(() => {}).then(finish);
        // Safety net: never leave the dialog stuck open if the animation stalls.
        setTimeout(finish, 400);
      }
      cropDialog.addEventListener('cancel', e => { e.preventDefault(); animatePhotoClose(cropDialog); });
      cropDialog.querySelector('.leave-dialog-close').onclick = () => animatePhotoClose(cropDialog);
      cropDialog.querySelector('.crop-cancel').onclick = () => animatePhotoClose(cropDialog);
      cropDialog.addEventListener('close', () => {
        drag = null; input.value = ''; save.disabled = !photo;
        status.textContent = photo ? 'Your picture is ready to save.' : '';
        if (dialog.open) input.focus();
      });
      cropDialog.querySelector('.crop-apply').onclick = () => {
        if (cropDialog.dataset.closing) return;
        drawCrop(); photo = canvas.toDataURL('image/png'); showPhoto(photo);
        cropDialog.addEventListener('close', () => {
          if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            preview.animate([{ opacity: .4, transform: 'scale(.9)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 240, easing: 'ease-out' });
          }
        }, { once: true });
        animatePhotoClose(cropDialog);
      };
      const canvas = editor.querySelector('canvas'), context = canvas.getContext('2d');
      const zoom = editor.querySelector('input');
      let source = null, offsetX = 0, offsetY = 0, drag = null;
      function drawCrop() {
        if (!source) return;
        const scale = Math.max(512 / source.width, 512 / source.height) * Number(zoom.value);
        const w = source.width * scale, h = source.height * scale;
        offsetX = Math.max(-(w - 512) / 2, Math.min((w - 512) / 2, offsetX));
        offsetY = Math.max(-(h - 512) / 2, Math.min((h - 512) / 2, offsetY));
        context.clearRect(0, 0, 512, 512);
        context.drawImage(source, (512-w)/2+offsetX, (512-h)/2+offsetY, w, h);
      }
      zoom.addEventListener('input', drawCrop);
      editor.querySelector('button').onclick = () => { zoom.value = '1'; offsetX = offsetY = 0; drawCrop(); };
      canvas.addEventListener('pointerdown', e => { if (saving || !source) return; drag = { x:e.clientX, y:e.clientY }; canvas.setPointerCapture(e.pointerId); });
      canvas.addEventListener('pointermove', e => {
        if (!drag || saving) return;
        const ratio = 512 / canvas.getBoundingClientRect().width;
        offsetX += (e.clientX-drag.x)*ratio; offsetY += (e.clientY-drag.y)*ratio;
        drag = { x:e.clientX, y:e.clientY }; drawCrop();
      });
      ['pointerup','pointercancel','lostpointercapture'].forEach(type => canvas.addEventListener(type, () => { drag = null; }));
      canvas.addEventListener('keydown', e => {
        if (saving || !source || !['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)) return;
        e.preventDefault(); const delta = e.shiftKey ? 20 : 4;
        offsetX += e.key === 'ArrowLeft' ? -delta : e.key === 'ArrowRight' ? delta : 0;
        offsetY += e.key === 'ArrowUp' ? -delta : e.key === 'ArrowDown' ? delta : 0; drawCrop();
      });

      function showPhoto(value) { preview.src = value; preview.hidden = false; placeholder.hidden = true; }
      if (window.currentUser?.profile_image) showPhoto(window.currentUser.profile_image);
      function close() { if (!saving) animatePhotoClose(dialog); }
      dialog.querySelector('.leave-dialog-close').onclick = close;

      // The swipe animates the sheet itself, so close straight away (no exit animation to wait on).
      const closeNow = (target) => { delete target.dataset.closing; if (target.open) target.close(); };
      attachSheetSwipe(dialog, () => { if (!saving) closeNow(dialog); }, { blocked: () => saving });
      attachSheetSwipe(cropDialog, () => closeNow(cropDialog));
      dialog.addEventListener('cancel', e => { e.preventDefault(); close(); });
      dialog.addEventListener('close', () => { if (cropDialog.open) cropDialog.close(); cropDialog.remove(); dialog.remove(); profileMenuToggle?.focus(); });
      input.addEventListener('change', () => {
        const file = input.files[0];
        if (!file) return;
        const version = ++selection;
        save.disabled = !photo;
        if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) { status.textContent = 'Choose a JPG, PNG, or WebP image under 5 MB.'; return; }
        const reader = new FileReader();
        reader.onload = () => {
          const loaded = new Image();
          loaded.onload = () => {
            if (version !== selection || !dialog.open) return;
            source = loaded; offsetX = offsetY = 0; zoom.value = '1';
            editor.hidden = false;
            if (!cropDialog.isConnected) document.body.append(cropDialog);
            cropDialog.showModal(); drawCrop(); canvas.focus();
          };
          loaded.onerror = () => { if (version === selection) status.textContent = 'This image could not be opened. Choose another photo.'; };
          loaded.src = reader.result;
        };
        reader.onerror = () => { status.textContent = 'Unable to read this file. Please choose another photo.'; };
        reader.readAsDataURL(file);
      });
      save.onclick = async () => {
        if (!photo || saving) return;
        if (dialog.dataset.closing) return;
        saving = true; save.disabled = true; save.classList.add('is-saving'); save.textContent = 'Saving…'; input.disabled = true; zoom.disabled = true; editor.querySelector('button').disabled = true; status.textContent = 'Saving your picture…';
        try {
          const saved = await fetchJson('/api/profile/' + employeeId, { method: 'PUT', body: JSON.stringify({ profileImage: photo }) });
          // The server keeps the picture as a file and answers with its link
          const savedPhoto = saved?.profileImage || photo;
          const updated = { ...(window.currentUser || storedUserIdentity), profile_image: savedPhoto };
          window.currentUser = updated; persistCurrentUser(updated); renderProfileAvatar(updated);
          if (profileImagePreview) { profileImagePreview.src = photo; profileImagePreview.style.display = 'block'; }
          if (profileImageData) profileImageData.value = savedPhoto;
          save.classList.remove('is-saving'); save.classList.add('is-saved'); save.textContent = '✓ Saved';
          status.textContent = 'Profile picture updated.';
          await new Promise(resolve => setTimeout(resolve, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 450));
          animatePhotoClose(dialog);
        } catch (error) { status.textContent = error.message || 'Unable to save. Please try again.'; }
        finally {
          saving = false; save.classList.remove('is-saving');
          if (!dialog.dataset.closing && dialog.open) { save.disabled = false; save.textContent = 'Save picture'; input.disabled = false; zoom.disabled = false; editor.querySelector('button').disabled = false; }
        }
      };
      document.body.append(dialog); dialog.showModal();
    });
  });

  if (profileUploadBtn && profileImageInput) {
    profileUploadBtn.addEventListener('click', () => profileImageInput.click());
    profileImageInput.addEventListener('change', (event) => {
      const file = event.target.files[0];
      if (!file) return;
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) { setMessage(profileMessage, 'Choose a JPG, PNG, or WebP image under 5 MB.'); return; }
      const reader = new FileReader();
      reader.onload = () => {
        profileImageData.value = reader.result;
        if (profileImagePreview) {
          profileImagePreview.src = reader.result;
          profileImagePreview.style.display = 'block';
        }
      };
      reader.readAsDataURL(file);
    });
  }

  if (profileForm) {
    profileForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const profilePayload = { profileImage: profileImageData.value };
        const result = await fetchJson(`/api/profile/${employeeId}`, {
          method: 'PUT',
          body: JSON.stringify(profilePayload)
        });
        const updatedUser = {
          ...(window.currentUser || storedUserIdentity || {}),






          profile_image: result?.profileImage || profilePayload.profileImage
        };
        persistCurrentUser(updatedUser);
        window.currentUser = updatedUser;
        renderProfileAvatar(updatedUser);
        setMessage(profileMessage, result.message || 'Profile saved');
        window.alert('Your profile picture has been updated.');
        window.location.href = updatedUser.role === 'admin' ? '/admin-dashboard.html' : '/employee-dashboard.html';
      } catch (error) {
        setMessage(profileMessage, 'Unable to save profile.');
      }
    });
  }

  const announcementPollEnableToggle = document.getElementById('announcementPollEnable');
  if (announcementPollEnableToggle) {
    const fields=document.getElementById('announcementPollFields');
    const add=document.createElement('button');add.type='button';add.className='poll-add-choice';add.textContent='+ Add poll';fields.append(add);
    const renumber=()=>{[...fields.querySelectorAll('.form-field')].forEach((row,i)=>{row.querySelector('span').textContent='Choice '+(i+1);});};
    add.onclick=()=>{const row=document.createElement('label');row.className='form-field poll-extra-choice';const label=document.createElement('span');const input=document.createElement('input');input.type='text';input.maxLength=60;input.placeholder='Enter a poll option';input.setAttribute('aria-label','Additional poll choice');const remove=document.createElement('button');remove.type='button';remove.className='poll-remove-choice';remove.textContent='Remove';remove.onclick=()=>{row.remove();renumber();add.focus();};row.append(label,input,remove);add.before(row);renumber();input.focus();};
    announcementForm.addEventListener('reset',()=>fields.querySelectorAll('.poll-extra-choice').forEach(row=>row.remove()));

    let pollCloseTimer;
    const clearPollClosing = () => {
      clearTimeout(pollCloseTimer);
      fields.classList.remove('poll-fields-closing');
      fields.inert = false;
    };
    announcementForm.addEventListener('reset', clearPollClosing);
    announcementPollEnableToggle.addEventListener('change', () => {
      clearPollClosing();
      if (announcementPollEnableToggle.checked) {
        fields.hidden = false;
      } else if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        fields.hidden = true;
      } else {
        fields.inert = true;
        fields.classList.add('poll-fields-closing');
        pollCloseTimer = setTimeout(() => {
          fields.hidden = true;
          clearPollClosing();
        }, 200);
      }
    });
  }

  // Several days (owner, 2026-11-12: "an option where I can put announcement for multiple days" - an ASEAN holiday, the
  // Christmas break): "Runs several days" shows the Last day - after the first day, 31 days at most in all; the
  // announcement then shows on each day of it (announcement-calendar.js). The server checks it again.
  const multiDayToggle = document.getElementById('announcementMultiDay'), daysFields = document.getElementById('announcementDaysFields'), endDateInput = document.getElementById('announcementEndDate');
  const dayAfter = (ymd, n) => new Date(Date.parse(ymd + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
  const fitEndDate = () => {
    const start = document.getElementById('announcementDate')?.value;
    if (!endDateInput || !start) return;
    endDateInput.min = dayAfter(start, 1); endDateInput.max = dayAfter(start, 30);
    if (endDateInput.value && (endDateInput.value < endDateInput.min || endDateInput.value > endDateInput.max)) endDateInput.value = '';
  };
  if (announcementForm && multiDayToggle && daysFields && endDateInput) {
    multiDayToggle.addEventListener('change', () => {
      daysFields.hidden = !multiDayToggle.checked; endDateInput.required = multiDayToggle.checked; fitEndDate();
      if (multiDayToggle.checked && !endDateInput.value) endDateInput.value = endDateInput.min || '';
      announcementForm.dispatchEvent(new Event('input'));
    });
    endDateInput.addEventListener('focus', fitEndDate);
    announcementForm.addEventListener('input', fitEndDate);
    window.addEventListener('compose-calendar-date', () => setTimeout(fitEndDate, 0));
    announcementForm.addEventListener('reset', () => { daysFields.hidden = true; endDateInput.required = false; endDateInput.min = endDateInput.max = ''; });
  }

  // Editing an announcement (owner, 2026-10-20: "admin can edit announcement"): the composer opens filled in and saves
  // the changes instead of publishing a new one. Its poll stays as it is once someone voted; its attachment stays unless
  // a new file replaces it or Remove takes it away. The dashboard has no composer: Edit there opens the Announcements
  // page (?edit=<id>). announcement-calendar.js reads the edit texts from composer.dataset (the phone's review step).
  const composeDialog = document.querySelector('.announcement-compose-dialog');
  const composer = composeDialog?.querySelector('.announcement-composer');
  let announcementEdit = null; // { id, attachment, removeAttachment, emptyDate }
  const editTexts = [
    ['.announcement-composer-heading h3', 'headingTitle', 'Edit announcement'],
    ['.announcement-composer-heading p', 'headingText', 'Change what everyone sees.'],
    ['.announcement-publish-footer span', null, 'Your changes show for everyone.'],
    ['.announcement-publish-footer button[type="submit"]', 'publishText', 'Save changes']
  ];
  const lockPoll = (on) => {
    const fields = document.getElementById('announcementPollFields'), toggle = document.getElementById('announcementPollEnable');
    if (!fields || !toggle) return;
    toggle.disabled = on;
    fields.querySelectorAll('input, button').forEach((el) => { el.disabled = on; });
    let note = composer.querySelector('.compose-poll-locked');
    if (on && !note) { note = document.createElement('p'); note.className = 'compose-poll-locked'; note.textContent = 'People have voted, so the poll can’t change.'; fields.before(note); }
    if (!on) note?.remove();
  };
  // the attachment it already has, with Remove (a new file chosen replaces it). A refused file's message (the box with
  // no name in it) stays: shown again at once, the current attachment hid why the file was not taken (2026-10-30).
  const showCurrentAttachment = () => {
    const box = document.getElementById('announcementAttachmentPreview');
    if (!box || !announcementEdit?.attachment || announcementEdit.removeAttachment || document.getElementById('announcementAttachment').files[0]) return;
    if (!box.hidden && !box.querySelector('strong') && box.textContent) return;
    const name = document.createElement('strong'); name.textContent = announcementEdit.attachment.name;
    const note = document.createElement('small'); note.textContent = 'Current attachment · choose a file to replace it';
    const remove = document.createElement('button'); remove.type = 'button'; remove.textContent = 'Remove attachment';
    remove.onclick = () => { announcementEdit.removeAttachment = true; box.replaceChildren(); box.hidden = true; };
    box.replaceChildren(name, note, remove); box.hidden = false;
  };
  const leaveEdit = () => {
    if (!announcementEdit) return;
    announcementEdit = null;
    editTexts.forEach(([selector, key]) => {
      const el = composer.querySelector(selector);
      if (el && el.dataset.text !== undefined) { el.textContent = el.dataset.text; delete el.dataset.text; }
      if (key) delete composer.dataset[key];
    });
    lockPoll(false);
    announcementForm.reset();
    const pollFields = document.getElementById('announcementPollFields');
    if (pollFields) pollFields.hidden = true;
  };
  const editAnnouncement = async (id) => {
    if (!announcementForm || !composer) { window.location.href = '/admin-announcements.html?edit=' + encodeURIComponent(id); return; }
    const [list, votes, attachment] = await Promise.all([
      fetchJson('/api/announcements'),
      fetchJson(`/api/announcements/${encodeURIComponent(id)}/votes`).catch(() => null),
      fetch(`/api/announcements/${encodeURIComponent(id)}/attachment?metadata=1`).then((r) => (r.ok ? r.json() : null)).catch(() => null)
    ]);
    const item = Array.isArray(list) ? list.find((a) => String(a.id) === String(id)) : null;
    if (!item) { showToast('This announcement no longer exists.', 'error'); return; }
    leaveEdit();
    announcementForm.reset();
    announcementEdit = { id: item.id, attachment, removeAttachment: false, emptyDate: null };
    announcementTitleInput.value = item.title || '';
    announcementContentInput.value = item.content || '';
    let choices = [];
    try { choices = item.poll_options ? JSON.parse(item.poll_options) : [item.poll_option_a, item.poll_option_b].filter(Boolean); } catch { choices = []; }
    const pollToggle = document.getElementById('announcementPollEnable');
    if (pollToggle && choices.length >= 2) {
      pollToggle.checked = true;
      document.getElementById('announcementPollFields').hidden = false;
      document.getElementById('announcementPollOptionA').value = choices[0];
      document.getElementById('announcementPollOptionB').value = choices[1];
      const add = document.querySelector('#announcementPollFields .poll-add-choice');
      choices.slice(2).forEach((choice) => { add.click(); const inputs = document.querySelectorAll('#announcementPollFields input'); inputs[inputs.length - 1].value = choice; });
      if (votes && votes.total > 0) lockPoll(true);
    }
    editTexts.forEach(([selector, key, text]) => {
      const el = composer.querySelector(selector);
      if (!el) return;
      el.dataset.text = el.textContent; el.textContent = text;
      if (key) composer.dataset[key] = text;
    });
    showCurrentAttachment();
    // (one over several days: the toggle on, its last day)
    if (item.event_end_date && multiDayToggle) { multiDayToggle.checked = true; daysFields.hidden = false; endDateInput.required = true; endDateInput.value = item.event_end_date; }
    // (one from before announcements had dates keeps none, unless the admin picks a day)
    const day = item.event_date || new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(item.created_at));
    if (!item.event_date) announcementEdit.emptyDate = day;
    // (editing: the post keeps its own day even when it is past; a new one can only be dated today or later)
    window.dispatchEvent(new CustomEvent('compose-calendar-date', { detail: { date: day, editing: true } }));
    announcementForm.dispatchEvent(new Event('input'));
  };
  if (announcementForm && composer) {
    composeDialog.addEventListener('close', leaveEdit);
    document.getElementById('announcementAttachment')?.addEventListener('change', () => setTimeout(showCurrentAttachment));
    const askedEdit = new URLSearchParams(window.location.search).get('edit');
    if (askedEdit && /^\d+$/.test(askedEdit)) {
      const params = new URLSearchParams(window.location.search); params.delete('edit');
      window.history.replaceState(null, '', window.location.pathname + (params.toString() ? '?' + params : ''));
      editAnnouncement(askedEdit);
    }
  }

  if (announcementForm) {
    announcementForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const publishButton = e.submitter || [...announcementForm.elements].find(element => element.type === 'submit');
      if (!publishButton || publishButton.disabled) return;
      publishButton.disabled=true;
      const publishLabel = publishButton.textContent;
      const editingId = announcementEdit?.id;
      let savedEdit = false;
      publishButton.textContent = editingId ? 'Saving…' : 'Publishing…';
      try {
        const pollEnable = document.getElementById('announcementPollEnable');
        const pollA = document.getElementById('announcementPollOptionA');
        const pollB = document.getElementById('announcementPollOptionB');
        if (pollEnable?.checked && (!pollA.value.trim() || !pollB.value.trim())) {
          throw new Error('Enter both poll choices, or turn off the poll toggle.');
        }
        if(pollEnable?.checked) {
          const choices=[...document.querySelectorAll('#announcementPollFields input')].map(el=>el.value.trim());
          if(choices.some(value=>!value))throw new Error('Fill in every poll choice or remove empty choices.');
          if(new Set(choices.map(value=>value.toLowerCase())).size!==choices.length)throw new Error('Each poll choice must be different.');
        }
        let attachment=null;
        const file=document.getElementById('announcementAttachment')?.files[0];
        if(file){
          const problem=announcementFileProblem(file);if(problem)throw new Error(problem);
          const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=reject;reader.readAsDataURL(file);});
          attachment={name:file.name,mime:file.type,data};
        }
        const eventDate = document.getElementById('announcementDate')?.value || null;
        const multiDay = !!document.getElementById('announcementMultiDay')?.checked, endDate = multiDay ? (document.getElementById('announcementEndDate')?.value || '') : '';
        if (multiDay && !endDate) throw new Error('Choose the last day, or untick "Runs several days".');
        if (multiDay && eventDate && endDate <= eventDate) throw new Error('The last day must be after the first day.');
        const result = await fetchJson(editingId ? `/api/announcements/${encodeURIComponent(editingId)}` : '/api/announcements', {
          method: editingId ? 'PUT' : 'POST',
          body: JSON.stringify({
            attachment,
            title: announcementTitleInput.value,
            content: announcementContentInput.value,
            event_date: editingId && announcementEdit.emptyDate === eventDate && !multiDay ? null : eventDate,
            event_end_date: multiDay && endDate ? endDate : null,
            poll_options: pollEnable?.checked ? [...document.querySelectorAll('#announcementPollFields input')].map(el=>el.value.trim()) : [],
            poll_option_a: pollEnable?.checked ? pollA.value.trim() : '',
            poll_option_b: pollEnable?.checked ? pollB.value.trim() : '',
            remove_attachment: !!(editingId && announcementEdit.removeAttachment && !attachment)
          })
        });
        if (!result.success) {
          if (result.__httpStatus === 403 && /developer account/i.test(result.message || '')) throw new Error(result.message); // (a developer account only views - developer.js)
          if (result.__httpStatus === 401 || result.__httpStatus === 403) {
            throw new Error(`Your admin session has expired (this can happen after the server restarts). Log out and sign back in, then try ${editingId ? 'saving' : 'publishing'} again.`);
          }
          throw new Error(result.message || (editingId ? 'Your changes were not saved.' : 'Unable to publish.'));
        }
        setMessage(announcementMessage, editingId ? 'Saved. Everyone sees the change.' : 'Published to all employees and administrators.');
        showToast(editingId ? 'Announcement updated.' : 'Announcement published successfully.', 'success');
        announcementForm.reset();
        const pollFields = document.getElementById('announcementPollFields');
        if (pollFields) pollFields.hidden = true;
        savedEdit = !!editingId;
        window.dispatchEvent(new Event('announcement-published'));
        refreshAllData();
      } catch (error) {
        const fallback = editingId ? 'Your changes were not saved.' : 'Unable to publish announcement.';
        setMessage(announcementMessage, error.message || fallback);
        showToast(error.message || fallback, 'error');
      } finally { publishButton.disabled=false; publishButton.textContent=publishLabel; if (savedEdit) leaveEdit(); }
    });
  }

  if (announcementList) {
    window.addEventListener('open-employee-announcement', (event) => {
      const item = event.detail;
      renderAnnouncementDetail({ ...item, createdAt:item.created_at, pollOptions:item.poll_options, pollOptionA:item.poll_option_a, pollOptionB:item.poll_option_b });
    });
    announcementList.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-id]');
      if (!button) return;

      const title = decodeURIComponent(button.getAttribute('data-title') || '');
      const content = decodeURIComponent(button.getAttribute('data-content') || '');
      const createdAt = button.getAttribute('data-created');
      const pollOptionA = decodeURIComponent(button.getAttribute('data-poll-a') || '');
      const pollOptionB = decodeURIComponent(button.getAttribute('data-poll-b') || '');

      renderAnnouncementDetail({
        id: button.getAttribute('data-id'),
        title,
        content,
        meta: 'Announcement',
        createdAt,
        pollOptions: JSON.parse(decodeURIComponent(button.getAttribute('data-poll-options') || '%5B%5D')),
        pollOptionA,
        pollOptionB
      });

      const params = new URLSearchParams(window.location.search);
      params.delete('message');
      const query = params.toString();
      const nextUrl = `${window.location.pathname}${query ? `?${query}` : ''}`;
      window.history.replaceState({}, '', nextUrl);
    });
  }


  if (adminAnnouncements || document.getElementById('announcementCalendar') || document.getElementById('overviewAnnouncements')) {
    const openAdminAnnouncement = async (event) => {
      const button = event.detail?.announcementButton || event.target.closest('button[data-id]');
      if (!button) return;

      const title = decodeURIComponent(button.getAttribute('data-title') || '');
      const content = decodeURIComponent(button.getAttribute('data-content') || '');
      const createdAt = button.getAttribute('data-created');
      const id = button.getAttribute('data-id');
      const pollOptionA = decodeURIComponent(button.getAttribute('data-poll-a') || '');
      const pollOptionB = decodeURIComponent(button.getAttribute('data-poll-b') || '');
      const hasPoll = !!(pollOptionA && pollOptionB);

      const dialog = document.createElement('dialog');
      dialog.className = 'leave-request-dialog admin-announcement-dialog';
      dialog.setAttribute('aria-labelledby', 'adminAnnouncementTitle');
      dialog.innerHTML = `
        <div class="leave-dialog-head">
          <div><small>ANNOUNCEMENT</small><h3 id="adminAnnouncementTitle">${escapeHtml(title)}</h3></div>
          <button type="button" class="leave-dialog-close" aria-label="Close">×</button>
        </div>
        <div class="leave-dialog-content admin-announcement-body">
          <div class="admin-announcement-meta">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/></svg>
            <span>Published ${createdAt ? new Date(createdAt).toLocaleString('en-US', { month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'on an unknown date'}</span>
          </div>
          <div class="admin-announcement-section">
            <h4>Message</h4>
            <p>${escapeHtml(content)}</p>
          </div>
          ${hasPoll ? `
          <div class="admin-announcement-section">
            <h4>Poll results</h4>
            <div id="adminAnnouncementPoll" class="admin-announcement-poll"><p class="admin-announcement-empty">Loading votes…</p></div>
          </div>
          ` : ''}
          <div class="admin-announcement-section">
            <h4 class="admin-announcement-ack-heading">Acknowledged</h4>
            <div id="adminAnnouncementAcks" class="admin-announcement-acks"><p class="admin-announcement-empty">Loading…</p></div>
          </div>
        </div>
        <div class="leave-dialog-footer admin-announcement-footer">
          <p class="admin-announcement-warning"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m10.3 4-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3l-8-14a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4m0 4h.01"/></svg><span>Deleting this announcement also removes its acknowledgements. This can't be undone.</span></p>
          <div class="admin-announcement-footer-actions">
            <p class="announcement-delete-feedback" role="status"></p>
            <button type="button" class="announcement-edit">Edit announcement</button>
            <button type="button" class="announcement-delete">Delete announcement</button>
          </div>
        </div>
      `;
      document.body.append(dialog);

      const announcementBody = dialog.querySelector('.admin-announcement-body');
      addAnnouncementAttachment(announcementBody,id);
      const replySection = dialog.querySelector('#adminAnnouncementAcks').closest('.admin-announcement-section');
      const mainColumn = document.createElement('div');
      mainColumn.className = 'announcement-main-column';
      [...announcementBody.children].filter(child => child !== replySection).forEach(child => mainColumn.append(child));
      replySection.classList.add('announcement-replies-column');
      announcementBody.classList.add('announcement-split-layout');
      announcementBody.replaceChildren(mainColumn, replySection);

      const closeDialog = () => {
        if (dialog.classList.contains('payslip-closing')) return;
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { dialog.close(); return; }
        dialog.classList.add('payslip-closing');
        const finish = () => { if (dialog.open) dialog.close(); };
        dialog.addEventListener('animationend', (e) => { if (e.target === dialog && e.animationName === 'payslipDialogExit') finish(); });
        setTimeout(finish, 260);
      };
      const announcementClose = dialog.querySelector('.leave-dialog-close');
      announcementClose.onclick = () => spinCloseButton(announcementClose, closeDialog);
      const deleteButton = dialog.querySelector('.announcement-delete');
      deleteButton.onclick = async () => {
        // A holiday move's announcement: deleting it also moves the holiday back (server.js, holidays.js; owner,
        // 2026-10-30), so the window says that, in a few words
        let moved = [];
        try {
          const post = (await fetchJson('/api/announcements')).find((a) => String(a.id) === String(id));
          const own = String((post && post.holiday_dates) || '').split(',').filter(Boolean);
          if (own.length) moved = ((await fetchJson('/api/holidays')).holidays || []).filter((h) => own.includes(h.moved_from));
        } catch { /* the plain window */ }
        const day = (ymd) => new Date(ymd + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
        const names = [...new Set(moved.map((h) => h.name))];
        const ask = moved.length
          ? { title: 'Delete and undo the move?', message: `${names.join(' and ')} ${names.length > 1 ? 'go' : 'goes'} back to ${moved.map((h) => day(h.moved_from)).join(' and ')}. Attendance and pay follow; employees get a short notice.`, confirmLabel: 'Delete and undo move' }
          : { title: 'Delete this announcement?', message: `“${title}” and who acknowledged it go for everyone. This can’t be undone.`, confirmLabel: 'Delete announcement' };
        if (!(await confirmDelete(ask))) return;
        deleteButton.disabled = true;
        const feedback = dialog.querySelector('.announcement-delete-feedback');
        feedback.textContent = 'Deleting…';
        try {
          const result = await fetchJson(`/api/announcements/${encodeURIComponent(id)}`, {method:'DELETE'});
          if (!result.success) throw new Error(result.message || 'Unable to delete announcement.');
          dialog.close();
          await loadAnnouncements();
          window.dispatchEvent(new Event('announcement-published'));
        } catch (error) { feedback.textContent = error.message; deleteButton.disabled = false; }
      };
      // Edit: this window closes and the composer opens filled in (above; the dashboard sends it to the Announcements page)
      dialog.querySelector('.announcement-edit').onclick = () => {
        dialog.addEventListener('close', () => editAnnouncement(id), { once: true });
        closeDialog();
      };
      dialog.addEventListener('cancel', (e) => { e.preventDefault(); closeDialog(); });
      dialog.addEventListener('close', () => dialog.remove());
      dialog.showModal();

      if (hasPoll) {
        const pollEl = dialog.querySelector('#adminAnnouncementPoll');
        try {
          const votes = await fetchJson(`/api/announcements/${id}/votes`);
          if (votes.__httpStatus >= 400) throw new Error(votes.message || 'Unable to load votes.');
          const total = votes.total || 0;
          const voters = Array.isArray(votes.voters) ? votes.voters : [];
          const rows = pollChoices({pollOptions:JSON.parse(decodeURIComponent(button.getAttribute('data-poll-options')||'%5B%5D')),pollOptionA,pollOptionB}).map((label,i)=>{const key=i===0?'a':i===1?'b':'option_'+i;return [key,label,votes.counts?.[key]||0];});
          pollEl.innerHTML = `
            <div class="admin-announcement-poll-total">${total} vote${total === 1 ? '' : 's'}</div>
            ${rows.map(([key, label, count]) => {
              const pct = total ? Math.round((count / total) * 100) : 0;
              const voterList = voters.filter((v) => v.choice === key);
              return `
                <div class="admin-announcement-poll-row">
                  <div class="admin-announcement-poll-label"><span>${escapeHtml(label)}</span><span>${count} · ${pct}%</span></div>
                  <div class="admin-announcement-poll-bar"><span style="width:${pct}%"></span></div>
                  ${voterList.length ? `<div class="admin-announcement-poll-voters">${voterList.map((v) => `
                    <span class="admin-announcement-poll-voter">
                      <span class="admin-announcement-poll-voter-avatar" aria-hidden="true">${v.profile_image ? `<img src="${escapeHtml(v.profile_image)}" alt="" data-initials="${escapeHtml(initials(v.employee_name))}" />` : escapeHtml(initials(v.employee_name))}</span>
                      ${escapeHtml(v.employee_name || 'Employee')}
                    </span>
                  `).join('')}</div>` : ''}
                </div>
              `;
            }).join('')}
          `;
        } catch (error) {
          pollEl.innerHTML = `<p class="admin-announcement-empty">${escapeHtml(error.message || 'Unable to load votes.')}</p>`;
        }
      }

      // Who acknowledged it (owner, 2026-10-21; the comments were here until then - acknowledgements.js): how many of the
      // employees acknowledged it as it reads now; who did (with when, newest first), who did before its last change
      // (they are asked again), who has not (and when they took theirs back, if they did); and Remind, for everyone who
      // has not. It follows changes while open.
      const acksEl = dialog.querySelector('#adminAnnouncementAcks'), acksHeading = acksEl.previousElementSibling;
      const whenOf = (value) => new Date(value).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
      const personChip = (p, note) => `<span class="admin-announcement-poll-voter"><span class="admin-announcement-poll-voter-avatar" aria-hidden="true">${p.profile_image ? `<img src="${escapeHtml(p.profile_image)}" alt="" data-initials="${escapeHtml(initials(p.name))}" />` : escapeHtml(initials(p.name))}</span>${escapeHtml(p.name || 'Employee')}${note ? `<small class="admin-announcement-ack-when">${escapeHtml(note)}</small>` : ''}</span>`;
      const ackGroup = (label, people, note, waiting) => (people.length ? `<h5 class="admin-announcement-ack-label">${label}</h5><div class="admin-announcement-poll-voters${waiting ? ' is-waiting' : ''}">${people.map((p) => personChip(p, note(p))).join('')}</div>` : '');
      const loadAcks = async () => {
        try {
          const result = await fetchJson(`/api/announcements/${encodeURIComponent(id)}/acknowledgements`);
          if (!result || result.__httpStatus >= 400 || !Array.isArray(result.acknowledged)) throw new Error((result && result.message) || 'Unable to load acknowledgements.');
          const done = result.acknowledged.length, total = result.total || 0, pct = total ? Math.round((done / total) * 100) : 0;
          const left = (result.earlier || []).length + result.waiting.length;
          // (a reminder can go once every 15 minutes - acknowledgements.js)
          const again = result.last_reminder ? new Date(new Date(result.last_reminder).getTime() + 15 * 60000) : null, wait = again && again > new Date();
          const clock = (value) => value.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
          acksHeading.dataset.count = String(done);
          acksEl.innerHTML = `
            <div class="admin-announcement-ack-summary"><strong>${done} of ${total}</strong> employee${total === 1 ? '' : 's'} acknowledged${result.changed_at ? `<span class="admin-announcement-ack-changed"> · changed ${escapeHtml(whenOf(result.changed_at))}</span>` : ''}</div>
            <div class="admin-announcement-poll-bar" role="progressbar" aria-label="Employees who acknowledged" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${done}"><span style="width:${pct}%"></span></div>
            ${ackGroup('Acknowledged', result.acknowledged, (p) => whenOf(p.acknowledged_at))}
            ${ackGroup('Acknowledged before the last change', result.earlier || [], (p) => whenOf(p.acknowledged_at), true)}
            ${ackGroup('Not yet', result.waiting, (p) => (p.withdrew_at ? 'withdrew ' + whenOf(p.withdrew_at) : ''), true)}
            <div class="admin-announcement-ack-remind">
              <button type="button" class="admin-announcement-ack-remind-button" data-ack-remind${left && !wait ? '' : ' disabled'}>${left ? `Remind the ${left} who haven’t` : 'Everyone has acknowledged'}</button>
              <span class="admin-announcement-ack-remind-note" role="status">${result.last_reminder ? `Last reminder sent ${escapeHtml(whenOf(result.last_reminder))}${wait && left ? ` · you can remind again at ${escapeHtml(clock(again))}` : ''}` : ''}</span>
            </div>`;
        } catch (error) {
          acksEl.innerHTML = `<p class="admin-announcement-empty">${escapeHtml(error.message || 'Unable to load acknowledgements.')}</p>`;
        }
      };
      // Remind: their bell shows "Reminder: acknowledgement required" until they do (once every 15 minutes at most)
      acksEl.addEventListener('click', async (event) => {
        const button = event.target.closest('[data-ack-remind]');
        if (!button) return;
        button.disabled = true;
        const result = await fetchJson(`/api/announcements/${encodeURIComponent(id)}/acknowledgement-reminder`, { method: 'POST' }).catch(() => null);
        if (!result || result.__httpStatus >= 400) {
          button.disabled = false;
          acksEl.querySelector('.admin-announcement-ack-remind-note').textContent = (result && result.message) || 'The reminder was not sent. Check your connection and try again.';
          return;
        }
        await loadAcks();
        const note = acksEl.querySelector('.admin-announcement-ack-remind-note');
        if (note) note.textContent = `${result.message} You can remind again in 15 minutes.`;
      });
      const followAcks = () => { if (dialog.open) loadAcks(); };
      window.addEventListener('hr-data-changed', followAcks);
      dialog.addEventListener('close', () => window.removeEventListener('hr-data-changed', followAcks));
      await loadAcks();
    };
    adminAnnouncements?.addEventListener('click', openAdminAnnouncement);
    window.addEventListener('open-calendar-announcement', openAdminAnnouncement);
  }

  if (announcementList || adminAnnouncements) {
    loadAnnouncements();
  }

  async function loadPayroll() {
    if (!payrollEmployee || !payrollSummary) return;

    try {
      const data = await fetchJson('/api/payroll');
      payrollData = data;
      payrollEmployee.innerHTML = data.map(employee => `<option value="${employee.id}">${employee.full_name} (${employee.employee_number || 'No number'})</option>`).join('');
      if (data.length > 0) {
        const selected = data[0];
        payrollEmployee.value = selected.id;
        salaryInput.value = selected.salary_per_day || 0;
        transportInput.value = selected.transport_allowance_per_day || 0;
        incentiveInput.value = selected.incentive_amount || 0;
        renderPayrollSummary(selected);
      }
    } catch (error) {
      payrollSummary.innerHTML = '<p>Unable to load payroll data.</p>';
    }
  }

  function renderPayrollSummary(employee) {
    if (!employee || !payrollSummary) return;
    payrollSummary.innerHTML = `
      <strong>${employee.full_name}</strong>
      <p>Days Worked: ${employee.daysWorked || 0}</p>
      <p>Days Absent: ${employee.daysAbsent || 0}</p>
      <p>Estimated Gross: ${Number(employee.gross || 0).toFixed(2)}</p>
    `;
  }

  if (payrollEmployee) {
    payrollEmployee.addEventListener('change', () => {
      const employee = payrollData.find(item => String(item.id) === payrollEmployee.value);
      if (employee) {
        salaryInput.value = employee.salary_per_day || 0;
        transportInput.value = employee.transport_allowance_per_day || 0;
        incentiveInput.value = employee.incentive_amount || 0;
        renderPayrollSummary(employee);
      }
    });
  }

  if (payrollForm) {
    payrollForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const employeeId = payrollEmployee.value;
      try {
        const result = await fetchJson(`/api/payroll/${employeeId}`, {
          method: 'PUT',
          body: JSON.stringify({
            salaryPerDay: salaryInput.value,
            transportAllowancePerDay: transportInput.value,
            incentiveAmount: incentiveInput.value
          })
        });
        setMessage(registerMessage, result.message || 'Payroll saved');
        refreshAllData();
      } catch (error) {
        setMessage(registerMessage, 'Unable to save payroll.');
      }
    });
  }

  refreshAllData();
  // (read again when something changed, when the page is looked at again, and once a minute while it is on screen -
  // it was every 5 seconds, also out of sight, until 2026-10-14; see announceDataChanged)
  if (!loginForm) {
    const refreshShown = () => { if (!document.hidden) refreshAllData(); };
    window.addEventListener('hr-data-changed', refreshShown);
    document.addEventListener('visibilitychange', refreshShown);
    setInterval(refreshShown, 60000);
  }
});

// Phones: the top bar tucks away while scrolling down and slides back as soon as the user scrolls up
// (like the Facebook app). It always shows near the top of the page and while a menu or sheet is open.
document.addEventListener('DOMContentLoaded', () => {
  if (!document.body.matches('.employee-mobile-header, .app-mobile-header')) return;
  const phone = window.matchMedia('(max-width: 700px)');
  const body = document.body;
  let lastY = Math.max(0, window.scrollY);
  let travel = 0; // distance scrolled in the current direction
  let ticking = false;
  const overlayOpen = () => body.classList.contains('notification-sheet-open')
    || document.querySelector('.app-shell.sidebar-open, dialog[open], .announcement-detail-overlay');
  const show = () => body.classList.remove('topbar-hidden');
  const update = () => {
    ticking = false;
    const y = Math.max(0, window.scrollY);
    const delta = y - lastY;
    lastY = y;
    body.classList.toggle('topbar-scrolled', phone.matches && y > 8);
    if (!phone.matches || y < 72 || overlayOpen()) { travel = 0; show(); return; }
    if (delta === 0) return;
    travel = Math.sign(delta) === Math.sign(travel) ? travel + delta : delta;
    if (travel > 14) body.classList.add('topbar-hidden');
    else if (travel < -10) show();
  };
  window.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  phone.addEventListener('change', update);
  // Anything that takes focus in the bar (keyboard users, the menu button) brings it back
  document.querySelector('.topbar')?.addEventListener('focusin', show);
});
