// Attendance as an Excel file (owner, 2026-11-11: "we add a downloadable for attendance and will go directly on excel").
// The admin chooses the days - BY CUTOFF (a month's 15th or 30th payroll cutoff) or CUSTOM DATES (from - to; owner, the
// same day: "has option manual select date from and also theres every cut off") - and everyone or one employee
// (admin-employees.html, "Download attendance"). The file has:
// - Summary (the first sheet): one row per employee - days present, times late, late minutes, absences, leave, undertime;
// - then one sheet per employee, named with their name (owner, 2026-11-11: "name is per sheet"), one row per day:
//   Employee ID, Employee Name, Date, Time In, Time Out, Late (minutes), Status - in that order (owner: "this is
//   the proper: employee id, employee name, date, time in / time out, hours, late, status"; Time In and Time Out as two
//   columns, and the Summary kept first - owner's choice the same day; no Hours column - owner, the same day: "remove hours
//   on the excel records").
// Each day's status is payroll's own (payslip-attendance.js detectMany: the company's cutoffs, holidays, approved leave,
// the admin's own marks), read from the cutoff the day falls in, so the file always agrees with the payslips.
// THE LOOK (owner, 2026-11-12: "redesign the excel ... look it modern and professional"; the "Company report" look chosen):
// every sheet opens with the HRIS logo and a title block (what the sheet is, the days it covers, when it was made and
// by whom), an orange line, then count boxes; the table has a dark navy header row, each day's status in its own colour,
// striped rows and no grid lines; the Summary ends with a Total row and each name there opens that employee's sheet. It
// prints on A4 landscape, one page wide, with the header row on every page and page numbers at the foot. Only the look
// changed: the columns, their order, the Summary first and every number are as before.
// NO DEPARTMENT (owner, 2026-11-13: "the department removed it on the download attendance excel"; chose "Both places"):
// the Summary has no Department column, and an employee sheet's title line reads "Name · ID" only.
// HOURS AND PAID SATURDAYS (owner, 2026-12-02: "saturday is paid and also count as a present day, also bring back the
// hours rendered and overall"; chose: a Saturday paid in full counts 1 present day, half paid ½, not paid or still waiting
// for approval 0 - since 2026-12-09 every paid Saturday is paid in full, so it counts 1; hours = Time Out - Time In less
// the 1-hour lunch, a paid Saturday 9 hours (half paid 4.5)): each day has
// an Hours column again (between Time Out and Late) and each employee's sheet ends with a Total row; the Summary has Hours
// rendered per employee, in its Total row and in a count box. Days present adds the paid Saturdays to payroll's own count
// (payroll's present_days itself is left as it is: the payslips' meal days and checks read it).
// NO SATURDAY HOURS (owner, 2026-12-02, the same day: "we remove the saturday hrs since 48 hrs mon to friday 8-6"): a paid
// Saturday still counts as a present day, but adds no hours - hours rendered are only the days' own Time In to Time Out.
const fs = require('fs');
const path = require('path');
const ExcelJS = require('exceljs');
const { detectMany, manilaClock } = require('./payslip-attendance');
const WorkSchedule = require('./public/work-schedule.js');
const { identity } = require('./notifications');

const MONTH = /^(20\d{2})-(0[1-9]|1[0-2])$/;
const YMD = /^(20\d{2})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const MAX_DAYS = 93; // (custom dates: about three months at most)
const PAYROLL = { 1: '15th payroll', 2: '30th payroll' };
const DAY_MS = 86400000;
const nextDay = (ymd) => new Date(Date.parse(ymd + 'T00:00:00Z') + DAY_MS).toISOString().slice(0, 10);
const realDay = (ymd) => YMD.test(ymd) && new Date(ymd + 'T00:00:00Z').toISOString().slice(0, 10) === ymd;
const monthsAround = (from, to) => { // the months whose cutoffs may hold these days (a cutoff can start in the month before)
  const out = []; let [y, m] = from.split('-').map(Number); m -= 1; if (m < 1) { m = 12; y -= 1; }
  const [ty, tm] = to.split('-').map(Number), endKey = ty * 12 + tm + 1;
  while (y * 12 + m <= endKey) { out.push(`${y}-${String(m).padStart(2, '0')}`); m += 1; if (m > 12) { m = 1; y += 1; } }
  return out;
};
const shortDay = (ymd) => new Date(ymd + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const clock12 = (hhmm) => { if (!hhmm) return ''; const [h, m] = hhmm.split(':').map(Number); return `${(h % 12) || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
// "Oct 28 – Nov 11, 2026" (the year once, or on both sides when the days cross into a new year)
const longDay = (ymd, year = true) => new Date(ymd + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' });
const dayRange = (a, b) => (!a || !b ? '' : a === b ? longDay(a) : longDay(a, a.slice(0, 4) !== b.slice(0, 4)) + ' – ' + longDay(b));
const monthName = (ym) => new Date(ym + '-01T00:00:00Z').toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
// An employee's sheet name, as Excel takes it: at most 31 characters, none of : \ / ? * [ ], not starting or ending with
// an apostrophe, not "Summary" or "History", and no two alike (capitals aside) - a second employee with the same name
// gets their employee ID after it (or a number).
function sheetName(name, number, used) {
  const clean = (text) => String(text || '').replace(/[:\\/?*[\]\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^'+|'+$/g, '').trim();
  const base = clean(name) || 'Employee', id = clean(number).slice(0, 20);
  const fit = (tail) => (base.slice(0, 31 - tail.length).trim().replace(/'+$/, '') || 'Employee') + tail;
  const free = (text) => !used.has(text.toLowerCase()) && !['summary', 'history'].includes(text.toLowerCase());
  let pick = fit('');
  if (!free(pick) && id) pick = fit(` (${id})`);
  for (let i = 2; !free(pick); i += 1) pick = fit(` (${i})`);
  used.add(pick.toLowerCase());
  return pick;
}
// each employee's sheet: one row per day (center: times and minutes sit in the middle of their column; every column wide
// enough for its header beside Excel's filter arrow, and for an ID like EMP-2026-0215)
const DAY_COLUMNS = [
  { header: 'Employee ID', key: 'number', width: 18 }, { header: 'Employee Name', key: 'name', width: 26 },
  { header: 'Date', key: 'date', width: 21, numFmt: 'ddd, mmm d, yyyy' },
  { header: 'Time In', key: 'in', width: 13, center: true }, { header: 'Time Out', key: 'out', width: 14, center: true },
  { header: 'Hours', key: 'hours', width: 11, center: true, numFmt: '0.00' },
  { header: 'Late (minutes)', key: 'late', width: 19, center: true },
  { header: 'Status', key: 'status', width: 38, status: true }
];
// the Summary: one row per employee (link: the name opens their sheet)
const SUMMARY_COLUMNS = [
  { header: 'Employee ID', key: 'number', width: 18 }, { header: 'Employee Name', key: 'name', width: 28, link: true },
  { header: 'Covers', key: 'covers', width: 25 },
  { header: 'Days present', key: 'present', width: 17, center: true }, { header: 'Saturday', key: 'saturdays', width: 13, center: true },
  { header: 'Hours rendered', key: 'hours', width: 18, center: true, numFmt: '0.00' },
  { header: 'Times late', key: 'late', width: 15, center: true },
  { header: 'Late minutes', key: 'lateMinutes', width: 17, center: true }, { header: 'Absent days', key: 'absent', width: 16, center: true },
  { header: 'Leave days', key: 'leave', width: 15, center: true }, { header: 'Undertime days', key: 'undertime', width: 19, center: true }
];

// One day's status, read from payroll's result for its cutoff (d) and that day's punches
function statusOf(date, d, punches, today) {
  if (d.start_date && date < d.start_date) return 'Not started yet';
  const holiday = (d.holidays || []).find((h) => h.date === date);
  if (holiday) return 'Holiday — ' + (holiday.name || 'Holiday') + (holiday.worked ? ' (worked)' : '');
  const leave = (d.leave?.dates || []).find((x) => x.date === date);
  if (leave) return (leave.days === 0.5 ? 'Half-day leave' : 'On leave') + ' — ' + (leave.type || 'Leave');
  const absent = (d.absent?.dates || []).find((x) => x.date === date);
  if (absent) return absent.kind === 'half-day' ? 'Half day' : absent.kind === 'unpaid-leave' ? 'Unpaid leave' + (absent.type ? ' — ' + absent.type : '') : 'Absent';
  if ((d.late?.dates || []).some((x) => x.date === date)) return 'Late';
  if ((d.undertime?.dates || []).includes(date)) return 'Undertime';
  if ((d.on_time?.dates || []).includes(date)) return 'Present';
  const rest = (d.rest_days?.dates || []).find((x) => x.date === date);
  // A paid Saturday that has come reads Present (owner, 2026-12-02, a picture of this sheet: "saturday tag as present"; every
  // one is paid in full since 2026-12-09, no Monday / Friday rule), one still to come Rest day.
  if (rest) return rest.upcoming ? 'Rest day' : 'Present';
  if (date > today) return '';
  if (punches && (punches.in || punches.out)) return 'Present';
  return WorkSchedule.isWorkday(date) ? '' : 'Rest day';
}
// How much of a present day a Saturday is (2026-12-02): one that has come 1 (paid in full), one still to come 0 - payroll's
// own answer for it (payslip-attendance.js, rest_days.dates)
const restShare = (rest) => (!rest || rest.upcoming ? 0 : 1);
// Hours rendered (2026-12-02): from the day's first Time In to its last Time Out, less the part of the lunch hour inside it
// (the shift is 8:00 AM - 6:00 PM with a 1-hour lunch, work-schedule.js; the lunch is taken as 12:00 - 1:00 PM): a full
// day is 9 hours, 8:00 AM - 12:00 PM 4 hours. A paid Saturday adds no hours (owner, 2026-12-02: the week's hours are
// Monday to Friday, 8 - 6); it is only a present day.
// INSIDE THE SHIFT (owner, 2026-12-02: "I always early 7:30 in other companys ... its not counted right the 30 mins 9 will
// the max hours?" - "okay change it"): only the part of the day inside the shift counts - from its start (8:00 AM) to its
// end (6:00 PM) - so a day is at most 9 hours. Coming in early does not count; time after 6:00 PM is overtime, counted on
// its own (approved overtime only). A late Time In or an early Time Out still shortens the day. (A rule with no shift end,
// before Sep 28, 2026, stops at its paid hours.)
const LUNCH_FROM = 12 * 3600000, LUNCH_TO = 13 * 3600000;
const round2 = (n) => Math.round(n * 100) / 100;
const clockMs = (hhmm) => { const [h, m] = String(hhmm || '').split(':').map(Number); return (h * 60 + (m || 0)) * 60000; };
function hoursRendered(date, punches) {
  if (!punches || !punches.in || !punches.out || !(punches.out.msOfDay > punches.in.msOfDay)) return null;
  const rule = WorkSchedule.rulesFor(date);
  // ON TIME = FROM THE SHIFT START (owner, 2026-12-02: "since we have grace 8:10 not late (it should be 9 hrs) render since
  // its not tag as late"): a Time In inside the grace (8:00 - 8:10) is not late, so the day counts from 8:00 - 8:10 to
  // 6:00 PM is 9 hours. A late Time In (8:11 and after) counts from the time itself.
  const inMs = punches.in.msOfDay, start = clockMs(rule.shiftStart);
  const onTime = !WorkSchedule.isLate(date, Math.floor(inMs / 3600000), Math.floor((inMs % 3600000) / 60000));
  const from = onTime ? start : Math.max(inMs, start), to = rule.shiftEnd ? Math.min(punches.out.msOfDay, clockMs(rule.shiftEnd)) : punches.out.msOfDay;
  if (!(to > from)) return 0; // (all of it outside the shift)
  const lunch = Math.max(0, Math.min(to, LUNCH_TO) - Math.max(from, LUNCH_FROM));
  const hours = (to - from - lunch) / 3600000;
  return round2(rule.shiftEnd ? hours : Math.min(hours, (Number(rule.paidMinutes) || 480) / 60));
}
// what a day adds to the Summary (custom dates: counted from the days themselves). A Saturday (saturday: its share of a
// day - 1 once it has come, 0 still to come) adds its share to Days present and to the Saturday count beside it (owner, 2026-12-02:
// "has another list like SATURDAY 1 next to days present"; Days present still counts it), nothing else.
function tally(sum, status, lateMinutes, saturday = null) {
  if (saturday !== null) { sum.present += saturday; sum.saturdays += saturday; return; }
  if (status === 'Present' || status === 'Late' || status === 'Undertime') sum.present += 1;
  if (status === 'Late') { sum.late += 1; sum.lateMinutes += Number(lateMinutes) || 0; }
  if (status === 'Undertime') sum.undertime += 1;
  if (status === 'Absent' || status.startsWith('Unpaid leave')) sum.absent += 1;
  if (status === 'Half day') sum.absent += 0.5;
  if (status.startsWith('On leave')) sum.leave += 1;
  if (status.startsWith('Half-day leave')) sum.leave += 0.5;
}

// ---- the look ----
// colours from the logo (navy lettering, teal and blue stripes) and the app's status colours
const INK = 'FF1E293B', MUTED = 'FF64748B', NAVY = 'FF0F1E3D', BLUE = 'FF2563EB', TEAL = 'FF14B8A6';
const LINE = 'FFE3E7EF', STRIPE = 'FFF7F8FC', BOX = 'FFF3F5FA', WHITE = 'FFFFFFFF', TOTAL = 'FFEDF0F7';
const TONES = { // [fill, text]
  present: ['FFE3F5EC', 'FF17663F'], late: ['FFFFF1D6', 'FF8A5300'], undertime: ['FFFDEADB', 'FF9A4A0B'],
  absent: ['FFFDE6E6', 'FFB42318'], leave: ['FFE6EDFD', 'FF1D4ED8'], holiday: ['FFEEE9FE', 'FF5B3CC4'],
  rest: ['FFF1F4F8', 'FF526074'], other: ['FFF6F7F9', 'FF8792A3']
};
const toneOf = (status) => (!status ? null
  : status === 'Present' || status.startsWith('Present (') ? TONES.present : status === 'Late' ? TONES.late : status === 'Undertime' ? TONES.undertime
    : status === 'Absent' || status === 'Half day' || status.startsWith('Unpaid leave') ? TONES.absent
      : status.startsWith('On leave') || status.startsWith('Half-day leave') ? TONES.leave
        : status.startsWith('Holiday') ? TONES.holiday : status.startsWith('Rest day') ? TONES.rest : TONES.other);
const solid = (argb) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const font = (size, color, bold = false) => ({ name: 'Calibri', size, bold, color: { argb: color } });
const HEAD = 9; // the table's header row: 1-3 title block, 4 orange line, 6-7 count boxes
let logo = null;
try { logo = fs.readFileSync(path.join(__dirname, 'public', 'logo.png')); } catch { /* (the file is made without the logo) */ }
const sheetOptions = (tab) => ({
  properties: { tabColor: { argb: tab } },
  views: [{ state: 'frozen', xSplit: 0, ySplit: HEAD, topLeftCell: 'A' + (HEAD + 1), showGridLines: false }],
  pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true,
    margins: { left: 0.4, right: 0.4, top: 0.45, bottom: 0.6, header: 0.2, footer: 0.3 } }
});
// the title block, the orange line and the count boxes (boxes: [label, value, tone]); (title: the payslip records use this
// look too - payslip-records.js, 2026-11-19)
function dress(sheet, columns, { imageId, subject, period, made, boxes, title = 'ATTENDANCE REPORT' }) {
  sheet.columns = columns.map(({ key, width }) => ({ key, width }));
  const last = columns.length;
  [34, 21, 19, 4, 10, 15, 27, 12, 26].forEach((height, i) => { sheet.getRow(i + 1).height = height; }); // (rows 1 to HEAD)
  if (imageId !== null) sheet.addImage(imageId, { tl: { col: 0.12, row: 0.15 }, ext: { width: 224, height: 89 }, editAs: 'absolute' });
  const line = (row, value, style, vertical) => {
    sheet.mergeCells(row, 3, row, last);
    const cell = sheet.getCell(row, 3); cell.value = value; cell.font = style; cell.alignment = { vertical, horizontal: 'left', indent: 1 };
  };
  line(1, title, font(18, NAVY, true), 'bottom');
  line(2, subject, font(12, INK, true), 'middle');
  line(3, [period, made].filter(Boolean).join('   ·   '), font(9.5, MUTED), 'middle');
  for (let c = 1; c <= last; c += 1) sheet.getCell(4, c).fill = solid(TEAL);
  boxes.forEach(([label, value, tone], i) => {
    const top = sheet.getCell(6, i + 1), bottom = sheet.getCell(7, i + 1), gap = { style: 'medium', color: { argb: WHITE } };
    top.value = label.toUpperCase(); top.font = font(8, MUTED, true); top.alignment = { vertical: 'bottom', horizontal: 'left', indent: 1 };
    bottom.value = value; bottom.font = font(16, tone, true); bottom.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    top.fill = solid(BOX); bottom.fill = solid(BOX);
    top.border = { top: { style: 'thick', color: { argb: tone } }, left: gap, right: gap };
    bottom.border = { left: gap, right: gap, bottom: gap };
  });
}
// the table: a navy header row, then striped rows with thin lines; a day's status in its own colour (right: amounts, on
// the right of their column, with their total under them - the payslip records, 2026-11-19)
const across = (column) => (column.right ? 'right' : column.center ? 'center' : 'left');
function table(sheet, columns, rows, { total } = {}) {
  const head = sheet.getRow(HEAD);
  columns.forEach((column, i) => {
    const cell = head.getCell(i + 1);
    cell.value = column.header; cell.font = font(10.5, WHITE, true); cell.fill = solid(NAVY);
    cell.alignment = { vertical: 'middle', horizontal: across(column), indent: column.center ? 0 : 1, wrapText: true };
    cell.border = { right: { style: 'thin', color: { argb: 'FF2E3B5C' } } };
  });
  const lastRow = HEAD + rows.length;
  rows.forEach((values, n) => {
    const row = sheet.getRow(HEAD + 1 + n), tone = values.status !== undefined ? toneOf(values.status) : null;
    const quiet = values.status !== undefined && (!values.status || tone === TONES.rest || tone === TONES.other);
    row.height = 20;
    columns.forEach((column, i) => {
      const cell = row.getCell(i + 1);
      let value = values[column.key];
      if (column.link && values.sheet) {
        const target = "#'" + values.sheet.replace(/'/g, "''") + "'!A1", label = String(value || '');
        value = { formula: `HYPERLINK("${target.replace(/"/g, '""')}","${label.replace(/"/g, '""')}")`, result: label };
      }
      cell.value = value === undefined ? null : value;
      if (column.numFmt) cell.numFmt = column.numFmt;
      cell.font = column.link ? font(10.5, BLUE, true) : font(10.5, quiet ? MUTED : INK);
      cell.alignment = { vertical: 'middle', horizontal: across(column), indent: column.center ? 0 : 1 };
      cell.border = { bottom: { style: 'thin', color: { argb: LINE } } };
      if (column.status && tone) { cell.fill = solid(tone[0]); cell.font = font(10.5, tone[1], true); }
      else if (n % 2 === 1) cell.fill = solid(STRIPE);
    });
  });
  if (rows.length) sheet.autoFilter = { from: { row: HEAD, column: 1 }, to: { row: lastRow, column: columns.length } };
  if (total) { // (the Summary: a Total row under the employees)
    const row = sheet.getRow(lastRow + 1); row.height = 22;
    columns.forEach((column, i) => {
      const cell = row.getCell(i + 1);
      cell.value = i === 0 ? 'Total' : column.center || column.right ? total[column.key] : null;
      if (column.right && column.numFmt) cell.numFmt = column.numFmt;
      cell.font = font(10.5, NAVY, true); cell.fill = solid(TOTAL);
      cell.alignment = { vertical: 'middle', horizontal: across(column), indent: column.center ? 0 : 1 };
      cell.border = { top: { style: 'medium', color: { argb: NAVY } }, bottom: { style: 'thin', color: { argb: LINE } } };
    });
  }
  sheet.pageSetup.printTitlesRow = `${HEAD}:${HEAD}`;
}
// the page foot when printed: HRIS | Page 1 of 2 | Made … ("&" is doubled: Excel reads it as a code)
const pageFoot = (made) => {
  const text = (value) => String(value || '').replace(/&/g, '&&').slice(0, 90);
  return `&L&8&K64748BHRIS&C&8&K64748BPage &P of &N&R&8&K64748B${text(made)}`;
};

function registerAttendanceExport(app, getPool) {
  app.get('/api/attendance-export', async (req, res) => {
    const user = identity(req);
    if (!user || user.role !== 'admin') return res.status(403).json({ message: 'Sign in as an admin to download attendance.' });
    const pool = getPool();
    if (!pool) return res.status(503).json({ message: 'The database is not available. Check the server.' });
    const q = req.query || {}, who = String(q.employee_id || 'all');
    // which days: a cutoff (month + 15th / 30th payroll), or custom dates (from - to)
    const custom = q.from !== undefined || q.to !== undefined;
    const from = String(q.from || ''), to = String(q.to || ''), month = String(q.month || ''), which = String(q.period || '');
    if (custom) {
      if (!realDay(from) || !realDay(to)) return res.status(400).json({ message: 'Choose the From and To dates.' });
      if (to < from) return res.status(400).json({ message: 'The To date can’t be before the From date.' });
      if ((Date.parse(to) - Date.parse(from)) / DAY_MS + 1 > MAX_DAYS) return res.status(400).json({ message: `Choose ${MAX_DAYS} days or fewer.` });
    } else {
      if (!MONTH.test(month)) return res.status(400).json({ message: 'Choose a month.' });
      if (!['1', '2'].includes(which)) return res.status(400).json({ message: 'Choose the cutoff: the 15th or the 30th payroll.' });
    }
    if (who !== 'all' && !/^[1-9]\d{0,9}$/.test(who)) return res.status(400).json({ message: 'Choose an employee, or everyone.' });
    try {
      const one = who === 'all' ? null : Number(who);
      const [people] = await pool.query("SELECT id, COALESCE(NULLIF(full_name, ''), username) AS name, employee_number FROM users WHERE role <> 'admin'" + (one ? ' AND id = ?' : '') + ' ORDER BY name', one ? [one] : []);
      if (!people.length) return res.status(404).json({ message: one ? 'That employee was not found.' : 'There are no employees yet.' });
      const periods = custom ? monthsAround(from, to).flatMap((m) => [[m, 1], [m, 2]]) : [[month, Number(which)]];
      const found = await detectMany(pool, people.map((p) => Number(p.id)), periods);
      // each employee's cutoffs, in order; and the days to list (custom: from - to; a cutoff: that cutoff's own days)
      const cutoffsOf = (id) => periods.map(([m, p]) => ({ m, p, d: found.get(Number(id))?.get(m + '|' + p) })).filter((x) => x.d && x.d.period_start && x.d.period_end).sort((a, b) => (a.d.period_start < b.d.period_start ? -1 : 1));
      const plans = people.map((person) => {
        const cuts = cutoffsOf(person.id);
        const first = custom ? from : cuts[0]?.d.period_start, last = custom ? to : cuts[0]?.d.period_end;
        return { person, cuts, first, last };
      });
      const allFirst = plans.map((p) => p.first).filter(Boolean).sort()[0], allLast = plans.map((p) => p.last).filter(Boolean).sort().pop();

      // each day's first Time In and last Time Out (Manila time)
      const punches = new Map(); // "id|day" -> { in, out }
      if (allFirst && allLast) {
        const [rows] = await pool.query("SELECT employee_id, attendance_type, timestamp FROM attendance WHERE employee_id IN (?) AND timestamp >= ? AND timestamp < ? AND LOWER(TRIM(attendance_type)) IN ('time in', 'time out') ORDER BY timestamp",
          [people.map((p) => Number(p.id)), new Date(Date.parse(allFirst + 'T00:00:00+08:00')), new Date(Date.parse(nextDay(allLast) + 'T00:00:00+08:00'))]);
        for (const row of rows) {
          const c = manilaClock(row.timestamp); if (!c) continue;
          const key = row.employee_id + '|' + c.day, p = punches.get(key) || {};
          if (String(row.attendance_type).trim().toLowerCase() === 'time in') { if (!p.in) p.in = c; } else p.out = c;
          punches.set(key, p);
        }
      }

      // the title block's lines: which days, and when the file was made and by whom (Manila time)
      const what = custom ? 'Custom dates' : `${PAYROLL[which]} cutoff, ${monthName(month)}`, dot = '   ·   ';
      const period = what + (allFirst && allLast ? dot + dayRange(allFirst, allLast) : '');
      const made = 'Made ' + new Date().toLocaleString('en-US', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) + (user.name ? ' by ' + user.name : '');
      const book = new ExcelJS.Workbook();
      book.creator = 'HRIS'; book.title = 'Attendance report'; book.created = new Date();
      const imageId = logo ? book.addImage({ buffer: logo, extension: 'png' }) : null;
      const summary = book.addWorksheet('Summary', sheetOptions(NAVY));
      const today = manilaClock(new Date()).day, used = new Set(), listed = [];
      const totals = { present: 0, saturdays: 0, hours: 0, late: 0, lateMinutes: 0, absent: 0, leave: 0, undertime: 0 };
      for (const { person, cuts, first, last } of plans) {
        const sum = { present: 0, saturdays: 0, hours: 0, late: 0, lateMinutes: 0, absent: 0, leave: 0, undertime: 0 };
        let saturdays = 0; // (the paid Saturdays' share of a day, added to Days present)
        const title = sheetName(person.name, person.employee_number, used);
        const daily = book.addWorksheet(title, sheetOptions(BLUE));
        const days = [];
        for (let date = first; date && last && date <= last; date = nextDay(date)) {
          const cut = cuts.find((c) => c.d.period_start <= date && date <= c.d.period_end);
          const t = punches.get(person.id + '|' + date) || {};
          const late = cut && (cut.d.late?.dates || []).find((x) => x.date === date);
          const status = cut ? statusOf(date, cut.d, t, today) : '';
          // (a Saturday: payroll's own rest-day entry for it - its share of a day, whatever its words now say)
          const rest = cut && status !== 'Not started yet' ? (cut.d.rest_days?.dates || []).find((x) => x.date === date) : null;
          const share = rest ? restShare(rest) : 0;
          const hours = date > today ? null : hoursRendered(date, t);
          days.push({ number: person.employee_number || '', name: person.name, date: new Date(date + 'T00:00:00Z'),
            in: t.in ? clock12(t.in.hhmm) : '', out: t.out ? clock12(t.out.hhmm) : '', hours, late: late && !late.minutes_unknown ? late.minutes : null, status });
          tally(sum, status, late && late.minutes, rest ? share : null);
          saturdays += share;
          sum.hours += hours || 0;
        }
        // (a cutoff: payroll's own totals for it - the same numbers as the payslip - with the paid Saturdays added to the days present)
        if (!custom && cuts[0]) {
          const d = cuts[0].d;
          Object.assign(sum, { present: (Number(d.present_days) || 0) + saturdays, saturdays, late: Number(d.late?.count) || 0, lateMinutes: Number(d.late?.minutes) || 0, absent: Number(d.absent?.days) || 0, leave: Number(d.leave?.days) || 0, undertime: Number(d.undertime?.count) || 0 });
        }
        sum.hours = round2(sum.hours);
        dress(daily, DAY_COLUMNS, {
          imageId, made,
          subject: [person.name, person.employee_number ? 'ID ' + person.employee_number : ''].filter(Boolean).join(dot),
          period: what + (first && last ? dot + dayRange(first, last) : ''),
          boxes: [['Days present', sum.present, TONES.present[1]], ['Saturday', sum.saturdays, TONES.present[1]], ['Hours rendered', sum.hours, BLUE], ['Times late', sum.late, TONES.late[1]], ['Late minutes', sum.lateMinutes, TONES.late[1]],
            ['Absent', sum.absent, TONES.absent[1]], ['Leave', sum.leave, TONES.leave[1]], ['Undertime', sum.undertime, TONES.undertime[1]]]
        });
        // (the Total row: the overall hours, and the late minutes)
        table(daily, DAY_COLUMNS, days, { total: { in: null, out: null, hours: sum.hours, late: sum.lateMinutes } });
        daily.headerFooter = { oddFooter: pageFoot(made) };
        for (const key of Object.keys(totals)) totals[key] += Number(sum[key]) || 0;
        listed.push({ name: person.name, number: person.employee_number || '', covers: first && last ? dayRange(first, last) : '', ...sum, sheet: title });
      }
      totals.hours = round2(totals.hours);
      dress(summary, SUMMARY_COLUMNS, {
        imageId, made, period,
        subject: one ? people[0].name : `All employees (${people.length})`,
        boxes: [['Employees', people.length, NAVY], ['Days present', totals.present, TONES.present[1]], ['Saturday', totals.saturdays, TONES.present[1]], ['Hours rendered', totals.hours, BLUE], ['Times late', totals.late, TONES.late[1]],
          ['Late minutes', totals.lateMinutes, TONES.late[1]], ['Absent', totals.absent, TONES.absent[1]], ['Leave', totals.leave, TONES.leave[1]],
          ['Undertime', totals.undertime, TONES.undertime[1]]]
      });
      table(summary, SUMMARY_COLUMNS, listed, { total: totals });
      summary.headerFooter = { oddFooter: pageFoot(made) };
      const buffer = await book.xlsx.writeBuffer();
      const cutDays = !custom && allFirst && allLast ? ` (${shortDay(allFirst)} - ${shortDay(allLast)})` : '';
      const label = custom ? `${from} to ${to}` : `${month} ${PAYROLL[which]} cutoff${cutDays}`;
      const whoPart = one ? ' - ' + people[0].name.replace(/[^\w .-]+/g, '').trim() : '';
      res.set({
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="Attendance ${label}${whoPart}.xlsx"`,
        'Cache-Control': 'no-store'
      });
      res.send(Buffer.from(buffer));
    } catch (error) {
      console.error('Attendance export:', error.message);
      res.status(503).json({ message: 'The attendance file could not be made. Try again.' });
    }
  });
}

// (the report's look, for the payslip records' Excel file too - payslip-records.js)
module.exports = { registerAttendanceExport, statusOf, look: { sheetOptions, dress, table, pageFoot, font, solid, logo, NAVY, BLUE, INK, MUTED, TONES } };
