// Shared by the Attendance Overview and Attendance Calendar pages.
      const modal = document.getElementById('attendanceDetailModal');
      document.body.appendChild(modal);
      let attendanceClosing = false;
      let attendanceReturnFocus = null;
      let attendanceSourceStatus = null;
      let attendanceNavigating = false;
      let attendanceGestureClose = false;
      document.querySelectorAll('[data-attendance-status]').forEach(card => card.addEventListener('click', () => openStatusOverview(card.dataset.attendanceStatus)));
      const modalBody = document.getElementById('attendanceModalBody');
      const modalTitle = document.getElementById('attendanceModalTitle');
      const closeButton = document.getElementById('closeAttendanceModal');
      const monthChart = document.getElementById('monthChart');
      const monthSummary = document.getElementById('attendanceMonthSummary');
      const monthSelect = document.getElementById('attendanceMonthSelect');
      const prevMonthButton = document.getElementById('prevMonthButton');
      const nextMonthButton = document.getElementById('nextMonthButton');
      const attendanceDonutChart = document.getElementById('attendanceDonutChart');
      const attendanceDonutTotal = document.getElementById('attendanceDonutTotal');
      const attendanceBreakdown = document.getElementById('attendanceBreakdown');
      const attendanceCutoffLabel = document.getElementById('attendanceCutoffLabel');
      const attendanceCutoffSelect = document.getElementById('attendanceCutoffSelect');
      let accountCreatedDate = null;
      // First day the calendar shows: the hire date (falls back to account creation).
      let attendanceStartDate = null;
      function toManilaDay(value) {
        if (!value) return null;
        const text = String(value);
        if (/^\d{4}-\d{2}-\d{2}$/.test(text)) { const [y, m, d] = text.split('-').map(Number); return new Date(y, m - 1, d); }
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) return null;
        const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
        const part = type => Number(parts.find(p => p.type === type).value);
        return new Date(part('year'), part('month') - 1, part('day'));
      }
      let selectedCutoffView = 'first';

      function getStoredAttendanceEntries() {
        try {
          const raw = localStorage.getItem('hr-platform-attendance-entries');
          return raw ? JSON.parse(raw) : [];
        } catch {
          return [];
        }
      }

      function getDateKeyFromTimestamp(timestamp) {
        const date = new Date(timestamp);
        if (Number.isNaN(date.getTime())) return null;
        return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
      }

      function getEntryDateKey(entry) {
        return getDateKeyFromTimestamp(entry.timestamp || entry.createdAt || entry.created_at);
      }

      function createAbsentRawEntry(date, account) {
        const timestamp = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 21, 0, 0).toISOString();
        return {
          timestamp,
          attendance_type: 'Absent',
          attendanceType: 'Absent',
          employee_id: account.employeeId || account.employee_id || '1',
          employeeId: account.employeeId || account.employee_id || '1',
          full_name: account.employeeName || account.full_name || 'Employee',
          employeeName: account.employeeName || account.full_name || 'Employee',
          department: account.department || 'People Operations'
        };
      }

      function ensureAutoAbsentEntries(rawEntries, currentEmployeeId, account) {
        const localEntries = getStoredAttendanceEntries().filter((entry) => String(entry.employee_id ?? entry.employeeId ?? '') === String(currentEmployeeId));
        const allEntries = Array.isArray(rawEntries) ? [...rawEntries, ...localEntries] : [...localEntries];
        const existingDateKeys = new Set(allEntries.map(getEntryDateKey).filter(Boolean));

        const now = new Date();
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const startDate = new Date(today.getFullYear(), today.getMonth(), 1);
        const absentEntries = [];

        for (let cursor = new Date(startDate); cursor <= today; cursor.setDate(cursor.getDate() + 1)) {
          if (!isWorkday(cursor)) continue;
          if (!shouldAutoMarkAbsent(cursor)) continue;
          const dateKey = `${cursor.getFullYear()}-${cursor.getMonth() + 1}-${cursor.getDate()}`;
          if (existingDateKeys.has(dateKey)) continue;
          const absentEntry = createAbsentRawEntry(cursor, account);
          absentEntries.push(absentEntry);
          existingDateKeys.add(dateKey);
        }

        if (absentEntries.length > 0) {
          try {
            localStorage.setItem('hr-platform-attendance-entries', JSON.stringify([...getStoredAttendanceEntries(), ...absentEntries]));
            absentEntries.forEach((entry) => {
              window.dispatchEvent(new CustomEvent('attendance-entry-saved', { detail: entry }));
            });
          } catch {
            // ignore storage failures
          }
        }

        return [...rawEntries, ...localEntries, ...absentEntries];
      }

      function formatAttendanceTime(value) {
        if (!value) return '';
        const date = new Date(value);
        return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
      }

      function isLateTimeIn(timestamp) {
        if (!timestamp) return false;
        const date = new Date(timestamp);
        if (Number.isNaN(date.getTime())) return false;
        if (window.PhilippineHolidays && getHoliday(date)?.nonWorking) return false; // a day worked on a non-working holiday is never late (as in payroll)
        // after the grace period (work-schedule.js, by date: from 08:11 since Sep 28, 2026; from 08:06 before)
        return WorkSchedule.isLate(WorkSchedule.localYmd(date), date.getHours(), date.getMinutes());
      }

      const OVERRIDE_STATUS_MAP = { present: 'present', late: 'late', 'half day': 'halfday', undertime: 'undertime', absent: 'absent' };
      function getOverrideStatus(attendanceType) {
        return OVERRIDE_STATUS_MAP[String(attendanceType || '').toLowerCase()] || null;
      }

      const dataImageRegex = /^data:image\/(png|jpeg|jpg|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$/i;
      const base64StringRegex = /^[A-Za-z0-9+/]+={0,2}$/;

      function isLocalImagePath(value) {
        return typeof value === 'string' && /^(\/|\.\/|\.\.\/)[^\s]+$/i.test(value);
      }

      function padBase64String(base64) {
        const trimmed = base64.replace(/\s+/g, '');
        const remainder = trimmed.length % 4;
        if (remainder === 0) return trimmed;
        if (remainder === 1) return ''; // invalid base64 length
        return trimmed + '='.repeat(4 - remainder);
      }

      function normalizePhotoValue(value) {
        if (typeof value !== 'string' || !value.trim()) return '';
        const normalized = value.trim();
        if (isLocalImagePath(normalized)) {
          return normalized;
        }
        if (dataImageRegex.test(normalized)) {
          return normalized;
        }
        if (/^https?:\/\//i.test(normalized)) {
          return normalized;
        }

        const prefixMatch = normalized.match(/^data:image\/([a-zA-Z0-9.+-]+);base64,/i);
        const mimeType = prefixMatch ? `image/${prefixMatch[1].toLowerCase()}` : 'image/png';
        const maybeBase64 = prefixMatch ? normalized.slice(prefixMatch[0].length) : normalized;
        const paddedBase64 = padBase64String(maybeBase64);
        if (!paddedBase64 || !base64StringRegex.test(paddedBase64)) {
          return '';
        }

        return `data:${mimeType};base64,${paddedBase64}`;
      }

      let currentImageObjectUrls = [];

      function revokeImageObjectUrls() {
        currentImageObjectUrls.forEach((url) => {
          try {
            URL.revokeObjectURL(url);
          } catch {
            // ignore invalid URLs
          }
        });
        currentImageObjectUrls = [];
      }

      function createImageSrc(value) {
        const normalized = normalizePhotoValue(value);
        return normalized || '';
      }

      function normalizeAttendanceEntries(rawEntries) {
        const entries = Array.isArray(rawEntries) ? rawEntries : [];
        return entries
          .filter((entry) => entry && (entry.timestamp || entry.createdAt || entry.created_at))
          .map((entry) => {
            const timestamp = entry.timestamp || entry.createdAt || entry.created_at;
            const date = new Date(timestamp);
            const monthKey = date.toLocaleDateString('en-US', { month: 'short' });
            const day = String(date.getDate()).padStart(2, '0');
            const monthLabel = date.toLocaleDateString('en-US', { month: 'long' });
            const year = date.getFullYear();
            const type = entry.attendance_type || entry.attendanceType || entry.type || 'Time In';
            const photoValue = normalizePhotoValue(entry.imageData || entry.image_data || entry.image_path || entry.photo || entry.image || '');
            const employeeName = entry.full_name || entry.employeeName || entry.employee_name || entry.name || 'Employee';
            const employeeId = entry.employee_id || entry.employeeId || entry.id || '1';
            const department = entry.department || entry.dept || (entry.role === 'admin' ? 'Administration' : 'People Operations');
            return {
              timestamp,
              sortTimestamp: new Date(timestamp).getTime() || 0,
              monthKey,
              monthLabel,
              day,
              year,
              attendanceType: type,
              notes: entry.notes || '',
              imageData: photoValue,
              photo: photoValue,
              time: formatAttendanceTime(timestamp),
              // a time HR adjusted (attendance-adjust.js): when, why, who, and the time that was recorded (0 = HR added it)
              adjust: entry.adjusted_by ? { at: entry.adjusted_at || '', reason: entry.adjust_reason || '', by: entry.adjusted_by_name || '', recordedAt: entry.original_timestamp ? new Date(entry.original_timestamp).getTime() || 0 : 0 } : null,
              employeeName,
              employeeId,
              department
            };
          })
          .sort((a, b) => a.sortTimestamp - b.sortTimestamp);
      }

      // HR's adjustment of a day's Time In / Time Out (owner's choices, 2026-10-08): the day shows "Adjusted by HR" and
      // its details say what was recorded and why it was changed. Every punch of that kind is adjusted together; the
      // recorded time shown is the one that counted — the first Time In, the last Time Out.
      function mergeAdjust(current, next, kind) {
        if (!next) return current || null;
        if (!current) return next;
        const recorded = [current.recordedAt, next.recordedAt].filter(Boolean);
        return { ...current, recordedAt: recorded.length ? (kind === 'in' ? Math.min(...recorded) : Math.max(...recorded)) : 0 };
      }
      // who adjusted it, by name (owner, 2026-11-11: "adjusted by HR? that should be name whoever admin ... adjusted that");
      // an adjustment saved without a name says "your admin"
      const adjusterOf = (adjust) => String(adjust && adjust.by || '').trim() || 'your admin';
      const adjusterFirst = (record) => {
        const name = String((record.timeInAdjust && record.timeInAdjust.by) || (record.timeOutAdjust && record.timeOutAdjust.by) || '').trim().split(/\s+/)[0] || '';
        return name.length > 2 && name === name.toUpperCase() ? name.charAt(0) + name.slice(1).toLowerCase() : name || 'admin';
      };
      const adjustLine = (adjust) => (adjust.recordedAt ? `You recorded ${formatAttendanceTime(adjust.recordedAt)}` : `None was recorded: ${adjusterOf(adjust)} added it`) + (adjust.reason ? ` · Reason: ${adjust.reason}` : '');
      const isAdjusted = (record) => !!record && !!(record.timeInAdjust || record.timeOutAdjust);

      function buildDayRecord(entry) {
        const monthKey = entry.monthKey;
        const dayText = String(entry.day).padStart(2, '0');
        const dateLabel = `${monthKey} ${dayText}`;
        const overrideStatus = getOverrideStatus(entry.attendanceType);
        const isAbsentEntry = !overrideStatus && String(entry.attendanceType || '').toLowerCase().includes('absent');
        const isLateEntry = entry.attendanceType === 'Time In' && isLateTimeIn(entry.timestamp);
        const photoValue = entry.photo || entry.image_path || entry.imageData || entry.image || '';
        const employeeName = entry.employeeName || entry.full_name || entry.employee_name || entry.name || 'Employee';
        const employeeId = entry.employeeId || entry.employee_id || entry.id || '1';
        const department = entry.department || entry.dept || (entry.role === 'admin' ? 'Administration' : 'People Operations');
        const record = {
          date: dateLabel,
          recordKey: `${entry.year}-${entry.monthKey}-${entry.day}`,
          status: overrideStatus || (isAbsentEntry ? 'absent' : (isLateEntry ? 'late' : 'present')),
          isOverride: !!overrideStatus,
          timeIn: '',
          timeOut: '',
          photo: '',
          timeInPhoto: '',
          timeOutPhoto: '',
          timeInTimestamp: 0,
          timeOutTimestamp: 0,
          employeeName,
          employeeId,
          department
        };

        if (entry.attendanceType === 'Time In') {
          record.timeIn = entry.time;
          record.timeInPhoto = photoValue;
          record.timeInTimestamp = new Date(entry.timestamp).getTime() || 0;
          record.timeInAdjust = entry.adjust || null;
          record.photo = photoValue;
        } else if (entry.attendanceType === 'Time Out') {
          record.timeOut = entry.time;
          record.timeOutPhoto = photoValue;
          record.timeOutTimestamp = new Date(entry.timestamp).getTime() || 0;
          record.timeOutAdjust = entry.adjust || null;
          record.photo = photoValue;
        }

        return record;
      }

      function createAbsentRecord(date, employeeName, employeeId, department) {
        const monthKey = date.toLocaleDateString('en-US', { month: 'short' });
        const day = String(date.getDate()).padStart(2, '0');
        return {
          date: `${monthKey} ${day}`,
          recordKey: `${date.getFullYear()}-${monthKey}-${day}`,
          status: 'absent',
          timeIn: '',
          timeOut: '',
          photo: '',
          timeInPhoto: '',
          timeOutPhoto: '',
          employeeName,
          employeeId,
          department
        };
      }

      function getHoliday(date) {
        const key = [date.getFullYear(), String(date.getMonth()+1).padStart(2,'0'), String(date.getDate()).padStart(2,'0')].join('-');
        return window.PhilippineHolidays[key] || null;
      }
      // A Saturday paid without work (Sep 28 - Dec 5, 2026; work-schedule.js, payroll the same): always in full - an absence
      // on its Monday or Friday changes nothing since 2026-12-09. false for one before your start date.
      const paidSaturday = (date) => WorkSchedule.isPaidRestDay(WorkSchedule.localYmd(date)) && !(attendanceStartDate && date < attendanceStartDate);
      // its words: on the calendar "Paid" (the tip "Saturday paid in full: a rest day"), in its day window and its phone list
      // row "Paid · Rest day" (kind rest: the day windows' Saturday card - attendance-day-web.js, attendance-day-phone.js)
      const SAT_PAID = { kind: 'rest', label: 'Paid', cls: 'is-sat-rest', title: 'Saturday paid in full: a rest day', text: 'Paid · Rest day' };
      function shouldAutoMarkAbsent(date) {
        if (getHoliday(date)?.nonWorking) return false;
        const now = new Date();
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        if (!accountCreatedDate || date < accountCreatedDate || date > today) return false;
        if (!isWorkday(date)) return false;
        if (date < today) return true;
        // today: once the shift is over - from 6:00 PM (owner's rule, 2026-10-12: "if the employee is not timed in after
        // 6pm it will be automatically absent that day"; before, only once the day was over), as on HR's side and in payroll
        return todayShiftIsOver();
      }
      // (work-schedule.js: the shift ends at 6:00 PM; a day whose rule has no shift end is over only at midnight)
      function todayShiftIsOver() {
        const now = new Date(), end = WorkSchedule.shiftEnd(WorkSchedule.localYmd(now));
        if (!end) return false;
        const [hour, minute] = end.split(':').map(Number);
        return now.getHours() * 60 + now.getMinutes() >= hour * 60 + minute;
      }

      // A day as the calendar shows it (status, Time In / Out), read by "This week" on the Time In / Out tab
      // (attendance-time-web.js); ready once the days are loaded, and 'attendance-days-ready' each time they are.
      const attendanceDays = window.attendanceDays = {
        ready: false,
        record(date) {
          const view = monthViews.find((item) => item.label === date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }));
          const label = date.toLocaleDateString('en-US', { month: 'short' }) + ' ' + String(date.getDate()).padStart(2, '0');
          const found = view && view.records.find((entry) => entry.date === label);
          return found ? { ...found } : null;
        }
      };

      function hydrateMonthViewsFromEntries(rawEntries, approvedLeaves = []) {
        const normalizedEntries = normalizeAttendanceEntries(rawEntries).filter(entry => !attendanceStartDate || new Date(entry.timestamp) >= attendanceStartDate);
        const byDate = new Map();

        normalizedEntries.forEach((entry) => {
          const dayKey = `${entry.year}-${entry.monthKey}-${entry.day}`;
          const photoValue = entry.photo || entry.image_path || entry.imageData || entry.image || '';
          if (!byDate.has(dayKey)) {
            byDate.set(dayKey, buildDayRecord(entry));
          } else {
            const record = byDate.get(dayKey);
            const entryOverrideStatus = getOverrideStatus(entry.attendanceType);
            if (entry.attendanceType === 'Time In') {
              const entryTime = new Date(entry.timestamp).getTime();
              record.timeInAdjust = mergeAdjust(record.timeInAdjust, entry.adjust, 'in');
              // The day's FIRST time in is the one that counts, as on HR's Employees module and in payroll (owner,
              // 2026-10-12: "the time is not the same on the admin employee module"): a second Time In later in the day
              // changes neither the time shown nor on time / late.
              if (!record.timeInTimestamp || entryTime < record.timeInTimestamp) {
                record.timeIn = entry.time;
                record.timeInPhoto = photoValue || record.timeInPhoto || '';
                record.timeInTimestamp = entryTime;
                if (!record.isOverride && (!record.status || record.status === 'late' || record.status === 'present')) {
                  record.status = isLateTimeIn(entry.timestamp) ? 'late' : 'present';
                }
              }
              record.photo = record.photo || photoValue || '';
            } else if (entry.attendanceType === 'Time Out') {
              const entryTime = new Date(entry.timestamp).getTime();
              record.timeOutAdjust = mergeAdjust(record.timeOutAdjust, entry.adjust, 'out');
              if (!record.timeOutTimestamp || entryTime > record.timeOutTimestamp) {
                record.timeOut = entry.time;
                record.timeOutPhoto = photoValue || record.timeOutPhoto || '';
                record.timeOutTimestamp = entryTime;
              }
              record.photo = record.photo || photoValue || '';
            } else if (entryOverrideStatus) {
              record.status = entryOverrideStatus;
              record.isOverride = true;
            } else if (!record.isOverride && String(entry.attendanceType || '').toLowerCase().includes('absent')) {
              record.status = 'absent';
            }
            record.employeeName = record.employeeName || entry.employeeName || entry.full_name || entry.employee_name || entry.name || 'Employee';
            record.employeeId = record.employeeId || entry.employeeId || entry.employee_id || entry.id || '1';
            record.department = record.department || entry.department || entry.dept || (entry.role === 'admin' ? 'Administration' : 'People Operations');
          }
        });

        const account = typeof getAccountEmployeeDetails === 'function' ? getAccountEmployeeDetails() : {};
        const defaultEmployeeName = account.employeeName || account.full_name || 'Employee';
        const defaultEmployeeId = account.employeeId || account.employee_id || '1';
        const defaultDepartment = account.department || 'People Operations';

        monthViews.forEach((view) => {
          const labelParts = view.label.split(' ');
          const viewYear = Number(labelParts[1]);
          const monthIndex = new Date(`${view.key} 1, ${viewYear}`).getMonth();
          const recordsForView = Array.from(byDate.values())
            .filter((record) => {
              const [monthKey, dayText] = record.date.split(' ');
              const entryDate = new Date(viewYear, new Date(`${monthKey} 1, ${viewYear}`).getMonth(), Number(dayText));
              return record.recordKey === `${viewYear}-${monthKey}-${dayText}` && entryDate.getFullYear() === viewYear && entryDate.toLocaleDateString('en-US', { month: 'short' }) === view.key;
            })
            .map((record) => ({ ...record }));

          // Apply approved leave only to eligible workdays belonging to this employee.
          for (let day = 1; day <= view.daysInMonth; day++) {
            const date = new Date(viewYear, monthIndex, day);
            if ((attendanceStartDate && date < attendanceStartDate) || !isWorkday(date)) continue;
            const leave = approvedLeaves.find(item => {
              const start = toManilaDay(item.start_date), end = toManilaDay(item.end_date || item.start_date);
              return start && end && date >= start && date <= end;
            });
            if (!leave) continue;
            const label = view.key + ' ' + String(day).padStart(2, '0');
            const existing = recordsForView.find(record => record.date === label);
            const status = String(leave.leave_type).toLowerCase() === 'half day' ? 'halfday' : 'leave';
            // (a Leave Without Pay day says so - owner 2026-11-09, of a Leave Without Pay day that read "On Leave": "can you make it like a leave without pay on it")
            const unpaidLeave = /^leave without pay$/i.test(String(leave.leave_type || '').trim());
            if (existing) {
              if (!existing.isOverride) { existing.status = status; existing.unpaidLeave = unpaidLeave; existing.leaveType = leave.leave_type || ''; } // approved leave wins over a time in (as in payroll); the admin's status still wins
            } else {
              recordsForView.push({...createAbsentRecord(date, defaultEmployeeName, defaultEmployeeId, defaultDepartment), status, unpaidLeave, leaveType: leave.leave_type || ''});
            }
          }
          // A non-working holiday on an office day reads Present with nothing to do, up to today (owner 2026-11-03: "when it is
          // holiday all employee will be automatically present"), as on the admin's side. Only shown: nothing is saved, so
          // payroll still pays it as a holiday.
          for (let day = 1; day <= view.daysInMonth; day++) {
            const date = new Date(viewYear, monthIndex, day), holiday = getHoliday(date);
            if (!holiday?.nonWorking || date > new Date() || (attendanceStartDate && date < attendanceStartDate) || !isWorkday(date)) continue;
            if (recordsForView.some((record) => record.date === `${view.key} ${String(day).padStart(2, '0')}`)) continue;
            recordsForView.push({ ...createAbsentRecord(date, defaultEmployeeName, defaultEmployeeId, defaultDepartment), status: 'present', holidayPresent: holiday.name });
          }
          const existingDates = new Set(recordsForView.map((record) => record.date));
          for (let dayNumber = 1; dayNumber <= view.daysInMonth; dayNumber += 1) {
            const entryDate = new Date(viewYear, monthIndex, dayNumber);
            const dateLabel = `${view.key} ${String(dayNumber).padStart(2, '0')}`;
            if (!existingDates.has(dateLabel) && shouldAutoMarkAbsent(entryDate)) {
              recordsForView.push(createAbsentRecord(entryDate, defaultEmployeeName, defaultEmployeeId, defaultDepartment));
            }
          }

          view.records = recordsForView;
        });
        attendanceDays.ready = true;
        document.dispatchEvent(new CustomEvent('attendance-days-ready'));
      }

      // Switching Overview / Calendar / Time In / Out opens a new page, so the last attendance data is kept
      // for this browser session: the next tab draws it immediately, then refreshes it quietly in the background.
      const ATTENDANCE_CACHE_PREFIX = 'hr-attendance-cache:';
      const readAttendanceCache = (employeeId) => {
        try { return JSON.parse(sessionStorage.getItem(ATTENDANCE_CACHE_PREFIX + employeeId) || 'null'); } catch { return null; }
      };
      const writeAttendanceCache = (employeeId, payload) => {
        try { sessionStorage.setItem(ATTENDANCE_CACHE_PREFIX + employeeId, JSON.stringify(payload)); } catch {}
      };

      // Build the month views from one payload ({ profile, history, approvedLeaves }) and draw them.
      function applyAttendancePayload(payload) {
        const { profile, history, approvedLeaves } = payload;
        if (Array.isArray(payload.overtime)) overtimeDecisions = new Map(payload.overtime.map((row) => [row.date, row]));
        const created = new Date(profile.created_at);
        if (Number.isNaN(created.getTime())) throw new Error('Account creation date unavailable');
        const parts = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Manila',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(created);
        const value = type => Number(parts.find(part => part.type === type).value);
        accountCreatedDate = new Date(value('year'), value('month') - 1, value('day'));
        attendanceStartDate = toManilaDay(profile.date_hired) || accountCreatedDate;
        if (attendanceStartDate > accountCreatedDate && attendanceStartDate > new Date()) attendanceStartDate = accountCreatedDate;
        const selectedLabel = monthViews[currentMonthIndex]?.label;
        monthViews.splice(0, monthViews.length, ...buildMonthViews(attendanceStartDate));
        const selectedIndex = monthViews.findIndex(view => view.label === selectedLabel);
        const todayIndex = monthViews.findIndex(view => view.label === currentMonthLabel);
        currentMonthIndex = selectedIndex >= 0 ? selectedIndex : Math.max(0, todayIndex);
        populateMonthSelect();
        hydrateMonthViewsFromEntries(history, approvedLeaves);
      }

      async function fetchAttendancePayload(currentEmployeeId) {
        // The three requests are independent, so they go out together instead of one after another.
        // Photos come as URLs (?photos=0) and load only when shown.
        const [profileResponse, response, leaveResponse, overtimeResponse] = await Promise.all([
          fetch('/api/employees/' + currentEmployeeId, { cache: 'no-store' }),
          fetch(`/api/attendance-history/${currentEmployeeId}?photos=0`, { cache: 'no-store' }),
          fetch('/api/leave-requests', { cache: 'no-store' }),
          // HR's overtime decisions for this employee (a miss only means the days read "waiting for HR")
          fetch('/api/overtime?from=' + WorkSchedule.localYmd(new Date(Date.now() - 370 * 86400000))).catch(() => null)
        ]);
        // They travel with the rest of the payload, so this session's saved copy has them too and a change in them
        // (HR approved or declined) redraws the page even when the time records are the same.
        let overtime = null;
        try {
          const decided = overtimeResponse && overtimeResponse.ok ? await overtimeResponse.json() : null;
          if (Array.isArray(decided)) overtime = decided;
        } catch (error) { /* keep the decisions already known */ }
        if (!profileResponse.ok) throw new Error('Account unavailable');
        const [profile, data, leaves] = await Promise.all([profileResponse.json(), response.json(), leaveResponse.json()]);
        if (!response.ok || !Array.isArray(data)) throw new Error('Unable to load attendance. Sign in again and check the server.');
        if (!leaveResponse.ok) throw new Error('Unable to load approved leave.');
        if (!Array.isArray(leaves)) throw new Error('Invalid leave response.');
        const approvedLeaves = leaves.filter(item => String(item.employee_id) === String(currentEmployeeId) && String(item.status).toLowerCase() === 'approved');
        return { profile, history: data, approvedLeaves, overtime: overtime || [...overtimeDecisions.values()] };
      }

      let attendanceLoadInFlight = null;
      let attendanceLoadQueued = false;
      let renderedAttendanceKey = '';
      // whether what is on screen was drawn after today's shift ended: at 6:00 PM a day with no time in turns Absent, so
      // the next look draws again even though the records are the same
      let drawnShiftOver = null;
      // and the admin's work schedule it was drawn with (a Saturday turned off or new hours draw again - 2026-12-09)
      const scheduleKey = () => JSON.stringify(window.WorkSchedule && WorkSchedule.adminChanges ? WorkSchedule.adminChanges() : []);
      let drawnSchedule = null;
      // Several events can ask for a reload at once (sign-in details arriving, a saved entry…):
      // run one load at a time and at most one more afterwards, instead of stacking duplicate requests.
      function loadAttendanceData() {
        if (attendanceLoadInFlight) { attendanceLoadQueued = true; return attendanceLoadInFlight; }
        attendanceLoadInFlight = runAttendanceLoad().finally(() => {
          attendanceLoadInFlight = null;
          if (attendanceLoadQueued) { attendanceLoadQueued = false; loadAttendanceData(); }
        });
        return attendanceLoadInFlight;
      }

      async function runAttendanceLoad() {
        const account = getAccountEmployeeDetails();
        const currentEmployeeId = account.employeeId || '1';
        // Draw straight away from this session's last copy, if there is one
        const cached = readAttendanceCache(currentEmployeeId);
        if (cached && renderedAttendanceKey !== ATTENDANCE_CACHE_PREFIX + currentEmployeeId) {
          try {
            applyAttendancePayload(cached);
            renderedAttendanceKey = ATTENDANCE_CACHE_PREFIX + currentEmployeeId;
            drawnShiftOver = todayShiftIsOver(); drawnSchedule = scheduleKey();
            calendarHasEntered = true; // already on screen: no cell-by-cell entrance on the refresh
            renderAttendanceMonth();
            waveDays(); // (computers: the page has just opened, so its days still come in - below)
          } catch {}
        }
        try {
          const payload = await fetchAttendancePayload(currentEmployeeId);
          const fresh = JSON.stringify(payload);
          const unchanged = cached && renderedAttendanceKey === ATTENDANCE_CACHE_PREFIX + currentEmployeeId && JSON.stringify(cached) === fresh && drawnShiftOver === todayShiftIsOver() && drawnSchedule === scheduleKey();
          writeAttendanceCache(currentEmployeeId, payload);
          document.getElementById('attendanceConnectionStatus')?.remove();
          if (unchanged) return; // what is on screen is already current
          applyAttendancePayload(payload);
          renderedAttendanceKey = ATTENDANCE_CACHE_PREFIX + currentEmployeeId;
          drawnShiftOver = todayShiftIsOver(); drawnSchedule = scheduleKey();
        } catch {
          if (renderedAttendanceKey) return; // keep showing the last good copy
          let notice=document.getElementById('attendanceConnectionStatus');
          if(!notice){notice=document.createElement('p');notice.id='attendanceConnectionStatus';notice.setAttribute('role','status');document.querySelector('main').prepend(notice);}
          notice.textContent='Attendance is unavailable. Sign in again and check the server.';
        }

        renderAttendanceMonth();
        playCalendarEntrance();
      }

      // Future years the calendar can be browsed into (e.g. to plan around holidays).
      const CALENDAR_YEARS_AHEAD = 4;
      // One view per month from the employee's start month through December, CALENDAR_YEARS_AHEAD years out.
      function buildMonthViews(startDate) {
        const views = [];
        const monthKeys = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        const now = new Date();
        const cursor = new Date(startDate.getFullYear(), startDate.getMonth(), 1);
        const last = new Date(now.getFullYear() + CALENDAR_YEARS_AHEAD, 11, 1);
        if (cursor > last) cursor.setTime(last.getTime());
        while (cursor <= last) {
          const year = cursor.getFullYear();
          const monthIndex = cursor.getMonth();
          const firstDay = new Date(year, monthIndex, 1);
          views.push({
            label: firstDay.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
            key: monthKeys[monthIndex],
            records: [],
            firstDayIndex: firstDay.getDay(),
            daysInMonth: new Date(year, monthIndex + 1, 0).getDate()
          });
          cursor.setMonth(monthIndex + 1);
        }
        return views;
      }
      const monthViews = buildMonthViews(new Date());

      function populateMonthSelect() {
        if (monthSelect) {
          monthSelect.innerHTML = monthViews.map((view, index) => `<option value="${index}">${view.label}</option>`).join('');
        }
      }

      const currentMonthLabel = new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'Asia/Manila' });
      let currentMonthIndex = monthViews.findIndex((view) => view.label === currentMonthLabel);
      if (currentMonthIndex < 0) {
        currentMonthIndex = 0;
      }
      populateMonthSelect();

      function showAttendanceDetail() {
        const alreadyOpen = !modal.hidden;
        if (!alreadyOpen) attendanceReturnFocus = document.activeElement;
        modal.hidden = false;
        modal.removeAttribute('hidden');
        modal.setAttribute('aria-hidden', 'false');
        modal.style.display = 'grid';
        modal.classList.add('is-open');
        document.body.classList.add('attendance-detail-open');
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
          if (!alreadyOpen) modal.animate([{opacity:0},{opacity:1}], {duration:220});
          const sheet = matchMedia('(max-width: 700px)').matches;
          modal.querySelector('.modal-card').animate(
            sheet
              ? [{transform:'translateY(100%)'},{transform:'translateY(0)'}]
              : [{transform:'translateY(18px) scale(.96)',opacity:0},{transform:'translateY(0) scale(1)',opacity:1}],
            {duration: sheet ? 300 : 260, easing:'cubic-bezier(.2,.8,.2,1)'});
        }
        closeButton.focus({preventScroll:true});
      }
      async function closeAttendanceDetail() {
        if (!modal || attendanceClosing || modal.hidden) return;
        attendanceClosing = true;
        const gesture = attendanceGestureClose;
        attendanceGestureClose = false;
        if (!gesture && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
          const sheet = matchMedia('(max-width: 700px)').matches;
          const fade = modal.animate([{opacity:1},{opacity:0}], {duration: sheet ? 200 : 180});
          modal.querySelector('.modal-card').animate(
            sheet
              ? [{transform:'translateY(0)'},{transform:'translateY(100%)'}]
              : [{transform:'translateY(0) scale(1)'},{transform:'translateY(12px) scale(.97)'}],
            {duration: sheet ? 200 : 180, easing: sheet ? 'ease-in' : 'linear'});
          await fade.finished.catch(() => {});
        }
        modal.hidden = true;
        modal.setAttribute('aria-hidden', 'true');
        modal.style.display = 'none';
        modal.classList.remove('is-open');
        document.body.classList.remove('attendance-detail-open');
        modalBody.innerHTML = '';
        modalTitle.textContent = 'Attendance Detail';
        attendanceClosing = false;
        attendanceSourceStatus = null;
        attendanceReturnFocus?.focus({preventScroll:true});
      }


      // Overtime: only what the employee filed (Filings > Overtime) and HR's decision on it; a late Time Out alone shows
      // nothing (owner 2026-11-09: "can you removed the automatic overtime when the employee is not timed out on 6:00PM because the
      // overtime will be filled by the employee on the filling module in their account"). Only approved hours are paid.
      // { state: 'pending' | 'approved' | 'declined', hours } for a day's record, or null when there is nothing to show.
      let overtimeDecisions = new Map();
      function recordYmd(record) {
        const stamp = record.timeOutTimestamp || record.timeInTimestamp;
        if (stamp) return WorkSchedule.localYmd(new Date(stamp));
        const [year, month, dayOfMonth] = String(record.recordKey || '').split('-');
        const parsed = new Date(`${month} ${dayOfMonth}, ${year}`);
        return Number.isNaN(parsed.getTime()) ? '' : WorkSchedule.localYmd(parsed);
      }
      function overtimeOfRecord(record) {
        if (!record) return null;
        const ymd = recordYmd(record);
        if (!ymd) return null;
        const decision = overtimeDecisions.get(ymd);
        let found = 0;
        if (['present', 'late', 'undertime'].includes(record.status) && record.timeIn && record.timeOutTimestamp && record.timeOutTimestamp > record.timeInTimestamp) {
          const out = new Date(record.timeOutTimestamp);
          const holiday = getHoliday(out);
          if (!(holiday && holiday.nonWorking && !record.isOverride)) found = WorkSchedule.overtimeHours(ymd, out.getHours(), out.getMinutes());
        }
        if (decision && decision.status === 'pending') return { state: 'pending', hours: Number(decision.requested_hours) || found || 0 };
        if (decision) return { state: decision.status === 'approved' ? 'approved' : 'declined', hours: Number(decision.hours) || 0 };
        return null;
      }
      function overtimeLabel(ot, short) {
        const hours = `${ot.hours} ${ot.hours === 1 ? 'hr' : 'hrs'}`;
        if (ot.state === 'approved') return short ? `OT ${hours} approved` : `${hours} · approved by your admin`;
        if (ot.state === 'pending') return short ? `OT ${hours} · waiting for admin` : `${hours} · waiting for your admin’s approval`;
        return short ? 'OT not approved' : 'Not approved by your admin';
      }

      // A day with a time out but no time in is counted present until HR sets what it was; it reads "No time in"
      // instead of "On time" (owner's rule, 2026-10-08)
      function isNoTimeIn(record) {
        return !!record && record.status === 'present' && !record.isOverride && !record.timeIn && !!record.timeOut;
      }
      function getRecordLabel(record) {
        if (record && record.holidayPresent) return 'Present'; // (nothing to be on time for: a holiday, owner 2026-11-03)
        if (record && record.status === 'leave' && record.unpaidLeave) return 'Leave Without Pay';
        return isNoTimeIn(record) ? 'No time in' : getStatusLabel(record && record.status);
      }

      function getStatusLabel(status) {
        if (status === 'leave') return 'On Leave';
        if (status === 'late') return 'Late';
        if (status === 'present') return 'On time';
        if (status === 'absent') return 'Absent';
        if (status === 'halfday') return 'Half Day';
        if (status === 'undertime') return 'Undertime';
        if (status === 'none' || !status) return 'No Record';
        if (status === 'no-work') return 'No Work';
        if (status === 'pending') return 'Pending';
        return 'No Record';
      }

      function getStoredUserIdentity() {
        try {
          const raw = localStorage.getItem('hr-platform-current-user');
          if (!raw) return null;
          return JSON.parse(raw);
        } catch {
          return null;
        }
      }

      function getAccountEmployeeDetails() {
        const storedUser = { ...(getStoredUserIdentity() || {}), ...(window.currentUser || {}) };
        const photoName = document.getElementById('photoConfirmationEmployeeName')?.textContent || '';
        const profileName = document.querySelector('.hero-profile h3')?.textContent || '';
        const topbarName = document.querySelector('.topbar-greeting h1')?.textContent || '';
        const accountName = [
          storedUser?.full_name || storedUser?.employee_name || storedUser?.name || '',
          typeof window.employeeDisplayName !== 'undefined' ? window.employeeDisplayName : '',
          photoName,
          profileName,
          topbarName
        ].find((value) => Boolean(value && String(value).trim()));
        const accountId = [
          typeof window.employeeId !== 'undefined' ? window.employeeId : '',
          storedUser?.id || storedUser?.employee_id || ''
        ].find((value) => value !== '' && value !== null && value !== undefined);
        return {
          employeeName: accountName ? String(accountName).trim() : 'Employee',
          employeeId: accountId ? String(accountId) : '1',
          position: String(storedUser?.position || '').trim() || 'Not specified',
          department: String(storedUser?.department || '').trim() || 'People Operations'
        };
      }

      function openAttendanceDetail(button) {
        attendanceSourceStatus = button.classList.contains('attendance-status-entry') ? modal.dataset.summaryStatus : null;
        modal.removeAttribute('data-summary-status');
        revokeImageObjectUrls();
        const date = button.getAttribute('data-date');
        const status = button.getAttribute('data-status');
        const timeIn = button.getAttribute('data-time-in');
        const timeOut = button.getAttribute('data-time-out');
        const recordIndexAttr = button.getAttribute('data-record-index');
        const recordIndex = recordIndexAttr === null ? -1 : Number(recordIndexAttr);
        let record = Number.isFinite(recordIndex) && recordIndex >= 0 && currentMonthIndex >= 0
          ? monthViews[currentMonthIndex].records[recordIndex]
          : null;
        if (!record && currentMonthIndex >= 0) {
          record = monthViews[currentMonthIndex].records.find((entry) => entry.date === date) || null;
        }
        if (!record) {
          const recordKey = button.getAttribute('data-record-key');
          record = monthViews[currentMonthIndex]?.records.find((entry) => entry.recordKey === recordKey) || record;
        }
        const rawTimeInPhoto = record?.timeInPhoto || button.getAttribute('data-time-in-photo') || '';
        const rawTimeOutPhoto = record?.timeOutPhoto || button.getAttribute('data-time-out-photo') || '';
        const timeInPhotoSrc = createImageSrc(rawTimeInPhoto);
        const timeOutPhotoSrc = createImageSrc(rawTimeOutPhoto);
        const detailStatus = status === 'none' || !status ? 'none' : status;
        // a Saturday with nothing recorded: whether it is paid (owner 2026-11-10: "can you do it also on the sat the subject to approval if paid make it paid if not make it not paid")
        const satYmd = button.getAttribute('data-ymd') || '', satDay = /^\d{4}-\d{2}-\d{2}$/.test(satYmd) ? new Date(Number(satYmd.slice(0, 4)), Number(satYmd.slice(5, 7)) - 1, Number(satYmd.slice(8, 10))) : null;
        // (a paid Saturday: "Paid · Rest day" - owner 2026-11-12: "if monday and friday the employee dont absent saturday will be tagged as paid"; "No work" from 2026-11-10)
        const satNow = satDay && !isWorkday(satDay) && !timeIn && !timeOut && paidSaturday(satDay) ? SAT_PAID : null;
        // a non-working holiday on a rest day (a Sunday or a Saturday) with nothing recorded: its name, "no work" (owner 2026-11-10, a picture of Sunday Nov 1's window: "holiday of nov 1 make it like the same on the nov 2 but insert it no work")
        const restHoliday = satDay && !isWorkday(satDay) && !timeIn && !timeOut ? getHoliday(satDay) : null, restHolidayName = restHoliday && restHoliday.nonWorking && restHoliday.name ? restHoliday.name : '';
        const statusLabel = satNow ? satNow.label : record && record.holidayPresent ? 'Present' : record && record.status === 'leave' && record.unpaidLeave ? 'Leave Without Pay' : isNoTimeIn(record) ? 'No time in' : getStatusLabel(detailStatus);
        const accountDetails = getAccountEmployeeDetails();
        const employeeName = accountDetails.employeeName || button.getAttribute('data-employee-name') || 'Employee';
        const employeeId = accountDetails.employeeId || button.getAttribute('data-employee-id') || '1';
        const position = accountDetails.position;

        modal.dataset.detailStatus = detailStatus;
        let detailHtml = `
          <div class="attendance-detail-facts" data-ymd="${record ? recordYmd(record) : (button.getAttribute('data-ymd') || '')}">
          <div class="detail-row" data-fact="name"><strong>Employee Name</strong><span>${employeeName}</span></div>
          <div class="detail-row" data-fact="id"><strong>Employee ID</strong><span>${employeeId}</span></div>
          <div class="detail-row" data-fact="position"><strong>Position</strong><span></span></div>
          <div class="detail-row" data-fact="date"><strong>Date</strong><span>${date}</span></div>
          <div class="detail-row" data-fact="status"><strong>Status</strong><span>${statusLabel}</span></div>
          <div class="detail-row" data-fact="in"><strong>Time In</strong><span>${timeIn || '—'}</span></div>
          <div class="detail-row" data-fact="out"><strong>Time Out</strong><span>${timeOut || '—'}</span></div>
          ${restHolidayName ? `<div class="detail-row" data-fact="restholiday"><strong>Holiday</strong><span>${escapeAgenda(restHolidayName)}</span></div>` : ''}
          ${satNow ? `<div class="detail-row" data-fact="saturday" data-sat="${satNow.kind}"><strong>Saturday</strong><span>${escapeAgenda(satNow.text)}</span></div>` : ''}
          ${record && record.status === 'leave' && record.leaveType ? `<div class="detail-row" data-fact="leave"><strong>Leave</strong><span>${escapeAgenda(record.leaveType)}</span></div>` : ''}
          ${record && record.holidayPresent ? `<div class="detail-row" data-fact="holiday"><strong>Holiday</strong><span>${escapeAgenda(record.holidayPresent)}</span></div>` : ''}
          ${record && record.timeInAdjust ? `<div class="detail-row" data-fact="adjusted" data-adjusted="in" data-adjusted-by="${escapeAgenda(adjusterOf(record.timeInAdjust))}"><strong>Time In adjusted by ${escapeAgenda(adjusterOf(record.timeInAdjust))}</strong><span>${escapeAgenda(adjustLine(record.timeInAdjust))}</span></div>` : ''}
          ${record && record.timeOutAdjust ? `<div class="detail-row" data-fact="adjusted" data-adjusted="out" data-adjusted-by="${escapeAgenda(adjusterOf(record.timeOutAdjust))}"><strong>Time Out adjusted by ${escapeAgenda(adjusterOf(record.timeOutAdjust))}</strong><span>${escapeAgenda(adjustLine(record.timeOutAdjust))}</span></div>` : ''}
          ${overtimeOfRecord(record) ? `<div class="detail-row" data-fact="overtime" data-ot="${overtimeOfRecord(record).state}" data-ot-hours="${overtimeOfRecord(record).hours}"><strong>Overtime</strong><span>${overtimeLabel(overtimeOfRecord(record))}</span></div>` : ''}
          </div>
        `;

        const isValidPhoto = (value) => Boolean(normalizePhotoValue(value));
        const timeInPhotoMarkup = isValidPhoto(rawTimeInPhoto) && timeInPhotoSrc
          ? `<div class="attendance-photo-card"><div class="attendance-photo-card-header"><strong>Time In Photo</strong><span class="attendance-photo-card-time">${timeIn || '—'}</span></div><img src="${timeInPhotoSrc}" alt="Time In photo for ${date}" /></div>`
          : `<div class="attendance-photo-card attendance-photo-card-empty"><div class="attendance-photo-card-header"><strong>Time In Photo</strong><span class="attendance-photo-card-time">${timeIn || '—'}</span></div><span>No valid Time In photo available for this entry.</span></div>`;

        const timeOutPhotoMarkup = isValidPhoto(rawTimeOutPhoto) && timeOutPhotoSrc
          ? `<div class="attendance-photo-card"><div class="attendance-photo-card-header"><strong>Time Out Photo</strong><span class="attendance-photo-card-time">${timeOut || '—'}</span></div><img src="${timeOutPhotoSrc}" alt="Time Out photo for ${date}" /></div>`
          : `<div class="attendance-photo-card attendance-photo-card-empty"><div class="attendance-photo-card-header"><strong>Time Out Photo</strong><span class="attendance-photo-card-time">${timeOut || '—'}</span></div><span>No valid Time Out photo available for this entry.</span></div>`;

        detailHtml += `
          <div class="attendance-photo-grid">
            ${timeInPhotoMarkup}
            <div class="attendance-photo-divider" aria-hidden="true"></div>
            ${timeOutPhotoMarkup}
          </div>
        `;

        // Phones lead with the date; the wide dialog keeps the generic title.
        modalTitle.innerHTML = '<span class="detail-title-wide"></span><span class="detail-title-phone"></span>';
        modalTitle.querySelector('.detail-title-wide').textContent = 'Attendance Detail';
        modalTitle.querySelector('.detail-title-phone').textContent = date;
        modalBody.innerHTML = detailHtml;
        modalBody.querySelector('.attendance-detail-facts .detail-row[data-fact="position"] span').textContent = position;
        showAttendanceDetail();
      }

      function openStatusOverview(status) {
        attendanceSourceStatus = null;
        modal.removeAttribute('data-detail-status');
        const view = monthViews[currentMonthIndex];
        const matchedDates = [];

        matchedDates.push(...view.records.filter((entry) => entry.status === status));
        // (On time: the paid Saturdays are in its number too - named under the count, as they have no day of their own here)
        const saturdays = status === 'present' ? paidSaturdaysOf(view) : [];
        const shownCount = matchedDates.length + shareTotal(saturdays);
        const saturdayNote = saturdays.length ? `<p class="status-list-caption">Includes paid Saturdays: ${saturdays.map((item) => item.date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })).join(' · ')}</p>` : '';

        modal.dataset.summaryStatus = status;
        modalTitle.textContent = `${getStatusLabel(status)} attendance`;
        modalBody.innerHTML = `
          <div class="attendance-status-summary">
            <div><span class="status-period-label">MONTHLY SUMMARY</span><h4>${view.label}</h4><span class="status-summary-tag">${getStatusLabel(status)}</span></div>
            <div class="status-summary-count"><strong>${shownCount}</strong><span>${shownCount === 1 ? 'day' : 'days'} recorded</span></div>
          </div>
          ${saturdayNote}<p class="status-list-caption">${matchedDates.length ? 'Select a date to view its attendance details.' : 'Your attendance records will appear here.'}</p>
          <div class="attendance-status-list">
            ${matchedDates.length > 0 ? matchedDates.map((entry) => {
              const recordIndex = view.records.findIndex((item) => item.date === entry.date);
              return `
                <button class="attendance-entry attendance-status-entry" type="button"
                  data-date="${entry.date}"
                  data-status="${entry.status}"
                  data-time-in="${entry.timeIn || '—'}"
                  data-time-out="${entry.timeOut || '—'}"
                  data-record-index="${recordIndex}"
                  data-employee-name="${entry.employeeName || 'Employee'}"
                  data-employee-id="${entry.employeeId || '1'}"
                  data-department="${entry.department || 'People Operations'}">
                  <strong>${entry.date}</strong>
                  <span>${getRecordLabel(entry)}</span><span class="status-entry-arrow" aria-hidden="true">→</span>
                </button>
              `;
            }).join('') : `<div class="attendance-preview-card"><span class="status-empty-icon" aria-hidden="true">○</span><div class="attendance-preview-title">No ${getStatusLabel(status).toLowerCase()} dates</div><div class="attendance-preview-meta">There were no matching records for this month.</div></div>`}
          </div>
        `;

        modalBody.querySelectorAll('.attendance-status-entry').forEach((item) => {
          item.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            openAttendanceDetail(item);
          });
        });

        showAttendanceDetail();
      }

      function formatCutoffDate(date) {
        return date.toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
      }

      function updateCutoffSelectLabels() {
        if (!attendanceCutoffSelect) return;

        const view = monthViews[currentMonthIndex];
        const labelParts = view.label.split(' ');
        const monthName = labelParts[0];
        const year = Number(labelParts[1]);
        const monthIndex = new Date(`${monthName} 1, ${year}`).getMonth();
        const currentMonthStart = new Date(year, monthIndex, 1);
        const nextMonthStart = new Date(year, monthIndex + 1, 1);

        const firstStart = new Date(currentMonthStart.getFullYear(), currentMonthStart.getMonth(), 14);
        const firstEnd = new Date(currentMonthStart.getFullYear(), currentMonthStart.getMonth(), 27);
        const secondStart = new Date(currentMonthStart.getFullYear(), currentMonthStart.getMonth(), 28);
        const secondEnd = new Date(nextMonthStart.getFullYear(), nextMonthStart.getMonth(), 13);

        const firstOption = attendanceCutoffSelect.querySelector('option[value="first"]');
        const secondOption = attendanceCutoffSelect.querySelector('option[value="second"]');

        if (firstOption) {
          firstOption.textContent = `1st cut-off: ${formatCutoffDate(firstStart)} - ${formatCutoffDate(firstEnd)}`;
        }
        if (secondOption) {
          secondOption.textContent = `2nd cut-off: ${formatCutoffDate(secondStart)} - ${formatCutoffDate(secondEnd)}`;
        }
      }

      function getMonthDate(view, dayNumber) {
        const labelParts = view.label.split(' ');
        const monthName = labelParts[0];
        const year = Number(labelParts[1]);
        const monthIndex = new Date(`${monthName} 1, ${year}`).getMonth();
        return new Date(year, monthIndex, dayNumber);
      }

      // Monday to Friday from Sep 28, 2026; Monday to Saturday before (work-schedule.js)
      function isWorkday(date) {
        return WorkSchedule.isWorkday(WorkSchedule.localYmd(date));
      }

      function countWorkdaysInRange(startDate, endDate) {
        let count = 0;
        const cursor = new Date(startDate);
        while (cursor <= endDate) {
          if (isWorkday(cursor)) {
            count += 1;
          }
          cursor.setDate(cursor.getDate() + 1);
        }
        return count;
      }

      function getCutoffRange(view, cutoffView) {
        const labelParts = view.label.split(' ');
        const monthName = labelParts[0];
        const year = Number(labelParts[1]);
        const monthIndex = new Date(`${monthName} 1, ${year}`).getMonth();
        const currentMonthStart = new Date(year, monthIndex, 1);
        const nextMonthStart = new Date(year, monthIndex + 1, 1);

        if (cutoffView === 'first') {
          return {
            start: new Date(currentMonthStart.getFullYear(), currentMonthStart.getMonth(), 14),
            end: new Date(currentMonthStart.getFullYear(), currentMonthStart.getMonth(), 27)
          };
        }

        return {
          start: new Date(currentMonthStart.getFullYear(), currentMonthStart.getMonth(), 28),
          end: new Date(nextMonthStart.getFullYear(), nextMonthStart.getMonth(), 13)
        };
      }

      function getCutoffRecords(view, cutoffView) {
        const cutoffRange = getCutoffRange(view, cutoffView);
        const matchingRecords = [];
        const addMatchingRecords = (sourceView, sourceRecords) => {
          sourceRecords.forEach((entry) => {
            const [monthKey, dayText] = entry.date.split(' ');
            const dayNumber = Number(dayText);
            const sourceLabelParts = sourceView.label.split(' ');
            const sourceYear = Number(sourceLabelParts[1]);
            const sourceMonthIndex = new Date(`${monthKey} 1, ${sourceYear}`).getMonth();
            const entryDate = new Date(sourceYear, sourceMonthIndex, dayNumber);

            if (entryDate >= cutoffRange.start && entryDate <= cutoffRange.end && isWorkday(entryDate)) {
              matchingRecords.push(entry);
            }
          });
        };

        addMatchingRecords(view, view.records);

        if (cutoffView === 'first' && currentMonthIndex > 0) {
          const previousView = monthViews[currentMonthIndex - 1];
          if (previousView) {
            addMatchingRecords(previousView, previousView.records);
          }
        }

        return matchingRecords;
      }

      function updateAttendanceDonutSummary() {
        const view = monthViews[currentMonthIndex];
        const cutoffRecords = getCutoffRecords(view, selectedCutoffView);
        const cutoffRange = getCutoffRange(view, selectedCutoffView);
        const totalDays = countWorkdaysInRange(cutoffRange.start, cutoffRange.end);
        const present = cutoffRecords.filter((entry) => entry.status === 'present').length;
        const late = cutoffRecords.filter((entry) => entry.status === 'late').length;
        const absent = cutoffRecords.filter((entry) => entry.status === 'absent').length;
        const leave = cutoffRecords.filter((entry) => entry.status === 'leave').length;
        const hasAttendanceRecords = cutoffRecords.length > 0;
        const presentPercent = !hasAttendanceRecords || totalDays === 0 ? 0 : Math.round((present / totalDays) * 100);
        const latePercent = !hasAttendanceRecords || totalDays === 0 ? 0 : Math.round((late / totalDays) * 100);
        const absentPercent = !hasAttendanceRecords || totalDays === 0 ? 0 : Math.round((absent / totalDays) * 100);
        const leavePercent = !hasAttendanceRecords || totalDays === 0 ? 0 : Math.round((leave / totalDays) * 100);

        if (attendanceDonutChart) {
          attendanceDonutChart.classList.toggle('no-data', !hasAttendanceRecords);
          attendanceDonutChart.style.setProperty('--present', presentPercent);
          attendanceDonutChart.style.setProperty('--late', latePercent);
          attendanceDonutChart.style.setProperty('--absent', absentPercent);
          attendanceDonutChart.style.setProperty('--leave', leavePercent);
        }
        if (attendanceDonutTotal) {
          attendanceDonutTotal.textContent = String(totalDays);
        }
        if (attendanceBreakdown) {
          attendanceBreakdown.innerHTML = `
            <button class="attendance-breakdown-item" type="button" data-status="present"><span class="attendance-breakdown-label"><span class="attendance-breakdown-dot attendance-breakdown-dot-present"></span><span>Present</span></span><strong>${present} days</strong></button>
            <button class="attendance-breakdown-item" type="button" data-status="late"><span class="attendance-breakdown-label"><span class="attendance-breakdown-dot attendance-breakdown-dot-late"></span><span>Late</span></span><strong>${late} days</strong></button>
            <button class="attendance-breakdown-item" type="button" data-status="absent"><span class="attendance-breakdown-label"><span class="attendance-breakdown-dot attendance-breakdown-dot-absent"></span><span>Absent</span></span><strong>${absent} days</strong></button>
            <button class="attendance-breakdown-item" type="button" data-status="leave"><span class="attendance-breakdown-label"><span class="attendance-breakdown-dot attendance-breakdown-dot-leave"></span><span>On Leave</span></span><strong>${leave} days</strong></button>
          `;

          attendanceBreakdown.querySelectorAll('.attendance-breakdown-item').forEach((item) => {
            item.addEventListener('click', () => {
              openStatusOverview(item.getAttribute('data-status'));
            });
          });
        }
      }

      if (attendanceCutoffSelect) {
        attendanceCutoffSelect.addEventListener('change', (event) => {
          selectedCutoffView = event.target.value;
          updateAttendanceDonutSummary();
        });
      }

      // Paid Saturdays count as present days (owner, 2026-12-02: "saturday is paid and also count as a present day"; each
      // one 1 day - all paid in full since 2026-12-09 - as the admin's page and the attendance Excel count them): the month's Saturdays up to today, each with its share. A Saturday with its own Time In
      // is a day of its own already and is left out; so is one from before the account was made (this page marks no
      // absences before then - shouldAutoMarkAbsent - so it cannot tell such a Saturday's pay; the admin's page and payroll can).
      function paidSaturdaysOf(view) {
        const year = Number(view.label.split(' ')[1]), month = new Date(`${view.key} 1, ${year}`).getMonth();
        const now = new Date(), today = new Date(now.getFullYear(), now.getMonth(), now.getDate()), out = [];
        if (Number.isNaN(year) || Number.isNaN(month)) return out;
        for (let day = 1; day <= new Date(year, month + 1, 0).getDate(); day += 1) {
          const date = new Date(year, month, day);
          if (date > today || (accountCreatedDate && date < accountCreatedDate) || !WorkSchedule.isPaidRestDay(WorkSchedule.localYmd(date))) continue;
          if (view.records.some((record) => Number((record.date || '').split(' ')[1]) === day && ['present', 'late', 'undertime'].includes(record.status))) continue;
          if (paidSaturday(date)) out.push({ date, share: 1 });
        }
        return out;
      }
      const shareTotal = (list) => list.reduce((sum, item) => sum + item.share, 0);

      function updateMonthMetrics(view) {
        const saturdays = shareTotal(paidSaturdaysOf(view));
        ['present', 'late', 'absent', 'undertime', 'halfday', 'leave'].forEach((status) => {
          const counter = document.getElementById('count-' + status);
          if (counter) counter.textContent = String(view.records.filter((record) => record.status === status).length + (status === 'present' ? saturdays : 0));
        });
        document.querySelectorAll('.attendance-kpi-period').forEach((label) => { label.textContent = view.label; });
      }

      // ===== Phones: the Calendar tab as an agenda (week strip + list of days), like a phone calendar app =====
      const agendaHost = document.getElementById('attendanceAgenda');
      const agendaSelection = {}; // selected day per month label
      const escapeAgenda = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
      const AGENDA_ICON = {
        clock: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
        mark: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v18l-6-4-6 4z"/></svg>',
        dash: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 12h8"/></svg>',
        moon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>',
        satPaid: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4.5" width="18" height="16.5" rx="2.5"/><path d="M16 2.5v4M8 2.5v4M3 9.5h18"/><path d="m9 15 2 2 4-4"/></svg>',
        sun: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4m11.4-11.4 1.4-1.4"/></svg>'
      };

      // The day's entries: its attendance (times, Absent or On leave) and a Philippine holiday, if any
      function agendaEventsFor(view, dayNumber) {
        const date = getMonthDate(view, dayNumber);
        const today = new Date();
        const isFuture = date > today;
        const record = view.records.find((entry) => Number((entry.date || '').split(' ')[1]) === dayNumber);
        const holiday = getHoliday(date);
        const events = [];
        // a holiday that reads Present with nothing recorded (holidayPresent): ONE card - the holiday's name and Present, no
        // In / Out lines and no second holiday card, as the computers' calendar shows it (owner 2026-11-10, pictures of Mon Nov 2 on the phone list (an "In - / Out - Present" card and an "All Souls' Day" card) and of the same day on computers (the holiday's name + Present): "in the mobile version of it make it merge but add the name of the holiday and only present on it just like this one")
        const holidayOnly = !!(record && !isFuture && record.holidayPresent && !record.timeIn && !record.timeOut);
        if (holidayOnly) events.push({ kind: 'record', status: 'present', holidayPresent: record.holidayPresent, sub: 'Present', icon: 'mark' });
        else if (record && !isFuture) {
          const times = [record.timeIn && `In ${record.timeIn}`, record.timeOut && `Out ${record.timeOut}`].filter(Boolean);
          if (record.status === 'leave') {
            events.push({ kind: 'record', status: record.status, title: getRecordLabel(record), sub: record.unpaidLeave ? 'Approved · not paid' : 'Approved leave', icon: 'sun' });
          } else {
            // Every attendance card reads the same: Time In on the first line, Time Out under it ("—" when missing),
            // and the status (Absent, On time, Late, Undertime, Half Day) on the right
            events.push({ kind: 'record', status: record.status, title: times.length ? times.join(' · ') : getRecordLabel(record),
              lines: [['In', record.timeIn || ''], ['Out', record.timeOut || '']], sub: getRecordLabel(record), overtime: overtimeOfRecord(record), adjusted: isAdjusted(record) ? adjusterFirst(record) : '',
              icon: record.status === 'absent' || !times.length ? 'dash' : 'clock' });
          }
        }
        if (holiday && !holidayOnly) {
          const kind = holiday.type === 'working' ? 'Special working day' : holiday.type === 'regular' ? 'Regular holiday' : 'Special non-working day';
          events.push({ kind: 'holiday', status: 'holiday', title: holiday.name, sub: kind, icon: 'mark' });
        }
        return { date, isFuture, record, events };
      }

      function renderAttendanceAgenda(view) {
        if (!agendaHost || !view) return;
        const monthDate = getMonthDate(view, 1);
        const today = new Date();
        const inThisMonth = today.getFullYear() === monthDate.getFullYear() && today.getMonth() === monthDate.getMonth();
        const firstDay = 1; // every month's list starts on the 1st
        let selected = agendaSelection[view.label] || (inThisMonth ? today.getDate() : firstDay);
        selected = Math.min(Math.max(selected, 1), view.daysInMonth);
        agendaSelection[view.label] = selected;

        const days = [];
        for (let day = firstDay; day <= view.daysInMonth; day += 1) days.push({ day, ...agendaEventsFor(view, day) });

        // Week strip: the Sun–Sat week that holds the selected day
        const selectedDate = getMonthDate(view, selected);
        const weekStart = new Date(selectedDate);
        weekStart.setDate(selected - selectedDate.getDay());
        const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
        const strip = weekdays.map((label, i) => {
          const date = new Date(weekStart);
          date.setDate(weekStart.getDate() + i);
          const inMonth = date.getMonth() === monthDate.getMonth();
          const day = date.getDate();
          const info = inMonth ? days.find((entry) => entry.day === day) : null;
          const classes = ['agenda-day', inMonth ? '' : 'is-outside', inMonth && day === selected ? 'is-selected' : '',
            date.toDateString() === today.toDateString() ? 'is-today' : '', info && info.events.length ? 'has-events dot-' + info.events[0].status : ''].filter(Boolean).join(' ');
          const name = date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }) + (info && info.events.length ? ', has entries' : '');
          return `<button type="button" class="${classes}" data-agenda-day="${inMonth ? day : ''}"${inMonth ? '' : ' disabled tabindex="-1"'} aria-label="${escapeAgenda(name)}" aria-pressed="${inMonth && day === selected}">`
            + `<span class="agenda-weekday">${label}</span><span class="agenda-date">${day}</span><span class="agenda-dot" aria-hidden="true"></span></button>`;
        }).join('');

        const rows = days.map((entry) => {
          const dateLabel = entry.date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
          const weekday = entry.date.toLocaleDateString('en-US', { weekday: 'short' });
          if (!entry.events.length && !isWorkday(entry.date)) {
            // rest days: a highlighted "No work" card, like the other entries. A Saturday up to today opens its day window -
            // the Saturday's status card, as on computers - with the arrow (owner 2026-11-10, a picture of the computers' Saturday card ("Saturday / Not paid / Absent Fri, Nov 6 · not approved"): "in the mobile version in the saturday make it clickable and add a like on the web version of it just like this one")
            const satOpen = entry.date.getDay() === 6 && !entry.isFuture;
            // (a past Saturday reads "Paid" with "Rest day" under it - owner 2026-11-12: "if monday and friday the employee dont absent saturday will be tagged as paid" - one still to come "No work · Rest day")
            const satKind = !entry.isFuture && paidSaturday(entry.date) ? 'paid' : '', satWords = SAT_PAID;
            const satTone = satKind ? 'present' : 'no-work', satCut = satKind ? satWords.text.indexOf(' · ') : -1;
            const satClass = `agenda-event agenda-${satTone}${satKind ? ' agenda-sat' : ''}`;
            return `<li class="agenda-row tone-${satTone}${entry.day === selected ? ' is-selected' : ''}${entry.date.toDateString() === today.toDateString() ? ' is-today' : ''}" data-agenda-row="${entry.day}">`
              + `<div class="agenda-when" title="${dateLabel}"><span>${weekday}</span><strong>${entry.day}</strong></div>`
              + `<div class="agenda-events">${satOpen ? `<button type="button" class="${satClass}" data-open-day="${entry.day}">` : `<div class="${satClass}">`}<span class="agenda-icon" aria-hidden="true">${satKind ? AGENDA_ICON.satPaid : AGENDA_ICON.moon}</span>`
              + (satKind ? `<span class="agenda-text"><strong class="agenda-sat-word">${escapeAgenda(satWords.label)}</strong>${satCut < 0 ? '' : `<span class="agenda-sat-why">${escapeAgenda(satWords.text.slice(satCut + 3))}</span>`}</span>`
                : '<span class="agenda-text"><strong>No work</strong><span class="agenda-sub">Rest day</span></span>')
              + `${satOpen ? '<span class="agenda-chevron" aria-hidden="true">›</span></button>' : '</div>'}</div></li>`;
          }
          if (!entry.events.length) {
            const beforeStart = attendanceStartDate && entry.date < attendanceStartDate;
            const note = !isWorkday(entry.date) ? 'No work' : beforeStart ? 'Before your start date' : entry.isFuture ? 'No entries yet' : 'No record';
            const restDay = !isWorkday(entry.date) ? ' is-rest' : '';
            return `<li class="agenda-row is-empty${restDay}${entry.day === selected ? ' is-selected' : ''}${entry.date.toDateString() === today.toDateString() ? ' is-today' : ''}" data-agenda-row="${entry.day}">`
              + `<div class="agenda-when" title="${dateLabel}"><span>${weekday}</span><strong>${entry.day}</strong></div><div class="agenda-events"><p class="agenda-note">${note}</p></div></li>`;
          }
          // (a day's overtime and "Adjusted by <admin>" labels sit side by side in one .agenda-tags row - owner 2026-11-11, a
          // picture of the two one under the other: "can you make it moved to each other?"; attendance-agenda.css)
          const events = entry.events.map((event) => {
            const text = event.holidayPresent
              ? `<span class="agenda-text"><strong>${escapeAgenda(event.holidayPresent)}</strong></span><span class="agenda-sub agenda-sub-side is-holiday-present">Present</span>`
              : event.lines
              ? `<span class="agenda-text"><strong class="agenda-lines">${event.lines.map(([label, time]) => `<span${time ? '' : ' class="is-missing"'}><em>${label}</em> ${time ? escapeAgenda(time) : '—'}</span>`).join('')}</strong>${event.overtime || event.adjusted ? `<span class="agenda-tags">${event.overtime ? `<span class="agenda-ot is-${event.overtime.state}">${escapeAgenda(overtimeLabel(event.overtime, true))}</span>` : ''}${event.adjusted ? `<span class="agenda-adj">Adjusted by ${escapeAgenda(event.adjusted)}</span>` : ''}</span>` : ''}</span>`
                + `<span class="agenda-sub agenda-sub-side${event.sub === 'No time in' ? ' is-no-time-in' : ''}">${escapeAgenda(event.sub)}</span>`
              : `<span class="agenda-text"><strong>${escapeAgenda(event.title)}</strong><span class="agenda-sub">${escapeAgenda(event.sub)}</span></span>`;
            const body = `<span class="agenda-icon" aria-hidden="true">${AGENDA_ICON[event.icon] || ''}</span>` + text
              + (event.kind === 'record' ? '<span class="agenda-chevron" aria-hidden="true">›</span>' : '');
            // Attendance entries open the day's details (with photos); holiday lines are just information
            return event.kind === 'record'
              ? `<button type="button" class="agenda-event ${event.holidayPresent ? 'agenda-holiday is-holiday-present' : 'agenda-' + escapeAgenda(event.status)}${event.lines ? ' has-times' : ''}" data-open-day="${entry.day}">${body}</button>`
              : `<div class="agenda-event agenda-${escapeAgenda(event.status)}">${body}</div>`;
          }).join('');
          return `<li class="agenda-row tone-${escapeAgenda(entry.events[0].status)}${entry.day === selected ? ' is-selected' : ''}${entry.isFuture ? ' is-upcoming' : ''}${entry.date.toDateString() === today.toDateString() ? ' is-today' : ''}" data-agenda-row="${entry.day}">`
            + `<div class="agenda-when" title="${dateLabel}"><span>${weekday}</span><strong>${entry.day}</strong></div><div class="agenda-events">${events}</div></li>`;
        }).join('');

        agendaHost.innerHTML = `<div class="agenda-week" role="group" aria-label="Week of ${escapeAgenda(weekStart.toLocaleDateString('en-US', { month: 'long', day: 'numeric' }))}">${strip}</div>`
          + `<ol class="agenda-list">${rows}</ol>`;
      }

      if (agendaHost) {
        const openAgendaDay = (view, dayNumber) => {
          // Same day details as the month grid: a stand-in button carries the day's data
          const { record, date } = agendaEventsFor(view, dayNumber);
          const ymd = date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
          if (!record) {
            // (a Saturday with nothing recorded: what its month grid cell carries - no-work, the day as yyyy-mm-dd)
            if (isWorkday(date) || date > new Date()) return;
            const cell = document.createElement('button');
            Object.entries({ date: `${view.key} ${String(dayNumber).padStart(2, '0')}`, ymd, status: 'no-work', 'time-in': '', 'time-out': '', 'employee-name': 'Employee', 'employee-id': '1', department: 'People Operations' })
              .forEach(([key, value]) => cell.setAttribute('data-' + key, value));
            openAttendanceDetail(cell);
            return;
          }
          const proxy = document.createElement('button');
          const recordIndex = view.records.findIndex((entry) => entry.date === record.date);
          const labelYear = view.label.split(' ')[1];
          Object.entries({
            date: record.date, status: record.status, 'time-in': record.timeIn || '', 'time-out': record.timeOut || '',
            'time-in-photo': record.timeInPhoto || '', 'time-out-photo': record.timeOutPhoto || '', 'employee-name': record.employeeName || 'Employee',
            'employee-id': record.employeeId || '1', department: record.department || 'People Operations',
            'record-key': record.recordKey || `${labelYear}-${view.key}-${String(dayNumber).padStart(2, '0')}`, 'record-index': recordIndex >= 0 ? String(recordIndex) : ''
          }).forEach(([key, value]) => { if (value !== '') proxy.setAttribute('data-' + key, value); });
          openAttendanceDetail(proxy);
        };
        // (phones, 2026-12-10: the Overview's "Recent days" opens a day the same way - attendance-kpi-web.js)
        attendanceDays.open = (date) => {
          const at = monthViews.findIndex((item) => item.label === date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }));
          if (at < 0) return;
          // (openAttendanceDetail finds the day's record in the month on screen: a day of another month - the first days
          // of a month show some of the last one - is looked up in its own month, and the month on screen stays)
          const onScreen = currentMonthIndex;
          currentMonthIndex = at;
          try { openAgendaDay(monthViews[at], date.getDate()); } finally { currentMonthIndex = onScreen; }
        };
        const selectDay = (dayNumber, scroll) => {
          const view = monthViews[currentMonthIndex];
          agendaSelection[view.label] = dayNumber;
          renderAttendanceAgenda(view);
          if (!scroll) return;
          const row = agendaHost.querySelector(`[data-agenda-row="${dayNumber}"]`);
          row?.scrollIntoView({ behavior: calendarMotionOK() ? 'smooth' : 'auto', block: 'nearest' });
        };
        agendaHost.addEventListener('click', (event) => {
          const day = event.target.closest('[data-agenda-day]');
          if (day && day.dataset.agendaDay) { selectDay(Number(day.dataset.agendaDay), true); return; }
          const open = event.target.closest('[data-open-day]');
          if (open) openAgendaDay(monthViews[currentMonthIndex], Number(open.dataset.openDay));
        });
        // Swipe the week strip to move a week; past the month's edge it turns the month
        let swipe = null;
        agendaHost.addEventListener('touchstart', (event) => {
          if (!event.target.closest('.agenda-week')) return;
          swipe = { x: event.touches[0].clientX, y: event.touches[0].clientY };
        }, { passive: true });
        agendaHost.addEventListener('touchend', (event) => {
          if (!swipe) return;
          const dx = event.changedTouches[0].clientX - swipe.x;
          const dy = event.changedTouches[0].clientY - swipe.y;
          swipe = null;
          if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy)) return;
          const view = monthViews[currentMonthIndex];
          const next = (agendaSelection[view.label] || 1) + (dx < 0 ? 7 : -7);
          if (next < 1 && currentMonthIndex > 0) {
            agendaSelection[monthViews[currentMonthIndex - 1].label] = monthViews[currentMonthIndex - 1].daysInMonth;
            goToMonth(currentMonthIndex - 1);
            return;
          }
          if (next > view.daysInMonth && currentMonthIndex < monthViews.length - 1) {
            agendaSelection[monthViews[currentMonthIndex + 1].label] = 1;
            goToMonth(currentMonthIndex + 1);
            return;
          }
          selectDay(Math.min(Math.max(next, 1), view.daysInMonth), false);
          agendaHost.querySelector('.agenda-week')?.animate(
            [{ opacity: 0, transform: `translateX(${dx < 0 ? 24 : -24}px)` }, { opacity: 1, transform: 'none' }],
            { duration: calendarMotionOK() ? 260 : 0, easing: 'cubic-bezier(.2,.8,.2,1)' });
        });
      }

      function renderAttendanceMonth() {
        const view = monthViews[currentMonthIndex];
        if (typeof syncMonthButtons === 'function') syncMonthButtons();
        if (monthSelect) {
          monthSelect.value = String(currentMonthIndex);
          monthSelect.dispatchEvent(new Event('month-rendered'));
        }
        if (monthSummary) {
          monthSummary.textContent = `${view.records.length} tracked day${view.records.length === 1 ? '' : 's'} in ${view.label}`;
        }
        updateCutoffSelectLabels();
        updateAttendanceDonutSummary();
        updateMonthMetrics(view);
        renderAttendanceAgenda(view);

        if (monthChart) {
          monthChart.innerHTML = '';
          const weekdayLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
          const weekdayHeader = document.createElement('div');
          weekdayHeader.className = 'calendar-weekdays';
          weekdayLabels.forEach((label) => {
            const el = document.createElement('span');
            el.textContent = label;
            weekdayHeader.appendChild(el);
          });
          monthChart.appendChild(weekdayHeader);

          const totalCells = view.firstDayIndex + view.daysInMonth;
          const cells = [];
          for (let index = 0; index < totalCells; index += 1) {
            if (index < view.firstDayIndex) {
              const emptyCell = document.createElement('div');
              emptyCell.className = 'calendar-cell calendar-cell-empty';
              cells.push(emptyCell);
              continue;
            }

            const dayNumber = index - view.firstDayIndex + 1;
            const cellDate = getMonthDate(view, dayNumber);
            if (attendanceStartDate && cellDate < attendanceStartDate) {
              const blank = document.createElement('div');
              blank.className = 'calendar-cell calendar-cell-empty';
              blank.setAttribute('aria-hidden', 'true'); cells.push(blank); continue;
            }
            const today = new Date();
            const isToday = cellDate.toDateString() === today.toDateString();
            const isSundayCell = !isWorkday(cellDate); // a rest day (Sundays; Saturdays too from Sep 28, 2026)
            const holiday = getHoliday(cellDate);
            const record = view.records.find((entry) => {
              const entryDay = Number((entry.date || '').split(' ')[1]);
              return Number.isFinite(entryDay) && entryDay === dayNumber;
            });
            const button = document.createElement('button');
            button.type = 'button';
            const futureDate = cellDate > today;
            const recordDate = record ? record.date : `${view.key} ${String(dayNumber).padStart(2, '0')}`;
            const fallbackStatus = isSundayCell ? 'no-work' : 'none';
            const cellStatus = isSundayCell ? 'no-work' : (record ? record.status : '');
            button.className = `calendar-cell${cellStatus ? ` ${cellStatus}` : ''}`;
            if (isToday) { button.classList.add('is-today'); button.setAttribute('aria-current', 'date'); }
            button.disabled = futureDate;
            button.setAttribute('aria-label', cellDate.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) + ': ' + (isSundayCell ? 'No work' : record ? getStatusLabel(record.status) : 'No record'));
            button.setAttribute('data-date', recordDate);
            // (the day as yyyy-mm-dd, also with no record: the phone's day window names its weekday and shift - attendance-day-phone.js)
            button.setAttribute('data-ymd', cellDate.getFullYear() + '-' + String(cellDate.getMonth() + 1).padStart(2, '0') + '-' + String(cellDate.getDate()).padStart(2, '0'));
            button.setAttribute('data-status', record ? record.status : fallbackStatus);
            button.setAttribute('data-time-in', record ? record.timeIn : '');
            button.setAttribute('data-time-out', record ? record.timeOut : '');
            button.setAttribute('data-time-in-photo', record ? record.timeInPhoto || '' : '');
            button.setAttribute('data-time-out-photo', record ? record.timeOutPhoto || '' : '');
            button.setAttribute('data-employee-name', record ? record.employeeName || 'Employee' : 'Employee');
            button.setAttribute('data-employee-id', record ? record.employeeId || '1' : '1');
            button.setAttribute('data-department', record ? record.department || 'People Operations' : 'People Operations');
            if (record) {
              button.setAttribute('data-record-key', record.recordKey || `${viewYear}-${view.key}-${String(dayNumber).padStart(2, '0')}`);
              const recordIndex = view.records.findIndex((entry) => entry.date === record.date);
              if (recordIndex >= 0) {
                button.setAttribute('data-record-index', String(recordIndex));
              }
            }
            button.addEventListener('click', (event) => {
              event.preventDefault();
              if (!futureDate) {
                openAttendanceDetail(button);
              }
            });

            const dayLabel = document.createElement('span');
            dayLabel.className = 'calendar-day-number';
            dayLabel.textContent = String(dayNumber).padStart(2, '0');

            const statusBadge = document.createElement('span');
            if (isSundayCell) {
              // a Saturday: "No Work", or "Paid" once it has come (a paid Saturday, Sep 28 - Dec 5, 2026)
              const satPaid = !futureDate && paidSaturday(cellDate);
              statusBadge.className = 'calendar-status no-work' + (satPaid ? ' ' + SAT_PAID.cls : '');
              statusBadge.textContent = satPaid ? SAT_PAID.label : 'No Work';
              if (satPaid) { statusBadge.title = SAT_PAID.title; button.setAttribute('aria-label', cellDate.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) + ': ' + statusBadge.title); }
            } else if (isToday && record) {
              statusBadge.className = `calendar-status ${record.status}`;
              statusBadge.textContent = getRecordLabel(record);
            } else if (isToday && !record) {
              statusBadge.className = 'calendar-status';
              statusBadge.textContent = '';
            } else if (futureDate && record && ['leave', 'halfday'].includes(record.status)) {
              // an approved leave still to come shows ahead of time (owner 2026-11-09: "my file is nov 10 and i approved it but its not reflect on that")
              statusBadge.className = `calendar-status ${record.status}`;
              statusBadge.textContent = getRecordLabel(record);
            } else if (futureDate) {
              statusBadge.className = 'calendar-status';
              statusBadge.textContent = '';
            } else if (record) {
              const timeSummary = [];
              if (record.timeIn) {
                timeSummary.push(`In ${record.timeIn}`);
              } else if (isNoTimeIn(record)) {
                timeSummary.push('No time in');
              }
              if (record.timeOut) {
                timeSummary.push(`Out ${record.timeOut}`);
              }
              statusBadge.className = `calendar-status ${record.status}`;
              statusBadge.classList.toggle('calendar-time-lines', timeSummary.length > 0 && !record.isOverride);
              statusBadge.textContent = (timeSummary.length > 0 && !record.isOverride)
                ? timeSummary.join('\n')
                : getRecordLabel(record);
            } else {
              statusBadge.className = 'calendar-status';
              statusBadge.textContent = '';
            }

            if (record && !['absent', 'leave'].includes(record.status) && (record.timeIn || record.timeOut) && !isSundayCell) {
              statusBadge.className = 'calendar-time-stack';
              statusBadge.replaceChildren();
              [['In', record.timeIn], ['Out', record.timeOut]].forEach(([label, time]) => {
                const line = document.createElement('span');
                line.className = 'calendar-status calendar-time-badge ' + record.status;
                if (time) line.textContent = label + ' ' + time;
                else if (label === 'In' && isNoTimeIn(record)) { line.textContent = 'No time in'; line.classList.add('calendar-no-time-in'); }
                else { line.classList.add('calendar-time-placeholder'); line.setAttribute('aria-hidden', 'true'); }
                statusBadge.appendChild(line);
              });
              const overtime = overtimeOfRecord(record);
              if (overtime) {
                const line = document.createElement('span');
                line.className = 'calendar-status calendar-time-badge calendar-ot is-' + overtime.state;
                line.textContent = overtimeLabel(overtime, true);
                statusBadge.appendChild(line);
              }
              if (isAdjusted(record)) {
                const mark = document.createElement('span');
                mark.className = 'calendar-status calendar-time-badge calendar-adj';
                mark.textContent = 'Adjusted by ' + adjusterFirst(record); // (the first name: the calendar cell is small)
                statusBadge.appendChild(mark);
              }
            }
            button.appendChild(dayLabel);
            if (holiday) {
              button.classList.add('is-holiday');
              const holidayLabel = document.createElement('span');
              holidayLabel.className = 'calendar-holiday';
              holidayLabel.textContent = holiday.name;
              holidayLabel.title = holiday.type === 'working' ? 'Special working day' : holiday.type === 'regular' ? 'Regular holiday' : 'Special non-working day';
              button.setAttribute('aria-label', button.getAttribute('aria-label') + ', ' + holiday.name + ', ' + holidayLabel.title);
              if (!record && holiday.nonWorking) {
                // Day off: one centered badge — holiday name, then "Holiday".
                statusBadge.className = 'calendar-status holiday';
                statusBadge.title = holidayLabel.title;
                const holidayName = document.createElement('strong');
                holidayName.textContent = holiday.name;
                const holidayKind = document.createElement('small');
                holidayKind.textContent = 'Holiday';
                statusBadge.replaceChildren(holidayName, holidayKind);
              } else {
                button.appendChild(holidayLabel);
              }
            }
            button.appendChild(statusBadge);
            cells.push(button);
          }

          cells.forEach((cell) => monthChart.appendChild(cell));
        }

      }

      if (modal) {
        closeAttendanceDetail();
        modal.style.display = 'none';
      }

      const calendarMotionOK = () => !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      let calendarHasEntered = false;

      // Slide the calendar in from the side we are moving towards.
      // The single attendance page shows this month's totals whenever Overview is opened
      window.attendanceGoToCurrentMonth = () => {
        const todayIndex = monthViews.findIndex((view) => view.label === currentMonthLabel);
        if (todayIndex >= 0 && todayIndex !== currentMonthIndex) goToMonth(todayIndex);
      };

      function goToMonth(index) {
        const target = Math.max(0, Math.min(monthViews.length - 1, index));
        const direction = Math.sign(target - currentMonthIndex);
        currentMonthIndex = target;
        renderAttendanceMonth();
        if (direction && calendarMotionOK() && window.matchMedia('(max-width: 700px)').matches) slidePhoneMonth(direction);
        if (!monthChart || !direction || !calendarMotionOK()) return;
        if (webCalendar.matches) { slideDays(direction); return; }
        monthChart.getAnimations().forEach((animation) => animation.cancel());
        monthChart.animate([
          { opacity: 0, transform: `translateX(${direction * 28}px)` },
          { opacity: 1, transform: 'translateX(0)' }
        ], { duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)' });
      }

      // Phones: the new month's name and year, then its week strip and list, slide in from the side we are moving towards
      // (the calendar icon and the < > buttons stay still; nothing with reduced motion). owner 2026-11-10, a picture of the phone's "October 2026" bar with its < > buttons: "add a animation when changing the month on it"
      function slidePhoneMonth(direction) {
        const ease = 'cubic-bezier(.2,.8,.2,1)';
        document.querySelectorAll('.calendar-header .month-picker-trigger > :is(.month-picker-month, .month-picker-year)').forEach((part, i) => part.animate([
          { opacity: 0, transform: `translateX(${direction * 22}px)` },
          { opacity: 1, transform: 'none' }
        ], { duration: 300, delay: i * 45, easing: ease, fill: 'backwards' }));
        if (!agendaHost) return;
        agendaHost.querySelectorAll(':scope > .agenda-week, :scope > .agenda-list').forEach((part, i) => part.animate([
          { opacity: 0, transform: `translateX(${direction * 34}px)` },
          { opacity: 1, transform: 'none' }
        ], { duration: 340, delay: 40 + i * 50, easing: ease, fill: 'backwards' }));
      }

      function nudgeMonthButton(button, direction) {
        if (!calendarMotionOK()) return;
        button.animate([
          { transform: 'translateX(0)' },
          { transform: `translateX(${direction * 4}px)` },
          { transform: 'translateX(0)' }
        ], { duration: 260, easing: 'ease-out' });
      }

      // First paint: fade the day cells up in a short wave.
      function playCalendarEntrance() {
        if (webCalendar.matches) { waveDays(); return; }
        if (calendarHasEntered || !monthChart || !calendarMotionOK()) return;
        const cells = monthChart.querySelectorAll('.calendar-cell:not(.calendar-cell-empty)');
        if (!cells.length) return;
        calendarHasEntered = true;
        cells.forEach((cell, i) => cell.animate([
          { opacity: 0, transform: 'translateY(8px) scale(.97)' },
          { opacity: 1, transform: 'translateY(0) scale(1)' }
        ], { duration: 360, delay: Math.min(i * 12, 360), easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' }));
      }

      // Computers (owner, 2026-12-10, part 3 of the Overview's new look: chose "Lively" motion): when the month comes on
      // screen - the page opened (from this session's copy too), the Overview tab opened again - its days come in as a
      // wave from the top-left corner, and then today glows; another month's days slide in column by column from the side
      // we are moving towards, with its name. Nothing with reduced motion; phones keep their own (above).
      const webCalendar = window.matchMedia('(min-width: 701px)');
      const DAYS_WAVE_MS = 760;
      let daysWaveAt = null;
      function waveDays({ again = false } = {}) {
        if (!webCalendar.matches || !monthChart || !calendarMotionOK()) return;
        const now = performance.now();
        if (again || daysWaveAt === null) daysWaveAt = now;
        // (the records read again while the wave is on its way - just after the page drew its copy - carry it on;
        // after that, a day drawn again just changes)
        const into = now - daysWaveAt;
        if (into >= DAYS_WAVE_MS) return;
        monthChart.querySelectorAll(':scope > .calendar-cell').forEach((cell, i) => {
          cell.getAnimations({ subtree: true }).forEach((animation) => animation.cancel());
          const delay = (Math.floor(i / 7) + (i % 7)) * 28 - into;
          cell.animate([
            { opacity: 0, transform: 'translateY(12px) scale(.95)' },
            { opacity: 1, transform: 'none' }
          ], { duration: 420, delay, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' });
          if (cell.classList.contains('is-today')) glowToday(cell, delay + 340);
        });
      }

      function slideDays(direction) {
        daysWaveAt = performance.now() - DAYS_WAVE_MS; // (the page's own wave, if still going, gives way)
        const ease = 'cubic-bezier(.2,.8,.2,1)';
        document.querySelectorAll('.calendar-header .month-picker-trigger > :is(.month-picker-month, .month-picker-year)').forEach((part, i) => part.animate([
          { opacity: 0, transform: `translateX(${direction * 18}px)` },
          { opacity: 1, transform: 'none' }
        ], { duration: 300, delay: i * 45, easing: ease, fill: 'backwards' }));
        monthChart.querySelectorAll(':scope > .calendar-cell').forEach((cell, i) => {
          const column = i % 7;
          const delay = (direction > 0 ? 6 - column : column) * 26 + Math.floor(i / 7) * 12;
          cell.animate([
            { opacity: 0, transform: `translateX(${direction * 26}px)` },
            { opacity: 1, transform: 'none' }
          ], { duration: 380, delay, easing: ease, fill: 'backwards' });
          if (cell.classList.contains('is-today')) glowToday(cell, delay + 300);
        });
      }

      // Today glows twice and a ring widens out of its number three times, then it stays still
      function glowToday(cell, delay) {
        const rest = getComputedStyle(cell).boxShadow;
        const under = rest && rest !== 'none' ? rest + ', ' : '';
        const dim = under + '0 0 0 0 rgba(20, 184, 166, 0), 0 0 0 0 rgba(13, 148, 136, 0)';
        cell.animate([
          { boxShadow: dim },
          { boxShadow: under + '0 0 0 7px rgba(20, 184, 166, .16), 0 14px 30px -6px rgba(13, 148, 136, .38)' },
          { boxShadow: dim }
        ], { duration: 1500, delay, iterations: 2, easing: 'ease-in-out' });
        cell.querySelector('.calendar-day-number')?.animate([
          { opacity: .8, transform: 'scale(1)' },
          { opacity: 0, transform: 'scale(2.1)' }
        ], { duration: 1300, delay, iterations: 3, easing: 'cubic-bezier(.2,.8,.2,1)', pseudoElement: '::after' });
      }

      // (the Overview tab opened again, from Time In / Out: its days come in again)
      new MutationObserver((records) => {
        if (document.documentElement.dataset.attendanceTab === 'overview' && records.some((record) => record.oldValue !== 'overview')) waveDays({ again: true });
      }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-attendance-tab'], attributeOldValue: true });

      function syncMonthButtons() {
        if (prevMonthButton) prevMonthButton.disabled = currentMonthIndex <= 0;
        if (nextMonthButton) nextMonthButton.disabled = currentMonthIndex >= monthViews.length - 1;
      }

      if (prevMonthButton) {
        prevMonthButton.addEventListener('click', () => {
          nudgeMonthButton(prevMonthButton, -1);
          goToMonth(currentMonthIndex - 1);
        });
      }

      if (nextMonthButton) {
        nextMonthButton.addEventListener('click', () => {
          nudgeMonthButton(nextMonthButton, 1);
          goToMonth(currentMonthIndex + 1);
        });
      }

      if (monthSelect) {
        monthSelect.addEventListener('change', (event) => {
          goToMonth(Number(event.target.value));
        });
      }

      window.addEventListener('current-user-updated', () => {
        loadAttendanceData();
      });
      window.addEventListener('attendance-entry-saved', () => {
        loadAttendanceData();
      });

      window.addEventListener('storage', (event) => {
        if (event.key === 'hr-platform-attendance-entries') {
          loadAttendanceData();
        }
      });

      // This page follows HR (owner asked 2026-10-12: "if the admin change the status it will also change the status as
      // well on the employee side as well including the time"). HR can set a day's status or change its time at any
      // moment, and a phone keeps this page open for days: the records are read again whenever the page is looked at
      // again - back on the tab or the app, or restored from the phone's memory - and whenever the server says something
      // changed (hr-data-changed, from app.js), with a read once a minute while it is on screen as a safety net (it was
      // every 20 seconds until 2026-10-14). Nothing is drawn again when nothing changed.
      const FOLLOW_HR_MS = 60000;
      const followHr = () => { if (!document.hidden && renderedAttendanceKey) loadAttendanceData(); };
      document.addEventListener('visibilitychange', followHr);
      window.addEventListener('focus', followHr);
      window.addEventListener('pageshow', (event) => { if (event.persisted) followHr(); });
      window.addEventListener('hr-data-changed', followHr);
      setInterval(followHr, FOLLOW_HR_MS);

      // Delay initial load until `window.employeeId` is available (set by app.js)
      (function waitForEmployeeIdAndLoad(retries = 20, interval = 100) {
        const stored = getStoredUserIdentity() || {};
        if ((typeof window.employeeId !== 'undefined' && window.employeeId !== null) || stored.id != null || stored.employee_id != null) {
          loadAttendanceData();
          return;
        }
        if (retries <= 0) {
          // fallback to loading local entries if no employeeId is available
          loadAttendanceData();
          return;
        }
        setTimeout(() => waitForEmployeeIdAndLoad(retries - 1, interval), interval);
      })();

      if (closeButton) {
        closeButton.addEventListener('click', async () => {
          if (attendanceNavigating || attendanceClosing) return;
          if (!attendanceSourceStatus) { closeAttendanceDetail(); return; }
          attendanceNavigating = true;
          const sourceStatus = attendanceSourceStatus;
          const card = modal.querySelector('.modal-card');
          const skipSlide = attendanceGestureClose;
          attendanceGestureClose = false;
          if (!skipSlide && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
            await card.animate([{opacity:1,transform:'translateX(0)'},{opacity:0,transform:'translateX(14px)'}], {duration:140}).finished.catch(() => {});
          }
          openStatusOverview(sourceStatus);
          attendanceNavigating = false;
        });
      }



      // Phones: the dialog is a bottom sheet — swipe it down or tap the backdrop to dismiss.
      (() => {
        if (!modal) return;
        const phone = window.matchMedia('(max-width: 700px)');
        const card = modal.querySelector('.modal-card');
        const dismiss = () => {
          if (attendanceNavigating || attendanceClosing || modal.hidden) return;
          if (closeButton) closeButton.click(); else closeAttendanceDetail();
        };
        modal.addEventListener('click', (event) => { if (event.target === modal) dismiss(); });
        document.addEventListener('keydown', (event) => {
          if (event.key !== 'Escape' || modal.hidden) return;
          if (document.querySelector('dialog.photo-viewer[open]')) return; // (a zoomed photo closes first, on its own)
          event.preventDefault();
          dismiss();
        });
        if (!card) return;

        let startY = null, startTime = 0, distance = 0, dragging = false;
        const settle = () => {
          card.style.transition = 'transform .26s cubic-bezier(.2,.8,.2,1)';
          card.style.transform = '';
          setTimeout(() => { if (!dragging) { card.style.transition = ''; card.style.animation = ''; } }, 280);
        };
        card.addEventListener('touchstart', (event) => {
          startY = null;
          if (!phone.matches || event.touches.length !== 1 || attendanceClosing) return;
          if (event.target.closest('button, a, input, select, textarea')) return;
          const body = modal.querySelector('.modal-body');
          if (!event.target.closest('.modal-header') && body && body.contains(event.target) && body.scrollTop > 0) return;
          startY = event.touches[0].clientY; startTime = Date.now(); distance = 0; dragging = false;
        }, { passive: true });
        card.addEventListener('touchmove', (event) => {
          if (startY === null) return;
          distance = event.touches[0].clientY - startY;
          if (!dragging) {
            if (distance < 8) { if (distance < 0) startY = null; return; }
            dragging = true;
            card.style.animation = 'none';
            card.style.transition = 'none';
          }
          event.preventDefault();
          card.style.transform = 'translateY(' + Math.max(0, distance) + 'px)';
        }, { passive: false });
        const end = () => {
          if (startY === null || !dragging) { startY = null; return; }
          const velocity = distance / Math.max(1, Date.now() - startTime);
          startY = null; dragging = false;
          if (distance > 100 || velocity > 0.65) {
            card.style.transition = 'transform .2s ease-in';
            card.style.transform = 'translateY(105%)';
            setTimeout(() => {
              attendanceGestureClose = true;
              dismiss();
              card.style.transform = ''; card.style.transition = ''; card.style.animation = '';
            }, 190);
          } else settle();
        };
        card.addEventListener('touchend', end);
        card.addEventListener('touchcancel', () => { if (dragging) { dragging = false; startY = null; settle(); } });
      })();

      window.addEventListener('pageshow', closeAttendanceDetail);
