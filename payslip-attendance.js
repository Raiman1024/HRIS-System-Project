'use strict';
// Payslip attendance detection: absences, lates and the deductions they cause for one pay period.
// detectPeriod() is pure (no DB, no clock); detectForEmployee() loads what it needs and calls it.
// Rules (approved with the user): absent workday = 1 day's pay (salary_per_day); late = minutes late (from 08:00; from
// Nov 12, 2026 from 08:10, the end of the grace period - WorkSchedule.lateMinutes) x
// salary_per_day / the paid minutes of that day (the admin can choose a fixed amount per minute or per late instead:
// late-rule.js, 2026-11-13); approved leave days and non-working PH holidays are excused (never
// deducted). The workweek, grace period and paid hours come from public/work-schedule.js, by date: until Sep 27, 2026
// Monday to Saturday, late from 08:06, 8 paid hours (/ 480); from Sep 28, 2026 Monday to Friday, late from 08:11,
// 9 paid hours (/ 540).
//
// Each workday of the pay period lands in exactly one bucket, checked in this order:
//   1. before the start date (date_hired, else created_at)  -> before_start (never evaluated)
//   2. after today (Manila)                                 -> a non-working holiday is listed under holidays
//                                                              (known in advance); any other day is not_yet_counted
//   3. admin override row that day (latest wins)            -> Absent / Half Day / Late / Present / Undertime.
//      Overrides take top priority, so they also win on a non-working holiday (the day is then a workday, not a
//      holiday), matching the employee attendance page, which shows the override status on holidays too.
//   4. non-working PH holiday                                -> holidays (excused)
//   5. approved leave -> leave; Time In -> present (+ late); only Time Out -> present + missing_time_in;
//      today with nothing -> not_yet_counted (absent once the shift is over, 6:00 PM); otherwise absent.
// So before_start + holidays.length + not_yet_counted + workdays = number of attendance dates, and
// workdays = present_days + absent.dates.length + leave.dates.length. counted_through never passes today.
//
// Paid Saturdays (owner's rule, 2026-10-09; work-schedule.js): from Sep 28 to Dec 5, 2026 each Saturday of the pay period
// is paid without work, in full - whatever happened on its Monday or Friday (since 2026-12-09) - except one before the
// start date. They are listed in rest_days.
//
// Days so far (owner's request, 2026-10-09: "do it on the days counts so no one will be confused"): pay_days - what basic
// pay covers - counts only the days that have happened: the workdays counted (present, absent or on leave) and the paid
// Saturdays that have come. Days still to come are in days_to_come, a Saturday or a holiday still to come is marked
// upcoming, and final says whether every day of the pay period is over. Once it is, pay_days is the whole cutoff (13 days
// for Sep 28 - Oct 12 with no Saturday lost). A payslip saved before that follows attendance by itself: payslip-follow.js.
//
// Until 2026-12-09 an absence on a Saturday's Monday or Friday cost it (not paid; from the November 30th payroll up for
// HR's approval, the employee filing for it - saturday-pay.js - and paid half when not approved), so a Saturday carried
// an approval, a half and the absences, and attendance was read a week back for that Monday. The owner took the rule out
// ("removed the half paid of saturday from all the record", then "removed the saturday pay from the system all the
// function of it and the code"): its filing and its code are gone, and every paid Saturday is just paid.
const { schedule } = require('./public/payroll-calendar.js');
const WorkSchedule = require('./public/work-schedule.js');
const LateRule = require('./late-rule'); // (the admin's late deduction rule: by pay, per minute or per late; owner 2026-11-13)

const TIME_ZONE = 'Asia/Manila';
// Shift start, grace period and paid minutes per day are by date (work-schedule.js). A first Time In is late when it is
// more than the grace period after the shift start (until Sep 27, 2026: 08:06 or later; from Sep 28, 2026: 08:11 or
// later), and the late minutes count from the shift start (08:11 = 11 minutes, 08:30 = 30 minutes).
const SHIFT_START = WorkSchedule.rulesFor('').shiftStart; // the current rule's (08:00 in every rule so far)
// A workday with no Time In counts as absent once its shift is over: from 6:00 PM (Manila) the same day (user's rule,
// 2026-10-12: "if the employee is not timed in after 6pm it will be automatically absent that day"). The hour is the
// day's shift end (work-schedule.js); a day whose rule has no shift end is absent only once the day is over. Before
// this it was "once the day's 24 hours are over" (2026-10-02), and 21:00 before that. A Time In after that hour still
// counts: the day is then late, not absent.
const absentFromMinute = (ymd) => { const end = WorkSchedule.shiftEnd(ymd); if (!end) return 24 * 60; const [h, m] = end.split(':').map(Number); return h * 60 + m; };
const OVERRIDE_TYPES = new Set(['present', 'late', 'half day', 'undertime', 'absent']); // admin "Set today's status" rows
const DAY_MS = 86400000;
const YMD = /^\d{4}-\d{2}-\d{2}$/;
// Pay months accepted by detectForEmployee and the payslip routes. Years 2000-2099 only: PayrollCalendar builds
// dates with Date.UTC, which reads years 0-99 as 1900-1999, so '0050-03' would silently become March 1950.
const MONTH = /^20\d{2}-(0[1-9]|1[0-2])$/;
// Bad arguments to detectForEmployee (a RangeError with this code), so a route can answer 400 instead of 503.
const INPUT_ERROR = 'PAYSLIP_DETECT_INPUT';
const inputError = message => Object.assign(new RangeError(message), { code: INPUT_ERROR });

// Every day/time is read on the Manila wall clock, whatever the host timezone is.
const manilaFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
});
// (Manila has kept UTC+8, with no daylight saving, since long before 2000: from then on its wall clock is plain arithmetic.
// Asking the time-zone library for every time read was most of the attendance check's time with 1000 employees - 2026-10-22.)
const FIXED_FROM = Date.UTC(2000, 0, 1), MANILA_OFFSET_MS = 8 * 3600000;
const two = n => String(n).padStart(2, '0');
function manilaClock(value) {
  const date = value instanceof Date ? value : new Date(value);
  const ms = date.getTime();
  if (!Number.isFinite(ms)) return null;
  if (ms >= FIXED_FROM) {
    const wall = new Date(ms + MANILA_OFFSET_MS), hour = wall.getUTCHours(), minute = wall.getUTCMinutes();
    return {
      day: `${wall.getUTCFullYear()}-${two(wall.getUTCMonth() + 1)}-${two(wall.getUTCDate())}`,
      hour,
      hhmm: `${two(hour)}:${two(minute)}`,
      msOfDay: ((hour * 60 + minute) * 60 + wall.getUTCSeconds()) * 1000 + (((ms % 1000) + 1000) % 1000)
    };
  }
  const p = {};
  for (const part of manilaFormat.formatToParts(date)) p[part.type] = part.value;
  const hour = Number(p.hour) % 24; // some ICU builds print 24 for midnight
  const minute = Number(p.minute);
  return {
    day: `${p.year}-${p.month}-${p.day}`,
    hour,
    hhmm: `${String(hour).padStart(2, '0')}:${p.minute}`,
    // Manila's offset is whole hours, so the millisecond part is the same as in UTC.
    msOfDay: ((hour * 60 + minute) * 60 + Number(p.second)) * 1000 + (((ms % 1000) + 1000) % 1000)
  };
}

const isYmd = value => typeof value === 'string' && YMD.test(value) && !value.startsWith('0000');
// PayrollCalendar dates are UTC-midnight Date objects, so their UTC calendar day is the pay-calendar day.
function calendarDay(value) {
  if (isYmd(value)) return value;
  if (value instanceof Date && Number.isFinite(value.getTime())) return value.toISOString().slice(0, 10);
  return null;
}
// Leave dates should arrive as 'YYYY-MM-DD' (DATE_FORMAT). A Date from a mysql2 DATE column is local midnight,
// so read its local calendar day; never parse strings with new Date() (the UTC off-by-one bug).
function leaveDay(value) {
  if (isYmd(value)) return value;
  if (value instanceof Date && Number.isFinite(value.getTime())) {
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
  }
  return null;
}

// The daily rate as an exact decimal fraction units / den (BigInts), or null when it is missing, 0 or negative.
// It is read from the DECIMAL string mysql2 returns ('600.00') or from a number's shortest decimal form
// (100.006 -> 100006 / 1000), so each amount is rounded once, half-up, from the exact value: no float drift
// (0.005 stays 0.005) and no double rounding for rates with more than 2 decimals.
function exactRate(value) {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  const n = Number(value);
  if (value === '' || !Number.isFinite(n) || n <= 0) return null;
  const text = typeof value === 'string' && /^\s*\d+(\.\d+)?\s*$/.test(value) ? value.trim() : String(n);
  const m = /^(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(text);
  if (!m) return null;
  let units = BigInt(m[1] + (m[2] || ''));
  let decimals = (m[2] || '').length - Number(m[3] || 0);
  if (decimals < 0) { units *= 10n ** BigInt(-decimals); decimals = 0; }
  return units > 0n ? { value: n, units, den: 10n ** BigInt(decimals) } : null;
}
const roundDiv = (num, den) => (2n * num + den) / (2n * den); // non-negative BigInts, half-up

function detectPeriod({ period, rows = [], leaves = [], holidays = null, startDate = null, rate = 0, now = new Date(), lateRule = null } = {}) {
  if (!period || !Array.isArray(period.attendanceDates)) throw new TypeError('detectPeriod needs a PayrollCalendar period.');
  const nowClock = manilaClock(now);
  if (!nowClock) throw new TypeError('detectPeriod needs a valid "now".');
  const today = nowClock.day;
  const todayClosed = Math.floor(nowClock.msOfDay / 60000) >= absentFromMinute(today); // today's shift is over: no Time In by now is an absence
  const start = isYmd(startDate) ? startDate : null;
  const dates = [...new Set(period.attendanceDates.map(calendarDay).filter(Boolean))].sort();

  // Group punches and admin overrides by Manila day. Unknown attendance_type strings are ignored.
  const byDay = new Map();
  (rows || []).forEach(row => {
    if (!row) return;
    const type = String(row.attendance_type ?? '').trim().toLowerCase();
    const isIn = type === 'time in', isOut = type === 'time out', isOverride = OVERRIDE_TYPES.has(type);
    if (!isIn && !isOut && !isOverride) return;
    const clock = manilaClock(row.timestamp);
    if (!clock) return;
    const ms = (row.timestamp instanceof Date ? row.timestamp : new Date(row.timestamp)).getTime();
    let day = byDay.get(clock.day);
    if (!day) byDay.set(clock.day, day = { firstIn: null, lastOut: null, timeOuts: 0, override: null });
    if (isIn) { if (!day.firstIn || ms < day.firstIn.ms) day.firstIn = { ms, clock }; }
    else if (isOut) { day.timeOuts++; if (!day.lastOut || ms > day.lastOut.ms) day.lastOut = { ms, clock }; }
    else if (!day.override || ms >= day.override.ms) day.override = { type, ms }; // latest override wins
  });

  // Approved leave only ('Pending'/'Rejected' never excuse a day). Half Day leave = 0.5, any other type = 1.
  // Leave Without Pay (owner 2026-11-09: "add a leave without pay"; chose "inside Absences" and "the Saturday still paid"):
  // an approved day of it is not paid - it is counted and deducted with the absences (source 'unpaid-leave', its dates
  // marked "leave without pay" on the payslip).
  const approved = [];
  for (const leave of leaves || []) {
    if (!leave || String(leave.status ?? '').trim().toLowerCase() !== 'approved') continue;
    const from = leaveDay(leave.start_date), to = leaveDay(leave.end_date);
    if (!from || !to || to < from) continue;
    const type = String(leave.leave_type ?? '').trim();
    approved.push({ from, to, type: type || 'Leave', half: type.toLowerCase() === 'half day', unpaid: /^leave without pay$/i.test(type) });
  }
  const leaveOn = day => {
    let best = null;
    for (const leave of approved) if (leave.from <= day && day <= leave.to && (!best || (best.half && !leave.half))) best = leave;
    return best;
  };

  const absentDates = [], lateDates = [], undertimeDates = [], leaveDates = [], holidayDates = [], missingTimeIn = [];
  const overtimeFound = []; // present with a Time In and a last Time Out at least half an hour after the shift end (HR approves each one)
  const onTimeDates = []; // present with a first Time In within the grace period (the payslip editor leaves these out of "add absent / late")
  let absentHalves = 0, leaveHalves = 0, workdays = 0, presentDays = 0, notYet = 0, beforeStart = 0, countedThrough = null;
  const lateEntry = (date, firstIn, minutes, source) => ({ date, time_in: firstIn ? firstIn.clock.hhmm : null, minutes, source });

  for (const date of dates) {
    // Not employed yet. A future day before the start date is settled too, but counted_through never passes today.
    if (start && date < start) { beforeStart++; if (date <= today) countedThrough = date; continue; }
    const holidayInfo = holidays && Object.prototype.hasOwnProperty.call(holidays, date) ? holidays[date] : null;
    // type ("regular" / "special") lets the payslip editor work out holiday pay
    const holiday = holidayInfo && holidayInfo.nonWorking === true ? { date, name: String(holidayInfo.name || 'Holiday'), type: holidayInfo.type === 'regular' ? 'regular' : 'special' } : null;
    // Period still open. Holidays are known in advance, so an upcoming holiday is listed, not counted as a pending workday.
    if (date > today) { if (holiday) holidayDates.push({ ...holiday, upcoming: true }); else notYet++; continue; }

    const day = byDay.get(date) || { firstIn: null, lastOut: null, timeOuts: 0, override: null };
    const presentBefore = presentDays;
    const firstIn = day.firstIn;
    const grace = WorkSchedule.rulesFor(date).graceMinutes, minuteOfDay = firstIn ? Math.floor(firstIn.clock.msOfDay / 60000) : 0;
    const minutesLate = firstIn ? WorkSchedule.minutesLate(date, Math.floor(minuteOfDay / 60), minuteOfDay % 60) : 0;
    // the minutes the day is late by (what is deducted): from the end of the grace period under the rule from Nov 12, 2026
    // (8:16 = 6), from the shift start before it (8:16 = 16); whether the day is late is still minutesLate > grace
    const lateBy = firstIn ? WorkSchedule.lateMinutes(date, Math.floor(minuteOfDay / 60), minuteOfDay % 60) : 0;
    const override = day.override && day.override.type;
    // Admin overrides take top priority, even on a holiday; otherwise a non-working holiday is excused.
    // A Time In on the holiday marks it as worked (still excused, never deducted); the editor offers it as holiday pay days.
    if (!override && holiday) { holidayDates.push(firstIn ? { ...holiday, worked: true, time_in: firstIn.clock.hhmm } : holiday); countedThrough = date; continue; }
    let leave = null;

    if (override === 'absent') { absentDates.push({ date, kind: 'absent', source: 'admin' }); absentHalves += 2; }
    else if (override === 'half day') { absentDates.push({ date, kind: 'half-day', source: 'admin' }); absentHalves += 1; }
    else if (override === 'late') {
      presentDays++;
      // An admin 'Late' row carries no arrival time (its timestamp is the click), so minutes come from the first Time In.
      if (firstIn && minutesLate > grace) lateDates.push(lateEntry(date, firstIn, lateBy, 'admin'));
      // The first Time In is known but on time (within the grace period): late per the admin, 0 minutes, nothing deducted.
      else if (firstIn) { lateDates.push({ ...lateEntry(date, firstIn, 0, 'admin'), time_in_on_time: true }); onTimeDates.push(date); }
      // No Time In that day: the minutes cannot be known, so 0 minutes and nothing deducted.
      else lateDates.push({ ...lateEntry(date, null, 0, 'admin'), minutes_unknown: true });
    }
    else if (override === 'present') { presentDays++; if (firstIn && minutesLate <= grace) onTimeDates.push(date); } // admin says on time: never late
    else if (override === 'undertime') {
      presentDays++;
      undertimeDates.push(date); // counted only, no deduction
      // the admin chose Undertime for the day: that is its status (as in the attendance module), so no late is counted too
    }
    else if ((leave = leaveOn(date)) && leave.unpaid) { absentDates.push({ date, kind: 'absent', source: 'unpaid-leave' }); absentHalves += 2; }
    else if (leave) { leaveDates.push({ date, type: leave.type, days: leave.half ? 0.5 : 1 }); leaveHalves += leave.half ? 1 : 2; }
    else if (firstIn) { presentDays++; if (minutesLate > grace) lateDates.push(lateEntry(date, firstIn, lateBy, 'time-in')); else onTimeDates.push(date); }
    else if (day.timeOuts) { presentDays++; missingTimeIn.push(date); }
    else if (date === today && !todayClosed) { notYet++; continue; } // no Time In yet today; absent only once the shift is over (6:00 PM)
    else { absentDates.push({ date, kind: 'absent', source: 'no-time-in' }); absentHalves += 2; }
    // Overtime found (owner's rule, 2026-10-08): the day counts as present, has a Time In, and its last Time Out is at
    // least half an hour after the shift end. Nothing is paid from this list alone: HR approves each one.
    if (presentDays > presentBefore && firstIn && day.lastOut && day.lastOut.ms > firstIn.ms) {
      const outMinute = Math.floor(day.lastOut.clock.msOfDay / 60000);
      const hours = WorkSchedule.overtimeHours(date, Math.floor(outMinute / 60), outMinute % 60);
      if (hours > 0) overtimeFound.push({ date, time_in: firstIn.clock.hhmm, time_out: day.lastOut.clock.hhmm, minutes: WorkSchedule.overtimeMinutes(date, Math.floor(outMinute / 60), outMinute % 60), hours });
    }
    workdays++;
    countedThrough = date;
  }

  // Paid Saturdays (from Sep 28 to Dec 5, 2026): each one of the pay period from the start date on, paid in full
  const restFrom = calendarDay(period.periodStart) || calendarDay(period.start) || dates[0], restTo = calendarDay(period.end) || dates[dates.length - 1];
  const restDates = [];
  // restPaid: the paid Saturdays that have come (today counts); restToCome: those still ahead
  let restPaid = 0, restToCome = 0, restBeforeStart = 0;
  for (const date of (restFrom && restTo ? WorkSchedule.paidRestDaysBetween(restFrom, restTo) : [])) {
    if (start && date < start) { restBeforeStart++; continue; }
    const upcoming = date > today;
    if (upcoming) restToCome++; else restPaid++;
    restDates.push({ date, paid: true, ...(upcoming ? { upcoming: true } : {}) });
  }
  // every day of the pay period is over: nothing more can be counted
  const final = !!restTo && today > restTo;

  const exact = exactRate(rate);
  const rateMissing = !exact;
  const lateMinutes = lateDates.reduce((sum, entry) => sum + entry.minutes, 0);
  // the paid minutes of each late day's rule (480 until Sep 27, 2026; 540 from Sep 28) — a pay period has one rule, but a
  // period that spans the change is priced day by day, each rule's minutes rounded once
  const lateByPaid = new Map();
  lateDates.forEach(entry => { const paid = WorkSchedule.rulesFor(entry.date).paidMinutes; lateByPaid.set(paid, (lateByPaid.get(paid) || 0) + entry.minutes); });
  const periodRule = WorkSchedule.rulesFor(dates[dates.length - 1] || calendarDay(period.end));
  // Centavos, rounded half-up once from the exact products; the total is the sum of the rounded parts.
  const cents = (count, per) => rateMissing ? 0n : roundDiv(BigInt(count) * exact.units * 100n, BigInt(per) * exact.den);
  const decimal = (n, places) => Number(`${n / 10n ** BigInt(places)}.${String(n % 10n ** BigInt(places)).padStart(places, '0')}`);
  const pesos = c => decimal(c, 2); // exact at any size (no float division)
  const absentCents = cents(absentHalves, 2);
  // the admin's late rule (late-rule.js; by pay until one is saved): by pay = the minutes priced by the daily rate as above;
  // per minute = every late minute at the fixed amount; per late = every day late past the grace period at the fixed amount
  // brackets (custom) = every late day at its bracket's amount, by its minutes.
  // (a 0-minute admin 'Late' costs nothing in every rule). No daily rate: nothing is worked out, as before.
  const late = LateRule.clean(lateRule), fixed = BigInt(Math.round(late.amount * 100));
  const lateCents = rateMissing ? 0n
    : late.mode === 'per_minute' ? BigInt(lateMinutes) * fixed
    : late.mode === 'per_late' ? BigInt(lateDates.filter(entry => entry.minutes > 0).length) * fixed
    : late.mode === 'brackets' ? lateDates.reduce((sum, entry) => sum + BigInt(Math.round(LateRule.bracketFor(late.brackets, entry.minutes) * 100)), 0n)
    : [...lateByPaid].reduce((sum, [paid, minutes]) => sum + cents(minutes, paid), 0n);
  const years = [...new Set(dates.map(date => date.slice(0, 4)))];
  const holidayKeys = holidays ? Object.keys(holidays) : [];

  return {
    period_start: calendarDay(period.payStart) || calendarDay(period.start) || calendarDay(period.periodStart), // the first paid day
    period_end: calendarDay(period.end),
    release_date: calendarDay(period.release),
    manual: !!period.manual,
    complete: notYet === 0,
    counted_through: countedThrough,
    not_yet_counted: notYet,
    shift_start: periodRule.shiftStart,
    late_grace_minutes: periodRule.graceMinutes,
    work_minutes_per_day: periodRule.paidMinutes,
    daily_rate: rateMissing ? 0 : exact.value, // as given (salary_per_day is DECIMAL(10,2), so at most 2 decimals from the DB)
    minute_rate: rateMissing ? 0 : decimal(roundDiv(exact.units * 10000n, BigInt(periodRule.paidMinutes) * exact.den), 4),
    late_rule: late, // { mode: 'pay' | 'per_minute' | 'per_late' | 'brackets', amount, brackets? } - how deductions.late was worked out
    start_date: start,
    before_start: beforeStart,
    workdays,
    // what basic pay covers: the days that have happened - the workdays counted and the paid Saturdays that have come
    pay_days: workdays + restPaid,
    // the days of the cutoff still ahead (workdays not counted yet, Saturdays not lost so far), and the whole cutoff
    days_to_come: notYet + restToCome,
    pay_days_full: workdays + notYet + restPaid + restToCome,
    final,
    rest_days: { paid: restPaid, to_come: restToCome, before_start: restBeforeStart, dates: restDates },
    present_days: presentDays,
    absent: { days: absentHalves / 2, dates: absentDates },
    late: { count: lateDates.length, minutes: lateMinutes, dates: lateDates },
    on_time: { dates: onTimeDates },
    undertime: { count: undertimeDates.length, dates: undertimeDates },
    leave: { days: leaveHalves / 2, dates: leaveDates },
    holidays: holidayDates,
    holiday_data_missing: years.some(year => !holidayKeys.some(key => key.startsWith(year + '-'))),
    missing_time_in: missingTimeIn,
    overtime_found: overtimeFound,
    rate_missing: rateMissing,
    deductions: { absent: pesos(absentCents), late: pesos(lateCents), total: pesos(absentCents + lateCents) }
  };
}

// (a table another part of the program makes on its first use: no rows from it until then)
const noTable = (error) => { if (error && error.code === 'ER_NO_SUCH_TABLE') return [[]]; throw error; };
// The day that decides which pay period pays an overtime: the day worked, or the day it was filed when the employee filed
// it after that (owner 2026-11-03: filed after the 15th payroll's cutoff = the 30th payroll, filed after the 30th's =
// next month's 15th; chose to follow the Pay schedule's cutoffs). A row with no filing time (HR's decisions from before
// filing was required) stays on its own day. overtime.js marks a made payslip by the same day.
const overtimePayDay = (row) => { const filed = row.filed_at ? manilaClock(row.filed_at) : null; return filed && filed.day > row.date ? filed.day : row.date; };

// The attendance check for many employees and pay periods at once (2026-10-22, a test with 1000 employees: Pay setup
// asked for it once per employee and never finished, the Saturday-pay check asked 5 times per employee - 32,000 database
// reads for the admin's bell). Each kind of record is read once for all of them, then every employee's periods are
// worked out from what was read, by the same rules: detectForEmployee is this, for one employee and one period.
// ids: employee ids, or null for every employee (the admins left out); periods: [[month 'YYYY-MM', 1 | 2], ...].
// Answers Map(employee id -> Map('YYYY-MM|period' -> the check)); an employee who does not exist is not in it.
// options.startsFrom: Map(employee id -> 'YYYY-MM-DD') - count no day before that date either (the 13th month pay's
// "Counting starts", thirteenth-month.js: the date hired, or a day the admin typed); the later of it and the start date
// wins. Without it nothing changes.
// options.endsBy: 'YYYY-MM-DD' - a pay period that runs past that day counts its days up to it only (the 13th month pay's
// year ends on December 31: next year's January 15th payroll starts in late December, thirteenth-month.js). A period
// that ends by then, or starts after it, is as it is. Without it nothing changes.
async function detectMany(pool, ids, periods, now = new Date(), options = {}) {
  const startsFrom = options && options.startsFrom instanceof Map ? options.startsFrom : null;
  const endsBy = options && isYmd(options.endsBy) ? new Date(options.endsBy + 'T00:00:00Z') : null;
  // (the period cut at endsBy: its workdays and paid Saturdays up to that day, and its last day that day)
  const endsAt = (period) => {
    if (!endsBy || !(period.end > endsBy) || period.periodStart > endsBy) return period;
    const attendanceDates = period.attendanceDates.filter(day => day <= endsBy), paidRestDates = (period.paidRestDates || []).filter(day => day <= endsBy);
    return { ...period, end: endsBy, attendanceDates, attendanceDays: attendanceDates.length, paidRestDates, paidRestDays: paidRestDates.length, payDays: attendanceDates.length + paidRestDates.length };
  };
  for (const [month, p] of periods) {
    if (typeof month !== 'string' || !MONTH.test(month)) throw inputError("month must be 'YYYY-MM' (years 2000-2099).");
    if (p !== 1 && p !== 2) throw inputError('period must be 1 or 2.');
  }
  const out = new Map();
  if (ids && !ids.length) return out;
  const only = (sql) => (ids ? sql + ' AND employee_id IN (?)' : sql), also = (params) => (ids ? [...params, ids] : params);
  const [users] = await pool.query("SELECT id, salary_per_day, DATE_FORMAT(date_hired,'%Y-%m-%d') AS date_hired, created_at FROM users WHERE " + (ids ? 'id IN (?)' : "role <> 'admin'"), ids ? [ids] : []);
  if (!users.length) return out;
  // every employee's own cutoffs and the company-wide ones (employee_id 0); PayrollCalendar prefers the employee's
  const [dates] = await pool.query('SELECT employee_id, month, period, cutoff, release_date FROM payroll_dates' + (ids ? ' WHERE employee_id IN (?)' : ''), ids ? [[...ids, 0]] : []).catch(noTable);
  // (and the paydays the admin moved - released early or late, for every employee; owner 2026-11-10, "add a option like a early release of payroll and late release of payroll")
  const cutoffs = dates.filter(row => isYmd(String(row.cutoff)) && isYmd(String(row.release_date))).concat(await require('./payroll-dates').paydayRows(pool));
  // each employee's periods: the dates to read (one spare day on each side - detectPeriod keeps only the period's Manila
  // days)
  const plans = users.map(user => {
    const overrides = cutoffs.filter(row => Number(row.employee_id) === 0 || Number(row.employee_id) === Number(user.id)); // all of them: last month's period-2 cutoff decides where period 1 starts
    return { user, windows: periods.map(([month, p]) => {
      const [year, m] = month.split('-').map(Number);
      const payPeriod = endsAt(schedule(year, m, overrides)[p - 1]);
      const first = calendarDay(payPeriod.periodStart), last = calendarDay(payPeriod.end);
      return { key: month + '|' + p, month, p, payPeriod, first, last, from: new Date(Date.parse(first + 'T00:00:00Z') - DAY_MS), to: new Date(Date.parse(last + 'T00:00:00Z') + 2 * DAY_MS) };
    }) };
  });
  const windows = plans.flatMap(plan => plan.windows);
  const earliest = (list) => list.reduce((a, b) => (b < a ? b : a)), latest = (list) => list.reduce((a, b) => (b > a ? b : a));
  const from = new Date(Math.min(...windows.map(w => w.from.getTime()))), to = new Date(Math.max(...windows.map(w => w.to.getTime())));
  const first = earliest(windows.map(w => w.first)), last = latest(windows.map(w => w.last));
  const [[rows], [leaves], [decided], holidays, lateRule] = await Promise.all([
    pool.query(only('SELECT id, employee_id, attendance_type, timestamp FROM attendance WHERE timestamp>=? AND timestamp<?') + ' ORDER BY timestamp, id', also([from, to])),
    pool.query(only("SELECT employee_id, leave_type, DATE_FORMAT(start_date,'%Y-%m-%d') AS start_date, DATE_FORMAT(end_date,'%Y-%m-%d') AS end_date, status FROM leave_requests WHERE LOWER(TRIM(status))='approved' AND start_date<=? AND end_date>=?"), also([last, first])),
    // (every column, so a table that has not been given the filing columns yet still answers; from as far back as an
    // employee may file too - a day filed after its cutoff is paid in the period of its filing, overtimePayDay)
    pool.query("SELECT o.*, DATE_FORMAT(o.work_date,'%Y-%m-%d') AS date FROM overtime_records o WHERE o.work_date>=? AND o.work_date<=?" + (ids ? ' AND o.employee_id IN (?)' : '') + ' ORDER BY o.work_date', also([new Date(Date.parse(first + 'T00:00:00Z') - require('./overtime').FILE_BACK_DAYS * DAY_MS).toISOString().slice(0, 10), last])).catch(noTable),
    require('./holidays').current(pool), // (the built-in list with the days HR added)
    LateRule.read(pool) // (the admin's late rule, once for everyone)
  ]);
  const byEmployee = (list) => { const map = new Map(); list.forEach(row => { const key = Number(row.employee_id); if (!map.has(key)) map.set(key, []); map.get(key).push(row); }); return map; };
  const rowsOf = byEmployee(rows), leavesOf = byEmployee(leaves), decidedOf = byEmployee(decided);
  for (let i = 0; i < plans.length; i++) {
    if (i && i % 50 === 0) await new Promise(resolve => setImmediate(resolve)); // (a long list: other requests get their turn)
    const { user, windows: own } = plans[i], id = Number(user.id), found = new Map();
    for (const w of own) {
      found.set(w.key, checkOne({
        id, month: w.month, p: w.p, user, payPeriod: w.payPeriod, now, holidays, lateRule, startAfter: startsFrom ? startsFrom.get(id) : null,
        rows: (rowsOf.get(id) || []).filter(row => row.timestamp >= w.from && row.timestamp < w.to).map(row => ({ id: row.id, attendance_type: row.attendance_type, timestamp: row.timestamp })),
        leaves: (leavesOf.get(id) || []).filter(row => row.start_date <= w.last && row.end_date >= w.first).map(row => ({ leave_type: row.leave_type, start_date: row.start_date, end_date: row.end_date, status: row.status })),
        decided: (decidedOf.get(id) || []).filter(row => { const day = overtimePayDay(row); return day >= w.first && day <= w.last; })
      }));
    }
    out.set(id, found);
  }
  return out;
}

// One employee and one pay period, from what detectMany read for it
function checkOne({ id, month, p, user, payPeriod, rows, leaves, holidays, now, lateRule, decided, startAfter = null }) {
  const hired = isYmd(user.date_hired) ? user.date_hired : null;
  const created = user.created_at ? manilaClock(user.created_at) : null;
  const own = hired || (created ? created.day : null), later = isYmd(startAfter) && (!own || startAfter > own) ? startAfter : own;
  const result = detectPeriod({
    period: payPeriod,
    rows,
    leaves,
    holidays,
    startDate: later,
    rate: user.salary_per_day,
    now,
    lateRule
  });
  // Overtime of the pay period: the employees' filings and HR's decisions (overtime.js). Only approved hours are paid;
  // "pending" is filed overtime HR has not decided yet - since 2026-10-20 a late Time Out nobody filed is not overtime
  // (owner's rule), so it neither shows here nor holds the automatic payroll.
  // a row is a decision once HR approved or declined it; a filed one that still waits (status 'pending') is "to approve".
  // A day worked in an earlier period and filed late is here by its filing day (filed_on), and is said so on the payslip.
  const filed = decided.filter(row => row.status === 'pending');
  // (only a day from before this period: one filed a day or two after it was worked, in the same period, needs no word)
  const late = (row) => (row.date < String(result.period_start) ? { filed_on: overtimePayDay(row) } : {});
  const approved = decided.filter(row => row.status === 'approved' && Number(row.hours) > 0).map(row => ({ date: row.date, hours: Number(row.hours), ...late(row) }));
  const waiting = filed.map(f => {
    const seen = result.overtime_found.find(row => row.date === f.date);
    return seen ? { ...seen, hours: Number(f.requested_hours) || seen.hours, filed: true, ...late(f) } : { date: f.date, time_in: null, time_out: null, minutes: 0, hours: Number(f.requested_hours) || 0, filed: true, ...late(f) };
  });
  const overtime = {
    approved_hours: approved.reduce((halves, row) => halves + Math.round(row.hours * 2), 0) / 2,
    approved,
    pending: waiting.sort((x, y) => (x.date < y.date ? -1 : 1)),
    declined: decided.filter(row => row.status === 'declined').map(row => row.date)
  };
  return { employee_id: id, month, period: p, ...result, overtime };
}

// One employee, one pay period (the payslip editor, the automatic payroll, ...). Returns null when the employee does not exist.
async function detectForEmployee(pool, employeeId, month, period, now = new Date()) {
  const id = Number(employeeId), p = Number(period);
  if (!Number.isInteger(id) || id <= 0) throw inputError('employeeId must be a positive integer.');
  if (typeof month !== 'string' || !MONTH.test(month)) throw inputError("month must be 'YYYY-MM' (years 2000-2099).");
  if (p !== 1 && p !== 2) throw inputError('period must be 1 or 2.');
  const found = (await detectMany(pool, [id], [[month, p]], now)).get(id);
  return found ? found.get(month + '|' + p) : null;
}

// Never present (owner's rule, 2026-10-13: "even the employee not have a take home ... do not show the deduction just show
// 0 if that employee no records of present"; chosen: only those never present, and their deductions are left off): every
// workday counted so far in the cutoff is a full absence - not one day present, not even half a day, and none on approved
// leave. Such a payslip takes nothing from the pay setup (auto-payroll.js, payslip-follow.js; public/payslips.js applies
// the same test), so it shows 0.00 instead of going below zero.
const neverPresent = (det) => !!det && Number(det.workdays) > 0 && Number(det.absent && det.absent.days) >= Number(det.workdays);

// Meal per day (owner's request, 2026-11-09: "can you do like a automatic on it? but only for the meal"): a pay setup
// custom item named Meal (any capitals; "Meal allowance", "Meals" too) is typed as an amount A DAY and is paid for the days
// worked in the payroll - days present (on time, late, undertime, set Present, only a Time Out), a half day (the FULL meal,
// owner's choice) and a holiday worked (a Time In that day). Absences, leave, holidays not worked, paid Saturdays and days
// still to come get none. On a payslip the item carries per_day and days ("10 days × ₱50.00").
// (public/payslips.js applies the same rule: isMeal, mealDays)
const isMeal = (name) => /^meals?\b/i.test(String(name || '').trim());
const mealDays = (det) => !det ? 0 : (Number(det.present_days) || 0)
  + (Array.isArray(det.absent && det.absent.dates) ? det.absent.dates.filter((x) => x && x.kind === 'half-day').length : 0)
  + (Array.isArray(det.holidays) ? det.holidays.filter((h) => h && h.worked && !h.upcoming).length : 0);
// one pay setup custom item on a payslip of this attendance: { name, kind, amount } - a meal also { per_day, days }
const customForPayslip = (item, amount, det) => {
  const kind = item.kind === 'deduct' ? 'deduct' : 'add', value = Number(amount) || 0;
  if (!isMeal(item.name)) return { name: item.name, kind, amount: value };
  const days = mealDays(det);
  return { name: item.name, kind, amount: Math.round(Number((value * days * 100).toPrecision(15))) / 100, per_day: value, days };
};

module.exports = { SHIFT_START, neverPresent, isMeal, mealDays, customForPayslip, MONTH, INPUT_ERROR, detectPeriod, detectForEmployee, detectMany, manilaClock };
